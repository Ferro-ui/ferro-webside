// Ferro inquiry sender: a Cloudflare Worker that takes the website's inquiry form
// (multipart/form-data, with optional PDF/drawings) and sends it as one e-mail through
// Resend. The recipient is fixed here (env.MAIL_TO), never taken from the request.
//
// Routes:  GET /health   -> {ok:true, configured}
//          POST /inquiry -> {ok:true, id} | {ok:false, code, errors?}
// Codes:   not_configured 503, validation 422, too_large 413, length_required 411,
//          rate_limited 429, send_failed 502, forbidden_origin 403, not_found 404.

const RESEND_URL = 'https://api.resend.com/emails'
const DEFAULT_FROM = 'Ferro nettside <onboarding@resend.dev>'
const DEFAULT_SUBJECT = 'Forespørsel fra nettsiden'
export const MAX_FILES = 6
export const MAX_FILES_BYTES = 15 * 1024 * 1024
export const MAX_BODY = MAX_FILES_BYTES + 512 * 1024 // the text fields and multipart framing need a little room
const RATE = {limit: 5, windowMs: 10 * 60 * 1000}
const EMAIL = /^[^\s@<>"]+@[^\s@<>".]+(\.[^\s@<>".]+)*\.[a-z]{2,}$/i

// Field -> max length. name and email are required.
export const FIELDS = {name: 200, email: 254, phone: 40, company: 200, place: 200, comment: 5000, subject: 300, text: 60000, link: 8000}

// Allowed attachments by extension, with a magic-byte check where the format has one.
const TYPES = {
  pdf: {type: 'application/pdf', magic: b => ascii(b, 0, 5) === '%PDF-'},
  png: {type: 'image/png', magic: b => b[0] === 0x89 && ascii(b, 1, 4) === 'PNG'},
  jpg: {type: 'image/jpeg', magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff},
  jpeg: {type: 'image/jpeg', magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff},
  webp: {type: 'image/webp', magic: b => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP'},
  dxf: {type: 'application/dxf'},
  dwg: {type: 'application/acad'},
  // The website's drawing picker also takes IFC models (STEP text files).
  ifc: {type: 'application/x-step', magic: b => ascii(b, 0, 12) === 'ISO-10303-21'},
}
const ascii = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to))

const MESSAGES = {
  required: 'Fyll ut feltet.',
  email: 'E-postadressen ser ikke riktig ut. Eksempel: navn@firma.no',
  max: n => `Maks ${n} tegn.`,
  count: `Maks ${MAX_FILES} filer.`,
  size: 'Vedleggene er større enn 15 MB til sammen.',
  type: name => `${name}: bare PDF, PNG, JPG, WebP, DXF, DWG og IFC kan sendes.`,
  content: name => `${name}: filen ser ikke ut til å være det filnavnet sier.`,
}

// Best-effort per-IP limit inside one isolate. The RATE_LIMITER binding (if bound) adds
// a limit that Cloudflare shares across requests in the same location.
const hits = new Map()
export function rateLimited(ip, now = Date.now()) {
  const recent = (hits.get(ip) || []).filter(t => now - t < RATE.windowMs)
  if (hits.size > 5000) hits.clear()
  if (recent.length >= RATE.limit) { hits.set(ip, recent); return true }
  recent.push(now)
  hits.set(ip, recent)
  return false
}
export const resetRateLimit = () => hits.clear()

const allowedOrigins = env => String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean)

function corsHeaders(origin) {
  return origin ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  } : {Vary: 'Origin'}
}

const json = (status, body, origin, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders(origin), ...extra},
})

export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]))
const oneLine = s => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim()

// Pure: plain text to a simple, escaped HTML body; https links become clickable.
export function textToHtml(text) {
  const body = escapeHtml(text).replace(/https?:\/\/[^\s<>"']+/g, url => `<a href="${url}">${url}</a>`)
  return '<!doctype html><html><body><div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;white-space:pre-wrap;color:#111">' +
    body + '</div></body></html>'
}

// Pure: the plain text when the site did not send one.
export function fallbackText(f) {
  return [['Navn', f.name], ['E-post', f.email], ['Telefon', f.phone], ['Firma', f.company], ['Byggested', f.place],
    ['Kommentar', f.comment], ['Åpne skissen i 3D', f.link]]
    .filter(([, v]) => v).map(([k, v]) => v.includes('\n') ? k + ':\n' + v : k + ': ' + v).join('\n\n')
}

export const safeFilename = name => String(name || 'vedlegg').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"]/g, '').trim().slice(-150) || 'vedlegg'
const extension = name => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase()

// Validates the parsed form. Returns {fields, files, errors}; errors is {} when all is fine.
export async function validate(form) {
  const fields = {}, errors = {}
  for (const [key, max] of Object.entries(FIELDS)) {
    const value = form.get(key)
    fields[key] = typeof value === 'string' ? value.trim() : ''
    if (fields[key].length > max) errors[key] = MESSAGES.max(max)
  }
  if (!fields.name) errors.name = MESSAGES.required
  if (!fields.email) errors.email = MESSAGES.required
  else if (!errors.email && !EMAIL.test(fields.email)) errors.email = MESSAGES.email
  const files = []
  for (const [key, value] of form.entries()) {
    if (!/^attachment\d*$/.test(key) || typeof value === 'string') continue
    if (!value.size) continue
    files.push(value)
  }
  const fileErrors = []
  if (files.length > MAX_FILES) fileErrors.push(MESSAGES.count)
  if (files.reduce((n, f) => n + f.size, 0) > MAX_FILES_BYTES) fileErrors.push(MESSAGES.size)
  const out = []
  if (!fileErrors.length) {
    for (const file of files) {
      const filename = safeFilename(file.name)
      const kind = TYPES[extension(filename)]
      if (!kind) { fileErrors.push(MESSAGES.type(filename)); continue }
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (kind.magic && !kind.magic(bytes)) { fileErrors.push(MESSAGES.content(filename)); continue }
      out.push({filename, type: kind.type, bytes})
    }
  }
  if (fileErrors.length) errors.files = fileErrors.join(' ')
  return {fields, files: out, errors}
}

export function toBase64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64()
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

// Pure: the JSON body for Resend's POST /emails.
export function resendPayload(env, fields, files) {
  const text = fields.text || fallbackText(fields)
  return {
    from: env.MAIL_FROM || DEFAULT_FROM,
    to: String(env.MAIL_TO).split(',').map(s => s.trim()).filter(Boolean),
    reply_to: fields.email,
    subject: oneLine(fields.subject) || DEFAULT_SUBJECT,
    text,
    html: textToHtml(text),
    ...(files.length ? {attachments: files.map(f => ({filename: f.filename, content: toBase64(f.bytes), content_type: f.type}))} : {}),
  }
}

async function handleInquiry(request, env, origin) {
  if (!env.RESEND_API_KEY || !env.MAIL_TO) return json(503, {ok: false, code: 'not_configured'}, origin)
  const length = request.headers.get('Content-Length')
  if (length === null) return json(411, {ok: false, code: 'length_required'}, origin)
  if (!(Number(length) <= MAX_BODY)) return json(413, {ok: false, code: 'too_large', errors: {files: MESSAGES.size}}, origin)
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  if (!/^multipart\/form-data/i.test(request.headers.get('Content-Type') || '')) return json(422, {ok: false, code: 'validation', errors: {form: 'Feil format.'}}, origin)
  let form
  try { form = await request.formData() } catch { return json(422, {ok: false, code: 'validation', errors: {form: 'Feil format.'}}, origin) }
  // Bots fill the hidden field: they get the same answer as a person, and nothing is sent.
  const honey = form.get('_honey')
  if (typeof honey === 'string' && honey.trim()) return json(200, {ok: true}, origin)
  const {fields, files, errors} = await validate(form)
  if (Object.keys(errors).length) return json(422, {ok: false, code: 'validation', errors}, origin)
  let limited = rateLimited(ip)
  if (!limited && env.RATE_LIMITER?.limit) {
    try { limited = !(await env.RATE_LIMITER.limit({key: ip})).success } catch {}
  }
  if (limited) return json(429, {ok: false, code: 'rate_limited'}, origin, {'Retry-After': '600'})
  let response, data
  try {
    response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json'},
      body: JSON.stringify(resendPayload(env, fields, files)),
    })
    data = await response.json().catch(() => ({}))
  } catch (error) {
    console.error('resend: network error', String(error))
    return json(502, {ok: false, code: 'send_failed'}, origin)
  }
  if (!response.ok || !data.id) {
    console.error('resend: failed', response.status, data?.name || '', data?.message || '')
    return json(502, {ok: false, code: 'send_failed'}, origin)
  }
  return json(200, {ok: true, id: data.id}, origin)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const requestOrigin = (request.headers.get('Origin') || '').replace(/\/$/, '')
    const origin = requestOrigin && allowedOrigins(env).includes(requestOrigin) ? requestOrigin : ''
    const path = url.pathname.replace(/\/+$/, '') || '/'
    if (path === '/health' && request.method === 'GET') {
      return json(200, {ok: true, configured: Boolean(env.RESEND_API_KEY && env.MAIL_TO)}, origin)
    }
    if (path !== '/inquiry') return json(404, {ok: false, code: 'not_found'}, origin)
    if (!origin) return json(403, {ok: false, code: 'forbidden_origin'}, '')
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: corsHeaders(origin)})
    if (request.method !== 'POST') return json(405, {ok: false, code: 'method_not_allowed'}, origin, {Allow: 'POST, OPTIONS'})
    return handleInquiry(request, env, origin)
  },
}
