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
  assert.ok(!('sill' in list[1]), 'doors stand on the floor')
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
