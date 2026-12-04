import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Steel frame sizing rules (not loaded on the site yet; kept for the SVG Stålramme layer), sized after Ferro's own models (see js/sketch-steel.js).
const files = ['js/openings.js', 'js/room-plan.js', 'js/sketch-frame.js', 'js/sketch-steel.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.S=ferroSteel;this.F=ferroFrame;this.R=ferroRooms;this.O=ferroOpenings', ctx)
const {S, F, R, O} = ctx
const hall = (extra = {}) => ({id: 1, turn: 0, existing: false, attach: null, length: 20, width: 12, height: 6, roof: 'gable', ridgeRise: null, base: true,
  wallColor: 'lysgra', openings: [], rooms: [], parts: {}, ...extra})
const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: 'Lager', ...extra})
const count = (list, kind, profile) => list.filter(m => m.kind === kind && (!profile || m.profile === profile)).length
const uniq = (list, key) => [...new Set(list.map(key))].sort((a, b) => a - b)
const near = (a, b, e = .02) => Math.abs(a - b) < e

test('an existing building has no steel', () => {
  assert.deepEqual([...S.members(hall({existing: true}))], [])
  assert.equal(S.system(hall({existing: true})), null)
})

test('the system follows the size: beam, multispan, truss, storey', () => {
  assert.equal(S.system(hall({width: 7})), 'beam')
  assert.equal(S.system(hall({width: 12})), 'multispan')
  assert.equal(S.system(hall({width: 25})), 'multispan')
  assert.equal(S.system(hall({width: 25, openSpan: true})), 'truss')
  assert.equal(S.system(hall({width: 7, openSpan: true})), 'beam', 'a narrow building needs no truss')
  assert.equal(S.system(hall({width: 12, height: 6.5, rooms: [room(1, 'second', 0, 0, 20, 12)]})), 'storey')
  assert.equal(S.system(hall({width: 12, height: 6.5, rooms: [room(1, 'second', 0, 0, 6, 12)]})), 'multispan', 'a small second floor is not a storey building')
})

test('Bamble 54×25×6 gives SHS150x6 columns on 5 lines across, IPE330 inner rafters', () => {
  const b = hall({length: 54, width: 25, height: 6}), list = S.members(b), cols = list.filter(m => m.kind === 'column')
  assert.ok(cols.every(m => m.profile === 'SHS150x6'))
  assert.equal(uniq(cols, m => Math.round(m.a[1] * 10) / 10).length, 5, 'five column lines across')
  const frames = F.grid(b).frames.length
  assert.equal(cols.length, frames * 5)
  const inner = list.filter(m => m.kind === 'rafter' && m.role === 'main'), gable = list.filter(m => m.kind === 'rafter' && m.role === 'gable')
  assert.ok(inner.length && inner.every(m => m.profile === 'IPE330'))
  assert.ok(gable.length && gable.every(m => m.profile === 'IPE300'), 'gable rafters one step lighter')
  assert.ok(count(list, 'gableColumn', 'T120') > 0)
  for (let i = 1; i < 5; i++) assert.ok(near(uniq(cols, m => Math.round(m.a[1] * 10) / 10)[i] - uniq(cols, m => Math.round(m.a[1] * 10) / 10)[i - 1], 6.25, .3))
})

test('Varnaveien 12×7×4 gives SHS100x5 columns, IPE200 rafters, spacing ≤3 m', () => {
  const list = S.members(hall({length: 12, width: 7, height: 4}))
  const cols = list.filter(m => m.kind === 'column')
  assert.ok(cols.every(m => m.profile === 'SHS100x5'))
  assert.ok(list.filter(m => m.kind === 'rafter').every(m => m.profile === 'IPE200'))
  const xs = uniq(cols, m => Math.round(m.a[0] * 100) / 100)
  assert.ok(xs.length >= 5)
  for (let i = 1; i < xs.length - 1; i++) assert.ok(xs[i + 1] - xs[i] <= 3 + 1e-6)
  assert.ok(xs[1] - xs[0] <= 3 + .2)
  assert.equal(uniq(cols, m => Math.round(m.a[1] * 10) / 10).length, 2, 'single span: columns on the two eaves')
})

test('column profile by wall height, wind columns T120 up to 6 m and T140 above', () => {
  const pick = h => S.members(hall({height: h})).find(m => m.kind === 'column').profile
  assert.deepEqual([4, 4.5, 6, 7.5, 8, 9, 10].map(pick), ['SHS100x5', 'SHS100x5', 'SHS150x6', 'SHS150x6', 'SHS150x8', 'SHS150x8', 'SHS200x8'])
  assert.equal(S.members(hall({height: 6, length: 30, width: 25})).find(m => m.kind === 'gableColumn').profile, 'T120')
  assert.equal(S.members(hall({height: 7, length: 30, width: 25})).find(m => m.kind === 'gableColumn').profile, 'T140')
})

test('no span over 6,5 m, no haunches, no bracing, no purlins, no rods', () => {
  for (const w of [9, 12, 20, 25, 33]) {
    const list = S.members(hall({width: w, length: 30}))
    const ys = uniq(list.filter(m => m.kind === 'column'), m => Math.round(m.a[1] * 100) / 100)
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] <= 6.5 + .3, 'W ' + w)
    for (const m of list) assert.ok(!['haunch', 'brace', 'purlin', 'rod'].includes(m.kind), m.kind)
  }
  assert.equal(S.members(hall({width: 12, roof: 'flat'})).filter(m => m.kind === 'rafter').length > 0, true)
})

test('columns stand on the frame grid, custom bays included', () => {
  const b = hall({length: 20, width: 12, bays: [4, 6, 6, 4]})
  assert.ok(F.custom(b))
  const xs = uniq(S.members(b).filter(m => m.kind === 'column'), m => Math.round(m.a[0] * 10) / 10)
  const grid = F.grid(b).frames
  assert.equal(xs.length, grid.length)
  xs.forEach((x, i) => assert.ok(near(x, grid[i], .2), x + ' vs ' + grid[i]))
})

test('no member leaves the envelope, mesh included', () => {
  const cases = [hall({length: 54, width: 25}), hall({length: 12, width: 7, height: 4}), hall({width: 25, openSpan: true}), hall({roof: 'mono', width: 14}), hall({roof: 'flat'}),
    hall({height: 6.5, rooms: [room(1, 'second', 0, 0, 20, 12)]}), hall({rooms: [room(1, 'deck', 12, 0, 8, 6, {height: 3})]})]
  for (const b of cases) {
    const list = S.members(b), top = b.height + O.rise(b) + 1e-6, mesh = S.mesh(list)
    assert.ok(list.length > 0)
    for (const m of list) for (const p of [m.a, m.b]) assert.ok(p[0] >= 0 && p[0] <= b.length && p[1] >= 0 && p[1] <= b.width && p[2] >= 0 && p[2] <= top, JSON.stringify(m))
    for (let i = 0; i < mesh.length; i += 3) {
      assert.ok(mesh[i] >= -1e-3 && mesh[i] <= b.length + 1e-3, 'x ' + mesh[i])
      assert.ok(mesh[i + 1] >= -1e-3 && mesh[i + 1] <= b.width + 1e-3, 'y ' + mesh[i + 1])
      assert.ok(mesh[i + 2] >= -1e-3 && mesh[i + 2] <= top + 1e-3, 'z ' + mesh[i + 2])
    }
  }
})

test('a truss over the width only for openSpan, with chords and webs and columns at the eaves', () => {
  const b = hall({length: 30, width: 25, openSpan: true}), list = S.members(b)
  assert.equal(S.system(b), 'truss')
  assert.ok(count(list, 'chord') > 0 && count(list, 'web') > 0)
  assert.equal(count(list, 'chord', 'SHS150x6'), count(list, 'chord'))
  const cols = list.filter(m => m.kind === 'column' && m.role === 'main')
  assert.equal(uniq(cols, m => Math.round(m.a[1])).length, 2)
  assert.equal(count(S.members(hall({width: 25})), 'chord'), 0)
})

test('a full second floor gives a storey building: floor beams, ties and an inner line over 7,5 m', () => {
  const b = hall({length: 12, width: 12, height: 6.5, rooms: [room(1, 'second', 0, 0, 12, 12)]}), list = S.members(b)
  assert.equal(S.system(b), 'storey')
  const zf = R.floorHeight(b, 'second') - .1
  const floor = list.filter(m => m.kind === 'beam')
  assert.ok(floor.length > 0)
  for (const m of floor) assert.ok(near(m.a[2] + m.depth / 2, zf, 1e-3), 'top of steel under the floor')
  assert.ok(floor.every(m => /^HE[AB]/.test(m.profile)))
  assert.equal(uniq(list.filter(m => m.kind === 'column'), m => Math.round(m.a[1])).length, 3, 'inner column line')
})

test('a mezzanine reuses main columns and adds only the ones it needs', () => {
  const b = hall({length: 20, width: 12, height: 6, rooms: [room(1, 'deck', 12, 0, 8, 6, {height: 3})]}), list = S.members(b)
  const deckCols = list.filter(m => m.kind === 'deckColumn')
  assert.equal(deckCols.length, 2, 'x = 12 on y = 0 and 6; the others are main columns')
  assert.ok(deckCols.every(m => m.profile === 'SHS100x5'))
  for (const m of deckCols) assert.ok(m.b[2] <= 3 - .1 + 1e-6)
  const beams = list.filter(m => m.kind === 'deckBeam')
  assert.ok(beams.some(m => m.role === 'primary') && beams.some(m => m.role === 'secondary'))
  const sec = beams.filter(m => m.role === 'secondary'), ys = uniq(sec, m => Math.round(m.a[1] * 100) / 100)
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] <= 2.4 + 1e-6)
  for (const m of beams) assert.ok(near(m.a[2] + m.depth / 2, 2.9, 1e-3))
})

test('members are plain data and the answer is deterministic', () => {
  const b = hall({length: 54, width: 25}), one = S.members(b), two = S.members(b)
  assert.deepEqual(JSON.parse(JSON.stringify(one)), JSON.parse(JSON.stringify(two)))
  for (const m of one) {
    assert.ok(S.PROFILES[m.profile], m.profile)
    assert.ok(m.depth > 0 && m.width > 0 && m.a.length === 3 && m.b.length === 3 && m.a.concat(m.b).every(Number.isFinite))
  }
  assert.deepEqual([...S.mesh(one)], [...S.mesh(two)])
})

test('mesh: 36 vertices per box, 3 boxes per I-section, 1 per hollow section, all finite', () => {
  const one = (profile, a, b) => S.mesh([{kind: 'column', profile, depth: .1, width: .1, a, b, role: 'x'}])
  assert.equal(one('SHS100x5', [1, 1, 0], [1, 1, 3]).length, 36 * 3)
  assert.equal(one('IPE300', [0, 1, 1], [5, 1, 1]).length, 3 * 36 * 3)
  assert.equal(one('T120', [1, 1, 0], [1, 1, 3]).length, 2 * 36 * 3)
  const all = S.mesh(S.members(hall({length: 54, width: 25})))
  assert.ok(all.length > 0 && all.length % 9 === 0 && all.every(Number.isFinite))
  assert.deepEqual([...S.mesh([])], [])
})

test('triangles face outwards: a box column has all normals pointing away from its centre', () => {
  const v = S.mesh([{kind: 'column', profile: 'SHS150x6', depth: .15, width: .15, a: [2, 2, 0], b: [2, 2, 3], role: 'x'}])
  for (let i = 0; i < v.length; i += 9) {
    const p = [0, 1, 2].map(k => [v[i + 3 * k], v[i + 3 * k + 1], v[i + 3 * k + 2]])
    const e1 = p[1].map((x, k) => x - p[0][k]), e2 = p[2].map((x, k) => x - p[0][k])
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const mid = p[0].map((x, k) => x - [2, 2, 1.5][k])
    assert.ok(n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] > 0)
  }
})

test('the weight of a Bamble-sized hall is plausible, in kg/m²', () => {
  const b = hall({length: 54, width: 25}), kg = S.weight(S.members(b)) / (54 * 25)
  assert.ok(kg > 12 && kg < 50, kg)
})
