import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {renderPage} from '../lib/render.mjs'
import {read, loadSeed, region} from './helpers.mjs'

// Pulling a measurement on the model: pointer travel on the sheet to metres, snapped, inside the limits and the part rules.
const ctx = {}
vm.runInNewContext(read('js/sketch-bodies.js') + '\n;\n' + read('js/sketch-resize.js') + ';this.R=ferroResize;this.B=ferroBodies', ctx)
const {R, B} = ctx
const plain = v => JSON.parse(JSON.stringify(v))
const main = {id: 1, turn: 0, length: 30, width: 15, height: 6}
const part = extra => ({id: 2, turn: 0, length: 12, width: 10, height: 6, attach: {to: 1, side: 'sideA', offset: 0}, ...extra})

test('half metres for length and width, a tenth for the height, a tenth for all with Shift', () => {
  assert.equal(R.step('length'), .5)
  assert.equal(R.step('width'), .5)
  assert.equal(R.step('height'), .1)
  assert.equal(R.step('length', true), .1)
})

test('the axis comes from the projected ends: any rotation and zoom give the same metres', () => {
  // A 10 m line drawn 200 units long to the right: 20 units per metre.
  assert.deepEqual(plain(R.axis([100, 50], [300, 50], 10)), [20, 0])
  // Growing from the a end points the other way.
  assert.deepEqual(plain(R.axis([100, 50], [300, 50], 10, -1)), [-20, 0])
  // A line turned and shorter on the sheet: travel along it still reads in its own metres.
  const turned = R.axis([0, 0], [30, 40], 10) // 5 units per metre
  assert.equal(R.metres(turned, [15, 20]), 5)
  // Travel across the line counts for nothing.
  assert.equal(R.metres(turned, [40, -30]), 0)
})

test('a pull snaps to the step and stays inside the limits', () => {
  const axis = [20, 0]
  assert.equal(R.pull({from: 10, axis, delta: [47, 3], step: .5, min: 3, max: 200}), 12.5)
  assert.equal(R.pull({from: 10, axis, delta: [44, 0], step: .1, min: 3, max: 200}), 12.2)
  assert.equal(R.pull({from: 10, axis, delta: [-400, 0], step: .5, min: 3, max: 200}), 3)
  assert.equal(R.pull({from: 19, axis: [0, -10], delta: [0, -100], step: .1, min: 2, max: 20}), 20)
  assert.equal(R.snap(4.25, .5, 2, 20), 4.5)
})

test('a keyboard step goes to the next point on the grid', () => {
  assert.equal(R.nudge(10, 1, .5, 3, 200), 10.5)
  assert.equal(R.nudge(10.3, 1, .5, 3, 200), 10.5)
  assert.equal(R.nudge(10.3, -1, .5, 3, 200), 10)
  assert.equal(R.nudge(3, -1, .5, 3, 200), 3)
  assert.equal(R.nudge(4, 1, .1, 2, 20), 4.1)
})

test('a pull stops at the last value that fits instead of jumping back', () => {
  const fits = v => v <= 14
  assert.equal(R.reach(10, 18, .5, fits), 14)
  assert.equal(R.reach(10, 12, .5, fits), 12)
  assert.equal(R.reach(10, 7, .5, fits), 7)
})

test('a part may not grow into another part, and a part grows away from the wall it stands on', () => {
  // Two parts side by side on Langside A: the first may not grow along the wall into the second.
  const list = [main, part({width: 10}), part({id: 3, length: 10, attach: {to: 1, side: 'sideA', offset: 15}})]
  assert.ok(R.fits(list, 1, 'length', 15))
  assert.ok(!R.fits(list, 1, 'length', 16))
  assert.equal(R.reach(12, 18, .5, v => R.fits(list, 1, 'length', v)), 15)
  // The list itself is left as it was.
  assert.equal(list[1].length, 12)
  // The height never touches the layout.
  assert.ok(R.fits(list, 1, 'height', 19))
  // The main building and a part on Langside A grow from their own (0, 0); a part on Langside B grows towards -y.
  assert.equal(R.grows([main], 0, 'length'), 1)
  assert.equal(R.grows([main, part()], 1, 'width'), 1)
  assert.equal(R.grows([main, part({attach: {to: 1, side: 'sideB', offset: 0}})], 1, 'width'), -1)
})

test('when a part grows past its wall, its offset is drawn back so it still touches the wall', () => {
  const list = [main, part({attach: {to: 1, side: 'sideA', offset: 18}})]
  assert.ok(R.fits(list, 1, 'length', 20))
  const copy = list.map(b => ({...b, attach: b.attach && {...b.attach}}))
  copy[1].length = 20
  assert.deepEqual(plain(B.settle(copy)), [])
  assert.equal(copy[1].attach.offset, 10)
})

test('the model has a round grip for each measurement, a live read-out and a polite announcement', () => {
  const html = renderPage(read('index.html'), loadSeed(), {type: 'sketch'})
  const bar = region(html, /<div class="model-handles"[\s\S]*?<\/div>/)
  for (const key of ['length', 'width', 'height']) {
    assert.match(bar, new RegExp(`<button type="button" data-model-dimension="${key}">`), key)
    assert.match(bar, new RegExp(`<span class="model-grip" data-model-grip="${key}" aria-hidden="true"></span>`), key)
  }
  assert.match(bar, /<output class="model-readout" data-model-readout aria-hidden="true" hidden><\/output>/)
  assert.match(bar, /<p class="visually-hidden" data-model-live aria-live="polite"><\/p>/)
  assert.match(html, /<script defer src="[^"]*js\/sketch-resize\.js[^"]*"><\/script>/)
  // A pulled value on a tenth fits the number fields.
  for (const name of ['lengde', 'bredde', 'hoyde']) assert.match(html, new RegExp(`name="${name}"[^>]*step="0.1"`), name)
})
