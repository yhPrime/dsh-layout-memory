import { createRequire } from 'node:module'
import path from 'node:path'

let cached

const WS_THICKFRAME = 0x00040000
const GWL_STYLE = -16
const GW_OWNER = 4
const SW_MAXIMIZE = 3
const SWP_NOZORDER = 0x0004
const SWP_NOACTIVATE = 0x0010
const MONITOR_DEFAULTTONEAREST = 2
const CLASS_NAME = 'Chrome_WidgetWin_1'

function asNumber(value) {
  return typeof value === 'bigint' ? Number(value) : value
}

/**
 * Small, synchronous user32.dll adapter. It only binds user32 through the
 * koffi copy shipped with DSH Desktop; nothing is loaded on import.
 */
export function loadWin32({ installDir }) {
  if (cached) return cached
  if (process.platform !== 'win32') throw new Error('Windows is required')

  const koffi = resolveKoffi(installDir)
  const user32 = koffi.load('user32.dll')
  // Koffi keeps named types process-wide; a reloaded plugin module must not
  // try to register the same names again.
  const ns = `Dshwm${process.pid.toString(36)}${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`

  const Rect = koffi.struct(`${ns}Rect`, {
    left: 'int32_t',
    top: 'int32_t',
    right: 'int32_t',
    bottom: 'int32_t',
  })
  const Point = koffi.struct(`${ns}Point`, { x: 'int32_t', y: 'int32_t' })
  const Placement = koffi.struct(`${ns}WindowPlacement`, {
    length: 'uint32_t',
    flags: 'uint32_t',
    showCmd: 'uint32_t',
    ptMinPosition: Point,
    ptMaxPosition: Point,
    rcNormalPosition: Rect,
  })
  const MonitorInfo = koffi.struct(`${ns}MonitorInfo`, {
    cbSize: 'uint32_t',
    rcMonitor: Rect,
    rcWork: Rect,
    dwFlags: 'uint32_t',
  })
  const EnumWindowsProc = koffi.proto(`bool __stdcall ${ns}EnumWindowsProc(uintptr_t hwnd, intptr_t lParam)`)
  const EnumMonitorsProc = koffi.proto(`bool __stdcall ${ns}EnumMonitorsProc(uintptr_t hmonitor, uintptr_t hdc, uintptr_t rect, intptr_t lParam)`)

  const EnumWindows = user32.func(`bool __stdcall EnumWindows(${ns}EnumWindowsProc *callback, intptr_t lParam)`)
  const EnumDisplayMonitors = user32.func(`bool __stdcall EnumDisplayMonitors(uintptr_t hdc, uintptr_t clip, ${ns}EnumMonitorsProc *callback, intptr_t lParam)`)
  const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32_t *pid)')
  const GetWindow = user32.func('uintptr_t __stdcall GetWindow(uintptr_t hwnd, uint32_t command)')
  const GetClassNameW = user32.func('int __stdcall GetClassNameW(uintptr_t hwnd, _Out_ uint16_t *buffer, int maxCount)')
  const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(uintptr_t hwnd)')
  const IsIconic = user32.func('bool __stdcall IsIconic(uintptr_t hwnd)')
  const IsZoomed = user32.func('bool __stdcall IsZoomed(uintptr_t hwnd)')
  const GetWindowLongW = user32.func('int32_t __stdcall GetWindowLongW(uintptr_t hwnd, int index)')
  const GetWindowRect = user32.func(`bool __stdcall GetWindowRect(uintptr_t hwnd, _Out_ ${ns}Rect *rect)`)
  const GetWindowPlacement = user32.func(`bool __stdcall GetWindowPlacement(uintptr_t hwnd, _Inout_ ${ns}WindowPlacement *placement)`)
  const SetWindowPos = user32.func('bool __stdcall SetWindowPos(uintptr_t hwnd, uintptr_t after, int x, int y, int width, int height, uint32_t flags)')
  const ShowWindowAsync = user32.func('bool __stdcall ShowWindowAsync(uintptr_t hwnd, int command)')
  const MonitorFromRect = user32.func(`uintptr_t __stdcall MonitorFromRect(_In_ ${ns}Rect *rect, uint32_t flags)`)
  const GetMonitorInfoW = user32.func(`bool __stdcall GetMonitorInfoW(uintptr_t monitor, _Inout_ ${ns}MonitorInfo *info)`)

  const placementSize = koffi.sizeof(Placement)
  const monitorInfoSize = koffi.sizeof(MonitorInfo)
  const classNameBuffer = Buffer.allocUnsafe(512)

  function monitors() {
    const result = []
    EnumDisplayMonitors(0, 0, (monitor) => {
      const info = { cbSize: monitorInfoSize }
      if (GetMonitorInfoW(asNumber(monitor), info)) {
        const copy = (rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
        result.push({ work: copy(info.rcWork), monitor: copy(info.rcMonitor) })
      }
      return true
    }, 0)
    return result
  }

  function monitorForRect(rect) {
    const monitor = MonitorFromRect({ left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height }, MONITOR_DEFAULTTONEAREST)
    if (!monitor) return null
    const info = { cbSize: monitorInfoSize }
    if (!GetMonitorInfoW(asNumber(monitor), info)) return null
    return { left: info.rcMonitor.left, top: info.rcMonitor.top, right: info.rcMonitor.right, bottom: info.rcMonitor.bottom }
  }

  function topLevelWindows(pid) {
    const result = []
    EnumWindows((rawHandle) => {
      const handle = asNumber(rawHandle)
      const owner = [0]
      GetWindowThreadProcessId(handle, owner)
      if (owner[0] !== pid) return true
      if (asNumber(GetWindow(handle, GW_OWNER)) !== 0) return true
      const length = GetClassNameW(handle, classNameBuffer, 256)
      if (length <= 0 || classNameBuffer.toString('utf16le', 0, length * 2) !== CLASS_NAME) return true
      result.push(handle)
      return true
    }, 0)
    return result
  }

  function windowRect(handle) {
    const rect = {}
    if (!GetWindowRect(handle, rect)) throw new Error('GetWindowRect failed')
    return {
      x: rect.left,
      y: rect.top,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
    }
  }

  function normalRect(handle) {
    const placement = {
      length: placementSize,
      flags: 0,
      showCmd: 0,
      ptMinPosition: { x: 0, y: 0 },
      ptMaxPosition: { x: 0, y: 0 },
      rcNormalPosition: { left: 0, top: 0, right: 0, bottom: 0 },
    }
    if (!GetWindowPlacement(handle, placement)) return null
    const rect = placement.rcNormalPosition
    const value = { x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top }
    return value.width > 0 && value.height > 0 ? value : null
  }

  function snapshot(handle) {
    const rect = windowRect(handle)
    const minimized = Boolean(IsIconic(handle))
    const maximized = Boolean(IsZoomed(handle))
    const visible = Boolean(IsWindowVisible(handle))
    const style = Number(GetWindowLongW(handle, GWL_STYLE)) >>> 0
    const resizable = (style & WS_THICKFRAME) !== 0
    let fullscreen = false
    if (!minimized && !maximized) {
      if (!resizable) {
        const monitor = monitorForRect(rect)
        fullscreen = monitor !== null
          && rect.x === monitor.left
          && rect.y === monitor.top
          && rect.x + rect.width === monitor.right
          && rect.y + rect.height === monitor.bottom
      }
    }
    return {
      visible,
      minimized,
      maximized,
      fullscreen,
      resizable,
      rect,
      normalRect: normalRect(handle),
    }
  }

  function setBounds(handle, rect) {
    const ok = SetWindowPos(handle, 0, rect.x, rect.y, rect.width, rect.height, SWP_NOZORDER | SWP_NOACTIVATE)
    if (!ok) throw new Error('SetWindowPos failed')
  }

  function maximize(handle) {
    ShowWindowAsync(handle, SW_MAXIMIZE)
  }

  cached = { koffi, topLevelWindows, monitors, snapshot, windowRect, normalRect, setBounds, maximize }
  return cached
}

function resolveKoffi(installDir) {
  const anchors = []
  if (process.argv[1]) anchors.push(process.argv[1])
  if (installDir) anchors.push(path.join(installDir, 'package.json'))
  const failures = []
  for (const anchor of anchors) {
    try {
      return createRequire(anchor)('koffi')
    } catch (error) {
      failures.push(`${anchor}: ${error?.code ?? String(error)}`)
    }
  }
  throw new Error(`koffi is unavailable from the desktop host (${failures.join('; ') || 'no host anchor'})`)
}
