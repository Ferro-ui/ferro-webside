// «Sider»: own pages built from blocks (content/pages/<adresse>.json).

import {pageFields, RESERVED_PAGE_SLUGS} from '../../lib/schema.mjs'
import {newPage, pageFile} from '../../lib/content.mjs'
import {clone} from '../../lib/util.mjs'
import {renderFields} from './fields.js'
import {h, dialog, toast} from '../dom.js'
import {store, pageDocs, addDoc, change, isDirty, hasDraft, differsFromPublished} from '../store.js'
import {slugifyName} from '../images.js'

export function pageBadges(doc) {
  return h('span', {class: 'badges'},
    doc.publishedText == null ? h('span', {class: 'badge badge-new'}, 'Ny') : '',
    doc.current.published === false ? h('span', {class: 'badge'}, 'Skjult') : '',
    doc.current.inMenu === true ? h('span', {class: 'badge'}, 'I menyen') : '',
    hasDraft(doc) ? h('span', {class: 'badge badge-draft'}, 'Utkast') : '',
    isDirty(doc) ? h('span', {class: 'badge badge-dirty'}, 'Ulagret') : '',
    !isDirty(doc) && !hasDraft(doc) && differsFromPublished(doc) ? h('span', {class: 'badge badge-dirty'}, 'Ikke publisert') : '')
}

// A free address made from a title: not reserved and not used by another page.
function freeSlug(title) {
  const base = slugifyName(title) || 'side'
  const used = new Set(pageDocs().map(d => d.current.slug))
  let slug = base, n = 2
  while (used.has(slug) || RESERVED_PAGE_SLUGS.includes(slug) || store.docs.has(pageFile(slug))) slug = `${base}-${n++}`
  return slug
}

export function renderPageList({open, remove}) {
  const docs = pageDocs()
  const create = async () => {
    const input = h('input', {type: 'text', id: 'new-page-title', maxlength: 100})
    setTimeout(() => input.focus(), 50)
    const title = await dialog({title: 'Ny side', body: h('div', {class: 'field'}, h('label', {for: 'new-page-title'}, 'Tittel på siden'), input,
      h('p', {class: 'hint'}, 'Siden blir lagret som skjult til du slår på «Vis på nettstedet» og publiserer.')),
      buttons: [{label: 'Avbryt', value: null}, {label: 'Opprett', primary: true, value: () => input.value.trim()}]})
    if (!title) return
    open(addDoc(newPage(freeSlug(title), title), 'page'))
  }
  const duplicate = doc => {
    const copy = clone(doc.current)
    const title = (copy.title || copy.slug) + ' (kopi)'
    Object.assign(copy, {title, slug: freeSlug(title), published: false, inMenu: false})
    const made = addDoc(copy, 'page')
    toast('Kopien er laget. Den er skjult til du publiserer den.', 'ok')
    open(made)
  }
  return [
    h('div', {class: 'list-actions'}, h('button', {type: 'button', class: 'btn btn-primary', onclick: create}, '+ Ny side')),
    docs.length ? h('ol', {class: 'project-list page-list'}, docs.map(doc => {
      const id = 'pub-' + doc.current.slug
      return h('li', {class: 'project-row'},
        h('button', {type: 'button', class: 'project-open', onclick: () => open(doc)},
          h('strong', {}, doc.current.title || doc.current.slug),
          h('span', {class: 'hint'}, '/' + doc.current.slug + '/'),
          pageBadges(doc)),
        h('div', {class: 'page-tools'},
          h('label', {class: 'toggle', for: id}, h('input', {type: 'checkbox', id, checked: doc.current.published === true,
            onchange: e => { doc.current.published = e.target.checked; change(doc, 'structure') }}), ' Vis på nettstedet'),
          h('button', {type: 'button', class: 'btn btn-small', onclick: () => duplicate(doc)}, 'Kopier'),
          h('button', {type: 'button', class: 'btn btn-small btn-danger', onclick: () => remove(doc)}, 'Slett')))
    })) : h('p', {class: 'note'}, 'Ingen egne sider ennå. Trykk «+ Ny side» for å lage en, for eksempel om en tjeneste eller et område dere bygger i.'),
    h('p', {class: 'hint'}, 'En side bygges av blokker: tekst, bilder, galleri, fakta, prosjekter og kontaktknapp. Den får samme utseende som resten av nettstedet.'),
  ]
}

export function renderPageEdit(doc, ctx) {
  const published = h('input', {type: 'checkbox', id: 'page-published', checked: doc.current.published === true,
    onchange: e => { doc.current.published = e.target.checked; ctx.changed(true) }})
  return [
    h('div', {class: 'field field-boolean field-published'},
      h('label', {for: 'page-published'}, published, ' Vis på nettstedet'),
      h('p', {class: 'hint'}, 'Slå av for å skjule siden uten å slette den. Endringen gjelder når du publiserer.')),
    ...renderFields(pageFields(), doc.current, ctx),
  ]
}

export function confirmDeletePage(doc) {
  return dialog({
    title: 'Slette siden?', danger: true,
    body: h('div', {}, h('p', {}, `«${doc.current.title || doc.current.slug}» blir fjernet fra nettstedet og fra listen her.`),
      h('p', {class: 'hint'}, 'Tidligere versjoner finnes fortsatt i historikken på GitHub. Vil du bare skjule den, slå av «Vis på nettstedet» i stedet.')),
    buttons: [{label: 'Avbryt', value: false}, {label: 'Slett siden', danger: true, value: true}],
  })
}

export const pagesSection = {id: 'sider', label: 'Sider', hash: '#hjem', intro: 'Egne sider du bygger av blokker. De får sin egen adresse og kan stå i menyen øverst.'}
