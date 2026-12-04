import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

// Node has the same CompressionStream, Blob, Response and btoa as the browsers.
const ctx = {CompressionStream, DecompressionStream, Blob, Response, TextEncoder, TextDecoder, URL, URLSearchParams, btoa, atob}
vm.runInNewContext(read('js/sketch-link.js') + ';this.link=ferroSketchLink', ctx)
const {encode, decode, url, param, whenReady, MAX} = ctx.link
const plain = v => JSON.parse(JSON.stringify(v))

const sketch = {
  length: 24, width: 15, height: 6, purpose: 'Verksted', roof: 'gable', stories: 1, cold: false,
  openings: [{type: 'port', count: 2, width: 4, height: 4.5, wall: 'gableA'}],
  zones: [{name: 'Verksted', share: 70, layouts: {ground: {name: 'Hall æøå'}}}, {name: 'Kontor', share: 30}],
  scope: ['Stålbygg'], projectNote: 'Oppstart i vår – «snart»',
}

test('round-trip keeps the sketch, deflated and plain', async () => {
  for (const deflate of [true, false]) {
    const value = await encode(sketch, {deflate})
    assert.ok(value.startsWith(deflate ? '1z' : '1j'))
    assert.match(value, /^[A-Za-z0-9_-]+$/)
    assert.deepEqual(plain(await decode(value)), sketch)
  }
})

test('deflate makes a repetitive sketch much shorter', async () => {
  const big = {...sketch, zones: Array.from({length: 5}, () => ({name: 'Lager', share: 20, layouts: {ground: {split: 'x', a: {}, b: {}}}}))}
  assert.ok((await encode(big, {deflate: true})).length < (await encode(big, {deflate: false})).length / 2)
})

test('url puts the sketch in ?skisse= and opens #byggskisse', async () => {
  const href = await url(sketch, 'https://ferro-ui.github.io/ferro-webside/?x=1#kontakt')
  const address = new URL(href)
  assert.equal(address.origin + address.pathname, 'https://ferro-ui.github.io/ferro-webside/')
  assert.equal(address.hash, '#byggskisse')
  assert.deepEqual(plain(await decode(param(address.search))), sketch)
})

test('corrupt or foreign input decodes to null and never throws', async () => {
  const good = await encode(sketch, {deflate: true})
  const cases = [undefined, null, '', 'x', '1z', '1zAAAA', '1j' + 'not base64!', '2j' + good.slice(2), good.slice(0, -6) + 'AAAAAA',
    '1j' + Buffer.from('[1,2]').toString('base64url'), '1j' + Buffer.from('"text"').toString('base64url'),
    '1j' + Buffer.from('{"length":"20","width":10,"height":5}').toString('base64url'),
    '1j' + Buffer.from('{"length":20,"width":-1,"height":5}').toString('base64url'),
    '1j' + Buffer.from('{broken').toString('base64url'), '1j' + Buffer.from([0xff, 0xfe, 0x00]).toString('base64url')]
  for (const value of cases) assert.equal(await decode(value), null, String(value))
})

test('oversized sketches give no link, and oversized links are refused', async () => {
  // Random text does not compress, so this cannot fit in MAX characters.
  const noise = Array.from({length: 8000}, (_, i) => ((i * 2654435761) >>> 0).toString(36)).join('')
  assert.equal(await encode({...sketch, projectNote: noise}), '')
  assert.equal(await url({...sketch, projectNote: noise}, 'https://ferro.test/'), '')
  assert.equal(await decode('1j' + 'A'.repeat(MAX)), null)
})

test('whenReady starts at once without a link, and with null for a bad link', async () => {
  let got = 'not called'
  whenReady(value => { got = value }, '?panel=tegning')
  assert.equal(got, null)
  const value = await encode(sketch)
  const linked = await new Promise(resolve => whenReady(resolve, '?skisse=' + value))
  assert.equal(linked.width, 15)
  assert.equal(await new Promise(resolve => whenReady(resolve, '?skisse=1zgarbage')), null)
})

test('own bays survive a link round-trip', async () => {
  const withBays = {...sketch, length: 22.8, bays: [5.4, 6, 6, 5.4], bodies: [{id: 2, length: 18, bays: [6, 6, 6]}]}
  for (const deflate of [true, false]) assert.deepEqual(plain(await decode(await encode(withBays, {deflate}))), withBays)
})
