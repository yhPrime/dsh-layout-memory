import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { startWindowMemory } from '../lib/runtime.js'

const WORK = { left: 0, top: 0, right: 1920, bottom: 1020 }
const MONITORS = [{ work: WORK, monitor: { ...WORK, bottom: 1080 } }]
const quietLogger = { warn() {} }

class FakeNative {
  constructor(rect, { hidden = true } = {}) {
    this.rect = { ...rect }
    this.normalRect = { ...rect }
    this.visible = !hidden
    this.minimized = false
    this.maximized = false
    this.fullscreen = false
    this.calls = []
  }

  topLevelWindows(pid) {
    return pid === 777 ? [42] : []
  }

  monitors() {
    return MONITORS
  }

  snapshot() {
    return {
      visible: this.visible,
      minimized: this.minimized,
      maximized: this.maximized,
      fullscreen: this.fullscreen,
      resizable: true,
      rect: { ...this.rect },
      normalRect: { ...this.normalRect },
    }
  }

  windowRect() {
    return { ...this.rect }
  }

  setBounds(handle, rect) {
    this.calls.push({ type: 'setBounds', handle, rect: { ...rect } })
    this.rect = { ...rect }
    this.normalRect = { ...rect }
  }

  maximize(handle) {
    this.calls.push({ type: 'maximize', handle })
    this.maximized = true
  }

  showNormal(rect) {
    this.rect = { ...rect }
    this.normalRect = { ...rect }
    this.visible = true
    this.minimized = false
    this.maximized = false
    this.fullscreen = false
  }
}

function scratch(t, saved) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-window-memory-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'window-memory', 'bounds.json')
  if (saved !== undefined) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof saved === 'string' ? saved : JSON.stringify(saved), 'utf8')
  }
  return file
}

function readState(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function controller(t, native, file) {
  const processRef = new EventEmitter()
  const runtime = startWindowMemory({
    nativeImpl: native,
    processRef,
    ppid: 777,
    env: {},
    statePath: file,
    pollMs: 1_000_000,
    writeDelayMs: 15,
    logger: quietLogger,
  })
  t.after(() => runtime.dispose())
  return runtime
}

test('restores a saved normal window before it is shown, then debounces only the final bounds', async (t) => {
  const saved = { version: 1, normal: { x: 140, y: 120, width: 1100, height: 700 }, maximized: false }
  const file = scratch(t, saved)
  const native = new FakeNative({ x: 1280, y: 820, width: 1280, height: 820 })
  const runtime = controller(t, native, file)

  assert.deepEqual(native.calls.map((call) => call.type), ['setBounds'])
  assert.deepEqual(native.calls[0].rect, saved.normal)
  assert.equal(native.visible, false, 'fixture stays hidden until DSH shows it')

  native.showNormal({ x: 300, y: 240, width: 950, height: 650 })
  runtime.tick()
  assert.equal(readState(file).normal.x, 140, 'new bounds are not written immediately')
  native.rect = { x: 320, y: 260, width: 900, height: 620 }
  runtime.tick()
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(readState(file).normal.x, 140, 'later movement resets the debounce')
  await new Promise((resolve) => setTimeout(resolve, 25))
  assert.deepEqual(readState(file), {
    version: 1,
    normal: { x: 320, y: 260, width: 900, height: 620 },
    maximized: false,
  })
})

test('minimized, fullscreen, and hidden-to-tray snapshots never replace the saved normal state', async (t) => {
  const saved = { version: 1, normal: { x: 140, y: 120, width: 1100, height: 700 }, maximized: false }
  const file = scratch(t, saved)
  const native = new FakeNative({ x: 140, y: 120, width: 1100, height: 700 }, { hidden: false })
  const runtime = controller(t, native, file)
  const pause = () => new Promise((resolve) => setTimeout(resolve, 25))

  native.minimized = true
  native.rect = { x: -32000, y: -32000, width: 160, height: 28 }
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file), saved)

  native.minimized = false
  native.fullscreen = true
  native.rect = { x: 0, y: 0, width: 1920, height: 1080 }
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file), saved)

  native.fullscreen = false
  native.visible = false
  native.rect = { x: 20, y: 20, width: 600, height: 500 }
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file), saved)

  native.showNormal({ x: 210, y: 160, width: 1000, height: 680 })
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file).normal, native.rect)
})

test('a saved maximized window fits its normal rectangle first and only maximizes once visible', async (t) => {
  const saved = { version: 1, normal: { x: 5000, y: 100, width: 1000, height: 700 }, maximized: true }
  const file = scratch(t, saved)
  const native = new FakeNative({ x: 1280, y: 820, width: 1280, height: 820 })
  const runtime = controller(t, native, file)
  const pause = () => new Promise((resolve) => setTimeout(resolve, 25))
  const fitted = { x: 0, y: 100, width: 1000, height: 700 }

  assert.deepEqual(native.calls, [{ type: 'setBounds', handle: 42, rect: fitted }])
  await pause()
  assert.deepEqual(readState(file), { version: 1, normal: fitted, maximized: true })

  native.visible = true
  runtime.tick()
  assert.deepEqual(native.calls.map((call) => call.type), ['setBounds', 'maximize'])
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file), { version: 1, normal: fitted, maximized: true })

  native.showNormal(fitted)
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file), { version: 1, normal: fitted, maximized: false })

  native.maximized = true
  native.rect = { x: WORK.left, y: WORK.top, width: WORK.right, height: WORK.bottom }
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file), { version: 1, normal: fitted, maximized: true })

  native.maximized = false
  native.minimized = true
  native.rect = { x: -32000, y: -32000, width: 160, height: 28 }
  runtime.tick()
  await pause()
  assert.deepEqual(readState(file), { version: 1, normal: fitted, maximized: true })
})

test('an invalid archive is ignored and replaced by the first real observation; dispose flushes pending state', async (t) => {
  const file = scratch(t, '{not json')
  const native = new FakeNative({ x: 60, y: 70, width: 900, height: 620 }, { hidden: false })
  const runtime = controller(t, native, file)
  assert.equal(native.calls.length, 0, 'no restore attempt without valid state')
  runtime.tick()
  await new Promise((resolve) => setTimeout(resolve, 25))
  assert.deepEqual(readState(file), {
    version: 1,
    normal: { x: 60, y: 70, width: 900, height: 620 },
    maximized: false,
  })

  native.rect = { x: 80, y: 90, width: 880, height: 600 }
  runtime.tick()
  runtime.dispose()
  assert.deepEqual(readState(file).normal, { x: 80, y: 90, width: 880, height: 600 })
})
