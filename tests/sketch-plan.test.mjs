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

test('uses: thirteen of them, chosen from the name, each with its own colour; WC, Bod, Teknisk rom and Garderobe may be small', () => {
  assert.deepEqual(plain(rooms.uses), ['Kontor', 'Møterom', 'Spiserom', 'Garderobe', 'WC', 'Teknisk rom', 'Bod', 'Lager', 'Verksted', 'Gang', 'Vindfang/Hall', 'Åpent areal', 'Annet'])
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

test('heights: a room reaches the floor over it less 0,4 m of build-up; a mezzanine keeps 2,2 m from a storey over or under it', () => {
  const upper = room(2, 0, 0, 7, 4, {level: 'second'}), office = room(1, 0, 0, 5, 4)
  const m = hall({height: 6, rooms: [office, upper]})
  assert.equal(rooms.heightLimit(m, office), 2.6)
  assert.equal(rooms.roomHeight(m, {...office, height: 5}), 2.6, 'a set height never reaches into the floor above')
  // A mezzanine at +3,0 over the same place as 2. etasje (+3,0) does not fit; moved clear of it, it does.
  const deck = room(3, 0, 0, 6, 4, {level: 'deck', height: 3})
  assert.equal(rooms.fits(m, m.rooms, deck), false)
  assert.equal(rooms.fits(m, m.rooms, {...deck, x: 10}), true)
  assert.equal(rooms.fits({...m, height: 9}, m.rooms, {...deck, height: 3.5}), false, '0,5 m apart is too close too')
  // The room under a mezzanine reaches up to the deck less its build-up.
  const low = hall({height: 6, rooms: [room(4, 10, 0, 4, 4), {...deck, x: 10}]})
  assert.equal(rooms.roomHeight(low, low.rooms[0]), 2.6)
})

test('a room that no longer fits after the part got smaller is kept, flagged and left out of the areas', () => {
  const list = [room(1, 0, 0, 8, 10, {name: 'Lager'}), room(2, 10, 0, 8, 10, {name: 'Spiserom'})]
  const m = hall({length: 12, rooms: list})
  rooms.fitInside(m, list)
  assert.equal(list.length, 2)
  assert.deepEqual([...rooms.misfits(m)], [2])
  const o = checks.overview(m)
  assert.equal(o.levels[0].rooms.length, 1, 'only the room that fits is summed')
  assert.ok(checks.run(m).some(h => h.id === 'misfit-2' && h.level === 'viktig' && /får ikke plass/.test(h.text)))
  // Dragged, it is not held back where it stands.
  assert.deepEqual(plain(rooms.move(m, list, 2, {x: 3, y: 0})), {x: 3, y: 0, blocked: true})
})

test('a loft is offered only with 1,9 m of headroom over 2 m, and only that floor is counted', () => {
  const low = hall({width: 10, height: 4, ridgeRise: 1.4})
  assert.equal(rooms.loftBand(low), null)
  assert.equal(rooms.loftUseful(low), false)
  const steep = hall({width: 10, height: 4, ridgeRise: 4})
  assert.deepEqual(plain(rooms.loftBand(steep)), [2.375, 7.625])
  assert.equal(rooms.loftUseful(steep), true)
  assert.equal(rooms.loftArea(steep, {x: 0, y: 0, w: 20, d: 10}), 105)
  const m = {...steep, rooms: [room(1, 0, 2.5, 20, 5, {level: 'loft'})]}
  const [s] = plain(stairs.place(m))
  assert.ok(!s.missing && s.inside && s.y <= 5 && s.y + s.d >= 5, 'the stair comes up under the ridge: ' + JSON.stringify(s))
})

test('a stair goes inside the platform along a free edge when there is no floor beside it, and never in front of a door', () => {
  const deck = room(1, 8.7, 0, 8.8, 10, {level: 'deck', height: 3})
  const m = hall({length: 17.5, height: 6, rooms: [room(2, 0, 0, 4.6, 10), room(3, 4.6, 0, 4.1, 10), deck]})
  const [s] = plain(stairs.place(m))
  assert.ok(!s.missing && s.inside, JSON.stringify(s))
  // A door in Fremre gavl right beside where the first stair stood: the stair takes another place.
  const open = hall({rooms: [room(1, 0, 0, 6, 4, {level: 'deck', height: 2})]})
  const first = plain(stairs.place(open))[0]
  assert.deepEqual([first.x, first.y], [.1, 4])
  const moved = plain(stairs.place({...open, openings: [{type: 'door', count: 1, width: 1.2, height: 2.1, wall: 'front', x: 4}]}))[0]
  assert.ok(moved.x >= 1.2 - 1e-6 || moved.y + moved.d <= 4 + 1e-6 || moved.y >= 5.2 - 1e-6, 'clear of the door: ' + JSON.stringify(moved))
  assert.notDeepEqual([moved.x, moved.y], [first.x, first.y])
})
