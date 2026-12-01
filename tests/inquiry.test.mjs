import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './helpers.mjs'

const ctx = {}
vm.runInNewContext(read('js/inquiry-send.js') + ';this.inquiry=ferroInquiry', ctx)
const {buildMessage, relayPayload, mailtoHref} = ctx.inquiry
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
