import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Editing helpers: fitting the drawing beside the popover, one name per part, numbered room names and one-step undo.
const files = ['js/openings.js', 'js/room-plan.js', 'js/sketch-bodies.js', 'js/sketch-resize.js', 'js/sketch-state.js']
const ctx = {}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.R=ferroResize;this.B=ferroBodies;this.rooms=ferroRooms;this.S=ferroSketchState', ctx)
const {R, B, rooms, S} = ctx
const plain = v => JSON.parse(JSON.stringify(v))

test('the drawing fits into the free area left of a docked popover and never reaches under it', () => {
  const box = {left: -100, right: 100, high: -50, low: 50}
  const whole = R.frameIn(box)
  assert.equal(Math.round(whole.ox), 360, 'centred on the whole sheet')
  const area = {x0: 0, x1: 720 - 230, y0: 0, y1: 440}
  const f = R.frameIn(box, area)
  const right = f.ox + box.right * f.scale, left = f.ox + box.left * f.scale
  assert.ok(right <= area.x1 - 50, 'the right edge stays clear of the popover, with a margin')
  assert.ok(left >= area.x0 + 50)
  assert.ok(f.scale < whole.scale, 'a smaller free area draws smaller')
  assert.ok(Math.abs((left + right) / 2 - (area.x0 + area.x1) / 2) < 1e-9, 'centred in what is free')
  // A popover moved to the left: the drawing goes right of it.
  const moved = R.frameIn(box, {x0: 260, x1: 720, y0: 0, y1: 440})
  assert.ok(moved.ox + box.left * moved.scale >= 260)
})

test('one name per part: Hovedbygg, Tilbygg 1, Tilbygg 2, and an existing building', () => {
  assert.deepEqual(plain(B.names([{}, {}, {}])), ['Hovedbygg', 'Tilbygg 1', 'Tilbygg 2'])
  assert.deepEqual(plain(B.names([{}, {existing: true}])), ['Tilbygg 1', 'Eksisterende bygg'])
  assert.deepEqual(plain(B.names([{}])), ['Hovedbygg'])
})

test('rooms of one part that share a name are numbered in the order they were made', () => {
  const list = [{id: 1, level: 'ground', name: '', use: 'Kontor'}, {id: 2, level: 'ground', name: 'WC', use: 'WC'},
    {id: 3, level: 'second', name: '', use: 'Kontor'}, {id: 4, level: 'deck', name: '', use: 'Lager'}]
  const name = rooms.names(list)
  assert.deepEqual(list.map(name), ['Kontor 1', 'WC', 'Kontor 2', 'Mesanin'])
  assert.equal(name(3), 'Kontor 2', 'by id too')
})

test('an older link keeps its windows where they were; a new sketch places them 0,9 m above the floor', () => {
  const old = {height: 6, base: false, openings: [{type: 'window', count: 1, width: 1.2, height: 1.2, wall: 'sideA'}, {type: 'door', count: 1, width: 1, height: 2.1, wall: 'front'}],
    bodies: [{id: 2, height: 4, openings: [{type: 'window', count: 1, width: 1, height: 1, wall: 'sideA'}, {type: 'window', count: 1, width: 1, height: 1, wall: 'back', sill: .3}]}]}
  const out = S.migrate(old)
  assert.equal(out.openings[0].sill, 2.4, 'half way up the 6 m wall, as before')
  assert.equal(out.openings[1].sill, undefined, 'doors are untouched')
  assert.equal(out.bodies[0].openings[0].sill, 1.5)
  assert.equal(out.bodies[0].openings[1].sill, .3, 'a chosen sill is kept')
  assert.equal(S.migrate({...old, sketchVersion: S.VERSION}).openings[0].sill, undefined, 'a sketch saved today is left as it is')
})

test('undo puts every part back as it was, in the same list', () => {
  const bodies = [{id: 1, rooms: [{id: 1, x: 2}], openings: []}]
  const snap = S.snapshot(bodies)
  bodies[0].rooms[0].x = 8
  bodies.push({id: 2, rooms: [], openings: []})
  const same = bodies
  S.restore(bodies, snap)
  assert.equal(bodies, same)
  assert.deepEqual(plain(bodies), [{id: 1, rooms: [{id: 1, x: 2}], openings: []}])
  bodies[0].rooms[0].x = 5
  assert.equal(snap[0].rooms[0].x, 2, 'the copy stays as it was')
  assert.ok(S.same({a: [1]}, {a: [1]}) && !S.same({a: [1]}, {a: [2]}))
})
