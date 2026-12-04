import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Section A–A (js/sketch-section.js): the cut across a building part with its concrete, walls, roof and the steel frame
// seen beyond the cut, as plain primitives for the printed sheet F-40.01.
const files = ['js/openings.js', 'js/room-plan.js', 'js/sketch-frame.js', 'js/sketch-steel.js', 'js/sketch-section.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.X=ferroSection', ctx)
const {X} = ctx
const hall = (extra = {}) => ({length: 50, width: 30, height: 8, roof: 'gable', purpose: 'Lager', rooms: [], openings: [], parts: {}, ...extra})
const plain = v => JSON.parse(JSON.stringify(v))
const keys = list => list.reduce((c, p) => ({...c, [p.key]: (c[p.key] || 0) + 1}), {})
const finite = list => list.every(p => p.points.every(pt => pt.length === 2 && pt.every(Number.isFinite)))

test('a 50 × 30 × 8 Lager is a truss hall: chords and diagonals, only the two wall columns', () => {
  const m = hall(), list = X.section(m, 25), k = keys(list)
  assert.ok(k.diagonal > 4, 'truss diagonals')
  assert.ok(k.chord > 0)
  assert.ok(!k.beam, 'no roof beam band')
  const columnYs = [...new Set(list.filter(p => p.key === 'column' && p.points[0][0] === p.points[1][0]).map(p => Math.round(p.points[0][0])))]
  assert.deepEqual(columnYs.sort((a, b) => a - b), [0, 30], 'no inner column lines')
  assert.ok(finite(list))
})

test('a 20 × 10 × 5 hall is a beam hall: a beam band under the roof, no truss', () => {
  const list = X.section(hall({length: 20, width: 10, height: 5}), 10), k = keys(list)
  assert.ok(k.beam >= 1)
  assert.ok(!k.diagonal && !k.chord)
  assert.equal(k.column, 6, 'two columns as two lines and a cap')
  assert.ok(finite(list))
})

test('level marks read like the facades: ±0,000, gesims +8,000, møne 8 + 15·tan 10°', () => {
  const marks = plain(X.levels(hall()).map(m => m.caption))
  const ridge = (8 + 15 * Math.tan(10 * Math.PI / 180)).toFixed(3).replace('.', ',')
  assert.deepEqual(marks, ['UK brystning −0,300', 'OK ferdig gulv ±0,000', 'OK brystning +0,900', 'Gesims +8,000', 'Møne +' + ridge])
  assert.equal(ridge, '10,645')
  assert.deepEqual(plain(X.levels(hall({base: false, roof: 'flat'})).map(m => m.caption)), ['OK ferdig gulv ±0,000', 'Gesims +8,000'])
})

test('concrete and insulation are hatched; terrain gets earth tufts', () => {
  const list = X.section(hall(), 25)
  assert.ok(list.some(p => p.hatch === 'concrete' && p.key === 'slab'))
  assert.equal(list.filter(p => p.hatch === 'concrete' && p.key === 'base').length, 2)
  assert.equal(list.filter(p => p.hatch === 'insulation' && p.key === 'wall').length, 2)
  assert.ok(list.some(p => p.hatch === 'insulation' && p.key === 'roof'))
  assert.equal(list.filter(p => p.hatch === 'earth').length, 2)
  assert.ok(list.filter(p => p.key === 'wall').every(p => p.pen === 'cut'))
  assert.ok(list.filter(p => ['column', 'chord', 'diagonal', 'beam'].includes(p.key)).every(p => p.pen === 'visible'))
})

test('mono and flat roofs and a building without a base: no NaN, no base wall', () => {
  for (const extra of [{roof: 'mono'}, {roof: 'flat'}, {base: false}, {roof: 'mono', width: 10, length: 20, height: 5}, {roof: 'flat', width: 10, base: false}]) {
    const list = X.section(hall(extra), 20)
    assert.ok(finite(list), JSON.stringify(extra))
    assert.ok(!JSON.stringify(list).includes('null'))
    assert.equal(list.some(p => p.key === 'base'), extra.base !== false, JSON.stringify(extra))
    assert.ok(list.some(p => ['chord', 'beam'].includes(p.key)), 'roof steel ' + JSON.stringify(extra))
  }
  // A mono roof is high on Langside A (y = width).
  const mono = X.section(hall({roof: 'mono'}), 25).find(p => p.key === 'roofOutline')
  assert.ok(mono.points[1][1] > mono.points[0][1])
})

test('the clear height is the underside of the lowest roof steel', () => {
  const truss = X.clearHeight(hall()), beam = X.clearHeight(hall({length: 20, width: 10, height: 5}))
  assert.ok(truss > 6 && truss < 8, String(truss))
  assert.ok(beam > 4 && beam < 5, String(beam))
})

test('a mezzanine cut by the section is a slab band at its height; one beside the cut is left out', () => {
  const deck = {id: 1, level: 'deck', x: 20, y: 0, w: 10, d: 8, height: 3, use: 'Lager', name: ''}
  const list = X.section(hall({rooms: [deck]}), 25)
  const slab = list.find(p => p.key === 'deck')
  assert.ok(slab && slab.points.some(pt => Math.abs(pt[1] - 3) < 1e-6))
  assert.ok(!X.section(hall({rooms: [deck]}), 40).some(p => p.key === 'deck'))
})
