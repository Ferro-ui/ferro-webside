import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Steel frame rules for the SVG Stålramme layer and the axes, sized after Ferro's own models (see js/sketch-steel.js).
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

test('the system follows width, use and openSpan: beam, truss, multispan, storey', () => {
  assert.equal(S.system(hall({width: 7})), 'beam')
  assert.equal(S.system(hall({width: 12})), 'beam', 'up to 12 m one heavy beam')
  assert.equal(S.system(hall({width: 12, openSpan: true})), 'beam', 'never a truss on a small building')
  assert.equal(S.system(hall({width: 12.5})), 'truss')
  assert.equal(S.system(hall({width: 25, roof: 'flat'})), 'truss', 'a flat Lager is a truss hall too')
  assert.equal(S.system(hall({width: 25, purpose: 'Butikk'})), 'multispan')
  assert.equal(S.system(hall({width: 25, purpose: 'Kontor'})), 'multispan')
  assert.equal(S.system(hall({width: 25, purpose: 'Butikk', openSpan: true})), 'truss')
  assert.equal(S.system(hall({width: 25, openSpan: false})), 'multispan')
  assert.equal(S.system(hall({width: 60})), 'truss', 'wide trusses stay trusses')
  assert.equal(S.system(hall({width: 12, height: 6.5, rooms: [room(1, 'second', 0, 0, 20, 12)]})), 'storey')
  assert.equal(S.system(hall({width: 12, height: 6.5, rooms: [room(1, 'second', 0, 0, 6, 12)]})), 'beam', 'a small second floor is not a storey building')
})

test('Bamble 54×25×6 with columns wanted gives SHS150x6 columns on 5 lines across, IPE330 inner rafters', () => {
  const b = hall({length: 54, width: 25, height: 6, openSpan: false}), list = S.members(b), cols = list.filter(m => m.kind === 'column')
  assert.ok(cols.every(m => m.profile === 'SHS150x6'))
  assert.equal(uniq(cols, m => Math.round(m.a[1] * 10) / 10).length, 5, 'five column lines across')
  const frames = F.grid(b).frames.length
  assert.equal(cols.length, frames * 5)
  const inner = list.filter(m => m.kind === 'rafter' && m.role === 'main'), gable = list.filter(m => m.kind === 'rafter' && m.role === 'gable')
  assert.ok(inner.length && inner.every(m => m.profile === 'IPE330'))
  assert.ok(gable.length && gable.every(m => m.profile === 'IPE300'), 'gable rafters one step lighter')
  assert.equal(count(list, 'gableColumn'), 0, 'gable columns on the 6,25 m lines, no T posts needed')
  for (let i = 1; i < 5; i++) assert.ok(near(uniq(cols, m => Math.round(m.a[1] * 10) / 10)[i] - uniq(cols, m => Math.round(m.a[1] * 10) / 10)[i - 1], 6.25, .3))
})

test('Varnaveien 12×7×4 gives SHS100x5 columns, one beam of span/22 over the width, spacing ≤3 m', () => {
  const list = S.members(hall({length: 12, width: 7, height: 4}))
  const cols = list.filter(m => m.kind === 'column')
  assert.ok(cols.every(m => m.profile === 'SHS100x5'))
  assert.ok(list.filter(m => m.kind === 'rafter' && m.role === 'main').every(m => m.profile === 'IPE330'), '7 / 22 = 0,32 m')
  assert.ok(list.filter(m => m.kind === 'rafter' && m.role === 'gable').every(m => m.profile === 'IPE200'))
  const xs = uniq(cols, m => Math.round(m.a[0] * 100) / 100)
  assert.ok(xs.length >= 5)
  for (let i = 1; i < xs.length - 1; i++) assert.ok(xs[i + 1] - xs[i] <= 3 + 1e-6)
  assert.ok(xs[1] - xs[0] <= 3 + .2)
  assert.equal(uniq(cols.filter(m => m.role === 'main'), m => Math.round(m.a[1] * 10) / 10).length, 2, 'single span: columns on the two eaves')
})

test('column profile by wall height, wind columns T120 up to 6 m and T140 above', () => {
  const pick = h => S.members(hall({height: h})).find(m => m.kind === 'column').profile
  assert.deepEqual([4, 4.5, 6, 7.5, 8, 9, 10].map(pick), ['SHS100x5', 'SHS100x5', 'SHS150x6', 'SHS150x6', 'SHS150x8', 'SHS150x8', 'SHS200x8'])
  const shop = h => S.members(hall({height: h, length: 30, width: 25, purpose: 'Butikk'})).filter(m => m.kind === 'gableColumn')
  assert.equal(shop(6)[0].profile, 'T120')
  assert.equal(shop(7)[0].profile, 'T140')
  assert.deepEqual(uniq(shop(6), m => Math.round(m.a[1] * 100) / 100), [4.17, 12.5, 20.83], 'one post in the middle of each 8,33 m span')
  assert.equal(count(S.members(hall({length: 30, width: 25})), 'gableColumn'), 0, 'a truss hall has square columns in the gables, no T')
})

test('inner column lines only where columns are wanted, no haunches, no bracing, no purlins, no rods', () => {
  for (const w of [9, 12, 20, 25, 33]) {
    for (const extra of [{}, {purpose: 'Butikk'}, {openSpan: false}]) {
      const list = S.members(hall({width: w, length: 30, ...extra}))
      for (const m of list) assert.ok(!['haunch', 'brace', 'purlin', 'rod'].includes(m.kind), m.kind)
    }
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
  const cases = [hall({length: 54, width: 25}), hall({length: 12, width: 7, height: 4}), hall({width: 25, openSpan: false}), hall({roof: 'mono', width: 14}), hall({roof: 'flat'}),
    hall({length: 50, width: 30, height: 8}), hall({length: 30, width: 25, height: 7, ridgeRise: 5.05}), hall({length: 15, width: 18, roof: 'mono'}),
    hall({length: 40, width: 25, roof: 'flat', purpose: 'Butikk'}), hall({length: 60, width: 55, height: 9}), hall({width: 30, height: 4, roof: 'flat'}),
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

const frameOf = (list, x) => list.filter(m => near(m.a[0], x, .01) && near(m.b[0], x, .01))
const trussX = list => uniq(list.filter(m => m.kind === 'chord'), m => m.a[0])

test('50×30×8 gable Lager: trusses on the intermediate frames, the gables on columns no more than 6 m apart', () => {
  const b = hall({length: 50, width: 30, height: 8}), list = S.members(b), xs = F.grid(b).frames
  assert.equal(S.system(b), 'truss')
  assert.equal(trussX(list).length, xs.length - 2, 'a truss on every intermediate frame, none in the gables')
  for (const x of trussX(list)) {
    const cols = frameOf(list, x).filter(m => m.kind === 'column')
    assert.equal(cols.length, 2, 'no inner columns under a truss')
    assert.ok(cols.every(m => m.a[1] < 1 || m.a[1] > b.width - 1))
  }
  for (const x of [xs[0], xs.at(-1)]) {
    const fr = list.filter(m => m.kind === 'column' && m.role === 'gable' && Math.abs(m.a[0] - x) < .5)
    const ys = uniq(fr, m => m.a[1])
    assert.ok(ys.length >= 6)
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] <= 6 + 1e-6, 'gable columns ≤ 6 m apart')
    assert.equal(list.filter(m => m.kind === 'chord' && Math.abs(m.a[0] - x) < .5).length, 0)
  }
  const gable = list.filter(m => m.kind === 'rafter' && m.role === 'gable')
  assert.ok(gable.length && gable.every(m => m.profile !== 'IPE360' && S.PROFILES[m.profile].h <= 300), 'gable rafters sized by the gable spacing, not the width')
  assert.ok(list.filter(m => m.kind === 'chord').every(m => /^SHS200/.test(m.profile)), 'chords for 20–30 m')
  // Edge columns stop under the heel of the truss.
  for (const x of trussX(list)) {
    const fr = frameOf(list, x), bottom = Math.min(...fr.filter(m => m.kind === 'chord' && m.role === 'bottom').flatMap(m => [m.a[2], m.b[2]]))
    for (const c of fr.filter(m => m.kind === 'column')) assert.ok(c.b[2] <= bottom + 1e-6)
  }
})

test('a 22° gable truss has a raised bottom chord, width/11 deep at the ridge, panels near 2,2 m', () => {
  const b = hall({length: 30, width: 25, height: 7, ridgeRise: 5.05}), list = S.members(b), x = trussX(list)[0], fr = frameOf(list, x)
  const at = (role, y) => fr.filter(m => m.kind === 'chord' && m.role === role).flatMap(m => [m.a, m.b]).find(p => near(p[1], y, .01))[2]
  assert.ok(near(at('top', 12.5) - at('bottom', 12.5), 25 / 11, .05), 'depth at the ridge')
  const bottoms = fr.filter(m => m.kind === 'chord' && m.role === 'bottom')
  const heel = Math.min(...bottoms.map(m => m.a[2]))
  assert.ok(bottoms.filter(m => near(m.a[2], heel, 1e-3) && near(m.b[2], heel, 1e-3)).length >= 2, 'flat at the heels')
  assert.ok(at('bottom', 12.5) > heel + 1.5, 'raised in the middle')
  assert.ok(fr.some(m => m.kind === 'web' && m.role === 'vertical'))
  for (const m of fr.filter(m => m.kind === 'chord' && m.role === 'top')) {
    const len = Math.abs(m.b[1] - m.a[1])
    assert.ok(len >= 1.9 && len <= 2.5, 'panel ' + len)
  }
})

test('18×15 mono: a Warren truss without verticals and a flat bottom chord', () => {
  const b = hall({length: 15, width: 18, height: 6, roof: 'mono'}), list = S.members(b)
  assert.equal(S.system(b), 'truss')
  const x = trussX(list)[0], fr = frameOf(list, x)
  assert.equal(fr.filter(m => m.kind === 'web' && m.role === 'vertical').length, 0)
  assert.ok(fr.filter(m => m.kind === 'web').length >= 8)
  const bottom = fr.filter(m => m.kind === 'chord' && m.role === 'bottom')
  assert.ok(bottom.every(m => near(m.a[2], m.b[2], 1e-3)), 'flat bottom chord')
  assert.ok(fr.filter(m => m.kind === 'chord').every(m => /^HEA1[46]0$/.test(m.profile)), 'HEA chords up to 20 m')
  const top = fr.filter(m => m.kind === 'chord' && m.role === 'top'), z = bottom[0].a[2]
  assert.ok(top[0].a[2] - z >= 18 / 18 - .02, 'heel at least width/18')
  for (const m of top) {
    const len = Math.abs(m.b[1] - m.a[1])
    assert.ok(len >= 1.9 && len <= 2.5, 'panel ' + len)
  }
  assert.equal(top.length % 2, 0, 'an even number of panels')
})

test('a 10 m hall is one heavy IPE beam wall to wall, no inner columns, no truss', () => {
  const b = hall({length: 20, width: 10, height: 5}), list = S.members(b)
  assert.equal(S.system(b), 'beam')
  assert.equal(count(list, 'chord') + count(list, 'web'), 0)
  const main = list.filter(m => m.role === 'main' && m.kind === 'column')
  assert.equal(uniq(main, m => Math.round(m.a[1])).length, 2)
  const beam = list.filter(m => m.kind === 'rafter' && m.role === 'main')
  assert.ok(beam.every(m => S.PROFILES[m.profile].h / 1000 >= 10 / 22 - 1e-6 && /^IPE/.test(m.profile)))
})

test('Butikk 25 m wide: three spans on inner column lines (25/9 rounded up), the letters follow them', () => {
  const b = hall({length: 40, width: 25, height: 6, roof: 'flat', purpose: 'Butikk'}), list = S.members(b)
  const ys = uniq(list.filter(m => m.kind === 'column' && m.role === 'main'), m => Math.round(m.a[1]))
  assert.equal(ys.length, 4)
  const l = S.lines(b)
  assert.equal(l.system, 'multispan')
  assert.deepEqual([...l.columnLines].map(v => Math.round(v * 100) / 100), [0, 8.33, 16.67, 25])
  assert.deepEqual([...S.grid(b).letters].map(a => a.label), ['A', 'B', 'C', 'D'])
  assert.ok(near(S.grid(b).letters[0].at, 25), 'A at Langside A')
  assert.equal(count(S.members(hall({length: 40, width: 25, roof: 'flat'})), 'chord') > 0, true, 'the same hall as Lager has trusses')
})

test('lines: truss halls letter their gable columns, frames match the grid; wide trusses get heavier chords', () => {
  const b = hall({length: 50, width: 30, height: 8}), l = S.lines(b)
  assert.deepEqual([...l.columnLines], [...F.grid(b).columns])
  assert.deepEqual([...l.frames], [...F.grid(b).frames])
  assert.equal(S.lines(hall({existing: true})), null)
  assert.deepEqual(JSON.parse(JSON.stringify(S.grid(b))), JSON.parse(JSON.stringify(F.grid(b))))
  const wide = S.members(hall({length: 30, width: 40, height: 8}))
  assert.ok(wide.some(m => m.kind === 'chord' && m.profile === 'SHS250x10'))
  assert.equal(S.system(hall({width: 55})), 'truss')
  assert.ok(!('warn' in S), 'no warning flag')
})

test('a full second floor gives a storey building: floor beams, ties and an inner line over 7,5 m', () => {
  const b = hall({length: 12, width: 12, height: 6.5, rooms: [room(1, 'second', 0, 0, 12, 12)]}), list = S.members(b)
  assert.equal(S.system(b), 'storey')
  const zf = R.floorHeight(b, 'second') - .1
  const floor = list.filter(m => m.kind === 'beam')
  assert.ok(floor.length > 0)
  for (const m of floor) assert.ok(near(m.a[2] + m.depth / 2, zf, 1e-3), 'top of steel under the floor')
  assert.ok(floor.every(m => /^HE[AB]/.test(m.profile)))
  assert.equal(uniq(list.filter(m => m.kind === 'column' && m.role === 'main'), m => Math.round(m.a[1])).length, 3, 'inner column line')
})

test('a mezzanine reuses main columns and adds only the ones it needs', () => {
  const b = hall({length: 20, width: 12, height: 6, rooms: [room(1, 'deck', 12, 0, 8, 6, {height: 3})]}), list = S.members(b)
  const deckCols = list.filter(m => m.kind === 'deckColumn')
  assert.equal(deckCols.length, 3, 'x = 12 on y = 0 and 6, x = 15 on y = 6; the gable has a column at y = 6')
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

test('roof pitch: 10° gable and 6° mono by default, a typed pitch wins, an old ridge rise is kept', () => {
  assert.ok(near(R.roofRise(hall({width: 30, height: 8})), 2.645, .01), 'default gable 30 m wide')
  assert.ok(near(O.rise(hall({width: 18, roof: 'mono'})), 1.892, .01), 'default mono 18 m wide')
  assert.equal(R.roofRise(hall({roof: 'flat'})), 0)
  assert.ok(near(R.roofRise(hall({width: 25, height: 7, pitch: 15})), 3.35, .01), '15° on 25 m')
  assert.equal(R.ridgeRise(hall({width: 25, height: 7, ridgeRise: 5.05})), 5.05, 'an old link opens unchanged')
  assert.ok(near(R.roofRise(hall({width: 25, height: 7, ridgeRise: 5.05, pitch: 15})), 3.35, .01), 'pitch wins over the old rise')
  assert.ok(near(R.pitchOf(hall({width: 30, height: 8})), 10, .01))
  assert.ok(near(R.roofRise(hall({width: 30, height: 8, pitch: 30})), 8.66, .01), '30° on 30 m')
  assert.ok(near(R.roofRise(hall({width: 30, height: 8, pitch: 1})), 0.262, .01), '1° on 30 m')
})

test('a pitch outside 1..30 degrees is rejected', () => {
  for (const p of [1, 6, 10, 15, 22.5, 30]) assert.ok(R.validPitch(p), String(p))
  for (const p of [0.9, 30.1, 45, 0, -10, NaN, null, undefined, '10']) assert.ok(!R.validPitch(p), String(p))
})
