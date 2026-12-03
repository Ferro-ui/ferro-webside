// The Kontakt form sends the same way as the sketch (js/inquiry-send.js): first Ferro's
// own sender with the drawings (seconds), and if that is not set up or does not answer,
// FormSubmit. There drawings go as real attachments when the browser can do it and they
// fit FormSubmit's limit; otherwise, or when sending fails, the visitor gets an e-mail
// draft (.eml with the files, or mailto) instead. If only the attachment post fails, the
// text is sent alone.
const inquiry = document.querySelector('#inquiry');
const draft = document.querySelector('#draft');
const inquirySubmit = inquiry.querySelector('[data-inquiry-submit]');
const inquiryStatus = inquiry.querySelector('[data-inquiry-status]');
const inquirySent = inquiry.querySelector('[data-inquiry-sent]');
const ferroEmail = () => ferroInquiry.recipient();
// A link from a project page (kontakt/?bygg=Lagerhall) chooses that Byggtype, if the form has it.
try {
  const building = ferroInquiry.pickBuildingType(new URLSearchParams(location.search).get('bygg'), [...inquiry.elements.byggtype.options].map(option => option.value));
  if (building) inquiry.elements.byggtype.value = building;
} catch {}
document.querySelectorAll('[data-building]').forEach(link => {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    inquiry.elements.byggtype.value = link.dataset.building;
    inquiry.elements.byggtype.dispatchEvent(new Event('change',{bubbles:true}));
    draft.hidden = true;
  });
});
inquiry.addEventListener('input', event => {
  if (event.target.name) event.target.setCustomValidity('');
  draft.hidden = true;
  inquirySent.hidden = true;
});
function inquiryMessage(extra = {}) {
  const fields = new FormData(inquiry);
  return ferroInquiry.buildMessage({
    name: fields.get('navn'), email: fields.get('epost'), phone: fields.get('telefon'), company: fields.get('firma'),
    place: fields.get('sted'), comment: fields.get('melding'), buildingType: fields.get('byggtype'),
    test: window.ferroInquiryTest === true, ...extra,
  });
}
function showDraft(message, reason) {
  const filenames = inquiryDrawings.names();
  const text = message.text + (filenames.length ? '\n\nVedlagte tegninger:\n' + filenames.join('\n') : '');
  draft.querySelector('textarea').value = text;
  document.querySelector('#compose').href = ferroInquiry.mailtoHref(ferroEmail(), {...message, text});
  document.querySelector('#compose').hidden = filenames.length > 0;
  document.querySelector('#download-email').hidden = !filenames.length;
  draft.querySelector('[data-drawing-error]').textContent = '';
  draft.querySelector('h3').textContent = reason ? 'Vi fikk ikke sendt meldingen' : 'E-postutkastet er klart';
  draft.querySelector('[data-draft-instructions]').textContent = (reason === 'timeout' ? 'Tjenesten som sender skjemaet, svarte ikke i tide. Meldingen kan likevel ha kommet fram. ' : '') + (reason ? 'Vi har tatt vare på det du skrev. ' : '') + (filenames.length
    ? 'Skjemaet kan ikke sende tegninger. Last ned utkastet med tegningene, åpne det i e-postprogrammet og send det til Ferro. Bruker du nettpost, kan du kopiere teksten og legge ved filene i en e-post til ' + ferroEmail() + '.'
    : 'Åpne utkastet og send det. Du kan også kopiere teksten og sende den til ' + ferroEmail() + '.');
  draft.hidden = false;
  draft.querySelector('h3').focus();
}
// Errors from Ferro's sender (422) on the fields they belong to; the rest in the status line.
function showEndpointErrors(errors) {
  const map = {name: 'navn', email: 'epost', phone: 'telefon', company: 'firma', place: 'sted', comment: 'melding'};
  const rest = [];
  let first = null;
  for (const [key, text] of Object.entries(errors)) {
    const field = map[key] && inquiry.elements[map[key]];
    if (field) { field.setCustomValidity(text); first ||= field; } else rest.push(text);
  }
  inquiryStatus.textContent = rest.join(' ') || (first ? '' : 'Noe i skjemaet stemmer ikke. Se over og prøv igjen.');
  first?.reportValidity();
}
inquiry.addEventListener('submit', async event => {
  event.preventDefault();
  if (inquirySubmit.disabled) return;
  for (const field of inquiry.querySelectorAll('[required]')) {
    if (!field.value.trim()) {
      field.setCustomValidity('Fyll ut dette feltet.');
      field.reportValidity();
      return;
    }
    if (!field.checkValidity()) { field.reportValidity(); return; }
  }
  const message = inquiryMessage();
  const drawings = inquiryDrawings.selected();
  draft.hidden = true;
  inquirySent.hidden = true;
  const endpoint = ferroInquiry.endpoint();
  const canAttach = drawings.length > 0 && ferroInquiry.canAttach() && ferroInquiry.filesSize(drawings) <= ferroInquiry.FILE_LIMIT;
  const endpointFits = drawings.length <= 6 && ferroInquiry.filesSize(drawings) <= ferroInquiry.ENDPOINT_FILE_LIMIT;
  if (drawings.length && !canAttach && !(endpoint && endpointFits)) { showDraft(message, ''); return; }
  const sentNote = inquirySent.querySelector('[data-sent-note]');
  const done = (note = '') => {
    inquirySent.querySelector('[data-sent-email]').textContent = message.replyTo;
    sentNote.textContent = note;
    sentNote.hidden = !note;
    inquirySent.hidden = false;
    inquirySent.querySelector('h3').focus();
  };
  if (inquiry.elements._honey.value) { done(); return; }
  const label = inquirySubmit.innerHTML;
  inquirySubmit.disabled = true;
  inquirySubmit.textContent = 'Sender …';
  const slowText = drawings.length ? 'Sender meldingen med tegningene til Ferro. Det kan ta et par minutter …' : 'Sender meldingen til Ferro. Det kan ta opptil ett minutt …';
  inquiryStatus.textContent = endpoint ? 'Sender meldingen til Ferro …' : slowText;
  const names = drawings.map(file => file.name);
  const restore = () => { inquirySubmit.disabled = false; inquirySubmit.innerHTML = label; };
  let result = {ok: false};
  if (endpoint) {
    const withFiles = names.length ? inquiryMessage({files: names, filesNote: '(Filene er lagt ved denne e-posten.)'}) : message;
    result = await ferroInquiry.sendViaEndpoint(endpoint, withFiles, drawings.map(file => ({blob: file, name: file.name})));
    if (result.ok) { restore(); inquiryStatus.textContent = ''; done(); return; }
    if (!result.fallback) {
      restore();
      if (result.reason === 'rate-limited') { inquiryStatus.textContent = ferroInquiry.RATE_LIMITED_TEXT; return; }
      showEndpointErrors(result.errors || {});
      return;
    }
    if (drawings.length && !canAttach) { restore(); inquiryStatus.textContent = ''; showDraft(message, ''); return; }
    inquiryStatus.textContent = slowText;
  }
  if (canAttach) {
    const withFiles = inquiryMessage({files: names, filesNote: '(Filene er lagt ved denne e-posten.)'});
    result = await ferroInquiry.sendWithFiles(ferroEmail(), withFiles, drawings.map(file => ({blob: file, name: file.name})), {url: location.href});
    if (result.ok) { inquirySubmit.disabled = false; inquirySubmit.innerHTML = label; inquiryStatus.textContent = ''; done(); return; }
    inquiryStatus.textContent = 'Fikk ikke sendt tegningene. Sender meldingen uten vedlegg …';
  }
  const textOnly = names.length ? inquiryMessage({files: names, filesNote: '(Filene kom ikke med. Kunden er bedt om å sende dem på e-post.)'}) : message;
  result = await ferroInquiry.send(ferroEmail(), textOnly, {url: location.href});
  inquirySubmit.disabled = false;
  inquirySubmit.innerHTML = label;
  inquiryStatus.textContent = '';
  if (result.ok) done(names.length ? 'Meldingen ble sendt uten tegningene. Send dem gjerne på e-post til ' + ferroEmail() + '.' : '');
  else showDraft(message, result.reason);
});

document.querySelector('#download-email').onclick=async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try {
    const email=await inquiryDrawings.email(draft.querySelector('textarea').value,ferroEmail());
    if(draft.hidden) return;
    const url=URL.createObjectURL(email);
    const link=document.createElement('a');link.href=url;link.download='Ferro-foresporsel.eml';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  } catch {
    draft.querySelector('[data-drawing-error]').textContent='En fil kunne ikke leses. Velg tegningen på nytt og lag et nytt utkast.';
  } finally {button.disabled=false;}
};
