// Sorting the project list in the admin. Only the admin's view changes; the site keeps
// the order in each project's `order` until the editor chooses to use the new order.
// Shared by the admin and the tests.

import {sortProjects} from './content.mjs'

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember']

// "2026-10" or "2023" as typed in the field «Ferdigstilt».
export const COMPLETED = /^(19|20)\d{2}(-(0[1-9]|1[0-2]))?$/

export function parseCompleted(value) {
  const s = String(value ?? '').trim()
  if (!COMPLETED.test(s)) return null
  const [year, month] = s.split('-').map(Number)
  return {year, month: month || null}
}

// The last four-digit year in a text, with the month when its name stands just before it:
// "Juni – november 2023" -> {year: 2023, month: 11}, "Høsten 2025" -> {year: 2025, month: null}.
export function lastYearIn(text) {
  const re = /(?:([A-Za-zÆØÅæøå]+)\s+)?(?<![0-9])((?:19|20)[0-9]{2})(?![0-9])/g
  let m, last = null
  while ((m = re.exec(String(text ?? '')))) last = m
  if (!last) return null
  const month = MONTHS.indexOf(String(last[1] || '').toLocaleLowerCase('nb')) + 1
  return {year: Number(last[2]), month: month || null}
}

// When a project was finished: the field «Ferdigstilt», else the last year in «Byggetid»,
// else the last year in the facts. null when no year is known.
export function projectDate(p) {
  const own = parseCompleted(p?.completed)
  if (own) return {...own, source: 'completed'}
  const fromTime = lastYearIn(p?.byggetid)
  if (fromTime) return {...fromTime, source: 'byggetid'}
  const fromFacts = lastYearIn((p?.facts || []).map(row => row?.value || '').join(' · '))
  return fromFacts ? {...fromFacts, source: 'facts'} : null
}

// The detected value written the way the field «Ferdigstilt» takes it: "2023" or "2026-10".
export const completedText = d => d ? d.year + (d.month ? '-' + String(d.month).padStart(2, '0') : '') : ''

export const dateLabel = d => d ? (d.month ? MONTHS[d.month - 1].slice(0, 3) + '. ' : '') + d.year : ''

const dateValue = d => d.year * 100 + (d.month || 0)

export const SORTS = {
  manual: 'Rekkefølge på nettstedet',
  newest: 'Nyeste bygg først',
  oldest: 'Eldste bygg først',
  changed: 'Sist endret',
  name: 'Navn A–Å',
}

// items: anything; data(item) gives the project, changed(item) an ISO date or ''.
// Ties keep the order on the site. Projects without a year or a date come last.
export function sortForAdmin(items, mode = 'manual', {data = x => x, changed = () => ''} = {}) {
  const byProject = new Map(items.map(item => [data(item), item]))
  const manual = sortProjects([...byProject.keys()]).map(p => byProject.get(p))
  const rank = new Map(manual.map((item, i) => [item, i]))
  const tie = (a, b) => rank.get(a) - rank.get(b)
  const lastIfMissing = (x, y) => (x == null) - (y == null)
  let compare
  if (mode === 'newest' || mode === 'oldest') {
    const dir = mode === 'newest' ? 1 : -1
    compare = (a, b) => {
      const x = projectDate(data(a)), y = projectDate(data(b))
      return lastIfMissing(x, y) || (x && y ? dir * (dateValue(y) - dateValue(x)) : 0) || tie(a, b)
    }
  } else if (mode === 'changed') {
    compare = (a, b) => {
      const x = changed(a) || null, y = changed(b) || null
      return lastIfMissing(x, y) || (x && y && x !== y ? (x < y ? 1 : -1) : 0) || tie(a, b)
    }
  } else if (mode === 'name') {
    compare = (a, b) => String(data(a).title || data(a).slug).localeCompare(String(data(b).title || data(b).slug), 'nb') || tie(a, b)
  } else return manual
  return [...manual].sort(compare)
}

// The `order` values that make the site show the projects in the given order: 10, 20, 30 ...
export const orderValues = count => Array.from({length: count}, (_, i) => (i + 1) * 10)

// The `order` values after moving one project from `from` to `to` in the site's order.
// Only the moved project gets a new value when there is room between its new neighbours;
// otherwise every project is numbered again.
export function ordersAfterMove(orders, from, to) {
  const arr = [...orders]
  const [v] = arr.splice(from, 1)
  arr.splice(to, 0, v)
  const increasing = orders.every((o, i) => Number.isFinite(o) && (i === 0 || o > orders[i - 1]))
  const prev = arr[to - 1], next = arr[to + 1]
  let value = null
  if (prev == null && next != null) value = next - 10
  else if (next == null && prev != null) value = prev + 10
  else if (prev != null && next - prev >= 2) value = Math.round((prev + next) / 2)
  if (increasing && value != null && value >= 0 && (prev == null || value > prev) && (next == null || value < next)) {
    arr[to] = value
    return arr
  }
  return orderValues(arr.length)
}

// A project matches the filter when it is in the category (or any) and its words hold the text.
export function matchesFilter(p, {category = '', text = ''} = {}, categories = {}) {
  if (category && p.category !== category) return false
  const q = String(text).trim().toLocaleLowerCase('nb')
  if (!q) return true
  return [p.title, p.sted, p.slug, p.client, categories[p.category]].filter(Boolean).join(' ').toLocaleLowerCase('nb').includes(q)
}
