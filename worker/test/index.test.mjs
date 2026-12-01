// Run: node --test worker/test/*.test.mjs  (no dependencies; Resend is stubbed)
import test from 'node:test'
import assert from 'node:assert/strict'
import worker, {resetRateLimit, textToHtml, safeFilename, toBase64, MAX_BODY} from '../src/index.js'

const ORIGIN = 'https://ferro-ui.github.io'
const ENV = {RESEND_API_KEY: 're_test', MAIL_TO: 'marian@ferrostal.no', MAIL_FROM: 'Ferro nettside <onboarding@resend.dev>',
  ALLOWED_ORIGINS: 'https://ferro-ui.github.io,http://127.0.0.1:8030'}
const PDF = new Uint8Array([...'%PDF-1.4\n'].map(c => c.charCodeAt(0)))

function form(fields = {}, files = []) {
  const f = new FormData()
  for (const [k, v] of Object.entries({name: 'Kari Nordmann', email: 'kari@firma.no', subject: 'Forespørsel fra nettsiden – Lager', text: 'Navn: Kari\n\nKommentar: Hei', ...fields})) f.append(k, v)
  files.forEach(([name, bytes], i) => f.append(i ? 'attachment' + (i + 1) : 'attachment', new File([bytes], name)))
  return f
}
async function post(body, {origin = ORIGIN, env = ENV, ip = '1.2.3.4', headers = {}} = {}) {
  const request = new Request('https://ferro-inquiry.example.workers.dev/inquiry', {method: 'POST', body, headers: {Origin: origin, 'CF-Connecting-IP': ip, ...headers}})
  // Node's Request has no Content-Length header for FormData bodies; Workers and browsers do.
  if (!request.headers.has('Content-Length') && !headers.noLength) {
    const size = (await request.clone().arrayBuffer()).byteLength
    const withLength = new Request(request, {headers: new Headers([...request.headers, ['Content-Length', String(size)]])})
    return worker.fetch(withLength, env)
  }
  return worker.fetch(request, env)
}

let sent = []
const realFetch = globalThis.fetch
function stubResend(reply = {status: 200, body: {id: 'email_123'}}) {
  sent = []
  globalThis.fetch = async (url, init) => {
    sent.push({url, init, body: JSON.parse(init.body)})
    return new Response(JSON.stringify(reply.body), {status: reply.status})
  }
}
test.afterEach(() => { globalThis.fetch = realFetch; resetRateLimit() })

test('health says whether the key is set', async () => {
  const r = await worker.fetch(new Request('https://x/health'), {MAIL_TO: 'a@b.no'})
  assert.deepEqual(await r.json(), {ok: true, configured: false})
  const r2 = await worker.fetch(new Request('https://x/health', {headers: {Origin: ORIGIN}}), ENV)
  assert.deepEqual(await r2.json(), {ok: true, configured: true})
  assert.equal(r2.headers.get('Access-Control-Allow-Origin'), ORIGIN)
})

test('CORS: preflight from an allowed origin, 403 for others', async () => {
  const pre = await worker.fetch(new Request('https://x/inquiry', {method: 'OPTIONS', headers: {Origin: ORIGIN}}), ENV)
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), ORIGIN)
  const bad = await post(form(), {origin: 'https://evil.example'})
  assert.equal(bad.status, 403)
  assert.equal(bad.headers.get('Access-Control-Allow-Origin'), null)
  const none = await worker.fetch(new Request('https://x/inquiry', {method: 'POST', body: form()}), ENV)
  assert.equal(none.status, 403)
})

test('without the key: 503 not_configured and nothing is sent', async () => {
  stubResend()
  const r = await post(form(), {env: {...ENV, RESEND_API_KEY: ''}})
  assert.equal(r.status, 503)
  assert.deepEqual(await r.json(), {ok: false, code: 'not_configured'})
  assert.equal(sent.length, 0)
})

test('sends to the fixed recipient with reply-to, text, escaped HTML and base64 attachments', async () => {
  stubResend()
  const r = await post(form({text: 'Kommentar: <b>hei</b>\n\nÅpne skissen i 3D: https://ferro-ui.github.io/ferro-webside/?skisse=1a#byggskisse', to: 'evil@x.no'}, [['Skisse.pdf', PDF]]))
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), {ok: true, id: 'email_123'})
  assert.equal(sent.length, 1)
  const {url, init, body} = sent[0]
  assert.equal(url, 'https://api.resend.com/emails')
  assert.equal(init.headers.Authorization, 'Bearer re_test')
  assert.deepEqual(body.to, ['marian@ferrostal.no'])
  assert.equal(body.from, 'Ferro nettside <onboarding@resend.dev>')
  assert.equal(body.reply_to, 'kari@firma.no')
  assert.equal(body.subject, 'Forespørsel fra nettsiden – Lager')
  assert.match(body.text, /<b>hei<\/b>/)
  assert.match(body.html, /&lt;b&gt;hei&lt;\/b&gt;/)
  assert.match(body.html, /<a href="https:\/\/ferro-ui\.github\.io\/ferro-webside\/\?skisse=1a#byggskisse">/)
  assert.deepEqual(body.attachments, [{filename: 'Skisse.pdf', content: Buffer.from(PDF).toString('base64'), content_type: 'application/pdf'}])
})

test('validation: required name, valid e-mail, lengths, file type and content', async () => {
  stubResend()
  let r = await post(form({name: ' ', email: 'kari@'}))
  assert.equal(r.status, 422)
  let data = await r.json()
  assert.equal(data.code, 'validation')
  assert.deepEqual(Object.keys(data.errors).sort(), ['email', 'name'])
  r = await post(form({comment: 'x'.repeat(5001)}))
  assert.deepEqual(Object.keys((await r.json()).errors), ['comment'])
  r = await post(form({}, [['virus.exe', PDF]]))
  assert.match((await r.json()).errors.files, /virus\.exe/)
  r = await post(form({}, [['fake.pdf', new Uint8Array([1, 2, 3, 4, 5])]]))
  assert.match((await r.json()).errors.files, /fake\.pdf/)
  r = await post(form({}, Array.from({length: 7}, (_, i) => ['p' + i + '.pdf', PDF])))
  assert.match((await r.json()).errors.files, /Maks 6 filer/)
  r = await post(form({}, [['modell.ifc', new TextEncoder().encode('<html>')]]))
  assert.match((await r.json()).errors.files, /modell\.ifc/)
  r = await post(form({}, [['plan.dwg', new Uint8Array([65, 67, 49, 48])], ['bilde.png', new Uint8Array([0x89, 80, 78, 71, 13, 10])], ['modell.ifc', new TextEncoder().encode('ISO-10303-21;\nHEADER;')]]))
  assert.equal(r.status, 200)
  assert.equal(sent.length, 1)
})

test('honeypot: 200 ok without sending', async () => {
  stubResend()
  const r = await post(form({_honey: 'spam'}))
  assert.deepEqual(await r.json(), {ok: true})
  assert.equal(sent.length, 0)
})

test('too large by Content-Length is refused before reading the body', async () => {
  stubResend()
  const r = await worker.fetch(new Request('https://x/inquiry', {method: 'POST', body: 'x', headers: {Origin: ORIGIN, 'Content-Length': String(MAX_BODY + 1), 'Content-Type': 'multipart/form-data; boundary=x'}}), ENV)
  assert.equal(r.status, 413)
  assert.equal((await r.json()).code, 'too_large')
})

test('rate limit: the sixth inquiry from one IP within ten minutes gets 429', async () => {
  stubResend()
  for (let i = 0; i < 5; i++) assert.equal((await post(form(), {ip: '9.9.9.9'})).status, 200)
  const r = await post(form(), {ip: '9.9.9.9'})
  assert.equal(r.status, 429)
  assert.equal((await r.json()).code, 'rate_limited')
  assert.equal((await post(form(), {ip: '8.8.8.8'})).status, 200)
})

test('rate limit binding is respected when bound', async () => {
  stubResend()
  const r = await post(form(), {env: {...ENV, RATE_LIMITER: {limit: async () => ({success: false})}}})
  assert.equal(r.status, 429)
})

test('Resend errors: 502 send_failed without echoing the message', async () => {
  stubResend({status: 403, body: {name: 'validation_error', message: 'You can only send testing emails to your own email address (secret@x.no).'}})
  const r = await post(form())
  assert.equal(r.status, 502)
  const text = await r.text()
  assert.deepEqual(JSON.parse(text), {ok: false, code: 'send_failed'})
  assert.doesNotMatch(text, /secret/)
})

test('pure helpers', () => {
  assert.equal(safeFilename('../../etc/pa"ss\n.pdf'), 'pass.pdf')
  assert.equal(textToHtml('<x>').includes('&lt;x&gt;'), true)
  assert.equal(toBase64(new Uint8Array([104, 105])), 'aGk=')
})
