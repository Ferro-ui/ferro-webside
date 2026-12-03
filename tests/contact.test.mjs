import test from 'node:test'
import assert from 'node:assert/strict'
import {renderPage, fillContact} from '../lib/render.mjs'
import {read, loadSeed, screen} from './helpers.mjs'

const template = read('index.html')
const seed = loadSeed()
const render = (content, type) => renderPage(template, content, {type})

test('fillContact updates every [data-contact] spot', () => {
  const out = fillContact('<a href="tel:+4711111111" data-contact="phone" data-prefix="Ring ">Ring 111</a><span data-contact="orgNr" data-prefix="Org.nr. ">x</span><a href="mailto:a@b.no" data-contact="email">a@b.no</a>',
    {phone: '22 33 44 55', orgNr: '123 456 789', email: 'post@ferro.no'})
  assert.equal(out, '<a href="tel:+4722334455" data-contact="phone" data-prefix="Ring ">Ring 22 33 44 55</a><span data-contact="orgNr" data-prefix="Org.nr. ">Org.nr. 123 456 789</span><a href="mailto:post@ferro.no" data-contact="email">post@ferro.no</a>')
})

test('changing the contact fields reaches menu, footer, bands, Kontakt and the form', () => {
  const site = structuredClone(seed.site)
  Object.assign(site.contact, {phone: '22 33 44 55', email: 'post@ferro.no', inquiryEmail: 'tilbud@ferro.no', address: 'Storgata 1, 3830 Ulefoss', orgNr: '111 222 333',
    facebookUrl: 'https://facebook.com/ferro', brochureUrl: 'https://brosjyre.test/', privacyUrl: 'https://personvern.test/'})
  const html = render({...seed, site}, 'home'), kontakt = render({...seed, site}, 'contact')
  for (const page of [html, kontakt, render({...seed, site}, 'list')]) assert.doesNotMatch(page.replace(/<script>[\s\S]*?<\/script>/g, ''), /958 37 123|4795837123|vegard@ferrostal\.no/)
  assert.equal((html.match(/data-contact="phone" data-prefix="Ring ">Ring 22 33 44 55</g) || []).length, 3)
  assert.match(html, /<a class="h26-header-call" href="tel:\+4722334455" data-contact-icon="phone" data-prefix="Ring Ferro, " aria-label="Ring Ferro, 22 33 44 55">/)
  assert.match(screen(kontakt, 'kontakt'), /<div class="h26-contact-quick"><a class="h26-button h26-button-outline" href="tel:\+4722334455">Ring 22 33 44 55<\/a><a class="h26-button h26-button-outline" href="mailto:post@ferro\.no">Send e-post<\/a><\/div>/)
  assert.match(html, /<a class="site-footer__link" href="mailto:post@ferro\.no" data-contact="email">post@ferro\.no<\/a>/)
  assert.match(html, /data-contact="orgNr" data-prefix="Org\.nr\. ">Org\.nr\. 111 222 333</)
  assert.match(html, /href="https:\/\/facebook\.com\/ferro" target="_blank" rel="noopener" data-contact="facebook">Følg oss på Facebook/)
  assert.match(screen(kontakt, 'kontakt'), /query=Storgata\+1\+3830\+Ulefoss/)
  assert.match(screen(kontakt, 'kontakt'), /sende den til tilbud@ferro\.no\./)
  assert.match(screen(kontakt, 'kontakt'), /henvendelsen\. <a href="https:\/\/personvern\.test\/">/)
  assert.match(kontakt, /window\.ferroContact=\{"email":"post@ferro\.no","inquiryEmail":"tilbud@ferro\.no","phone":"22 33 44 55"/)
  assert.match(screen(render({...seed, site}, 'about'), 'omoss'), /href="tel:\+4722334455">Ring 22 33 44 55</)
})

test('inquiries go to contact.inquiryEmail, falling back to the public e-mail', () => {
  const site = structuredClone(seed.site)
  assert.equal(site.contact.inquiryEmail, 'marian@ferrostal.no')
  assert.match(render({...seed, site}, 'contact'), /window\.ferroContact=\{[^}]*"inquiryEmail":"marian@ferrostal\.no"/)
  delete site.contact.inquiryEmail
  assert.match(render({...seed, site}, 'sketch'), /window\.ferroContact=\{[^}]*"inquiryEmail":"vegard@ferrostal\.no"/)
})

test('contact.inquiryEndpoint reaches window.ferroContact, empty when not set', () => {
  const site = structuredClone(seed.site)
  assert.match(render({...seed, site}, 'contact'), /window\.ferroContact=\{[^}]*"inquiryEndpoint":"https:\/\/ferro-inquiry\.example\.workers\.dev\/inquiry"/)
  delete site.contact.inquiryEndpoint
  assert.match(render({...seed, site}, 'contact'), /window\.ferroContact=\{[^}]*"inquiryEndpoint":""/)
})

test('the privacy lines near the send buttons name no particular service', () => {
  const html = render(seed, 'sketch')
  assert.match(html, /<p class="send-privacy">Skissen og kontaktopplysningene går via en e-posttjeneste til Ferros e-post\./)
  assert.match(screen(render(seed, 'contact'), 'kontakt'), /<p class="form-privacy">Meldingen går via en e-posttjeneste til Ferros e-post\./)
  assert.doesNotMatch(html, /via tjenesten FormSubmit/)
})
