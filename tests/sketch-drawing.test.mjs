import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// The drawing itself, run against a small stand-in for the SVG DOM: every element it makes is recorded.
class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.dataset = {}; this.textContent = '' }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return this.attrs[k] }
  append(...nodes) { this.children.push(...nodes) }
  get all() { return this.children.flatMap(c => [c, ...(c.all || [])]) }
  get lastChild() { return this.children.at(-1) }
  get firstChild() { return this.children[0] }
}
const document = {createElementNS: (ns, tag) => new Node(tag), createDocumentFragment: () => new Node('#fragment')}
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-frame.js', 'js/sketch-colors.js',
  'js/sketch-stairs.js', 'js/sketch-drawing.js']
const ctx = {document}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.draw=drawFerroSketch;this.zones=ferroZones;this.rooms=ferroRooms;this.openings=ferroOpenings', ctx)

function model(extra = {}) {
  const m = {length: 20, width: 12, height: 5, roof: 'gable', wall: 'horizontal', cover: 'membrane', stories: 1, parts: {},
    openings: [{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: 3}, {type: 'gate', count: 1, width: 4, height: 4, wall: 'front', x: 4}],
    zones: [{name: 'Lager', share: 100, color: '#7ab0cb'}], layer: 'shell', level: 'ground', tilt: .49, section: 'all', roomPath: '', selected: 0, ...extra}
  m.zones = m.zones.map(z => ({...z, layouts: {ground: ctx.rooms.fromLegacy(), deck: ctx.rooms.fromLegacy(), second: ctx.rooms.fromLegacy(), third: ctx.rooms.fromLegacy(), loft: ctx.rooms.fromLegacy()},
    deckLength: 100, depth: 50, deckX: 0, deckY: 0, loftWidth: 50, loftLength: 100, stair: null}))
  m.zoneTree = ctx.zones.restore(undefined, m.zones.length)
  m.zoneGeometry = ctx.zones.layout(m.zoneTree, m.zones, m.length, m.width)
  m.zoneGeometry.loftRuns = ctx.rooms.loftRuns(m)
  m.placed = ctx.openings.layout(m).placed
  return m
}
function render(view, extra, wall = 'sideA') {
  const svg = new Node('svg')
  svg.replaceChildren = (...nodes) => { svg.children = nodes }
  ctx.draw(svg, {...model(extra), elevationWall: wall, scene: true}, view, -.64)
  return svg.all
}

test('no downpipes in 3D, facade or plan: no short vertical line at the eave corners in the pipe colour', () => {
  for (const [view, wall] of [['volume', 'sideA'], ['facade', 'sideA'], ['facade', 'sideB'], ['facade', 'front'], ['plan', 'sideA']]) {
    for (const roof of ['gable', 'mono', 'flat']) {
      const lines = render(view, {roof}, wall).filter(n => n.tag === 'line')
      assert.ok(lines.length > 0, 'the drawing has lines')
      assert.ok(!lines.some(n => n.attrs.stroke === '#5e7487' && n.attrs['stroke-width'] === '2.5'), view + ' ' + wall + ' ' + roof)
    }
  }
  assert.doesNotMatch(read('js/sketch-drawing.js'), /facadeBase|downpipe|nedløp/i)
})

test('the roof is always dark, whatever colour an older sketch asked for', () => {
  const fills = extra => render('volume', extra).filter(n => n.tag === 'polygon').map(n => n.attrs.fill)
  assert.deepEqual(fills({roofColor: 'lysgra'}), fills({}))
})

test('the two roof build-ups are drawn differently: TRP with roofing has fewer seams than a sandwich roof', () => {
  const count = cover => render('volume', {cover}).filter(n => n.tag === 'line' && n.attrs.stroke === '#fff').length
  assert.ok(count('sandwich') > count('membrane'))
})

test('an older sketch with hand-drawn figures still draws, and the figures are left out', () => {
  const old = [{id: 'f1', name: 'Pakkelinje', level: 'ground', points: [[.1, .1], [.5, .1], [.5, .5]]}]
  for (const view of ['plan', 'volume', 'facade']) {
    const plain = render(view, {})
    const withFigures = render(view, {figures: old})
    assert.ok(withFigures.length > 0, view)
    assert.ok(!withFigures.some(n => n.textContent === 'Pakkelinje' || n.dataset.figureId), view)
    assert.equal(withFigures.length, plain.length, view)
  }
  // Zones from an older sketch carry their own figures too.
  const nodes = render('plan', {zones: [{name: 'Lager', share: 100, color: '#7ab0cb', figures: old}]})
  assert.ok(!nodes.some(n => n.textContent === 'Pakkelinje'))
  assert.doesNotMatch(read('js/sketch.js') + read('js/sketch-drawing.js') + read('js/sketch-pdf.js'), /ferroFigures|figureDraft/)
})
