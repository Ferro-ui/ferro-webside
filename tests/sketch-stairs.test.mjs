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
  assert.ok(s.rise > 3.3 ? stairs.landed(s.rise) : true)
})
