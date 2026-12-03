import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {renderPage} from '../lib/render.mjs'
import {read, loadSeed, region} from './helpers.mjs'

const html = renderPage(read('index.html'), loadSeed(), {type: 'sketch'})
const ctx = {}
vm.runInNewContext(read('js/sketch-state.js') + ';this.state=ferroSketchState', ctx)
const {state} = ctx
const plain = v => JSON.parse(JSON.stringify(v))

test('step 2 has one toolbar: the view switch, the steel frame and the measurements', () => {
  const bar = region(html, /<div class="sketch-toolbar">[\s\S]*?<\/div>\s*<p class="sketch-hint"/)
  const buttons = [...bar.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m => m[1])
  assert.deepEqual(buttons, ['3D', 'Plan', 'Fasade', 'Stålramme', 'Mål'])
  assert.match(bar, /data-steel aria-pressed="false"/)
  assert.match(bar, /data-measurements aria-pressed="false"/)
  assert.doesNotMatch(bar, /<img|Start på nytt|Roter|data-tools-toggle/)
  // Removed as visible controls.
  for (const gone of ['data-layer=', 'data-tilt', 'data-rotate', 'data-figures', 'data-tools-toggle', 'name="wall"', 'name="cover"', 'name="cold"', 'name="tak"',
    'name="projectNote"', 'name="envelopeNote"', 'name="planNote"', 'inspector-group']) assert.ok(!html.includes(gone), gone)
  // Start på nytt is a quiet link in the footer of the sheet, and the hint line sits under the toolbar.
  assert.match(html, /<button type="button" class="sketch-reset" data-reset-sketch>Start på nytt<\/button>/)
  assert.match(html, /Mål<\/button><\/div>\s*<p class="sketch-hint" data-gesture><\/p>/)
})

test('the + menu adds everything the old panel could add', () => {
  const menu = region(html, /<div class="add-menu"[\s\S]*?<\/div>/)
  const items = [...menu.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m => m[1])
  assert.deepEqual(items, ['Vindu', 'Dør', 'Port', 'Rom/sone', 'Mesanin', 'Loft', 'Sidefløy/tilbygg', 'Terrasse/balkong'])
})

test('one popover holds the roof, wall, part, opening and room fields', () => {
  const pop = region(html, /<div class="sketch-pop"[\s\S]*?<div class="sheet-caption">/)
  for (const kind of ['roof', 'wall', 'part', 'opening', 'room']) assert.match(pop, new RegExp(`data-inspect="${kind}"`))
  assert.match(pop, /role="dialog"/)
  assert.match(pop, /data-close-tools>Ferdig</)
  for (const roof of ['gable', 'mono', 'flat']) assert.match(pop, new RegExp(`data-roof="${roof}"`))
  assert.match(pop, /name="wallColor"/)
  assert.match(pop, /name="roofColor"/)
})

test('step 3 has the one comment field, the request type and the drawings', () => {
  const send = region(html, /<form class="review-send"[\s\S]*?<\/form>/)
  assert.match(send, /Noe mer vi bør vite\? Skriv det her\.<textarea name="contactComment"/)
  assert.match(send, /data-drawing-picker/)
  assert.equal((send.match(/name="scope"/g) || []).length, 4)
  assert.equal((html.match(/data-drawing-picker/g) || []).length, 1)
})

test('an old sketch with removed options loads as sandwich panels, and its comments become one', () => {
  const old = {length: 24, width: 15, height: 6, roof: 'mono', cold: true, wall: 'sheet', cover: 'trp', wallColor: 'rod',
    projectNote: ' Tilbygg ', envelopeNote: 'Stående panel', planNote: '', scope: ['Råbygg']}
  const now = plain(state.migrate(old))
  assert.equal(now.wall, 'horizontal')
  assert.equal(now.cover, 'sandwich')
  assert.equal(now.roof, 'mono')
  assert.equal(now.wallColor, 'rod')
  assert.deepEqual(now.scope, ['Råbygg'])
  assert.equal(now.comment, 'Tilbygg\n\nStående panel')
  for (const gone of ['cold', 'projectNote', 'envelopeNote', 'planNote']) assert.ok(!(gone in now), gone)
  assert.equal(old.wall, 'sheet', 'the saved sketch itself is left alone')
})

test('comment merge keeps the order and a new sketch keeps its own comment', () => {
  assert.equal(state.comment({planNote: 'C', projectNote: 'A', envelopeNote: 'B'}), 'A\n\nB\n\nC')
  assert.equal(state.comment({comment: 'Ny', projectNote: 'Gammel'}), 'Ny')
  assert.equal(state.comment({projectNote: 5}), '')
  assert.equal(state.comment(null), '')
  assert.equal(state.comment({projectNote: 'x'.repeat(4000)}).length, state.LIMIT)
  assert.equal(plain(state.migrate(null)).comment, '')
  assert.equal(plain(state.migrate('tekst')).wall, 'horizontal')
})
