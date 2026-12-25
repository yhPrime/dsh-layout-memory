import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { loadWin32 } from '../lib/native.js'

const windowsOnly = process.platform !== 'win32'
const fixture = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'window.ps1')

async function launchFixture() {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', fixture], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  let stdout = ''
  let stderr = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { stderr += chunk })
  const handle = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`fixture did not become ready: ${stderr}`)), 20000)
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
      const match = /READY (\d+)/.exec(stdout)
      if (match) {
        clearTimeout(timer)
        resolve(Number(match[1]))
      }
    })
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`fixture exited (${code}): ${stderr}`))
    })
  })
  return { child, handle }
}

async function waitFor(predicate, label, timeout = 4000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await predicate()) return
    await delay(40)
  }
  throw new Error(`timed out waiting for ${label}`)
}

test('native adapter reads and changes a real window, then observes maximize/minimize/restore', { skip: windowsOnly, timeout: 40000 }, async (t) => {
  const native = loadWin32({ installDir: process.env.DSH_INSTALL_DIR })
  const { child, handle } = await launchFixture()
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill()
      await Promise.race([once(child, 'exit'), delay(3000)])
    }
  })

  assert.equal(native.topLevelWindows(child.pid).includes(handle), false, 'fixture is not a Chromium main window')
  assert.ok(native.monitors().length >= 1)
  const initial = native.snapshot(handle)
  assert.equal(initial.visible, true)
  assert.equal(initial.minimized, false)
  assert.equal(initial.maximized, false)
  assert.equal(initial.fullscreen, false)
  assert.ok(initial.rect.width > 100 && initial.rect.height > 100)

  const wanted = { x: 260, y: 210, width: 760, height: 520 }
  native.setBounds(handle, wanted)
  await waitFor(() => {
    const rect = native.windowRect(handle)
    return rect.x === wanted.x && rect.y === wanted.y && rect.width === wanted.width && rect.height === wanted.height
  }, 'SetWindowPos bounds')

  native.maximize(handle)
  await waitFor(() => native.snapshot(handle).maximized, 'maximize')
  const zoomed = native.snapshot(handle)
  assert.ok(zoomed.normalRect)
  assert.deepEqual(zoomed.normalRect, wanted, 'maximize keeps the last normal outer rectangle')

  // Restore is the inverse operation, used only by this fixture check.
  const user32 = native.koffi.load('user32.dll')
  const ShowWindowAsync = user32.func('bool __stdcall ShowWindowAsync(uintptr_t hwnd, int command)')
  ShowWindowAsync(handle, 9) // SW_RESTORE
  await waitFor(() => {
    const snapshot = native.snapshot(handle)
    return snapshot.visible && !snapshot.maximized && !snapshot.minimized
  }, 'restore')
  await waitFor(() => {
    const rect = native.windowRect(handle)
    return rect.x === wanted.x && rect.y === wanted.y && rect.width === wanted.width && rect.height === wanted.height
  }, 'restored bounds')

  ShowWindowAsync(handle, 6) // SW_MINIMIZE
  await waitFor(() => native.snapshot(handle).minimized, 'minimize')
  assert.ok(native.snapshot(handle).minimized)

  ShowWindowAsync(handle, 9)
  await waitFor(() => !native.snapshot(handle).minimized, 'final restore')
  const final = native.snapshot(handle)
  assert.equal(final.maximized, false)
  assert.equal(final.rect.x, wanted.x)
  assert.equal(final.rect.y, wanted.y)
  assert.equal(final.rect.width, wanted.width)
  assert.equal(final.rect.height, wanted.height)
})
