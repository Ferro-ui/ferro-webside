import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// A straight stair with a landing at the top (type 'top'): size, place, arrival, the track along the edge, clean, link, describe.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-checks.js', 'js/sketch-link.js']
const ctx = {TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URL, URLSearchParams}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.stairs=ferroStairs;this.link=ferroSketchLink', ctx)
const {stairs, link} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: level === 'ground' ? 'Kontor' : 'Lager', ...extra})
const shop = (deck = {}, more = []) => ({length: 24, width: 15, height: 6, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 16, 0, 8, 6, {height: 3, ...deck}), ...more]})
const manual = (edge, up, offset, extra = {}) => ({edge, inside: false, up, offset, width: 1, ...extra})
const EDGES = ['x0', 'x1', 'y0', 'y1'], UPS = ['x+', 'x-', 'y+', 'y-']
const placed = (spec, deck = {}) => stairs.place(shop({stairs: [spec], ...deck}))[0]

test('a stair with a top landing is as long as the run plus the landing, as wide as the stair', () => {
  assert.deepEqual(plain(stairs.size({type: 'top', width: 1}, 3)), {along: 5, across: 1})
  assert.deepEqual(plain(stairs.size({type: 'top', width: 1.2}, 3)), {along: 5.2, across: 1.2})
})

test('a top stair along the edge: one flight and the landing at the head, arriving on the edge', () => {
  const s = placed(manual('y1', 'x+', 0, {type: 'top'}))
  assert.ok(!s.invalid && !s.missing)
  assert.deepEqual(plain({x: s.x, y: s.y, w: s.w, d: s.d}), {x: 16, y: 6, w: 5, d: 1})
  assert.equal(s.parts.length, 1)
  assert.equal(s.corner, undefined)
  assert.deepEqual(plain(s.parts[0]), {x: 16, y: 6, w: 4, d: 1, up: 'x+', z0: 0, z1: 3, steps: 17})
  assert.deepEqual(plain(s.corners), [{x: 20, y: 6, w: 1, d: 1, z: 3}])
  assert.deepEqual(plain(s.arrival), {axis: 'x', at: 6, lo: 20, hi: 21})
  // Up towards x-: the landing is at the low end.
  const back = placed(manual('y1', 'x-', 0, {type: 'top'}))
  assert.ok(!back.invalid)
  assert.deepEqual([back.corners[0].x, back.corners[0].x + back.corners[0].w], [16, 17])
  assert.deepEqual([back.parts[0].x, back.parts[0].x + back.parts[0].w], [17, 21])
})

test('the flight may reach past the end of the edge, the landing may not', () => {
  const m = shop({stairs: [manual('y1', 'x+', -4, {type: 'top'})]})
  const s = stairs.place(m)[0]
  assert.ok(!s.invalid, 'valid with the flight over the edge end')
  assert.deepEqual([s.corners[0].x, s.corners[0].x + s.corners[0].w], [16, 17])
  assert.deepEqual(plain(stairs.range(m, 4, 0)), {lo: -4, hi: 3})
  assert.ok(stairs.place(shop({stairs: [manual('y1', 'x+', -4.1, {type: 'top'})]}))[0].invalid, 'landing off the edge')
  assert.ok(stairs.place(shop({stairs: [manual('y1', 'x+', 3.1, {type: 'top'})]}))[0].invalid, 'landing off the other end')
})

test('a rise above 3,3 m gets resting landings before the top landing', () => {
  const s = placed(manual('y1', 'x+', 0, {type: 'top'}), {height: 4})
  assert.equal(s.parts.length, 2)
  assert.equal(s.corners.length, 2)
  assert.equal(s.corners[1].z, 4)
  assert.equal(s.w, 7.3)
  assert.equal(stairs.size({type: 'top', width: 1}, 4).along, 7.3)
})

test('clean keeps a top stair along an edge outside; inside or square loses the type and stays sound; a link keeps it', () => {
  const spec = manual('y1', 'x+', 0, {type: 'top'})
  assert.deepEqual(plain(stairs.clean([spec])), [spec])
  for (const bad of [manual('y1', 'x+', 0, {type: 'top', inside: true}), manual('y1', 'y-', 3, {type: 'top'})]) {
    const [c] = plain(stairs.clean([bad]))
    assert.equal(c.type, undefined)
    assert.ok(stairs.sound(c))
  }
  assert.equal(stairs.sound(manual('y1', 'x+', 0, {type: 'top', inside: true})), false)
  const m = shop({stairs: [spec]})
  assert.deepEqual(plain(stairs.clean(plain(m.rooms[0].stairs))), [spec])
  assert.equal(typeof link.encode, 'function')
})

test('specOf round-trips the type, and nearest finds a place for a top stair', () => {
  const m = shop({stairs: [manual('y1', 'x+', 1, {type: 'top'})]})
  const s = stairs.place(m)[0]
  const spec = plain(stairs.specOf(m, s))
  assert.equal(spec.type, 'top')
  assert.deepEqual(plain(stairs.place({...m, rooms: [{...m.rooms[0], stairs: [spec]}]})[0].corners), plain(s.corners))
  const straight = shop({stairs: [manual('y1', 'y-', 3)]})
  assert.ok(stairs.nearest(straight, 4, 0, [19, 8], {type: 'top'}).ok, 'a place exists')
  assert.equal(stairs.nearest(straight, 4, 0, [19, 8], {type: 'top'}).ok.spec.type, 'top')
})

test('a top stair is described', () => {
  const s = placed(manual('y1', 'x+', 0, {type: 'top'}))
  assert.equal(stairs.describe(s, 'mesanin'), 'Trapp til mesanin · rett med topprepos · 1,0 m bred · 17 trinn · ved langside A')
})

test('every valid top stair arrives with the landing along the edge, whatever edge, way up and offset', () => {
  let valid = 0
  for (const edge of EDGES) for (const up of UPS) for (const offset of [-5, -4, -1, 0, 0.5, 2, 3, 4]) {
    const spec = manual(edge, up, offset, {type: 'top'})
    if (!stairs.sound(spec)) continue
    const s = stairs.place(shop({stairs: [spec]}))[0]
    if (s.invalid) continue
    valid++
    assert.ok(s.arrival, JSON.stringify(spec))
    const along = edge[0] === 'y' ? [16, 24] : [0, 6]
    assert.ok(s.arrival.lo >= along[0] - 1e-6 && s.arrival.hi <= along[1] + 1e-6, JSON.stringify(spec) + ' ' + JSON.stringify(s.arrival))
  }
  assert.ok(valid > 5)
})

test('step and ways keep a top stair a top stair', () => {
  const m = shop({stairs: [manual('y1', 'x+', 0, {type: 'top'})]})
  assert.equal(stairs.step(m, 4, 0, .1).type, 'top')
  const ways = stairs.ways(m, 4, 0)
  assert.deepEqual(plain(ways.map(w => w.up).sort()), ['x+', 'x-'])
  assert.ok(ways.every(w => w.spec.type === 'top'))
})
