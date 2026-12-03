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
