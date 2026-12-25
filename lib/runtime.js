import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fitPlacement, parseState, sameState, serializeState } from './placement.js'
import { loadWin32 } from './native.js'

export function defaultStatePath(env = process.env) {
  const home = env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'layout-memory', 'bounds.json')
}

export function legacyStatePath(env = process.env) {
  const home = env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'window-memory', 'bounds.json')
}

function isUsableRect(rect) {
  return rect !== null
    && typeof rect === 'object'
    && Number.isSafeInteger(rect.x)
    && Number.isSafeInteger(rect.y)
    && Number.isSafeInteger(rect.width)
    && Number.isSafeInteger(rect.height)
    && rect.width > 0
    && rect.height > 0
}

function sameRect(a, b) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

/**
 * Owns the polling, persistence, and native-window state machine for one DSH
 * Host process. It never shows a window itself; it only adjusts the window
 * created by its Electron parent.
 */
export function startWindowMemory({
  logger = console,
  env = process.env,
  ppid = process.ppid,
  processRef = process,
  pollMs = 100,
  writeDelayMs = 300,
  statePath = defaultStatePath(env),
  legacyPath = legacyStatePath(env),
  now = Date.now,
  nativeImpl = null,
} = {}) {
  const native = nativeImpl ?? loadWin32({ installDir: env.DSH_INSTALL_DIR })
  const warned = new Set()

  function warnOnce(key, message, error) {
    if (warned.has(key)) return
    warned.add(key)
    logger.warn(`dsh-layout-memory: ${message}${error ? `: ${String(error)}` : ''}`)
  }

  let persisted = null
  try {
    persisted = parseState(fs.readFileSync(statePath, 'utf8'))
    if (persisted === null) warnOnce('invalid-state', 'ignoring an invalid saved window state')
  } catch (error) {
    if (error?.code === 'ENOENT' && legacyPath !== statePath) {
      // One-time migration from the pre-merge dsh-window-memory location.
      try {
        persisted = parseState(fs.readFileSync(legacyPath, 'utf8'))
      } catch (legacyError) {
        if (legacyError?.code !== 'ENOENT') warnOnce('read', 'could not read the saved window state', legacyError)
      }
    } else if (error?.code !== 'ENOENT') {
      warnOnce('read', 'could not read the saved window state', error)
    }
  }

  let pending = null
  let lastObserved = null
  let timer = null
  let handle = null
  let baseline = null
  let lastNormal = null
  let pendingMaximize = false
  let maximizeRequestedAt = 0
  let verifyVisible = null
  let disposed = false
  let interval = null

  function flush() {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (pending === null) return
    const state = pending
    pending = null
    let text
    try {
      text = serializeState(state)
    } catch (error) {
      warnOnce('serialize', 'could not serialize the window state', error)
      return
    }
    const dir = path.dirname(statePath)
    const tmp = path.join(dir, `bounds.json.${process.pid}.tmp`)
    try {
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(tmp, text, 'utf8')
      try {
        fs.renameSync(tmp, statePath)
      } catch (error) {
        try { fs.unlinkSync(tmp) } catch {}
        throw error
      }
      persisted = state
    } catch (error) {
      warnOnce('write', 'could not save the window state', error)
    }
  }

  function schedule(candidate) {
    if (sameState(candidate, persisted)) {
      pending = null
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      lastObserved = candidate
      return
    }
    if (sameState(candidate, lastObserved)) return
    lastObserved = candidate
    pending = candidate
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      flush()
    }, writeDelayMs)
    timer.unref?.()
  }

  function chooseWindow() {
    const windows = native.topLevelWindows(ppid)
    if (baseline === null) {
      baseline = new Set(windows)
      if (windows.length === 0) return null
    }
    const fresh = windows.filter((candidate) => !baseline.has(candidate))
    const pool = fresh.length > 0 ? fresh : windows
    let best = null
    for (const candidate of pool) {
      try {
        const info = native.snapshot(candidate)
        if (!isUsableRect(info.rect)) continue
        // The welcome/update surfaces are fixed-size, ownerless Chromium
        // windows too; the primary workspace window is the resizable one.
        if (!info.resizable) continue
        // A newly created window may still be hidden (DSH shows it after the
        // backend is ready), so only prefer visibility when reattaching.
        const visible = fresh.length === 0 && info.visible ? 1 : 0
        const area = info.rect.width * info.rect.height
        if (best === null || visible > best.visible || (visible === best.visible && area > best.area)) {
          best = { handle: candidate, visible, area }
        }
      } catch {
        // The window disappeared while it was being inspected.
      }
    }
    return best?.handle ?? null
  }

  function attach(target) {
    handle = target
    if (persisted === null) return
    let rect = persisted.normal
    try {
      const works = native.monitors().map((entry) => entry.work)
      if (works.length > 0) rect = fitPlacement(persisted.normal, works)
    } catch (error) {
      warnOnce('monitors', 'could not read monitor work areas', error)
    }
    try {
      const current = native.windowRect(target)
      if (!sameRect(current, rect)) native.setBounds(target, rect)
    } catch (error) {
      warnOnce('restore', 'could not restore the window bounds', error)
      verifyVisible = null
      return
    }
    lastNormal = rect
    pendingMaximize = persisted.maximized
    maximizeRequestedAt = 0
    if (!sameRect(persisted.normal, rect)) {
      schedule({ version: 1, normal: rect, maximized: persisted.maximized })
    }
    // If Electron rewrites its hard-coded default after we set the hidden
    // window, make one correction on first display.
    verifyVisible = persisted.maximized ? null : rect
  }

  function tick() {
    if (disposed) return
    try {
      if (handle === null) {
        const found = chooseWindow()
        if (found === null) return
        attach(found)
      }

      const snap = native.snapshot(handle)

      if (verifyVisible !== null && snap.visible && !snap.minimized && !pendingMaximize) {
        const expected = verifyVisible
        verifyVisible = null
        if (!snap.maximized && !snap.fullscreen && !sameRect(snap.rect, expected)) {
          try {
            native.setBounds(handle, expected)
            return
          } catch (error) {
            warnOnce('reassert', 'could not reapply the restored window bounds', error)
          }
        }
      }

      if (pendingMaximize) {
        if (snap.maximized) {
          pendingMaximize = false
        } else if (snap.minimized || !snap.visible) {
          return
        } else {
          if (maximizeRequestedAt === 0) {
            native.maximize(handle)
            maximizeRequestedAt = now()
          }
          if (now() - maximizeRequestedAt < 2000) return
          pendingMaximize = false
        }
      }

      // Hidden-to-tray, minimized, and fullscreen windows must not replace
      // the normal rectangle the user can return to.
      if (!snap.visible || snap.minimized || snap.fullscreen) return

      if (snap.maximized) {
        const normal = isUsableRect(snap.normalRect) ? snap.normalRect : lastNormal
        if (!isUsableRect(normal)) return
        lastNormal = normal
        schedule({ version: 1, normal, maximized: true })
      } else {
        lastNormal = snap.rect
        schedule({ version: 1, normal: snap.rect, maximized: false })
      }
    } catch (error) {
      // The handle can vanish during shutdown or a window replacement.
      if (handle !== null) {
        try { native.windowRect(handle) } catch {
          handle = null
          pendingMaximize = false
          verifyVisible = null
          return
        }
      }
      warnOnce('tick', 'window tracking failed', error)
    }
  }

  function onExit() {
    try { flush() } catch {}
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (interval !== null) clearInterval(interval)
    processRef.removeListener?.('exit', onExit)
    flush()
  }

  processRef.on('exit', onExit)
  interval = setInterval(tick, pollMs)
  interval.unref?.()
  tick()

  return { dispose, tick, flush }
}
