import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The plan drawing's content: inner doors and access, inner walls, room labels, uses, wall names and stair steps.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-bodies.js', 'js/sketch-checks.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.stairs=ferroStairs;this.bodies=ferroBodies;this.checks=ferroChecks', ctx)
const {rooms, stairs, bodies, checks} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const hall = (extra = {}) => ({length: 20, width: 10, height: 4, roof: 'gable', rooms: [], openings: [], parts: {}, ...extra})
const room = (id, x, y, w, d, extra = {}) => ({id, level: 'ground', x, y, w, d, name: '', use: 'Kontor', ...extra})

test('every room gets one door by itself, in its longest wall facing free floor, never in an outer wall', () => {
  const office = room(1, 0, 0, 5, 4), wc = room(2, 5, 0, 2, 2, {name: 'WC', use: 'WC'})
  const m = hall({rooms: [office, wc]})
  // Kontor stands in the corner: its free walls are x1 (partly against the WC) and y1 (5 m of open hall).
  assert.deepEqual(plain(rooms.doorOf(m, m.rooms, office)), {side: 'y1', t: 2, w: .9, into: 'free'})
  const d = rooms.doorOf(m, m.rooms, wc)
  assert.ok(!rooms.onOuter(m, wc, d.side), 'not in the outer wall')
  // A room that fills the whole part has no wall for a door.
  const all = room(3, 0, 0, 20, 10)
  assert.equal(rooms.doorOf(m, [all], all), null)
})

test('a room with no free floor opens into its neighbour', () => {
  const a = room(1, 0, 0, 4, 10), b = room(2, 4, 0, 16, 10)
  const m = hall({rooms: [a, b]})
  assert.deepEqual(plain(rooms.doorOf(m, m.rooms, a)), {side: 'x1', t: 4.5, w: .9, into: 'room'})
})

test('a door the visitor dragged stays where it was put, on the 0,1 m grid, and goes back to automatic when its wall is outer', () => {
  const r = room(1, 0, 0, 5, 4), m = hall({rooms: [r]})
  r.door = plain(rooms.dragDoor(m, m.rooms, r, 5.2, 2.63))
  assert.deepEqual(r.door, {side: 'x1', t: 2.2})
  assert.deepEqual(plain(rooms.doorOf(m, m.rooms, r)), {side: 'x1', t: 2.2, w: .9, into: 'free'})
  // Moved against Bakre gavl, x1 becomes an outer wall: the door finds another wall.
  r.x = 15
  assert.notEqual(rooms.doorOf(m, m.rooms, r).side, 'x1')
  // Doors survive a link.
  assert.deepEqual(plain(rooms.restore([{...r, x: 0}], m)[0].door), {side: 'x1', t: 2.2})
})

test('a room without an inner door is reached through an outer door in a wall it stands against, else the checks say so', () => {
  const r = room(1, 0, 0, 20, 10), m = hall({rooms: [r]})
  assert.equal(rooms.reachable(m, m.rooms, r, []), false)
  assert.equal(rooms.reachable(m, m.rooms, r, [{type: 'door', wall: 'sideA', start: 3, end: 4}]), true)
  assert.equal(rooms.reachable(m, m.rooms, r, [{type: 'window', wall: 'sideA', start: 3, end: 4}]), false)
  const hints = checks.run(m).map(h => h.id)
  assert.ok(hints.includes('access-1'))
  m.openings.push({type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: 5})
  assert.ok(!checks.run(m).some(h => h.id === 'access-1'))
})

test('inner walls are drawn once along shared edges, not along outer walls, with a gap at each door', () => {
  const m = hall({rooms: [room(1, 0, 0, 5, 4), room(2, 5, 0, 2, 2)]})
  const runs = plain(rooms.wallRuns(m, m.rooms, 'ground'))
  assert.ok(!runs.some(q => q.at === 0), 'nothing on the outer walls')
  // The shared edge x = 5 is one run, from 0 to 4 (Kontor's side is the longer one).
  assert.deepEqual(runs.filter(q => q.axis === 'y' && q.at === 5), [{axis: 'y', at: 5, start: 0, end: 4}])
  // Kontor's door at 2–2,9 m on y = 4 leaves a gap there.
  assert.deepEqual(runs.filter(q => q.axis === 'x' && q.at === 4), [{axis: 'x', at: 4, start: 0, end: 2}, {axis: 'x', at: 4, start: 2.9, end: 5}])
  // A mezzanine has no walls.
  assert.deepEqual(plain(rooms.wallRuns(m, [room(3, 0, 0, 5, 4, {level: 'deck'})], 'deck')), [])
})

test('a room label: name, size and area as large as fits, lines dropped from the bottom, two lines for a long name, … only at the smallest size', () => {
  const extra = ['5 × 4 m', '20 m²']
  assert.deepEqual(plain(rooms.labelLines('Kontor', extra, 120, 80)), {size: 13, lines: ['Kontor', '5 × 4 m', '20 m²']})
  // Room for one line only: the name alone.
  assert.deepEqual(plain(rooms.labelLines('Kontor', extra, 120, 17)).lines, ['Kontor'])
  // A long name wraps to two lines before it gets smaller or cut.
  const long = plain(rooms.labelLines('Spiserom for ansatte', extra, 100, 80))
  assert.deepEqual(long.lines.slice(0, 2), ['Spiserom for', 'ansatte'])
  assert.ok(!long.lines.join('').includes('…'))
  // Too small even at 8: cut with «…».
  const cut = plain(rooms.labelLines('Teknisk rom og tavlerom', extra, 30, 12))
  assert.equal(cut.size, 8)
  assert.ok(cut.lines[0].endsWith('…'))
  assert.deepEqual(plain(rooms.labelLines('WC', extra, 4, 4)).lines, [])
})

test('uses: ten of them, chosen from the name, each with its own colour; WC, Bod, Teknisk rom and Garderobe may be small', () => {
  assert.deepEqual(plain(rooms.uses), ['Kontor', 'Møterom', 'Spiserom', 'Garderobe', 'WC', 'Teknisk rom', 'Bod', 'Lager', 'Verksted', 'Annet'])
  assert.equal(rooms.useFor('Kontor 2'), 'Kontor')
  assert.equal(rooms.useFor('Toalett'), 'WC')
  assert.equal(rooms.useFor('teknisk'), 'Teknisk rom')
  assert.equal(rooms.useFor('Showroom'), '')
  const colours = rooms.uses.map(u => rooms.color({level: 'ground', use: u}))
  assert.equal(new Set(colours).size, colours.length)
  assert.ok(!colours.includes(rooms.color({level: 'deck'})), 'a mezzanine has its own tone')
  const m = hall({rooms: [room(1, 0, 0, 2, 2, {name: 'WC', use: 'WC'}), room(2, 5, 0, 2, 2, {name: 'Lite kontor'})]})
  const ids = checks.run(m).map(h => h.id)
  assert.ok(!ids.includes('small-1') && ids.includes('small-2'))
  // An older sketch keeps a use that is no longer offered.
  assert.equal(rooms.restore([room(1, 0, 0, 3, 3, {use: 'Produksjon'})], hall())[0].use, 'Produksjon')
})

test('wall names follow a turned part: the walls it is measured from are named as they face on the whole building', () => {
  for (const w of ['front', 'back', 'sideA', 'sideB']) assert.equal(bodies.globalSide(0, w), w)
  assert.equal(bodies.globalSide(2, 'front'), 'back')
  assert.equal(bodies.globalSide(2, 'sideB'), 'sideA')
  for (const turn of [1, 3]) {
    const names = ['front', 'back', 'sideA', 'sideB'].map(w => bodies.globalSide(turn, w))
    assert.equal(new Set(names).size, 4)
    assert.ok(names[0].startsWith('side'), 'a quarter turn puts the gable on a long side')
  }
})

test('a stair has a step for every 18 cm it climbs and a 25 cm tread between them', () => {
  assert.equal(stairs.risers(3), 17)
  assert.equal(stairs.run(3), 4)
  assert.equal(stairs.risers(.36), 2)
  assert.equal(stairs.run(.5), 1.2)
})
