import test from 'node:test'
import assert from 'node:assert/strict'
import {lastYearIn, projectDate, parseCompleted, completedText, dateLabel, sortForAdmin, orderValues, ordersAfterMove, matchesFilter} from '../lib/project-sort.mjs'
import {reorder, moveInPlace, dropIndex} from '../admin/sortable.js'
import {validateProject} from '../lib/schema.mjs'
import {loadSeed} from './helpers.mjs'

test('the year comes from «Ferdigstilt», else the last year in the building time, else the facts', () => {
  assert.deepEqual(lastYearIn('Juni – november 2023'), {year: 2023, month: 11})
  assert.deepEqual(lastYearIn('Høsten 2025 – februar 2026'), {year: 2026, month: 2})
  assert.deepEqual(lastYearIn('2024 – 2025'), {year: 2025, month: null})
  assert.deepEqual(lastYearIn('Fra høsten 2026'), {year: 2026, month: null})
  assert.equal(lastYearIn('Ca. 2 100 m²'), null)
  assert.equal(lastYearIn('12026 m²'), null)
  assert.equal(lastYearIn(''), null)
  assert.deepEqual(projectDate({completed: '2021', byggetid: 'Juni 2023'}), {year: 2021, month: null, source: 'completed'})
  assert.deepEqual(projectDate({completed: '2026-10'}), {year: 2026, month: 10, source: 'completed'})
  assert.deepEqual(projectDate({byggetid: 'August – oktober 2026', facts: [{label: 'Ferdig', value: '2027'}]}), {year: 2026, month: 10, source: 'byggetid'})
  assert.deepEqual(projectDate({byggetid: '', facts: [{label: 'Areal', value: '550 m²'}, {label: 'Ferdig', value: 'Desember 2025'}]}), {year: 2025, month: 12, source: 'facts'})
  assert.equal(projectDate({byggetid: '', facts: []}), null)
  assert.deepEqual(parseCompleted('2026-13'), null)
  assert.equal(completedText({year: 2026, month: 3}), '2026-03')
  assert.equal(dateLabel({year: 2026, month: 10}), 'okt. 2026')
  assert.equal(dateLabel({year: 2023, month: null}), '2023')
})

const P = (slug, order, extra = {}) => ({slug, title: slug, order, ...extra})
const list = [
  P('b-old', 10, {byggetid: '2019'}),
  P('a-new', 20, {completed: '2026-03'}),
  P('c-none', 30),
  P('d-newer', 40, {byggetid: 'Høsten 2026', completed: '2026-09'}),
  P('e-year', 50, {facts: [{label: 'Ferdig', value: '2026'}]}),
]
const slugs = items => items.map(p => p.slug)

test('the admin sorts projects by site order, building date, last change or name', () => {
  assert.deepEqual(slugs(sortForAdmin(list, 'manual')), ['b-old', 'a-new', 'c-none', 'd-newer', 'e-year'])
  // A year without a month counts as early in that year; projects without a year come last.
  assert.deepEqual(slugs(sortForAdmin(list, 'newest')), ['d-newer', 'a-new', 'e-year', 'b-old', 'c-none'])
  assert.deepEqual(slugs(sortForAdmin(list, 'oldest')), ['b-old', 'e-year', 'a-new', 'd-newer', 'c-none'])
  assert.deepEqual(slugs(sortForAdmin([...list].reverse(), 'name')), ['a-new', 'b-old', 'c-none', 'd-newer', 'e-year'])
  const changed = {'c-none': '2026-12-03T10:00:00.000Z', 'a-new': '2026-11-01T08:00:00.000Z', 'e-year': '2026-12-01T00:00:00.000Z'}
  assert.deepEqual(slugs(sortForAdmin(list, 'changed', {changed: p => changed[p.slug]})), ['c-none', 'e-year', 'a-new', 'b-old', 'd-newer'])
  // Items can be wrappers, such as the admin's documents.
  const docs = list.map(current => ({current}))
  assert.deepEqual(sortForAdmin(docs, 'newest', {data: d => d.current}).map(d => d.current.slug), ['d-newer', 'a-new', 'e-year', 'b-old', 'c-none'])
  assert.deepEqual(orderValues(3), [10, 20, 30])
})

test('the seeded projects all sort, and every one with a building time has a year', () => {
  const {projects} = loadSeed()
  const sorted = sortForAdmin(projects, 'newest')
  assert.equal(sorted.length, projects.length)
  for (const p of projects) if (/\d{4}/.test(p.byggetid || '')) assert.ok(projectDate(p), p.slug)
})

test('moving a project changes only its own order when there is room', () => {
  assert.deepEqual(ordersAfterMove([10, 20, 30, 40], 0, 2), [20, 30, 35, 40])
  assert.deepEqual(ordersAfterMove([10, 20, 30, 40], 3, 0), [0, 10, 20, 30])
  assert.deepEqual(ordersAfterMove([10, 20, 30, 40], 1, 3), [10, 30, 40, 50])
  assert.deepEqual(ordersAfterMove([10, 11, 30], 2, 1), [10, 20, 30])
  // No room, equal or missing values: everything is numbered again.
  assert.deepEqual(ordersAfterMove([10, 11, 12], 2, 1), [10, 20, 30])
  assert.deepEqual(ordersAfterMove([10, 10, 20], 0, 2), [10, 20, 30])
  assert.deepEqual(ordersAfterMove([5, 20, undefined], 2, 0), [10, 20, 30])
})

test('the filter matches category and words in title, place or address', () => {
  const p = {slug: 'glitra-moss', title: 'Vaskehall', sted: 'Moss', category: 'vask'}
  assert.ok(matchesFilter(p, {category: 'vask', text: 'mos'}))
  assert.ok(matchesFilter(p, {text: 'vaskehaller'}, {vask: 'Vaskehaller'}))
  assert.ok(!matchesFilter(p, {category: 'lager'}))
  assert.ok(!matchesFilter(p, {text: 'drammen'}))
})

test('«Ferdigstilt» takes a year or a year and a month, and is optional', () => {
  const base = {slug: 'x', title: 'X', category: 'lager', sted: 'Y', lead: 'Z', published: true}
  const errors = completed => validateProject({...base, completed}, {categories: {lager: 'Lager'}}).filter(e => e.path[0] === 'completed')
  assert.deepEqual(errors(undefined), [])
  assert.deepEqual(errors(''), [])
  assert.deepEqual(errors('2023'), [])
  assert.deepEqual(errors('2026-10'), [])
  assert.equal(errors('okt 2026').length, 1)
  assert.equal(errors('2026-13').length, 1)
})

test('moving an item gives the new order; out-of-range moves change nothing', () => {
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(reorder(['a', 'b'], 5, 0), ['a', 'b'])
  const rows = ['a', 'b', 'c']
  assert.equal(moveInPlace(rows, 2, 0), true)
  assert.deepEqual(rows, ['c', 'a', 'b'])
  assert.equal(moveInPlace(rows, 1, 1), false)
  assert.equal(moveInPlace(rows, 0, 3), false)
  assert.deepEqual(rows, ['c', 'a', 'b'])
})

test('the drop place follows the pointer, in a column and in a grid of tiles', () => {
  const rect = (left, top, w = 100, h = 40) => ({left, top, width: w, height: h, right: left + w, bottom: top + h})
  const column = [rect(0, 0), rect(0, 50), rect(0, 100), rect(0, 150)]
  assert.equal(dropIndex(column, 0, {x: 10, y: 5}), 0)
  assert.equal(dropIndex(column, 0, {x: 10, y: 80}), 1)
  assert.equal(dropIndex(column, 0, {x: 10, y: 400}), 3)
  assert.equal(dropIndex(column, 3, {x: 10, y: -20}), 0)
  assert.equal(dropIndex(column, 3, {x: 10, y: 60}), 1)
  // Two rows of three tiles.
  const grid = [rect(0, 0), rect(110, 0), rect(220, 0), rect(0, 50), rect(110, 50), rect(220, 50)]
  assert.equal(dropIndex(grid, 0, {x: 200, y: 20}, 'grid'), 1)
  assert.equal(dropIndex(grid, 0, {x: 300, y: 20}, 'grid'), 2)
  assert.equal(dropIndex(grid, 0, {x: 20, y: 70}, 'grid'), 2)
  assert.equal(dropIndex(grid, 5, {x: 10, y: 10}, 'grid'), 0)
  assert.equal(dropIndex(grid, 5, {x: 120, y: 70}, 'grid'), 4)
})
