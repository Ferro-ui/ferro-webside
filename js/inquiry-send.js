// Sends inquiries from the sketch (step 3) and the Kontakt form to Ferro's inbox.
// The site is static, so the message goes through FormSubmit (formsubmit.co), a form
// relay without an account: it e-mails the fields to the recipient as JSON over AJAX.
// The recipient comes from content (contact.inquiryEmail, window.ferroContact).
// FormSubmit does not document file attachments over AJAX, so only text is sent.
const ferroInquiry = (() => {
  const RELAY = 'https://formsubmit.co/ajax/'
  const clean = value => String(value ?? '').trim()

  // Pure: the subject, the reply-to address, the fields in the order Ferro reads them,
  // and the same content as plain text (for the e-mail draft fallback).
  // input: {name, email, phone, company, place, comment, buildingType, size, summary, hints, files, test}
  function buildMessage(input) {
    const name = clean(input.name), email = clean(input.email)
    const topic = [clean(input.buildingType), clean(input.size)].filter(Boolean).join(' ')
    const subject = (input.test ? 'TEST fra nettsiden – kan slettes' : 'Forespørsel fra nettsiden') + (topic ? ' – ' + topic : '')
    const hints = (input.hints || []).map(clean).filter(Boolean)
    const files = (input.files || []).map(clean).filter(Boolean)
    const rows = [
      ['Navn', name], ['E-post', email], ['Telefon', clean(input.phone)], ['Firma', clean(input.company)],
      ['Byggested', clean(input.place)], ['Byggtype', clean(input.buildingType)], ['Kommentar', clean(input.comment)],
      ['Byggskisse', clean(input.summary)], ['Merknader i skissen', hints.join('\n')],
      ['Egne tegninger', files.length ? files.join('\n') + '\n(Filene følger ikke med automatisk. Kunden har dem i skisse-PDF-en.)' : ''],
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

  const recipient = () => (typeof window !== 'undefined' && (window.ferroContact?.inquiryEmail || window.ferroContact?.email)) || 'vegard@ferrostal.no'

  return {buildMessage, relayPayload, mailtoHref, send, recipient}
})()
