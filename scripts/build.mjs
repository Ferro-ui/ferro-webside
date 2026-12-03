// Builds the static site into _site/ from index.html (the template) and content/.
// No dependencies. Usage: node scripts/build.mjs
// GitHub Actions sets GITHUB_REPOSITORY and GITHUB_REF_NAME; locally the defaults are used.

import fs from 'node:fs'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {renderPage, usedCategories, pageMeta, projectTitle} from '../lib/render.mjs'
import {sitePages, pagePath} from '../lib/pages.mjs'
import {validateSite, validateProject, validatePage, formatPath} from '../lib/schema.mjs'
import {SITE_PATH, PROJECT_DIR, PAGE_DIR, publishedProjects, publishedPages, imagePaths, slugFromPath, projectPath, pageFile} from '../lib/content.mjs'
import {pageSummary} from '../lib/views/page.mjs'
import {uploadFamily} from '../lib/views/images.mjs'
import {escape} from '../lib/util.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, process.env.SITE_OUT || '_site')
const repo = process.env.GITHUB_REPOSITORY || 'Ferro-ui/ferro-webside'
const branch = process.env.GITHUB_REF_NAME || 'main'
const abs = file => path.join(root, file)
const readJson = file => JSON.parse(fs.readFileSync(abs(file), 'utf8'))

export function loadContent() {
  const site = readJson(SITE_PATH)
  const files = fs.readdirSync(abs(PROJECT_DIR)).filter(f => f.endsWith('.json')).sort()
  const projects = files.map(f => ({file: PROJECT_DIR + f, doc: readJson(PROJECT_DIR + f)}))
  // Own pages are optional; the folder exists once the first page is saved.
  const pageFiles = fs.existsSync(abs(PAGE_DIR)) ? fs.readdirSync(abs(PAGE_DIR)).filter(f => f.endsWith('.json')).sort() : []
  const pages = pageFiles.map(f => ({file: PAGE_DIR + f, doc: readJson(PAGE_DIR + f)}))
  return {site, projects, pages}
}

export function checkContent({site, projects, pages = []}) {
  const problems = []
  const categories = site.categories || {}
  const slugs = projects.map(p => p.doc.slug)
  // Links from the home page may only point at projects that are on the site.
  const live = projects.filter(p => p.doc.published === true).map(p => p.doc.slug)
  for (const e of validateSite(site, {projects: live})) problems.push(`${SITE_PATH}: ${formatPath(e.path)}: ${e.message}`)
  for (const {file, doc} of projects) {
    for (const e of validateProject(doc, {categories, fileSlug: slugFromPath(file)})) problems.push(`${file}: ${formatPath(e.path)}: ${e.message}`)
  }
  slugs.filter((s, i) => slugs.indexOf(s) !== i).forEach(s => problems.push(`${PROJECT_DIR}${s}.json: adressen finnes to ganger`))
  for (const {file, doc} of pages) {
    for (const e of validatePage(doc, {categories, projects: live, fileSlug: slugFromPath(file)})) problems.push(`${file}: ${formatPath(e.path)}: ${e.message}`)
  }
  return problems
}

export const SENT_PAGE = `<!DOCTYPE html>
<html lang="nb">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<title>Sendt | Ferro Stålentreprenør</title>
<script>try { if (parent !== window) parent.postMessage({ferroSent: true}, location.origin) } catch (e) {}</script>
</head>
<body><p>Takk! Meldingen er sendt til Ferro.</p></body>
</html>
`

// The day a file last changed: its last commit, or the file time outside git.
function changed(file) {
  try {
    const day = execFileSync('git', ['log', '-1', '--format=%cs', '--', file], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim()
    if (day) return day
  } catch {}
  return fs.statSync(abs(file)).mtime.toISOString().slice(0, 10)
}

// The same with the time of day, for the admin's «Sist endret».
function changedAt(file) {
  try {
    const time = execFileSync('git', ['log', '-1', '--format=%cI', '--', file], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim()
    if (time) return new Date(time).toISOString()
  } catch {}
  return fs.statSync(abs(file)).mtime.toISOString()
}

// The content files a page is made from; the newest of them dates the page in sitemap.xml.
function sourcesOf(page, live) {
  if (page.type === 'project') return [projectPath(page.slug)]
  if (page.type === 'page') return [SITE_PATH, pageFile(page.slug)]
  if (page.type === 'list') return [SITE_PATH, ...live.map(p => projectPath(p.slug))]
  if (page.type === 'category') return [SITE_PATH, ...live.filter(p => p.category === page.key).map(p => projectPath(p.slug))]
  return [SITE_PATH]
}

export function sitemap(pages, live, siteUrl, lastmod) {
  const urls = pages.map(page => `  <url><loc>${escape(new URL(pagePath(page), siteUrl).href)}</loc><lastmod>${lastmod(sourcesOf(page, live))}</lastmod></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

// A plain text summary for language models (llms.txt). Only facts from content/.
export function llmsText(site, live, template, ownPages = []) {
  const url = page => new URL(pagePath(page), site.settings.siteUrl).href
  const c = site.contact || {}
  const meta = page => pageMeta(page, {site, projects: live}, template).description
  const cats = usedCategories(site.categories, live)
  return [
    '# Ferro Stålentreprenør', '',
    `> ${site.settings.description}`, '',
    site.home.intro, '',
    '## Hva vi bygger', '',
    ...Object.entries(cats).map(([key, label]) => `- [${label}](${url({type: 'category', key})}): ${meta({type: 'category', key})}`), '',
    '## Kontakt', '',
    `- Firma: Ferro Stålentreprenør AS${c.orgNr ? ', org.nr. ' + c.orgNr : ''}`,
    ...(c.phone ? [`- Telefon: ${c.phone}`] : []),
    ...(c.email ? [`- E-post: ${c.email}`] : []),
    ...(c.address ? [`- Adresse: ${c.address}`] : []),
    `- [Kontaktside](${url({type: 'contact'})}): ${meta({type: 'contact'})}`, '',
    '## Sider', '',
    `- [Forside](${url({type: 'home'})}): ${meta({type: 'home'})}`,
    `- [Prosjekter](${url({type: 'list'})}): ${meta({type: 'list'})}`,
    `- [Om oss](${url({type: 'about'})}): ${meta({type: 'about'})}`,
    `- [Skisser ditt bygg](${url({type: 'sketch'})}): ${meta({type: 'sketch'})}`,
    ...ownPages.map(p => `- [${p.title}](${url({type: 'page', slug: p.slug})})${pageSummary(p) ? ': ' + pageSummary(p) : ''}`), '',
    '## Prosjekter', '',
    ...live.map(p => `- [${projectTitle(p)}](${url({type: 'project', slug: p.slug})}): ${p.lead}`), '',
  ].join('\n')
}

// Styles and scripts get a ?v= made from their content, so a browser never pairs a new page with an old cached file.
const versions = new Map()
function stamp(html) {
  return html.replace(/((?:href|src)=")([^"?#]*\/)?((?:css|js)\/[\w.-]+\.(?:css|js))(")/g, (all, open, dir = '', file, close) => {
    if (!versions.has(file)) {
      const source = path.join(out, file)
      versions.set(file, fs.existsSync(source) ? crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex').slice(0, 10) : '')
    }
    const v = versions.get(file)
    return v ? `${open}${dir}${file}?v=${v}${close}` : all
  })
}

function copy(from, to) {
  fs.cpSync(abs(from), path.join(out, to ?? from), {recursive: true, filter: src => !/(^|\/)(\.DS_Store|node_modules)$/.test(src)})
}

function build() {
  const content = loadContent()
  const problems = checkContent(content)
  if (problems.length) {
    console.error('Innholdet har feil, så nettstedet ble ikke bygget:\n' + problems.map(p => '  - ' + p).join('\n'))
    process.exit(1)
  }
  const {site} = content
  const projects = content.projects.map(p => p.doc)
  const template = fs.readFileSync(abs('index.html'), 'utf8')
  const live = publishedProjects(projects)
  const ownPages = content.pages.map(p => p.doc)
  const liveOwn = publishedPages(ownPages)
  const pages = sitePages(usedCategories(site.categories, live), live, liveOwn)

  fs.rmSync(out, {recursive: true, force: true})
  fs.mkdirSync(out, {recursive: true})
  for (const dir of ['assets', 'css', 'js', 'demo']) if (fs.existsSync(abs(dir))) copy(dir)
  // One HTML file per page: <path>/index.html.
  for (const page of pages) {
    const file = path.join(out, pagePath(page), 'index.html')
    fs.mkdirSync(path.dirname(file), {recursive: true})
    fs.writeFileSync(file, stamp(renderPage(template, {site, projects, pages: ownPages}, page)))
  }

  // Only uploads that the published content points at go on the site.
  const used = imagePaths([site, publishedProjects(projects), liveOwn])
  const missing = []
  let uploads = 0
  for (const image of used) {
    if (!fs.existsSync(abs(image))) { missing.push(image); continue }
    if (!image.startsWith('content/uploads/')) continue
    for (const file of uploadFamily(image)) {
      if (!fs.existsSync(abs(file))) continue
      fs.mkdirSync(path.dirname(path.join(out, file)), {recursive: true})
      fs.copyFileSync(abs(file), path.join(out, file))
      uploads++
    }
  }
  const missingFilms = missing.filter(path => /\.mp4$/i.test(path))
  if (missingFilms.length) throw new Error('Mangler videofil: ' + missingFilms.join(', '))
  if (missing.length) console.warn('Advarsel: disse bildene finnes ikke i repoet:\n' + missing.map(m => '  - ' + m).join('\n'))

  // Published content as JSON, for the admin's demo mode. It is public in the repo anyway.
  fs.mkdirSync(path.join(out, PROJECT_DIR), {recursive: true})
  fs.copyFileSync(abs(SITE_PATH), path.join(out, SITE_PATH))
  for (const {file} of content.projects) fs.copyFileSync(abs(file), path.join(out, file))
  if (content.pages.length) fs.mkdirSync(path.join(out, PAGE_DIR), {recursive: true})
  for (const {file} of content.pages) fs.copyFileSync(abs(file), path.join(out, file))
  // `changed` lets the admin sort projects by «Sist endret» without asking GitHub.
  const files = [SITE_PATH, ...content.projects.map(p => p.file), ...content.pages.map(p => p.file)]
  fs.writeFileSync(path.join(out, 'content/index.json'), JSON.stringify({files, changed: Object.fromEntries(files.map(f => [f, changedAt(f)]))}, null, 2) + '\n')

  // Admin: plain modules, the shared lib/ and the template for the live preview.
  copy('admin')
  copy('lib')
  // The template is a page of its own on the site; search engines should leave it alone.
  fs.writeFileSync(path.join(out, 'admin/template.html'), template.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex, nofollow">'))
  fs.writeFileSync(path.join(out, 'admin/config.js'),
    `// Written by scripts/build.mjs.\nexport default ${JSON.stringify({repo, branch, siteUrl: site.settings.siteUrl}, null, 2)}\n`)

  const siteUrl = site.settings.siteUrl
  fs.writeFileSync(path.join(out, 'sitemap.xml'), sitemap(pages, live, siteUrl, files => files.map(changed).sort().at(-1)))
  fs.writeFileSync(path.join(out, 'llms.txt'), llmsText(site, live, template, liveOwn))
  // GitHub Pages shows 404.html for every unknown address.
  fs.writeFileSync(path.join(out, '404.html'), stamp(renderPage(template, {site, projects, pages: ownPages}, {type: 'notfound'})))
  fs.copyFileSync(abs('assets/img/favicon.ico'), path.join(out, 'favicon.ico'))
  // Search engines only read robots.txt at the root of a domain, so on a
  // project site this file is a stub that starts working with an own domain.
  fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: ${new URL('admin/', siteUrl).pathname}\nSitemap: ${new URL('sitemap.xml', siteUrl).href}\n`)
  fs.writeFileSync(path.join(out, '.nojekyll'), '')
  // The inquiry forms post to FormSubmit in a hidden iframe; FormSubmit then sends that
  // iframe here (_next), and this page tells the form that the message went through.
  fs.writeFileSync(path.join(out, 'sent.html'), SENT_PAGE)

  console.log(`Bygget ${path.relative(root, out)}/: ${pages.length} sider, ${live.length} av ${projects.length} prosjekter publisert, ${uploads} opplastede bildefiler, admin for ${repo}@${branch}.`)
}

if (import.meta.url === `file://${process.argv[1]}`) build()
