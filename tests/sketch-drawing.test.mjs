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
  get childNodes() { return this.children }
  get firstChild() { return this.children[0] }
}
const document = {createElementNS: (ns, tag) => new Node(tag), createDocumentFragment: () => new Node('#fragment')}
const files = ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-frame.js', 'js/sketch-steel.js', 'js/sketch-colors.js',
  'js/sketch-stairs.js', 'js/sketch-drawing.js']
const ctx = {document}
vm.runInNewContext(files.map(read).join('\n;\n') + ';this.draw=drawFerroSketch;this.zones=ferroZones;this.rooms=ferroRooms;this.openings=ferroOpenings', ctx)

function model(extra = {}) {
  const m = {length: 20, width: 12, height: 5, roof: 'gable', wall: 'horizontal', cover: 'membrane', parts: {}, purpose: 'Lager',
    openings: [{type: 'door', count: 1, width: 1, height: 2.1, wall: 'sideA', x: 3}, {type: 'gate', count: 1, width: 4, height: 4, wall: 'front', x: 4}],
    rooms: [], layer: 'shell', level: 'ground', tilt: .49, section: 'all', ...extra}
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
  assert.doesNotMatch(read('js/sketch.js') + read('js/sketch-drawing.js') + read('js/sketch-pdf.js'), /ferroFigures|figureDraft/)
})

test('an L stair is drawn in plan and 3D at any angle: tread lines per flight, a landing slab, a bent arrow, handrails', () => {
  const deck = (stairs) => ({level: 'deck', rooms: [{id: 4, level: 'deck', x: 10, y: 0, w: 8, d: 5, name: '', use: 'Lager', height: 3, stairs}]})
  const spec = (turn, extra = {}) => ({edge: 'y1', inside: false, up: 'y-', offset: 3, width: 1, type: 'L', turn, ...extra})
  for (const turn of ['left', 'right']) {
    for (const [view, angle] of [['plan', 0], ['volume', -.64], ['volume', 2.5], ['volume', 1], ['volume', -2]]) {
      const svg = new Node('svg')
      svg.replaceChildren = (...nodes) => { svg.children = nodes }
      ctx.draw(svg, {...model(deck([spec(turn)])), elevationWall: 'sideA', scene: true, section: 'all', layer: 'open'}, view, angle)
      const all = svg.all, parts = all.filter(n => n.dataset && n.dataset.stair !== undefined)
      assert.ok(parts.length > (view === 'plan' ? 3 : 10), view + ' ' + turn + ': the stair is drawn, ' + parts.length)
      if (view === 'volume') assert.ok(all.filter(n => n.dataset && n.dataset.handrail !== undefined).length >= 3, 'handrails')
      for (const n of all) for (const v of Object.values(n.attrs)) assert.ok(!/NaN|undefined/.test(v), 'no NaN in ' + n.tag)
    }
  }
})

test('a stair with a top landing is drawn in plan and 3D at any angle: its flight, its landing slab, no straight flight over the landing', () => {
  const deck = (stairs) => ({level: 'deck', rooms: [{id: 4, level: 'deck', x: 10, y: 0, w: 8, d: 5, name: '', use: 'Lager', height: 3, stairs}]})
  const spec = (up, extra = {}) => ({edge: 'y1', inside: false, up, offset: 1, width: 1, type: 'top', ...extra})
  const count = (view, angle, stairs) => {
    const svg = new Node('svg')
    svg.replaceChildren = (...nodes) => { svg.children = nodes }
    ctx.draw(svg, {...model(deck(stairs)), elevationWall: 'sideA', scene: true, section: 'all', layer: 'open'}, view, angle)
    const all = svg.all
    for (const n of all) for (const v of Object.values(n.attrs)) assert.ok(!/NaN|undefined/.test(v), 'no NaN in ' + n.tag)
    return all.filter(n => n.dataset && n.dataset.stair !== undefined).length
  }
  for (const up of ['x+', 'x-']) for (const [view, angle] of [['plan', 0], ['volume', -.64], ['volume', 2.5], ['volume', 1]]) {
    const top = count(view, angle, [spec(up)]), straight = count(view, angle, [{edge: 'y1', inside: false, up, offset: 1, width: 1}])
    assert.ok(top > (view === 'plan' ? 2 : 10), view + ' ' + up + ': drawn, ' + top)
    // The landing is one more slab (and its face) than a straight stair has: the flight is 4 m of the 5, not all of it.
    assert.notEqual(top, straight, view + ' ' + up + ': drawn as a top stair, not as a straight one')
  }
})

test('a U stair is drawn in plan and 3D at any angle, both turns: two flights and the half landing, no NaN', () => {
  const deck = (stairs) => ({level: 'deck', rooms: [{id: 4, level: 'deck', x: 10, y: 0, w: 8, d: 5, name: '', use: 'Lager', height: 3, stairs}]})
  const count = (view, angle, stairs) => {
    const svg = new Node('svg')
    svg.replaceChildren = (...nodes) => { svg.children = nodes }
    ctx.draw(svg, {...model(deck(stairs)), elevationWall: 'sideA', scene: true, section: 'all', layer: 'open'}, view, angle)
    const all = svg.all
    for (const n of all) for (const v of Object.values(n.attrs)) assert.ok(!/NaN|undefined/.test(v), 'no NaN in ' + n.tag)
    return all.filter(n => n.dataset && n.dataset.stair !== undefined).length
  }
  for (const turn of ['left', 'right']) for (const [view, angle] of [['plan', 0], ['volume', -.64], ['volume', 2.5], ['volume', 1]]) {
    const u = count(view, angle, [{edge: 'y1', inside: false, up: 'y-', offset: 2, width: 1, type: 'U', turn}])
    const straight = count(view, angle, [{edge: 'y1', inside: false, up: 'y-', offset: 2, width: 1}])
    assert.ok(u > (view === 'plan' ? 2 : 10), view + ' ' + turn + ': drawn, ' + u)
    if (view === 'plan') assert.notEqual(u, straight, turn + ': drawn as a U stair, not as a straight one')
  }
})

test('a stair round a lift is drawn in plan and 3D at any angle, both turns and both cores: flights, landings, the eye, no NaN', () => {
  const deck = (stairs) => ({level: 'deck', rooms: [{id: 4, level: 'deck', x: 8, y: 0, w: 10, d: 9, name: '', use: 'Lager', height: 3.3, stairs}]})
  for (const turn of ['left', 'right']) for (const core of ['lift', 'open']) {
    const spec = {edge: 'y1', inside: true, up: 'x+', offset: 1, width: 1, type: 'wrap', turn, core}
    for (const [view, angle, layer, extra = {}] of [['plan', 0, 'open'], ['volume', -.64, 'open'], ['volume', 2.5, 'open'], ['volume', 1, 'open'], ['volume', -2, 'open'], ['volume', .7, 'open', {ink: true, bare: true}]]) {
      const svg = new Node('svg')
      svg.replaceChildren = (...nodes) => { svg.children = nodes }
      ctx.draw(svg, {...model(deck([spec])), elevationWall: 'sideA', scene: true, section: 'all', layer, ...extra}, view, angle)
      const all = svg.all, parts = all.filter(n => n.dataset && n.dataset.stair !== undefined)
      assert.ok(parts.length > (view === 'plan' ? 6 : 20), view + ' ' + turn + ' ' + core + ': the stair is drawn, ' + parts.length)
      if (view === 'volume') assert.ok(all.filter(n => n.dataset && n.dataset.handrail !== undefined).length >= 6, 'handrails')
      const lift = all.filter(n => n.dataset && n.dataset.lift !== undefined).length
      if (view === 'volume') assert.equal(lift > 0, core === 'lift', 'the lift is a box in the eye only for the lift core, ' + lift)
      for (const n of all) for (const v of Object.values(n.attrs)) assert.ok(!/NaN|undefined/.test(v), 'no NaN in ' + n.tag)
    }
  }
})

test('the steel layer draws the members of js/sketch-steel.js: frames in groups, no X-braces, no NaN', () => {
  const nodes = render('volume', {length: 50, width: 30, height: 8, layer: 'steel', assemble: true})
  const lines = nodes.filter(n => n.tag === 'line')
  assert.ok(lines.length > 200, 'trusses with chords and webs')
  for (const n of lines) for (const k of ['x1', 'y1', 'x2', 'y2']) assert.ok(Number.isFinite(Number(n.attrs[k])), k)
  const frames = nodes.filter(n => n.tag === 'g' && 'data-frame' in n.attrs)
  assert.equal(frames.length, 10, 'one group per frame line')
  assert.ok(lines.some(n => n.attrs.stroke === '#3f5d86' && n.attrs['stroke-width'] === '1.3'), 'truss webs')
  assert.doesNotMatch(read('js/sketch-drawing.js'), /function (truss|gableFrame)\(|roofBrace|const brace=/)
  const narrow = render('volume', {length: 20, width: 10, height: 5, layer: 'steel'}).filter(n => n.tag === 'line')
  assert.ok(!narrow.some(n => n.attrs['stroke-width'] === '1.3'), 'a 10 m hall has no truss webs')
})
