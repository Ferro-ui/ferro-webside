import {escape} from '../util.mjs'
import {srcsetFor, dimsFor, smallCopy, SIZES} from './images.mjs'
import {focusStyle} from '../gallery.mjs'

// Data for the drone film: what window.ferroHomeScenes holds on the site.
// link: slug -> the address of the project page.
export function homeScenes(home, projects, img = x => x, link = slug => '#prosjekt/' + slug) {
  const bySlug = new Map(projects.map(p => [p.slug, p]))
  return (home.scenes || []).flatMap(row => {
    const p = bySlug.get(row.project)
    if (!p || !Number.isFinite(row.start)) return []
    return [{start: row.start, label: row.label || p.sted, title: row.title || p.title + ' · ' + p.sted, slug: p.slug, href: link(p.slug),
      image: img(smallCopy(row.image || p.hero || 'assets/img/hero-drone-v4-poster-480.webp'))}]
  }).concat((home.films || []).flatMap(row=>{
    const project=bySlug.get(row.project)
    return project && row.video ? [{video:img(row.video),start:0,label:row.label,title:project.title,slug:project.slug,href:link(project.slug),image:img(smallCopy(project.hero || 'assets/img/hero-drone-v4-poster-480.webp'))}] : []
  }))
}

export function featuredCards(home, projects, img = x => x) {
  const bySlug = new Map(projects.map(p => [p.slug, p]))
  return (home.featured || []).filter(row => bySlug.has(row.project)).map(row => {
    // The card shows the project's focus point when it uses the project's main photo.
    const p = bySlug.get(row.project)
    const focus = row.image && row.image === p.hero ? focusStyle(p.heroFocus) : ''
    const image = row.image ? `
              <img src="${escape(img(row.image))}"${srcsetFor(row.image, img, SIZES.feature)}${dimsFor(row.image, ' width="1280" height="720"')}${focus} alt="${escape(row.alt)}" loading="lazy" decoding="async">` : ''
    return `
            <a class="h26-project h26-project-link" href="#prosjekt/${escape(row.project)}">${image}
              <p class="h26-metadata">${escape(row.meta)}</p>
              <h3>${escape(row.title)}</h3>
              <p>${escape(row.text)}</p>
            </a>`
  }).join('') + '\n          '
}

// Targeted replacements inside the home screen. Everything else in the
// template (the 3D sketch, the process steps, the scripts' hooks) stays as is.
export function applyHome(html, home, projects, img = x => x) {
  const scenes = homeScenes(home, projects, img)
  html = html.replace(/(<div class="flight-intro h26-shell">\s*)<h1>[\s\S]*?<\/h1>(\s*<div class="flight-lead">\s*)<p>[\s\S]*?<\/p>/,
    (_, open, lead) => `${open}<h1>${escape(home.heading)}</h1>${lead}<p>${escape(home.intro)}</p>`)
  if (scenes.length) {
    const first = scenes[0], prev = scenes[scenes.length - 1], next = scenes[1 % scenes.length]
    const peek = (dir, scene) => `<button class="flight-peek" type="button" data-neighbor="${dir}" aria-label="Vis ${escape(scene.label)}" tabindex="-1"><img alt="" src="${escape(scene.image)}"></button>`
    html = html
      .replace(/<button class="flight-peek" type="button" data-neighbor="-1"[^>]*>[\s\S]*?<\/button>/, () => peek(-1, prev))
      .replace(/<button class="flight-peek" type="button" data-neighbor="1"[^>]*>[\s\S]*?<\/button>/, () => peek(1, next))
      .replace(/<a href="[^"]*" data-film-link><span data-caption>[\s\S]*?<\/span>/,
        () => `<a href="#prosjekt/${escape(first.slug)}" data-film-link><span data-caption>${escape(first.title)}</span>`)
      .replace(/(<div class="flight-chapters"[^>]*>)[\s\S]*?(<\/div>)/, (_, open, end) => open + scenes.map((s, i) => `
                <button type="button" data-chapter="${i}" aria-pressed="${i === 0}">${escape(s.label)}</button>`).join('') + '\n              ' + end)
  }
  const cards = featuredCards(home, projects, img)
  html = html.replace(/(<div class="h26-project-grid">)[\s\S]*?(<\/div>\s*<\/section>)/, (_, open, end) => open + cards + end)
  if (!(home.featured || []).length) html = html.replace('id="h26-prosjekter"', 'hidden id="h26-prosjekter"')
  const building = home.building
  if (building) {
    const items = (building.items || []).map(r => `<li><a href="#prosjekter/${escape(r.category)}">${escape(r.label)}<span aria-hidden="true">→</span></a></li>`).join('')
    html = html.replace(/(id="bygg"><div class="h26-section h26-shell h26-build-layout"><div>)[\s\S]*?<\/ul>/,
      (_, open) => open + `<h2>${escape(building.heading)}</h2><p>${escape(building.intro)}</p></div><ul class="h26-build-list">${items}</ul>`)
  }
  const quotes = home.quotes
  if (quotes) {
    const items = (quotes.items || []).filter(row => row?.text)
    const figure = row => {
      const who = escape([row.name, row.org].filter(Boolean).join(' · '))
      return `<figure><blockquote>«${escape(row.text)}»</blockquote><figcaption>${row.project ? `<a href="#prosjekt/${escape(row.project)}">${who}</a>` : who}</figcaption></figure>`
    }
    html = html.replace(/<section class="h26-build-section"><div class="h26-section h26-shell"><div class="h26-section-head"><h2>[^<]*<\/h2><\/div><div class="voice-grid">[\s\S]*?<\/div><\/div><\/section>/,
      () => items.length ? `<section class="h26-build-section"><div class="h26-section h26-shell"><div class="h26-section-head"><h2>${escape(quotes.heading)}</h2></div><div class="voice-grid">${items.map(figure).join('\n')}</div></div></section>` : '')
  }
  const process = home.process
  if (process) {
    const picture = process.image ? `<img src="${escape(img(process.image))}"${srcsetFor(process.image,img)}${dimsFor(process.image)} alt="${escape(process.alt)}" loading="lazy">` : ''
    const steps = (process.steps || []).map(r => `<li><h3>${escape(r.title)}</h3><p>${escape(r.text)}</p></li>`).join('')
    html = html.replace(/(<h2 id="h26-process-title">)[\s\S]*?<\/ol>/,
      (_, open) => open + `${escape(process.heading)}</h2><p>${escape(process.intro)}</p></div><div class="process-story">${picture}<ol class="h26-steps">${steps}</ol>`)
  }
  return html
}
