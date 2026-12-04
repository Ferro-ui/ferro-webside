import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The geometry of a building made of several parts: where each part stands, where parts meet, what is left outside.
const ctx = {}
vm.runInNewContext(read('js/sketch-bodies.js') + ';this.bodies=ferroBodies', ctx)
const fctx = {}
vm.runInNewContext(read('js/sketch-frame.js') + ';this.frame=ferroFrame', fctx)
const {bodies: B} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const main = {id: 1, turn: 0, length: 30, width: 15, height: 6}
const part = (extra) => ({id: 2, turn: 0, length: 12, width: 10, height: 6, attach: {to: 1, side: 'sideA', offset: 0}, ...extra})

test('a wall faces the same side after a full turn, and local and global sides are inverse', () => {
  for (const turn of [0, 1, 2, 3]) for (const wall of B.sides) assert.equal(B.localWall(turn, B.globalSide(turn, wall)), wall)
  assert.equal(B.globalSide(0, 'sideA'), 'sideA')
  assert.equal(B.globalSide(1, 'back'), 'sideA', 'a quarter turn sends the own length along +y')
  assert.equal(B.globalSide(2, 'sideA'), 'sideB')
})

test('a part stands against the wall it is attached to, at its offset', () => {
  const rects = plain(B.layout([main, part(), part({id: 3, turn: 1, length: 8, width: 6, attach: {to: 1, side: 'back', offset: 2}})]))
  assert.deepEqual(rects[0], {x0: 0, y0: 0, x1: 30, y1: 15})
  assert.deepEqual(rects[1], {x0: 0, x1: 12, y0: 15, y1: 25}, 'L-shape: flush with the corner of Langside A')
  assert.deepEqual(rects[2], {x0: 30, x1: 36, y0: 2, y1: 10}, 'a turned part: its 8 m length runs along the gable')
})

test('local and global points convert both ways for every turn', () => {
  const r = {x0: 4, y0: 2, x1: 10, y1: 12}
  for (const turn of [0, 1, 2, 3]) {
    const p = [1.5, 2.5]
    assert.deepEqual(plain(B.toLocal(r, turn, B.toGlobal(r, turn, p))).map(v => Math.round(v * 1e9) / 1e9), p)
    // The own origin is a corner of the rectangle.
    const o = B.toGlobal(r, turn, [0, 0])
    assert.ok([r.x0, r.x1].includes(o[0]) && [r.y0, r.y1].includes(o[1]))
  }
})

test('the covered stretch of a wall is found on both parts, in their own wall coordinates', () => {
  const list = [main, part({attach: {to: 1, side: 'sideA', offset: 9}})]
  const rects = B.layout(list)
  assert.deepEqual(plain(B.covered(list, rects, 0).sideA), [[9, 21]])
  assert.deepEqual(plain(B.covered(list, rects, 1).sideB), [[0, 12]])
  // A turned part names the same stretch by its own wall.
  const turned = [main, part({turn: 2, attach: {to: 1, side: 'sideA', offset: 9}})]
  const r2 = B.layout(turned)
  assert.deepEqual(plain(B.covered(turned, r2, 1).sideA), [[0, 12]], 'turned half round, its Langside A faces the main building')
})

test('the outline leaves out the shared stretch and the junction lists it', () => {
  const list = [main, part({attach: {to: 1, side: 'sideA', offset: 9}})]
  const rects = B.layout(list)
  const junctions = plain(B.junctions(rects))
  assert.deepEqual(junctions, [{a: 0, b: 1, side: 'sideA', lo: 9, hi: 21}])
  const edges = plain(B.outline(rects))
  const mainA = edges.filter(e => e.body === 0 && e.side === 'sideA')
  assert.deepEqual(mainA.map(e => [e.from[0], e.to[0]]), [[0, 9], [21, 30]])
  assert.ok(!edges.some(e => e.body === 1 && e.side === 'sideB'), 'the extension has no outer wall against the main building')
})

test('offsets stay against the wall and snap to the corners and the middle', () => {
  const r = {x0: 0, y0: 0, x1: 30, y1: 15}
  assert.deepEqual(plain(B.range(r, 'sideA', 12)), [0, 18])
  assert.deepEqual(plain(B.range(r, 'front', 20)), [-5, 0], 'a part longer than the wall covers all of it')
  assert.equal(B.snap(r, 'sideA', 12, 8.94), 9, 'the middle')
  assert.equal(B.snap(r, 'sideA', 12, .2), 0, 'the corner')
  assert.equal(B.snap(r, 'sideA', 12, 4.34), 4.3, '0.1 m grid')
  assert.equal(B.snap(r, 'sideA', 12, 40), 18)
})

test('overlapping or detached parts are reported, and restore leaves them out', () => {
  const a = part(), b = part({id: 3, attach: {to: 1, side: 'sideA', offset: 6}})
  assert.deepEqual(plain(B.problems([main, a, b])), [{kind: 'overlap', body: 2, other: 1}])
  assert.equal(B.valid([main, a]), true)
  const kept = plain(B.restore([a, b, {id: 4, turn: 0, length: 5, width: 5, height: 3, attach: {to: 9, side: 'sideA', offset: 0}}, 'x'], main))
  assert.deepEqual(kept.map(k => k.id), [2])
  assert.deepEqual(plain(B.restore(null, main)), [])
  assert.equal(kept[0].existing, false)
})

test('the roof direction against a wall gives the turn, and reads back the same way', () => {
  for (const side of B.sides) {
    for (const way of ['along', 'out']) {
      const turn = B.turnFor('gable', side, way)
      assert.equal(B.wayOf({roof: 'gable', turn, attach: {side}}), way, side + ' ' + way)
    }
    for (const way of ['toward', 'away']) {
      const turn = B.turnFor('mono', side, way)
      assert.equal(B.wayOf({roof: 'mono', turn, attach: {side}}), way, side + ' ' + way)
    }
  }
  // A lean-to on Langside A: its high side (own Langside A) faces the main building.
  assert.equal(B.globalSide(B.turnFor('mono', 'sideA', 'toward'), 'sideA'), 'sideB')
})

test('one axis grid runs over all new parts: shared lines are one axis, an existing building brings none', () => {
  const frame = {grid: b => ({frames: [0, b.length / 2, b.length], columns: [0, b.width]}), letter: i => 'ABCDEFGH'[i]}
  const list = [{...main, length: 12, width: 6}, part({length: 6, width: 4, attach: {to: 1, side: 'sideA', offset: 0}}),
    part({id: 3, existing: true, length: 5, width: 5, attach: {to: 1, side: 'back', offset: 0}})]
  const g = plain(B.grid(list, B.layout(list), frame))
  assert.deepEqual(g.numbers.map(n => [n.label, n.at]), [['1', 0], ['2', 3], ['3', 6], ['4', 12]], 'the part shares the lines at 0 and 6 m')
  assert.deepEqual(g.numbers.find(n => n.at === 0).bodies, [0, 1])
  assert.deepEqual(g.letters.map(n => [n.label, n.at]), [['A', 10], ['B', 6], ['C', 0]], 'letters start at Langside A, the junction is one axis')
  // Lines less than 0.1 m apart are one axis.
  const near = [{...main, length: 12, width: 6}, part({length: 6.05, width: 4, attach: {to: 1, side: 'sideA', offset: 0}})]
  assert.equal(plain(B.grid(near, B.layout(near), frame)).numbers.length, 4)
})

test('the merged grid honours a part\'s own bays', () => {
  const list = [{...main, length: 22.8, width: 10, bays: [5.4, 6, 6, 5.4]}]
  const g = plain(B.grid(list, B.layout(list), fctx.frame))
  assert.deepEqual(g.numbers.map(n => [n.label, n.at]), [['1', 0], ['2', 5.4], ['3', 11.4], ['4', 17.4], ['5', 22.8]])
})

test('a turned part with bays contributes letters at the custom spacing', () => {
  const list = [{...main, length: 12, width: 6}, part({turn: 1, length: 22.8, width: 4, bays: [5.4, 6, 6, 5.4], attach: {to: 1, side: 'back', offset: 0}})]
  const g = plain(B.grid(list, B.layout(list), fctx.frame))
  const at = g.letters.map(n => n.at)
  const r = plain(B.layout(list))[1]
  for (const t of [0, 5.4, 11.4, 17.4, 22.8]) assert.ok(at.some(a => Math.abs(a - (r.y0 + t)) < .06), 'letter at ' + t)
})
