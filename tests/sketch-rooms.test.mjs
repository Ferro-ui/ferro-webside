import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-checks.js', 'js/sketch-link.js']
const ctx = {TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URL, URLSearchParams}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.zones=ferroZones;this.stairs=ferroStairs;this.checks=ferroChecks;this.link=ferroSketchLink', ctx)
const {rooms, zones, stairs, checks, link} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const hall = (extra = {}) => ({length: 20, width: 10, height: 4, roof: 'gable', rooms: [], ...extra})
const room = (id, x, y, w, d, extra = {}) => ({id, level: 'ground', x, y, w, d, name: '', use: 'Kontor', ...extra})
const box = r => [r.x, r.y, r.w, r.d]

test('a room moves on the 0.1 m grid and is drawn to walls, other rooms and the centre line within 0.3 m', () => {
  const m = hall({rooms: [room(1, 5, 5, 4, 3), room(2, 12, 0, 3, 3)]})
  assert.deepEqual(plain(rooms.move(m, m.rooms, 1, {x: 5.43, y: 5.04})), {x: 5.4, y: 5, blocked: false})
  assert.equal(rooms.move(m, m.rooms, 1, {x: .25, y: 5}).x, 0, 'to the front gable')
  assert.equal(rooms.move(m, m.rooms, 1, {x: 5, y: 2.8}).y, 3, 'its top edge to the other room’s bottom edge (y 3)')
  assert.equal(rooms.move(m, m.rooms, 1, {x: 8.2, y: 6}).x, 8, 'its centre to the centre line (x 10)')
  assert.equal(rooms.move(m, m.rooms, 1, {x: 99, y: 99}).x, 16, 'stays inside the part')
})

test('a room stops at the last free place before another room and says it was blocked', () => {
  const m = hall({rooms: [room(1, 0, 0, 4, 3), room(2, 10, 0, 3, 3)]})
  const r = plain(rooms.move(m, m.rooms, 1, {x: 9, y: 0}))
  assert.deepEqual(r, {x: 6, y: 0, blocked: true})
  // Rooms on another level do not block.
  m.rooms[1].level = 'second'
  assert.deepEqual(plain(rooms.move(m, m.rooms, 1, {x: 9, y: 0})), {x: 9, y: 0, blocked: false})
})

test('a room slides along a neighbour instead of sticking to it', () => {
  const m = hall({rooms: [room(1, 0, 0, 4, 3), room(2, 4, 0, 3, 3)]})
  const r = plain(rooms.move(m, m.rooms, 1, {x: 6, y: 5}))
  assert.deepEqual(r, {x: 6, y: 5, blocked: false})
})

test('edges and corners resize with a minimum of 1 × 1 m, inside the part and clear of other rooms', () => {
  const m = hall({rooms: [room(1, 2, 2, 4, 3), room(2, 10, 0, 3, 10)]})
  assert.deepEqual(box(rooms.resize(m, m.rooms, 1, {x1: 7.23})), [2, 2, 5.2, 3])
  assert.deepEqual(box(rooms.resize(m, m.rooms, 1, {x1: 15})), [2, 2, 8, 3], 'stops at the other room')
  assert.ok(rooms.resize(m, m.rooms, 1, {x1: 15}).blocked)
  assert.deepEqual(box(rooms.resize(m, m.rooms, 1, {x0: 5.9})), [5, 2, 1, 3], 'not narrower than 1 m')
  assert.deepEqual(box(rooms.resize(m, m.rooms, 1, {x0: -3, y0: -3})), [0, 0, 6, 5], 'a corner pulled past the walls stops at them')
})

test('a new room finds a free place near where the visitor worked, a corner at first', () => {
  const m = hall({rooms: [room(1, 0, 0, 4, 3)]})
  assert.deepEqual(plain(rooms.freeSpot(m, [], 'ground', 4, 3)), {x: 0, y: 0, w: 4, d: 3})
  assert.deepEqual(plain(rooms.freeSpot(m, m.rooms, 'ground', 4, 3)), {x: 0, y: 3, w: 4, d: 3}, 'the nearest free place to the corner')
  assert.deepEqual(plain(rooms.freeSpot(m, m.rooms, 'ground', 4, 3, [20, 10])), {x: 16, y: 7, w: 4, d: 3})
  assert.deepEqual(plain(rooms.freeSpot(m, m.rooms, 'second', 4, 3)), {x: 0, y: 0, w: 4, d: 3}, 'another level is free')
  const full = hall({length: 4, width: 3, rooms: [room(1, 0, 0, 4, 3)]})
  assert.equal(rooms.freeSpot(full, full.rooms, 'ground', 4, 3), null)
})

test('the open hall is the floor no room covers, and its label goes in the biggest free stretch', () => {
  const m = hall({rooms: [room(1, 0, 0, 20, 4), room(2, 0, 4, 5, 6), room(3, 2, 2, 1, 1, {level: 'deck'})]})
  assert.equal(rooms.hall(m), 200 - 80 - 30)
  assert.deepEqual(plain(rooms.largestFree(m, m.rooms)), {x: 5, y: 4, w: 15, d: 6})
  assert.deepEqual(plain(rooms.largestFree(hall(), [])), {x: 0, y: 0, w: 20, d: 10})
  assert.deepEqual(plain(rooms.levels(m)), ['ground', 'deck'])
})

test('a storey needs 2.5 m of wall per storey, a loft a gable roof', () => {
  assert.ok(!rooms.allowed(hall({height: 4.9}), 'second'))
  assert.ok(rooms.allowed(hall({height: 5}), 'second'))
  assert.ok(!rooms.allowed(hall({height: 7}), 'third'))
  assert.ok(rooms.allowed(hall(), 'deck'))
  assert.ok(!rooms.allowed(hall({roof: 'flat'}), 'loft'))
  const two = hall({height: 6, rooms: [room(1, 0, 0, 4, 3, {level: 'second'})]})
  assert.equal(rooms.floorHeight(two, 'second'), 3)
  assert.equal(rooms.floorHeight(two, 'deck', {height: 2.4}), 2.4)
  assert.equal(rooms.roomHeight(two, room(2, 0, 0, 1, 1)), 2.6, 'a ground room reaches the floor above, less its 0,4 m build-up')
  assert.equal(rooms.roomHeight(two, room(2, 10, 5, 1, 1)), 6, 'a room with no floor over it reaches the wall top')
})

test('rooms from a link are checked: unknown levels go, rooms are kept inside, overlaps on one level go', () => {
  const kept = plain(rooms.restore([room(1, 18, 0, 4, 3), {level: 'cellar', x: 0, y: 0, w: 1, d: 1}, room(2, 17, 0, 4, 3), room(1, 0, 5, 2, 2, {level: 'deck', use: 'Spa'})], hall()))
  assert.deepEqual(kept.map(r => [r.id, r.level, r.x, r.use]), [[1, 'ground', 16, 'Kontor'], [2, 'deck', 0, 'Lager']])
  assert.deepEqual(plain(rooms.restore('x', hall())), [])
})

test('a part that gets smaller keeps its rooms inside, moved to a free place, or keeps them where they do not fit and names them', () => {
  const list = [room(1, 0, 0, 4, 3, {name: 'A'}), room(2, 14, 0, 6, 10, {name: 'B'})]
  const gone = rooms.fitInside(hall({length: 12}), list)
  assert.deepEqual(plain(list.map(box)), [[0, 0, 4, 3], [6, 0, 6, 10]], 'B moves in from the back gable')
  assert.deepEqual(plain(gone), [])
  assert.deepEqual(plain(rooms.fitInside(hall({length: 5}), list)), ['B'])
  assert.equal(list.length, 2, 'nothing is deleted')
  assert.deepEqual(plain(list.map(box)), [[0, 0, 4, 3], [0, 0, 6, 10]], 'nor made smaller')
  assert.deepEqual([...rooms.misfits(hall({length: 5}), list)], [2])
})

test('a stair stands at the edge of a mezzanine, on free floor, climbing towards it', () => {
  const m = hall({rooms: [room(1, 0, 0, 6, 4, {level: 'deck', height: 2})]})
  const [s] = plain(stairs.place(m))
  assert.equal(s.to, 1)
  assert.equal(s.rise, 2)
  // 2 m in 12 steps of 16,7 cm over 11 treads of 25 cm: a run of 2,75 m, drawn as 2,8 m.
  assert.deepEqual([s.x, s.y, s.w, s.d, s.up], [.1, 4, 1, 2.8, 'y-'])
  // A ground room under that edge pushes the stair along it.
  m.rooms.push(room(2, 0, 4, 2, 3))
  const [t] = plain(stairs.place(m))
  assert.ok(t.x >= 2 && t.y === 4, JSON.stringify(t))
})

test('rooms side by side on the second storey share one stair', () => {
  const m = hall({height: 6, rooms: [room(1, 0, 0, 4, 3, {level: 'second'}), room(2, 4, 0, 4, 3, {level: 'second'}), room(3, 0, 7, 3, 3, {level: 'second'})]})
  assert.equal(stairs.place(m).length, 2)
})

// Three sketches as the older tool saved them: zones with shares, a row of rooms in a zone, a mezzanine and a loft.
const oldSplit = {length: 20, width: 10, height: 4, roof: 'gable', stories: 1, purpose: 'Lager',
  zoneTree: {axis: 'x', first: 0, second: 1}, zones: [{name: 'Lager', share: 60, layouts: {ground: {name: ''}}}, {name: 'Kontor', share: 40}]}
const oldRow = {length: 24, width: 12, height: 5, roof: 'mono', stories: 1, purpose: 'Verksted', zoneTree: 0,
  zones: [{name: 'Verksted', share: 100, layouts: {ground: {axis: 'y', ratio: .65, children: [{name: 'Åpent areal'},
    {axis: 'x', ratio: 1 / 3, children: [{name: 'Kontor 1'}, {axis: 'x', ratio: .5, children: [{name: 'Kontor 2'}, {name: 'WC'}]}]}]}}}]}
const oldDeck = {length: 20, width: 10, height: 6, roof: 'gable', stories: 1, purpose: 'Produksjon', zoneTree: 0,
  zones: [{name: 'Produksjon', share: 100, mezzanine: true, deckLength: 50, depth: 40, deckX: 10, deckY: 0,
    loft: true, loftWidth: 50, loftLength: 100, loftInsulation: 'Isolert',
    layouts: {ground: {name: ''}, deck: {axis: 'x', ratio: .5, children: [{name: 'Arkiv'}, {name: ''}]}, loft: {name: 'Loftlager'}}}]}
const convert = old => plain(rooms.restore(zones.toRooms(old), old))
const rect = r => [r.level, r.x, r.y, r.w, r.d, r.name, r.use]

test('an old zone split opens with the second zone as a room and the first as the open hall', () => {
  const list = convert(oldSplit)
  assert.deepEqual(list.map(rect), [['ground', 12, 0, 8, 10, '', 'Kontor']])
  assert.equal(rooms.hall({...oldSplit, rooms: list}), 120)
})

test('an old row of rooms along Langside A opens as three rooms at their places, the rest is the open hall', () => {
  const list = convert(oldRow)
  assert.deepEqual(list.map(rect), [['ground', 0, 7.8, 8, 4.2, 'Kontor 1', 'Verksted'], ['ground', 8, 7.8, 8, 4.2, 'Kontor 2', 'Verksted'], ['ground', 16, 7.8, 8, 4.2, 'WC', 'Verksted']])
  assert.equal(rooms.hall({...oldRow, rooms: list}), 187.2)
})

test('an old mezzanine and loft open as platforms at their places, with the deck height and insulation they had', () => {
  const list = convert(oldDeck)
  assert.deepEqual(list.map(rect), [['deck', 2, 0, 5, 4, 'Arkiv', 'Produksjon'], ['deck', 7, 0, 5, 4, '', 'Produksjon'], ['loft', 0, 2.5, 20, 5, 'Loftlager', 'Produksjon']])
  assert.deepEqual(list.map(r => r.height ?? r.insulation), [3, 3, 'Isolert'])
  const o = checks.overview({...oldDeck, rooms: list, openings: [], parts: {}})
  // The loft stays, but under a ridge 1,4 m above the eaves none of it has 1,9 m of headroom: it adds no floor area.
  assert.equal(o.floorArea, 200 + 40)
  assert.ok(checks.run({...oldDeck, rooms: list, openings: [], parts: {}}).some(h => h.id === 'loft-low'))
})

test('an old sketch with two storeys keeps the upper floor as rooms on 2. etasje', () => {
  const list = convert({...oldSplit, height: 6, stories: 2})
  assert.deepEqual(list.filter(r => r.level === 'second').map(rect), [['second', 0, 0, 12, 10, '', 'Lager'], ['second', 12, 0, 8, 10, '', 'Kontor']])
})

test('rooms go round a link and come back the same, without the old zone fields', async () => {
  const sketch = {...oldSplit, rooms: convert(oldDeck)}
  delete sketch.zones; delete sketch.zoneTree; delete sketch.stories
  const back = plain(await link.decode(await link.encode(sketch)))
  assert.deepEqual(back.rooms, sketch.rooms)
  assert.ok(!('zones' in back))
})

test('the hall label keeps clear of stairs too, and prefers a roomy spot to a long thin strip', () => {
  const m = hall({rooms: [room(1, 0, 0, 20, 4)]})
  const stair = {x: 0, y: 4, w: 8, d: 1, level: 'ground'}
  assert.deepEqual(plain(rooms.largestFree(m, [...m.rooms, stair])), {x: 0, y: 5, w: 20, d: 5})
})

test('Gang, Vindfang/Hall and Åpent areal are uses that survive a link, have no door of their own and are never unreachable', () => {
  const m = hall({length: 20, width: 12, openings: [], parts: {}, rooms: [room(1, 4, 4, 12, 2, {use: 'Gang'}), room(2, 4, 0, 3, 4), room(3, 7, 0, 3, 4), room(4, 10, 0, 3, 4), room(5, 13, 0, 3, 4),
    room(6, 0, 8, 4, 4, {use: 'Åpent areal'}), room(7, 16, 8, 4, 4, {use: 'Vindfang/Hall'})]})
  const kept = plain(rooms.restore(m.rooms, m))
  assert.deepEqual(kept.map(r => r.use), ['Gang', 'Kontor', 'Kontor', 'Kontor', 'Kontor', 'Åpent areal', 'Vindfang/Hall'])
  assert.equal(rooms.doorOf(m, m.rooms, m.rooms[0]), null, 'no automatic door in a corridor')
  assert.equal(rooms.doorOf(m, m.rooms, m.rooms[5]), null, 'nor in an open area')
  for (const r of m.rooms.slice(1, 5)) assert.ok(rooms.doorOf(m, m.rooms, r), 'each office opens onto the corridor')
  assert.ok(m.rooms.every(r => rooms.reachable(m, m.rooms, r, [])))
  assert.ok(!checks.run(m).some(h => h.id.startsWith('access-')), 'no «ingen vei inn» hint')
  assert.equal(rooms.useFor('Korridor 2'), 'Gang')
  assert.notEqual(rooms.color(m.rooms[0]), rooms.color(m.rooms[1]))
  assert.ok(!rooms.wallRuns(m, m.rooms, 'ground').some(w => w.axis === 'y' && w.at === 4 && w.start >= 8), 'an open area has no walls of its own')
})

test('the automatic door prefers a Gang, then free floor, then another room', () => {
  const m = {length: 24, width: 12, height: 4, roof: 'gable', rooms: [
    ...[0, 4, 8, 12].map((x, i) => room(i + 1, x, 0, 4, 4)),
    room(5, 0, 4, 16, 2, {use: 'Gang'}),
    ...[0, 4, 8, 12].map((x, i) => room(6 + i, x, 6, 4, 4))]}
  for (const r of m.rooms.filter(q => q.use === 'Kontor')) {
    const d = rooms.doorOf(m, m.rooms, r)
    assert.equal(d.side, r.y === 0 ? 'y1' : 'y0', 'room ' + r.id)
  }
})

test('extra doors survive restore, junk is dropped, and old door-only sketches are unchanged', () => {
  const m = hall({rooms: [room(1, 5, 2, 4, 4)]})
  const raw = {...m.rooms[0], door: {side: 'x1', t: 1}, doors: [{side: 'y0', t: 1.234}, {side: 'zz', t: 1}, {side: 'x0', t: 'a'}, null, {side: 'x0', t: 2}, 1, 2, 3, 4, 5]}
  const [r] = rooms.restore([raw], m)
  assert.deepEqual(plain(r.doors), [{side: 'y0', t: 1.234}, {side: 'x0', t: 2}])
  const old = rooms.restore([{...m.rooms[0], door: {side: 'x1', t: 1}}], m)[0]
  assert.equal(old.doors, undefined)
  assert.deepEqual(plain(rooms.doorOf(m, [old], old)), plain(rooms.doorOf(m, [{...old, doors: undefined}], old)))
  assert.equal(rooms.restore([{...m.rooms[0], doors: Array(9).fill({side: 'x0', t: 1})}], m)[0].doors.length, 4)
})

test('doorsOf lists the first door and the extra ones, skipping any that overlaps', () => {
  const r = room(1, 5, 2, 6, 6, {door: {side: 'x0', t: 0.5}, doors: [{side: 'x0', t: 2}, {side: 'x1', t: 1}, {side: 'y0', t: 1}]})
  const m = hall({rooms: [r]})
  const ds = rooms.doorsOf(m, m.rooms, r)
  assert.equal(ds.length, 4)
  for (const a of ds) for (const b of ds) if (a !== b && a.side === b.side) assert.ok(a.t + a.w <= b.t + 1e-9 || b.t + b.w <= a.t + 1e-9)
  r.doors.push({side: 'x0', t: 0.7})
  const again = rooms.doorsOf(m, m.rooms, r)
  assert.equal(again.length, 4, 'the overlapping one is skipped')
  assert.deepEqual(plain(again.map(d => d.index)), [0, 1, 2, 3])
  const added = rooms.addDoor(m, m.rooms, {...r, doors: []})
  assert.ok(added && !(added.side === 'x0' && added.t < 1.4))
})

test('a room is reachable through an extra door too', () => {
  const r = room(1, 5, 2, 6, 6, {doors: [{side: 'y1', t: 2}]})
  const m = hall({rooms: [r]})
  assert.ok(rooms.doorsOf(m, m.rooms, r).some(d => d.index === 1 && d.into === 'free'))
  assert.equal(rooms.reachable(m, m.rooms, r, []), true)
})

test('deck chips: set the height, move the stair rise, follow the range, the half wall height and clashes', () => {
  const byValue = (m, r) => Object.fromEntries(rooms.deckChips(m, r).map(c => [c.value, c]))
  const deck = room(1, 0, 0, 4, 3, {level: 'deck', height: 3})
  const m6 = hall({height: 6, rooms: [deck]})
  assert.equal(byValue(m6, deck)['3'].on, true, 'the chip equal to the height is pressed')
  assert.equal(byValue(m6, deck).half.h, 3, 'Halv vegghøyde in a 6 m hall is 3 m')
  const set = {...deck, height: 2.4}
  assert.equal(rooms.floorHeight({...m6, rooms: [set]}, 'deck', set), 2.4)
  assert.equal(stairs.risers(2.4), 14)
  const st = stairs.place({...m6, rooms: [set, room(2, 0, 0, 10, 8)]}).find(s => s.to === 1)
  assert.ok(st && Math.abs(st.rise - 2.4) < 1e-9, 'the stair rise follows the deck height')
  const low = hall({height: 2.8, rooms: [{...deck, height: 1.5}]})
  assert.equal(byValue(low, low.rooms[0])['3'].off, true, '3,0 is above height - 0,5 in a 2,8 m hall')
  assert.equal(byValue(low, low.rooms[0])['2.4'].off, true, '2,4 is above 2,3 too')
  // A 2. etasje room over the deck with its floor within 2,2 m: that chip is off and the height stays.
  const tall = hall({height: 8, floor2: 3.5, rooms: [room(2, 0, 0, 4, 3, {level: 'second'}), {...deck, height: 1.2}]})
  assert.equal(byValue(tall, tall.rooms[1])['3'].off, true, 'a deck at 3 m is within 2,2 m of the floor at 3,5 m')
  assert.equal(rooms.fits(tall, tall.rooms, {...tall.rooms[1], height: 3}), false)
  assert.equal(tall.rooms[1].height, 1.2)
})
