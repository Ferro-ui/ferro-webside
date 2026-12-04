import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// A U stair (type 'U'): size, place, arrival, turns, inside, loft, clean, describe, the long-flight hint.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-checks.js', 'js/sketch-link.js']
const ctx = {TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URL, URLSearchParams}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.stairs=ferroStairs;this.checks=ferroChecks', ctx)
const {stairs, checks} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: level === 'ground' ? 'Kontor' : 'Lager', ...extra})
const shop = (deck = {}, more = []) => ({length: 24, width: 15, height: 6, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 16, 0, 8, 6, {height: 3, ...deck}), ...more]})
const manual = (edge, up, offset, extra = {}) => ({edge, inside: false, up, offset, width: 1, ...extra})
const EDGES = ['x0', 'x1', 'y0', 'y1'], UPS = ['x+', 'x-', 'y+', 'y-']
const placed = (spec, deck = {}) => stairs.place(shop({stairs: [spec], ...deck}))[0]
const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > 1e-6

test('U stair size: width + treads along, two widths across; too low a rise has none', () => {
  assert.deepEqual(plain(stairs.size({type: 'U', turn: 'left', width: 1}, 3)), {along: 3, across: 2})
  assert.equal(stairs.size({type: 'U', turn: 'left', width: 1}, .5), null)
})

test('a U stair square to the edge: two flights side by side, a half landing, arriving on the edge', () => {
  const s = placed(manual('y1', 'y-', 3, {type: 'U', turn: 'left'}))
  assert.ok(!s.invalid && !s.missing)
  assert.deepEqual(plain({x: s.x, y: s.y, w: s.w, d: s.d}), {x: 19, y: 6, w: 2, d: 3})
  assert.deepEqual(plain(s.parts[0]), {x: 19, y: 6.25, w: 1, d: 1.75, up: 'y+', z0: 0, z1: 1.412, steps: 8})
  assert.deepEqual(plain(s.parts[1]), {x: 20, y: 6, w: 1, d: 2, up: 'y-', z0: 1.412, z1: 3, steps: 9})
  assert.deepEqual(plain(s.corner), {x: 19, y: 8, w: 2, d: 1, z: 1.412})
  assert.deepEqual(plain(s.arrival), {axis: 'x', at: 6, lo: 20, hi: 21})
  const right = placed(manual('y1', 'y-', 3, {type: 'U', turn: 'right'}))
  assert.equal(right.parts[1].x, 19)
  assert.ok(!right.invalid)
})

test('every sound U stair: steps add up, flights and landing do not overlap, all inside the box', () => {
  let n = 0
  for (const edge of EDGES) for (const up of UPS) for (const turn of ['left', 'right']) for (const inside of [false, true]) {
    const spec = manual(edge, up, 2, {type: 'U', turn, inside})
    if (!stairs.sound(spec)) continue
    const s = stairs.place(shop({stairs: [spec]}))[0]
    n++
    assert.equal(s.parts.reduce((a, q) => a + q.steps, 0), 17)
    const all = [...s.parts, s.corner]
    for (let i = 0; i < all.length; i++) {
      assert.ok(all[i].x >= s.x - 1e-6 && all[i].y >= s.y - 1e-6 && all[i].x + all[i].w <= s.x + s.w + 1e-6 && all[i].y + all[i].d <= s.y + s.d + 1e-6)
      for (let j = i + 1; j < all.length; j++) assert.ok(!overlap(all[i], all[j]))
    }
  }
  assert.ok(n >= 8)
})

test('a U stair inside the deck is sound, within the deck and has no arrival; along an edge outside it is not sound', () => {
  const inner = manual('y1', 'x+', 1, {type: 'U', turn: 'left', inside: true})
  assert.ok(stairs.sound(inner))
  const s = placed(inner)
  assert.ok(!s.invalid && !s.missing)
  assert.ok(s.x >= 16 && s.y >= 0 && s.x + s.w <= 24 && s.y + s.d <= 6)
  assert.equal(s.arrival, null)
  const outer = manual('y1', 'x+', 1, {type: 'U', turn: 'left'})
  assert.equal(stairs.sound(outer), false)
  const [c] = plain(stairs.clean([outer]))
  assert.equal(c.type, undefined)
  assert.ok(stairs.sound(c))
  const keep = manual('y1', 'y-', 3, {type: 'U', turn: 'left'})
  assert.deepEqual(plain(stairs.clean([keep])), [keep])
})

test('on a loft a U stair is a straight stair; nearest finds a place for U and keeps the form', () => {
  const m = shop({stairs: [manual('y1', 'y-', 3)]})
  const found = stairs.nearest(m, 4, 0, [19, 8], {type: 'U'}).ok
  assert.ok(found)
  assert.equal(found.spec.type, 'U')
  const loft = {...shop(), rooms: [room(5, 'loft', 4, 4, 10, 6, {stairs: [manual('x1', 'x-', 1, {type: 'U', turn: 'left'})]})]}
  const s = stairs.place(loft)[0]
  assert.equal(s.type, undefined)
})

test('a U stair is described, and a long flight gets the stair-long hint', () => {
  const s = placed(manual('y1', 'y-', 3, {type: 'U', turn: 'left'}))
  assert.equal(stairs.describe(s, 'mesanin'), 'Trapp til mesanin · U-trapp (sving venstre) · 1,0 m bred · 17 trinn · ved langside A')
  assert.ok(stairs.describe({...s, turn: 'right'}, 'mesanin').includes('(sving høyre)'))
  const tall = {length: 24, width: 15, height: 9, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 8, 0, 8, 6, {height: 7, stairs: [manual('y1', 'y-', 3, {type: 'U', turn: 'left'})]})]}
  assert.ok(checks.run(tall).some(h => h.id === 'stair-long-4-0'))
})
