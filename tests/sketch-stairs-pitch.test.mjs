import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// A steep service stair (pitch 'steep') and a ladder (pitch 'ladder') to a deck or loft: numbers, size, place, clean, link, describe, checks, drawing.
class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.dataset = {}; this.textContent = '' }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return this.attrs[k] }
  append(...nodes) { this.children.push(...nodes) }
  get all() { return this.children.flatMap(c => [c, ...(c.all || [])]) }
  get lastChild() { return this.children.at(-1) }
  get childNodes() { return this.children }
  get firstChild() { return this.children[0] }
}
const document = {createElementNS: (ns, tag) => new Node(tag), createDocumentFragment: () => new Node('#fragment')}
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-frame.js', 'js/sketch-colors.js', 'js/sketch-stairs.js',
  'js/sketch-checks.js', 'js/sketch-drawing.js', 'js/sketch-link.js']
const ctx = {document, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URL, URLSearchParams}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.stairs=ferroStairs;this.checks=ferroChecks;this.link=ferroSketchLink;this.draw=drawFerroSketch;this.openings=ferroOpenings', ctx)
const {stairs, checks, rooms} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: level === 'ground' ? 'Kontor' : 'Lager', ...extra})
const shop = (deck = {}, more = []) => ({length: 24, width: 15, height: 6, roof: 'gable', openings: [], parts: {}, rooms: [room(4, 'deck', 16, 0, 8, 6, {height: 3, ...deck}), ...more]})
const manual = (edge, up, offset, extra = {}) => ({edge, inside: false, up, offset, width: 1, ...extra})
const placed = (spec, deck = {}, more = []) => stairs.place(shop({stairs: [spec], ...deck}, more))[0]

test('the numbers: steep steps are 20 cm, the run follows, the width range moves', () => {
  assert.equal(stairs.risers(3), 17)
  assert.equal(stairs.risers(3, 'steep'), 15)
  assert.equal(stairs.run(3, 1), 4)
  assert.equal(stairs.run(3, 1.0), stairs.run(3))
  assert.equal(stairs.run(3, .7, 'steep'), 2.8)
  assert.equal(stairs.widthOf({pitch: 'steep', width: .5}), .6)
  assert.equal(stairs.widthOf({pitch: 'steep', width: 2}), .9)
  assert.equal(stairs.widthOf({pitch: 'steep'}), .7)
  assert.equal(stairs.widthOf({width: .5}), .9)
  assert.equal(stairs.widthOf({}), 1)
  assert.equal(stairs.risers(3, 'ladder'), 11)
  assert.equal(stairs.run(3, 1, 'ladder'), .8)
  assert.equal(stairs.widthOf({pitch: 'ladder', width: 1.2}), .8)
})

test('size: steep is as long as its run, a ladder is 0,8 x 0,8 and not offered above 6 m', () => {
  assert.deepEqual(plain(stairs.size({pitch: 'steep'}, 3)), {along: 2.8, across: .7})
  assert.deepEqual(plain(stairs.size({pitch: 'ladder'}, 3)), {along: .8, across: .8})
  assert.deepEqual(plain(stairs.size({pitch: 'ladder'}, 6)), {along: .8, across: .8})
  assert.equal(stairs.size({pitch: 'ladder'}, 7), null)
  // A form that cannot have a pitch keeps its own numbers.
  assert.deepEqual(plain(stairs.size({type: 'L', pitch: 'steep', width: 1}, 3)), plain(stairs.size({type: 'L', width: 1}, 3)))
  assert.deepEqual(plain(stairs.size({type: 'top', pitch: 'steep', width: .7}, 3)), {along: 3.8, across: .7})
})

test('an automatic steep stair: 15 treads on the pitch, 0,7 m wide, the pitch on the placed stair', () => {
  const m = shop({stairs: [{auto: true, pitch: 'steep'}]})
  const s = stairs.place(m)[0]
  assert.ok(!s.missing && !s.invalid)
  assert.equal(s.pitch, 'steep')
  assert.equal(s.width, .7)
  assert.equal(Math.max(s.w, s.d), 2.8)
  assert.equal(stairs.flights(s).flights[0].steps, 15)
  assert.equal(stairs.risers(s.rise, s.pitch), 15)
  // A normal stair carries no pitch at all.
  const n = stairs.place(shop())[0]
  assert.ok(!('pitch' in n))
  assert.equal(Math.max(n.w, n.d), 4)
})

test('a ladder: 0,8 x 0,8, square to an edge outside only, rungs as steps', () => {
  const s = stairs.place(shop({stairs: [{auto: true, pitch: 'ladder'}]}))[0]
  assert.ok(!s.missing && !s.invalid)
  assert.equal(s.pitch, 'ladder')
  assert.deepEqual([s.w, s.d], [.8, .8])
  assert.ok(!s.inside)
  assert.equal(s.up, stairs.square[s.edge])
  assert.equal(stairs.flights(s).flights[0].steps, 11)
  // Hand-placed: square outside is fine, along an edge or inside is not.
  const ok = placed(manual('y1', 'y-', 1, {pitch: 'ladder', width: .8}))
  assert.ok(!ok.invalid && !ok.missing)
  assert.deepEqual([ok.w, ok.d], [.8, .8])
  assert.ok(placed(manual('y1', 'x+', 1, {pitch: 'ladder', width: .8})).invalid)
  assert.ok(placed({...manual('y1', 'x+', 1, {pitch: 'ladder', width: .8}), inside: true}).invalid)
  // Tracks and candidates: nothing but square-outside.
  const r = shop().rooms[0]
  for (const t of stairs.tracks(shop(), r, .8, .8, false, 'ladder')) assert.ok(!t.inside && t.up === stairs.square[t.edge])
  assert.ok(stairs.tracks(shop(), r, .8, .8, false, 'ladder').length === 4)
  for (const c of stairs.candidates(r, .8, shop(), .8, 'ladder')) assert.ok(!c.inside && c.up === stairs.square[c.edge])
})

test('a ladder at a rise of 7 m has no size and no place', () => {
  const m = shop({height: 7, stairs: [{auto: true, pitch: 'ladder'}]})
  assert.equal(stairs.size({pitch: 'ladder'}, stairs.riseOf(m, m.rooms[0])), null)
  assert.ok(stairs.place(m)[0].missing)
  const hand = shop({height: 7, stairs: [manual('y1', 'y-', 1, {pitch: 'ladder', width: .8})]})
  assert.ok(stairs.place(hand)[0].invalid)
})

test('a pitch on a platform that is not a deck or loft is ignored: 17 risers, normal numbers', () => {
  const m = {length: 24, width: 15, height: 6, roof: 'gable', openings: [], parts: {}, rooms: [room(1, 'second', 0, 0, 8, 6, {stairs: [{auto: true, pitch: 'steep'}]})]}
  const s = stairs.place(m)[0]
  assert.ok(!('pitch' in s))
  assert.equal(s.width, 1)
  assert.equal(stairs.risers(s.rise, s.pitch), Math.max(2, Math.ceil(s.rise / .18 - 1e-9)))
  const m2 = shop({level: 'second', height: undefined, stairs: [{auto: true, pitch: 'steep'}]})
  m2.rooms[0] = {...m2.rooms[0], level: 'second'}
  assert.ok(!('pitch' in stairs.place(m2)[0]))
  // The same deck at 3 m with a pitch on a 'second' room: 17 risers.
  const deckAsSecond = {...shop(), rooms: [room(4, 'second', 16, 0, 8, 6, {stairs: [{auto: true, pitch: 'steep'}]})]}
  const q = stairs.place(deckAsSecond)[0]
  assert.ok(!('pitch' in q))
  assert.equal(stairs.risers(q.rise, q.pitch), Math.max(2, Math.ceil(q.rise / .18 - 1e-9)))
  assert.equal(stairs.describe(q, 'mesanin').includes('driftstrapp'), false)
})

test('a ladder to a loft is ignored; a steep stair to a loft is kept', () => {
  const base = {length: 24, width: 15, height: 6, roof: 'gable', openings: [], parts: {}}
  const loft = stairs => ({...base, rooms: [room(1, 'loft', 4, 0, 10, 15, {stairs})]})
  assert.ok(!('pitch' in stairs.place(loft([{auto: true, pitch: 'ladder'}]))[0]))
  const s = stairs.place(loft([{auto: true, pitch: 'steep'}]))[0]
  if (!s.missing) assert.equal(s.pitch, 'steep')
})

test('clean: a pitch stays on a straight or top stair and on auto; L, U and wrap lose it; a ladder only square outside', () => {
  const c = list => plain(stairs.clean(list))
  assert.deepEqual(c([{auto: true, pitch: 'steep'}]), [{auto: true, pitch: 'steep'}])
  assert.deepEqual(c([{auto: true, pitch: 'ladder', width: 2}]), [{auto: true, pitch: 'ladder', width: .8}])
  assert.deepEqual(c([{auto: true, pitch: 'bratt'}]), [{auto: true}])
  assert.deepEqual(c([manual('y1', 'y-', 1, {pitch: 'steep', width: .5})]), [manual('y1', 'y-', 1, {pitch: 'steep', width: .6})])
  assert.deepEqual(c([manual('y1', 'x+', 1, {pitch: 'steep', type: 'top', width: .9})]), [manual('y1', 'x+', 1, {pitch: 'steep', type: 'top', width: .9})])
  assert.deepEqual(c([manual('y1', 'y-', 1, {pitch: 'steep', type: 'L', turn: 'left'})]), [manual('y1', 'y-', 1, {type: 'L', turn: 'left'})])
  assert.deepEqual(c([manual('y1', 'y-', 1, {pitch: 'steep', type: 'U', turn: 'left'})]), [manual('y1', 'y-', 1, {type: 'U', turn: 'left'})])
  const wrap = {edge: 'y1', inside: true, up: 'x+', offset: 1, width: 1, type: 'wrap', turn: 'left', core: 'lift'}
  assert.deepEqual(c([{...wrap, pitch: 'ladder'}]), [wrap])
  assert.deepEqual(c([manual('y1', 'x+', 1, {pitch: 'ladder', width: .8})]), [manual('y1', 'x+', 1, {width: .9})])
  assert.deepEqual(c([manual('y1', 'y-', 1, {pitch: 'ladder', width: 1})]), [manual('y1', 'y-', 1, {pitch: 'ladder', width: .8})])
})

test('a link keeps the pitch', async () => {
  const model = shop({stairs: [{auto: true, pitch: 'steep'}, manual('y1', 'y-', 1, {pitch: 'ladder', width: .8})]})
  const back = JSON.parse(JSON.stringify(rooms.clean ? model.rooms : model.rooms))
  assert.deepEqual(plain(stairs.clean(back[0].stairs)), plain(back[0].stairs))
})

test('describe: «driftstrapp» and «leider med ryggbøyle» replace «rett»', () => {
  const steep = placed({auto: true, pitch: 'steep'})
  const text = stairs.describe(steep, 'mesanin')
  assert.match(text, /^Trapp til mesanin · driftstrapp · 0,7 m bred · 15 trinn · /)
  assert.doesNotMatch(text, /rett/)
  const top = placed(manual('y1', 'x+', 0, {type: 'top', pitch: 'steep', width: .7}))
  assert.match(stairs.describe(top, 'mesanin'), /driftstrapp med topprepos/)
  const low = placed({auto: true, pitch: 'ladder'})
  assert.match(stairs.describe(low, 'mesanin'), /^Trapp til mesanin · leider · 11 trinn · /)
  const tall = placed({auto: true, pitch: 'ladder'}, {height: 4})
  assert.match(stairs.describe(tall, 'mesanin'), /^Trapp til mesanin · leider med ryggbøyle · 15 trinn · /)
})

test('checks: each steep stair and ladder gets the tip, a normal stair does not', () => {
  const tip = 'Driftstrapp/leider er ikke rømningsvei eller atkomst til fast arbeidsplass.'
  const hints = m => plain(checks.run(m).filter(h => h.text === tip))
  assert.equal(hints(shop()).length, 0)
  const one = hints(shop({stairs: [{auto: true, pitch: 'steep'}]}))
  assert.equal(one.length, 1)
  assert.equal(one[0].level, 'tips')
  assert.equal(hints(shop({stairs: [{auto: true, pitch: 'steep'}, manual('y1', 'y-', 1, {pitch: 'ladder', width: .8})]})).length, 2)
})

test('a stair with the pitch kept stays where a normal stair stood: nothing else changed', () => {
  const a = stairs.place(shop())[0], b = stairs.place(shop({stairs: [{auto: true}]}))[0]
  assert.deepEqual(plain(a), plain(b))
  assert.equal(stairs.test(shop(), 4, 0, manual('y1', 'x+', 0)), true)
})

test('nearest: changing the pitch moves the stair to a place where the new one fits; a form without a pitch drops it', () => {
  const m = shop({stairs: [manual('y1', 'x+', 0)]})
  const steep = stairs.nearest(m, 4, 0, [18, 6.5], {pitch: 'steep'})
  assert.ok(steep.ok)
  assert.equal(steep.ok.spec.pitch, 'steep')
  assert.equal(steep.ok.spec.width, .7)
  const lad = stairs.nearest(m, 4, 0, [18, 6.5], {pitch: 'ladder'})
  assert.equal(lad.ok.spec.pitch, 'ladder')
  assert.equal(lad.ok.spec.up, stairs.square[lad.ok.spec.edge])
  const m2 = shop({stairs: [lad.ok.spec]})
  const L = stairs.nearest(m2, 4, 0, [18, 6.5], {type: 'L'})
  assert.ok(!('pitch' in L.ok.spec))
  const back = stairs.nearest(shop({stairs: [steep.ok.spec]}), 4, 0, [18, 6.5], {pitch: 'normal'})
  assert.ok(!('pitch' in back.ok.spec))
  assert.equal(back.ok.spec.width, 1)
})

test('steep and ladder stairs are drawn in plan and 3D at any angle, no NaN', () => {
  const deck = stairs => ({level: 'deck', rooms: [{id: 4, level: 'deck', x: 10, y: 0, w: 8, d: 5, name: '', use: 'Lager', height: 3, stairs}]})
  const count = (view, angle, list) => {
    const svg = new Node('svg')
    svg.replaceChildren = (...nodes) => { svg.children = nodes }
    const m = {length: 20, width: 12, height: 5, roof: 'gable', wall: 'horizontal', cover: 'membrane', parts: {}, purpose: 'Lager', openings: [], rooms: [], layer: 'open', tilt: .49, section: 'all', ...deck(list)}
    m.placed = ctx.openings.layout(m).placed
    ctx.draw(svg, {...m, elevationWall: 'sideA', scene: true}, view, angle)
    const all = svg.all
    for (const n of all) for (const v of Object.values(n.attrs)) assert.ok(!/NaN|undefined/.test(v), 'no NaN in ' + n.tag)
    count.total = all.length
    return all.filter(n => n.dataset && n.dataset.stair !== undefined).length
  }
  for (const [view, angle] of [['plan', 0], ['volume', -.64], ['volume', 2.5], ['volume', 1]]) {
    count(view, angle, [{auto: true}])
    const plainTotal = count.total
    for (const pitch of ['steep', 'ladder']) {
      const auto = count(view, angle, [{auto: true, pitch}])
      assert.ok(auto > (view === 'plan' ? 1 : 8), view + ' ' + pitch + ' auto drawn, ' + auto)
      const hand = count(view, angle, [{edge: 'y1', inside: false, up: 'y-', offset: 2, width: pitch === 'ladder' ? .8 : .7, pitch}])
      assert.ok(hand > (view === 'plan' ? 1 : 8), view + ' ' + pitch + ' by hand drawn, ' + hand)
      if (view === 'plan') assert.notEqual(count.total, plainTotal, pitch + ': drawn with its own treads')
    }
  }
})
