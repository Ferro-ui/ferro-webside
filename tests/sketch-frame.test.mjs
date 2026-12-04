import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The steel frame rules behind the «Stålramme» view and its axis grid.
const ctx = {}
vm.runInNewContext(read('js/sketch-frame.js') + ';this.frame=ferroFrame', ctx)
const {frame} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const labels = list => plain(list).map(a => a.label)

test('bays are equal and never longer than 6 m', () => {
  for (let span = 3; span <= 200; span += .5) {
    const lines = frame.lines(span), bays = lines.slice(1).map((x, i) => x - lines[i])
    assert.ok(bays.every(b => b <= 6 + 1e-9), 'span ' + span)
    assert.ok(bays.every(b => Math.abs(b - bays[0]) < 1e-9), 'no lone short end bay at ' + span)
    assert.equal(frame.count(span), Math.ceil(span / 6 - 1e-9) || 1)
  }
})

test('the number of bays for 8, 12, 20 and 36 m', () => {
  assert.deepEqual([8, 12, 20, 36].map(frame.count), [2, 2, 4, 6])
  assert.deepEqual(plain(frame.lines(20)), [0, 5, 10, 15, 20])
  assert.equal(frame.count(5), 1)
})

test('every column line across the width gets a letter, every frame a number', () => {
  const axes = (length, width) => frame.grid({length, width})
  assert.deepEqual(labels(axes(10, 8).letters), ['A', 'B', 'C'], '8 m gets one mid column')
  assert.deepEqual(labels(axes(10, 12).letters), ['A', 'B', 'C'])
  assert.deepEqual(labels(axes(10, 20).letters), ['A', 'B', 'C', 'D', 'E'])
  assert.deepEqual(labels(axes(10, 36).letters), ['A', 'B', 'C', 'D', 'E', 'F', 'G'])
  assert.deepEqual(labels(axes(8, 8).numbers), ['1', '2', '3'])
  assert.deepEqual(labels(axes(12, 8).numbers), ['1', '2', '3'])
  assert.deepEqual(labels(axes(20, 8).numbers), ['1', '2', '3', '4', '5'])
  assert.equal(axes(36, 8).numbers.length, 7)
  assert.equal(axes(40, 20).numbers.length, 8)
  const g = axes(24, 15)
  assert.equal(g.letters[0].at, 15, 'A is at Langside A')
  assert.equal(g.letters.at(-1).at, 0)
  assert.equal(new Set(labels(g.numbers)).size, g.numbers.length, 'no duplicate numbers')
})

test('letters go on after Z', () => {
  assert.deepEqual([0, 25, 26, 27].map(frame.letter), ['A', 'Z', 'AA', 'AB'])
})

test('bracing sits in the end bays, one braced bay per started 30 m', () => {
  assert.deepEqual(plain(frame.braced({length: 10})), [0])
  assert.deepEqual(plain(frame.braced({length: 24})), [0])
  assert.deepEqual(plain(frame.braced({length: 30})), [0])
  assert.deepEqual(plain(frame.braced({length: 40})), [0, 6])
  assert.deepEqual(plain(frame.braced({length: 90})), [0, 7, 14])
})

// Own bays along the length (bays): they replace the even spacing while they add up to the length.
const bayed = {length: 22.8, width: 10, bays: [5.4, 6, 6, 5.4]}

test('own bays set the frame lines and the numbers', () => {
  const g = plain(frame.grid(bayed))
  assert.deepEqual(g.frames, [0, 5.4, 11.4, 17.4, 22.8])
  assert.deepEqual(labels(g.numbers), ['1', '2', '3', '4', '5'])
})

test('bays that do not add up fall back to even', () => {
  const m = {length: 24, width: 10, bays: [5.4, 6, 6, 5.4]}
  assert.deepEqual(plain(frame.grid(m).frames), [0, 6, 12, 18, 24])
  assert.equal(frame.custom(m), null)
})

test('invalid bays are ignored', () => {
  const base = plain(frame.grid({length: 22.8, width: 10}))
  for (const bays of ['5,4', {}, [], [NaN, 6, 6, 5.4], [1.5, 6, 6, 9.3], [9, 5.4, 5.4, 3], ['5.4', 6, 6, 5.4], null])
    assert.deepEqual(plain(frame.grid({length: 22.8, width: 10, bays})), base, JSON.stringify(bays))
})

test('the sum may be 2 cm off and the last frame is exactly the length', () => {
  const g = plain(frame.grid({length: 22.8, width: 10, bays: [5.41, 6, 6, 5.4]}))
  assert.equal(g.frames.at(-1), 22.8)
  assert.equal(frame.custom({length: 22.8, bays: [5.5, 6, 6, 5.4]}), null)
})

test('spacing is the even bays, or the own ones', () => {
  assert.deepEqual(plain(frame.spacing({length: 20, width: 8})), [5, 5, 5, 5])
  assert.deepEqual(plain(frame.spacing(bayed)), [5.4, 6, 6, 5.4])
})

test('bracing indices follow the own bay count', () => {
  assert.deepEqual(plain(frame.braced({length: 40, bays: [5, 6, 6, 6, 6, 6, 5]})), [0, 6])
  assert.deepEqual(plain(frame.braced({length: 24, bays: [6, 6, 6, 6]})), [0])
  for (const m of [{length: 40, bays: [5, 6, 6, 6, 6, 6, 5]}, {length: 90, bays: Array(15).fill(6)}])
    assert.ok(frame.braced(m).every(i => i < frame.spacing(m).length))
})

test('parse reads Norwegian and plain bay lists', () => {
  for (const t of ['5,4 + 6 + 6 + 5,4', '5.4;6;6;5.4', '5,4 + 2x6 + 5,4', '5,4 + 2×6 + 5,4', '5,4 2*6 5,4'])
    assert.deepEqual(plain(frame.parse(t)), [5.4, 6, 6, 5.4], t)
  assert.deepEqual(plain(frame.parse('')), [])
  assert.deepEqual(plain(frame.parse('  ')), [])
  assert.equal(frame.parse('abc'), null)
  assert.equal(frame.parse('5+-6'), null)
})

test('format writes commas and plus and parse reads it back', () => {
  assert.equal(frame.format([5.4, 6, 6, 5.4]), '5,4 + 6 + 6 + 5,4')
  for (const l of [[5.4, 6, 6, 5.4], [3.25, 8], [7]]) assert.deepEqual(plain(frame.parse(frame.format(l))), l)
})

test('problem tells what is wrong in Norwegian', () => {
  assert.match(frame.problem([5.4, 6, 5.4], 24), /Summen er 16,8 m, men lengden er 24 m\./)
  assert.match(frame.problem([5.4, 6, 6, 5.4], 24), /Summen er 22,8 m/)
  assert.match(frame.problem([5.4, 6, 6, 5.4], 24), /lengden er 24 m/)
  assert.equal(frame.problem([1, 21.8], 22.8), 'Hver akseavstand må være mellom 2 og 8 m.')
  assert.equal(frame.problem([5.4, 6, 6, 5.4], 22.8), '')
})
