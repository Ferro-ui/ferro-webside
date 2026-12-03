import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

const ctx = {}
vm.runInNewContext(read('js/inquiry-send.js') + ';this.inquiry=ferroInquiry', ctx)
const {buildMessage, relayPayload, mailtoHref, pickBuildingType} = ctx.inquiry
const plain = v => JSON.parse(JSON.stringify(v))

const sketchInput = {
  name: ' Kari Nordmann ', email: 'kari@firma.no', phone: '900 00 000', company: '', place: 'Bø', comment: 'Oppstart i vår.',
  buildingType: 'Lager', size: '20×12 m', summary: 'Byggtype: Lager\nHovedbygg · 20 × 12 m · 240 m²',
  hints: ['Viktig: Porten er bredere enn veggen.', ' '], files: [],
}

test('subject names the building type and size', () => {
  assert.equal(buildMessage(sketchInput).subject, 'Forespørsel fra nettsiden – Lager 20×12 m')
  assert.equal(buildMessage({name: 'A', email: 'a@b.no'}).subject, 'Forespørsel fra nettsiden')
  assert.equal(buildMessage({...sketchInput, test: true}).subject, 'TEST fra nettsiden – kan slettes – Lager 20×12 m')
})

test('message holds contact fields, the sketch summary and the hints; empty fields are left out', () => {
  const m = buildMessage(sketchInput)
  assert.equal(m.replyTo, 'kari@firma.no')
  assert.deepEqual(Object.keys(plain(m.fields)), ['Navn', 'E-post', 'Telefon', 'Byggested', 'Byggtype', 'Kommentar', 'Byggskisse', 'Merknader i skissen'])
  assert.equal(m.fields.Navn, 'Kari Nordmann')
  assert.equal(m.fields['Merknader i skissen'], 'Viktig: Porten er bredere enn veggen.')
  assert.match(m.text, /^Navn: Kari Nordmann\n\nE-post: kari@firma\.no/)
  assert.match(m.text, /Byggskisse:\nByggtype: Lager\nHovedbygg · 20 × 12 m · 240 m²/)
})

test('drawing file names are listed with a note that the files are not attached', () => {
  const m = buildMessage({...sketchInput, files: ['plan.pdf']})
  assert.match(m.fields['Egne tegninger'], /^plan\.pdf\n\(Filene følger ikke med automatisk/)
})

test('relay payload sets reply-to, subject and honeypot and keeps the fields', () => {
  const m = buildMessage(sketchInput)
  const p = plain(relayPayload(m, {honey: '', url: 'https://ferro.test/#byggskisse'}))
  assert.equal(p._replyto, 'kari@firma.no')
  assert.equal(p._subject, 'Forespørsel fra nettsiden – Lager 20×12 m')
  assert.equal(p._honey, '')
  assert.equal(p._url, 'https://ferro.test/#byggskisse')
  assert.equal(p.Byggskisse, sketchInput.summary)
})

test('mailto fallback carries subject and the whole text', () => {
  const m = buildMessage(sketchInput)
  const href = mailtoHref('post@ferro.no', m)
  assert.ok(href.startsWith('mailto:post@ferro.no?subject=Foresp%C3%B8rsel'))
  assert.equal(decodeURIComponent(href.split('&body=')[1]), m.text)
})

test('the 3D link has its own line before the sketch summary', () => {
  const link = 'https://ferro.test/?skisse=1zAbc#byggskisse'
  const m = buildMessage({...sketchInput, link})
  assert.equal(m.fields['Åpne skissen i 3D'], link)
  assert.ok(m.text.includes('Åpne skissen i 3D: ' + link + '\n\nByggskisse:'))
  assert.equal(buildMessage(sketchInput).fields['Åpne skissen i 3D'], undefined)
})

test('the note under drawing names follows how the files travel', () => {
  assert.match(buildMessage({...sketchInput, files: ['plan.pdf'], attached: true}).fields['Egne tegninger'], /vedlegg inne i den vedlagte skisse-PDF-en/)
  assert.equal(buildMessage({...sketchInput, files: ['plan.pdf'], filesNote: '(Filene er lagt ved denne e-posten.)'}).fields['Egne tegninger'],
    'plan.pdf\n(Filene er lagt ved denne e-posten.)')
})

test('multipart fields add _next and turn off the captcha', () => {
  const f = plain(ctx.inquiry.formFields(buildMessage(sketchInput), {next: 'https://ferro.test/sent.html', url: 'https://ferro.test/'}))
  assert.equal(f._next, 'https://ferro.test/sent.html')
  assert.equal(f._captcha, 'false')
  assert.equal(f._replyto, 'kari@firma.no')
  assert.equal(f.Navn, 'Kari Nordmann')
})

test('without a browser the file path reports itself unsupported instead of throwing', async () => {
  assert.equal(ctx.inquiry.canAttach(), false)
  const r = plain(await ctx.inquiry.sendWithFiles('a@b.no', buildMessage(sketchInput), []))
  assert.deepEqual(r, {ok: false, reason: 'unsupported'})
})

test('endpoint fields come from the built message: contact fields, subject, text, 3D link, honeypot', () => {
  const link = 'https://ferro.test/?skisse=1zAbc#byggskisse'
  const m = buildMessage({...sketchInput, company: 'Firma AS', link, attached: true})
  const f = plain(ctx.inquiry.endpointFields(m, {honey: ''}))
  assert.deepEqual(Object.keys(f), ['name', 'email', 'phone', 'company', 'place', 'comment', 'link', 'subject', 'text', '_honey'])
  assert.equal(f.name, 'Kari Nordmann')
  assert.equal(f.email, 'kari@firma.no')
  assert.equal(f.company, 'Firma AS')
  assert.equal(f.place, 'Bø')
  assert.equal(f.link, link)
  assert.equal(f.subject, m.subject)
  assert.equal(f.text, m.text)
  assert.equal(f._honey, '')
  assert.equal(ctx.inquiry.endpointFields(buildMessage({name: 'A', email: 'a@b.no'})).link, '')
})

test('endpoint outcome: success, errors shown, rate limit shown, the rest falls through to FormSubmit', () => {
  const o = (status, data) => plain(ctx.inquiry.endpointOutcome(status, data))
  assert.deepEqual(o(200, {ok: true, id: 'e1'}), {ok: true, id: 'e1'})
  assert.deepEqual(o(422, {ok: false, code: 'validation', errors: {email: 'Feil'}}), {ok: false, reason: 'validation', errors: {email: 'Feil'}})
  assert.equal(o(413, {ok: false, code: 'too_large', errors: {files: 'For stor'}}).reason, 'validation')
  assert.deepEqual(o(429, {ok: false, code: 'rate_limited'}), {ok: false, reason: 'rate-limited'})
  assert.deepEqual(o(503, {ok: false, code: 'not_configured'}), {ok: false, reason: 'not-configured', status: 503, fallback: true})
  for (const [status, data] of [[502, {ok: false, code: 'send_failed'}], [500, {}], [403, {code: 'forbidden_origin'}], [404, {}], [200, {}]]) {
    assert.equal(o(status, data).fallback, true, status + ' falls through')
  }
})

test('sendViaEndpoint posts multipart with files, and network errors fall through', async () => {
  const calls = []
  const sandbox = {FormData, Blob, AbortController, setTimeout, clearTimeout, Response,
    fetch: async (url, init) => { calls.push({url, init}); return new Response(JSON.stringify({ok: true, id: 'x'}), {status: 200}) }}
  vm.runInNewContext(read('js/inquiry-send.js') + ';this.inquiry=ferroInquiry', sandbox)
  const m = buildMessage(sketchInput)
  const pdf = new Blob(['%PDF-1.4'], {type: 'application/pdf'})
  const result = await sandbox.inquiry.sendViaEndpoint('https://w.test/inquiry', m, [{blob: pdf, name: 'Skisse.pdf'}, {blob: pdf, name: 'b.pdf'}])
  assert.deepEqual(plain(result), {ok: true, id: 'x'})
  const body = calls[0].init.body
  assert.equal(calls[0].url, 'https://w.test/inquiry')
  assert.equal(body.get('name'), 'Kari Nordmann')
  assert.equal(body.get('attachment').name, 'Skisse.pdf')
  assert.equal(body.get('attachment2').name, 'b.pdf')
  sandbox.fetch = async () => { throw new TypeError('Failed to fetch') }
  assert.deepEqual(plain(await sandbox.inquiry.sendViaEndpoint('https://w.test/inquiry', m)), {ok: false, reason: 'network', fallback: true})
  assert.deepEqual(plain(await sandbox.inquiry.sendViaEndpoint('', m)), {ok: false, reason: 'no-endpoint', fallback: true})
  const many = Array.from({length: 7}, (_, i) => ({blob: pdf, name: i + '.pdf'}))
  assert.equal((await sandbox.inquiry.sendViaEndpoint('https://w.test/inquiry', m, many)).fallback, true)
})

test('?bygg= on the Kontakt page picks only a Byggtype the form has', () => {
  const options = ['', 'Næringslokaler', 'Kontor', 'Lagerhall']
  assert.equal(pickBuildingType('Lagerhall', options), 'Lagerhall')
  assert.equal(pickBuildingType(' næringslokaler ', options), 'Næringslokaler')
  assert.equal(pickBuildingType('Ridehall', options), '')
  assert.equal(pickBuildingType('<img src=x onerror=alert(1)>', options), '')
  assert.equal(pickBuildingType('', options), '')
  assert.equal(pickBuildingType(null, options), '')
  assert.equal(pickBuildingType('Kontor', []), '')
})
