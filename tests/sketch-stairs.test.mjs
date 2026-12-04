import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Stairs placed by hand: where a stair can stand at its platform, where a dragged stair goes, its way up and width,
// what happens when the building changes under it, older sketches and links, and how the summary names it.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-checks.js', 'js/sketch-link.js']
const ctx = {TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URL, URLSearchParams}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.stairs=ferroStairs;this.checks=ferroChecks;this.link=ferroSketchLink', ctx)
const {rooms, stairs, checks, link} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: level === 'ground' ? 'Kontor' : 'Lager', ...extra})
// A workshop 24 × 15 × 6 m with a mezzanine 8 × 6 m in the corner at Bakre gavl and Langside B (deck at 3 m: a 4 m run).
const shop = (deck = {}, more = []) => ({length: 24, width: 15, height: 6, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 16, 0, 8, 6, {height: 3, ...deck}), ...more]})
const box = s => [s.x, s.y, s.w, s.d]
const manual = (edge, up, offset, extra = {}) => ({edge, inside: false, up, offset, width: 1, ...extra})

test('a platform offers the edges a stair can stand at: free edges, not against an outer wall, and through its floor', () => {
  const m = shop()
  const places = plain(stairs.places(m, 4, 0)).map(p => p.edge + (p.inside ? ' inne' : '') + (p.fits ? '' : ' x'))
  assert.deepEqual(places, ['y1', 'y1 inne', 'y0 x', 'y0 inne', 'x1 x', 'x1 inne', 'x0', 'x0 inne'])
  // Square to Langside A's edge the stair stands on the hall floor and climbs onto the deck.
  const t = plain(stairs.tracks(m, m.rooms[0], 4, 1)).find(q => q.edge === 'y1' && q.up === 'y-')
  assert.deepEqual([t.lo, t.hi], [0, 7])
  assert.deepEqual(box(stairs.shape(m, m.rooms[0], manual('y1', 'y-', 3))), [19, 6, 1, 4])
  assert.deepEqual(box(stairs.shape(m, m.rooms[0], manual('x0', 'x+', 2.5))), [12, 2.5, 4, 1])
  assert.deepEqual(box(stairs.shape(m, m.rooms[0], {edge: 'y1', inside: true, up: 'x+', offset: .1, width: 1})), [16.1, 4.9, 4, 1])
})

test('a dragged stair goes to the nearest place where it fits, and stays put over a place where it does not', () => {
  const m = shop()
  assert.deepEqual(plain(stairs.drag(m, 4, 0, [19.5, 8]).spec), manual('y1', 'y-', 3))
  // Dragged round the corner it jumps to the edge facing Fremre gavl.
  assert.deepEqual(plain(stairs.drag(m, 4, 0, [14, 3]).spec), manual('x0', 'x+', 2.5))
  // Far from every edge of its platform: no move, and the ghost stands where the pointer is.
  const far = plain(stairs.drag(m, 4, 0, [3, 12]))
  assert.equal(far.spec, null)
  assert.deepEqual(box(far.ghost), [2.5, 10, 1, 4])
  // A room on the hall floor under the edge: over it the stair does not go, but it slides to the free place just past it.
  const blocked = shop({}, [room(9, 'ground', 16, 6, 3, 3)])
  const over = plain(stairs.drag(blocked, 4, 0, [17.5, 8]))
  assert.equal(over.spec, null)
  assert.ok(over.ghost && over.ghost.x < 19, 'a red ghost over the room')
  assert.deepEqual(plain(stairs.drag(blocked, 4, 0, [19.2, 8]).spec), manual('y1', 'y-', 3))
})

test('a stair can be turned to climb along its edge, either way, and keeps to its edge when stepped', () => {
  const m = shop({stairs: [manual('y1', 'y-', 3)]})
  const ways = plain(stairs.ways(m, 4, 0))
  assert.deepEqual(ways.map(w => w.up + (w.fits ? '' : ' x')), ['y-', 'x+', 'x-'])
  // Along the edge the run (4 m) must lie beside the deck: the place along the edge is kept where it can be.
  assert.deepEqual(box(stairs.shape(m, m.rooms[0], ways[2].spec)), [19, 6, 4, 1])
  m.rooms[0].stairs = [ways[2].spec]
  assert.equal(stairs.find(m, 4, 0).up, 'x-')
  // One step along the edge: 0,1 m, or as far as it fits.
  assert.equal(stairs.step(m, 4, 0, .1).offset, 3.1)
  assert.equal(stairs.step(m, 4, 0, 5).offset, 4)
  assert.equal(stairs.step(shop({stairs: [manual('y1', 'y-', 7)]}), 4, 0, .5), null, 'already at the end')
})

test('a stair is 0,9 to 1,5 m wide, 1 m unless the visitor chose otherwise', () => {
  assert.equal(stairs.widthOf({}), 1)
  assert.equal(stairs.widthOf({width: 2}), 1.5)
  assert.equal(stairs.widthOf({width: .5}), .9)
  const m = shop({stairs: [manual('y1', 'y-', 3, {width: 1.4})]})
  const s = plain(stairs.place(m))[0]
  assert.deepEqual(box(s), [19, 6, 1.4, 4])
  assert.equal(s.width, 1.4)
  // An automatic stair with a width of its own.
  assert.equal(plain(stairs.place(shop({stairs: [{auto: true, width: 1.2}]})))[0].w, 1.2)
})

test('a stair placed by hand that no longer fits is kept where it is, drawn red and named in the checks', () => {
  const m = shop({stairs: [manual('y1', 'y-', 3)]}, [room(9, 'ground', 18, 7, 3, 3)])
  const [s] = plain(stairs.place(m))
  assert.equal(s.invalid, true)
  assert.deepEqual(box(s), [19, 6, 1, 4], 'not moved')
  const hint = checks.run(m).find(h => h.id === 'stair-place-4-0')
  assert.equal(hint.level, 'viktig')
  assert.equal(hint.text, 'Trappen til mesanin får ikke plass der den står. Flytt den, eller velg Plasser automatisk.')
  assert.deepEqual(plain(hint.target), {tab: 'stair', room: 4, index: 0})
  // A higher deck makes the run longer, out past the wall: still kept, still flagged. The automatic stair never is.
  const high = shop({height: 5.4, stairs: [manual('y1', 'y-', 3)]}, [room(9, 'ground', 0, 0, 5, 4)])
  high.rooms[0].y = 5
  assert.equal(stairs.place(high)[0].invalid, true)
  assert.ok(!stairs.place(shop()).some(q => q.invalid))
})

test('older sketches keep their automatic stair; a link keeps stairs placed by hand and drops anything else', () => {
  const m = shop()
  const old = rooms.restore(plain(m.rooms), m)
  assert.ok(!('stairs' in old[0]), 'no list: the stair is placed by itself')
  assert.deepEqual(box(stairs.place({...m, rooms: old})[0]), [16.1, 6, 1, 4])
  const kept = rooms.restore([{...m.rooms[0], stairs: [manual('x0', 'x+', 2.5, {width: 1.3}), {auto: true, width: 9}, {edge: 'y9', up: 'x+', offset: 1}, {edge: 'y1', up: 'y+', offset: 1}]}], m)
  assert.deepEqual(plain(kept[0].stairs), [manual('x0', 'x+', 2.5, {width: 1.3}), {auto: true, width: 1.5}])
  // A ground room carries no stairs; an empty list means the visitor took the stair away.
  assert.ok(!('stairs' in rooms.restore([room(1, 'ground', 0, 0, 4, 4, {stairs: []})], m)[0]))
  const none = {...m, rooms: rooms.restore([{...m.rooms[0], stairs: []}], m)}
  assert.equal(stairs.place(none).length, 0)
  const tip = checks.run(none).find(h => h.id === 'stair-none-4')
  assert.equal(tip.level, 'tips')
  assert.equal(tip.text, 'Mesanin har ingen trapp. Legg til en trapp.')
})

test('stairs go round a link and come back the same', async () => {
  const m = shop({stairs: [manual('x0', 'x+', 2.5), {auto: true, width: 1.2}]})
  const back = await link.decode(await link.encode(m))
  assert.deepEqual(plain(rooms.restore(back.rooms, back)), plain(rooms.restore(m.rooms, m)))
  assert.deepEqual(plain(stairs.place({...back, rooms: rooms.restore(back.rooms, back)})), plain(stairs.place(m)))
})

test('a platform takes two stairs at most; a new one goes to the first free place, clear of the first', () => {
  const m = shop({stairs: [manual('y1', 'y-', .1)]})
  assert.deepEqual(plain(stairs.open(m)), [4])
  const spec = plain(stairs.fresh(m, 4))
  assert.deepEqual(spec, manual('y1', 'y-', 3.5))
  m.rooms[0].stairs.push(spec)
  assert.equal(stairs.count(m, 4), 2)
  assert.deepEqual(plain(stairs.open(m)), [])
  // Two stairs placed by hand over each other: the later one is the one that does not fit.
  const both = plain(stairs.place(shop({stairs: [manual('y1', 'y-', 3), manual('y1', 'y-', 3.5)]})))
  assert.deepEqual(both.map(s => !!s.invalid), [false, true])
  // An automatic stair finds its place clear of one placed by hand.
  const mixed = plain(stairs.place(shop({stairs: [manual('y1', 'y-', .1), {auto: true}]})))
  assert.ok(!mixed[1].missing && mixed[1].x >= 17.1)
})

test('the summary names the stair: form, width, steps and where it stands', () => {
  const m = shop()
  const [s] = stairs.place(m)
  assert.equal(stairs.describe(s, stairs.target(m, 4)), 'Trapp til mesanin · rett · 1,0 m bred · 17 trinn · ved langside A')
  const inside = shop({stairs: [{edge: 'y1', inside: true, up: 'x+', offset: .1, width: 1.2}]})
  assert.equal(stairs.describe(stairs.place(inside)[0], 'mesanin'), 'Trapp til mesanin · rett · 1,2 m bred · 17 trinn · inne i dekket ved langside A')
  const bad = shop({stairs: [manual('y1', 'y-', 3)]}, [room(9, 'ground', 18, 7, 3, 3)])
  assert.match(stairs.describe(stairs.place(bad)[0], 'mesanin'), / · får ikke plass der den står$/)
  assert.equal(stairs.describe({missing: true}, 'mesanin'), 'Trapp til mesanin · plassering avklares')
  // A storey is named by its level.
  const storey = {length: 24, width: 15, height: 6, roof: 'gable', openings: [], rooms: [room(3, 'second', 0, 0, 7, 4, {name: 'Kontor 2'})]}
  assert.equal(stairs.target(storey, 3), '2. etasje')
})

test('a rise up to 3,3 m is one flight; above it two flights with a resting landing, and the run counts the landing', () => {
  const one = plain(stairs.flights({x: 0, y: 0, w: 4, d: 1, up: 'x+', rise: 3, width: 1}))
  assert.deepEqual(one, {flights: [{t0: 0, t1: 4, z0: 0, z1: 3, steps: 17}], landings: []})
  assert.equal(stairs.run(3), 4)
  assert.equal(stairs.run(3.3), stairs.run(3.3, 1.5), 'no landing at 3,3 m')
  const rise = 5.1, n = stairs.risers(rise), len = stairs.run(rise)
  assert.equal(n, 29)
  assert.ok(len > stairs.run(3.3) && Math.abs(len - ((n - 2) * stairs.GOING + 1)) < .1 + 1e-9)
  const s = {x: 0, y: 0, w: 1, d: len, up: 'y+', rise, width: 1}
  const f = plain(stairs.flights(s))
  assert.equal(f.flights.length, 2)
  assert.equal(f.landings.length, 1)
  assert.deepEqual(f.flights.map(q => q.steps), [15, 14], 'the lower flight takes the extra riser')
  assert.equal(f.flights[0].steps + f.flights[1].steps, n)
  const [a, b] = f.flights, [l] = f.landings
  assert.equal(a.t0, 0)
  assert.ok(Math.abs(b.t1 - len) < 1e-9, 'flights and landing fill the run')
  assert.ok(Math.abs(l.t1 - l.t0 - 1) < 1e-9, 'landing 1 m long')
  assert.ok(Math.abs(a.t1 - l.t0) < 1e-9 && Math.abs(l.t1 - b.t0) < 1e-9)
  assert.ok(l.z > a.z0 && l.z < b.z1 && Math.abs(l.z - a.z1) < 1e-9 && Math.abs(l.z - b.z0) < 1e-9)
  assert.equal(b.z1, rise)
  // A wider stair has a longer landing; the description says so.
  assert.equal(stairs.flights({...s, width: 1.4, d: stairs.run(rise, 1.4)}).landings[0].t1 - stairs.flights({...s, width: 1.4, d: stairs.run(rise, 1.4)}).landings[0].t0, 1.4)
  assert.ok(stairs.describe({...s, level: 'deck', edge: 'y1', rise}, 'mesanin').includes('29 trinn · med repos · '))
  assert.ok(!stairs.describe({...s, level: 'deck', edge: 'y1', rise: 3}, 'mesanin').includes('repos'))
})

test('a stair for a tall rise reserves the length of its landing when placed', () => {
  const m = shop({height: 5.1})
  const s = stairs.find(m, 4, 0)
  assert.ok(!s.missing)
  assert.equal(Math.max(s.w, s.d), stairs.run(s.rise, s.width))
  assert.equal(s.rise, 5.1)
  assert.equal(stairs.landed(s.rise), true)
  assert.equal(stairs.flights(s).landings.length, 1)
})

// ---- L stairs: two flights and a square corner landing, a 90° turn ----
const lspec = (edge, up, offset, turn = 'left', extra = {}) => manual(edge, up, offset, {type: 'L', turn, ...extra})

test('an L stair is sized from its treads: the landing counts as one, the flights share the rest', () => {
  // 3 m: 17 risers, 15 treads: 8 on the first flight and 7 on the last.
  assert.deepEqual(plain(stairs.size({width: 1, type: 'L', turn: 'left'}, 3)), {along: 2.75, across: 3})
  assert.deepEqual(plain(stairs.size({width: 1.2, type: 'L', turn: 'right'}, 3)), {along: 2.95, across: 3.2})
  assert.deepEqual(plain(stairs.size({width: 1}, 3)), {along: 4, across: 1}, 'a straight stair is its run by its width')
})

test('type and turn go through clean() and come back; straight stairs get no type', () => {
  const kept = plain(stairs.clean([lspec('y1', 'y-', 3, 'right'), manual('x0', 'x+', 2.5)]))
  assert.deepEqual(kept, [lspec('y1', 'y-', 3, 'right'), manual('x0', 'x+', 2.5)])
  assert.ok(!('type' in kept[1]) && !('turn' in kept[1]))
  // A turn that is neither way, or an L under a ridge, is not an L: the stair stays straight, or is dropped when it cannot stand.
  assert.ok(!('type' in plain(stairs.clean([lspec('y1', 'y-', 3, 'up')]))[0]))
  assert.ok(!('type' in plain(stairs.clean([lspec('ridge', 'x-', 1)]))[0]))
  assert.equal(stairs.sound(lspec('y1', 'y-', 3, 'sideways')), false)
  assert.equal(stairs.sound({...manual('y1', 'y-', 3), type: 'T'}), false)
  assert.equal(stairs.sound(lspec('y1', 'y-', 3)), true)
})

test('an L stair at a deck edge: box, flights and corner, head flush with the edge, arrival by the last flight', () => {
  const m = shop({stairs: [lspec('y1', 'y-', 3)]})
  const [s] = plain(stairs.place(m))
  assert.deepEqual(box(s), [19, 6, 3, 2.75])
  assert.ok(!s.invalid && !s.missing)
  assert.equal(s.up, 'y-')
  // Walking up the first flight towards +x, turning left (towards -y on the sheet) onto the last flight.
  assert.deepEqual(s.parts.map(box), [[19, 7.75, 2, 1], [21, 6, 1, 1.75]])
  assert.deepEqual(s.parts.map(q => q.up), ['x+', 'y-'])
  assert.deepEqual(s.parts.map(q => q.steps), [9, 8])
  assert.equal(s.parts[0].steps + s.parts[1].steps, stairs.risers(3))
  assert.deepEqual([s.corner.x, s.corner.y, s.corner.w, s.corner.d], [21, 7.75, 1, 1])
  // The landing is at the top of the first flight's 9 risers of 17: 3 · 9 / 17.
  assert.equal(s.corner.z, 1.588)
  assert.ok(s.parts[0].z0 === 0 && s.parts[0].z1 === 1.588 && s.parts[1].z0 === 1.588 && s.parts[1].z1 === 3)
  assert.deepEqual(s.arrival, {axis: 'x', at: 6, lo: 21, hi: 22})
  // Turning right mirrors it: the first flight comes from the other side.
  const [r] = plain(stairs.place(shop({stairs: [lspec('y1', 'y-', 3, 'right')]})))
  assert.deepEqual(box(r), [19, 6, 3, 2.75])
  assert.deepEqual(r.parts.map(box), [[20, 7.75, 2, 1], [19, 6, 1, 1.75]])
  assert.deepEqual(r.parts.map(q => q.up), ['x-', 'y-'])
  assert.deepEqual(r.arrival, {axis: 'x', at: 6, lo: 19, hi: 20})
  // Straight stairs have no parts.
  assert.ok(!('parts' in plain(stairs.place(shop())[0])))
})

test('an L stair is fitted, found and dragged by its box, and keeps its form', () => {
  const m = shop({stairs: [lspec('y1', 'y-', 3)]})
  assert.ok(stairs.test(m, 4, 0, lspec('y1', 'y-', 5)), 'x 21..24 is still on the deck edge')
  assert.equal(stairs.test(m, 4, 0, lspec('y1', 'y-', 6)), false, 'sticks out past Bakre gavl')
  // A room on the hall floor under the box is a misfit.
  const bad = shop({stairs: [lspec('y1', 'y-', 3)]}, [room(9, 'ground', 20, 7, 1, 1)])
  assert.equal(stairs.place(bad)[0].invalid, true)
  const t = plain(stairs.tracks(m, m.rooms[0], 2.75, 3)).find(q => q.edge === 'y1' && q.up === 'y-')
  assert.deepEqual([t.lo, t.hi], [0, 5])
  assert.deepEqual(plain(stairs.tracks(shop({}), {level: 'loft'}, 2.75, 3, true)), [])
  // Stepping and dragging keep the type and the turn.
  assert.deepEqual(plain(stairs.step(m, 4, 0, .5)), lspec('y1', 'y-', 3.5))
  assert.deepEqual(plain(stairs.specOf(m, stairs.find(m, 4, 0))), lspec('y1', 'y-', 3))
  assert.deepEqual(plain(stairs.drag(m, 4, 0, [20.5, 7.4]).spec), lspec('y1', 'y-', 3))
  // A straight stair changes to an L at the nearest place where one fits, and back.
  const straight = shop({stairs: [manual('y1', 'y-', 3)]})
  const toL = plain(stairs.nearest(straight, 4, 0, [19.5, 8], {type: 'L'}).ok.spec)
  assert.equal(toL.type, 'L')
  assert.equal(toL.turn, 'left')
  const back = plain(stairs.nearest({...m, rooms: [{...m.rooms[0], stairs: [toL]}]}, 4, 0, [19.5, 8], {type: 'straight'}).ok.spec)
  assert.ok(!('type' in back) && !('turn' in back))
  // With the hall floor taken by a room there is no place where an L fits.
  const walled = shop({}, [room(9, 'ground', 0, 0, 24, 15)])
  assert.equal(stairs.nearest(walled, 4, 0, [19.5, 8], {type: 'L'}).ok, null)
})

test('the summary says L-trapp with its turn; straight stairs still say rett', () => {
  const [s] = stairs.place(shop({stairs: [lspec('y1', 'y-', 3)]}))
  assert.equal(stairs.describe(s, 'mesanin'), 'Trapp til mesanin · L-trapp (sving venstre) · 1,0 m bred · 17 trinn · ved langside A')
  const [r] = stairs.place(shop({stairs: [lspec('y1', 'y-', 3, 'right')]}))
  assert.match(stairs.describe(r, 'mesanin'), /· L-trapp \(sving høyre\) ·/)
  assert.match(stairs.describe(stairs.place(shop())[0], 'mesanin'), /· rett ·/)
  // A tall rise has no mid-landing on an L: the corner is the landing.
  const tall = stairs.place(shop({height: 5.1, stairs: [lspec('y1', 'y-', 1)]}))[0]
  assert.ok(!stairs.describe(tall, 'mesanin').includes('repos'))
})

test('an L stair goes round a link and comes back the same', async () => {
  const m = shop({stairs: [lspec('y1', 'y-', 3, 'right')]})
  const back = await link.decode(await link.encode(m))
  assert.deepEqual(plain(rooms.restore(back.rooms, back)[0].stairs), [lspec('y1', 'y-', 3, 'right')])
})

// ---- Stairs round a lift ('wrap'): three flights and two corner landings round a 1,5 m eye, only inside a platform ----
const wspec = (edge, up, offset, turn = 'left', core = 'lift', extra = {}) => ({edge, inside: true, up, offset, width: 1, type: 'wrap', turn, core, ...extra})
const wdeck = (stairs, height = 5.1) => ({length: 24, width: 15, height: 8, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 10, 0, 12, 8, {height, stairs})]})

test('a stair round a lift is sized from its treads: n − 3, six on the middle flight, the eye as long as the longer flight', () => {
  // 5,1 m: 29 risers, 26 treads: 6 in the middle, 10 and 10; the eye 2,5 m: a box 3,5 × 3,5 m.
  assert.deepEqual(plain(stairs.size({type: 'wrap', turn: 'left', width: 1}, 5.1)), {along: 3.5, across: 3.5})
  // 3 m: 17 risers, 14 treads: 6, 4 and 4: the eye keeps its 1,5 m.
  assert.deepEqual(plain(stairs.size({type: 'wrap', turn: 'right', width: 1}, 3)), {along: 2.5, across: 3.5})
  assert.deepEqual(plain(stairs.size({type: 'wrap', width: 1.2}, 5.1)), {along: 3.7, across: 3.9})
  // Too low a rise leaves the flights without treads: the type is not offered.
  assert.equal(stairs.size({type: 'wrap', width: 1}, 1.8), null)
  assert.notEqual(stairs.size({type: 'wrap', width: 1}, 2.2), null)
})

test('a stair round a lift: box, three flights, two landings and the eye, flush head, heights add up to the rise', () => {
  const m = wdeck([wspec('y1', 'x+', 1)])
  const [s] = plain(stairs.place(m))
  assert.deepEqual(box(s), [11, 4.4, 3.5, 3.5])
  assert.ok(!s.invalid && !s.missing)
  assert.equal(s.arrival, null)
  assert.deepEqual([s.type, s.turn, s.core, s.inside], ['wrap', 'left', 'lift', true])
  // Walking up the first flight towards -x, turning left (towards +y on the sheet) at both landings.
  assert.deepEqual(s.parts.map(box), [[12, 4.4, 2.5, 1], [11, 5.4, 1, 1.5], [12, 6.9, 2.5, 1]])
  assert.deepEqual(s.parts.map(q => q.up), ['x-', 'y+', 'x+'])
  assert.deepEqual(s.parts.map(q => q.steps), [11, 7, 11])
  assert.equal(s.parts.reduce((n, q) => n + q.steps, 0), stairs.risers(5.1))
  assert.deepEqual(s.corners.map(box), [[11, 4.4, 1, 1], [11, 6.9, 1, 1]])
  // The landings at 11 and 18 risers of 29.
  assert.deepEqual(s.corners.map(c => c.z), [Math.round(5.1 * 11 / 29 * 1000) / 1000, Math.round(5.1 * 18 / 29 * 1000) / 1000])
  assert.deepEqual(s.corners.map(c => c.z), [1.934, 3.166])
  assert.deepEqual(plain(s.eye), {x: 12, y: 5.4, w: 2.5, d: 1.5})
  // Flights climb from foot to head: the head of the last flight is flush with the box at x = 14,5, the first flight starts there.
  assert.equal(s.parts[2].x + s.parts[2].w, s.x + s.w)
  assert.equal(s.parts[0].x + s.parts[0].w, s.x + s.w)
  assert.deepEqual([s.parts[0].z0, s.parts[0].z1 === s.corners[0].z, s.parts[1].z0 === s.corners[0].z, s.parts[1].z1 === s.corners[1].z, s.parts[2].z0 === s.corners[1].z, s.parts[2].z1], [0, true, true, true, true, 5.1])
  // Turning right mirrors it across the eye.
  const [r] = plain(stairs.place(wdeck([wspec('y1', 'x+', 1, 'right', 'open')])))
  assert.deepEqual(r.parts.map(box), [[12, 6.9, 2.5, 1], [11, 5.4, 1, 1.5], [12, 4.4, 2.5, 1]])
  assert.deepEqual(r.parts.map(q => q.up), ['x-', 'y-', 'x+'])
  assert.equal(r.core, 'open')
  // A tall platform with 3 m rise: the eye keeps 1,5 m.
  const [t] = plain(stairs.place(wdeck([wspec('y1', 'x+', 1)], 3)))
  assert.deepEqual(box(t), [11, 4.4, 2.5, 3.5])
  assert.deepEqual(plain(t.eye), {x: 12, y: 5.4, w: 1.5, d: 1.5})
})

test('a stair round a lift stands only inside a platform: its tracks, its form through clean(), and the link', async () => {
  const m = wdeck([wspec('y1', 'x+', 1)])
  const tr = plain(stairs.tracks(m, m.rooms[0], 3.5, 3.5, 'wrap'))
  assert.ok(tr.length > 0 && tr.every(t => t.inside && t.edge !== 'ridge'))
  assert.deepEqual(plain(stairs.tracks(m, {level: 'loft'}, 3.5, 3.5, 'wrap')), [])
  // Outside the platform, square to an edge or under a ridge is not a place for it.
  assert.equal(stairs.sound(wspec('y1', 'x+', 1, 'left', 'lift', {inside: false})), false)
  assert.equal(stairs.sound(wspec('ridge', 'x-', 1)), false)
  assert.equal(stairs.sound(wspec('y1', 'y-', 1)), false, 'square to the edge cannot be inside')
  assert.equal(stairs.sound(wspec('y1', 'x+', 1, 'left', 'glass')), false)
  assert.equal(stairs.sound(wspec('y1', 'x+', 1, 'sideways')), false)
  assert.equal(stairs.sound(wspec('y1', 'x+', 1)), true)
  // clean() keeps type, turn and core; a missing core is the lift; a wrap that cannot be wrap stays straight.
  assert.deepEqual(plain(stairs.clean([wspec('y1', 'x+', 1, 'right', 'open')])), [wspec('y1', 'x+', 1, 'right', 'open')])
  assert.equal(plain(stairs.clean([{...wspec('y1', 'x+', 1), core: undefined}]))[0].core, 'lift')
  assert.equal(plain(stairs.clean([wspec('y1', 'x+', 1, 'left', 'lift', {inside: false})]))[0].type, undefined)
  assert.deepEqual(plain(stairs.specOf(m, stairs.find(m, 4, 0))), wspec('y1', 'x+', 1))
  const back = await link.decode(await link.encode(wdeck([wspec('y1', 'x+', 1, 'right', 'open')])))
  assert.deepEqual(plain(rooms.restore(back.rooms, back)[0].stairs), [wspec('y1', 'x+', 1, 'right', 'open')])
  // On a loft nothing is offered, and a link that asks for one gets a straight stair (no type, parts or eye); inside the loft it
  // has no headroom at that place, so it is the straight stair that does not fit.
  const loft = {...wdeck([]), rooms: [room(5, 'loft', 4, 0, 14, 15, {stairs: [wspec('y1', 'x+', 1)]})]}
  const [onLoft] = plain(stairs.place(loft))
  assert.ok(!('type' in onLoft) && !('parts' in onLoft) && !('eye' in onLoft) && !('corners' in onLoft))
  assert.equal(onLoft.invalid, true)
  assert.match(stairs.describe(onLoft, 'loft'), / · rett · .* · får ikke plass der den står$/)
})

test('a stair is changed to one round a lift at the nearest place inside the platform, or not at all', () => {
  const m = wdeck([manual('y1', 'y-', 3)])
  const found = stairs.nearest(m, 4, 0, [12, 9], {type: 'wrap', only: {inside: true}}).ok
  assert.ok(found)
  assert.deepEqual([found.spec.type, found.spec.turn, found.spec.core, found.spec.inside], ['wrap', 'left', 'lift', true])
  assert.ok(stairs.test({...m, rooms: [{...m.rooms[0], stairs: [found.spec]}]}, 4, 0, found.spec))
  // And back to a straight one.
  const m2 = {...m, rooms: [{...m.rooms[0], stairs: [found.spec]}]}
  const straight = plain(stairs.nearest(m2, 4, 0, [12, 5], {type: 'straight'}).ok.spec)
  assert.ok(!('type' in straight) && !('core' in straight))
  // The form stays when it is only moved or stepped.
  assert.equal(stairs.step(m2, 4, 0, -.5).type, 'wrap')
  // No room for the eye on a platform this small: none found.
  const tiny = {...m, rooms: [{...m.rooms[0], w: 3, d: 3, stairs: [manual('y1', 'y-', 1)]}]}
  assert.equal(stairs.nearest(tiny, 4, 0, [12, 4], {type: 'wrap', only: {inside: true}}).ok, null)
  // A rise too low for the type: no size, nothing found.
  const low = wdeck([manual('y1', 'y-', 3)], 1.5)
  assert.equal(stairs.nearest(low, 4, 0, [12, 9], {type: 'wrap', only: {inside: true}}).ok, null)
})

test('the summary names a stair round a lift', () => {
  const [s] = stairs.place(wdeck([wspec('y1', 'x+', 1)]))
  assert.equal(stairs.describe(s, 'mesanin'), 'Trapp til mesanin · trapp rundt løfteplattform (sving venstre) · 1,0 m bred · 29 trinn · inne i dekket ved langside A')
  const [r] = stairs.place(wdeck([wspec('y1', 'x+', 1, 'right', 'lift')]))
  assert.match(stairs.describe(r, 'mesanin'), /· trapp rundt løfteplattform \(sving høyre\) ·/)
  const [o] = stairs.place(wdeck([wspec('y1', 'x+', 1, 'left', 'open')]))
  assert.match(stairs.describe(o, 'mesanin'), /· U-trapp rundt åpent trapperom ·/)
  assert.ok(!stairs.describe(s, 'mesanin').includes('repos'))
})
