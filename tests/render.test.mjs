import test from 'node:test'
import assert from 'node:assert/strict'
import {renderPage, rewriteLinks, pageMeta, projectTitle, projectDescription} from '../lib/render.mjs'
import {homeScenes} from '../lib/views/home.mjs'
import {gallerySizes, CATEGORY_BUILDING} from '../lib/views/projects.mjs'
import {publishedProjects} from '../lib/content.mjs'
import {sitePages, pagePath} from '../lib/pages.mjs'
import {read, loadSeed, screen, region, normalise} from './helpers.mjs'

const template = read('index.html')
const seed = loadSeed()
const base = '/ferro-webside/'
const render = (page, content = seed, opts) => renderPage(template, content, page, opts)
const home = render({type: 'home'})
const live = publishedProjects(seed.projects)
const allPages = sitePages(seed.site.categories, live).filter(p => p.type !== 'category' || live.some(x => x.category === p.key))
// The template block as it was, with the old #screen links turned into page addresses.
const templateScreen = (name, page) => {
  const m = template.match(new RegExp(`(<div class="screen[^"]*" data-screen="${name}"[^>]*>[\\s\\S]*?\\n    </div>)\\s*(<!--|</main>)`))
  return screen(rewriteLinks(m[1] + '\n<!--', page, base), name)
}

for (const [name, page] of [['home', {type: 'home'}], ['byggskisse', {type: 'sketch'}], ['omoss', {type: 'about'}], ['kontakt', {type: 'contact'}]]) {
  test(`page "${name}" rendered from seeded content equals the template block`, () => {
    assert.equal(screen(render(page), name), templateScreen(name, page))
  })
}

test('header menu and footer equal the template, with page addresses', () => {
  const page = {type: 'home'}
  // The home page leaves out the header button «Skisser ditt bygg»; everything else is the template's.
  const header = template.match(/<header class="h26-header[\s\S]*?<\/header>/)[0].replace(/\n\s*<a class="h26-header-contact"[^>]*>[\s\S]*?<\/a>/, '')
  assert.equal(region(home, /<header class="h26-header[\s\S]*?<\/header>/), normalise(rewriteLinks(header, page, base)))
  assert.equal(region(home, /<footer[\s\S]*?<\/footer>/), normalise(rewriteLinks(template.match(/<footer[\s\S]*?<\/footer>/)[0], page, base)))
})

test('the header button «Skisser ditt bygg» is left out on the home page only; the menu still links to the sketch tool', () => {
  const headerOf = html => html.match(/<header class="h26-header[\s\S]*?<\/header>/)[0]
  assert.doesNotMatch(headerOf(home), /h26-header-contact/)
  assert.match(headerOf(home), /<a class="site-menu-sketch" href="\/ferro-webside\/skisser-ditt-bygg\/"[^>]*>Skisser ditt bygg<\/a>/)
  for (const page of allPages.filter(p => p.type !== 'home')) {
    assert.match(headerOf(render(page)), /<a class="h26-header-contact" href="\/ferro-webside\/skisser-ditt-bygg\/"[^>]*>Skisser ditt bygg<\/a>/, pagePath(page))
  }
})

test('the featured projects are three cards with the same markup and image sizes', () => {
  const grid = home.match(/<div class="h26-project-grid">([\s\S]*?)<\/div>\s*<\/section>/)[1]
  const cards = grid.match(/<a class="[^"]*"[^>]*>[\s\S]*?<\/a>/g)
  assert.equal(cards.length, 3)
  assert.equal(new Set(cards.map(c => c.match(/<a class="([^"]*)"/)[1])).size, 1)
  const sizes = cards.map(c => c.match(/sizes="([^"]*)"/)?.[1])
  assert.deepEqual(sizes, Array(3).fill('(max-width: 760px) 92vw, (max-width: 1520px) 30vw, 460px'))
  for (const c of cards) assert.match(c.replace(/>\s+</g, "><"), /<img [^>]*><p class="h26-metadata">[^<]+<\/p><h3>[^<]+<\/h3><p>[^<]+<\/p><\/a>$/)
})

test('the footer has the approval mark beside its sentence in the brand column', () => {
  const brand = home.match(/<div class="site-footer__brand">([\s\S]*?)<\/div>/)[1]
  assert.match(brand, /<p class="site-footer__approved"><img src="\/ferro-webside\/assets\/[^"]+\.webp" alt="" width="56" height="60"[^>]*><span>Ferro Stålentreprenør AS er sentralt godkjent\.<\/span><\/p>/)
  assert.doesNotMatch(home, /site-footer__badge/)
})

test('the photo viewer has a title, a counter, steps, thumbnails and a close button', () => {
  const dialog = home.match(/<dialog class="lightbox"[\s\S]*?<\/dialog>/)[0]
  assert.match(dialog, /aria-labelledby="lightbox-title"/)
  assert.match(dialog, /<span id="lightbox-title" data-lightbox-title>/)
  assert.match(dialog, /data-position aria-live="polite"/)
  assert.match(dialog, /<button class="lightbox__close" aria-label="Lukk galleriet" type="button">/)
  assert.match(dialog, /data-prev aria-label="Forrige bilde"/)
  assert.match(dialog, /data-next aria-label="Neste bilde"/)
  assert.match(dialog, /<div class="lightbox__stage" data-lightbox-stage><\/div>/)
  assert.match(dialog, /<div class="lightbox__thumbs" data-lightbox-thumbs role="group" aria-label="Alle bilder"><\/div>/)
})

test('every page holds only its own content: one h1, one block, no other screens', () => {
  for (const page of allPages) {
    const html = render(page)
    assert.equal((html.match(/<h1\b/g) || []).length, 1, pagePath(page))
    assert.equal((html.match(/<div class="screen/g) || []).length, 1, pagePath(page))
    assert.doesNotMatch(html, /href="#(prosjekt|prosjekter|omoss|om-oss|kontakt|byggskisse|hjem)\b/, pagePath(page))
    assert.doesNotMatch(html, /(src|href|srcset)="(assets|css|js|content)\//, pagePath(page))
    assert.doesNotMatch(html, /js\/projects\.js|contact-links\.js/, pagePath(page))
    assert.match(html, new RegExp(`<link rel="canonical" href="https://ferro-ui\\.github\\.io/ferro-webside/${pagePath(page).replaceAll('/', '\\/')}">`), pagePath(page))
  }
})

test('titles and descriptions differ from page to page', () => {
  const metas = allPages.map(page => pageMeta(page, {site: seed.site, projects: live}, template))
  const titles = metas.map(m => m.title)
  assert.equal(new Set(titles).size, titles.length, titles.filter((t, i) => titles.indexOf(t) !== i).join(', '))
  for (const m of metas) assert.ok(m.description && m.description.length <= 160, m.title)
})

test('the sketch tool loads its scripts and styles only on its own page', () => {
  const sketch = render({type: 'sketch'}), contact = render({type: 'contact'})
  assert.match(sketch, /<link rel="stylesheet" href="\/ferro-webside\/css\/sketch\.css">/)
  assert.match(sketch, /<script defer src="\/ferro-webside\/js\/sketch\.js"><\/script>/)
  for (const html of [home, contact]) {
    assert.doesNotMatch(html, /css\/sketch\.css|js\/sketch\.js|sketch-drawing\.js/)
  }
  assert.match(home, /<script defer src="\/ferro-webside\/js\/sketch-launch\.js"><\/script>/)
  assert.match(contact, /<script defer src="\/ferro-webside\/js\/inquiry\.js"><\/script>/)
  assert.doesNotMatch(render({type: 'project', slug: 'skiensvegen-740'}), /src="[^"]*(inquiry|drawings|home-2026)/)
  for (const page of allPages) assert.doesNotMatch(render(page), /<script src=/, pagePath(page))
})

test('the menu marks the current page', () => {
  assert.match(render({type: 'project', slug: 'skiensvegen-740'}), /<a href="\/ferro-webside\/prosjekter\/" data-nav="prosjekter" aria-current="page">Prosjekter<\/a>/)
  assert.match(render({type: 'about'}), /<a href="\/ferro-webside\/om-oss\/" data-nav="omoss" aria-current="page">Om oss<\/a>/)
  assert.doesNotMatch(home, /aria-current="page"/)
  // Links to the sections on the home page are anchors there and full addresses elsewhere.
  assert.match(home, /<a href="#bygg">Hva vi bygger<\/a>/)
  assert.match(render({type: 'contact'}), /<a href="\/ferro-webside\/#bygg">Hva vi bygger<\/a>/)
})

test('drone film scenes match the defaults in js/home-2026.js and link to the project pages', () => {
  const scenes = homeScenes(seed.site.home, live)
  assert.deepEqual(scenes.map(s => [s.start, s.label, s.slug, s.image]), [
    [0, 'Dalen', 'tokke-teknologipark', 'assets/flight/tokke-640.webp'],
    [3.29, 'Nome', 'skiensvegen-740', 'assets/flight/nome-640.webp'],
    [7.31, 'Bø', 'folkestadvegen-3', 'assets/flight/bo-640.webp'],
    [11.66, 'Lunde', 'coop-extra-lunde', 'assets/flight/lunde-640.webp'],
  ])
  assert.match(home, /window\.ferroHomeScenes=\[\{"start":0,"label":"Dalen","title":"Tokke Teknologipark · Dalen","slug":"tokke-teknologipark","href":"\/ferro-webside\/prosjekter\/tokke-teknologipark\/","image":"\/ferro-webside\/assets\/flight\/tokke-640\.webp"/)
  assert.match(home, /<a href="\/ferro-webside\/prosjekter\/tokke-teknologipark\/" data-film-link>/)
})

test('head gets SEO and Open Graph tags with absolute URLs', () => {
  assert.match(home, /<title>Stålbygg for næring og landbruk \| Ferro Stålentreprenør<\/title>/)
  assert.match(home, /<meta property="og:image" content="https:\/\/ferro-ui\.github\.io\/ferro-webside\/assets\/img\/hero-drone-v4-poster-1080\.webp">/)
  assert.match(home, /<meta property="og:image:width" content="1920">/)
  assert.match(home, /<link rel="canonical" href="https:\/\/ferro-ui\.github\.io\/ferro-webside\/">/)
  const tokke = render({type: 'project', slug: 'tokke-teknologipark'})
  assert.match(tokke, /<title>Tokke Teknologipark, Dalen \| Ferro Stålentreprenør<\/title>/)
  assert.match(tokke, /<meta property="og:image" content="https:\/\/ferro-ui\.github\.io\/ferro-webside\/assets\/photos\/2024\/09\/IMG_8290\.webp">/)
  assert.match(tokke, /<meta property="og:type" content="article">/)
})

test('project titles name the place once, and seoTitle and seoDescription win', () => {
  assert.equal(projectTitle({title: 'Vaskehall for Glitra', sted: 'Moss'}), 'Vaskehall for Glitra, Moss')
  assert.equal(projectTitle({title: 'Vaskehall for Glitra, Moss', sted: 'Moss'}), 'Vaskehall for Glitra, Moss')
  assert.equal(projectTitle({title: 'X', sted: 'Moss', seoTitle: 'Egen tittel'}), 'Egen tittel')
  assert.equal(projectDescription({lead: 'Kort.', body: ['Første setning. Andre setning.']}), 'Kort. Første setning.')
  assert.equal(projectDescription({lead: 'Kort.', body: ['x'], seoDescription: 'Egen beskrivelse.'}), 'Egen beskrivelse.')
  assert.ok(projectDescription({lead: 'a '.repeat(120)}).length <= 160)
})

test('a project page has the text, facts, gallery and three other projects in the HTML', () => {
  const html = render({type: 'project', slug: 'skiensvegen-740'})
  const p = live.find(x => x.slug === 'skiensvegen-740')
  assert.match(html, new RegExp(`<h1>${p.headline || p.title}</h1>`))
  const facts = [...html.matchAll(/<dt>([^<]*)<\/dt>/g)].map(m => m[1])
  // The project names its use (Bruk), so the category is left out of the facts.
  assert.deepEqual(facts, ['Sted', 'Byggherre', 'Bruker', 'Entreprise', 'Bruk', 'Areal', 'Byggetid'])
  assert.match(html, /<div class="h26-gallery" data-count="4" data-title="[^"]+">/)
  assert.match(html, /data-src="\/ferro-webside\/assets\/photos\/2024\/09\/IMG_8596\.webp"/)
  assert.match(html, /<button type="button" class="h26-gallery-item" data-gallery-img data-src="[^"]+\.webp" data-thumb="[^"]+-640\.webp" aria-haspopup="dialog" aria-label="Vis bilde 1 fra [^"]+ i større format"><img [^>]+><span class="h26-gallery-zoom" aria-hidden="true">/)
  assert.match(html, new RegExp(`sizes="${gallerySizes(4, 0).replace(/[()]/g, '\\$&')}"`))
  const related = html.match(/<h2>Flere prosjekter<\/h2>[\s\S]*?<\/section>/)[0]
  assert.equal((related.match(/class="h26-project h26-project-link"/g) || []).length, 3)
  assert.doesNotMatch(related, /skiensvegen-740/)
  assert.match(html, /<a class="h26-text-link" href="\/ferro-webside\/prosjekter\/kategori\/kontor\/">Flere bygg i kategorien Kontor/)
  assert.match(html, /<a href="\/ferro-webside\/">Forside<\/a> \/ <a href="\/ferro-webside\/prosjekter\/">Prosjekter<\/a>/)
})

test('gallery sizes follow the column count', () => {
  assert.equal(gallerySizes(2, 0), '(max-width: 760px) 46vw, (max-width: 1520px) 47vw, 720px')
  assert.equal(gallerySizes(3, 0), '(max-width: 760px) 92vw, (max-width: 1520px) 31vw, 480px')
  assert.equal(gallerySizes(8, 3), '(max-width: 760px) 46vw, (max-width: 979px) 46vw, (max-width: 1520px) 24vw, 360px')
})

test('the project list has every card in the HTML, with words for the search box', () => {
  const list = render({type: 'list'})
  for (const p of live) assert.match(list, new RegExp(`href="/ferro-webside/prosjekter/${p.slug}/" data-search="`), p.slug)
  assert.match(list, /<output data-result-count for="project-search" aria-live="polite">15 prosjekter<\/output>/)
  assert.match(list, /<a href="\/ferro-webside\/prosjekter\/" aria-current="page">Alle<\/a>/)
  const vask = render({type: 'category', key: 'vask'})
  assert.match(vask, /<h1>Vaskehaller<\/h1>/)
  assert.match(vask, /<a href="\/ferro-webside\/prosjekter\/kategori\/vask\/" aria-current="page">Vaskehaller<\/a>/)
  assert.doesNotMatch(vask.match(/data-proj-grid>[\s\S]*?<\/section>/)[0], /skiensvegen-740/)
  assert.match(vask, /<title>Vaskehaller \| Ferro Stålentreprenør<\/title>/)
  // With a heading and intro in content, the category page shows them and uses them in search results.
  const site = structuredClone(seed.site)
  site.categoryPages = [{category: 'vask', heading: 'Vaskehaller i stål', intro: 'Første setning. Andre setning.'}]
  const own = render({type: 'category', key: 'vask'}, {...seed, site})
  assert.match(own, /<h1>Vaskehaller i stål<\/h1>\s*<\/div>\s*<p>Første setning\. Andre setning\.<\/p>/)
  assert.match(own, /<title>Vaskehaller i stål \| Ferro Stålentreprenør<\/title>/)
  assert.match(own, /<meta name="description" content="Første setning\. Andre setning\.">/)
})

test('unpublished projects and their cards leave the site', () => {
  const projects = seed.projects.map(p => p.slug === 'tokke-teknologipark' ? {...p, published: false} : p)
  const out = render({type: 'home'}, {...seed, projects})
  const grid = out.match(/<div class="h26-project-grid">[\s\S]*?<\/section>/)[0]
  assert.doesNotMatch(grid, /tokke-teknologipark/)
  assert.match(out, /<a href="\/ferro-webside\/prosjekter\/skiensvegen-740\/" data-film-link>/)
  assert.doesNotMatch(render({type: 'list'}, {...seed, projects}), /prosjekter\/tokke-teknologipark\//)
  // An unknown or hidden project falls back to the list.
  assert.match(render({type: 'project', slug: 'tokke-teknologipark'}, {...seed, projects}), /<title>Prosjekter \|/)
})

test('text is escaped, so content cannot inject markup', () => {
  const site = structuredClone(seed.site)
  site.home.heading = '<img src=x onerror=alert(1)>'
  site.about.briefItems = ['A & B </ul><script>']
  assert.match(render({type: 'home'}, {...seed, site}), /<h1>&lt;img src=x onerror=alert\(1\)&gt;<\/h1>/)
  assert.match(render({type: 'about'}, {...seed, site}), /<li>A &amp; B &lt;\/ul&gt;&lt;script&gt;<\/li>/)
  const projects = seed.projects.map(p => p.slug === 'lave-melum' ? {...p, title: '</script><b>x', lead: '"><i>'} : p)
  const out = render({type: 'project', slug: 'lave-melum'}, {...seed, projects})
  assert.doesNotMatch(out, /<b>x|"><i>/)
})

test('preview mode maps image URLs and can set the base path', () => {
  const out = render({type: 'home'}, seed, {img: p => 'https://cdn.test/' + p, base: '/'})
  assert.match(out, /src="https:\/\/cdn\.test\/assets\/flight\/tokke\.webp" srcset="https:\/\/cdn\.test\/assets\/flight\/tokke-640\.webp 640w, /)
  assert.match(out, /<link rel="stylesheet" href="\/css\/styles\.css">/)
  assert.match(out, /<html lang="nb"[^>]* data-base="\/">/)
})

test('home editor updates the service links, process image and ordered steps', () => {
  const site = structuredClone(seed.site)
  site.home.building.items = [{label: 'Lager & logistikk', category: 'lager'}]
  site.home.process.steps = [{title: 'Befaring', text: 'Besøk på tomten.'}]
  site.home.process.image = ''
  const out = render({type: 'home'}, {...seed, site})
  assert.match(out, /href="\/ferro-webside\/prosjekter\/kategori\/lager\/">Lager &amp; logistikk/)
  assert.match(out, /<div class="process-story"><ol class="h26-steps"><li><h3>Befaring/)
  assert.doesNotMatch(out, /<h3>Første samtale<\/h3>/)
})

test('photos with smaller copies get srcset, sizes, width and height', () => {
  const featured = home.match(/<div class="h26-project-grid">[\s\S]*?<\/section>/)[0]
  assert.match(featured, /<img src="\/ferro-webside\/assets\/flight\/tokke\.webp" srcset="\/ferro-webside\/assets\/flight\/tokke-640\.webp 640w, \/ferro-webside\/assets\/flight\/tokke-1280\.webp 1280w, \/ferro-webside\/assets\/flight\/tokke\.webp 1920w" sizes="[^"]+" width="1920" height="1080"/)
  const mekan = render({type: 'project', slug: 'storvegen-97'})
  assert.match(mekan, /<img class="h26-detail-hero" src="\/ferro-webside\/assets\/photos\/2025\/02\/Mekan\.webp" srcset="\/ferro-webside\/assets\/photos\/2025\/02\/Mekan-640\.webp 640w, \/ferro-webside\/assets\/photos\/2025\/02\/Mekan-1280\.webp 1280w, \/ferro-webside\/assets\/photos\/2025\/02\/Mekan\.webp 1920w" sizes="[^"]+" width="1920" height="1440"/)
})

test('admin uploads keep their 640/1280 copies in srcset', () => {
  const site = structuredClone(seed.site)
  site.home.featured[0].image = 'content/uploads/nytt-bygg.webp'
  const out = render({type: 'home'}, {...seed, site})
  assert.match(out, /src="\/ferro-webside\/content\/uploads\/nytt-bygg\.webp" srcset="\/ferro-webside\/content\/uploads\/nytt-bygg-640\.webp 640w, \/ferro-webside\/content\/uploads\/nytt-bygg-1280\.webp 1280w, \/ferro-webside\/content\/uploads\/nytt-bygg\.webp 2400w"/)
})

test('lib/asset-images.mjs matches the files in assets/', async () => {
  const fs = await import('node:fs')
  const {ASSET_IMAGES} = await import('../lib/asset-images.mjs')
  const {webpSize} = await import('../scripts/image-manifest.mjs')
  for (const [file, [w, h, smaller = []]] of Object.entries(ASSET_IMAGES)) {
    assert.deepEqual(webpSize(fs.readFileSync(file)), {w, h}, file)
    for (const s of smaller) assert.ok(fs.existsSync(file.replace(/\.webp$/, `-${s}.webp`)), file + ' ' + s)
  }
})

test('the build has a noindex sent.html that reports back to the form on the same origin', async () => {
  const {SENT_PAGE} = await import('../scripts/build.mjs')
  assert.match(SENT_PAGE, /<meta name="robots" content="noindex/)
  assert.match(SENT_PAGE, /parent\.postMessage\(\{ferroSent: true\}, location\.origin\)/)
})

const jsonLd = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]))

test('the home page describes the company and the site as structured data, from content', () => {
  const [data] = jsonLd(home)
  const [org, site] = data['@graph']
  assert.equal(org['@type'], 'GeneralContractor')
  assert.equal(org.legalName, 'Ferro Stålentreprenør AS')
  assert.equal(org.telephone, '+4795837123')
  assert.equal(org.email, seed.site.contact.email)
  assert.deepEqual(org.address, {'@type': 'PostalAddress', streetAddress: 'Ringsevja 3', postalCode: '3830', addressLocality: 'Ulefoss', addressCountry: 'NO'})
  assert.deepEqual(org.identifier, {'@type': 'PropertyValue', propertyID: 'Organisasjonsnummer', value: '926542680'})
  assert.deepEqual(org.sameAs, [seed.site.contact.facebookUrl])
  assert.equal(site['@type'], 'WebSite')
  assert.equal(site.publisher['@id'], org['@id'])
  assert.ok(!('geo' in org) && !('openingHours' in org) && !('aggregateRating' in org))
})

test('project and category pages get breadcrumbs, projects a description of the work', () => {
  const [data] = jsonLd(render({type: 'project', slug: 'skiensvegen-740'}))
  const [crumbs, work] = data['@graph']
  assert.deepEqual(crumbs.itemListElement.map(i => i.item), ['https://ferro-ui.github.io/ferro-webside/', 'https://ferro-ui.github.io/ferro-webside/prosjekter/', 'https://ferro-ui.github.io/ferro-webside/prosjekter/skiensvegen-740/'])
  assert.equal(work['@type'], 'CreativeWork')
  assert.equal(work.contentLocation.name, 'Nome')
  assert.equal(work.image, 'https://ferro-ui.github.io/ferro-webside/assets/photos/reportasje/ntt-flyfoto.webp')
  const [cat] = jsonLd(render({type: 'category', key: 'vask'}))
  assert.equal(cat['@type'], 'BreadcrumbList')
  assert.equal(cat.itemListElement[2].name, 'Vaskehaller')
  assert.equal(jsonLd(render({type: 'about'})).length, 0)
})

test('structured data cannot close its script element', () => {
  const projects = seed.projects.map(p => p.slug === 'lave-melum' ? {...p, title: 'Hall </script><script>alert(1)</script>'} : p)
  const html = render({type: 'project', slug: 'lave-melum'}, {...seed, projects})
  assert.equal((html.match(/<\/script>/g) || []).length, (html.match(/<script\b/g) || []).length)
  assert.equal(jsonLd(html)[0]['@graph'][1].name, 'Hall </script><script>alert(1)</script>')
})

test('the not-found page has no index, the shared header and links with the base path', () => {
  const html = render({type: 'notfound'})
  assert.match(html, /<meta name="robots" content="noindex">/)
  assert.doesNotMatch(html, /rel="canonical"/)
  assert.match(html, /<h1>Fant ikke siden<\/h1>/)
  for (const href of ['/ferro-webside/', '/ferro-webside/prosjekter/', '/ferro-webside/kontakt/']) assert.match(html, new RegExp(`<a href="${href}">`))
  assert.match(html, /<header class="h26-header/)
  assert.match(html, /<footer class="site-footer">/)
})

test('sitemap.xml lists every page with the date its content last changed', async () => {
  const {sitemap} = await import('../scripts/build.mjs')
  const pages = allPages
  const xml = sitemap(pages, live, seed.site.settings.siteUrl, files => files.includes('content/projects/lave-melum.json') ? '2026-11-01' : '2026-10-01')
  assert.equal((xml.match(/<url>/g) || []).length, pages.length)
  assert.match(xml, /<loc>https:\/\/ferro-ui\.github\.io\/ferro-webside\/prosjekter\/lave-melum\/<\/loc><lastmod>2026-11-01<\/lastmod>/)
  assert.match(xml, /<loc>https:\/\/ferro-ui\.github\.io\/ferro-webside\/om-oss\/<\/loc><lastmod>2026-10-01<\/lastmod>/)
})

test('llms.txt names the company, the contact facts and every project page', async () => {
  const {llmsText} = await import('../scripts/build.mjs')
  const text = llmsText(seed.site, live, template)
  assert.match(text, /^# Ferro Stålentreprenør\n/)
  assert.match(text, /- Telefon: 958 37 123/)
  for (const p of live) assert.match(text, new RegExp(`\\(https://ferro-ui\\.github\\.io/ferro-webside/prosjekter/${p.slug}/\\)`))
})

test('the home intro has a quote link to Kontakt and a phone link from content', () => {
  const intro = region(home, /<div class="flight-intro h26-shell">[\s\S]*?<a class="sketch-launch"/)
  assert.match(intro, /<div class="flight-actions"><a class="h26-text-link" href="\/ferro-webside\/kontakt\/">Be om tilbud <span aria-hidden="true">→<\/span><\/a><a class="h26-text-link" href="tel:\+4795837123" data-contact="phone" data-prefix="Ring ">Ring 958 37 123<\/a><\/div>/)
})

test('a project page asks for a similar building under the facts and has three actions in the band', () => {
  const html = render({type: 'project', slug: 'skiensvegen-740'})
  const ask = '/ferro-webside/kontakt/?bygg=Kontor'
  assert.match(html, new RegExp(`<dl class="h26-facts">[\\s\\S]*?</dl><a class="h26-text-link h26-ask-link" href="${ask.replace(/[?/]/g, '\\$&')}">Spør om et lignende bygg <span aria-hidden="true">→</span></a></aside>`))
  const band = region(html, /<div class="h26-contact-links[^"]*">[\s\S]*?<\/div>/)
  const actions = [...band.matchAll(/<a class="h26-button [^"]*" href="([^"]*)"[^>]*>([^<]*)/g)].map(m => [m[1], m[2].trim()])
  assert.deepEqual(actions, [[ask, 'Send forespørsel'], ['/ferro-webside/skisser-ditt-bygg/', 'Skisser ditt bygg'], ['tel:+4795837123', 'Ring 958 37 123']])
  // Projects without text show the facts in a row; the link sits under them there too.
  assert.match(render({type: 'project', slug: 'storvegen-97'}), /<dl class="h26-facts h26-facts--row">[\s\S]*?<\/dl><a class="h26-text-link h26-ask-link" href="\/ferro-webside\/kontakt\/\?bygg=Lagerhall">/)
})

test('each project category asks for a Byggtype the form has; others link to Kontakt without one', () => {
  for (const type of Object.values(CATEGORY_BUILDING)) assert.ok(seed.site.contact.buildingTypes.includes(type), type)
  assert.match(render({type: 'project', slug: 'lave-melum'}), /href="\/ferro-webside\/kontakt\/\?bygg=Landbruk">Spør om/)
  assert.match(render({type: 'project', slug: 'ringsevja-9'}), /href="\/ferro-webside\/kontakt\/">Spør om/)
  const site = structuredClone(seed.site)
  site.contact.buildingTypes = site.contact.buildingTypes.filter(t => t !== 'Kontor')
  const html = render({type: 'project', slug: 'skiensvegen-740'}, {...seed, site})
  assert.match(html, /href="\/ferro-webside\/kontakt\/">Spør om/)
  assert.doesNotMatch(html, /\?bygg=/)
})
