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

test('step 2 has one toolbar: the view switch, the interior, the steel frame and the measurements', () => {
  const bar = region(html, /<div class="sketch-toolbar">[\s\S]*?<\/div>\s*<p class="sketch-hint"/)
  const buttons = [...bar.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m => m[1])
  assert.deepEqual(buttons, ['3D', 'Plan', 'Fasade', 'Innvendig', 'Stålramme', 'Mål', '3D-modell'])
  assert.match(bar, /data-interior aria-pressed="false"/)
  assert.match(bar, /data-steel aria-pressed="false"/)
  assert.match(bar, /data-measurements aria-pressed="false"/)
  assert.doesNotMatch(bar, /<img|Start på nytt|Roter|data-tools-toggle/)
  // Removed as visible controls.
  for (const gone of ['data-layer=', 'data-tilt', 'data-rotate', 'data-figures', 'data-tools-toggle', 'name="wall"', 'name="cover"', 'name="cold"', 'name="tak"',
    'name="projectNote"', 'name="envelopeNote"', 'name="planNote"', 'inspector-group']) assert.ok(!html.includes(gone), gone)
  // Start på nytt is a quiet link in the footer of the sheet, and the hint line sits under the toolbar.
  assert.match(html, /<button type="button" class="sketch-reset" data-reset-sketch>Start på nytt<\/button>/)
  assert.match(html, /Mål<\/button><button type="button" data-model3d>3D-modell<\/button><\/div>\s*<p class="sketch-hint" data-gesture><\/p>/)
})

test('the + menu adds everything the old panel could add, a stair, and a whole building part as «Tilbygg»', () => {
  const menu = region(html, /<div class="add-menu"[\s\S]*?<\/div>/)
  const items = [...menu.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m => m[1])
  assert.deepEqual(items, ['Vindu', 'Dør', 'Port', 'Rom', 'Mesanin', 'Loft', 'Trapp', 'Tilbygg', 'Terrasse/balkong'])
  // «Trapp» shows only while a platform can take another stair.
  assert.match(menu, /<button type="button" data-add-stair hidden>Trapp<\/button>/)
  assert.doesNotMatch(html, /Sidefløy/)
})

test('a building part has its size, its place along the wall, the roof and the existing-building switch in one popover', () => {
  const pop = region(html, /<div class="sketch-pop"[\s\S]*?<div class="sheet-caption">/)
  for (const name of ['bodyAlong', 'bodyOut', 'bodyHeight', 'bodyOffset', 'bodyExisting']) assert.match(pop, new RegExp(`name="${name}"`), name)
  assert.match(pop, /Plassering langs veggen \(m\)/)
  const snaps = [...pop.matchAll(/data-body-snap="(\w+)">([^<]*)</g)].map(m => m[2])
  assert.deepEqual(snaps, ['Venstre hjørne', 'Midt', 'Høyre hjørne'])
  assert.match(pop, /Dette står der fra før \(eksisterende bygg\)/)
  assert.match(pop, /data-body-delete>Slett bygningsdel</)
  // The part reuses the roof fields of the main building.
  assert.match(pop, /<div data-inspect="roof" data-also="body"/)
})

test('one popover holds the roof, wall, part, opening and room fields', () => {
  const pop = region(html, /<div class="sketch-pop"[\s\S]*?<div class="sheet-caption">/)
  for (const kind of ['roof', 'wall', 'part', 'opening', 'room']) assert.match(pop, new RegExp(`data-inspect="${kind}"`))
  assert.match(pop, /role="dialog"/)
  assert.match(pop, /data-close-tools>Ferdig</)
  for (const roof of ['gable', 'mono', 'flat']) assert.match(pop, new RegExp(`data-roof="${roof}"`))
  assert.match(pop, /name="wallColor"/)
  assert.doesNotMatch(pop, /roofColor|Farge på tak|data-roof-colour/)
})

test('the roof popover offers the roof form and two roof build-ups, and no colour', () => {
  const roof = region(html, /<div data-inspect="roof"[\s\S]*?<div data-inspect="wall"/)
  const covers = [...roof.matchAll(/<button type="button" data-cover="(\w+)" aria-pressed="false">([^<]*)<\/button>/g)].map(m => [m[1], m[2]])
  assert.deepEqual(covers, [['membrane', 'TRP + taktekking'], ['sandwich', 'Sandwichtak (SW)']])
  assert.match(roof, /<legend>Tak<\/legend>/)
  assert.doesNotMatch(roof, /swatch|Farge/)
})

test('the opening popover has size, place on the wall, height above the floor, duplicate and delete', () => {
  const op = region(html, /<div data-inspect="opening"[\s\S]*?<div data-inspect="room"/)
  for (const name of ['opWidth', 'opHeight', 'opLeft', 'opSill']) assert.match(op, new RegExp(`name="${name}" type="number"[^>]*step="any"`), name) // any typed value is taken and kept inside the limits in code
  assert.match(op, /Bredde \(m\)/)
  assert.match(op, /Høyde \(m\)/)
  assert.match(op, /Fra venstre hjørne \(m\)/)
  assert.match(op, /Brystning over gulv \(m\)/)
  // Each of the place and the height above the floor has a − and a + of 0.1 m.
  for (const what of ['left', 'sill']) {
    assert.deepEqual([...op.matchAll(new RegExp(`data-nudge="${what}" data-by="([-0-9.]+)"`, 'g'))].map(m => m[1]), ['-0.1', '0.1'], what)
  }
  assert.match(op, /data-op-duplicate>Dupliser</)
  // Fields are not hidden by default inside the opening part; only the whole part is.
  assert.doesNotMatch(op.replace(/^<div data-inspect="opening" hidden>/, ''), /data-op-(left|sill)[^>]*hidden/)
})

test('step 3 has the one comment field, the request type and the drawings', () => {
  const send = region(html, /<form class="review-send"[\s\S]*?<\/form>/)
  assert.match(send, /Noe mer vi bør vite\? Skriv det her\.<textarea name="contactComment"/)
  assert.match(send, /data-drawing-picker/)
  assert.equal((send.match(/name="scope"/g) || []).length, 4)
  assert.equal((html.match(/data-drawing-picker/g) || []).length, 1)
})

test('an old sketch with removed options loads with sandwich walls, and its comments become one', () => {
  const old = {length: 24, width: 15, height: 6, roof: 'mono', cold: true, wall: 'sheet', cover: 'trp', wallColor: 'rod', roofColor: 'lysgra',
    projectNote: ' Tilbygg ', envelopeNote: 'Stående panel', planNote: '', scope: ['Råbygg']}
  const now = plain(state.migrate(old))
  assert.equal(now.wall, 'horizontal')
  assert.equal(now.cover, 'membrane', 'TRP without roofing reads as TRP with roofing')
  assert.ok(!('roofColor' in now), 'the roof is always drawn dark')
  assert.equal(now.roof, 'mono')
  assert.equal(now.wallColor, 'rod')
  assert.deepEqual(now.scope, ['Råbygg'])
  assert.equal(now.comment, 'Tilbygg\n\nStående panel')
  for (const gone of ['cold', 'projectNote', 'envelopeNote', 'planNote']) assert.ok(!(gone in now), gone)
  assert.equal(old.wall, 'sheet', 'the saved sketch itself is left alone')
})

test('the roof build-up: TRP + taktekking by default, sandwich kept, anything else read as TRP', () => {
  assert.equal(state.coverDefault, 'membrane')
  assert.equal(plain(state.migrate({})).cover, 'membrane')
  assert.equal(plain(state.migrate(null)).cover, 'membrane')
  // Links made while the sketch only offered sandwich panels keep the sandwich roof.
  assert.equal(plain(state.migrate({cover: 'sandwich', roofColor: 'sort'})).cover, 'sandwich')
  assert.equal(plain(state.migrate({cover: 'membrane'})).cover, 'membrane')
  for (const old of ['trp', 'other', 'tegl', 7, null]) assert.equal(plain(state.migrate({cover: old})).cover, 'membrane', String(old))
  assert.equal(state.covers.membrane, 'TRP + taktekking')
  assert.equal(state.covers.sandwich, 'Sandwichpanel (SW)')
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

test('a side wing from an older sketch becomes a building part with the same size and place', () => {
  const old = {length: 20, width: 10, height: 5, wallColor: 'rod', parts: {
    sideA: {type: 'wing', share: .5, position: 1, depth: 4, height: 3}, front: {type: 'wing', share: 1, position: 0, depth: 6, height: 4},
    back: {type: 'terrace', share: .5, position: 0, depth: 3, height: 1}}}
  const now = plain(state.migrate(old))
  assert.deepEqual(Object.keys(now.parts), ['back'], 'the terrace stays a terrace')
  assert.deepEqual(now.bodies.map(b => [b.attach.side, b.attach.offset, b.length, b.width, b.height, b.roof, b.turn]),
    [['sideA', 10, 10, 4, 3, 'flat', 0], ['front', 0, 10, 6, 4, 'flat', 1]])
  assert.ok(now.bodies.every(b => b.attach.to === 1 && b.existing === false && b.wallColor === 'rod'))
  assert.equal(old.parts.sideA.type, 'wing', 'the saved sketch itself is left alone')
  assert.ok(!('bodies' in plain(state.migrate({length: 9, width: 6, parts: {}}))))
})

test('everything that can be added has a «Slett» (a stair: «Fjern trapp») at the bottom of its popover, in one style', () => {
  const pop = region(html, /<div class="sketch-pop"[\s\S]*?<div class="sheet-caption">/)
  // opening: vindu, dør, port; room: rom/sone, inner room, mesanin, loft; part: terrasse, balkong; body: tilbygg, eksisterende bygg.
  const kinds = {opening: 'data-op-delete', room: 'data-room-delete', stair: 'data-stair-delete', part: 'data-part-delete', body: 'data-body-delete'}
  const footers = [...pop.matchAll(/<div class="inspect-delete" data-inspect="(\w+)" hidden><button type="button" class="danger" (data-[\w-]+)>(?:Slett|Fjern)[^<]*<\/button><\/div>/g)]
  assert.deepEqual(Object.fromEntries(footers.map(m => [m[1], m[2]])), kinds)
  // The footers come after every other part of the popover, so «Slett» is always last.
  const last = pop.lastIndexOf('<div data-inspect=')
  assert.ok(footers.every(m => pop.indexOf(m[0]) > last))
  // No delete button is left inside the content of a popover part.
  assert.equal((pop.match(/class="danger"/g) || []).length, 5)
})

test('the plan has no tools for drawing and labelling figures, and the page does not load them', () => {
  for (const gone of ['data-figure-tools', 'Tegn og merk figurer', 'name="figureName"', 'sketch-figures.js']) assert.ok(!html.includes(gone), gone)
})

test('a room has its name, use, storey, size and place in the popover, and no zone controls are left', () => {
  const room = region(html, /<div data-inspect="room" hidden>[\s\S]*?<div class="inspect-delete"/)
  for (const name of ['roomName', 'roomUse', 'roomLevel', 'roomW', 'roomD', 'roomX', 'roomY', 'roomH']) assert.match(room, new RegExp(`name="${name}"`), name)
  // Size along and across the part, and the place measured from the walls by their real names (filled in for turned parts).
  for (const label of ['Navn', 'Bruk', 'Etasje', 'Langs bygget (m)', 'Tvers (m)', 'Fra fremre gavl (m)', 'Fra langside B (m)', 'data-room-x-label', 'data-room-y-label']) assert.ok(room.includes(label), label)
  for (const what of ['x', 'y']) assert.deepEqual([...room.matchAll(new RegExp(`data-room-nudge="${what}" data-by="([-0-9.]+)"`, 'g'))].map(m => m[1]), ['-0.1', '0.1'], what)
  assert.match(room, /data-room-duplicate>Dupliser</)
  for (const gone of ['zoneShare', 'Sonens andel', 'Etasjer i bygget', 'name="stories"', 'data-split', 'data-row', 'rowWall', 'deckDepth', 'loftWidth', 'sone']) assert.ok(!html.includes(gone), gone)
})

test('the editor has a field for own bay spacing and a button to reset it', () => {
  assert.match(html, /<label class="sketch-field" data-bays>Akseavstander[^<]*<input[^>]*name="bays"/)
  assert.match(html, /<button type="button" data-bays-reset>Jevnt fordelt<\/button>/)
  assert.match(read('js/sketch.js'), /BODY_KEYS=\[[^\]]*'bays'/)
})

test('a mezzanine has quick height chips and a note; a stair to a deck has a line that selects the room', () => {
  const room = region(html, /<div data-inspect="room" hidden>[\s\S]*?<div class="inspect-delete"/)
  assert.deepEqual([...room.matchAll(/data-deck-height="([\d.a-z]+)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]), [['2.4', '2,4'], ['2.7', '2,7'], ['3', '3,0'], ['half', 'Halv vegghøyde']])
  assert.match(room, /data-deck-heights hidden/)
  assert.match(room, /data-deck-note hidden/)
  assert.match(html, /<p class="inspector-note" data-stair-deck hidden>Dekkehøyde <span data-stair-deck-value><\/span> m · <button type="button" class="link-action" data-stair-deck-height>Endre<\/button><\/p>/)
  const source = read('js/sketch.js')
  assert.match(source, /function setDeckHeight/)
  assert.match(source, /field\('roomH'\)\.onchange[\s\S]*?setDeckHeight\(r,v\)/, 'the field and the chips share one path')
  assert.match(source, /\[data-deck-height\]'\)\.forEach[\s\S]*?setDeckHeight\(r,/)
})
