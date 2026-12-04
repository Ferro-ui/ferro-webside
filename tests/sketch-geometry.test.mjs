import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The 3D scene: solids as plain data, built only from the answers of the existing pure helpers.
const files = ['js/openings.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-colors.js', 'js/sketch-bodies.js', 'js/sketch-frame.js', 'js/sketch-steel.js', 'js/sketch-geometry.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.G=ferroGeometry;this.B=ferroBodies;this.R=ferroRooms;this.O=ferroOpenings;this.S=ferroStairs', ctx)
const {G, B, R, O, S} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const hall = (extra = {}) => ({id: 1, turn: 0, existing: false, attach: null, length: 20, width: 12, height: 5, roof: 'gable', ridgeRise: null, base: true,
  wallColor: 'lysgra', openings: [], rooms: [], parts: {}, ...extra})
const room = (id, level, x, y, w, d, extra = {}) => ({id, level, x, y, w, d, name: '', use: level === 'ground' ? 'Kontor' : 'Lager', ...extra})
const solids = (b, kind, pick = {}) => G.scene([b]).bodies[0].solids.filter(s => s.kind === kind && Object.entries(pick).every(([k, v]) => s[k] === v))
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

test('a gable hall has four walls and two roof planes sharing the ridge', () => {
  const b = hall(), rise = R.ridgeRise(b)
  const walls = solids(b, 'wall')
  assert.deepEqual(plain(walls.map(w => w.wall).sort()), ['back', 'front', 'sideA', 'sideB'])
  const front = walls.find(w => w.wall === 'front')
  assert.equal(front.outline.length, 5, 'a pentagon')
  near(Math.max(...front.outline.map(p => p[1])), 5 + rise)
  assert.equal(front.outline.find(p => p[1] > 5 + rise - 1e-6)[0], 6, 'the apex is mid-wall')
  const roof = solids(b, 'roof')
  assert.equal(roof.length, 2)
  for (const r of roof) assert.equal(r.points.filter(p => p[1] === 6 && Math.abs(p[2] - (5 + rise)) < 1e-6).length, 2, 'two corners on the ridge at y = 6')
  const g = G.scene([b])
  assert.deepEqual(plain(g.bounds), {x0: 0, y0: 0, x1: 20, y1: 12, z1: Math.round((5 + rise) * 1000) / 1000})
})

test('mono and flat roofs are one plane', () => {
  const mono = hall({roof: 'mono'}), rise = O.rise(mono)
  assert.ok(rise > 0)
  near(Math.max(...solids(mono, 'wall', {wall: 'sideA'})[0].outline.map(p => p[1])), 5 + rise)
  near(Math.max(...solids(mono, 'wall', {wall: 'sideB'})[0].outline.map(p => p[1])), 5)
  assert.equal(solids(mono, 'roof').length, 1)
  const flat = solids(hall({roof: 'flat'}), 'roof')
  assert.equal(flat.length, 1)
  assert.ok(flat[0].points.every(p => p[2] === 5))
})

test('a door and a gate become holes at their placed positions, one opening per hole', () => {
  const b = hall({openings: [{type: 'gate', count: 1, width: 4, height: 4, wall: 'front'}, {type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA'}]})
  const {placed} = O.layout(b), walls = solids(b, 'wall')
  assert.equal(placed.length, 2)
  for (const p of placed) {
    const wall = walls.find(w => w.wall === p.wall)
    assert.deepEqual(plain(wall.holes), [{t0: p.start, t1: p.end, z0: p.bottom, z1: p.top}])
    const [o] = solids(b, 'opening', {wall: p.wall})
    assert.equal(o.type, p.type)
    assert.deepEqual(plain([o.t0, o.t1, o.z0, o.z1]), [p.start, p.end, p.bottom, p.top])
    const top = Math.max(...wall.outline.map(q => q[1]))
    for (const h of wall.holes) assert.ok(h.t0 >= 0 && h.z0 >= 0 && h.z1 <= top && h.t1 <= O.spanOf(b, p.wall))
  }
  assert.equal(solids(b, 'opening').length, solids(b, 'wall').flatMap(w => w.holes).length)
})

test('the base wall stands on new parts only, and is open under a gate', () => {
  const gate = {type: 'gate', count: 1, width: 4, height: 4, wall: 'front'}
  assert.ok(solids(hall(), 'box', {role: 'base'}).length >= 4)
  assert.equal(solids(hall({base: false}), 'box', {role: 'base'}).length, 0)
  assert.equal(solids(hall({existing: true}), 'box', {role: 'base'}).length, 0)
  const front = solids(hall({openings: [gate]}), 'box', {role: 'base'}).filter(s => s.max[0] < 0.2)
  assert.equal(front.length, 2, 'the front base wall is split around the gate')
})

test('a turned tilbygg lands on the main wall', () => {
  const list = [hall(), hall({id: 2, turn: 1, length: 8, width: 6, height: 4, roof: 'flat', attach: {to: 1, side: 'back', offset: 2}})]
  const rects = plain(B.layout(list)), scene = G.scene(list)
  const rot = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]]
  list.forEach((b, i) => {
    const {origin, turn, solids: sol} = scene.bodies[i]
    const g = sol.find(s => s.kind === 'box' && s.role === 'ground')
    const [a, c, d, e] = rot[turn]
    const map = ([x, y]) => [origin[0] + a * x + c * y, origin[1] + d * x + e * y]
    const xs = [g.min, g.max].map(map).map(p => p[0]), ys = [g.min, g.max].map(map).map(p => p[1])
    assert.deepEqual({x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys)}, rects[i])
  })
  assert.equal(scene.bounds.x1, rects[1].x1)
})

test('a mezzanine slab sits at its deck height, 0,4 m thick', () => {
  const b = hall({rooms: [room(4, 'deck', 12, 0, 8, 6, {height: 3})]})
  const [deck] = solids(b, 'box', {role: 'deck'})
  assert.equal(deck.max[2], R.floorHeight(b, 'deck', b.rooms[0]))
  near(deck.max[2] - deck.min[2], R.BUILDUP)
  assert.deepEqual(plain([deck.min[0], deck.min[1], deck.max[0], deck.max[1]]), [12, 0, 20, 6])
})

test('a partition leaves a gap where the door is', () => {
  const b = hall({rooms: [room(1, 'ground', 0, 0, 5, 4), room(2, 'ground', 5, 0, 5, 4)]})
  const items = b.rooms, doors = items.flatMap(r => R.doorsOf(b, items, r).filter(d => !R.onOuter(b, r, d.side)).map(d => R.doorLine(r, d)))
  assert.ok(doors.length, 'the fixture has an inner door')
  const parts = solids(b, 'box', {role: 'partition'})
  assert.ok(parts.length)
  for (const d of doors) {
    for (const p of parts) {
      if (p.min[2] >= 2.1 - 1e-6) continue
      const [lo, hi] = d.axis === 'y' ? [p.min[1], p.max[1]] : [p.min[0], p.max[0]]
      const [off0, off1] = d.axis === 'y' ? [p.min[0], p.max[0]] : [p.min[1], p.max[1]]
      if (off0 > d.at + 1e-6 || off1 < d.at - 1e-6) continue
      assert.ok(Math.min(hi, d.end) - Math.max(lo, d.start) <= 1e-6, 'no wall in the doorway below 2,1 m')
    }
    assert.ok(parts.some(p => p.min[2] >= 2.1 - 1e-6), 'a header above the door')
  }
})

test('stair flights climb the full rise and landings follow the rise', () => {
  const m = rooms => hall({height: 6, rooms})
  // 4 m rise: two flights and one landing.
  const straight = m([room(4, 'deck', 12, 0, 8, 6, {height: 4})])
  const g = G.scene([straight]).bodies[0].solids
  const flights = g.filter(s => s.kind === 'flight'), land = g.filter(s => s.kind === 'box' && s.role === 'landing')
  assert.equal(flights.length, 2)
  assert.equal(land.length, 1)
  assert.equal(flights.at(-1).z1, R.floorHeight(straight, 'deck', straight.rooms[0]))
  assert.equal(flights[0].z0, 0)
  // L: two flights and a landing. Wrap: three flights, two landings and a lift.
  const spec = extra => ({edge: 'y1', inside: false, up: 'y-', offset: 3, width: 1, ...extra})
  const L = m([room(4, 'deck', 12, 0, 8, 6, {height: 3, stairs: [spec({type: 'L', turn: 'left'})]})])
  const gl = G.scene([L]).bodies[0].solids
  assert.equal(gl.filter(s => s.kind === 'flight').length, 2)
  assert.equal(gl.filter(s => s.role === 'landing').length, 1)
  assert.equal(gl.filter(s => s.kind === 'flight').at(-1).z1, 3)
  const wrap = m([room(4, 'deck', 8, 0, 12, 8, {height: 3, stairs: [spec({inside: true, up: 'x+', offset: 1, type: 'wrap', turn: 'left', core: 'lift'})]})])
  assert.ok(!S.place(wrap)[0].missing, 'the fixture places the wrap stair')
  const gw = G.scene([wrap]).bodies[0].solids
  assert.equal(gw.filter(s => s.kind === 'flight').length, 3)
  assert.equal(gw.filter(s => s.role === 'landing').length, 2)
  assert.equal(gw.filter(s => s.role === 'lift').length, 1)
  assert.equal(gw.filter(s => s.kind === 'flight').at(-1).z1, 3)
})

test('the scene is plain JSON, finite, and every solid lies inside the bounds', () => {
  const list = [hall({openings: [{type: 'window', count: 2, width: 1.2, height: 1.2, wall: 'sideA'}, {type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideB'}],
    rooms: [room(1, 'ground', 0, 0, 5, 4), room(2, 'ground', 5, 0, 5, 4), room(4, 'deck', 12, 0, 8, 6, {height: 3})],
    parts: {sideA: {type: 'wing', share: .4, position: .5, depth: 3, height: 3}, front: {type: 'terrace', share: .5, position: .5, depth: 2, height: 1}}}),
  hall({id: 2, turn: 3, length: 8, width: 6, height: 4, roof: 'mono', attach: {to: 1, side: 'sideA', offset: 6}})]
  const scene = G.scene(list)
  assert.deepEqual(JSON.parse(JSON.stringify(scene)), plain(scene))
  const bad = []
  JSON.stringify(scene, (k, v) => {if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k);return v})
  assert.equal(JSON.stringify(scene).includes('null'), false)
  assert.deepEqual(bad, [])
  const {bounds} = scene, rot = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]]
  for (const body of scene.bodies) {
    const [a, c, d, e] = rot[body.turn]
    for (const s of body.solids) {
      const pts = s.kind === 'wall' ? [[...s.a, 0], [...s.b, 0]] : s.kind === 'roof' ? s.points : s.kind === 'box' ? [s.min, s.max] : s.kind === 'flight' ? [[s.x, s.y, s.z0], [s.x + s.w, s.y + s.d, s.z1]] : []
      for (const [x, y, z] of pts) {
        const gx = body.origin[0] + a * x + c * y, gy = body.origin[1] + d * x + e * y
        assert.ok(gx >= bounds.x0 - 1e-6 && gx <= bounds.x1 + 1e-6 && gy >= bounds.y0 - 1e-6 && gy <= bounds.y1 + 1e-6 && z <= bounds.z1 + 1e-6, s.kind)
      }
    }
  }
})

test('an existing part is a bare box without openings or rooms', () => {
  const b = hall({existing: true, openings: [{type: 'gate', count: 1, width: 4, height: 4, wall: 'front'}], rooms: [room(1, 'ground', 0, 0, 5, 4), room(4, 'deck', 12, 0, 8, 6, {height: 3})]})
  const s = G.scene([b]).bodies[0]
  assert.equal(s.existing, true)
  assert.equal(s.solids.length, 1)
  assert.deepEqual(plain([s.solids[0].kind, s.solids[0].role, s.solids[0].min, s.solids[0].max]), ['box', 'ground', [0, 0, 0], [20, 12, 5]])
})

test('every new body carries its steel next to the solids, an existing one none', () => {
  const [fresh] = G.scene([hall()]).bodies, [old] = G.scene([hall({existing: true})]).bodies
  assert.ok(fresh.steel.length > 0)
  assert.ok(fresh.steel.every(m => !('kind' in m) || typeof m.kind === 'string') && !fresh.solids.some(s => s.kind === 'column'))
  assert.deepEqual(plain(old.steel), [])
})
