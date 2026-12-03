import {categoryPageFields} from '../../lib/schema.mjs'
import {renderFields} from './fields.js'
import {h, nextId, dialog, toast, announce} from '../dom.js'
import {sortable, moveInPlace} from '../sortable.js'
import {slugifyName} from '../images.js'
import {store, siteDoc} from '../store.js'

// Where a category is in use: by projects, the home page's building types and the category pages.
function usesOf(key) {
  const site = siteDoc().current
  const projects = [...store.docs.values()].filter(d => d.kind === 'project' && d.current.category === key).length
  const other = (site.home?.building?.items || []).some(r => r?.category === key) || (site.categoryPages || []).some(r => r?.category === key)
  return {projects, other}
}

// The names of the categories, in the order of the links above the project list.
function renderNames(ctx) {
  const site = siteDoc().current
  const rows = Object.entries(site.categories || {})
  const write = () => { site.categories = Object.fromEntries(rows) }
  const move = (from, to) => {
    const name = rows[from][1]
    if (!moveInPlace(rows, from, to)) return
    write()
    announce(`${name} er flyttet til plass ${to + 1} av ${rows.length}.`)
    ctx.changed(true, {focus: `categories.${rows[to][0]}`})
  }
  const list = h('ol', {class: 'rows'}, rows.map(([key, label], i) => {
    const id = nextId('c')
    const {projects} = usesOf(key)
    return h('li', {class: 'row row-inline', dataset: {path: `categories.${key}`}},
      h('div', {class: 'field'},
        h('label', {for: id, class: 'sr-only'}, `Navn på kategorien ${label}`),
        h('input', {type: 'text', id, value: label, maxlength: 40, oninput: e => { rows[i][1] = e.target.value; write(); ctx.changed(false) }}),
        h('p', {class: 'hint'}, `Adresse: /prosjekter/kategori/${key}/ · ${projects} ${projects === 1 ? 'prosjekt' : 'prosjekter'}`),
        h('p', {class: 'field-error', hidden: true})),
      h('div', {class: 'row-tools'},
        h('span', {class: 'drag', title: 'Dra for å flytte', 'aria-hidden': 'true'}, '⋮⋮'),
        h('button', {type: 'button', class: 'icon', 'aria-label': `Flytt ${label} opp`, disabled: i === 0, onclick: () => move(i, i - 1)}, '↑'),
        h('button', {type: 'button', class: 'icon', 'aria-label': `Flytt ${label} ned`, disabled: i === rows.length - 1, onclick: () => move(i, i + 1)}, '↓'),
        h('button', {type: 'button', class: 'icon icon-danger', 'aria-label': `Fjern ${label}`, onclick: () => remove(key, label)}, '✕')))
  }))
  sortable(list, {onMove: move})

  async function remove(key, label) {
    const {projects, other} = usesOf(key)
    if (projects || other) {
      return toast(projects ? `«${label}» brukes av ${projects} ${projects === 1 ? 'prosjekt' : 'prosjekter'}. Flytt dem til en annen kategori først.`
        : `«${label}» brukes under «Hva vi bygger» eller på en kategoriside. Fjern den der først.`, 'error')
    }
    const ok = await dialog({title: 'Fjerne kategorien?', danger: true, body: h('p', {}, `«${label}» blir fjernet. Ingen prosjekter bruker den.`),
      buttons: [{label: 'Avbryt', value: false}, {label: 'Fjern', danger: true, value: true}]})
    if (!ok) return
    const at = rows.findIndex(([k]) => k === key)
    rows.splice(at, 1)
    write()
    ctx.changed(true)
  }

  async function add() {
    const input = h('input', {type: 'text', id: 'new-category', maxlength: 40})
    setTimeout(() => input.focus(), 50)
    const name = await dialog({title: 'Ny kategori', body: h('div', {class: 'field'}, h('label', {for: 'new-category'}, 'Navn på kategorien'), input,
      h('p', {class: 'hint'}, 'For eksempel Garasjer. Kategorien får sin egen side når et publisert prosjekt bruker den.')),
      buttons: [{label: 'Avbryt', value: null}, {label: 'Legg til', primary: true, value: () => input.value.trim()}]})
    if (!name) return
    let key = slugifyName(name), n = 2
    while (rows.some(([k]) => k === key) || key === 'kategori') key = `${slugifyName(name)}-${n++}`
    rows.push([key, name])
    write()
    ctx.changed(true, {focus: `categories.${key}`})
  }

  return h('fieldset', {class: 'group group-list', dataset: {path: 'categories'}},
    h('legend', {}, 'Navn på kategoriene', h('span', {class: 'count'}, ` (${rows.length})`)),
    h('p', {class: 'hint'}, 'Navnene vises på prosjektkortene, i lenkene over prosjektlisten og i skjemaet for et prosjekt. Rekkefølgen her er rekkefølgen på lenkene.'),
    h('p', {class: 'field-error', hidden: true}),
    list,
    h('button', {type: 'button', class: 'btn btn-small', onclick: add}, '+ Ny kategori'))
}

export const categoriesSection = {
  id: 'kategorier', label: 'Kategorier', hash: '#prosjekter', base: [],
  intro: 'Navnene på prosjektkategoriene, og overskriften og innledningen på sidene for hver kategori, for eksempel Vaskehaller. Skriv bare det prosjektene i kategorien viser.',
  render: ctx => [renderNames(ctx), ...renderFields(categoryPageFields, siteDoc().current, ctx, [])],
}
