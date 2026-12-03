import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {pagePath, pageForPath, basePath, hashTarget, sitePages, redirectScript} from '../lib/pages.mjs'
import {validateProject} from '../lib/schema.mjs'

test('every page has its own address, and the address leads back to the page', () => {
  const pages = sitePages({vask: 'Vaskehaller'}, [{slug: 'glitra-moss'}])
  assert.deepEqual(pages.map(pagePath), ['', 'prosjekter/', 'prosjekter/kategori/vask/', 'prosjekter/glitra-moss/', 'om-oss/', 'kontakt/', 'skisser-ditt-bygg/'])
  for (const page of pages) assert.deepEqual(pageForPath(pagePath(page)), page)
  assert.deepEqual(pageForPath('prosjekter/glitra-moss/index.html'), {type: 'project', slug: 'glitra-moss'})
  assert.equal(pageForPath('assets/x.webp'), null)
})

test('the base path comes from settings.siteUrl', () => {
  assert.equal(basePath('https://ferro-ui.github.io/ferro-webside/'), '/ferro-webside/')
  assert.equal(basePath('https://ferrostal.no/'), '/')
  assert.equal(basePath('https://ferrostal.no'), '/')
  assert.equal(basePath('ikke en adresse'), '/')
})

test('the old screen addresses after # map to pages', () => {
  assert.deepEqual(hashTarget('#prosjekt/glitra-moss'), {page: {type: 'project', slug: 'glitra-moss'}})
  assert.deepEqual(hashTarget('#prosjekter/vask'), {page: {type: 'category', key: 'vask'}})
  assert.deepEqual(hashTarget('#omoss'), {page: {type: 'about'}})
  assert.deepEqual(hashTarget('#om-oss'), {page: {type: 'about'}})
  assert.deepEqual(hashTarget('#ansatte'), {page: {type: 'about'}, anchor: 'ansatte'})
  assert.deepEqual(hashTarget('#bygg'), {page: {type: 'home'}, anchor: 'bygg'})
  assert.deepEqual(hashTarget('#byggskisse'), {page: {type: 'sketch'}})
  assert.equal(hashTarget('#innhold'), null)
})

test('the script on the home page sends old links to the new addresses', () => {
  const script = redirectScript('/ferro-webside/', ['glitra-moss'], ['vask'])
  const go = (hash, search = '') => {
    let to = null
    const location = {hash, search, replace: url => { to = url }}
    vm.runInNewContext(script, {location, decodeURIComponent})
    return to
  }
  assert.equal(go('#prosjekt/glitra-moss'), '/ferro-webside/prosjekter/glitra-moss/')
  assert.equal(go('#prosjekt/finnes-ikke'), '/ferro-webside/prosjekter/')
  assert.equal(go('#prosjekter'), '/ferro-webside/prosjekter/')
  assert.equal(go('#prosjekter/vask'), '/ferro-webside/prosjekter/kategori/vask/')
  assert.equal(go('#prosjekter/ukjent'), '/ferro-webside/prosjekter/')
  assert.equal(go('#omoss'), '/ferro-webside/om-oss/')
  assert.equal(go('#om-oss'), '/ferro-webside/om-oss/')
  assert.equal(go('#ansatte'), '/ferro-webside/om-oss/#ansatte')
  assert.equal(go('#kontakt'), '/ferro-webside/kontakt/')
  // A sketch link from an inquiry e-mail keeps its ?skisse= value.
  assert.equal(go('#byggskisse', '?skisse=1zABC'), '/ferro-webside/skisser-ditt-bygg/?skisse=1zABC#byggskisse')
  assert.equal(go('', '?skisse=1zABC'), '/ferro-webside/skisser-ditt-bygg/?skisse=1zABC#byggskisse')
  assert.equal(go('#byggskisse', '?panel=tegning'), '/ferro-webside/skisser-ditt-bygg/?panel=tegning#byggskisse')
  // Anchors on the home page itself stay.
  for (const hash of ['', '#bygg', '#prosess', '#innhold']) assert.equal(go(hash), null, hash)
})

test('project addresses cannot take the addresses the site uses', () => {
  assert.ok(validateProject({slug: 'kategori'}).some(e => e.path[0] === 'slug' && /brukes av nettstedet/.test(e.message)))
  assert.ok(!validateProject({slug: 'kategori-hall'}).some(e => e.path[0] === 'slug' && /brukes av nettstedet/.test(e.message)))
})
