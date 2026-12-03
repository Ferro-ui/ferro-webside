import {projectFields} from '../../lib/schema.mjs'
import {newProject, PROJECT_DIR} from '../../lib/content.mjs'
import {renderFields} from './fields.js'
import {h, dialog, toast, announce} from '../dom.js'
import {sortable, reorder} from '../sortable.js'
import {SORTS, sortForAdmin, projectDate, dateLabel, orderValues, ordersAfterMove, matchesFilter} from '../../lib/project-sort.mjs'
import {store, siteDoc, projectDocs, addProject, change, isDirty, hasDraft, differsFromPublished} from '../store.js'
import {slugifyName} from '../images.js'

export function badges(doc) {
  return h('span', {class: 'badges'},
    doc.publishedText == null ? h('span', {class: 'badge badge-new'}, 'Ny') : '',
    doc.current.published === false ? h('span', {class: 'badge'}, 'Skjult') : '',
    hasDraft(doc) ? h('span', {class: 'badge badge-draft'}, 'Utkast') : '',
    isDirty(doc) ? h('span', {class: 'badge badge-dirty'}, 'Ulagret') : '',
    !isDirty(doc) && !hasDraft(doc) && differsFromPublished(doc) ? h('span', {class: 'badge badge-dirty'}, 'Ikke publisert') : '')
}

const VIEW_KEY = 'ferro-admin:project-view'
const view = (() => {
  try { return {mode: 'manual', category: '', text: '', ...JSON.parse(sessionStorage.getItem(VIEW_KEY) || '{}')} } catch { return {mode: 'manual', category: '', text: ''} }
})()
const saveView = () => { try { sessionStorage.setItem(VIEW_KEY, JSON.stringify(view)) } catch {} }
let undo = null   // the orders before «Bruk denne rekkefølgen», for «Angre»

const shortDate = iso => new Date(iso).toLocaleDateString('nb-NO', {day: 'numeric', month: 'short', year: 'numeric'})

// Gives the projects in `docs` the given order values (10, 20, 30 … by default) and redraws once.
function applyOrder(docs, values = orderValues(docs.length)) {
  let last = null
  docs.forEach((d, k) => { if (d.current.order !== values[k]) { d.current.order = values[k]; change(d, 'quiet'); last = d } })
  if (last) change(last, 'structure')
}

export function renderProjectList({open}) {
  const cats = siteDoc().current.categories
  const holder = h('div', {class: 'project-list-holder'})
  const changedOf = doc => doc.touchedAt || store.changed?.[doc.path] || ''
  const sortSelect = h('select', {id: 'project-sort', onchange: e => { view.mode = e.target.value; saveView(); draw() }},
    Object.entries(SORTS).map(([value, label]) => h('option', {value, selected: value === view.mode}, label)))
  const catSelect = h('select', {id: 'project-category', onchange: e => { view.category = e.target.value; saveView(); draw() }},
    h('option', {value: ''}, 'Alle kategorier'), Object.entries(cats).map(([value, label]) => h('option', {value, selected: value === view.category}, label)))
  const textInput = h('input', {type: 'search', id: 'project-filter', placeholder: 'Navn eller sted', autocomplete: 'off', value: view.text,
    oninput: e => { view.text = e.target.value; saveView(); draw() }})

  function draw() {
    const all = sortForAdmin(projectDocs(), view.mode, {data: d => d.current, changed: changedOf})
    const filtered = view.category || view.text.trim()
    const shown = all.filter(d => matchesFilter(d.current, view, cats))
    const manual = view.mode === 'manual'
    const canMove = manual && !filtered
    const move = (from, to) => {
      const docs = projectDocs()
      const moved = docs[from]
      applyOrder(reorder(docs, from, to), ordersAfterMove(docs.map(d => d.current.order), from, to))
      announce(`${moved.current.title || moved.current.slug} er flyttet til plass ${to + 1} av ${docs.length}.`)
    }
    const list = h('ol', {class: 'project-list' + (canMove ? ' is-sortable' : '')}, shown.map((doc, i) => {
      const date = projectDate(doc.current)
      const changed = changedOf(doc)
      const title = doc.current.title || doc.current.slug
      return h('li', {class: 'project-row'},
        canMove ? h('span', {class: 'drag', title: 'Dra for å flytte', 'aria-hidden': 'true'}, '⋮⋮') : '',
        h('button', {type: 'button', class: 'project-open', onclick: () => open(doc)},
          h('strong', {}, title),
          h('span', {class: 'hint'}, [doc.current.sted, cats[doc.current.category]].filter(Boolean).join(' · ')),
          h('span', {class: 'project-dates'}, [date ? 'Ferdig ' + dateLabel(date) : 'Ferdig: ukjent', changed ? 'Endret ' + shortDate(changed) : ''].filter(Boolean).join(' · ')),
          badges(doc)),
        canMove ? h('div', {class: 'row-tools'},
          h('button', {type: 'button', class: 'icon', 'aria-label': `Flytt ${title} opp`, disabled: i === 0, onclick: () => move(i, i - 1)}, '↑'),
          h('button', {type: 'button', class: 'icon', 'aria-label': `Flytt ${title} ned`, disabled: i === shown.length - 1, onclick: () => move(i, i + 1)}, '↓')) : '')
    }))
    if (canMove) sortable(list, {onMove: move})
    const note = !manual
      ? h('div', {class: 'note sort-note'},
          h('p', {}, 'Listen er sortert bare her i admin. Prosjektsiden viser fortsatt rekkefølgen fra «Rekkefølge på nettstedet».'),
          h('button', {type: 'button', class: 'btn btn-small btn-primary', onclick: () => {
            const docs = projectDocs()
            undo = new Map(docs.map(d => [d, d.current.order]))
            view.mode = 'manual'; saveView()
            applyOrder(all)
            toast('Rekkefølgen er endret. Den gjelder på nettstedet når du publiserer.', 'ok')
          }}, 'Bruk denne rekkefølgen på nettstedet'),
          h('p', {class: 'hint'}, 'Du kan bare flytte prosjekter når listen viser rekkefølgen på nettstedet.'))
      : filtered ? h('p', {class: 'hint'}, 'Tøm filteret for å flytte prosjekter.') : ''
    const undoNote = manual && undo ? h('p', {class: 'note undo-note'}, 'Rekkefølgen fra sorteringen er lagt inn. ',
      h('button', {type: 'button', class: 'btn btn-small', onclick: () => {
        const previous = undo
        undo = null
        let last = null
        for (const [d, order] of previous) if (store.docs.get(d.path) === d && d.current.order !== order) { d.current.order = order; change(d, 'quiet'); last = d }
        if (last) change(last, 'structure'); else draw()
      }}, 'Angre')) : ''
    holder.replaceChildren(note, undoNote, list,
      shown.length ? '' : h('p', {class: 'hint'}, 'Ingen prosjekter passer til filteret.'),
      h('p', {class: 'hint'}, manual ? 'Rekkefølgen her er rekkefølgen på prosjektsiden. Dra i ⋮⋮ eller bruk pilene.' : ''))
  }
  draw()
  return [
    h('div', {class: 'list-actions'}, h('button', {type: 'button', class: 'btn btn-primary', onclick: () => createProject(open)}, '+ Nytt prosjekt')),
    h('div', {class: 'list-controls'},
      h('div', {class: 'field'}, h('label', {for: 'project-sort'}, 'Sorter'), sortSelect),
      h('div', {class: 'field'}, h('label', {for: 'project-category'}, 'Kategori'), catSelect),
      h('div', {class: 'field'}, h('label', {for: 'project-filter'}, 'Finn'), textInput)),
    holder,
  ]
}

async function createProject(open) {
  const input = h('input', {type: 'text', id: 'new-project-title', maxlength: 100})
  const err = h('p', {class: 'field-error', hidden: true})
  const body = h('div', {class: 'field'}, h('label', {for: 'new-project-title'}, 'Navn på prosjektet'), input, err,
    h('p', {class: 'hint'}, 'Prosjektet blir lagret som skjult til du slår på «Vis på nettstedet» og publiserer.'))
  setTimeout(() => input.focus(), 50)
  const title = await dialog({title: 'Nytt prosjekt', body, buttons: [{label: 'Avbryt', value: null}, {label: 'Opprett', primary: true, value: () => input.value.trim()}]})
  if (!title) return
  const used = new Set([...store.docs.values()].filter(d => d.kind === 'project').map(d => d.current.slug))
  let slug = slugifyName(title), n = 2
  while (used.has(slug) || store.docs.has(PROJECT_DIR + slug + '.json')) slug = `${slugifyName(title)}-${n++}`
  const docs = projectDocs()
  const order = Math.max(0, ...docs.map(d => d.current.order || 0)) + 10
  const doc = addProject({...newProject(slug, Object.keys(siteDoc().current.categories)[0], order), title})
  open(doc)
}

export function renderProjectEdit(doc, ctx) {
  const cats = siteDoc().current.categories
  const published = h('input', {type: 'checkbox', id: 'project-published', checked: doc.current.published === true,
    onchange: e => { doc.current.published = e.target.checked; ctx.changed(true) }})
  return [
    h('div', {class: 'field field-boolean field-published'},
      h('label', {for: 'project-published'}, published, ' Vis på nettstedet'),
      h('p', {class: 'hint'}, 'Slå av for å skjule prosjektet uten å slette det. Endringen gjelder når du publiserer.')),
    ...renderFields(editOrder(projectFields(cats)), doc.current, ctx),
  ]
}

// The photo editor takes the place of the main photo field; it edits the main photo and the gallery.
function editOrder(fields) {
  const byKey = Object.fromEntries(fields.map(f => [f.key, f]))
  return fields.flatMap(f => f.key === 'hero' ? [byKey.gallery, byKey.galleryLayout]
    : ['heroAlt', 'heroFocus', 'gallery', 'galleryLayout'].includes(f.key) ? [] : [f])
}

export async function confirmDelete(doc) {
  return dialog({
    title: 'Slette prosjektet?', danger: true,
    body: h('div', {}, h('p', {}, `«${doc.current.title || doc.current.slug}» blir fjernet fra nettstedet og fra listen her.`),
      h('p', {class: 'hint'}, 'Tidligere versjoner finnes fortsatt i historikken på GitHub. Vil du bare skjule det, slå av «Vis på nettstedet» i stedet.')),
    buttons: [{label: 'Avbryt', value: false}, {label: 'Slett prosjektet', danger: true, value: true}],
  })
}

export {toast}
