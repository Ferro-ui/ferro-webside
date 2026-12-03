import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Pure helpers behind editing on the model: placing, dragging and pinning openings, resizing and removing rooms.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-checks.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.openings=ferroOpenings;this.rooms=ferroRooms;this.checks=ferroChecks', ctx)
const {openings, rooms, checks} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const hall = (list, extra = {}) => ({length: 10, width: 8, height: 4, roof: 'gable', openings: list, ...extra})

test('snap keeps an opening on its wall, 0.3 m from each corner, on a 0.1 m grid', () => {
  const m = hall([])
  assert.equal(openings.snap(m, 'sideA', 2.34, 1.2), 2.3)
  assert.equal(openings.snap(m, 'sideA', 2.36, 1.2), 2.4)
  assert.equal(openings.snap(m, 'sideA', -3, 1.2), .3)
  assert.equal(openings.snap(m, 'sideA', 9.5, 1.2), 8.5) // 10 − 0.3 − 1.2
  assert.equal(openings.snap(m, 'front', 3, 7.8), .1) // wider than the room between corners: centred
})

test('fromLeft mirrors Langside B and Bakre gavl, as drawn in the facade', () => {
  const m = hall([])
  assert.equal(openings.fromLeft(m, 'sideA', 2, 1), 2)
  assert.equal(openings.fromLeft(m, 'sideB', 2, 1), 7)
  assert.equal(openings.fromLeft(m, 'back', 1, 2), 5)
  assert.equal(openings.fromLeft(m, 'back', openings.fromLeft(m, 'back', 1, 2), 2), 1)
})

test('pin turns an evenly spread group into single openings at the same places', () => {
  const m = hall([{type: 'window', count: 3, width: 1, height: 1, wall: 'sideA'}, {type: 'gate', count: 1, width: 4, height: 3, wall: 'front'}])
  const before = plain(openings.layout(m).placed.filter(p => p.wall === 'sideA').map(p => p.start))
  const map = openings.pin(m, 'sideA')
  assert.equal(m.openings.length, 4)
  assert.deepEqual(plain(m.openings.filter(g => g.wall === 'sideA').map(g => [g.count, g.x])), before.map(x => [1, x]))
  assert.equal(map(0, 2), 2)
  assert.equal(map(1, 0), 3, 'groups on other walls move along')
  assert.ok(!('x' in m.openings[3]), 'other walls stay automatic')
  assert.ok(openings.pinned(m, 'sideA'))
})

test('placeAt centres a new opening at the click and pins the wall', () => {
  const m = hall([{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA'}])
  const i = openings.placeAt(m, 'window', 'sideA', 7)
  assert.equal(m.openings[i].x, 6.4) // 7 − 1.2 / 2
  assert.ok(m.openings.every(g => Number.isFinite(g.x)))
  const near = openings.placeAt(m, 'window', 'sideB', .1)
  assert.equal(m.openings[near].x, .3, 'clicks near the corner respect the corner rule')
})

test('placeAt shrinks a gate that would not fit on a short wall or under the eaves', () => {
  const m = hall([], {length: 5, width: 4, height: 3})
  const g = m.openings[openings.placeAt(m, 'gate', 'front', 2)]
  assert.ok(g.width <= 4 - .6)
  assert.ok(g.height <= 3.6)
})

test('duplicate puts the copy to the right, or to the left at the end of the wall', () => {
  const m = hall([{type: 'window', count: 1, width: 1, height: 1, wall: 'sideA', x: 1}])
  assert.equal(m.openings[openings.duplicate(m, 0)].x, 2.5)
  m.openings[0].x = 8.5
  assert.equal(m.openings[openings.duplicate(m, 0)].x, 7)
})

test('restore keeps x and sill, and drops a half-pinned wall back to automatic', () => {
  const saved = {openings: [
    {type: 'window', count: 1, width: 1, height: 1, wall: 'sideA', x: 2, sill: 1.1},
    {type: 'door', count: 1, width: 1, height: 2, wall: 'sideA', x: 5, sill: 1},
    {type: 'window', count: 1, width: 1, height: 1, wall: 'front', x: 2},
    {type: 'window', count: 2, width: 1, height: 1, wall: 'front'}]}
  const list = plain(openings.restore(saved, hall([])))
  assert.deepEqual(list[0], {type: 'window', count: 1, width: 1, height: 1, wall: 'sideA', x: 2, sill: 1.1})
  assert.equal(list[1].sill, 1, 'a raised door keeps its threshold')
  assert.ok(!('x' in list[2]) && !('x' in list[3]))
})

test('old saved openings without positions load unchanged and lay out evenly', () => {
  const old = [{type: 'window', count: 2, width: 1, height: 1, wall: 'sideA'}]
  const list = openings.restore({openings: old}, hall([]))
  assert.deepEqual(plain(list), old)
  assert.deepEqual(plain(openings.layout(hall(list)).placed.map(p => [p.start, p.group, p.copy])), [[8 / 3, 0, 0], [8 / 3 * 2 + 1, 0, 1]])
})

test('a window with a sill is drawn from the sill up', () => {
  const p = openings.layout(hall([{type: 'window', count: 1, width: 1, height: 1, wall: 'sideA', x: 2, sill: .8}])).placed[0]
  assert.deepEqual([p.bottom, p.top, p.start], [.8, 1.8, 2])
})

test('hand-placed openings: overlap and corner checks use the real positions', () => {
  const door = {type: 'door', count: 1, width: 1, height: 2, wall: 'sideB', x: 4}
  const ok = hall([door, {type: 'window', count: 1, width: 1, height: 1, wall: 'sideB', x: 6}])
  assert.deepEqual(plain(checks.run(hallWithZone(ok)).map(h => h.id)), [])
  const clash = hall([door, {type: 'window', count: 1, width: 1, height: 1, wall: 'sideB', x: 4.5}])
  const h = checks.run(hallWithZone(clash)).find(h => h.id === 'overlap-sideB')
  assert.equal(h.target.prop, 'left')
  const tight = hall([door, {type: 'window', count: 1, width: 1, height: 1, wall: 'sideB', x: 8.9}])
  assert.ok(checks.run(hallWithZone(tight)).some(h => h.id === 'corner-sideB'))
})

test('a window whose sill pushes it through the eaves is flagged at the sill', () => {
  const m = hall([{type: 'door', count: 1, width: 1, height: 2, wall: 'sideB'}, {type: 'window', count: 1, width: 1, height: 1.5, wall: 'sideA', x: 2, sill: 3}])
  const h = checks.run(hallWithZone(m)).find(h => h.id === 'tall-1')
  assert.equal(h.target.prop, 'sill')
})

function hallWithZone(m) {
  const leaf = rooms.leaf()
  return {...m, stories: 1, parts: {}, zoneTree: 0, zones: [{name: 'Lager', share: 100, loft: false, mezzanine: false, loftWidth: 50, loftLength: 100,
    depth: 50, deckLength: 100, deckX: 0, deckY: 0, layouts: {ground: leaf, deck: leaf, second: leaf, third: leaf, loft: leaf}}]}
}

test('resize moves the nearest wall across the axis', () => {
  const tree = rooms.split('x', .5, rooms.split('y', .5, rooms.leaf('A'), rooms.leaf('B')), rooms.leaf('C'))
  assert.ok(rooms.resize(tree, '01', 'x', 1.2)) // A/B column from 50 % to 60 % of the length
  assert.equal(tree.ratio, .6)
  assert.ok(rooms.resize(tree, '1', 'x', .5)) // C from 40 % to 20 %
  assert.equal(tree.ratio, .8)
  assert.ok(rooms.resize(tree, '00', 'y', 1.5))
  assert.equal(tree.children[0].ratio, .75)
  assert.ok(!rooms.resize(tree, '1', 'y', 2), 'C spans the whole width')
  assert.deepEqual(plain(rooms.size(tree, '00', 10, 8)), {w: 8, h: 6})
})

test('merge gives the space to the neighbour and returns its path', () => {
  const zone = {layouts: {ground: rooms.split('x', .3, rooms.leaf('Kontor'), rooms.split('y', .5, rooms.leaf('WC'), rooms.leaf('Lager')))}}
  assert.equal(rooms.merge(zone, 'ground', '10'), '1')
  assert.deepEqual(plain(zone.layouts.ground.children[1]), {name: 'Lager'})
  assert.equal(rooms.merge(zone, 'ground', ''), null)
})

test('moveTo keeps a hand-placed opening on a 0.1 m grid, 0.3 m from the corners and clear of its neighbours', () => {
  // A 10 m long wall with a door at 2–3 m and a window at 6–7.2 m.
  const m = hall([{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: 2}, {type: 'window', count: 1, width: 1.2, height: 1.2, wall: 'sideA', x: 6}])
  assert.equal(openings.moveTo(m, 0, 2.43), 2.4)
  assert.equal(openings.moveTo(m, 0, -5), .3, 'stops 0.3 m from the corner')
  assert.equal(openings.moveTo(m, 0, 5.8), 4.7, 'stops 0.3 m before the window: 6 − 0.3 − 1')
  assert.equal(openings.moveTo(m, 1, 0), 3.3, 'the window stops 0.3 m after the door')
  assert.equal(openings.moveTo(m, 1, 99), 8.5, '10 − 0.3 − 1.2')
  assert.deepEqual(plain(openings.room(m, 0)), {lo: .3, hi: 5.7})
  // Openings on other walls do not block.
  m.openings.push({type: 'gate', count: 1, width: 4, height: 3, wall: 'front', x: 2})
  assert.equal(openings.moveTo(m, 0, 4), 4)
  // An opening already too close keeps its place instead of jumping.
  const tight = hall([{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: .1}])
  assert.equal(openings.moveTo(tight, 0, .1), .1)
})

test('lift keeps the height above the floor between the floor and the roof line', () => {
  const m = hall([{type: 'window', count: 1, width: 1.2, height: 1.2, wall: 'sideA', x: 2}, {type: 'gate', count: 1, width: 3, height: 3, wall: 'sideB', x: 2}])
  assert.equal(openings.sill(m, m.openings[0]), 1.4, 'a window starts mid-wall: (4 − 1.2) / 2')
  assert.equal(openings.sill(m, m.openings[1]), 0, 'a gate starts on the floor')
  assert.equal(openings.lift(m, 0, 2.04), 2)
  assert.equal(openings.lift(m, 0, -1), 0)
  assert.equal(openings.lift(m, 0, 9), 2.8, 'eave 4 m − 1.2 m window')
  assert.equal(openings.sillMax(m, 1), 1)
  m.openings[1].sill = openings.lift(m, 1, .5)
  assert.equal(openings.layout(m).placed.find(p => p.type === 'gate').bottom, .5, 'a raised gate is drawn raised')
  assert.equal(plain(openings.tidy(m.openings))[1].sill, .5, 'a threshold survives a share link')
})

test('resize keeps an opening inside its free stretch and under the roof line', () => {
  const m = hall([{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: 2}, {type: 'window', count: 1, width: 1.2, height: 1.2, wall: 'sideA', x: 6}])
  assert.deepEqual(plain(openings.sizeLimits(m, 0)), {width: 5.4, height: 4})
  openings.resize(m, 0, {width: 3})
  assert.deepEqual([m.openings[0].x, m.openings[0].width], [2, 3], 'grows to the right while there is room')
  openings.resize(m, 0, {width: 5})
  assert.deepEqual([m.openings[0].x, m.openings[0].width], [.7, 5], 'slides left when it meets the window')
  openings.resize(m, 0, {width: 50})
  assert.deepEqual([m.openings[0].x, m.openings[0].width], [.3, 5.4], 'no wider than corner to window')
  openings.resize(m, 0, {height: 9})
  assert.equal(m.openings[0].height, 4, 'no higher than the eave')
  m.openings[1].sill = 2
  openings.resize(m, 1, {height: 3})
  assert.equal(m.openings[1].height, 2, 'the sill takes its part of the wall')
  // Under the gable the clear height follows the roof: a centred gate may go higher than the eave.
  const g = hall([{type: 'gate', count: 1, width: 2, height: 3, wall: 'front', x: 3}])
  assert.ok(openings.sizeLimits(g, 0).height > 4)
})

test('a new or duplicated opening goes to the nearest free place on the wall, not over another one', () => {
  const m = hall([])
  const door = openings.placeAt(m, 'door', 'sideA', 5) // 4.5–5.5
  assert.equal(m.openings[door].x, 4.5)
  const win = openings.placeAt(m, 'window', 'sideA', 5)
  const w = m.openings[win]
  assert.ok(w.x + w.width <= 4.5 - .3 + 1e-9 || w.x >= 5.5 + .3 - 1e-9, 'clear of the door: ' + w.x)
  assert.ok([3, 5.8].includes(w.x), 'right beside the door, 0.3 m away: ' + w.x)
  const copy = m.openings[openings.duplicate(m, win)]
  const row = m.openings.map(o => [o.x, o.x + o.width]).sort((a, b) => a[0] - b[0])
  assert.ok(row.every((r, i) => i === 0 || r[0] >= row[i - 1][1] + .3 - 1e-9), JSON.stringify(row))
  assert.ok(copy.x >= .3 && copy.x + copy.width <= 9.7 + 1e-9)
  // A full wall leaves the opening where it was asked for; the checks then explain the overlap.
  const full = hall([{type: 'gate', count: 1, width: 9.4, height: 3, wall: 'sideB', x: .3}])
  assert.equal(full.openings[openings.placeAt(full, 'door', 'sideB', 5)].x, 4.5)
})

test('a stretch covered by another building part takes no openings: they move aside or go', () => {
  const m = hall([{type: 'window', count: 1, width: 1, height: 1, wall: 'sideA', x: 4}, {type: 'gate', count: 1, width: 4, height: 3, wall: 'front', x: 2}],
    {covered: {sideA: [[3, 7]], front: [[0, 8]], back: [], sideB: []}})
  const gone = plain(openings.clearCovered(m))
  assert.deepEqual(gone, [{type: 'gate', wall: 'front'}], 'the gable is covered all the way: the gate goes')
  assert.equal(m.openings.length, 1)
  assert.equal(m.openings[0].x, 1.7, 'the window moves to the nearest free place, 0.3 m clear of the junction')
  assert.ok(openings.onCovered(m, 'sideA', 2, 3.5))
  // A new opening never lands on the covered stretch.
  const i = openings.placeAt(m, 'door', 'sideA', 5)
  assert.ok(!openings.onCovered(m, 'sideA', m.openings[i].x, m.openings[i].x + m.openings[i].width))
})
