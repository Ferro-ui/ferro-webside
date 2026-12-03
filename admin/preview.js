// Live preview. The page is rendered with the same lib/render.mjs as the build
// and shown in a sandboxed iframe (scripts on, no access to the admin's origin,
// so the token in sessionStorage is out of reach). The admin talks to the frame
// with postMessage. Two frames take turns, so an update swaps in a ready page
// instead of flashing a blank one.

import {h} from './dom.js'
import {renderPage} from '../lib/render.mjs'
import {pageForPath, pagePath, hashTarget} from '../lib/pages.mjs'
import {store, content, onChange} from './store.js'
import {imageUrl} from './images.js'

const DEVICES = {mobil: {w: 390, h: 844, label: 'Mobil'}, datamaskin: {w: 1280, h: 800, label: 'Datamaskin'}}
const DEVICE_KEY = 'ferro-admin:device'

// Runs inside the preview frame. Keeps the scroll position, turns links to other pages of
// the site into a message to the admin (which renders that page), and stops forms and
// links that leave the site.
const AGENT = `(function(){
  var cfg = __CFG__;
  function report(type) { parent.postMessage({ferroPreview: true, type: type, id: cfg.id, path: cfg.path, y: Math.round(scrollY)}, '*'); }
  function toAnchor(id) { var el = id && document.getElementById(id); if (el) el.scrollIntoView({behavior: 'instant'}); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented) return;
    var url; try { url = new URL(a.href); } catch (x) { return; }
    e.preventDefault();
    if (url.origin !== location.origin && url.origin !== new URL(document.baseURI).origin) return;
    if (url.pathname.indexOf(cfg.base) !== 0) return;
    var path = url.pathname.slice(cfg.base.length).replace(/index\\.html$/, '');
    if (path === cfg.path) { toAnchor(url.hash.slice(1)); if (!url.hash) scrollTo(0, 0); return; }
    parent.postMessage({ferroPreview: true, type: 'navigate', id: cfg.id, path: path, anchor: url.hash.slice(1)}, '*');
  }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); }, true);
  var t; addEventListener('scroll', function () { clearTimeout(t); t = setTimeout(function () { report('state'); }, 150); }, {passive: true});
  // The frame is hidden until it is ready, and hidden frames get no animation frames, so plain timers are used.
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () { if (cfg.anchor) toAnchor(cfg.anchor); else if (cfg.y) scrollTo(0, cfg.y); setTimeout(function () { report('ready'); }, 30); }, 60);
  });
  addEventListener('load', function () { if (!cfg.anchor && cfg.y && Math.abs(scrollY - cfg.y) > 2) scrollTo(0, cfg.y); });
})();`
const QUIET = `<style>*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;scroll-behavior:auto!important}
html{scrollbar-width:none}::-webkit-scrollbar{display:none}</style>
<script>document.documentElement.classList.remove('motion','logo-intro')</script>`

export function createPreview() {
  let template = null
  let device = localStorage.getItem(DEVICE_KEY) || 'datamaskin'
  if (!DEVICES[device]) device = 'datamaskin'
  let override = null
  let focus = null      // slug of the project being edited; shown even when hidden
  let focusOwn = null   // slug of the own page being edited; shown even when hidden
  let seq = 0
  let state = {path: '', y: 0, anchor: ''}
  let timer
  const frames = [0, 1].map(i => h('iframe', {class: 'preview-frame' + (i ? '' : ' is-active'), title: 'Forhåndsvisning av nettstedet',
    sandbox: 'allow-scripts', referrerpolicy: 'no-referrer', tabindex: i ? '-1' : '0'}))
  let active = 0
  const device_ = h('div', {class: 'preview-device'}, frames)
  const stage = h('div', {class: 'preview-stage'}, device_)
  const banner = h('div', {class: 'preview-banner', hidden: true, role: 'status'})
  const error = h('p', {class: 'preview-error', hidden: true, role: 'alert'})
  const size = h('span', {class: 'preview-size', 'aria-live': 'polite'})
  const buttons = Object.entries(DEVICES).map(([key, d]) => h('button', {type: 'button', class: 'seg', 'aria-pressed': String(key === device),
    onclick: () => setDevice(key)}, d.label))
  const el = h('section', {class: 'preview', 'aria-label': 'Forhåndsvisning'},
    h('div', {class: 'preview-bar'}, h('div', {class: 'seg-group', role: 'group', 'aria-label': 'Skjermstørrelse'}, buttons), size),
    banner, error, stage)

  function setDevice(key) {
    device = key
    localStorage.setItem(DEVICE_KEY, key)
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(DEVICES)[i] === key)))
    fit()
  }

  function fit() {
    const d = DEVICES[device]
    const availW = stage.clientWidth - 24, availH = stage.clientHeight - 24
    if (availW <= 0 || availH <= 0) return
    let scale, height
    if (device === 'datamaskin') { scale = Math.min(1, availW / d.w); height = availH / scale }
    else { scale = Math.min(1, availW / d.w, availH / d.h); height = Math.min(d.h, availH / scale) }
    for (const f of frames) Object.assign(f.style, {width: d.w + 'px', height: height + 'px', transform: `scale(${scale})`})
    Object.assign(device_.style, {width: d.w * scale + 'px', height: height * scale + 'px'})
    device_.classList.toggle('is-phone', device === 'mobil')
    size.textContent = `${d.w} px bred · ${Math.round(scale * 100)} %`
  }

  // Uploads come from memory or GitHub; site assets come from the deployed site via <base>.
  const img = path => path.startsWith('content/uploads/') ? imageUrl(path) : path

  function html() {
    const siteBase = new URL('../', location.href)
    let data = content(override)
    if (focus) data = {...data, projects: data.projects.map(p => p.slug === focus ? {...p, published: true} : p)}
    if (focusOwn) data = {...data, pages: data.pages.map(p => p.slug === focusOwn ? {...p, published: true} : p)}
    const page = pageForPath(state.path) || {type: 'home'}
    const html = renderPage(template, data, page, {img, base: siteBase.pathname})
    const cfg = JSON.stringify({path: pagePath(page), base: siteBase.pathname, anchor: state.anchor, y: state.y, id: seq}).replace(/</g, '\\u003c')
    return html.replace('<head>', () => `<head>\n<base href="${siteBase.href}">\n<script>${AGENT.replace('__CFG__', cfg)}</script>`)
      .replace('</head>', () => QUIET + '\n</head>')
  }

  function render() {
    if (!template) return
    seq++
    let doc
    try { doc = html(); error.hidden = true } catch (e) {
      error.textContent = 'Forhåndsvisningen feilet: ' + e.message
      error.hidden = false
      return
    }
    const next = frames[1 - active]
    const id = seq
    next.srcdoc = doc
    // Fallback in case the page never reports back.
    setTimeout(() => { if (id === seq && frames[active] !== next && next.dataset.loaded === String(id)) swap(id) }, 2500)
    next.onload = () => { next.dataset.loaded = String(id) }
  }

  function swap(id) {
    if (id !== seq) return
    const next = 1 - active
    frames[next].classList.add('is-active'); frames[next].tabIndex = 0
    frames[active].classList.remove('is-active'); frames[active].tabIndex = -1
    active = next
  }

  addEventListener('message', e => {
    const i = frames.findIndex(f => f.contentWindow === e.source)
    if (i < 0 || !e.data?.ferroPreview) return
    if (e.data.type === 'ready' && i !== active) swap(e.data.id)
    if (e.data.type === 'navigate' && i === active) { state = {path: e.data.path, y: 0, anchor: e.data.anchor || ''}; render(); return }
    if ((i === active || e.data.type === 'ready') && e.data.id === seq) state = {path: e.data.path || '', y: e.data.y || 0, anchor: ''}
  })

  onChange(() => schedule())
  new ResizeObserver(fit).observe(stage)

  function schedule(delay = 300) {
    clearTimeout(timer)
    timer = setTimeout(render, delay)
  }

  return {
    el,
    async init() {
      const res = await fetch('./template.html', {cache: 'no-store'})
      template = await res.text()
      fit()
      render()
    },
    focusProject(slug) {
      if (slug === focus) return
      focus = slug
      render()
    },
    focusPage(slug) {
      if (slug === focusOwn) return
      focusOwn = slug
      render()
    },
    // hash: the old screen address of a part of the site, such as #om-oss or #prosjekt/<adresse>.
    goto(hash) {
      const target = hash && hashTarget(hash)
      if (!target) return
      const path = pagePath(target.page)
      if (path === state.path && !target.anchor) return
      state = {path, y: 0, anchor: target.anchor || ''}
      render()
    },
    showVersion(path, data, label, actions) {
      override = data ? {path, data} : null
      banner.replaceChildren(...(data ? [h('span', {}, label), ...actions] : []))
      banner.hidden = !data
      render()
    },
    refresh: () => schedule(0),
    fit,
  }
}

export {store}
