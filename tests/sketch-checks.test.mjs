import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The browser scripts declare globals; run them together in one context.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-checks.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.checks=ferroChecks;this.rooms=ferroRooms', ctx)
const {checks, rooms} = ctx
// Values from the vm context have their own Array prototype; compare plain copies.
const plain = v => JSON.parse(JSON.stringify(v))

const zone = (name, share, ground = rooms.leaf()) => ({name, share, loft: false, mezzanine: false, loftWidth: 50, loftLength: 100,
  depth: 50, deckLength: 100, deckX: 0, deckY: 0, layouts: {ground, deck: rooms.leaf(), second: rooms.leaf(), third: rooms.leaf(), loft: rooms.leaf()}})
function sketch(extra = {}) {
  return {length: 10, width: 8, height: 4, stories: 1, roof: 'gable', parts: {}, zoneTree: 0, zones: [zone('Lager', 100)],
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

// 8 m gable, 4 m eaves, default ridge rise 1.12 m: the wall is 4 + 1.12 × (1 − |x − 4| / 4) high at x.
const gate = (width, wall = 'front') => ({type: 'gate', count: 1, width, height: 5, wall})
const withGate = (width, wall, extra = {}) => sketch({openings: [sketch().openings[0], gate(width, wall)], ...extra})

test('a centred 5 m gate on the gable is fine while both edges clear the slope', () => {
  // 0.8 m wide: edges at 3.6 and 4.4 m, where the wall is 5.008 m high.
  assert.ok(!ids(withGate(.8, 'front')).includes('tall-1'))
})

test('a 5 m gate on the gable is important when an edge pokes through the slope', () => {
  // 2 m wide: edges at 3 and 5 m, where the wall is only 4.84 m high.
  const h = hint(withGate(2, 'front'), 'tall-1')
  assert.equal(h.level, 'viktig')
  assert.match(h.text, /4,84 m/)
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
  const ground = rooms.split('x', .05, rooms.leaf('WC'), rooms.leaf('Lager'))
  const h = checks.run(sketch({zones: [zone('Lager', 100, ground)]})).find(h => h.id.startsWith('small-'))
  assert.equal(h.level, 'tips')
  assert.match(h.text, /^WC er bare 4 m²/)
  assert.deepEqual({...h.target}, {tab: 'zones', zone: 0, level: 'ground', path: '0'})
})

test('zone shares that do not sum to 100 % are important', () => {
  const model = sketch({zoneTree: {axis: 'x', first: 0, second: 1}, zones: [zone('Lager', 60), zone('Kontor', 30)]})
  assert.equal(hint(model, 'shares').level, 'viktig')
})

test('important hints come before tips', () => {
  const model = sketch({openings: [{type: 'window', count: 1, width: 1, height: 9, wall: 'sideA'}]})
  assert.deepEqual(plain(checks.run(model).map(h => h.level)), ['viktig', 'tips'])
})

test('overview counts openings and sums areas per zone, level and room', () => {
  const ground = rooms.split('y', .25, rooms.leaf('Kontor'), rooms.leaf())
  const z = {...zone('Verksted', 100, ground), mezzanine: true}
  const model = sketch({zones: [z], parts: {sideA: {type: 'wing', share: .5, position: 0, depth: 4, height: 3}},
    openings: [{type: 'window', count: 3, width: 1, height: 1, wall: 'sideA'}, {type: 'gate', count: 1, width: 4, height: 3, wall: 'front'}]})
  const o = checks.overview(model)
  assert.deepEqual({...o.counts}, {window: 3, door: 0, gate: 1})
  assert.equal(o.footprint, 80)
  assert.equal(o.enclosed, 100) // 80 + wing 5 × 4
  assert.equal(o.floorArea, 140) // + mezzanine 10 × 4
  assert.deepEqual(plain(o.zones[0].levels.map(l => [l.level, l.area])), [['ground', 80], ['deck', 40]])
  assert.deepEqual(plain(o.zones[0].levels[0].rooms.map(r => [r.name, r.area])), [['Kontor', 20], ['Verksted', 60]])
  const rows = checks.rows(o).map(r => r.label + ' ' + r.value)
  assert.ok(rows.includes('Mål (L × B × H) 10 × 8 × 4 m'))
  assert.ok(rows.includes('Sidefløy · Langside A 20 m²'))
  assert.ok(rows.includes('Mesanin 40 m²'))
  assert.ok(rows.includes('Vinduer 3'))
})
