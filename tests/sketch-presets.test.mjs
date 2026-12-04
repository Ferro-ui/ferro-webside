import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Ready-made plan layouts for step 1: rooms and stairs scaled to the entered measures.
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-presets.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.rooms=ferroRooms;this.stairs=ferroStairs;this.presets=ferroPresets', ctx)
const {rooms, stairs, presets} = ctx
const sizes = [[20, 12, 6], [36, 15, 7], [54, 14.7, 8]]
const grid = n => Math.abs(n * 10 - Math.round(n * 10)) < 1e-6

test("'none' is an empty hall", () => {
  for (const [length, width, height] of sizes) assert.deepEqual(JSON.parse(JSON.stringify(presets.build('none', {length, width, height, roof: 'gable'}).rooms)), [])
})

test('every layout is null with a reason, or has rooms that fit and stairs that find a place', () => {
  for (const p of presets.list) for (const [length, width, height] of sizes) {
    const o = {length, width, height, roof: 'gable'}, b = presets.build(p.id, o), tag = `${p.id} ${length}x${width}x${height}`
    if (!b) {assert.ok(presets.why(p.id, o), tag + ': no reason');continue}
    assert.equal(presets.why(p.id, o), '', tag)
    const ids = b.rooms.map(r => r.id)
    assert.deepEqual(ids, ids.map((_, i) => i + 1), tag + ': ids 1..n')
    const model = {...o, openings: [], parts: {}, rooms: b.rooms, ...(b.floor2 !== undefined ? {floor2: b.floor2} : {})}
    assert.equal(rooms.misfits(model).size, 0, tag + ': misfits')
    for (const r of b.rooms) {
      assert.ok([r.x, r.y, r.w, r.d].every(grid), tag + ': 0.1 m grid')
      assert.ok(rooms.uses.includes(r.use), tag + ': use ' + r.use)
    }
    for (const s of stairs.place(model)) {assert.ok(!s.missing, tag + ': missing stair');assert.ok(!s.invalid, tag + ': invalid stair')}
  }
})

test('the office layout has an office block, a stair and a lower 2. etasje under tall walls', () => {
  const b = presets.build('office', {length: 54, width: 14.7, height: 8, roof: 'gable'})
  const levels = new Set(b.rooms.map(r => r.level))
  assert.deepEqual([...levels].sort(), ['ground', 'second'])
  assert.equal(b.floor2, 5.1)
  assert.equal(b.rooms.filter(r => r.stairs).length, 1)
  assert.equal(Math.max(...b.rooms.map(r => r.x + r.w)), presets.officeLength(54))
  assert.equal(presets.build('office', {length: 20, width: 12, height: 5, roof: 'gable'}).floor2, undefined)
})

test('layouts that do not fit small measures are null and say why', () => {
  assert.equal(presets.build('office', {length: 12, width: 12, height: 6, roof: 'gable'}), null)
  assert.match(presets.why('office', {length: 20, width: 12, height: 4, roof: 'gable'}), /vegghøyde/)
  assert.equal(presets.build('mezzanine', {length: 20, width: 12, height: 4, roof: 'gable'}), null)
  assert.equal(presets.build('office-mezzanine', {length: 20, width: 12, height: 6, roof: 'gable'}), null)
})
