import test from 'node:test'
import assert from 'node:assert/strict'
import { fitPlacement, parseState, sameState, serializeState } from '../lib/placement.js'

const primary = { left: 0, top: 0, right: 1920, bottom: 1040 }
const left = { left: -1920, top: 0, right: 0, bottom: 1040 }

test('state round-trips as version 1 JSON', () => {
  const state = { version: 1, normal: { x: -900, y: 42, width: 1100, height: 760 }, maximized: true }
  assert.deepEqual(parseState(serializeState(state)), state)
  assert.equal(sameState(state, parseState(serializeState(state))), true)
})

test('corrupt, foreign, and non-integer state is ignored', () => {
  for (const text of [
    '',
    '{',
    'null',
    '{}',
    JSON.stringify({ version: 2, normal: { x: 0, y: 0, width: 800, height: 600 }, maximized: false }),
    JSON.stringify({ version: 1, normal: { x: 0.5, y: 0, width: 800, height: 600 }, maximized: false }),
    JSON.stringify({ version: 1, normal: { x: 0, y: 0, width: 0, height: 600 }, maximized: false }),
    JSON.stringify({ version: 1, normal: { x: 0, y: 0, width: 800, height: 600 }, maximized: 'yes' }),
    JSON.stringify({ version: 1, normal: { x: 0, y: 0, width: 800 }, maximized: false }),
  ]) {
    assert.equal(parseState(text), null, text)
  }
})

test('a reachable placement is left untouched', () => {
  const saved = { x: 220, y: 140, width: 1100, height: 720 }
  assert.deepEqual(fitPlacement(saved, [primary]), saved)
})

test('negative coordinates on a left-hand monitor are preserved', () => {
  const saved = { x: -1700, y: 80, width: 1200, height: 800 }
  assert.deepEqual(fitPlacement(saved, [primary, left]), saved)
})

test('an intentionally partly off-screen window keeps its reachable title bar', () => {
  const saved = { x: 1500, y: -8, width: 800, height: 700 }
  assert.deepEqual(fitPlacement(saved, [primary]), saved)
})

test('a window from a disconnected right-hand monitor moves back into view', () => {
  const saved = { x: 5000, y: 100, width: 800, height: 600 }
  assert.deepEqual(fitPlacement(saved, [primary, left]), { x: 0, y: 100, width: 800, height: 600 })
})

test('a window with only an unreachable caption is moved down', () => {
  const saved = { x: 100, y: -200, width: 800, height: 600 }
  assert.deepEqual(fitPlacement(saved, [primary]), { x: 100, y: 0, width: 800, height: 600 })
})

test('a window larger than the remaining monitor shrinks to its work area', () => {
  const saved = { x: 40, y: 30, width: 2600, height: 1500 }
  assert.deepEqual(fitPlacement(saved, [primary]), { x: 40, y: 30, width: 1920, height: 1040 })
})

test('a rectangle overlapping two monitors follows the one holding more of it', () => {
  const saved = { x: -700, y: 100, width: 1100, height: 700 }
  assert.deepEqual(fitPlacement(saved, [primary, left]), saved)

  const tooWide = { x: -300, y: 0, width: 2500, height: 500 }
  // 300px on the left monitor, 1920px on the primary: primary wins and shrinks it.
  assert.deepEqual(fitPlacement(tooWide, [primary, left]), { x: -300, y: 0, width: 1920, height: 500 })
})

test('unknown monitor data leaves the saved rectangle alone', () => {
  const saved = { x: 10, y: 20, width: 900, height: 700 }
  assert.deepEqual(fitPlacement(saved, []), saved)
})

test('a work area smaller than the saved window never yields a zero or negative size', () => {
  const saved = { x: 100, y: 100, width: 1920, height: 1080 }
  assert.deepEqual(fitPlacement(saved, [{ left: 0, top: 0, right: 1, bottom: 1 }]), { x: 0, y: 0, width: 1, height: 1 })
})
