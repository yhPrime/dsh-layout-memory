/**
 * Browser-half behavior for the widened native layout controls. This is a
 * deliberately small DOM/computed-style fixture, not a rendering engine: it
 * models only the geometry and attributes the plugin is allowed to touch.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const PACKAGE_ID = 'dsh-layout-memory'
const KEY = 'dsh-layout-memory:layout-v1'
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

class FakeStyle {
  constructor(owner) {
    this.owner = owner
    this.props = Object.create(null)
  }
  getPropertyValue(name) { return this.props[name] ?? '' }
  setProperty(name, value) {
    this.props[name] = String(value)
    this.owner.afterStyle(name)
  }
  removeProperty(name) {
    delete this.props[name]
    this.owner.afterStyle(name)
  }
  get gridTemplateColumns() { return this.props.gridTemplateColumns ?? '' }
  set gridTemplateColumns(value) { this.props.gridTemplateColumns = value == null ? '' : String(value); this.owner.afterStyle('gridTemplateColumns') }
  get left() { return this.props.left ?? '' }
  set left(value) { this.props.left = value == null ? '' : String(value); this.owner.afterStyle('left') }
  get width() { return this.props.width ?? '' }
  set width(value) { this.props.width = value == null ? '' : String(value); this.owner.afterStyle('width') }
}

class FakeElement {
  constructor(tag = 'div', attrs = {}) {
    this.tagName = tag.toUpperCase()
    this.attributes = new Map(Object.entries(attrs))
    this.children = []
    this.parentElement = null
    this.isConnected = true
    this.style = new FakeStyle(this)
    this._rect = { left: 0, top: 0, width: 0, height: 0 }
    this._tracks = null
    this._dynamicWidth = null
  }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null }
  setAttribute(name, value) { this.attributes.set(name, String(value)) }
  hasAttribute(name) { return this.attributes.has(name) }
  removeAttribute(name) { this.attributes.delete(name) }
  appendChild(child) {
    if (child.parentElement !== null) child.remove()
    child.parentElement = this
    child.isConnected = true
    this.children.push(child)
    return child
  }
  remove() {
    this.isConnected = false
    const index = this.parentElement?.children.indexOf(this) ?? -1
    if (index >= 0) this.parentElement.children.splice(index, 1)
    this.parentElement = null
  }
  getBoundingClientRect() {
    const left = this._rect.left ?? 0
    const top = this._rect.top ?? 0
    const width = this._dynamicWidth === null ? (this._rect.width ?? 0) : this._dynamicWidth()
    const height = this._rect.height ?? 0
    return { left, top, width, height, x: left, y: top, right: left + width, bottom: top + height }
  }
  afterStyle(name) {
    if (this._kind === 'frame' && name === 'gridTemplateColumns') {
      const match = this.style.gridTemplateColumns.match(/^(\d+)px minmax\(0px, 1fr\) (\d+)px$/)
      if (match !== null) {
        const left = Number(match[1]); const right = Number(match[2])
        this._tracks = [left, this._viewport - left - right, right]
      }
    }
    if (this._kind === 'dock' && name === 'gridTemplateColumns') {
      const match = this.style.gridTemplateColumns.match(/^minmax\(0, ([\d.]+)fr\) 0px minmax\(0, ([\d.]+)fr\)$/)
      if (match !== null) this._tracks = [Number(match[1]) * this._width, 0, Number(match[2]) * this._width]
    }
  }
  closest(selectors) {
    for (let node = this; node !== null; node = node.parentElement) {
      if (matches(node, selectors)) return node
    }
    return null
  }
  querySelector(selector) { return allElements().find(element => element.isConnected && element !== this && isDescendant(element, this) && matches(element, selector)) ?? null }
  querySelectorAll(selector) { return allElements().filter(element => element.isConnected && element !== this && isDescendant(element, this) && matches(element, selector)) }
}

const documentListeners = new Map()
const root = new FakeElement('html')
const head = new FakeElement('head')
root.appendChild(head)
const elements = []
function track(element, kind, rect) {
  element._kind = kind
  if (rect !== undefined) element._rect = { ...element._rect, ...rect }
  elements.push(element)
  return element
}
function allElements() { return elements }
function isDescendant(element, ancestor) {
  for (let node = element.parentElement; node !== null; node = node.parentElement) if (node === ancestor) return true
  return false
}

/** Minimal selector matcher for the native DOM hooks this plugin consumes. */
function matches(element, selectors) {
  return selectors.split(',').map(part => part.trim()).some(selector => matchesOne(element, selector))
}
function matchesOne(element, selector) {
  const tokens = selector.match(/^[a-z]+|\[[^\]]+\]/gi)
  if (tokens === null || tokens.join('') !== selector) return false
  for (const token of tokens) {
    if (token.startsWith('[')) {
      const body = token.slice(1, -1)
      const equal = body.indexOf('=')
      if (equal < 0) { if (!element.hasAttribute(body)) return false; continue }
      const name = body.slice(0, equal)
      const value = body.slice(equal + 1).replace(/^"|"$/g, '')
      if (element.getAttribute(name) !== value) return false
    } else if (element.tagName !== token.toUpperCase()) return false
  }
  return true
}

function computedFor(element) {
  if (element._kind === 'frame') {
    return {
      display: 'block',
      gridTemplateColumns: element._tracks === null ? '' : element._tracks.map(value => `${value}px`).join(' '),
      getPropertyValue: name => name === 'display' ? 'block' : '',
    }
  }
  if (element._kind === 'dock') {
    return {
      display: 'block',
      gridTemplateColumns: element._tracks === null ? '' : element._tracks.map(value => `${Math.round(value * 1000) / 1000}px`).join(' '),
      getPropertyValue: name => name === 'display' ? 'block' : '',
    }
  }
  if (element._kind === 'conversation') {
    return {
      display: 'flex',
      getPropertyValue(name) {
        if (name === '--dsh-conversation-column-width') return `${element._column}px`
        if (name === '--dsh-chat-content-width-resolved') {
          const own = Number.parseFloat(element.style.getPropertyValue('--dsh-chat-user-width'))
          if (Number.isFinite(own)) return `${own}px`
          return `${Math.max(680, Math.min(element._column * 0.64, 880))}px`
        }
        return element.style.getPropertyValue(name)
      },
    }
  }
  if (element._kind === 'scrollport') {
    return {
      display: 'block',
      paddingInlineEnd: element._paddingInlineEnd ?? '0px',
      getPropertyValue: name => name === 'paddingInlineEnd' ? (element._paddingInlineEnd ?? '0px') : '',
    }
  }
  return { display: element._display ?? 'block', gridTemplateColumns: '', getPropertyValue: name => element.style.getPropertyValue(name) }
}

const documentStub = {
  head,
  documentElement: root,
  querySelector: selector => allElements().find(element => element.isConnected && matches(element, selector)) ?? null,
  querySelectorAll: selector => allElements().filter(element => element.isConnected && matches(element, selector)),
  createElement: tag => new FakeElement(tag),
  addEventListener(type, listener) {
    const set = documentListeners.get(type) ?? new Set(); set.add(listener); documentListeners.set(type, set)
  },
  removeEventListener(type, listener) { documentListeners.get(type)?.delete(listener) },
}

class FakeMutationObserver {
  constructor(callback) { this.callback = callback; this.disconnected = false; FakeMutationObserver.instances.push(this) }
  observe() {}
  disconnect() { this.disconnected = true }
  trigger() { this.callback([]) }
}
FakeMutationObserver.instances = []

const storage = new Map()
const localStorageStub = {
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
  clear: () => storage.clear(),
}

const windowStub = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: id => clearTimeout(id),
  localStorage: localStorageStub,
  getComputedStyle: computedFor,
  MutationObserver: FakeMutationObserver,
  _listeners: new Map(),
  addEventListener(type, listener) {
    const set = this._listeners.get(type) ?? new Set(); set.add(listener); this._listeners.set(type, set)
  },
  removeEventListener(type, listener) { this._listeners.get(type)?.delete(listener) },
}
let registered
windowStub.__ModuleLoader__ = { load: definition => { registered = definition } }
windowStub.window = windowStub
windowStub.globalThis = windowStub

Object.assign(globalThis, {
  window: windowStub,
  document: documentStub,
  localStorage: localStorageStub,
  MutationObserver: FakeMutationObserver,
  __DSH_LAYOUT_MEMORY_DEBUG__: true,
})
await import('../client.js')
const plugin = registered.factory()

function fire(type, target, props = {}) {
  const event = {
    target,
    currentTarget: windowStub,
    button: 0,
    clientX: 0,
    clientY: 0,
    pointerId: 1,
    defaultPrevented: false,
    propagationStopped: false,
    ...props,
  }
  event.preventDefault = () => { event.defaultPrevented = true }
  event.stopPropagation = () => { event.propagationStopped = true }
  event.stopImmediatePropagation = () => { event.propagationStopped = true }
  for (const listener of [...(windowStub._listeners.get(type) ?? [])]) listener(event)
  return event
}

let disposers = []
let layoutObserver = null
function unmount() {
  for (const dispose of disposers) dispose()
  disposers = []
}
function mount(rawPreference) {
  unmount()
  elements.length = 0
  documentListeners.clear()
  for (const set of windowStub._listeners.values()) set.clear()
  storage.clear()
  if (rawPreference !== undefined) storage.set(KEY, typeof rawPreference === 'string' ? rawPreference : JSON.stringify(rawPreference))
  head.children.length = 0
  root.children = []
  root.children.push(head)
  root.removeAttribute('data-dsh-lm-drag')
  FakeMutationObserver.instances.length = 0
  plugin.apply({ effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose) } })
  layoutObserver = FakeMutationObserver.instances.at(-1)
  assert.ok(layoutObserver !== undefined && !layoutObserver.disconnected)
}
function stored() { return JSON.parse(storage.get(KEY)) }
async function settled() {
  layoutObserver.trigger()
  await sleep(25)
}

function buildFrame({ viewport = 1920, left = 280, right = 0 } = {}) {
  const frame = track(new FakeElement('div'), 'frame', { width: viewport, height: 900 })
  frame._viewport = viewport
  frame._dynamicWidth = () => frame._viewport
  frame._tracks = [left, viewport - left - right, right]
  frame.style.props.gridTemplateColumns = `native(${left},${right})`
  const sidebar = track(new FakeElement('div', { 'data-side': 'sidebar' }), 'handle')
  sidebar.style.props.left = `${left}px`
  sidebar.style.props.position = 'absolute'
  frame.appendChild(sidebar)
  if (right > 0) {
    const rightbar = track(new FakeElement('div', { 'data-side': 'rightbar' }), 'handle')
    rightbar.style.props.left = `${viewport - right}px`
    frame.appendChild(rightbar)
    const panel = track(new FakeElement('div', { 'data-sidebar-right-panel': 'push' }), 'plain')
    panel.style.props['--dsh-sidebar-right-panel-width'] = `${right}px`
    frame.appendChild(panel)
  }
  if (left === 0) frame.setAttribute('data-sidebar-collapsed', '')
  if (right === 0) frame.setAttribute('data-rightbar-collapsed', '')
  return {
    frame, sidebar,
    rightbar: frame.children.find(child => child.getAttribute('data-side') === 'rightbar') ?? null,
    panel: frame.children.find(child => child.getAttribute('data-sidebar-right-panel') !== null) ?? null,
  }
}

test('invalid preferences never throw or mark a surface', () => {
  mount('{bad json')
  const { frame } = buildFrame()
  layoutObserver.trigger()
  assert.equal(frame.hasAttribute('data-dsh-lm-frame'), false)
  assert.equal(frame.style.gridTemplateColumns, 'native(280,0)')
})

test('left sidebar drag passes DSH 420px ceiling and restores the native inline style on dispose', async () => {
  mount()
  const { frame, sidebar } = buildFrame()
  const down = fire('pointerdown', sidebar, { clientX: 280 })
  assert.equal(down.defaultPrevented, true)
  assert.equal(down.propagationStopped, true)
  fire('pointermove', sidebar, { clientX: 900 })
  await sleep(25)
  assert.deepEqual(frame._tracks, [900, 1020, 0])
  assert.equal(sidebar.style.left, '900px')
  assert.equal(frame.hasAttribute('data-dsh-lm-frame'), true)
  fire('pointermove', sidebar, { clientX: 3000 })
  await sleep(25)
  assert.deepEqual(frame._tracks, [1760, 160, 0])
  assert.equal(sidebar.style.left, '1760px')
  fire('pointerup', sidebar)
  assert.equal(stored().frame.sidebar, 1760)
  assert.equal(frame.hasAttribute('data-dsh-lm-drag'), false)
  unmount()
  assert.equal(frame.style.gridTemplateColumns, 'native(280,0)')
  assert.equal(sidebar.style.left, '280px')
})

test('right sidebar drag passes the native 70%/400px-center limits and stays right-bound', async () => {
  mount()
  const { frame, rightbar, panel } = buildFrame({ left: 280, right: 400 })
  fire('pointerdown', rightbar, { clientX: 1520 })
  fire('pointermove', rightbar, { clientX: 100 })
  await sleep(25)
  assert.deepEqual(frame._tracks, [280, 160, 1480])
  assert.equal(rightbar.style.left, '440px')
  assert.equal(panel.style.getPropertyValue('--dsh-sidebar-right-panel-width'), '1480px')
  fire('pointermove', rightbar, { clientX: 2000 })
  await sleep(25)
  assert.deepEqual(frame._tracks, [280, 1460, 180])
  assert.equal(panel.style.getPropertyValue('--dsh-sidebar-right-panel-width'), '180px')
  fire('pointerup', rightbar)
  assert.equal(stored().frame.rightbar, 180)
})

test('a smaller viewport clamps remembered columns and widening restores the preference', async () => {
  mount({ version: 1, frame: { sidebar: 1500, rightbar: 800 }, docks: {} })
  const { frame, sidebar } = buildFrame({ viewport: 1200, left: 280, right: 360 })
  await settled()
  assert.deepEqual(frame._tracks, [860, 160, 180])
  assert.equal(sidebar.style.left, '860px')
  frame._viewport = 2460
  frame._tracks = [1000, 1000, 460]
  layoutObserver.trigger()
  await sleep(25)
  assert.deepEqual(frame._tracks, [1500, 160, 800])
})

function buildConversation({ column = 1000, padded = false } = {}) {
  const body = track(new FakeElement('div', { 'data-conversation-content': '', 'data-conversation-region': 'chat' }), 'conversation', { width: column, height: 800 })
  body._column = column
  body.offsetWidth = column
  const scrollport = track(new FakeElement('div', { 'data-conversation-scroll': '' }), 'scrollport')
  scrollport._paddingInlineEnd = padded ? '24px' : '0px'
  body.appendChild(scrollport)
  const left = track(new FakeElement('div', { 'data-width-handle': 'left' }), 'handle')
  const right = track(new FakeElement('div', { 'data-width-handle': 'right' }), 'handle')
  body.appendChild(left); body.appendChild(right)
  return { body, left, right }
}

test('conversation width widens both ends of the native 640..column-176 range', async () => {
  mount()
  const { body, left, right } = buildConversation({ column: 1000 })
  assert.equal(body.style.getPropertyValue('--dsh-chat-user-width'), '')
  fire('pointerdown', right, { clientX: 800 })
  fire('pointermove', right, { clientX: 900 })
  await sleep(10)
  assert.equal(body.style.getPropertyValue('--dsh-chat-user-width'), '880px')
  fire('pointermove', right, { clientX: 1200 })
  assert.equal(body.style.getPropertyValue('--dsh-chat-user-width'), '976px')
  fire('pointerup', right)
  assert.equal(stored().conversation, 976)
  assert.equal(body.getAttribute('data-dsh-lm-conversation'), '')
  fire('pointerdown', left, { clientX: 100 })
  fire('pointermove', left, { clientX: 500 })
  assert.equal(body.style.getPropertyValue('--dsh-chat-user-width'), '320px')
  fire('pointerup', left)
  assert.equal(stored().conversation, 320)
  body.style.setProperty('--dsh-chat-user-width', '700px')
  layoutObserver.trigger()
  await sleep(25)
  assert.equal(body.style.getPropertyValue('--dsh-chat-user-width'), '320px')
})

test('end-reserve padding changes the conversation drag scale to one-for-one', () => {
  mount()
  const { body, right } = buildConversation({ column: 1000, padded: true })
  fire('pointerdown', right, { clientX: 800 })
  fire('pointermove', right, { clientX: 850 })
  assert.equal(Number.parseFloat(body.style.getPropertyValue('--dsh-chat-user-width')), 730)
  fire('pointerup', right)
})

function buildNavigator({ rowWidth = 800, width = 260 } = {}) {
  const row = track(new FakeElement('div'), 'plain', { width: rowWidth, height: 700 })
  row._display = 'flex'
  const aside = track(new FakeElement('aside', { 'data-files-navigator': 'pane1', 'data-files-navigator-mode': 'push' }), 'files', { height: 700 })
  aside.style.props['--files-navigator-width'] = `${width}px`
  aside.parentElement = row
  row.children.push(aside)
  aside._dynamicWidth = () => Number.parseFloat(aside.style.getPropertyValue('--files-navigator-width')) || width
  const handle = track(new FakeElement('div', { 'data-files-navigator-resize': '', role: 'separator' }), 'handle')
  aside.appendChild(handle)
  return { row, aside, handle }
}

test('file navigator drag and keyboard exceed native bounds and reset through one remembered width', async () => {
  mount()
  const { row, aside, handle } = buildNavigator()
  fire('pointerdown', handle, { clientX: 500 })
  fire('pointermove', handle, { clientX: 100 })
  await sleep(10)
  assert.equal(aside.style.getPropertyValue('--files-navigator-width'), '660px')
  assert.equal(row.getAttribute('data-dsh-lm-files'), null)
  fire('pointermove', handle, { clientX: -500 })
  assert.equal(aside.style.getPropertyValue('--files-navigator-width'), '768px')
  fire('pointerup', handle)
  assert.equal(stored().files, 768)
  const key = fire('keydown', handle, { key: 'Home' })
  assert.equal(key.defaultPrevented, true)
  assert.equal(aside.style.getPropertyValue('--files-navigator-width'), '80px')
  fire('keydown', handle, { key: 'ArrowLeft' })
  assert.equal(aside.style.getPropertyValue('--files-navigator-width'), '100px')
  assert.equal(stored().files, 100)
  aside.style.setProperty('--files-navigator-width', '330px')
  layoutObserver.trigger()
  await sleep(25)
  assert.equal(aside.style.getPropertyValue('--files-navigator-width'), '100px')
})

function buildDock({ width = 800 } = {}) {
  const session = track(new FakeElement('div', { 'data-sidebar-right-session': 'session-a' }), 'plain')
  const split = track(new FakeElement('div', { 'data-dockkit-split': 'split1', 'data-dockkit-surface': '' }), 'dock', { width, left: 100, height: 700 })
  split._width = width
  split._tracks = [width / 2, 0, width / 2]
  split.style.props.gridTemplateColumns = `minmax(0, 0.5fr) 0px minmax(0, 0.5fr)`
  const divider = track(new FakeElement('div', { 'data-dockkit-divider': 'split1:0' }), 'handle', { left: 100 + width / 2 })
  divider.parentElement = split
  split.children.push(divider)
  session.appendChild(split)
  return { session, split, divider }
}

test('right-sidebar dock split remembers a ratio far beyond the native 20% floor', async () => {
  mount()
  const { split, divider } = buildDock({ width: 800 })
  fire('pointerdown', divider, { clientX: 500 })
  fire('pointermove', divider, { clientX: 100 })
  await sleep(25)
  assert.match(split.style.gridTemplateColumns, /^minmax\(0, 0\.03fr\) 0px minmax\(0, 0\.97fr\)$/)
  fire('pointermove', divider, { clientX: 870 })
  await sleep(25)
  assert.ok(split._tracks[0] > 0.8 * 800 - 2)
  fire('pointerup', divider)
  assert.ok(stored().docks['session-a|split1'] > 0.8)
  split.style.props.gridTemplateColumns = 'native-reset'
  split._tracks = [160, 0, 640]
  layoutObserver.trigger()
  await sleep(25)
  assert.match(split.style.gridTemplateColumns, /^minmax\(0, 0\.96\d*fr\) 0px minmax\(0, 0\.03\d*fr\)$/)
})

function buildTrajectory({ splitWidth = 1200, nativeWidth = 420 } = {}) {
  const split = track(new FakeElement('div'), 'plain', { width: splitWidth, height: 700 })
  const aside = track(new FakeElement('aside'), 'trajectory', { width: nativeWidth, height: 700 })
  aside._nativeWidth = nativeWidth
  aside.parentElement = split
  aside._dynamicWidth = () => Number.parseFloat(aside.style.width) || nativeWidth
  const handle = track(new FakeElement('div', { role: 'separator', 'aria-controls': 'trajectory-detail-panel' }), 'handle')
  aside.appendChild(handle)
  split.children.push(aside)
  return { split, aside, handle }
}

test('trajectory details pane widens past 720px, survives React resets, and native double-click reset clears it', async () => {
  mount()
  const { split, aside, handle } = buildTrajectory()
  fire('pointerdown', handle, { clientX: 800 })
  fire('pointermove', handle, { clientX: 200 })
  assert.equal(aside.style.width, '1020px')
  fire('pointermove', handle, { clientX: -1000 })
  assert.equal(aside.style.width, '1020px')
  fire('pointerup', handle)
  assert.equal(stored().trajectory, 1020)
  aside.style.width = '420px'
  layoutObserver.trigger()
  await sleep(25)
  assert.equal(aside.style.width, '1020px')
  assert.equal(aside.getAttribute('data-dsh-lm-trajectory'), '')
  const dbl = fire('dblclick', handle)
  assert.equal(dbl.defaultPrevented, false)
  assert.equal(aside.style.width, '')
  assert.equal(stored().trajectory, null)
  assert.equal(aside.hasAttribute('data-dsh-lm-trajectory'), false)
  assert.ok(split.children.includes(aside))
  fire('pointerdown', handle, { clientX: 800 })
  fire('pointermove', handle, { clientX: 200 })
  fire('pointerup', handle)
  assert.equal(stored().trajectory, 1020)
  fire('pointerdown', handle, { clientX: 500 })
  fire('pointerup', handle, { clientX: 500 })
  fire('pointerdown', handle, { clientX: 500 })
  fire('pointerup', handle, { clientX: 500 })
  assert.equal(stored().trajectory, null)
  assert.equal(aside.style.width, '')
})

test('collapsed or tiny frames keep native geometry and preferences survive re-mount', async () => {
  mount({ version: 1, frame: { sidebar: 1000, rightbar: 700 }, conversation: 900, files: 600, docks: {}, trajectory: null })
  const { frame, sidebar } = buildFrame({ viewport: 1920, left: 280, right: 0 })
  await settled()
  assert.deepEqual(frame._tracks, [1000, 920, 0])
  unmount()
  mount({ version: 1, frame: { sidebar: 1000, rightbar: 700 }, conversation: 900, files: 600, docks: {}, trajectory: null })
  const collapsed = buildFrame({ viewport: 1920, left: 0, right: 0 })
  assert.equal(collapsed.frame.hasAttribute('data-dsh-lm-frame'), false)
  assert.equal(collapsed.frame.style.gridTemplateColumns, 'native(0,0)')
  unmount()
  mount({ version: 1, frame: { sidebar: 140, rightbar: 180 }, docks: {} })
  const tiny = buildFrame({ viewport: 470, left: 180, right: 180 })
  await settled()
  assert.equal(tiny.frame.hasAttribute('data-dsh-lm-frame'), false)
})

test('dispose removes every global listener, observer, style, and active DOM override', async () => {
  mount({ version: 1, frame: { sidebar: 1000 }, conversation: 900, files: 600, docks: {}, trajectory: 800 })
  const { frame } = buildFrame({ viewport: 1920, left: 280, right: 0 })
  const { body } = buildConversation({ column: 1100 })
  const { aside } = buildNavigator({ rowWidth: 900 })
  const { split } = buildDock({ width: 800 })
  const { aside: details } = buildTrajectory()
  await settled()
  assert.equal(frame._tracks[0], 1000)
  assert.equal(body.style.getPropertyValue('--dsh-chat-user-width'), '900px')
  assert.equal(aside.style.getPropertyValue('--files-navigator-width'), '600px')
  assert.equal(details.style.width, '800px')
  unmount()
  assert.equal(layoutObserver.disconnected, true)
  for (const [type, listeners] of windowStub._listeners) assert.equal(listeners.size, 0, `listener left for ${type}`)
  assert.equal(frame.hasAttribute('data-dsh-lm-frame'), false)
  assert.equal(frame.style.gridTemplateColumns, 'native(280,0)')
  assert.equal(body.hasAttribute('data-dsh-lm-conversation'), false)
  assert.equal(body.style.getPropertyValue('--dsh-chat-user-width'), '')
  assert.equal(aside.hasAttribute('data-dsh-lm-files'), false)
  assert.equal(aside.style.getPropertyValue('--files-navigator-width'), '260px')
  assert.equal(split.hasAttribute('data-dsh-lm-dock'), false)
  assert.equal(split.style.gridTemplateColumns, 'minmax(0, 0.5fr) 0px minmax(0, 0.5fr)')
  assert.equal(details.hasAttribute('data-dsh-lm-trajectory'), false)
  assert.equal(details.style.width, '')
  assert.equal(head.children.some(child => child.attributes.get('data-plugin-css') === `${PACKAGE_ID}:styles`), false)
})
