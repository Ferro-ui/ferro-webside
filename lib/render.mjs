// One render for the build and for the admin preview.
// Input: the site template (index.html), the content and the page to show. Output: the finished
// HTML for that page. The template holds the shared header, footer and lightbox and one block per
// page (div.screen); a page keeps only its own block. Links of the form #prosjekt/<adresse> in the
// template and the content become the page addresses from lib/pages.mjs.

import {escape, scriptJson} from './util.mjs'
import {publishedProjects, publishedPages} from './content.mjs'
import {applyHome, homeScenes} from './views/home.mjs'
import {applyAbout} from './views/about.mjs'
import {applyContact, fillContact, contactValues} from './views/contact.mjs'
import {imageSet} from './views/images.mjs'
import {projectView, projectList, categoryLinks} from './views/projects.mjs'
import {homeData, categoryData, projectData} from './views/structured.mjs'
import {notFoundView} from './views/notfound.mjs'
import {applyFooter} from './views/footer.mjs'
import {pageView, pageSummary, pageImage} from './views/page.mjs'
import {SITE_NAME, pagePath, basePath, hashTarget, samePage, navKey, pageNavKey, redirectScript} from './pages.mjs'

export {fillContact, contactValues}

// Menu links to these screens get data-nav, so the current page can be marked.
const NAV_SCREENS = {'#byggskisse': 'byggskisse', '#prosjekter': 'prosjekter', '#om-oss': 'omoss', '#omoss': 'omoss', '#kontakt': 'kontakt'}

// The block in the template each page keeps.
const SCREEN = {home: 'home', sketch: 'byggskisse', list: 'prosjekter', category: 'prosjekter', project: 'prosjekt', about: 'omoss', contact: 'kontakt', notfound: 'ikkefunnet', page: 'side'}

// Scripts each page loads, in this order, all with defer.
export const PAGE_SCRIPTS = {
  home: ['js/home-2026.js', 'js/sketch-launch.js'],
  sketch: ['js/openings.js', 'js/zone-plan.js', 'js/room-plan.js', 'js/sketch-massing.js', 'js/sketch-stairs.js', 'js/sketch-presets.js',
    'js/sketch-colors.js', 'js/sketch-frame.js', 'js/sketch-bodies.js', 'js/sketch-steel.js', 'js/sketch-geometry.js', 'js/sketch-resize.js', 'js/sketch-drawing.js', 'js/sketch-pdf.js', 'js/sketch-checks.js', 'js/inquiry-send.js', 'js/sketch-link.js',
    'js/sketch-state.js', 'js/sketch.js', 'js/drawings.js'],
  contact: ['js/drawings.js', 'js/inquiry-send.js', 'js/inquiry.js'],
}

export function absoluteUrl(path, siteUrl) {
  try { return new URL(path, siteUrl).href } catch { return '' }
}

// menuPages: published own pages with «Vis i menyen»; each goes in at its menuPosition (1 = first).
export function menuItems(nav, menuPages = []) {
  const items = [...(nav || [])]
  const pages = menuPages.filter(p => p.inMenu === true)
    .map((p, i) => ({p, i, at: Number.isFinite(p.menuPosition) ? p.menuPosition : Infinity}))
    .sort((a, b) => a.at - b.at || a.i - b.i)
  for (const {p, at} of pages) items.splice(Math.min(Math.max(at - 1, 0), items.length), 0, {label: p.menuLabel || p.title, href: '#side/' + p.slug, nav: pageNavKey(p.slug)})
  return items
}

export function applyNav(html, nav, menuPages = []) {
  const items = menuItems(nav, menuPages).map(item => {
    const external = /^https?:/.test(item.href)
    const screen = item.nav || NAV_SCREENS[item.href]
    return `<a href="${escape(item.href)}"${screen ? ` data-nav="${screen}"` : ''}${external ? ' target="_blank" rel="noopener"' : ''}>${escape(item.label)}</a>`
  })
  const lines = []
  for (let i = 0; i < items.length; i += 2) lines.push(items.slice(i, i + 2).join(''))
  return html.replace(/(<nav id="ferro-menu"[^>]*>)([\s\S]*?)(<a class="site-menu-phone")/,
    (_, open, body, phone) => open + '\n        ' + lines.join('\n        ') + phone)
}

// The categories that have at least one project on the site.
export const usedCategories = (categories, projects) =>
  Object.fromEntries(Object.entries(categories || {}).filter(([key]) => projects.some(p => p.category === key)))

// The text of the intro paragraph in a template block, used where content has no own description.
const blockIntro = (html, screen) => (html.match(new RegExp(`data-screen="${screen}"[\\s\\S]*?<header class="h26-page-head[\\s\\S]*?<\\/div>\\s*<p>([\\s\\S]*?)<\\/p>`)) || [])[1]?.trim() || ''

// The heading and intro of a category page from content, or the category name alone.
export function categoryText(site, key) {
  const row = (site.categoryPages || []).find(r => r?.category === key) || {}
  return {heading: row.heading || site.categories?.[key] || '', intro: row.intro || ''}
}

// As many whole sentences as fit in max characters (at least the first, clipped).
function sentences(text, max) {
  const all = String(text).match(/[^.!?]+[.!?]+(\s|$)/g) || [String(text)]
  let out = ''
  for (const s of all) { if ((out + s).trim().length > max) break; out += s }
  return out.trim() || clip(all[0].trim(), max)
}

const firstSentence = text => (String(text || '').match(/^.*?[.!?](?=\s|$)/) || [String(text || '')])[0].trim()
const clip = (text, max) => text.length <= max ? text : text.slice(0, text.lastIndexOf(' ', max - 3)).replace(/[,;:–-]$/, '') + ' …'

export function projectTitle(p) {
  if (p.seoTitle) return p.seoTitle
  const title = String(p.title || '').trim(), sted = String(p.sted || '').trim()
  return sted && !title.toLocaleLowerCase('nb').endsWith(sted.toLocaleLowerCase('nb')) ? `${title}, ${sted}` : title
}

export function projectDescription(p) {
  if (p.seoDescription) return p.seoDescription
  let text = String(p.lead || '').trim()
  const more = firstSentence((p.body || []).find(Boolean))
  if (more && text.length < 120 && text.length + more.length + 1 <= 160) text += ' ' + more
  return clip(text, 160)
}

// Title, description, address and share image of a page.
export function pageMeta(page, {site, projects, pages}, template = '') {
  const s = site.settings || {}
  const suffix = ' | ' + SITE_NAME
  const label = site.categories?.[page.key] || ''
  const categoryPage = categoryText(site, page.key)
  const meta = {title: s.title, description: s.description, image: s.ogImage, imageAlt: s.ogImageAlt}
  if (page.type === 'list') Object.assign(meta, {title: 'Prosjekter' + suffix, description: blockIntro(template, 'prosjekter')})
  if (page.type === 'category') {
    const places = [...new Set(projects.filter(p => p.category === page.key).map(p => p.sted).filter(Boolean))]
    const list = places.length > 1 ? places.slice(0, -1).join(', ') + ' og ' + places.at(-1) : places[0] || ''
    Object.assign(meta, {title: categoryPage.heading + suffix,
      description: categoryPage.intro ? sentences(categoryPage.intro, 160) : clip(`Prosjekter i kategorien ${label}${list ? ': ' + list : ''}.`, 160)})
  }
  if (page.type === 'project') {
    const p = projects.find(x => x.slug === page.slug)
    if (p) Object.assign(meta, {title: projectTitle(p) + suffix, description: projectDescription(p),
      ...(p.hero ? {image: p.hero, imageAlt: p.heroAlt || p.title} : {})})
  }
  if (page.type === 'about') Object.assign(meta, {title: 'Om oss' + suffix, description: site.about?.intro || s.description})
  if (page.type === 'contact') {
    const c = site.contact || {}
    Object.assign(meta, {title: (c.heading || 'Kontakt oss') + suffix,
      description: clip([c.intro, c.phone && `Telefon ${c.phone}.`, c.address && `${c.address}.`].filter(Boolean).join(' '), 160)})
  }
  if (page.type === 'sketch') Object.assign(meta, {title: 'Skisser ditt bygg' + suffix, description: blockIntro(template, 'byggskisse')})
  if (page.type === 'page') {
    const own = (pages || []).find(x => x.slug === page.slug)
    const photo = own && pageImage(own)
    if (own) Object.assign(meta, {title: (own.seoTitle || own.title) + suffix,
      description: own.seoDescription || (pageSummary(own) ? sentences(pageSummary(own), 160) : s.description),
      ...(photo ? {image: photo.image, imageAlt: photo.alt || own.title} : {})})
  }
  if (page.type === 'notfound') Object.assign(meta, {title: 'Fant ikke siden' + suffix, description: 'Siden finnes ikke. Gå til forsiden, prosjektene eller kontaktsiden.'})
  return meta
}

export function applyHead(html, site, page, meta, base) {
  const s = site.settings || {}
  const url = absoluteUrl(page.type === 'notfound' ? '' : pagePath(page), s.siteUrl)
  const tags = page.type === 'notfound' ? ['<meta name="robots" content="noindex">'] : [`<link rel="canonical" href="${escape(url)}">`]
  tags.push(
    `<meta property="og:type" content="${page.type === 'project' ? 'article' : 'website'}">`,
    `<meta property="og:locale" content="nb_NO">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${escape(meta.title)}">`,
    `<meta property="og:description" content="${escape(meta.description)}">`,
    `<meta property="og:url" content="${escape(url)}">`)
  if (meta.image) {
    tags.push(`<meta property="og:image" content="${escape(absoluteUrl(meta.image, s.siteUrl))}">`)
    const set = imageSet(meta.image), size = String(meta.image).match(/(\d{3,4})x(\d{3,4})/)
    const [w, h] = set?.width ? [set.width, set.height] : size ? [size[1], size[2]] : []
    if (w) tags.push(`<meta property="og:image:width" content="${w}">`, `<meta property="og:image:height" content="${h}">`)
    if (meta.imageAlt) tags.push(`<meta property="og:image:alt" content="${escape(meta.imageAlt)}">`)
    tags.push(`<meta name="twitter:card" content="summary_large_image">`)
  }
  if (page.type === 'home') tags.push(`<script>${redirectScript(base, meta.slugs || [], meta.categories || [])}</script>`)
  html = html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escape(meta.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${escape(meta.description)}">\n` + tags.join('\n'))
  // The film poster is only on the home page, the sketch tool's styles only on its own page.
  if (page.type !== 'home') html = html.replace(/<link rel="preload" as="image"[^>]*>\n/g, '')
  if (page.type !== 'sketch') html = html.replace(/<link rel="stylesheet" href="css\/sketch\.css">\n/, '')
  return html
}

// Lists the projects on the Prosjekter block: all of them, or one category.
function applyList(html, page, live, ctx, site, template) {
  const cats = usedCategories(site.categories, live)
  const key = page.type === 'category' ? page.key : ''
  const shown = key ? live.filter(p => p.category === key) : live
  const label = site.categories?.[key] || ''
  const {heading, intro} = key ? categoryText(site, key) : {}
  const count = shown.length + (shown.length === 1 ? ' prosjekt' : ' prosjekter')
  const empty = `<p class="h26-empty" data-empty hidden>Ingen prosjekter passer til søket. <a href="${escape(ctx.link({type: 'list'}))}" data-reset-search>Vis alle prosjekter</a></p>`
  const block = /(<div class="screen" data-screen="prosjekter"[^>]*>)([\s\S]*?)(\n    <\/div>\s*<!--)/
  return html.replace(block, (_, open, body, end) => {
    if (key) body = body
      .replace(/(<header class="h26-page-head h26-shell">\s*<div>\s*<h1>)[\s\S]*?(<\/h1>)/, (_, a, b) => a + escape(heading) + b)
      .replace(/(<\/h1>\s*<\/div>\s*<p>)[\s\S]*?(<\/p>)/, (m, a, b) => intro ? a + escape(intro) + b : m)
      .replace('<header class="h26-page-head h26-shell">', () => `<nav class="h26-shell h26-detail-top path-links" aria-label="Brødsmuler"><a href="#hjem">Forside</a> / <a href="#prosjekter">Prosjekter</a> / <span aria-current="page">${escape(label)}</span></nav>\n      <header class="h26-page-head h26-shell">`)
      .replace(/(<h2 class="visually-hidden" id="all-projects-title">)[\s\S]*?(<\/h2>)/, (_, a, b) => a + escape(`Prosjekter i kategorien ${label}`) + b)
    body = body
      .replace(/(<nav class="portfolio-categories"[^>]*>)[\s\S]*?(<\/nav>)/, (_, a, b) => a + categoryLinks(cats, key, ctx) + b)
      .replace(/(<output data-result-count[^>]*>)[\s\S]*?(<\/output>)/, (_, a, b) => a + count + b)
      .replace(/(<div class="h26-project-list" data-proj-grid>)(<\/div>)/, (_, a, b) => a + projectList(shown, ctx) + empty + b)
    return open + body + end
  })
}

// Keeps the header, footer and lightbox and only the given block inside <main>.
export function keepScreen(html, name) {
  return html.replace(/(<main\b[^>]*>)([\s\S]*?)(<\/main>)/, (_, open, body, close) => {
    const m = body.match(new RegExp(`\\n    <div class="screen[^"]*" data-screen="${name}"[^>]*>[\\s\\S]*?\\n    </div>(?=\\s*(<!--|$))`))
    if (!m) throw new Error('Fant ikke blokken ' + name + ' i malen')
    return open + m[0].replace(/^(\n    <div class=")screen[^"]*"/, '$1screen is-active"') + '\n\n  ' + close
  })
}

// #prosjekt/<adresse> and the other old screen links become page addresses; assets get the base path.
export function rewriteLinks(html, page, base) {
  const prefix = /^(assets|css|js|content)\//
  return html
    .replace(/(\shref=")#([^"]*)"/g, (m, a, hash) => {
      const t = hashTarget(hash)
      if (!t) return m
      const href = samePage(t.page, page) && t.anchor ? '#' + t.anchor : base + pagePath(t.page) + (t.anchor ? '#' + t.anchor : '')
      return a + escape(href) + '"'
    })
    .replace(/(\s(?:src|href|poster|data-src)=")([^"]*)"/g, (m, a, value) => prefix.test(value) ? a + base + value + '"' : m)
    .replace(/(\ssrcset=")([^"]*)"/g, (m, a, value) => a + value.split(/,\s*/).map(c => prefix.test(c) ? base + c : c).join(', ') + '"')
}

function markCurrent(html, page) {
  const key = navKey(page)
  return html.replace(/<a\b([^>]*?)\sdata-nav="(\w+)"([^>]*)>/g, (m, before, nav, after) =>
    nav === key ? `<a${before} data-nav="${nav}" aria-current="page"${after}>` : m)
}

function applyScripts(html, page, data, base) {
  const list = ['js/app.js', ...(PAGE_SCRIPTS[page.type] || [])]
  const tags = (data ? `<script>${data}</script>\n` : '') + list.map(src => `<script defer src="${base}${src}"></script>`).join('\n')
  return html.replace(/(?:<script\b[^>]*src="js\/[^"]+"><\/script>\n)+(?=<\/body>)/, () => tags + '\n')
}

// opts.img maps an image path to the URL to show (the preview points uploads elsewhere).
// opts.base overrides the base path taken from settings.siteUrl.
export function renderPage(template, {site, projects, pages = []}, page, opts = {}) {
  const base = opts.base ?? basePath(site.settings?.siteUrl)
  const raw = opts.img || (x => x)
  const img = path => { const url = raw(path); return /^(assets|content)\//.test(url) ? base + url : url }
  const live = publishedProjects(projects)
  if (page.type === 'project' && !live.some(p => p.slug === page.slug)) page = {type: 'list'}
  if (page.type === 'category' && !Object.hasOwn(usedCategories(site.categories, live), page.key)) page = {type: 'list'}
  const livePages = publishedPages(pages)
  const own = page.type === 'page' ? livePages.find(p => p.slug === page.slug) : null
  if (page.type === 'page' && !own) page = {type: 'notfound'}
  const link = target => base + pagePath(target)
  const buildingTypes = (site.contact?.buildingTypes || []).map(name => String(name ?? '').trim()).filter(Boolean)
  const ctx = {img, link, categories: site.categories || {}, buildingTypes}
  const contact = site.contact
  let html = template
  html = applyNav(html, site.nav, livePages)
  html = applyHome(html, site.home, live, img)
  html = applyAbout(html, site.about, contact, img)
  html = applyContact(html, contact)
  html = applyFooter(html, site.settings)
  if (page.type === 'list' || page.type === 'category') html = applyList(html, page, live, ctx, site, template)
  if (page.type === 'project') {
    const p = live.find(x => x.slug === page.slug)
    html = html.replace(/(<div class="screen" data-screen="prosjekt"[^>]*>)(<\/div>)/, (_, open) => open + projectView(p, live, ctx) + '\n    </div>')
  }
  if (page.type === 'page') html = html.replace(/\n*  <\/main>/, () => `\n\n    <div class="screen" data-screen="${SCREEN.page}" data-screen-label="${escape(own.title)}">${pageView(own, {...ctx, contact}, live)}\n    </div>\n\n  </main>`)
  if (page.type === 'notfound') html = html.replace(/\n*  <\/main>/, () => `\n\n    <div class="screen" data-screen="${SCREEN.notfound}" data-screen-label="Fant ikke siden">${notFoundView()}\n    </div>\n\n  </main>`)
  html = fillContact(html, contactValues(contact))
  html = keepScreen(html, SCREEN[page.type])
  // The home page opens the sketch tool from its own card under the heading, so the header button would repeat it.
  if (page.type === 'home') html = html.replace(/\n\s*<a class="h26-header-contact"[^>]*>[\s\S]*?<\/a>/, '')
  const meta = {...pageMeta(page, {site, projects: live, pages: livePages}, template), slugs: live.map(p => p.slug), categories: Object.keys(usedCategories(site.categories, live))}
  html = applyHead(html, site, page, meta, base)
  const structured = page.type === 'home' ? homeData(site) : page.type === 'category' ? categoryData(site, page.key)
    : page.type === 'project' ? projectData(site, live.find(x => x.slug === page.slug), meta) : ''
  if (structured) html = html.replace('</head>', () => structured + '\n</head>')
  let data = ''
  if (page.type === 'contact' || page.type === 'sketch') data += 'window.ferroContact=' + scriptJson(contactValues(contact)) + ';'
  if (page.type === 'home') data += 'window.ferroMainFilm=' + scriptJson(site.home.mainFilm ? img(site.home.mainFilm) : '') +
    ';window.ferroHomeScenes=' + scriptJson(homeScenes(site.home, live, img, slug => link({type: 'project', slug}))) + ';'
  html = applyScripts(html, page, data, base)
  html = rewriteLinks(html, page, base)
  html = markCurrent(html, page)
  html = html.replace(/<html lang="nb"([^>]*)>/, (_, attrs) => `<html lang="nb"${attrs} data-legacy data-page="${SCREEN[page.type]}" data-base="${escape(base)}">`)
  return html
}
