// Project cards, the project list and the project page. The build and the admin preview use the same functions.
// ctx: {img: path -> URL to show, link: page -> href, categories: {key: label}}.

import {escape} from '../util.mjs'
import {srcsetFor, dimsFor, imageSet, smallCopy, SIZES} from './images.mjs'
import {galleryItems, focusStyle} from '../gallery.mjs'

const pic = (path, sizes, ctx) => `src="${escape(ctx.img(path))}"${srcsetFor(path, ctx.img, sizes)}${dimsFor(path)}`
const arrow = '<span aria-hidden="true">→</span>'
// The corner hint on gallery photos: they open larger.
const zoomHint = '<span class="h26-gallery-zoom" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" focusable="false"><path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Vis større</span>'

// Gallery tiles: the column count follows the number of photos (see .h26-gallery in css/home-2026.css).
// layout 'feature' makes the first photo twice as large.
export function gallerySizes(count, i, layout = '') {
  const big = i === 0 && layout === 'feature'
  const phone = count === 1 || big || (i === 0 && [3, 5, 7].includes(count)) ? '92vw' : '46vw'
  const tablet = count === 7 || count === 8 ? (i === 0 && (count === 7 || big) ? '92vw' : '46vw') : null
  const cols = count === 1 ? 1.5 : [2, 4].includes(count) ? 2 : [7, 8].includes(count) ? 4 : 3
  const share = Math.min(1, (i === 0 && ([5, 7].includes(count) || big) ? 2 : 1) / cols)
  return `(max-width: 760px) ${phone}${tablet ? `, (max-width: 979px) ${tablet}` : ''}, (max-width: 1520px) ${Math.round(94 * share)}vw, ${Math.round(1440 * share)}px`
}

// Words the search box on the project list matches against.
export const searchText = (p, categories) =>
  [p.title, p.sted, p.client, p.lead, categories[p.category], String(p.slug || '').replaceAll('-', ' ')].filter(Boolean).join(' ').toLocaleLowerCase('nb')

export function projectCard(p, ctx, {level = 3, search = false} = {}) {
  const image = p.hero ? `<img ${pic(p.hero, SIZES.card, ctx)}${focusStyle(p.heroFocus)} alt="" loading="lazy" decoding="async">` : ''
  return `<a class="h26-project h26-project-link" href="${escape(ctx.link({type: 'project', slug: p.slug}))}"${search ? ` data-search="${escape(searchText(p, ctx.categories))}"` : ''}>${image}` +
    `<p class="h26-metadata">${escape(p.sted)} · ${escape(ctx.categories[p.category])}</p>` +
    `<h${level}>${escape(p.title)}</h${level}><p>${escape(p.lead)}</p></a>`
}

function projectRow(p, ctx) {
  return `<a class="h26-project-row" href="${escape(ctx.link({type: 'project', slug: p.slug}))}" data-search="${escape(searchText(p, ctx.categories))}"><span class="h26-row-title">${escape(p.title)}</span>` +
    `<span class="h26-row-meta">${escape(p.sted)} · ${escape(ctx.categories[p.category])}</span><span class="h26-row-lead">${escape(p.lead)}</span></a>`
}

// Projects with a photo fill the card grid; the rest follow as one list below it, so no row is ragged.
export function projectList(projects, ctx) {
  const withPhoto = projects.filter(p => p.hero), without = projects.filter(p => !p.hero)
  const rows = without.length ? `<div class="h26-project-rows">${withPhoto.length ? '<h3 class="h26-rows-title">Flere prosjekter</h3>' : ''}${without.map(p => projectRow(p, ctx)).join('')}</div>` : ''
  return withPhoto.map(p => projectCard(p, ctx, {search: true})).join('') + rows
}

// The category links above the list. current: a category key, or '' for all projects.
export function categoryLinks(categories, current, ctx) {
  const link = (key, label) => `<a href="${escape(ctx.link(key ? {type: 'category', key} : {type: 'list'}))}"${key === current ? ' aria-current="page"' : ''}>${escape(label)}</a>`
  return link('', 'Alle') + Object.entries(categories).map(([key, label]) => link(key, label)).join('')
}

// The facts box: Sted, Kategori (unless the project names its use), Byggherre, the project's own rows, Byggetid.
export function projectFacts(p, categories) {
  const facts = new Map([['Sted', p.sted]])
  const own = (p.facts || []).filter(row => row?.label)
  if (!own.some(row => row.label === 'Bruk')) facts.set('Kategori', categories[p.category])
  if (p.client) facts.set('Byggherre', p.client)
  for (const row of own) facts.set(row.label, row.value || '')
  if (p.byggetid) facts.set('Byggetid', p.byggetid)
  return [...facts]
}

// The Byggtype on the Kontakt form that is closest to each project category. Bolig has none.
export const CATEGORY_BUILDING = {handel: 'Næringslokaler', kontor: 'Kontor', industri: 'Produksjonslokaler', lager: 'Lagerhall', vask: 'Vaskehall', landbruk: 'Landbruk'}

// The Kontakt page, with ?bygg= when the form has the matching Byggtype (ctx.buildingTypes).
export function inquiryHref(p, ctx) {
  const type = CATEGORY_BUILDING[p.category]
  const href = ctx.link({type: 'contact'})
  return type && (ctx.buildingTypes || []).includes(type) ? href + '?bygg=' + encodeURIComponent(type) : href
}

// Up to three other projects: same category first, then those with a photo.
export function relatedProjects(p, projects) {
  const rank = q => Number(q.category === p.category) * 2 + Number(!!q.hero)
  return projects.filter(q => q.slug !== p.slug).map((q, i) => [q, i]).sort(([a, i], [b, j]) => rank(b) - rank(a) || i - j).map(([q]) => q).slice(0, 3)
}

// The photo grid that opens the photo viewer (js/app.js). Used on project pages and own pages.
// items: [{src, alt, focus}]; a photo without a description is named «<title>, bilde N» by the viewer.
export function galleryGrid(items, title, ctx, layout = '') {
  const count = items.length
  return `<div class="h26-gallery${layout === 'feature' ? ' h26-gallery--feature' : ''}" data-count="${count}" data-title="${escape(title)}">` +
    items.map(({src, alt, focus}, i) => `<button type="button" class="h26-gallery-item" data-gallery-img data-src="${escape(ctx.img(src))}" data-thumb="${escape(ctx.img(smallCopy(src)))}"` +
      `${alt ? ` data-alt="${escape(alt)}"` : ''} aria-haspopup="dialog" aria-label="Vis bilde ${i + 1} fra ${escape(title)} i større format${alt ? ': ' + escape(alt) : ''}">` +
      `<img ${pic(src, gallerySizes(count, i, layout), ctx)}${focusStyle(focus)} alt="" loading="lazy" decoding="async">${zoomHint}</button>`).join('') +
    '</div>'
}

export function projectView(p, projects, ctx) {
  const body = (p.body || []).filter(Boolean), specs = (p.specs || []).filter(Boolean), gallery = galleryItems(p.gallery)
  const factRows = projectFacts(p, ctx.categories).map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join('')
  const categoryLink = `<a class="h26-text-link" href="${escape(ctx.link({type: 'category', key: p.category}))}">Flere bygg i kategorien ${escape(ctx.categories[p.category])} ${arrow}</a>`
  const ask = escape(inquiryHref(p, ctx))
  const askLink = `<a class="h26-text-link h26-ask-link" href="${ask}">Spør om et lignende bygg ${arrow}</a>`
  const set = p.hero ? imageSet(p.hero) : null
  const small = !!(set?.width && set.width < 1000) // a small photo is shown at its own size, beside the text
  const hero = p.hero ? `<img class="h26-detail-hero${small ? ' h26-detail-hero--small' : ''}" ${pic(p.hero, small ? '(max-width: 760px) 92vw, 560px' : SIZES.wide, ctx)}${focusStyle(p.heroFocus)} alt="${escape(p.heroAlt || p.title + ' i ' + p.sted)}" decoding="async" fetchpriority="high">` : ''
  const photo = small ? `<div class="h26-detail-photo">${hero}</div>` : '', withPhoto = small ? ' h26-detail-body--with-photo' : ''
  const quote = p.quote?.text ? `<figure class="h26-shell detail-quote"><blockquote>«${escape(p.quote.text)}»</blockquote><figcaption>${escape(p.quote.name)} · ${escape(p.quote.org)}</figcaption></figure>` : ''
  const related = relatedProjects(p, projects)
  return `<nav class="h26-shell h26-detail-top path-links" aria-label="Brødsmuler"><a href="${escape(ctx.link({type: 'home'}))}">Forside</a> / <a href="${escape(ctx.link({type: 'list'}))}">Prosjekter</a> / <span aria-current="page">${escape(p.title)}</span></nav>` +
    `<header class="h26-page-head h26-shell"><h1>${escape(p.headline || p.title)}</h1><p>${escape(p.lead)}</p></header>` +
    (hero && !small ? `<div class="h26-shell">${hero}</div>` : '') +
    (body.length || specs.length
      ? `<section class="h26-section h26-shell h26-detail-body${withPhoto}">${photo}<div class="h26-detail-text">${body.map(t => `<p>${escape(t)}</p>`).join('')}` +
        (specs.length ? `<h2>Leveransen</h2><ul class="h26-build-list h26-spec-list">${specs.map(s => `<li>${escape(s)}</li>`).join('')}</ul>` : '') +
        `${categoryLink}</div><aside><h2>Fakta</h2><dl class="h26-facts">${factRows}</dl>${askLink}</aside></section>`
      : `<section class="h26-section h26-shell h26-detail-body h26-detail-body--compact${withPhoto}" aria-label="Fakta">${photo}<div class="h26-facts-block"><dl class="h26-facts h26-facts--row">${factRows}</dl>${askLink}${categoryLink}</div></section>`) +
    (gallery.length ? `<section class="h26-shell h26-detail-gallery" aria-label="Bildegalleri"><h2>Bildegalleri</h2>${galleryGrid(gallery, p.title, ctx, p.galleryLayout)}</section>` : '') +
    quote +
    `<section class="h26-section h26-shell"><div class="h26-section-head"><h2>Flere prosjekter</h2><a class="archive-link" href="${escape(ctx.link({type: 'list'}))}">Se alle prosjekter ${arrow}</a></div><div class="h26-project-list">${related.map(q => projectCard(q, ctx)).join('')}</div></section>` +
    `<section class="h26-contact"><div class="h26-section h26-shell h26-contact-layout"><h2>Har du et lignende prosjekt?</h2><div class="h26-contact-links h26-contact-links--stack"><a class="h26-button h26-button-light" href="${ask}">Send forespørsel ${arrow}</a><a class="h26-button h26-button-quiet" href="${escape(ctx.link({type: 'sketch'}))}">Skisser ditt bygg ${arrow}</a><a class="h26-button h26-button-quiet" href="tel:+4795837123" data-contact="phone" data-prefix="Ring ">Ring 958 37 123</a></div></div></section>`
}
