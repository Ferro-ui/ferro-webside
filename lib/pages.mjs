// The pages of the site and their addresses. Shared by the build, the admin preview and the tests.
// A page is {type} plus {key} for a category or {slug} for a project or an own page (type 'page').
// Every address is relative to the base path, the path of settings.siteUrl ("/ferro-webside/" or "/").

export const SITE_NAME = 'Ferro Stålentreprenør'

const FIXED = {home: '', list: 'prosjekter/', about: 'om-oss/', contact: 'kontakt/', sketch: 'skisser-ditt-bygg/', notfound: '404.html'}

// The path of a page below the base path: '', 'prosjekter/', 'prosjekter/kategori/lager/', 'prosjekter/glitra-moss/' ...
export function pagePath(page) {
  if (page.type === 'category') return `prosjekter/kategori/${page.key}/`
  if (page.type === 'project') return `prosjekter/${page.slug}/`
  if (page.type === 'page') return `${page.slug}/`
  return FIXED[page.type] ?? ''
}

export function basePath(siteUrl) {
  try {
    const path = new URL(siteUrl).pathname
    return path.endsWith('/') ? path : path + '/'
  } catch { return '/' }
}

// Every page the build writes, the not-found page last. ownPages: the published own pages.
export function sitePages(categories, projects, ownPages = []) {
  return [
    {type: 'home'}, {type: 'list'},
    ...Object.keys(categories || {}).map(key => ({type: 'category', key})),
    ...projects.map(p => ({type: 'project', slug: p.slug})),
    {type: 'about'}, {type: 'contact'}, {type: 'sketch'},
    ...ownPages.map(p => ({type: 'page', slug: p.slug})),
  ]
}

// The page an address below the base path points at, or null. Used by the admin preview.
export function pageForPath(path) {
  const p = String(path || '').replace(/^\/+/, '').replace(/index\.html$/, '')
  for (const [type, fixed] of Object.entries(FIXED)) if (fixed === p) return {type}
  let m = p.match(/^prosjekter\/kategori\/([a-z0-9-]+)\/$/)
  if (m) return {type: 'category', key: m[1]}
  m = p.match(/^prosjekter\/([a-z0-9-]+)\/$/)
  if (m) return {type: 'project', slug: m[1]}
  m = p.match(/^([a-z0-9]+(?:-[a-z0-9]+)*)\/$/)
  if (m) return {type: 'page', slug: m[1]}
  return null
}

// The screens of the old one-page site were addressed by the part after #.
// Returns {page, anchor} for such a hash, or null for an ordinary anchor on the same page.
export function hashTarget(hash) {
  const h = String(hash || '').replace(/^#/, '').toLowerCase()
  if (h === '' || h === 'hjem' || h === 'home') return {page: {type: 'home'}}
  if (h === 'bygg' || h === 'prosess') return {page: {type: 'home'}, anchor: h}
  if (h === 'prosjekter') return {page: {type: 'list'}}
  if (h.startsWith('prosjekter/')) return {page: {type: 'category', key: h.slice('prosjekter/'.length)}}
  if (h.startsWith('prosjekt/')) return {page: {type: 'project', slug: h.slice('prosjekt/'.length)}}
  if (h === 'omoss' || h === 'om-oss') return {page: {type: 'about'}}
  if (h === 'ansatte') return {page: {type: 'about'}, anchor: 'ansatte'}
  if (h === 'kontakt') return {page: {type: 'contact'}}
  if (h === 'byggskisse' || h === 'skisse') return {page: {type: 'sketch'}}
  if (h.startsWith('side/')) return {page: {type: 'page', slug: h.slice('side/'.length)}}
  return null
}

export const samePage = (a, b) => !!a && !!b && a.type === b.type && (a.key || '') === (b.key || '') && (a.slug || '') === (b.slug || '')

// Which menu item is current on a page (the data-nav value in the template).
export function navKey(page) {
  if (['list', 'category', 'project'].includes(page.type)) return 'prosjekter'
  if (page.type === 'page') return pageNavKey(page.slug)
  return {about: 'omoss', contact: 'kontakt', sketch: 'byggskisse'}[page.type] || ''
}

// The data-nav value of an own page's menu link (word characters only).
export const pageNavKey = slug => 'side_' + String(slug).replaceAll('-', '_')

// A small script for the home page: old links such as …/#prosjekt/glitra-moss or a sketch
// link …/?skisse=…#byggskisse move on to the page that now has its own address.
// It mirrors hashTarget(); tests/pages.test.mjs runs it against the same cases.
export function redirectScript(base, slugs, categories) {
  const data = JSON.stringify({b: base, s: slugs, c: categories}).replace(/</g, '\\u003c')
  return `(function(){var d=${data},h=decodeURIComponent(location.hash.slice(1)).toLowerCase(),q=location.search,p=null,a='';` +
    `if(/(^|[?&])skisse=/.test(q)&&!h)h='byggskisse';` +
    `if(h==='prosjekter')p='prosjekter/';` +
    `else if(h.indexOf('prosjekter/')===0)p=d.c.indexOf(h.slice(11))>=0?'prosjekter/kategori/'+h.slice(11)+'/':'prosjekter/';` +
    `else if(h.indexOf('prosjekt/')===0)p=d.s.indexOf(h.slice(9))>=0?'prosjekter/'+h.slice(9)+'/':'prosjekter/';` +
    `else if(h==='omoss'||h==='om-oss')p='om-oss/';else if(h==='ansatte'){p='om-oss/';a='#ansatte';}` +
    `else if(h==='kontakt')p='kontakt/';else if(h==='byggskisse'||h==='skisse'){p='skisser-ditt-bygg/';a=h==='byggskisse'?'#byggskisse':'';}` +
    `if(p!==null)location.replace(d.b+p+(p==='skisser-ditt-bygg/'?q:'')+a);})();`
}
