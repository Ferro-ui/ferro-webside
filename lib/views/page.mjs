// Own pages (content/pages/<adresse>.json): a title, an optional intro and blocks.
// Each block reuses the site's own markup and classes, so a page looks like the rest of the site.
// Everything the editor writes is escaped; there is no way to put HTML in a page.

import {escape, telHref} from '../util.mjs'
import {srcsetFor, dimsFor, SIZES} from './images.mjs'
import {galleryItems} from '../gallery.mjs'
import {galleryGrid, projectCard} from './projects.mjs'
import {sortProjects} from '../content.mjs'

const arrow = '<span aria-hidden="true">→</span>'
const LIST_ITEM = /^[-*•]\s+/

// Plain text to HTML: a blank line starts a new paragraph, lines starting with "- " make a list,
// and other line breaks are kept.
export function textHtml(text) {
  const groups = String(text ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(g => g.split('\n').map(l => l.trim()).filter(Boolean)).filter(g => g.length)
  let out = ''
  for (const lines of groups) {
    let i = 0
    while (i < lines.length) {
      const item = LIST_ITEM.test(lines[i])
      const run = []
      while (i < lines.length && LIST_ITEM.test(lines[i]) === item) run.push(lines[i++])
      out += item ? `<ul>${run.map(l => `<li>${escape(l.replace(LIST_ITEM, ''))}</li>`).join('')}</ul>` : `<p>${run.map(escape).join('<br>')}</p>`
    }
  }
  return out
}

// The text of a page for search results and llms.txt: the intro, else the first text block.
export const pageSummary = page => String(page.intro || (page.blocks || []).find(b => b?.text)?.text || '').replace(/\s+/g, ' ').trim()

// The first photo on a page, for sharing.
export function pageImage(page) {
  for (const b of page.blocks || []) {
    if ((b?.type === 'image' || b?.type === 'imageText') && b.image) return {image: b.image, alt: b.alt}
    if (b?.type === 'gallery') { const first = galleryItems(b.images)[0]; if (first) return {image: first.src, alt: first.alt} }
  }
  return null
}

const heading = h => h ? `<h2>${escape(h)}</h2>` : ''

const BLOCK_VIEWS = {
  text: b => `<section class="h26-section h26-shell h26-page-text"><div class="h26-detail-text">${heading(b.heading)}${textHtml(b.text)}</div></section>`,

  image: (b, ctx) => {
    if (!b.image) return ''
    const full = b.width === 'full'
    const img = `<img src="${escape(ctx.img(b.image))}"${srcsetFor(b.image, ctx.img, full ? '100vw' : SIZES.wide)}${dimsFor(b.image)} alt="${escape(b.alt)}" loading="lazy" decoding="async">`
    return `<figure class="h26-page-figure${full ? ' h26-page-figure--full' : ' h26-shell'}">${img}${b.caption ? `<figcaption${full ? ' class="h26-shell"' : ''}>${escape(b.caption)}</figcaption>` : ''}</figure>`
  },

  imageText: (b, ctx) => {
    const img = b.image ? `<img class="office-photo" src="${escape(ctx.img(b.image))}"${srcsetFor(b.image, ctx.img)}${dimsFor(b.image)} alt="${escape(b.alt)}" loading="lazy" decoding="async">` : ''
    return `<section class="h26-section h26-shell h26-build-layout h26-page-split${b.side === 'right' ? ' h26-page-split--right' : ''}">${img}<div class="h26-detail-text">${heading(b.heading)}${textHtml(b.text)}</div></section>`
  },

  gallery: (b, ctx, page) => {
    const items = galleryItems(b.images)
    if (!items.length) return ''
    const label = b.heading ? '' : ' aria-label="Bildegalleri"'
    return `<section class="h26-shell h26-detail-gallery h26-page-gallery"${label}>${heading(b.heading)}${galleryGrid(items, b.heading || page.title, ctx, b.layout)}</section>`
  },

  facts: b => {
    const rows = (b.rows || []).filter(r => r?.label)
    if (!rows.length) return ''
    return `<section class="h26-section h26-shell h26-page-facts">${heading(b.heading)}<dl class="h26-facts">${rows.map(r => `<div><dt>${escape(r.label)}</dt><dd>${escape(r.value)}</dd></div>`).join('')}</dl></section>`
  },

  projects: (b, ctx, page, projects) => {
    const bySlug = new Map(projects.map(p => [p.slug, p]))
    const shown = b.source === 'pick' ? (b.projects || []).map(slug => bySlug.get(slug)).filter(Boolean)
      : sortProjects(projects.filter(p => p.category === b.category))
    if (!shown.length) return ''
    const more = b.source !== 'pick' && b.category && ctx.categories[b.category]
      ? `<a class="archive-link" href="${escape(ctx.link({type: 'category', key: b.category}))}">Alle i kategorien ${escape(ctx.categories[b.category])} ${arrow}</a>` : ''
    return `<section class="h26-section h26-shell"><div class="h26-section-head"><h2>${escape(b.heading || 'Prosjekter')}</h2>${more}</div>` +
      `<div class="h26-project-list">${shown.map(p => projectCard(p, ctx)).join('')}</div></section>`
  },

  contact: (b, ctx) => {
    const phone = ctx.contact?.phone || ''
    return `<section class="h26-contact"><div class="h26-section h26-shell h26-contact-layout"><div>${heading(b.heading)}${b.text ? `<p>${escape(b.text)}</p>` : ''}</div>` +
      `<div class="h26-contact-links"><a class="h26-button h26-button-light" href="${escape(ctx.link({type: 'contact'}))}">Send forespørsel ${arrow}</a>` +
      (phone ? `<a class="h26-button h26-button-quiet" href="${escape(telHref(phone))}" data-contact="phone" data-prefix="Ring ">Ring ${escape(phone)}</a>` : '') +
      '</div></div></section>'
  },
}

// ctx: {img, link, categories, contact}; projects: the published projects.
export function pageView(page, ctx, projects) {
  const blocks = (page.blocks || []).map(b => BLOCK_VIEWS[b?.type]?.(b, ctx, page, projects) || '').filter(Boolean)
  return `
      <nav class="h26-shell h26-detail-top path-links" aria-label="Brødsmuler"><a href="${escape(ctx.link({type: 'home'}))}">Forside</a> / <span aria-current="page">${escape(page.title)}</span></nav>
      <header class="h26-page-head h26-shell">
        <div>
          <h1>${escape(page.title)}</h1>
        </div>${page.intro ? `
        <p>${escape(page.intro)}</p>` : ''}
      </header>
      ${blocks.join('\n      ')}`
}
