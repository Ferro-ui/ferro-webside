import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The browser scripts declare globals; run them together in one context.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-checks.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.checks=ferroChecks;this.rooms=ferroRooms', ctx)
const {checks, rooms} = ctx
// Values from the vm context have their own Array prototype; compare plain copies.
const plain = v => JSON.parse(JSON.stringify(v))

const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: 'Kontor', ...extra})
function sketch(extra = {}) {
  return {length: 10, width: 8, height: 4, roof: 'gable', parts: {}, rooms: [], purpose: 'Lager',
    openings: [{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA'}], ...extra}
}
const ids = model => plain(checks.run(model).map(h => h.id))
const hint = (model, id) => checks.run(model).find(h => h.id === id)

test('a plain hall with a door has no remarks', () => {
  assert.deepEqual(ids(sketch()), [])
})

test('missing door is a tip that opens the openings tab', () => {
  const h = hint(sketch({openings: []}), 'no-door')
  assert.equal(h.level, 'tips')
  assert.match(h.text, /ingen dør/)
  assert.deepEqual({...h.target}, {tab: 'openings', add: 'door'})
})

test('opening wider than its wall is important and points at the group', () => {
  const model = sketch({openings: [sketch().openings[0], {type: 'window', count: 1, width: 9, height: 1, wall: 'front'}]})
  const h = hint(model, 'wide-1')
  assert.equal(h.level, 'viktig')
  assert.equal(h.target.group, 1)
  assert.equal(h.target.wall, 'front')
  assert.ok(!ids(model).includes('overlap-front'), 'one message per wall problem')
})

test('openings that together exceed the wall overlap', () => {
  const model = sketch({openings: [{type: 'door', count: 1, width: 1, height: 2, wall: 'sideA'}, {type: 'window', count: 5, width: 2, height: 1, wall: 'sideA'}]})
  assert.ok(ids(model).includes('overlap-sideA'))
})

test('opening closer than 0.3 m to the corner is important; fixing it clears the hint', () => {
  const bad = sketch({openings: [{type: 'door', count: 1, width: 7.6, height: 2, wall: 'front'}]})
  assert.equal(hint(bad, 'corner-front').level, 'viktig')
  const good = sketch({openings: [{type: 'door', count: 1, width: 7.4, height: 2, wall: 'front'}]})
  assert.ok(!ids(good).some(id => id.startsWith('corner')))
})

test('opening taller than the wall is important', () => {
  const model = sketch({openings: [{type: 'door', count: 1, width: 1, height: 4.5, wall: 'sideB'}]})
  const h = hint(model, 'tall-0')
  assert.equal(h.level, 'viktig')
  assert.equal(h.target.prop, 'height')
})

// 8 m gable, 4 m eaves, default 10° pitch, ridge rise 0.705 m: the wall is 4 + 0.705 × (1 − |x − 4| / 4) high at x.
const gate = (width, wall = 'front') => ({type: 'gate', count: 1, width, height: 4.6, wall})
const withGate = (width, wall, extra = {}) => sketch({openings: [sketch().openings[0], gate(width, wall)], ...extra})

test('a centred 4.6 m gate on the gable is fine while both edges clear the slope', () => {
  // 0.8 m wide: edges at 3.6 and 4.4 m, where the wall is 4.635 m high.
  assert.ok(!ids(withGate(.8, 'front')).includes('tall-1'))
})

test('a 4.6 m gate on the gable is important when an edge pokes through the slope', () => {
  // 2 m wide: edges at 3 and 5 m, where the wall is only 4.53 m high.
  const h = hint(withGate(2, 'front'), 'tall-1')
  assert.equal(h.level, 'viktig')
  assert.match(h.text, /4,53 m/)
})

test('the same gate on a long wall is checked against the eaves', () => {
  assert.ok(ids(withGate(.8, 'sideB')).includes('tall-1'))
})

test('under a flat roof the gable is checked against the eaves', () => {
  assert.ok(ids(withGate(.8, 'front', {roof: 'flat'})).includes('tall-1'))
})

test('gate on a wall shorter than gate + 1 m is a tip', () => {
  const model = sketch({openings: [sketch().openings[0], {type: 'gate', count: 1, width: 7.5, height: 3, wall: 'front'}]})
  assert.equal(hint(model, 'gate-1').level, 'tips')
  const roomy = sketch({openings: [sketch().openings[0], {type: 'gate', count: 1, width: 5, height: 3, wall: 'front'}]})
  assert.ok(!ids(roomy).includes('gate-1'))
})

test('rooms under 6 m² are tips that point at the room', () => {
  const h = checks.run(sketch({rooms: [room(3, 'ground', 0, 0, 2, 2, {name: 'WC', use: 'Annet'})]})).find(h => h.id.startsWith('small-'))
  assert.equal(h.level, 'tips')
  assert.match(h.text, /^WC er bare 4 m²/)
  assert.deepEqual({...h.target}, {tab: 'rooms', room: 3})
})

test('a second storey needs 5 m of wall: lower walls are important, and the tip points at the room', () => {
  const low = sketch({rooms: [room(1, 'second', 0, 0, 4, 3)]})
  const h = hint(low, 'storey-second')
  assert.equal(h.level, 'viktig')
  assert.match(h.text, /2\. etasje trenger minst 5 m vegghøyde\. Veggene er 4 m/)
  assert.deepEqual({...h.target}, {tab: 'rooms', room: 1})
  assert.ok(!ids(sketch({height: 5, rooms: [room(1, 'second', 0, 0, 4, 3)]})).includes('storey-second'))
})

test('a loft without a gable roof, a low mezzanine and a stair without a place are named', () => {
  assert.equal(hint(sketch({roof: 'flat', rooms: [room(1, 'loft', 0, 2, 10, 4)]}), 'loft-roof').target.tab, 'roof')
  assert.match(hint(sketch({rooms: [room(1, 'deck', 0, 0, 4, 3, {height: 1.6})]}), 'deck-low-1').text, /Under mesanin blir det bare 1,6 m/)
  // A platform that fills the hall gets its stair through its own floor; with a room under all of it there is no place.
  assert.ok(!ids(sketch({rooms: [room(1, 'deck', 0, 0, 10, 8, {height: 2})]})).includes('stair-1'))
  assert.match(hint(sketch({rooms: [room(1, 'deck', 0, 0, 10, 8, {height: 2}), room(2, 'ground', 0, 0, 10, 8)]}), 'stair-1').text, /ikke plass til trapp/)
  assert.ok(!ids(sketch({rooms: [room(1, 'deck', 0, 0, 5, 3, {height: 2.2})]})).some(id => id.startsWith('stair-')))
})

test('important hints come before tips', () => {
  const model = sketch({base: false, openings: [{type: 'window', count: 1, width: 1, height: 9, wall: 'sideA'}]})
  assert.deepEqual(plain(checks.run(model).map(h => h.level)), ['viktig', 'tips'])
})

test('overview counts openings and sums areas per level, room and open hall', () => {
  const model = sketch({purpose: 'Verksted', rooms: [room(1, 'ground', 0, 0, 10, 2, {name: 'Kontor'}), room(2, 'deck', 0, 2, 10, 4, {height: 2})],
    parts: {sideA: {type: 'wing', share: .5, position: 0, depth: 4, height: 3}},
    openings: [{type: 'window', count: 3, width: 1, height: 1, wall: 'sideA'}, {type: 'gate', count: 1, width: 4, height: 3, wall: 'front'}]})
  const o = checks.overview(model)
  assert.deepEqual({...o.counts}, {window: 3, door: 0, gate: 1})
  assert.equal(o.footprint, 80)
  assert.equal(o.enclosed, 100) // 80 + wing 5 × 4
  assert.equal(o.floorArea, 140) // + mezzanine 10 × 4
  assert.deepEqual(plain(o.levels.map(l => [l.level, l.area])), [['ground', 80], ['deck', 40]])
  assert.deepEqual(plain(o.levels[0].rooms.map(r => [r.name, r.area])), [['Kontor', 20]])
  assert.deepEqual(plain(o.hall), {name: 'Verksted', area: 60})
  const rows = checks.rows(o).map(r => r.label + ' ' + r.value)
  assert.ok(rows.includes('Mål (L × B × H) 10 × 8 × 4 m'))
  assert.ok(rows.includes('Samlet gulvareal 140 m²'))
  assert.ok(rows.includes('1. etasje 80 m²'))
  assert.ok(rows.includes('Åpen hall · Verksted 60 m²'))
  assert.ok(rows.includes('Kontor 20 m²'))
  assert.ok(rows.includes('Sidefløy · Langside A 20 m²'))
  assert.ok(rows.includes('Mesanin 40 m²'))
  assert.ok(rows.includes('Vinduer 3'))
})

test('a hall without rooms is one open hall in the summary', () => {
  const rows = checks.rows(checks.overview(sketch())).map(r => r.label + ' ' + r.value)
  assert.ok(rows.includes('Åpen hall · Lager 80 m²'))
  assert.ok(!rows.some(r => r.startsWith('1. etasje')))
})

test('a deck with under 2,1 m to the wall top is named a technical mezzanine', () => {
  const tip = 'Lav høyde over dekket: teknisk mesanin – vurder driftstrapp eller leider.'
  assert.equal(hint(sketch({height: 6, rooms: [room(1, 'deck', 0, 0, 4, 3, {height: 4.1})]}), 'deck-technical-1').text, tip)
  // Under 1,8 m the «opp til raftet» tip gets the advice: one tip, not two.
  const low = sketch({height: 6, rooms: [room(1, 'deck', 0, 0, 4, 3, {height: 5})]})
  assert.ok(!ids(low).includes('deck-technical-1'))
  assert.match(hint(low, 'deck-top-1').text, /driftstrapp eller leider/)
  assert.ok(!ids(sketch({height: 6, rooms: [room(1, 'deck', 0, 0, 4, 3, {height: 3})]})).includes('deck-technical-1'))
})
