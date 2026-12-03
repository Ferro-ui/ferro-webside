import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {renderPage} from '../lib/render.mjs'
import {read, loadSeed, region} from './helpers.mjs'

// The concrete base wall (betongbrystning 1200 mm, 300 + 900): on by default for every new building part,
// switched per part in the wall popover, drawn at the foot of the walls, named in the text and checked against low windows.
class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.dataset = {}; this.textContent = '' }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null }
  append(...nodes) { this.children.push(...nodes) }
  get lastChild() { return this.children.at(-1) }
  get childNodes() { return this.children }
}
const document = {createElementNS: (ns, tag) => new Node(tag), createDocumentFragment: () => new Node('#fragment')}
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-frame.js', 'js/sketch-colors.js',
  'js/sketch-stairs.js', 'js/sketch-bodies.js', 'js/sketch-drawing.js', 'js/sketch-checks.js', 'js/sketch-state.js']
const ctx = {document}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.openings=ferroOpenings;this.draw=drawFerroSketch;this.checks=ferroChecks;this.state=ferroSketchState', ctx)
const {openings, checks} = ctx
const plain = v => JSON.parse(JSON.stringify(v))

function model(extra = {}) {
  const m = {length: 10, width: 8, height: 4, roof: 'gable', wall: 'horizontal', cover: 'trp', parts: {}, purpose: 'Lager', rooms: [],
    openings: [{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: 2}, {type: 'gate', count: 1, width: 3, height: 3, wall: 'sideA', x: 5}],
    layer: 'shell', level: 'ground', tilt: .49, section: 'all', ...extra}
  m.placed = openings.layout(m).placed
  return m
}
function render(view, extra = {}, wall = 'sideA') {
  const svg = new Node('svg')
  svg.replaceChildren = (...nodes) => { svg.children = nodes.flatMap(n => n.tag === '#fragment' ? n.children : [n]) }
  ctx.draw(svg, {...model(extra), elevationWall: wall, scene: true}, view, -.64)
  const all = n => n.children.flatMap(c => [c, ...all(c)])
  return all(svg)
}
const bands = nodes => nodes.filter(n => n.attrs['data-base'] === '')
const texts = nodes => nodes.filter(n => n.tag === 'text').map(n => n.textContent)

test('every new part has the base wall unless it is taken away; a building that stands there already has none', () => {
  assert.equal(openings.hasBase({}), true, 'old sketches without a value get it')
  assert.equal(openings.hasBase({base: true}), true)
  assert.equal(openings.hasBase({base: false}), false)
  assert.equal(openings.hasBase({existing: true}), false)
  assert.deepEqual(plain(openings.base), {top: .9, below: .3, text: 'Betongbrystning 1200 mm (300 + 900)'})
})

test('a saved or linked sketch keeps the setting as it was, and an old one without it is left to the default', () => {
  assert.equal(ctx.state.migrate({length: 10, width: 8, height: 4, base: false}).base, false)
  assert.equal('base' in ctx.state.migrate({length: 10, width: 8, height: 4}), false)
  const moved = ctx.state.migrate({length: 20, width: 10, height: 5, parts: {sideA: {type: 'wing', share: .5, position: 0, depth: 4, height: 3}}})
  assert.ok(moved.bodies.every(b => openings.hasBase(b)), 'a side wing of an older sketch becomes a part with the base wall')
})

test('a new window sits 0,9 m above the floor, on top of the base wall when there is one', () => {
  const window = {type: 'window', count: 1, width: 1.2, height: 2.5, wall: 'sideA'}
  assert.equal(openings.sill({height: 4}, window), .9)
  assert.equal(openings.sill({height: 4, base: false}, window), .9)
  assert.equal(openings.sill({height: 3, base: true}, window), .5, 'never pushed through the wall head')
  assert.equal(openings.sill({height: 4}, {...window, sill: .4}), .4, 'a chosen sill is kept')
  assert.equal(openings.sill({height: 4}, {type: 'door', height: 2.1}), 0, 'doors and gates stand on the floor')
})

test('a window reaching down into the base wall gets a tip; lifting it or taking the wall away clears it', () => {
  const low = {type: 'window', count: 1, width: 1.2, height: 1, wall: 'front', sill: .5}
  const hint = checks.run(model({openings: [...model().openings, low]})).find(h => h.id === 'base-2')
  assert.equal(hint.level, 'tips')
  assert.equal(hint.text, 'Vindu 3 går ned i betongbrystningen. Løft vinduet til 0,9 m eller fjern brystningen.')
  assert.deepEqual(plain(hint.target), {tab: 'openings', group: 2, wall: 'front', prop: 'sill'})
  const ids = m => checks.run(m).map(h => h.id)
  assert.ok(!ids(model({openings: [...model().openings, {...low, sill: .9}]})).includes('base-2'))
  assert.ok(!ids(model({base: false, openings: [...model().openings, low]})).includes('base-2'))
})

test('the 3D model and the facade draw the band at the foot of the walls; the plan does not', () => {
  assert.equal(bands(render('volume')).length, 2, 'the two walls facing the camera')
  assert.equal(bands(render('volume', {layer: 'drawing'})).length, 2)
  assert.equal(bands(render('facade')).length, 1)
  assert.equal(bands(render('plan')).length, 0)
  assert.equal(bands(render('volume', {base: false})).length, 0)
  assert.equal(bands(render('facade', {existing: true})).length, 0)
  // The darker plinth strip (a tone of #8f98a3, no edge) is drawn without the band and not under it.
  const plinth = nodes => nodes.filter(n => {
    const c = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(n.attrs.fill || '')
    return n.tag === 'polygon' && n.attrs.stroke === 'none' && c && Math.abs(c[1] / c[3] - 143 / 163) < .01 && Math.abs(c[2] / c[3] - 152 / 163) < .01
  })
  assert.equal(plinth(render('volume', {base: false})).length, 2)
  assert.equal(plinth(render('volume')).length, 0)
})

test('the panel joints start on top of the band', () => {
  const joints = nodes => nodes.filter(n => n.dataset.station).map(n => Number(n.dataset.station))
  assert.deepEqual(joints(render('facade', {base: false})).slice(0, 3), [1100, 2200, 3300])
  assert.deepEqual(joints(render('facade')).slice(0, 2), [2000, 3100])
})

test('the facade shows the 300 mm under the floor dashed, with both level marks', () => {
  const nodes = render('facade')
  assert.ok(nodes.some(n => n.attrs['data-base'] === 'below' && n.attrs['stroke-dasharray']))
  assert.deepEqual(texts(nodes).filter(t => /brystning/.test(t)), ['UK brystning −0,300', 'OK brystning +0,900'])
  assert.ok(!texts(render('facade', {base: false})).some(t => /brystning/.test(t)))
  // A door and a gate are painted after the band, so they cut through it.
  const order = nodes.map(n => n.attrs['data-base'] === '' ? 'band' : n.dataset.opening || '').filter(Boolean)
  assert.deepEqual(order, ['band', 'door', 'gate'])
})

test('the wall popover switches the base wall of the part, with the hint', () => {
  const html = renderPage(read('index.html'), loadSeed(), {type: 'sketch'})
  const pop = region(html, /<div data-inspect="wall"[\s\S]*?Legg til her/)
  assert.match(pop, /<input type="checkbox" name="baseWall" checked> Betongbrystning 1200 mm \(300 \+ 900\)/)
  assert.match(pop, /Fjern haken hvis bygget skal ha sandwichpanel helt ned\./)
  // The text of the request names it for every new part, either way.
  const source = read('js/sketch.js')
  assert.match(source, /'Sokkel · '\+\(b\.base!==false\?ferroOpenings\.base\.text:'Uten betongbrystning'\)/)
  assert.match(source, /BODY_KEYS=\[[^\]]*'base'/)
})
