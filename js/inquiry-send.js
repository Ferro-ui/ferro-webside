// Sends inquiries from the sketch (step 3) and the Kontakt form to Ferro's inbox.
// First choice: Ferro's own sender (a Cloudflare Worker that sends through Resend, see
// worker/), when content sets contact.inquiryEndpoint (window.ferroContact). It answers in
// seconds and the recipient is fixed in the Worker. When it is not set up yet (503
// not_configured), unreachable or failing (5xx), the callers fall through to FormSubmit
// (formsubmit.co), a form relay without an account, with the recipient from content
// (contact.inquiryEmail). Ways to send:
// - sendViaEndpoint: multipart fetch to the Worker, files included (15 MB, 6 files).
// - sendWithFiles: a normal multipart form post (the only FormSubmit endpoint that carries
//   files, 10 MB in total) into a hidden iframe. FormSubmit then redirects the iframe to
//   sent.html on this site (_next), which tells this page by postMessage. No message in
//   time (error or captcha page, which a cross-origin iframe cannot read) counts as failed.
// - send: JSON over AJAX, text only. The fallback, and the path when there are no files.
const ferroInquiry = (() => {
  const RELAY = 'https://formsubmit.co/ajax/'
  const FORM = 'https://formsubmit.co/'
  const FILE_LIMIT = 9.5 * 1024 * 1024 // FormSubmit allows 10 MB of files; the text fields need a little room
  const ATTACH_TIMEOUT = 120000 // live posts with a PDF took 58–66 s to come back
  const ENDPOINT_TIMEOUT = 25000
  const ENDPOINT_FILE_LIMIT = 14.5 * 1024 * 1024 // the Worker takes 15 MB of files in total
  const ENDPOINT_MAX_FILES = 6
  const clean = value => String(value ?? '').trim()

  // Pure: the subject, the reply-to address, the fields in the order Ferro reads them,
  // and the same content as plain text (for the e-mail draft fallback).
  // input: {name, email, phone, company, place, comment, buildingType, size, summary, hints, files, link, attached, filesNote, test}
  // attached: the drawings travel inside the attached sketch PDF. filesNote replaces the note under the file names.
  function buildMessage(input) {
    const name = clean(input.name), email = clean(input.email)
    const topic = [clean(input.buildingType), clean(input.size)].filter(Boolean).join(' ')
    const subject = (input.test ? 'TEST fra nettsiden – kan slettes' : 'Forespørsel fra nettsiden') + (topic ? ' – ' + topic : '')
    const hints = (input.hints || []).map(clean).filter(Boolean)
    const files = (input.files || []).map(clean).filter(Boolean)
    const rows = [
      ['Navn', name], ['E-post', email], ['Telefon', clean(input.phone)], ['Firma', clean(input.company)],
      ['Byggested', clean(input.place)], ['Byggtype', clean(input.buildingType)], ['Kommentar', clean(input.comment)],
      ['Åpne skissen i 3D', clean(input.link)],
      ['Byggskisse', clean(input.summary)], ['Merknader i skissen', hints.join('\n')],
      ['Egne tegninger', files.length ? files.join('\n') + '\n' + (input.filesNote || (input.attached
        ? '(Filene ligger som vedlegg inne i den vedlagte skisse-PDF-en.)'
        : '(Filene følger ikke med automatisk. Kunden har dem i skisse-PDF-en.)')) : ''],
    ].filter(([, value]) => value)
    const fields = Object.fromEntries(rows)
    const text = rows.map(([label, value]) => value.includes('\n') ? label + ':\n' + value : label + ': ' + value).join('\n\n')
    return {subject, replyTo: email, fields, text}
  }

  // Pure: the JSON body FormSubmit expects. Underscore keys are its settings.
  function relayPayload(message, extra = {}) {
    return {
      _subject: message.subject,
      _replyto: message.replyTo,
      _template: 'table',
      _captcha: 'false',
      _honey: extra.honey || '',
      ...(extra.url ? {_url: extra.url} : {}),
      ...message.fields,
    }
  }

  const mailtoHref = (recipient, message) =>
    'mailto:' + recipient + '?subject=' + encodeURIComponent(message.subject) + '&body=' + encodeURIComponent(message.text)

  // Resolves {ok:true} or {ok:false, reason}. Never throws, so callers can fall back.
  async function send(recipient, message, extra = {}) {
    if (!recipient) return {ok: false, reason: 'no-recipient'}
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    // FormSubmit can take close to a minute to answer, so the limit is generous.
    let timedOut = false
    const timer = controller && setTimeout(() => { timedOut = true; controller.abort() }, 75000)
    try {
      const response = await fetch(RELAY + encodeURIComponent(recipient), {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify(relayPayload(message, extra)),
        signal: controller?.signal,
      })
      const data = await response.json().catch(() => ({}))
      // FormSubmit answers {"success":"true"|"false","message":"..."}; before the
      // recipient confirms the activation e-mail it answers success "false".
      if (response.ok && String(data.success) === 'true') return {ok: true, data}
      return {ok: false, reason: 'service', data, status: response.status}
    } catch (error) {
      return {ok: false, reason: timedOut ? 'timeout' : 'network', error: String(error)}
    } finally { if (timer) clearTimeout(timer) }
  }

  // Can this browser put a generated file into a file input? (DataTransfer: Chrome 60+,
  // Firefox 62+, Safari 14.1+.) Without it there is no way to post a file from script.
  function canAttach() {
    try {
      const input = document.createElement('input')
      input.type = 'file'
      const transfer = new DataTransfer()
      transfer.items.add(new File(['x'], 'x.txt', {type: 'text/plain'}))
      input.files = transfer.files
      return input.files.length === 1
    } catch { return false }
  }
  const filesSize = files => files.reduce((n, file) => n + file.size, 0)

  // Pure: the hidden fields of the multipart post. _next brings the iframe back to this site.
  function formFields(message, extra = {}) {
    return {...relayPayload(message, extra), _next: extra.next}
  }

  // Resolves {ok:true} or {ok:false, reason: 'unsupported'|'too-large'|'timeout'}. Never throws.
  // files: [{blob, name}] (File or Blob). Each file gets its own input: attachment, attachment2, …
  function sendWithFiles(recipient, message, files, extra = {}) {
    if (!recipient) return Promise.resolve({ok: false, reason: 'no-recipient'})
    if (!canAttach()) return Promise.resolve({ok: false, reason: 'unsupported'})
    if (filesSize(files.map(f => f.blob)) > FILE_LIMIT) return Promise.resolve({ok: false, reason: 'too-large'})
    // sent.html sits at the root of the site; <html data-base> holds its path.
    const next = extra.next || new URL((document.documentElement.getAttribute('data-base') || '') + 'sent.html', location.href).href
    const id = 'ferro-send-' + Date.now() + '-' + Math.random().toString(36).slice(2)
    const frame = document.createElement('iframe')
    frame.name = id
    frame.title = 'Sending'
    frame.tabIndex = -1
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:absolute;width:1px;height:1px;border:0;left:-9999px;top:0;visibility:hidden'
    const form = document.createElement('form')
    form.method = 'POST'
    form.enctype = 'multipart/form-data'
    form.acceptCharset = 'UTF-8'
    form.action = FORM + encodeURIComponent(recipient)
    form.target = id
    form.hidden = true
    for (const [name, value] of Object.entries(formFields(message, {...extra, next}))) {
      const input = document.createElement(String(value).includes('\n') ? 'textarea' : 'input')
      input.name = name
      input.value = value
      form.append(input)
    }
    files.forEach(({blob, name}, i) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.name = i ? 'attachment' + (i + 1) : 'attachment'
      const transfer = new DataTransfer()
      transfer.items.add(blob instanceof File && blob.name === name ? blob : new File([blob], name, {type: blob.type || 'application/octet-stream'}))
      input.files = transfer.files
      form.append(input)
    })
    return new Promise(resolve => {
      let timer
      const finish = result => {
        clearTimeout(timer)
        window.removeEventListener('message', onMessage)
        // Removing the frame at once would cancel a post that is still uploading.
        setTimeout(() => { frame.remove(); form.remove() }, result.ok ? 0 : 1000)
        resolve(result)
      }
      const onMessage = event => {
        if (event.origin === location.origin && event.source === frame.contentWindow && event.data?.ferroSent === true) finish({ok: true})
      }
      window.addEventListener('message', onMessage)
      timer = setTimeout(() => finish({ok: false, reason: 'timeout'}), extra.timeout ?? window.ferroAttachTimeout ?? ATTACH_TIMEOUT)
      document.body.append(frame, form)
      form.submit()
    })
  }

  // Pure: the form fields the Worker reads, taken from a buildMessage() result.
  function endpointFields(message, extra = {}) {
    const f = message.fields || {}
    return {
      name: f.Navn || '', email: message.replyTo || '', phone: f.Telefon || '', company: f.Firma || '',
      place: f.Byggested || '', comment: f.Kommentar || '', link: f['Åpne skissen i 3D'] || '',
      subject: message.subject, text: message.text, _honey: extra.honey || '',
    }
  }

  // Pure: what the callers do with the Worker's answer.
  // {ok:true} | {ok:false, reason:'validation', errors} | {ok:false, reason:'rate-limited'}
  // | {ok:false, reason, fallback:true} (not set up, unreachable, server error: try FormSubmit).
  function endpointOutcome(status, data) {
    data = data || {}
    if (status >= 200 && status < 300 && data.ok === true) return {ok: true, id: data.id}
    if (status === 422 || status === 413 || data.code === 'validation' || data.code === 'too_large') return {ok: false, reason: 'validation', errors: data.errors || {}}
    if (status === 429 || data.code === 'rate_limited') return {ok: false, reason: 'rate-limited'}
    return {ok: false, reason: data.code === 'not_configured' ? 'not-configured' : 'service', status, fallback: true}
  }

  // Resolves like endpointOutcome. Never throws. files: [{blob, name}].
  async function sendViaEndpoint(endpoint, message, files = [], extra = {}) {
    if (!endpoint) return {ok: false, reason: 'no-endpoint', fallback: true}
    if (files.length > ENDPOINT_MAX_FILES || filesSize(files.map(f => f.blob)) > ENDPOINT_FILE_LIMIT) return {ok: false, reason: 'too-large', fallback: true}
    const body = new FormData()
    for (const [name, value] of Object.entries(endpointFields(message, extra))) body.append(name, value)
    files.forEach(({blob, name}, i) => body.append(i ? 'attachment' + (i + 1) : 'attachment', blob, name))
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    let timedOut = false
    const timer = controller && setTimeout(() => { timedOut = true; controller.abort() }, extra.timeout ?? ENDPOINT_TIMEOUT)
    try {
      const response = await fetch(endpoint, {method: 'POST', body, headers: {Accept: 'application/json'}, signal: controller?.signal})
      const data = await response.json().catch(() => ({}))
      return endpointOutcome(response.status, data)
    } catch (error) {
      return {ok: false, reason: timedOut ? 'timeout' : 'network', fallback: true}
    } finally { if (timer) clearTimeout(timer) }
  }

  // The Byggtype a project page asks for (kontakt/?bygg=…): the form option with that value, or ''
  // when the form has no such option. options: the values of the select's options.
  function pickBuildingType(wanted, options) {
    const value = String(wanted ?? '').trim().toLocaleLowerCase('nb')
    if (!value) return ''
    return Array.from(options || []).find(option => option && String(option).trim().toLocaleLowerCase('nb') === value) || ''
  }

  const endpoint = () => (typeof window !== 'undefined' && window.ferroContact?.inquiryEndpoint) || ''
  const RATE_LIMITED_TEXT = 'Du har sendt flere forespørsler på kort tid. Prøv igjen om noen minutter.'

  const recipient = () => (typeof window !== 'undefined' && (window.ferroContact?.inquiryEmail || window.ferroContact?.email)) || 'vegard@ferrostal.no'

  return {buildMessage, relayPayload, formFields, mailtoHref, send, sendWithFiles, canAttach, filesSize, FILE_LIMIT, recipient,
    endpointFields, endpointOutcome, sendViaEndpoint, endpoint, ENDPOINT_FILE_LIMIT, RATE_LIMITED_TEXT, pickBuildingType}
})()
