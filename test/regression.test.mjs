import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const root = new URL('../', import.meta.url)
const client = fs.readFileSync(new URL('client.js', root), 'utf8')
const pkg = JSON.parse(fs.readFileSync(new URL('package.json', root), 'utf8'))

test('native DSH layout drags are not claimed or overridden', () => {
  for (const forbidden of [
    'installLayoutMemory',
    'dsh-layout-memory:layout-v1',
    'gridTemplateColumns',
    'data-sidebar-right-panel-width',
    'data-width-handle',
    'data-dockkit-divider',
    'data-files-navigator-resize',
    'trajectory-detail-panel',
  ]) {
    assert.equal(client.includes(forbidden), false, `client.js must not contain ${forbidden}`)
  }
})

test('the merged bundle keeps only the two non-invasive memory mechanisms', () => {
  assert.equal(pkg.name, 'dsh-layout-memory')
  assert.equal(pkg.version, '1.0.1')
  assert.equal(client.includes('dsh-sidebar-left-split:nav-rows'), true, 'legacy row preference remains readable')
  assert.equal(client.includes('ResizeObserver'), true, 'sidebar splitter still follows window height')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
})
