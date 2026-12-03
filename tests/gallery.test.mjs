import test from 'node:test'
import assert from 'node:assert/strict'
import {galleryItem, galleryItems, compactItem, focusStyle, focusFromPoint, focusPoint, validFocus} from '../lib/gallery.mjs'
import {renderPage} from '../lib/render.mjs'
import {validateProject} from '../lib/schema.mjs'
import {imagePaths} from '../lib/content.mjs'
import {read, loadSeed} from './helpers.mjs'

const template = read('index.html')
const seed = loadSeed()

test('gallery photos are read as plain paths or as objects, and written back in the shortest form', () => {
  assert.deepEqual(galleryItem('assets/a.webp'), {src: 'assets/a.webp', alt: '', focus: ''})
  assert.deepEqual(galleryItem({src: 'assets/a.webp', alt: 'Hall', focus: '40% 30%'}), {src: 'assets/a.webp', alt: 'Hall', focus: '40% 30%'})
  assert.deepEqual(galleryItem(null), {src: '', alt: '', focus: ''})
  assert.equal(compactItem({src: 'assets/a.webp', alt: '', focus: ''}), 'assets/a.webp')
  assert.deepEqual(compactItem({src: 'assets/a.webp', alt: 'Hall', focus: ''}), {src: 'assets/a.webp', alt: 'Hall'})
  assert.deepEqual(compactItem({src: 'assets/a.webp', alt: '', focus: '10% 90%'}), {src: 'assets/a.webp', focus: '10% 90%'})
  assert.deepEqual(galleryItems(['assets/a.webp', '', {src: 'assets/b.webp', alt: 'B'}, {alt: 'no photo'}]).map(i => i.src), ['assets/a.webp', 'assets/b.webp'])
  // Round trip: a path stays a path.
  for (const value of ['assets/a.webp', {src: 'assets/a.webp', alt: 'A'}]) assert.deepEqual(compactItem(galleryItem(value)), value)
  assert.deepEqual([...imagePaths({gallery: ['assets/a.webp', {src: 'content/uploads/b.webp', alt: 'B'}]})], ['assets/a.webp', 'content/uploads/b.webp'])
})

test('a focus point becomes object-position, and only a valid one', () => {
  assert.equal(focusStyle('40% 30%'), ' style="object-position: 40% 30%"')
  assert.equal(focusStyle(''), '')
  assert.equal(focusStyle('140% 30%'), '')
  assert.equal(focusStyle('40% 30%"><script>'), '')
  assert.equal(focusStyle('left; background: red'), '')
  assert.equal(focusFromPoint(0.404, 1.7), '40% 100%')
  assert.equal(focusFromPoint(-1, 0.5), '0% 50%')
  assert.deepEqual(focusPoint('25% 75%'), {x: 0.25, y: 0.75})
  assert.deepEqual(focusPoint(''), {x: 0.5, y: 0.5})
  assert.ok(validFocus('0% 100%'))
  assert.ok(!validFocus('50%'))
})

const base = {slug: 'x', title: 'X', category: 'lager', sted: 'Y', lead: 'Z', published: true}
const ctx = {categories: {lager: 'Lager'}}
const galleryErrors = gallery => validateProject({...base, gallery}, ctx).filter(e => e.path[0] === 'gallery')

test('the schema takes old and new gallery photos and rejects broken ones', () => {
  assert.deepEqual(galleryErrors(['assets/a.webp', {src: 'content/uploads/b.webp', alt: 'B', focus: '20% 80%'}]), [])
  assert.equal(galleryErrors([{src: 'assets/a.webp', focus: 'midt'}]).length, 1)
  assert.equal(galleryErrors([{src: 'https://example.com/a.webp'}]).length, 1)
  assert.equal(galleryErrors([{src: 'assets/a.webp', alt: 'x'.repeat(141)}]).length, 1)
  assert.equal(galleryErrors([{src: 'assets/a.webp', onclick: 'x'}]).length, 1)
  assert.equal(galleryErrors([{alt: 'no photo'}]).length, 1)
  assert.equal(validateProject({...base, heroFocus: '50% 50%', galleryLayout: 'feature'}, ctx).length, 0)
  assert.equal(validateProject({...base, heroFocus: 'top', galleryLayout: 'masonry'}, ctx).length, 2)
})

const withGallery = (patch) => {
  const projects = seed.projects.map(p => p.slug === 'skiensvegen-740' ? {...p, ...patch} : p)
  return renderPage(template, {site: seed.site, projects}, {type: 'project', slug: 'skiensvegen-740'})
}

test('photos in the object form without description or focus render exactly like plain paths', () => {
  const p = seed.projects.find(x => x.slug === 'skiensvegen-740')
  assert.ok(p.gallery.length > 1)
  assert.equal(withGallery({gallery: p.gallery.map(src => ({src}))}), withGallery({}))
})

test('a description and a focus point reach the gallery, the photo viewer, the cards and the main photo', () => {
  const p = seed.projects.find(x => x.slug === 'skiensvegen-740')
  const hostile = 'Hall «A» & <script>alert(1)</script> "x"'
  const html = withGallery({heroFocus: '30% 70%', galleryLayout: 'feature',
    gallery: [{src: p.gallery[0], alt: hostile, focus: '10% 20%'}, ...p.gallery.slice(1)]})
  assert.match(html, /<div class="h26-gallery h26-gallery--feature" data-count="\d+"/)
  assert.match(html, /data-alt="Hall «A» &amp; &lt;script&gt;alert\(1\)&lt;\/script&gt; &quot;x&quot;"/)
  assert.match(html, /aria-label="Vis bilde 1 fra [^"]+ i større format: Hall «A» &amp; &lt;script&gt;/)
  assert.doesNotMatch(html, /<script>alert/)
  assert.match(html, /<img [^>]*style="object-position: 10% 20%" alt="" loading="lazy"/)
  assert.match(html, /<img class="h26-detail-hero[^>]*style="object-position: 30% 70%"/)
  // The second photo has neither, so its tile is as before.
  assert.match(html, /aria-label="Vis bilde 2 fra [^"]+ i større format"><img /)
  // The project card on the list page uses the focus of the main photo.
  const projects = seed.projects.map(x => x.slug === p.slug ? {...x, heroFocus: '30% 70%'} : x)
  const list = renderPage(template, {site: seed.site, projects}, {type: 'list'})
  const card = list.match(new RegExp(`<a class="h26-project h26-project-link" href="[^"]*${p.slug}/"[^>]*><img [^>]*>`))[0]
  assert.match(card, /style="object-position: 30% 70%"/)
})

test('the photo viewer names a photo by its description, else by the project and number', () => {
  const app = read('js/app.js')
  assert.match(app, /image\.alt = cell\.dataset\.alt \|\| title \+ ', bilde ' \+ \(index \+ 1\);/)
})
