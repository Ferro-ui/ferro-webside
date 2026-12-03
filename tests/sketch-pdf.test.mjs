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
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-frame.js', 'js/sketch-colors.js',
  'js/sketch-stairs.js', 'js/sketch-bodies.js', 'js/sketch-drawing.js', 'js/sketch-pdf.js']
const ctx = {document}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.sheets=ferroSheets;this.shapes=ferroInkShapes;this.draw=drawFerroSketch;this.openings=ferroOpenings;this.bodies=ferroBodies', ctx)
const {sheets} = ctx
const plain = v => JSON.parse(JSON.stringify(v))

test('the default sketch gets one coherent series of drawing numbers in reading order', () => {
  const list = plain(sheets.list({facades: [[{wall: 'sideA', title: 'Langside A'}, {wall: 'sideB', title: 'Langside B'}], [{wall: 'front', title: 'Fremre gavl'}, {wall: 'back', title: 'Bakre gavl'}]]}))
  assert.deepEqual(list.map(s => s.no), ['F-00.01', 'F-10.01', 'F-20.01', 'F-20.02', 'F-90.01', 'F-91.01', 'F-99.01'])
  assert.deepEqual(list.map(s => s.title), ['Oppsummering', 'Plan · 1. etasje', 'Fasader · Langside A og Langside B',
    'Fasader · Fremre gavl og Bakre gavl', 'Perspektiv', 'Åpen modell', 'Prosjektopplysninger'])
  assert.deepEqual(list.map(s => s.sheet + '/' + s.of), ['1/7', '2/7', '3/7', '4/7', '5/7', '6/7', '7/7'])
})

test('continuation sheets follow their own sheet and continue its series', () => {
  const list = plain(sheets.list({summaryPages: 2, textPages: 2, levels: [{level: 'ground', title: '1. etasje'}, {level: 'deck', title: 'Mesanin'}]}))
  assert.deepEqual(list.map(s => s.no + ' ' + s.title), ['F-00.01 Oppsummering', 'F-00.02 Oppsummering, fortsetter', 'F-10.01 Plan · 1. etasje',
    'F-10.02 Plan · Mesanin', 'F-90.01 Perspektiv', 'F-91.01 Åpen modell', 'F-99.01 Prosjektopplysninger', 'F-99.02 Prosjektopplysninger, fortsetter'])
  assert.ok(list.every(s => s.of === list.length))
})

test('a plan for 1. etasje always, then one per level with rooms in a new part, in building order', () => {
  const room = (level, extra = {}) => ({id: Math.random(), level, x: 0, y: 0, w: 3, d: 3, name: '', use: 'Kontor', ...extra})
  const model = {length: 24, width: 15, height: 6, roof: 'gable', rooms: [room('second'), room('ground'), room('deck', {height: 3})],
    bodies: [{length: 40, width: 20, height: 7, roof: 'gable', existing: true, rooms: [room('third')]}]}
  assert.deepEqual(plain(sheets.levels(model)), [{level: 'ground', title: '1. etasje'}, {level: 'deck', title: 'Mesanin'}, {level: 'second', title: '2. etasje'}])
  assert.deepEqual(plain(sheets.levels({length: 10, width: 8, height: 4, roof: 'gable', rooms: []})).map(l => l.level), ['ground'])
})

test('the scale is the finest standard scale the drawing fits at', () => {
  assert.equal(sheets.scaleFor([10, 8], [300, 240]), 50)
  assert.equal(sheets.scaleFor([24, 15], [300, 240]), 100)
  assert.equal(sheets.scaleFor([42, 25], [300, 240]), 200)
  assert.equal(sheets.scaleFor([70, 32], [300, 240]), 250)
  assert.equal(sheets.scaleFor([5000, 10], [300, 240]), 2000, 'nothing fits: the coarsest')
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
