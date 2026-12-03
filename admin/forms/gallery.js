// The photo editor: the main photo and the gallery as a grid of tiles. Add several photos at
// once (pick them or drag them onto the grid), drag tiles to reorder, describe each photo,
// pick the point that must stay visible when it is cropped («Utsnitt»), and swap a photo
// with the main photo. Photos are written as plain paths until they get a description or a
// focus point (lib/gallery.mjs).

import {h, nextId, toast, announce} from '../dom.js'
import {prepareImage, imageUrl} from '../images.js'
import {sortable, moveInPlace} from '../sortable.js'
import {galleryItem, compactItem, focusFromPoint, focusPoint} from '../../lib/gallery.mjs'

const TYPES = /^image\/(jpeg|png|webp)$/

// def.hero: {src, alt, focus} keys of the main photo in the same object, or absent (own pages).
export function renderGallery(def, obj, ctx, path) {
  const had = Array.isArray(obj[def.key])
  const rows = had ? obj[def.key] : []
  const hero = def.hero
  const at = key => [...path.slice(0, -1), key].join('.')
  const max = def.max || 30
  let focusing = null   // the tile whose focus point is being chosen: an index or 'hero'

  const status = h('p', {class: 'hint gallery-status', 'aria-live': 'polite'})
  const grid = h('ol', {class: 'gallery-grid'})
  const picker = h('input', {type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true, class: 'gallery-files',
    onchange: e => { const files = [...e.target.files]; e.target.value = ''; addFiles(files) }})
  const heroPicker = h('input', {type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, class: 'hero-file',
    onchange: e => { const file = e.target.files[0]; e.target.value = ''; if (file) pickHero(file) }})

  const set = (i, patch) => { rows[i] = compactItem({...galleryItem(rows[i]), ...patch}) }
  const heroItem = () => ({src: obj[hero.src] || '', alt: obj[hero.alt] || '', focus: obj[hero.focus] || ''})
  function setHero(patch) {
    const next = {...heroItem(), ...patch}
    obj[hero.src] = next.src
    obj[hero.alt] = next.alt
    if (next.focus) obj[hero.focus] = next.focus; else delete obj[hero.focus]
  }

  async function addFiles(files) {
    const images = files.filter(f => TYPES.test(f.type))
    if (!images.length) return toast('Velg bilder i JPEG-, PNG- eller WebP-format.', 'error')
    const room = max - rows.length
    if (room <= 0) return toast(`Galleriet har plass til ${max} bilder.`, 'error')
    if (images.length > room) toast(`Bare de ${room} første bildene ble lagt til. Galleriet har plass til ${max}.`, 'info')
    const added = []
    for (const [n, file] of images.slice(0, room).entries()) {
      status.textContent = `Gjør klar bilde ${n + 1} av ${Math.min(images.length, room)} …`
      try { added.push((await prepareImage(file)).path) } catch (e) { toast(`${file.name}: ${e.message}`, 'error') }
    }
    status.textContent = ''
    if (!added.length) return
    const first = rows.length
    obj[def.key] = rows
    rows.push(...added)
    const n = added.length
    announce(`${n} ${n === 1 ? 'bilde' : 'bilder'} lagt til.`)
    toast(`${n} ${n === 1 ? 'bilde er' : 'bilder er'} lagt til. Skriv en kort beskrivelse til hvert bilde. Bildene lastes opp når du lagrer eller publiserer.`, 'ok')
    ctx.changed(true, {focus: `${path.join('.')}.${first}`})
  }

  async function pickHero(file) {
    status.textContent = 'Gjør klar bildet …'
    try {
      const result = await prepareImage(file)
      setHero({src: result.path, focus: ''})
      status.textContent = ''
      if (!obj[hero.alt]) toast('Skriv en kort tekst som beskriver bildet.', 'info')
      ctx.changed(true, {focus: at(hero.alt)})
    } catch (e) { status.textContent = ''; toast(e.message, 'error') }
  }

  const move = (from, to) => {
    if (!moveInPlace(rows, from, to)) return
    announce(`Bilde ${from + 1} er flyttet til plass ${to + 1} av ${rows.length}.`)
    ctx.changed(true, {focus: `${path.join('.')}.${to}`})
  }

  // The photo itself. While choosing the focus point it is shown whole; a click (or the arrow keys) sets the point.
  function media(item, on, onFocus) {
    const img = h('img', {class: 'tile-img', src: imageUrl(item.src), alt: '', draggable: false,
      style: on ? null : `object-position: ${item.focus || '50% 50%'}`})
    const box = h('div', {class: 'tile-media' + (on ? ' is-focusing' : '')}, img)
    if (!on) return box
    const mark = h('span', {class: 'focus-mark', 'aria-hidden': 'true'})
    const place = value => { const p = focusPoint(value); mark.style.left = p.x * 100 + '%'; mark.style.top = p.y * 100 + '%' }
    place(item.focus)
    const choose = value => { box.dataset.focus = value; place(value); onFocus(value) }
    img.addEventListener('click', e => {
      const r = img.getBoundingClientRect()
      choose(focusFromPoint((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height))
    })
    Object.assign(box, {tabIndex: 0})
    box.setAttribute('aria-label', 'Utsnitt. Klikk i bildet, eller bruk piltastene, for å velge det som alltid skal synes.')
    box.addEventListener('keydown', e => {
      const step = {ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05]}[e.key]
      if (!step) return
      e.preventDefault()
      const p = focusPoint(box.dataset.focus || item.focus)
      choose(focusFromPoint(p.x + step[0], p.y + step[1]))
    })
    box.append(mark)
    return box
  }

  function focusTools(key, current, reset) {
    return focusing === key
      ? [h('button', {type: 'button', class: 'btn btn-small btn-primary', onclick: () => { focusing = null; draw() }}, 'Ferdig'),
         h('button', {type: 'button', class: 'btn btn-small', onclick: () => { reset(); focusing = null; draw() }}, 'Midt i bildet')]
      : [h('button', {type: 'button', class: 'btn btn-small', title: 'Velg det som alltid skal synes når bildet beskjæres', onclick: () => { focusing = key; draw() }},
          current ? 'Utsnitt ✓' : 'Utsnitt')]
  }

  function altField(value, pathKey, label, onInput) {
    const id = nextId('g')
    const input = h('input', {type: 'text', id, value, maxlength: 140, autocomplete: 'off', placeholder: 'Hva viser bildet?', oninput: e => onInput(e.target.value)})
    return h('div', {class: 'field tile-alt', dataset: {path: pathKey}}, h('label', {for: id}, label), input, h('p', {class: 'field-error', hidden: true}))
  }

  function heroTile() {
    const item = heroItem()
    const on = focusing === 'hero'
    return h('li', {class: 'gallery-tile is-hero', dataset: {path: at(hero.src)}},
      h('p', {class: 'tile-tag'}, 'Hovedbilde'),
      item.src ? media(item, on, value => { setHero({focus: value}); ctx.changed(false) }) : h('div', {class: 'tile-media tile-empty'}, 'Ingen hovedbilde ennå'),
      h('p', {class: 'field-error', hidden: true}),
      item.src ? altField(item.alt, at(hero.alt), 'Beskrivelse', value => { setHero({alt: value}); ctx.changed(false) }) : '',
      h('div', {class: 'tile-tools'},
        h('button', {type: 'button', class: 'btn btn-small', onclick: () => heroPicker.click()}, item.src ? 'Bytt bilde' : 'Velg bilde'),
        item.src ? focusTools('hero', item.focus, () => { setHero({focus: ''}); ctx.changed(false) }) : '',
        item.src ? h('button', {type: 'button', class: 'icon icon-danger', 'aria-label': 'Fjern hovedbildet', title: 'Fjern hovedbildet',
          onclick: () => { setHero({src: '', alt: '', focus: ''}); ctx.changed(true) }}, '✕') : ''))
  }

  function tile(i) {
    const item = galleryItem(rows[i])
    const label = `bilde ${i + 1}`
    return h('li', {class: 'gallery-tile gallery-item', dataset: {path: [...path, i].join('.')}},
      h('div', {class: 'tile-head'},
        h('span', {class: 'drag', title: 'Dra for å flytte', 'aria-hidden': 'true'}, '⋮⋮'),
        h('span', {class: 'tile-number'}, `Bilde ${i + 1}`),
        h('span', {class: 'tile-move'},
          h('button', {type: 'button', class: 'icon', 'aria-label': `Flytt ${label} tidligere`, disabled: i === 0, onclick: () => move(i, i - 1)}, '←'),
          h('button', {type: 'button', class: 'icon', 'aria-label': `Flytt ${label} senere`, disabled: i === rows.length - 1, onclick: () => move(i, i + 1)}, '→'))),
      media(item, focusing === i, value => { set(i, {focus: value}); ctx.changed(false) }),
      h('p', {class: 'field-error', hidden: true}),
      altField(item.alt, [...path, i, 'alt'].join('.'), 'Beskrivelse', value => { set(i, {alt: value}); ctx.changed(false) }),
      h('div', {class: 'tile-tools'},
        focusTools(i, item.focus, () => { set(i, {focus: ''}); ctx.changed(false) }),
        hero ? h('button', {type: 'button', class: 'btn btn-small', title: 'Bytter plass med hovedbildet', onclick: () => {
          const g = galleryItem(rows[i]), old = heroItem()
          setHero(g)
          if (old.src) rows[i] = compactItem(old); else rows.splice(i, 1)
          announce(`Bilde ${i + 1} er nå hovedbildet.`)
          toast(old.src ? 'Bildet er nå hovedbilde. Det forrige hovedbildet ligger i galleriet.' : 'Bildet er nå hovedbilde.', 'ok')
          ctx.changed(true)
        }}, 'Bruk som hovedbilde') : '',
        h('button', {type: 'button', class: 'icon icon-danger', 'aria-label': `Fjern ${label}`, title: 'Fjern bildet', onclick: () => {
          rows.splice(i, 1)
          if (!rows.length && !had) delete obj[def.key]
          ctx.changed(true)
        }}, '✕')))
  }

  function draw() {
    grid.replaceChildren(...(hero ? [heroTile()] : []), ...rows.map((_, i) => tile(i)))
  }
  draw()
  sortable(grid, {items: ':scope > li.gallery-item', axis: 'grid', onMove: move})

  // Photos dragged from the computer onto the grid are added like picked ones.
  const zone = h('fieldset', {class: 'group group-list group-gallery', dataset: {path: path.join('.')},
    ondragover: e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); zone.classList.add('is-dropping') } },
    ondragleave: e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('is-dropping') },
    ondrop: e => {
      if (!e.dataTransfer?.files.length) return
      e.preventDefault()
      zone.classList.remove('is-dropping')
      addFiles([...e.dataTransfer.files])
    }},
    h('legend', {}, def.label, h('span', {class: 'count'}, ` (${rows.length} av ${max} i galleriet)`)),
    def.hint ? h('p', {class: 'hint'}, def.hint) : '',
    h('p', {class: 'field-error', hidden: true}),
    grid,
    h('div', {class: 'gallery-add'},
      h('button', {type: 'button', class: 'btn btn-small', disabled: rows.length >= max, onclick: () => picker.click()}, '+ Legg til bilder'),
      h('span', {class: 'hint'}, 'Velg flere bilder samtidig, eller dra dem hit fra maskinen.'),
      picker, heroPicker),
    status)
  return zone
}
