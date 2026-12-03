import test from 'node:test'
import assert from 'node:assert/strict'
import {renderPage, menuItems} from '../lib/render.mjs'
import {textHtml, pageView} from '../lib/views/page.mjs'
import {validatePage, RESERVED_PAGE_SLUGS, BLOCKS, blockLabel} from '../lib/schema.mjs'
import {sitePages, pagePath, pageForPath, hashTarget} from '../lib/pages.mjs'
import {publishedProjects, newPage, imagePaths} from '../lib/content.mjs'
import {read, loadSeed} from './helpers.mjs'

const template = read('index.html')
const seed = loadSeed()
const live = publishedProjects(seed.projects)
const HOSTILE = `<script>alert("x")</script> & 'y' <img src=x onerror=alert(1)>`

// One example page with every kind of block. Only used here; there are no real pages in content/.
const examplePage = (patch = {}) => ({
  slug: 'garasjer', published: true, title: 'Garasjer i stål', intro: 'Garasjer og carporter.', inMenu: true, menuLabel: 'Garasjer', menuPosition: 2,
  seoTitle: '', seoDescription: '',
  blocks: [
    {type: 'text', heading: 'Hva vi leverer', text: 'Første avsnitt.\nNy linje.\n\n- Enkel garasje\n- Dobbel garasje\n\nSiste avsnitt.'},
    {type: 'image', image: 'assets/flight/bo.webp', alt: 'Bø', caption: 'Ferdig bygg', width: 'full'},
    {type: 'imageText', image: 'assets/flight/nome.webp', alt: 'Nome', heading: 'Bilde og tekst', text: 'Tekst ved bildet.', side: 'right'},
    {type: 'gallery', heading: 'Bilder', images: ['assets/flight/bo.webp', {src: 'assets/flight/nome.webp', alt: 'Nome fra lufta', focus: '20% 30%'}], layout: 'feature'},
    {type: 'facts', heading: 'Fakta', rows: [{label: 'Areal', value: '40–80 m²'}]},
    {type: 'projects', heading: 'Lignende bygg', source: 'pick', category: '', projects: ['skiensvegen-740', 'tokke-teknologipark']},
    {type: 'contact', heading: 'Vil du ha en garasje?', text: 'Ring oss.'},
  ],
  ...patch,
})
const render = (page, pages = [examplePage()]) => renderPage(template, {site: seed.site, projects: seed.projects, pages}, page)
const ctx = {categories: seed.site.categories, projects: live.map(p => p.slug)}

test('plain text becomes paragraphs, line breaks and lists, and nothing else', () => {
  assert.equal(textHtml('A\nB\n\nC'), '<p>A<br>B</p><p>C</p>')
  assert.equal(textHtml('Liste:\n- en\n* to\n• tre\nEtter'), '<p>Liste:</p><ul><li>en</li><li>to</li><li>tre</li></ul><p>Etter</p>')
  assert.equal(textHtml('  \n\n'), '')
  assert.equal(textHtml('<b>fet</b> & "sitat"'), '<p>&lt;b&gt;fet&lt;/b&gt; &amp; &quot;sitat&quot;</p>')
  assert.equal(textHtml('-ikke liste'), '<p>-ikke liste</p>')
})

test('an own page has its address, one h1, its own title, description and canonical, and links with the base path', () => {
  const html = render({type: 'page', slug: 'garasjer'})
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /<h1>Garasjer i stål<\/h1>/)
  assert.match(html, /<title>Garasjer i stål \| Ferro Stålentreprenør<\/title>/)
  assert.match(html, /<meta name="description" content="Garasjer og carporter\.">/)
  assert.match(html, /<link rel="canonical" href="https:\/\/ferro-ui\.github\.io\/ferro-webside\/garasjer\/">/)
  assert.match(html, /<meta property="og:image" content="https:\/\/ferro-ui\.github\.io\/ferro-webside\/assets\/flight\/bo\.webp">/)
  assert.match(html, /data-page="side"/)
  assert.equal((html.match(/<div class="screen/g) || []).length, 1)
  assert.doesNotMatch(html, /href="#(prosjekt|prosjekter|omoss|om-oss|kontakt|byggskisse|hjem|side)\b/)
  assert.doesNotMatch(html, /(src|href|srcset)="(assets|css|js|content)\//)
  // Shared header and footer.
  assert.match(html, /<header class="h26-header/)
  assert.match(html, /<footer class="site-footer">/)
  // The blocks use the site's own components.
  for (const piece of ['<section class="h26-section h26-shell h26-page-text">', '<ul><li>Enkel garasje</li><li>Dobbel garasje</li></ul>',
    '<figure class="h26-page-figure h26-page-figure--full">', 'h26-build-layout h26-page-split h26-page-split--right', '<img class="office-photo"',
    '<div class="h26-gallery h26-gallery--feature" data-count="2"', 'data-alt="Nome fra lufta"', 'style="object-position: 20% 30%"',
    '<dl class="h26-facts"><div><dt>Areal</dt><dd>40–80 m²</dd></div></dl>', '<section class="h26-contact">',
    'href="/ferro-webside/kontakt/">Send forespørsel']) assert.ok(html.includes(piece), piece)
  const cards = html.match(/<div class="h26-project-list">([\s\S]*?)<\/div><\/section>/)[1]
  assert.deepEqual([...cards.matchAll(/href="\/ferro-webside\/prosjekter\/([^/]+)\/"/g)].map(m => m[1]), ['skiensvegen-740', 'tokke-teknologipark'])
  // The photo viewer script is on the page.
  assert.match(html, /<script defer src="\/ferro-webside\/js\/app\.js"><\/script>/)
})

test('a page with projects from a category shows those that are published, in site order', () => {
  const page = examplePage({blocks: [{type: 'projects', heading: '', source: 'category', category: 'handel', projects: []}]})
  const html = render({type: 'page', slug: 'garasjer'}, [page])
  const expected = live.filter(p => p.category === 'handel').map(p => p.slug)
  assert.ok(expected.length)
  assert.deepEqual([...html.matchAll(/<a class="h26-project h26-project-link" href="\/ferro-webside\/prosjekter\/([^/]+)\/"/g)].map(m => m[1]), expected)
  assert.match(html, /<h2>Prosjekter<\/h2><a class="archive-link" href="\/ferro-webside\/prosjekter\/kategori\/handel\/">/)
})

test('hostile text in every block is escaped', () => {
  const blocks = Object.values(BLOCKS).map(b => {
    const row = b.make()
    for (const key of ['heading', 'text', 'caption', 'alt']) if (key in row) row[key] = HOSTILE
    if (row.type === 'image' || row.type === 'imageText') row.image = 'assets/flight/bo.webp'
    if (row.type === 'gallery') row.images = [{src: 'assets/flight/bo.webp', alt: HOSTILE}]
    if (row.type === 'facts') row.rows = [{label: HOSTILE, value: HOSTILE}]
    if (row.type === 'projects') row.category = 'handel'
    return row
  })
  const page = examplePage({title: HOSTILE, intro: HOSTILE, menuLabel: HOSTILE, blocks})
  const html = render({type: 'page', slug: 'garasjer'}, [page])
  assert.doesNotMatch(html, /<script>alert/)
  assert.doesNotMatch(html, /<img src=x/)
  assert.doesNotMatch(html, /onerror=alert\(1\)>/)
  assert.ok(html.split('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;').length > 10)
})

test('the menu takes published pages marked «Vis i menyen» at their place, and marks the current one', () => {
  const nav = seed.site.nav
  const items = menuItems(nav, [examplePage(), examplePage({slug: 'sist', title: 'Sist', menuLabel: '', menuPosition: undefined}), examplePage({slug: 'ute', inMenu: false})])
  assert.deepEqual(items.map(i => i.label), [nav[0].label, 'Garasjer', ...nav.slice(1).map(i => i.label), 'Sist'])
  const page = render({type: 'page', slug: 'garasjer'}, [examplePage(), examplePage({slug: 'skjult', published: false})])
  const menu = page.match(/<nav id="ferro-menu"[\s\S]*?<\/nav>/)[0]
  assert.match(menu, /<a href="\/ferro-webside\/garasjer\/" data-nav="side_garasjer" aria-current="page">Garasjer<\/a>/)
  assert.doesNotMatch(menu, /skjult/)
  // On other pages the link is there but not current; unpublished pages are not found.
  assert.match(render({type: 'about'}).match(/<nav id="ferro-menu"[\s\S]*?<\/nav>/)[0], /<a href="\/ferro-webside\/garasjer\/" data-nav="side_garasjer">Garasjer<\/a>/)
  assert.match(render({type: 'page', slug: 'skjult'}, [examplePage({slug: 'skjult', published: false})]), /<meta name="robots" content="noindex">/)
})

test('own pages have their own address, also from the old # links', () => {
  const pages = sitePages({}, [], [{slug: 'garasjer'}])
  assert.deepEqual(pages.at(-1), {type: 'page', slug: 'garasjer'})
  assert.equal(pagePath({type: 'page', slug: 'garasjer'}), 'garasjer/')
  assert.deepEqual(pageForPath('garasjer/'), {type: 'page', slug: 'garasjer'})
  assert.deepEqual(pageForPath('om-oss/'), {type: 'about'})
  assert.deepEqual(hashTarget('#side/garasjer'), {page: {type: 'page', slug: 'garasjer'}})
})

test('page addresses cannot take the addresses the site uses, and blocks are checked', () => {
  for (const slug of ['prosjekter', 'om-oss', 'kontakt', 'skisser-ditt-bygg', 'admin', 'assets', 'css', 'js', 'content', 'lib', 'demo', '404', 'kategori']) {
    assert.ok(RESERVED_PAGE_SLUGS.includes(slug))
    assert.ok(validatePage(examplePage({slug}), ctx).some(e => e.path[0] === 'slug' && /brukes av nettstedet/.test(e.message)), slug)
  }
  assert.deepEqual(validatePage(examplePage(), ctx), [])
  assert.deepEqual(validatePage({...newPage('ny-side', 'Ny side')}, ctx), [])
  const paths = page => validatePage(page, ctx).map(e => e.path.join('.'))
  assert.ok(paths(examplePage({slug: 'Store Bokstaver'})).includes('slug'))
  assert.ok(paths(examplePage({title: ''})).includes('title'))
  assert.ok(paths(examplePage({blocks: [{type: 'html', html: '<b>x</b>'}]})).includes('blocks.0'))
  assert.ok(paths(examplePage({blocks: [{type: 'image', image: 'https://example.com/x.webp', alt: ''}]})).includes('blocks.0.image'))
  assert.ok(paths(examplePage({blocks: [{type: 'image', image: 'assets/flight/bo.webp', alt: ''}]})).includes('blocks.0.alt'))
  assert.ok(paths(examplePage({blocks: [{type: 'projects', source: 'pick', projects: ['finnes-ikke']}]})).includes('blocks.0.projects.0'))
  assert.ok(paths(examplePage({blocks: [{type: 'projects', source: 'category', category: ''}]})).includes('blocks.0.category'))
  assert.ok(paths(examplePage({blocks: [{type: 'gallery', images: []}]})).includes('blocks.0.images'))
  assert.ok(paths(examplePage({menuPosition: 0})).includes('menuPosition'))
  assert.equal(blockLabel({type: 'text', heading: '', text: 'En lang tekst som fortsetter langt forbi grensen for etiketten'}), 'Tekst: En lang tekst som fortsetter langt for …')
  assert.deepEqual([...imagePaths(examplePage())].sort(), ['assets/flight/bo.webp', 'assets/flight/nome.webp'])
})

test('published pages are in sitemap.xml and llms.txt; the build checks page files', async () => {
  const {sitemap, llmsText, checkContent} = await import('../scripts/build.mjs')
  const pages = sitePages(seed.site.categories, live, [examplePage()])
  const xml = sitemap(pages, live, seed.site.settings.siteUrl, files => files.includes('content/pages/garasjer.json') ? '2026-12-01' : '2026-10-01')
  assert.match(xml, /<url><loc>https:\/\/ferro-ui\.github\.io\/ferro-webside\/garasjer\/<\/loc><lastmod>2026-12-01<\/lastmod><\/url>/)
  const text = llmsText(seed.site, live, template, [examplePage()])
  assert.match(text, /- \[Garasjer i stål\]\(https:\/\/ferro-ui\.github\.io\/ferro-webside\/garasjer\/\): Garasjer og carporter\./)
  const content = {site: seed.site, projects: seed.projects.map(doc => ({file: `content/projects/${doc.slug}.json`, doc}))}
  assert.deepEqual(checkContent({...content, pages: [{file: 'content/pages/garasjer.json', doc: examplePage()}]}), [])
  const problems = checkContent({...content, pages: [{file: 'content/pages/kontakt.json', doc: examplePage({slug: 'kontakt'})}]})
  assert.ok(problems.some(p => /content\/pages\/kontakt\.json: slug: Denne adressen brukes av nettstedet/.test(p)))
})

test('the page view escapes the breadcrumb and needs no layout of its own', () => {
  const html = pageView(examplePage({title: 'A & B', blocks: []}), {img: x => x, link: () => '/', categories: {}, contact: {}}, [])
  assert.match(html, /<span aria-current="page">A &amp; B<\/span>/)
  assert.doesNotMatch(html, /\n    <\/div>/)
})
