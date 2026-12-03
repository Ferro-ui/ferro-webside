import test from 'node:test'
import assert from 'node:assert/strict'
import {renderPage} from '../lib/render.mjs'
import {validateSite} from '../lib/schema.mjs'
import {publishedProjects} from '../lib/content.mjs'
import {read, readJson, loadSeed, normalise} from './helpers.mjs'

const template = read('index.html')
const seed = loadSeed()
const render = (site, page = {type: 'home'}) => renderPage(template, {site, projects: seed.projects}, page)
const withHome = patch => ({...seed.site, home: {...seed.site.home, ...patch}})
const withSettings = patch => ({...seed.site, settings: {...seed.site.settings, ...patch}})
const quotesOf = html => normalise(html.match(/<section class="h26-build-section"><div class="h26-section h26-shell"><div class="h26-section-head"><h2>[^<]*<\/h2><\/div><div class="voice-grid">[\s\S]*?<\/section>/)?.[0] || '')
const footerOf = html => normalise(html.match(/<footer[\s\S]*?<\/footer>/)[0])

test('the quotes and the footer text from content give exactly the HTML the template had', () => {
  assert.ok(seed.site.home.quotes.items.length === 3)
  const before = {...seed.site, home: {...seed.site.home}, settings: {...seed.site.settings}}
  delete before.home.quotes
  delete before.settings.footerText
  for (const page of [{type: 'home'}, {type: 'about'}, {type: 'project', slug: 'skiensvegen-740'}]) assert.equal(render(seed.site, page), render(before, page))
  // The live content has the same texts as the frozen copy.
  const site = readJson('content/site.json')
  assert.deepEqual(site.home.quotes, seed.site.home.quotes)
  assert.equal(site.settings.footerText, seed.site.settings.footerText)
})

test('the quotes follow the content: order, a quote without a project link, escaping', () => {
  const items = [...seed.site.home.quotes.items].reverse()
  items.push({text: 'Bra <b>jobb</b> & "takk"', name: 'Ola <Nordmann>', org: ''})
  const html = render(withHome({quotes: {heading: 'Hva kundene sier', items}}))
  const q = quotesOf(html)
  assert.match(q, /<h2>Hva kundene sier<\/h2>/)
  assert.ok(q.indexOf('Einar Forberg') < q.indexOf('Reidar Brauti'))
  assert.match(q, /<figure><blockquote>«Bra &lt;b&gt;jobb&lt;\/b&gt; &amp; &quot;takk&quot;»<\/blockquote><figcaption>Ola &lt;Nordmann&gt;<\/figcaption><\/figure>/)
  assert.match(q, /<a href="\/ferro-webside\/prosjekter\/skiensvegen-740\/">Reidar Brauti · NTT AS<\/a>/)
  // No quotes: no section.
  assert.equal(quotesOf(render(withHome({quotes: {heading: 'Kundene våre', items: []}}))), '')
})

test('the footer text can be changed or removed on every page', () => {
  const changed = render(withSettings({footerText: 'Stål & bygg <alltid>'}), {type: 'contact'})
  assert.match(footerOf(changed), /<p class="site-footer__text">Stål &amp; bygg &lt;alltid&gt;<\/p>/)
  assert.doesNotMatch(footerOf(render(withSettings({footerText: ''}))), /site-footer__text/)
})

test('quotes and the footer text are checked like other content', () => {
  const live = publishedProjects(seed.projects).map(p => p.slug)
  const errors = site => validateSite(site, {projects: live})
  assert.deepEqual(errors(seed.site), [])
  const bad = withHome({quotes: {heading: '', items: [{text: '', name: 'A', project: 'finnes-ikke'}]}})
  const paths = errors(bad).map(e => e.path.join('.'))
  assert.ok(paths.includes('home.quotes.heading'))
  assert.ok(paths.includes('home.quotes.items.0.text'))
  assert.ok(paths.includes('home.quotes.items.0.project'))
  assert.ok(errors(withSettings({footerText: 'x'.repeat(121)})).some(e => e.path.join('.') === 'settings.footerText'))
  assert.ok(errors({...seed.site, categories: {...seed.site.categories, lager: ' '}}).some(e => e.path.join('.') === 'categories.lager'))
})
