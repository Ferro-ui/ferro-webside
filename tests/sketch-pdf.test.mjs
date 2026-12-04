import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The printed sketch: its sheet list and drawing numbers, the scale of a drawing, the flow of long tables,
// and the line drawing every sheet is made from (js/sketch-drawing.js with model.ink, read by ferroInkShapes).
class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.dataset = {}; this.textContent = '' }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null }
  append(...nodes) { this.children.push(...nodes) }
  get lastChild() { return this.children.at(-1) }
  get childNodes() { return this.children }
  get firstChild() { return this.children[0] }
}
const document = {createElementNS: (ns, tag) => new Node(tag), createDocumentFragment: () => new Node('#fragment')}
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-frame.js', 'js/sketch-steel.js', 'js/sketch-section.js', 'js/sketch-colors.js',
  'js/sketch-stairs.js', 'js/sketch-bodies.js', 'js/sketch-checks.js', 'js/sketch-drawing.js', 'js/sketch-pdf.js']
const ctx = {document}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.sheets=ferroSheets;this.shapes=ferroInkShapes;this.draw=drawFerroSketch;this.openings=ferroOpenings;this.bodies=ferroBodies;this.frame=ferroFrame;this.steel=ferroSteel', ctx)
const {sheets} = ctx
const plain = v => JSON.parse(JSON.stringify(v))

test('the default sketch gets one coherent series of drawing numbers in reading order', () => {
  const list = plain(sheets.list({facades: [[{wall: 'sideA', title: 'Langside A'}, {wall: 'sideB', title: 'Langside B'}], [{wall: 'front', title: 'Fremre gavl'}, {wall: 'back', title: 'Bakre gavl'}]]}))
  assert.deepEqual(list.map(s => s.no), ['F-00.01', 'F-20.01', 'F-41.01', 'F-41.02', 'F-60.01', 'F-61.01', 'F-99.01'])
  assert.deepEqual(list.map(s => s.title), ['Oppsummering', 'Plan · 1. etasje', 'Fasader · Langside A og Langside B',
    'Fasader · Fremre gavl og Bakre gavl', 'Perspektiv', 'Åpen modell', 'Prosjektopplysninger'])
  assert.deepEqual(list.map(s => s.sheet + '/' + s.of), ['1/7', '2/7', '3/7', '4/7', '5/7', '6/7', '7/7'])
})

test('continuation sheets follow their own sheet and continue its series', () => {
  const list = plain(sheets.list({summaryPages: 2, textPages: 2, levels: [{level: 'ground', title: '1. etasje'}, {level: 'deck', title: 'Mesanin'}]}))
  assert.deepEqual(list.map(s => s.no + ' ' + s.title), ['F-00.01 Oppsummering', 'F-00.02 Oppsummering, fortsetter', 'F-20.01 Plan · 1. etasje',
    'F-20.02 Plan · Mesanin', 'F-60.01 Perspektiv', 'F-61.01 Åpen modell', 'F-99.01 Prosjektopplysninger', 'F-99.02 Prosjektopplysninger, fortsetter'])
  assert.ok(list.every(s => s.of === list.length))
})

test('a plan for 1. etasje always, then one per level with rooms in a new part, in building order', () => {
  const room = (level, extra = {}) => ({id: Math.random(), level, x: 0, y: 0, w: 3, d: 3, name: '', use: 'Kontor', ...extra})
  // As the editor hands it over: every part in bodies, the active part's own fields on the model.
  const model = {length: 24, width: 15, height: 6, roof: 'gable', rooms: [room('second'), room('ground'), room('deck', {height: 3})], active: 0,
    bodies: [{id: 1, turn: 0, length: 24, width: 15, height: 6, roof: 'gable'}, {id: 2, turn: 0, length: 40, width: 20, height: 7, roof: 'gable', existing: true, rooms: [room('third')]}]}
  assert.deepEqual(plain(sheets.levels(model)), [{level: 'ground', title: '1. etasje'}, {level: 'deck', title: 'Mesanin', focus: 0, focusTitle: 'Tilbygg'},
    {level: 'second', title: '2. etasje', focus: 0, focusTitle: 'Tilbygg'}], 'a level of one part of several is drawn for that part')
  assert.deepEqual(plain(sheets.levels({length: 10, width: 8, height: 4, roof: 'gable', rooms: []})).map(l => l.level), ['ground'])
})

test('the scale is the finest standard scale the drawing fits at, with room kept for its dimensions', () => {
  assert.equal(sheets.scaleFor([10, 8], [300, 240]), 50)
  assert.equal(sheets.scaleFor([24, 15], [300, 240]), 100)
  assert.equal(sheets.scaleFor([42, 25], [300, 240]), 150)
  assert.equal(sheets.scaleFor([70, 32], [300, 240]), 250)
  assert.equal(sheets.scaleFor([5000, 10], [300, 240]), 5000, 'nothing fits: the coarsest')
  // The owner's building, 62 × 71,5 m: 1:300 leaves no room for dimension chains on a 303 × 249 mm field, 1:400 does.
  assert.equal(sheets.scaleFor([62, 71.5], [303, 249]), 300)
  assert.equal(sheets.scaleFor([62, 71.5], [303, 249], {l: 6, r: 25, t: 25, b: 25}), 400)
  assert.equal(sheets.scaleFor([10, 8], [300, 240], {l: 60, r: 60}), 100, 'margins count')
  assert.ok(sheets.SCALES.includes(300) && sheets.SCALES.includes(400))
})

test('long tables flow from slot to slot; the last capacity repeats', () => {
  assert.deepEqual(plain(sheets.flow(Array(10).fill(5), [20])), [[0, 4], [4, 8], [8, 10]])
  assert.deepEqual(plain(sheets.flow(Array(10).fill(5), [10, 30])), [[0, 2], [2, 8], [8, 10]])
  assert.deepEqual(plain(sheets.flow([], [20])), [])
  assert.deepEqual(plain(sheets.flow([3, 50, 3], [20])), [[0, 1], [1, 2], [2, 3]], 'an item taller than a slot gets one of its own')
  assert.deepEqual(plain(sheets.flow([3, 3], [0, 20])), [[0, 0], [0, 2]], 'a slot of no room stays empty')
})

test('text wraps at word boundaries and cuts a word longer than a line', () => {
  const width = s => s.length
  assert.deepEqual(plain(sheets.wrap('Kontor med vindu mot nord', 12, width)), ['Kontor med', 'vindu mot', 'nord'])
  assert.deepEqual(plain(sheets.wrap('abcdefghijklmnop', 6, width)), ['abcdef', 'ghijkl', 'mnop'])
  assert.deepEqual(plain(sheets.wrap('', 6, width)), [''])
})

// The drawings ---------------------------------------------------------------------------------------------------
function model(extra = {}) {
  const m = {length: 24, width: 15, height: 6, roof: 'gable', wall: 'horizontal', cover: 'trp', parts: {}, purpose: 'Verksted',
    openings: [{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: 3}, {type: 'gate', count: 1, width: 4, height: 4, wall: 'front', x: 4},
      {type: 'window', count: 2, width: 1.2, height: 1.2, wall: 'sideB', sill: 1.2}],
    rooms: [{id: 1, level: 'ground', x: 0, y: 0, w: 5, d: 4, name: 'Kontor', use: 'Kontor'}, {id: 2, level: 'deck', x: 16, y: 10, w: 8, d: 5, name: '', use: 'Lager', height: 3}],
    layer: 'shell', level: 'ground', tilt: .49, section: 'all', ...extra}
  m.placed = ctx.openings.layout(m).placed
  return m
}
function print(view, extra = {}, wall = 'sideA') {
  const svg = new Node('svg')
  svg.replaceChildren = (...nodes) => { svg.children = nodes.flatMap(n => n.tag === '#fragment' ? n.children : [n]) }
  const legend = new Set()
  ctx.draw(svg, {...model(extra), elevationWall: wall, ink: true, legend}, view, -.64)
  return {items: ctx.shapes(svg), legend: [...legend]}
}
const flat = items => items.flatMap(it => it.type === 'clip' ? flat(it.items) : [it])
// Dark ink, white or a light neutral tone, and the one pale glass blue: nothing else on a printed sheet.
const light = c => Math.min(...c) >= .78
const dark = c => Math.max(...c) <= .42
const glass = c => Math.abs(c[0] - 214 / 255) < .01 && Math.abs(c[2] - 248 / 255) < .01

test('every printed view is dark ink on white or light fills; the open model has no tinted transparent walls', () => {
  for (const [view, extra] of [['volume', {layer: 'drawing'}], ['volume', {layer: 'drawing', annotate: false}], ['volume', {layer: 'open'}],
    ['plan', {}], ['plan', {level: 'deck'}], ['facade', {}]]) {
    const items = flat(print(view, extra).items)
    assert.ok(items.length > 10, view + ' draws something')
    for (const it of items.filter(i => i.type === 'path' && i.fill)) assert.ok(light(it.fill) || dark(it.fill) || glass(it.fill), view + ' ' + extra.layer + ': fill ' + it.fill.map(v => v.toFixed(2)))
    for (const it of items.filter(i => i.type === 'path' && i.stroke)) assert.ok(!(it.stroke[2] - it.stroke[0] > .25 && Math.min(...it.stroke) > .5), view + ': no light blue lines')
  }
})

test('the summary picture has no dimensions; the perspective has them with level marks', () => {
  const plainView = print('volume', {layer: 'drawing', annotate: false})
  const dimensioned = print('volume', {layer: 'drawing'})
  const texts = d => flat(d.items).filter(i => i.type === 'text').map(i => i.value)
  assert.ok(!texts(plainView).some(t => /Møne|OK gulv|Ytre mål/.test(t)))
  assert.ok(texts(dimensioned).some(t => t.startsWith('Møne +')))
  assert.ok(texts(dimensioned).includes('OK gulv ±0,000'))
  assert.ok(dimensioned.legend.includes('dim') && dimensioned.legend.includes('level'))
})

test('the plan names its symbols: hall, rooms, the mezzanine above dashed, the openings by type', () => {
  const {items, legend} = print('plan')
  for (const key of ['hall', 'room', 'above', 'pdoor', 'pgate', 'pwindow', 'dim']) assert.ok(legend.includes(key), key)
  assert.ok(flat(items).some(i => i.type === 'path' && i.closed && !i.fill && i.dash.length), 'a dashed outline above the cut')
  assert.ok(flat(items).some(i => i.type === 'text' && i.value === 'Kontor'))
  const upper = print('plan', {level: 'deck'})
  assert.ok(!upper.legend.includes('pdoor'), 'the openings are drawn on 1. etasje only')
})

test('an existing building is printed thin and grey over a hatch, and labelled', () => {
  const main = model(), rects = ctx.bodies.layout([{id: 1, turn: 0, length: 24, width: 15}, {id: 2, turn: 0, length: 40, width: 20, attach: {to: 1, side: 'sideB', offset: -8}}])
  const existing = {id: 2, turn: 0, existing: true, attach: {to: 1, side: 'sideB', offset: -8}, length: 40, width: 20, height: 7, roof: 'gable', cover: 'trp',
    openings: [], placed: [], parts: {}, rooms: [], rect: rects[1], label: 'Eksisterende bygg'}
  const bodies = [{id: 1, turn: 0, existing: false, attach: null, length: 24, width: 15, height: 6, roof: 'gable', rect: rects[0], label: 'Tilbygg'}, existing]
  for (const [view, extra] of [['plan', {}], ['volume', {layer: 'drawing'}], ['facade', {}]]) {
    const {items, legend} = print(view, {bodies, active: 0, ...extra}, 'sideA')
    assert.ok(legend.includes('existing'), view)
    assert.ok(flat(items).some(i => i.hatch), view + ': hatched')
    assert.ok(flat(items).some(i => i.type === 'text' && i.value === 'Eksisterende bygg'), view + ': labelled')
    void main
  }
  // Two parts in the perspective: each level is marked once.
  const {items} = print('volume', {bodies, active: 0, layer: 'drawing'})
  const floors = flat(items).filter(i => i.type === 'text' && i.value === 'OK gulv ±0,000')
  assert.equal(floors.length, 1)
})

test('the editor is untouched: without ink the 3D model keeps its colours and the open model its transparent walls', () => {
  const svg = new Node('svg')
  svg.replaceChildren = (...nodes) => { svg.children = nodes.flatMap(n => n.tag === '#fragment' ? n.children : [n]) }
  ctx.draw(svg, {...model({layer: 'open'}), elevationWall: 'sideA'}, 'volume', -.64)
  const all = n => n.children.flatMap(c => [c, ...all(c)])
  assert.ok(all(svg).some(n => n.attrs['fill-opacity'] !== undefined && n.attrs.fill !== 'none'))
  assert.ok(!all(svg).some(n => n.attrs['data-hatch'] !== undefined))
})

// Dimensions, labels and notes on the sheets -------------------------------------------------------------------------
// The owner's building: the main part 62 × 31, Del 2 17,5 × 15,5 on Langside A 16,5 m from the left, Del 3 35 × 25 on Langside B.
const owner = [{x0: 0, y0: 0, x1: 62, y1: 31}, {x0: 16.5, y0: 31, x1: 34, y1: 46.5}, {x0: 27, y0: -25, x1: 62, y1: 0}]

test('the outer edge of a composed building, side by side: each part where it forms the edge', () => {
  assert.deepEqual(plain(sheets.skyline(owner, 'bottom')).map(s => [s.a, s.b, s.part]), [[0, 16.5, 0], [16.5, 34, 1], [34, 62, 0]])
  assert.deepEqual(plain(sheets.skyline(owner, 'top')).map(s => [s.a, s.b, s.part]), [[0, 27, 0], [27, 62, 2]])
  assert.deepEqual(plain(sheets.skyline(owner, 'left')).map(s => [s.a, s.b, s.part]), [[-25, 0, 2], [0, 31, 0], [31, 46.5, 1]])
  assert.deepEqual(plain(sheets.skyline([{x0: 0, y0: 0, x1: 10, y1: 8}], 'top')).map(s => [s.a, s.b]), [[0, 10]])
})

test('dimension chains: the steps of each side as the inner tier, the whole as the outer; an equal opposite side is left out', () => {
  const c = plain(sheets.chains(owner))
  assert.deepEqual(c.top.cuts, [0, 27, 62])
  assert.deepEqual(c.bottom.cuts, [0, 16.5, 34, 62])
  assert.ok(c.top.inner && c.top.total && c.bottom.inner && c.bottom.total, 'Langside A and B differ: both dimensioned')
  assert.deepEqual(c.right.cuts, [-25, 0, 31, 46.5])
  assert.equal(c.left, undefined, 'the gables have the same cuts: dimensioned once')
  const box = plain(sheets.chains([{x0: 0, y0: 0, x1: 24, y1: 15}]))
  assert.deepEqual(Object.keys(box).sort(), ['right', 'top'])
  assert.ok(!box.top.inner && box.top.total, 'one straight side: the overall length only')
})

test('labels set apart: none overlaps, each moves as little as it can, and a row is kept inside its bounds', () => {
  const items = [{at: 10, size: 6}, {at: 12, size: 6}, {at: 40, size: 4}]
  const at = sheets.spread(items, 1)
  assert.ok(at[1] - at[0] >= 7 - 1e-9 && at[2] === 40)
  assert.ok(Math.abs((at[0] + at[1]) / 2 - 11) < 1e-9, 'the two that clash share the move')
  const bound = sheets.spread([{at: 1, size: 4}, {at: 2, size: 4}], 0, 0, 100)
  assert.ok(bound[0] >= 2 - 1e-9 && bound[1] - bound[0] >= 4 - 1e-9)
  // Figures of a chain: one too wide for its segment goes to a second row; the rest stay in the middle of theirs.
  const figs = plain(sheets.figures([[0, 40], [40, 43], [43, 90]], [6, 6, 6]))
  assert.deepEqual(figs.map(f => f.row), [0, 1, 0])
  assert.equal(figs[0].at, 20)
})

test('level marks stack in a column at least their height apart, in order', () => {
  const ys = sheets.stack([100, 101, 140, 99.5], 3, 1)
  const sorted = [...ys].sort((a, b) => a - b)
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i] - sorted[i - 1] >= 4 - 1e-9)
  assert.ok(ys[3] < ys[0] && ys[0] < ys[1], 'order kept'); assert.equal(ys[2], 140, 'a free mark stays at its level')
})

test('panel joints are drawn at their spacing when far enough apart on paper, else thinned or left out', () => {
  assert.equal(sheets.jointStep(2), 1)
  assert.equal(sheets.jointStep(1), 2)
  assert.equal(sheets.jointStep(.5), 4)
  assert.equal(sheets.jointStep(.3), 0)
  assert.equal(sheets.jointStep(0), 0)
})

test('equal openings in the description become one line with their count; others stay as they are', () => {
  const lines = ['Hovedbygg · 62 × 31 m · 1 922 m²',
    ...[[53.2, 3], [48, 2.6], [42.3, 4.2]].map(([x, s]) => 'Vindu · 1 stk. · 1,7 × 1,6 m · Langside B · ' + String(x).replace('.', ',') + ' m fra venstre hjørne · brystning ' + String(s).replace('.', ',') + ' m'),
    'Dør · 1 stk. · 1 × 2,1 m · Bakre gavl · 27,1 m fra venstre hjørne', 'Dør · 1 stk. · 1 × 2,1 m · Bakre gavl · 25,6 m fra venstre hjørne',
    'Port · 1 stk. · 4 × 4 m · Fremre gavl', 'Del 2 · 17,5 × 15,5 × 6 m', 'Vindu · 2 stk. · 1,7 × 1,6 m · Langside B · brystning 1 m']
  assert.deepEqual(plain(sheets.groupOpenings(lines)), ['Hovedbygg · 62 × 31 m · 1 922 m²', 'Vindu · 3 stk. · 1,7 × 1,6 m · Langside B · brystning 2,6–4,2 m',
    'Dør · 2 stk. · 1 × 2,1 m · Bakre gavl', 'Port · 1 stk. · 4 × 4 m · Fremre gavl', 'Del 2 · 17,5 × 15,5 × 6 m', 'Vindu · 2 stk. · 1,7 × 1,6 m · Langside B · brystning 1 m'],
  'a new part starts its own groups')
})

test('notes: identical ones once, removed openings in one sentence, and what the editor did is kept off the sheet', () => {
  const gone = k => 'Tips: ' + k + ' på langside B av del 1 ble fjernet, fordi en annen bygningsdel nå står inntil veggen der.'
  const stair = 'Tips: Del 2: Det er ikke plass til trapp ved kanten av mesanin.'
  const notes = [stair, gone('Vindu'), gone('Vindu'), gone('Vindu'), gone('Vindu'), gone('Port'), stair]
  assert.deepEqual(plain(sheets.mergeNotes(notes)), [stair, 'Tips: 4 vinduer og 1 port på langside B av del 1 ble fjernet, fordi en annen bygningsdel nå står inntil veggen der.'])
  assert.deepEqual(plain(sheets.mergeNotes([gone('Dør')])), [gone('Dør')])
  assert.deepEqual(plain(sheets.sheetNotes([...notes, 'Tips: Kontor i del 2 fikk ikke plass etter endringen og ble fjernet.'])), [stair])
})

test('the sheet list leaves out the open model without rooms and names a plan drawn for one part', () => {
  const list = plain(sheets.list({levels: [{level: 'ground', title: '1. etasje'}, {level: 'deck', title: 'Mesanin', focus: 1, focusTitle: 'Del 2'}],
    facades: [[{wall: 'sideA', title: 'Langside A'}], [{wall: 'sideB', title: 'Langside B'}]], open: false}))
  assert.deepEqual(list.map(s => s.no + ' ' + s.title), ['F-00.01 Oppsummering', 'F-20.01 Plan · 1. etasje', 'F-20.02 Plan · Mesanin · Del 2',
    'F-41.01 Fasade · Langside A', 'F-41.02 Fasade · Langside B', 'F-60.01 Perspektiv', 'F-99.01 Prosjektopplysninger'])
  assert.equal(list[2].focus, 1)
})

test('the table gives the totals first, then one block per part, without rows of nothing', () => {
  const rects = ctx.bodies.layout([{id: 1, turn: 0, length: 30, width: 15}, {id: 2, turn: 0, length: 12, width: 10, attach: {to: 1, side: 'sideA', offset: 0}}])
  const m = {...model({openings: [{type: 'gate', count: 2, width: 4, height: 4.5, wall: 'sideB'}], rooms: []}), length: 30, width: 15, height: 7, active: 0,
    bodies: [{id: 1, turn: 0, length: 30, width: 15, height: 7, roof: 'gable', rect: rects[0], label: 'Del 1'},
      {id: 2, turn: 0, length: 12, width: 10, height: 5, roof: 'mono', rect: rects[1], label: 'Del 2', openings: [], rooms: [{id: 1, level: 'deck', x: 0, y: 0, w: 4, d: 3, name: '', use: 'Lager', height: 2.5}], parts: {}}]}
  const rows = plain(sheets.table(m))
  assert.deepEqual(rows.slice(0, 3).map(r => r.label + ': ' + r.value), ['Grunnflate, nye deler: 570 m²', 'Samlet gulvareal: 582 m²', 'Åpninger: 2 porter'])
  assert.deepEqual(rows.filter(r => r.part).map(r => r.label), ['Hovedbygg · 30 × 15 × 7 m', 'Del 2 · 12 × 10 × 5 m'])
  assert.ok(!rows.some(r => /^(Vinduer|Dører|Porter)$/.test(r.label)), 'no row per kind of opening')
  assert.equal(rows.filter(r => r.label === 'Åpninger').length, 2, 'the total, and the part that has openings')
})

test('a bare drawing for a sheet carries no dimensions, levels or names of its own', () => {
  // The one text a bare plan writes is the size of a door or gate, beside it in the wall.
  for (const [view, extra] of [['plan', {}], ['facade', {}], ['volume', {layer: 'drawing'}], ['volume', {layer: 'open'}]]) {
    const texts = flat(print(view, {...extra, bare: true}).items).filter(i => i.type === 'text' && !/^(DØR|PORT) \d/.test(i.value)).map(i => i.value)
    assert.deepEqual(plain(texts), [], view + ' ' + (extra.layer || ''))
  }
  const open = print('volume', {layer: 'open', bare: true})
  assert.ok(open.legend.includes('room') && open.legend.includes('deck') && open.legend.includes('floor'), 'the open model shows rooms and decks as volumes')
})

test('the editor draws exactly the same with the sheet-only fields set: they act on printed sheets only', () => {
  const dump = n => n.tag + JSON.stringify(n.attrs) + n.textContent + '[' + n.children.map(dump).join(',') + ']'
  for (const [view, extra] of [['plan', {}], ['facade', {}], ['volume', {layer: 'shell'}], ['volume', {layer: 'open'}], ['volume', {layer: 'drawing'}]]) {
    const draw = more => {
      const svg = new Node('svg')
      svg.replaceChildren = (...nodes) => { svg.children = nodes.flatMap(n => n.tag === '#fragment' ? n.children : [n]) }
      ctx.draw(svg, {...model(extra), elevationWall: 'sideA', ...more}, view, -.64)
      return dump(svg)
    }
    assert.equal(draw({bare: true, inkPt: 2, depthRank: 2}), draw({}), view)
  }
})

test('the table groups room area by use, biggest first, and gives BRA per storey', () => {
  const r = (id, x, y, w, d, use, level = 'ground') => ({id, level, x, y, w, d, name: '', use})
  const m = model({openings: [], rooms: [r(1, 0, 0, 3, 4, 'Kontor'), r(2, 3, 0, 3, 4, 'Kontor'), r(3, 6, 0, 3, 4, 'Kontor'), r(4, 9, 0, 3, 4, 'Kontor'), r(5, 0, 4, 12, 2, 'Gang'), r(6, 0, 0, 4, 3, 'Lager', 'deck')]})
  const lines = plain(sheets.table(m)).filter(x => x.depth > 0 || x.label === 'Areal etter bruk').map(x => x.label + ': ' + x.value)
  const at = lines.indexOf('Areal etter bruk: ')
  assert.ok(at >= 0)
  const block = lines.slice(at + 1)
  assert.deepEqual(block.slice(0, 3), ['Kontor (4): 48 m²', 'Gang (1): 24 m²', 'Lager (1): 12 m²'].map(s => s.replace(/ (?=m²)/, ' ')))
  assert.ok(block.includes('BRA 1. etasje: 72 m²') && block.includes('Rom på mesanin: 12 m²'))
})

// Axes on the plans ---------------------------------------------------------------------------------------------
const body = (extra = {}) => ({length: 24, width: 12, height: 6, turn: 0, ...extra})
const axesOf = (bodies, rects, focus, c) => plain(sheets.planAxes(ctx.bodies.grid(bodies, rects, ctx.frame), rects, focus, c))
const box = {x0: 0, y0: 0, x1: 24, y1: 12}
const dimAll = {top: {}, bottom: {}, left: {}, right: {}}

test('plan axes of one rectangle: numbers on top, letters on the right, the lines run to the far edge', () => {
  const g = axesOf([body()], [box], null, dimAll)
  assert.equal(g.numbers.side, 'top'); assert.equal(g.letters.side, 'right')
  assert.deepEqual(g.numbers.cuts, [0, 6, 12, 18, 24])
  assert.deepEqual(g.numbers.axes.map(a => a.label), ['1', '2', '3', '4', '5'])
  assert.ok(g.numbers.axes.every(a => a.far === 12), 'the numbers hang from the top: their lines end at y1')
  assert.ok(g.letters.axes.every(a => a.far === 0), 'the letters sit on the right: their lines end at x0')
  assert.deepEqual(g.letters.axes.map(a => a.label).sort(), ['A', 'B', 'C'].slice(0, g.letters.axes.length))
})

test('plan axes follow the dimensioned side', () => {
  const g = axesOf([body()], [box], null, {bottom: {}, left: {}})
  assert.equal(g.numbers.side, 'bottom'); assert.equal(g.letters.side, 'left')
  assert.ok(g.numbers.axes.every(a => a.far === 0) && g.letters.axes.every(a => a.far === 24))
})

test('a plan of one part keeps the labels of the whole building', () => {
  const bodies = [body(), body({length: 12, width: 10})], rects = [box, {x0: 24, y0: 0, x1: 36, y1: 10}]
  const all = axesOf(bodies, rects, null, dimAll), one = axesOf(bodies, rects, 1, dimAll)
  assert.ok(all.numbers.axes.length > one.numbers.axes.length)
  const labels = new Map(all.numbers.axes.map(a => [a.at, a.label]))
  assert.ok(one.numbers.axes.every(a => labels.get(a.at) === a.label))
  assert.equal(one.numbers.axes[0].label, labels.get(24))
})

test('an existing building brings no axes; fewer than two axes in a direction give none', () => {
  assert.deepEqual(axesOf([body({existing: true})], [box], null, dimAll), {numbers: null, letters: null})
  const bodies = [body(), body({length: 12, width: 10, existing: true})], rects = [box, {x0: 24, y0: 0, x1: 36, y1: 10}]
  const g = axesOf(bodies, rects, null, dimAll)
  assert.deepEqual(g.numbers.cuts, [0, 6, 12, 18, 24], 'only the new part')
  assert.equal(axesOf(bodies, rects, 1, dimAll).numbers, null)
})

test('the line of an axis ends at the far edge of the parts it runs through, not the whole building', () => {
  const bodies = [body(), body({length: 12, width: 8})], rects = [box, {x0: 4, y0: 12, x1: 16, y1: 20}]
  const g = axesOf(bodies, rects, null, {top: {}, bottom: {}, left: {}, right: {}})
  const far = at => g.numbers.axes.find(a => Math.abs(a.at - at) < .01).far
  assert.equal(far(0), 12, 'a main axis ends at the main part')
  assert.equal(far(16), 20, 'an axis through the wing reaches the wing')
})

test('bubbles stay in one row when they fit and alternate when they crowd', () => {
  assert.deepEqual(plain(sheets.bubbleRows([0, 10, 20], 7)), [0, 0, 0])
  assert.deepEqual(plain(sheets.bubbleRows([0, 5, 10], 7)), [0, 1, 0])
  assert.equal(sheets.bubbleLayout([0, 10, 20]).r, 3.2)
  assert.equal(sheets.bubbleLayout([0, 3, 6, 9]).r, 2.2, 'rows that still touch shrink the bubbles')
})

test('the spacing tier is left out when it repeats another tier', () => {
  const one = {cuts: [0, 24]}, many = {cuts: [0, 6, 12, 18, 24]}
  assert.equal(sheets.axisTier(one, {cuts: [0, 24], inner: false, total: true}), null)
  assert.equal(sheets.axisTier(many, {cuts: [0, 6, 12, 18, 24], inner: true, total: true}), null)
  assert.deepEqual(plain(sheets.axisTier(many, {cuts: [0, 24], inner: false, total: true})), [0, 6, 12, 18, 24])
  assert.equal(sheets.axisTier(null, {cuts: [0, 24], total: true}), null)
})

test('the printed plan drawing itself carries no axis tags: the sheet draws the axes', () => {
  const svg = new Node('svg')
  svg.replaceChildren = (...nodes) => { svg.children = nodes.flatMap(n => n.tag === '#fragment' ? n.children : [n]) }
  ctx.draw(svg, {...model({showAxes: false}), elevationWall: 'sideA', ink: true, legend: new Set()}, 'plan', -.64)
  const dump = n => n.tag + JSON.stringify(n.attrs) + n.children.map(dump).join('')
  assert.ok(!dump(svg).includes('data-axis-tag'))
})

// The printed plan as a building plan ---------------------------------------------------------------------------
const hall50 = (extra = {}) => ({length: 50, width: 30, height: 8, roof: 'gable', rooms: [],
  openings: [{type: 'door', count: 1, width: 1, height: 2.1, wall: 'front', x: 4}, {type: 'gate', count: 1, width: 5, height: 5, wall: 'front', x: 12}], ...extra})
function sheetPlan(extra = {}) {
  const svg = new Node('svg')
  svg.replaceChildren = (...nodes) => { svg.children = nodes.flatMap(n => n.tag === '#fragment' ? n.children : [n]) }
  ctx.draw(svg, {...model(hall50(extra)), elevationWall: 'sideA', ink: true, bare: true, legend: new Set(), showAxes: false}, 'plan', -.64)
  const nodes = []
  const walk = n => { nodes.push(n); n.children.forEach(walk) }
  walk(svg)
  return {svg, nodes, items: flat(ctx.shapes(svg))}
}

test('the printed plan shows every steel column standing on the level as a filled square', () => {
  const {nodes, items} = sheetPlan()
  const columns = nodes.filter(n => n.dataset.column)
  const standing = ctx.steel.members(hall50()).filter(m => /column/i.test(m.kind) && m.a[2] <= 1e-6 && m.b[2] > .5)
  assert.ok(standing.length > 0)
  assert.equal(columns.length, standing.length, 'one square per column')
  assert.ok(columns.every(n => n.tag === 'rect' && n.attrs.width === n.attrs.height && Number(n.attrs.width) > 0))
  // At least 1 mm on paper when the sheet gives its scale (points per drawing unit).
  const sized = sheetPlan({inkPt: .5}).nodes.filter(n => n.dataset.column)
  assert.ok(sized.every(n => Number(n.attrs.width) * .5 >= 72 / 25.4 - 1e-9))
  assert.ok(items.every(i => i.type !== 'path' || i.pts.every(q => q.every(Number.isFinite))), 'no NaN')
  // A mezzanine's own columns end under its floor: they are not cut on the mezzanine plan.
  const deck = {rooms: [{id: 1, level: 'deck', x: 10, y: 0, w: 12, d: 10, name: '', use: 'Lager', height: 3}]}
  const kinds = sheetPlan({...deck, level: 'deck'}).nodes.filter(n => n.dataset.column).map(n => n.dataset.column)
  assert.ok(kinds.length && !kinds.includes('deckColumn'))
  assert.ok(sheetPlan(deck).nodes.some(n => n.dataset.column === 'deckColumn'), 'they stand on 1. etasje')
})

test('the printed plan draws sandwich walls outside the axes, broken at the openings, with door swings and sizes', () => {
  const {svg, nodes, items} = sheetPlan()
  assert.ok(!JSON.stringify(svg.children.map(n => n.attrs)).includes('NaN'))
  const pens = new Set(items.filter(i => i.pen).map(i => i.pen))
  for (const pen of ['cut', 'visible', 'thin']) assert.ok(pens.has(pen), pen)
  // The outer line of the wall lies 0,15 m outside the axis rectangle; the inner line on it.
  const lines = nodes.filter(n => n.attrs['data-pen'] === 'cut')
  const xs = lines.flatMap(n => [Number(n.attrs.x1), Number(n.attrs.x2)]), inner = nodes.filter(n => n.dataset.hall !== undefined)
  assert.ok(lines.length >= 4 && inner.length === 1)
  const hallX = inner[0].attrs.points.split(' ').map(v => Number(v.split(',')[0]))
  assert.ok(Math.min(...xs) < Math.min(...hallX) - 1e-6, 'outside the axes')
  // The front gable is broken twice (a door and a gate): three pieces, each with its outer line.
  const front = lines.filter(n => n.attrs.x1 === n.attrs.x2 && Math.abs(Number(n.attrs.x1) - Math.min(...xs)) < 1e-6)
  assert.equal(front.length, 3)
  const swing = nodes.filter(n => n.dataset.doorSwing !== undefined)
  assert.equal(swing.length, 1, 'one door, one quarter arc')
  assert.equal(swing[0].tag, 'polyline'); assert.equal(swing[0].attrs.points.split(' ').length, 9)
  assert.equal(swing[0].attrs['data-pen'], 'thin')
  assert.equal(nodes.filter(n => n.dataset.doorLeaf !== undefined).length, 1)
  const gate = nodes.filter(n => n.dataset.gateLine !== undefined)
  assert.equal(gate.length, 1); assert.ok(gate[0].attrs['stroke-dasharray'])
  const texts = items.filter(i => i.type === 'text').map(i => i.value)
  assert.deepEqual(plain(texts.sort()), ['DØR 1,0', 'PORT 5,0×5,0'])
  // Windows: three thin lines through the wall each.
  const windows = sheetPlan({openings: [{type: 'window', count: 2, width: 1.2, height: 1.2, wall: 'sideB', sill: 1.2}]}).nodes.filter(n => n.dataset.window !== undefined)
  assert.equal(windows.length, 6)
  assert.ok(windows.every(n => n.attrs['data-pen'] === 'thin'))
})

test('section A–A is cut through a bay near the middle and marked outside both long walls; the north arrow finds a free corner', () => {
  const cuts = [0, 5.556, 11.111, 16.667, 22.222, 27.778, 33.333, 38.889, 44.444, 50]
  const cut = plain(sheets.section(cuts, [{x0: 0, y0: 0, x1: 50, y1: 30}]))
  assert.ok(Math.abs(cut.at - 25) < 1e-6, 'the middle bay')
  assert.deepEqual(cut.marks.map(m => m.letter), ['A', 'A'])
  assert.deepEqual(cut.marks.map(m => [m.y, m.dir]), [[0, -1], [30, 1]])
  const away = plain(sheets.section(cuts, [{x0: 0, y0: 0, x1: 50, y1: 30}], v => Math.abs(v - 25) > 4))
  assert.ok(Math.abs(away.at - 19.4445) < 1e-3 || Math.abs(away.at - 30.5555) < 1e-3, 'the next bay when the middle is taken')
  assert.ok(!cuts.some(c => Math.abs(c - away.at) < 1), 'never on an axis')
  assert.equal(sheets.section(cuts, []), null)
  const field = {x0: 26, y0: 32, x1: 329, y1: 281}
  assert.deepEqual(plain(sheets.northSpot(field, {x0: 40, y0: 60, x1: 300, y1: 250}, 4.5)), [field.x1 - 6.5, field.y0 + 10.5])
  assert.deepEqual(plain(sheets.northSpot(field, {x0: 40, y0: 32, x1: 329, y1: 250}, 4.5)), [field.x0 + 6.5, field.y0 + 10.5], 'top right taken')
})

test('section A–A gets F-40.01, after the plans and before the facades', () => {
  const list = plain(sheets.list({section: true, levels: [{level: 'ground', title: '1. etasje'}, {level: 'deck', title: 'Mesanin'}],
    facades: [[{wall: 'sideA', title: 'Langside A'}, {wall: 'sideB', title: 'Langside B'}]]}))
  assert.deepEqual(list.map(s => s.no), ['F-00.01', 'F-20.01', 'F-20.02', 'F-40.01', 'F-41.01', 'F-60.01', 'F-61.01', 'F-99.01'])
  assert.equal(list[3].title, 'Snitt A–A')
  assert.equal(list[3].kind, 'section')
})
