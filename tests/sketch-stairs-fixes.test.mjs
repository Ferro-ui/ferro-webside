import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Regression tests for the stair review: L stairs that arrive nowhere, the rise of a stair to 3. etasje, tall straight
// stairs, low L stairs, a typed stair on a loft, the floor heights of the storeys and what old links and junk give.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-checks.js', 'js/sketch-link.js']
const ctx = {TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URL, URLSearchParams}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.stairs=ferroStairs;this.checks=ferroChecks;this.link=ferroSketchLink', ctx)
const {rooms, stairs, checks, link} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: level === 'ground' ? 'Kontor' : 'Lager', ...extra})
const shop = (deck = {}, more = []) => ({length: 24, width: 15, height: 6, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 16, 0, 8, 6, {height: 3, ...deck}), ...more]})
const manual = (edge, up, offset, extra = {}) => ({edge, inside: false, up, offset, width: 1, ...extra})
const lspec = (edge, up, offset, turn = 'left', extra = {}) => manual(edge, up, offset, {type: 'L', turn, ...extra})
const wspec = (edge, up, offset, turn = 'left', core = 'lift', extra = {}) => ({edge, inside: true, up, offset, width: 1, type: 'wrap', turn, core, ...extra})
// A 20 × 16 deck in a 60 × 40 hall.
const big = (h, st, H = 14) => ({length: 60, width: 40, height: H, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 20, 12, 20, 16, {height: h, stairs: st})]})
const EDGES = ['x0', 'x1', 'y0', 'y1'], UPS = ['x+', 'x-', 'y+', 'y-'], TURNS = ['left', 'right']
const area = q => q.w * q.d
const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > 1e-6
const within = (q, s) => q.x >= s.x - 1e-6 && q.y >= s.y - 1e-6 && q.x + q.w <= s.x + s.w + 1e-6 && q.y + q.d <= s.y + s.d + 1e-6

// ---- B1: an L stair outside must arrive at its platform ----
test('an L stair outside an edge either does not fit or arrives at the platform, whatever the turn', () => {
  let outside = 0
  for (const edge of EDGES) for (const up of UPS) for (const turn of TURNS) for (const offset of [0, 3, 7]) {
    const spec = lspec(edge, up, offset, turn)
    if (!stairs.sound(spec)) continue
    outside++
    const s = stairs.place(big(3, [spec]))[0]
    assert.ok(s.invalid || s.arrival !== null, JSON.stringify(spec) + ' stands outside, valid, and arrives nowhere')
  }
  assert.ok(outside > 20)
})

test('changing to an L stair finds a place where it arrives, trying the other turn when the given one does not', () => {
  const m = shop({stairs: [manual('y1', 'y-', 3)]})
  const spec = plain(stairs.nearest(m, 4, 0, [19.5, 8], {type: 'L'}).ok.spec)
  const placed = stairs.place({...m, rooms: [{...m.rooms[0], stairs: [spec]}]})[0]
  assert.ok(!placed.invalid && placed.arrival !== null, 'arrives: ' + JSON.stringify(spec))
  // A turn the caller gives is kept while it works at a place; with the other turn at the same place the stair arrives too.
  const right = stairs.nearest(m, 4, 0, [19.5, 8], {type: 'L', turn: 'right'}).ok.spec
  assert.ok(right.turn === 'right' || stairs.place({...m, rooms: [{...m.rooms[0], stairs: [right]}]})[0].arrival !== null)
})

test('the turn of an L stair is tested before it is set, and the way up keeps a turn that fits', () => {
  // Along y1 climbing +x: the last flight arrives at the platform with turn right only.
  const m = shop({stairs: [lspec('y1', 'x+', 1, 'right')]})
  assert.equal(stairs.test(m, 4, 0, lspec('y1', 'x+', 1, 'right')), true)
  assert.equal(stairs.test(m, 4, 0, lspec('y1', 'x+', 1, 'left')), false, 'last flight away from the platform')
  for (const w of stairs.ways(m, 4, 0)) {
    const s = stairs.place({...m, rooms: [{...m.rooms[0], stairs: [w.spec]}]})[0]
    if (w.fits) assert.ok(!s.invalid && s.arrival !== null, w.up)
  }
  const ways = plain(stairs.ways(m, 4, 0))
  const flipped = ways.find(w => w.up === 'x-')
  assert.ok(flipped.fits, 'flipping the way up turns the stair too, so it still arrives')
  assert.equal(flipped.spec.turn, 'left')
})

// ---- B2: the storey floor must not add misfits ----
test('a storey floor that puts the storey within 2,2 m of a mezzanine is refused', () => {
  const m = {length: 24, width: 15, height: 8, roof: 'gable', openings: [], parts: {}, floor2: 5.5,
    rooms: [room(1, 'second', 0, 0, 10, 8), room(4, 'deck', 6, 0, 8, 6, {height: 3})]}
  assert.equal(rooms.misfits(m).size, 0)
  assert.equal(rooms.storeyFloorOk(m, 'floor2', 4), false)
  assert.equal(rooms.storeyFloorOk(m, 'floor2', 5.5), true)
  assert.equal(rooms.storeyFloorOk(m, 'floor2', 5.2), true, '2,2 m clear exactly')
  assert.equal(rooms.storeyFloorOk(m, 'floor2', 5.1), false)
  // Clearing the floor puts it at the even share (4 m): too close as well.
  assert.equal(rooms.storeyFloorOk(m, 'floor2', undefined), false)
})

// ---- B3: the rise of a stair is the height between its own floors ----
const tower = (extra = {}) => ({length: 40, width: 30, height: 9, roof: 'gable', openings: [], parts: {}, ...extra,
  rooms: [room(1, 'second', 0, 0, 20, 12), room(2, 'third', 0, 0, 20, 12)]})

test('a stair to 3. etasje climbs from 2. etasje, and the drawing puts its head at the 3. etasje floor', () => {
  const m = tower()
  const placed = stairs.place(m), second = placed.find(s => s.level === 'second'), third = placed.find(s => s.level === 'third')
  assert.equal(second.from, 'ground')
  assert.equal(second.rise, 3)
  assert.equal(third.from, 'second')
  assert.equal(third.rise, 3)
  assert.ok(!third.missing)
  const text = stairs.describe(third, stairs.target(m, 2))
  assert.ok(text.includes('17 trinn'), text)
  assert.ok(!text.includes('repos'), text)
  // foot at floorHeight(from) + rise = floorHeight(level): 3 + 3 = 6.
  assert.equal(rooms.floorHeight(m, third.from) + third.rise, rooms.floorHeight(m, 'third'))
  const set = tower({floor2: 4, floor3: 6.5})
  const [a, b] = ['second', 'third'].map(l => stairs.place(set).find(s => s.level === l))
  assert.equal(a.rise, 4)
  assert.equal(b.rise, 2.5)
  assert.equal(rooms.floorHeight(set, b.from) + b.rise, 6.5)
  // The hand-placed stair, its test and its dims use the same rise.
  const hand = tower()
  hand.rooms[1].stairs = [manual('x1', 'x-', 1)]
  assert.equal(stairs.place(hand).find(s => s.level === 'third').rise, 3)
  assert.equal(stairs.find(hand, 2, 0).rise, 3)
})

test('the floors of 2. and 3. etasje: even shares, a set floor kept within the walls, junk ignored', () => {
  const third = {length: 24, width: 15, height: 9, roof: 'gable', openings: [], parts: {}, rooms: [room(1, 'second', 0, 0, 10, 8), room(2, 'third', 0, 0, 6, 6)]}
  const table = [[{}, 3, 6], [{floor2: 5}, 4, 6.5], [{floor2: 1}, 2.5, 5.75], [{floor3: 1}, 3, 5.5], [{floor3: 99}, 3, 6.5],
    [{floor2: NaN}, 3, 6], [{floor2: '5'}, 3, 6]]
  for (const [f, two, three] of table) {
    const m = {...third, ...f}
    assert.equal(rooms.floorHeight(m, 'second'), two, JSON.stringify(f) + ' 2.')
    assert.equal(rooms.floorHeight(m, 'third'), three, JSON.stringify(f) + ' 3.')
  }
  assert.deepEqual(plain(rooms.floorRange(third, 'second')), {lo: 2.5, hi: 4})
  assert.deepEqual(plain(rooms.floorRange(third, 'third')), {lo: 5.5, hi: 6.5})
  const two = {...third, rooms: [third.rooms[0]], floor2: 99}
  assert.equal(rooms.floorHeight(two, 'second'), 6.5)
})

test('floor2 and floor3 go round a link, and the stair of 2. etasje follows floor2', async () => {
  const m = {...tower(), floor2: 4, floor3: 6.5}
  const back = await link.decode(await link.encode(m))
  assert.equal(back.floor2, 4)
  assert.equal(back.floor3, 6.5)
  const one = {length: 24, width: 15, height: 9, roof: 'gable', openings: [], parts: {}, floor2: 4, rooms: [room(1, 'second', 0, 0, 12, 8)]}
  const again = await link.decode(await link.encode(one))
  const s = stairs.place({...again, rooms: rooms.restore(again.rooms, again)})[0]
  assert.equal(s.rise, 4)
  const text = stairs.describe(s, '2. etasje')
  assert.ok(text.includes('23 trinn') && text.includes('med repos'), text)
})

// ---- B4: a straight stair gets a landing for every 3,3 m ----
test('every flight of a straight stair climbs at most 3,3 m; the landings and the run add up', () => {
  const GOING = stairs.GOING
  for (let k = 340; k <= 1200; k++) {
    const rise = k / 100
    for (const width of [1, 1.5]) {
      const n = stairs.risers(rise), run = stairs.run(rise, width)
      const f = stairs.flights({x: 0, y: 0, w: run, d: width, up: 'x+', rise, width})
      let k0 = Math.ceil(rise / 3.3 - 1e-9)
      // Flights share the risers as evenly as possible, so the biggest has ceil(n / k): add a flight while it climbs too high.
      while (Math.ceil(n / k0) * rise / n > 3.3 + 1e-9) k0++
      assert.equal(f.landings.length, k0 - 1, rise + ' landings')
      assert.ok(f.landings.length >= Math.ceil(rise / 3.3 - 1e-9) - 1, rise)
      for (const q of f.flights) assert.ok(q.z1 - q.z0 <= 3.3 + 1e-9, rise + ' flight rise ' + (q.z1 - q.z0))
      assert.equal(f.flights.reduce((a, q) => a + q.steps, 0), n, rise + ' steps')
      const steps = f.flights.map(q => q.steps)
      assert.ok(Math.max(...steps) - Math.min(...steps) <= 1 && steps.every((v, i) => i === 0 || v <= steps[i - 1]), rise + ' even, extras first: ' + steps)
      const length = f.flights.reduce((a, q) => a + q.t1 - q.t0, 0) + f.landings.reduce((a, l) => a + l.t1 - l.t0, 0)
      assert.ok(Math.abs(length - run) < 1e-9, rise + ' lengths ' + length + ' vs ' + run)
      assert.equal(f.flights.at(-1).z1, rise)
      for (const q of f.flights) assert.ok(q.steps < 2 || (q.t1 - q.t0) / (q.steps - 1) >= GOING - 1e-6, rise + ' going')
    }
  }
})

test('the landing starts above 3,3 m: the run before and after it, and the flights of a tall stair', () => {
  assert.equal(stairs.run(3.3), 4.5)
  assert.equal(stairs.run(3.31), 5.3)
  assert.equal(stairs.run(3.31, 1.5), 5.8)
  const f = plain(stairs.flights({x: 0, y: 0, w: 5.3, d: 1, up: 'x+', rise: 3.31, width: 1}))
  assert.equal(f.landings.length, 1)
  assert.deepEqual(f.flights.map(q => q.steps), [10, 9])
  assert.equal(stairs.flights({x: 0, y: 0, w: 4.5, d: 1, up: 'x+', rise: 3.3, width: 1}).landings.length, 0)
  // 9 m: three flights of 17 risers... two landings, the second flight starts where the first landing ends.
  const tall = stairs.flights({x: 0, y: 0, w: stairs.run(9, 1), d: 1, up: 'x+', rise: 9, width: 1})
  assert.equal(tall.flights.length, 3)
  assert.equal(tall.landings.length, 2)
  assert.ok(Math.abs(tall.flights[1].t0 - tall.landings[0].t1) < 1e-9 && Math.abs(tall.flights[2].t0 - tall.landings[1].t1) < 1e-9)
})

test('a placed L or round-a-lift stair with a flight over 3,3 m is a tip: choose a straight stair', () => {
  const tall = big(7, [lspec('y1', 'y-', 3)], 14)
  const hint = checks.run(tall).find(h => h.id === 'stair-long-4-0')
  assert.ok(hint, 'a flight of 3,4 m')
  assert.equal(hint.level, 'tips')
  assert.equal(hint.text, 'Trappen til mesanin har et løp på over 3,3 m uten repos. Velg en rett trapp, eller avklar i tilbudsfasen.')
  assert.deepEqual(plain(hint.target), {tab: 'stair', room: 4, index: 0})
  assert.ok(!checks.run(big(5, [lspec('y1', 'y-', 3)])).some(h => h.id.startsWith('stair-long-')))
  assert.ok(!checks.run(big(7, [manual('y1', 'y-', 3)])).some(h => h.id.startsWith('stair-long-')), 'a straight stair gets landings instead')
})

// ---- B5: an L stair needs a tread on both flights ----
test('an L stair at a very low rise has no size and is not placed; no placed stair has a flight without length', () => {
  assert.equal(stairs.size({type: 'L', turn: 'left', width: 1}, .5), null)
  assert.equal(stairs.size({type: 'L', turn: 'left', width: 1}, .54), null)
  assert.notEqual(stairs.size({type: 'L', turn: 'left', width: 1}, .6), null)
  const m = big(.5, [lspec('y1', 'y-', 3)])
  const [s] = stairs.place(m)
  assert.equal(s.invalid, true)
  assert.ok(!s.parts)
  assert.equal(stairs.nearest({...m, rooms: [{...m.rooms[0], stairs: [manual('y1', 'y-', 3)]}]}, 4, 0, [30, 30], {type: 'L'}).ok, null)
  assert.equal(stairs.test(m, 4, 0, lspec('y1', 'y-', 3)), false)
  for (const rise of [.5, .6, 1, 1.5, 3, 5]) for (const spec of [manual('y1', 'y-', 3), lspec('y1', 'y-', 3), wspec('y1', 'x+', 3)]) for (const q of stairs.place(big(rise, [spec]))) {
    for (const p of [...(q.parts || []), ...(q.corner ? [q.corner] : []), ...(q.corners || [])]) assert.ok(p.w > 0 && p.d > 0, rise + ' ' + JSON.stringify(spec))
  }
})

// ---- B6: a typed stair on a loft is straight ----
test('an L or round-a-lift stair from a link on a loft is a straight stair, and it can be moved', () => {
  const loft = (spec, ridgeRise = 4) => ({length: 30, width: 15, height: 5, roof: 'gable', ridgeRise, openings: [], parts: {}, rooms: [room(5, 'loft', 10, 0, 14, 15, {stairs: [spec]})]})
  for (const spec of [lspec('x0', 'x+', 5), wspec('y1', 'x+', 1)]) {
    const [s] = stairs.place(loft(spec))
    assert.ok(!s.missing)
    assert.ok(!('type' in s) && !('turn' in s) && !('core' in s) && !s.parts && !s.corner && !s.corners && !s.eye, JSON.stringify(spec))
    assert.ok(s.w > 0 && s.d > 0)
    assert.match(stairs.describe(s, 'loft'), / · rett · /)
  }
  const m = loft(lspec('x0', 'x+', 5))
  assert.ok(stairs.places(m, 5, 0).length > 0, 'it has places on the loft')
  assert.ok(stairs.range(m, 5, 0), 'it has a range to move in')
})

// ---- Invariants of the L and wrap shapes ----
test('L and wrap stairs: parts inside the box, side by side, treads shared, heights rising to the top, head flush', () => {
  let checked = 0
  const head = s => {
    const p = s.parts[s.parts.length - 1]
    return p.up === 'x+' ? p.x + p.w - (s.x + s.w) : p.up === 'x-' ? p.x - s.x : p.up === 'y+' ? p.y + p.d - (s.y + s.d) : p.y - s.y
  }
  for (const rise of [.6, 1, 2, 3, 4, 5.1, 6, 8]) for (const width of [.9, 1, 1.2, 1.5]) for (const turn of TURNS) for (const edge of EDGES) for (const up of UPS) for (const inside of [false, true]) for (const type of ['L', 'wrap']) {
    const spec = {edge, inside, up, offset: 3, width, type, turn}
    if (!stairs.sound(spec) || !stairs.size(spec, rise)) continue
    const s = stairs.place(big(rise, [spec]))[0]
    const tag = JSON.stringify(spec) + ' rise ' + rise
    assert.ok(s.parts, 'parts ' + tag)
    checked++
    const pieces = [...s.parts, ...(s.corner ? [s.corner] : []), ...(s.corners || []), ...(s.eye ? [s.eye] : [])]
    assert.ok(pieces.every(q => within(q, s)), 'inside the box ' + tag)
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) assert.ok(!overlap(pieces[i], pieces[j]), 'overlap ' + i + ',' + j + ' ' + tag)
    if (type === 'wrap') assert.ok(Math.abs(pieces.reduce((a, q) => a + area(q), 0) - area(s)) < 1e-6, 'tiles the box ' + tag)
    assert.equal(s.parts.reduce((a, q) => a + q.steps, 0), stairs.risers(rise), 'steps ' + tag)
    const zs = [0, ...s.parts.flatMap(q => [q.z0, q.z1])]
    for (let i = 1; i < zs.length; i++) assert.ok(zs[i] >= zs[i - 1] - 1e-9, 'z monotonic ' + tag)
    assert.equal(s.parts.at(-1).z1, rise, 'top ' + tag)
    assert.ok(Math.abs(head(s)) < 1e-9, 'head flush ' + tag)
    assert.ok(s.parts.every(q => q.w > 1e-6 && q.d > 1e-6), 'no empty flight ' + tag)
    for (const q of s.parts) assert.ok((q.z1 - q.z0) / q.steps <= stairs.RISE + 1e-3, 'riser ' + tag)
  }
  assert.ok(checked > 1000, 'checked ' + checked)
})

// ---- clean(), old links ----
test('clean() makes plain data of junk: no type without a turn, no wrap outside, no extra keys, an offset clamped, two stairs at most', () => {
  const one = raw => plain(stairs.clean([{edge: 'y1', up: 'x+', offset: 1, ...raw}])), straight = {edge: 'y1', inside: false, up: 'x+', offset: 1}
  assert.deepEqual(one({type: 'L'}), [straight])
  assert.deepEqual(one({type: 'wrap', turn: 'left', inside: 1}), [straight])
  assert.equal(one({type: 'wrap', turn: 'left', inside: true, core: {}})[0].core, 'lift')
  assert.deepEqual(one({parts: [1], corner: {}, rise: 99, invalid: true, x: 5}), [straight])
  assert.equal(plain(stairs.clean([{edge: 'y1', up: 'y-', offset: 1e9}]))[0].offset, 200)
  assert.equal(stairs.clean([{auto: true}, {auto: true}, {auto: true}]).length, 2)
  assert.equal(stairs.clean('x'), undefined)
  assert.deepEqual(plain(stairs.clean([null, 1, 'x', []])), [])
})

test('an older link without stairs, or with stairs without a type, places exactly the same stair as before', () => {
  const m = shop()
  const old = rooms.restore(plain(m.rooms), m)
  const auto = rooms.restore([{...m.rooms[0], stairs: [{auto: true}]}], m)
  assert.deepEqual(plain(stairs.place({...m, rooms: old})), plain(stairs.place({...m, rooms: auto})))
  const [s] = plain(stairs.place({...m, rooms: old}))
  assert.ok(!('type' in s) && !('turn' in s) && !('parts' in s) && !('corner' in s))
  const typeless = plain(stairs.place(shop({stairs: [manual('y1', 'y-', 3)]}))[0])
  assert.ok(!('type' in typeless) && !('parts' in typeless) && !('turn' in typeless) && !('core' in typeless))
  const cleaned = {...m, rooms: rooms.restore([{...m.rooms[0], stairs: [manual('y1', 'y-', 3)]}], m)}
  assert.deepEqual(plain(stairs.place(cleaned)), plain(stairs.place(shop({stairs: [manual('y1', 'y-', 3)]}))))
})
