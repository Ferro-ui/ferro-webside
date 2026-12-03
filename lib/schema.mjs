// The one place that describes the content: fields, labels, limits and rules.
// The admin builds its forms from it, the build refuses content that fails it,
// and the tests check it. Messages are Norwegian because editors see them.

import {COMPLETED, projectDate, completedText} from './project-sort.mjs'
import {GALLERY_LAYOUTS, validFocus} from './gallery.mjs'

const field = (type, key, label, opts = {}) => ({type, key, label, ...opts})
export const text = (key, label, opts) => field('text', key, label, {max: 200, ...opts})
export const textarea = (key, label, opts) => field('textarea', key, label, {max: 1000, ...opts})
export const url = (key, label, opts) => field('url', key, label, opts)
export const email = (key, label, opts) => field('email', key, label, opts)
export const phone = (key, label, opts) => field('phone', key, label, opts)
export const link = (key, label, opts) => field('link', key, label, opts)
export const image = (key, label, opts) => field('image', key, label, opts)
export const number = (key, label, opts) => field('number', key, label, opts)
export const slug = (key, label, opts) => field('slug', key, label, opts)
export const select = (key, label, opts) => field('select', key, label, opts)
export const project = (key, label, opts) => field('project', key, label, opts)
export const boolean = (key, label, opts) => field('boolean', key, label, opts)
export const list = (key, label, of, opts) => field('list', key, label, {of, ...opts})
export const object = (key, label, fields, opts) => field('object', key, label, {fields, ...opts})
export const focus = (key, label, opts) => field('focus', key, label, opts)

// Photos in a gallery: a path, or {src, alt, focus}. The admin shows them as a grid of tiles.
export const gallery = (key, label, opts = {}) => list(key, label, field('galleryImage', '', 'Bilde', {required: true}),
  {max: 30, editor: 'gallery', ...opts})
export const galleryLayout = (key, label = 'Oppsett', opts) => select(key, label, {options: GALLERY_LAYOUTS,
  hint: 'Rutenett: like store bilder. Stort første bilde: det første bildet tar dobbelt så stor plass.', ...opts})

export const PATTERNS = {
  email: /^[^\s@<>"]+@[^\s@<>".]+(\.[^\s@<>".]+)*\.[a-z]{2,}$/i,
  phone: /^\+?[0-9][0-9 ]{6,18}[0-9]$/,
  slug: /^[a-z0-9]+(-[a-z0-9]+)*$/,
  image: /^(assets|content\/uploads)\/[A-Za-z0-9_\-./]+\.(webp|jpe?g|png|svg|avif)$/i,
  orgNr: /^[0-9]{3} ?[0-9]{3} ?[0-9]{3}$/,
  completed: COMPLETED,
}

const PATTERN_MESSAGES = {
  orgNr: 'Skriv ni sifre, for eksempel 926 542 680.',
  completed: 'Skriv året, for eksempel 2023, eller år og måned, for eksempel 2026-10.',
}

export const MESSAGES = {
  required: 'Fyll ut feltet.',
  max: n => `Maks ${n} tegn.`,
  url: 'Skriv en full adresse som starter med https://',
  email: 'Skriv en gyldig e-postadresse, for eksempel navn@firma.no.',
  phone: 'Skriv telefonnummeret med tall og mellomrom, for eksempel 958 37 123.',
  slug: 'Bruk små bokstaver, tall og bindestrek, for eksempel nytt-lagerbygg.',
  link: 'Bruk en lenke som starter med # (en del av siden) eller https://',
  image: 'Bildet må ligge under assets/ eller content/uploads/ og være WebP, JPEG, PNG, SVG eller AVIF.',
  alt: 'Bildet trenger en kort tekst som beskriver det.',
  focus: 'Klikk i bildet for å velge utsnittet på nytt.',
  number: (min, max) => `Skriv et tall fra ${min} til ${max}.`,
  maxItems: n => `Maks ${n} rader.`,
  minItems: n => `Minst ${n} rad${n === 1 ? '' : 'er'}.`,
  select: 'Velg et av alternativene.',
  project: 'Velg et prosjekt som finnes.',
  pattern: 'Formatet stemmer ikke.',
}

export const settingsFields = [
  url('siteUrl', 'Adressen til nettstedet', {required: true, hint: 'Full adresse med / til slutt. Brukes i delingslenker og sitemap.xml.'}),
  text('title', 'Tittel i søkeresultater', {required: true, max: 70, hint: 'Vises i fanen og hos Google. Hold den under 60 tegn.'}),
  textarea('description', 'Beskrivelse i søkeresultater', {required: true, max: 170, rows: 3, hint: 'Én eller to setninger, helst under 155 tegn.'}),
  image('ogImage', 'Bilde ved deling', {alt: 'ogImageAlt', hint: 'Vises når noen deler lenken på Facebook eller i meldinger. Helst 1200 × 630 px.'}),
  text('ogImageAlt', 'Tekst som beskriver delingsbildet', {max: 140, requiredWith: 'ogImage'}),
  text('footerText', 'Kort tekst nederst på hver side', {max: 120, hint: 'Står under logoen nederst på alle sidene. Tomt felt: ingen tekst.'}),
]

export const navFields = [
  list('nav', 'Menyen øverst', [
    text('label', 'Tekst', {required: true, max: 30}),
    link('href', 'Lenke', {required: true, hint: 'For eksempel #prosjekter eller #kontakt.'}),
  ], {max: 8, min: 1, itemLabel: row => row.label || 'Ny lenke'}),
]

export const contactFields = [
  text('heading', 'Overskrift', {required: true, max: 80}),
  textarea('intro', 'Ingress', {max: 300, rows: 2}),
  phone('phone', 'Telefon', {required: true, hint: 'Med tall og mellomrom, for eksempel 958 37 123. Brukes i menyen, bunnen og på kontaktsiden.'}),
  email('email', 'E-post', {required: true, hint: 'Vises på kontaktsiden, i menyen og nederst på hver side.'}),
  email('inquiryEmail', 'Mottaker for forespørsler', {required: true, hint: 'Skjemaet på kontaktsiden og skissene fra «Skisser ditt bygg» går til denne adressen. Første gang en ny adresse får en forespørsel, sender FormSubmit en e-post med en lenke som må bekreftes før meldingene kommer fram.'}),
  url('inquiryEndpoint', 'Adresse for rask sending (valgfritt)', {https: true, hint: 'Adressen til Ferros egen sendetjeneste (Cloudflare), som sender forespørsler og PDF-er på sekunder. Tom: skjemaet sender via FormSubmit.'}),
  text('address', 'Adresse', {required: true, max: 100, hint: 'Kartlenken lages fra adressen.'}),
  text('orgNr', 'Organisasjonsnummer', {pattern: 'orgNr', max: 11, hint: 'Ni sifre, for eksempel 926 542 680.'}),
  url('facebookUrl', 'Facebook-side'),
  url('brochureUrl', 'Brosjyre'),
  url('privacyUrl', 'Personvernerklæring', {required: true}),
  text('formTitle', 'Overskrift over skjemaet', {required: true, max: 80}),
  textarea('formIntro', 'Tekst over skjemaet', {max: 300, rows: 2}),
  list('buildingTypes', 'Byggtyper i skjemaet', text('', 'Byggtype', {required: true, max: 40}), {max: 30}),
]

export const homeFields = [
  text('heading', 'Hovedoverskrift', {required: true, max: 80}),
  textarea('intro', 'Ingress', {max: 300, rows: 3}),
  field('video', 'mainFilm', 'Bytt film', {hint: 'MP4, maks 40 MB. Kontroller starttidene for scenene når du bytter film.'}),
  list('scenes', 'Scener i dronefilmen', [
    project('project', 'Prosjekt', {required: true}),
    text('label', 'Knappetekst', {required: true, max: 20, hint: 'Kort stedsnavn, for eksempel Nome.'}),
    number('start', 'Starttid i filmen (sekunder)', {required: true, min: 0, max: 600, step: 0.01}),
    text('title', 'Bildetekst', {required: true, max: 80}),
    image('image', 'Lite bilde ved siden av filmen'),
  ], {max: 12, sortable: true, itemLabel: row => `${row.label || 'Ny scene'} · ${row.start ?? 0} s`,
    check: rows => {
      const errors = []
      rows.forEach((row, i) => { if (i && Number(row.start) <= Number(rows[i - 1].start)) errors.push({path: [i, 'start'], message: 'Starttiden må være senere enn scenen før.'}) })
      return errors
    }}),
  list('films', 'Flere filmer på forsiden', [
    text('label', 'Knappetekst', {required:true,max:40}),
    project('project','Prosjekt',{required:true}),
    field('video','video','Videofil',{required:true}),
  ], {max:12,sortable:true,itemLabel:r=>r.label || 'Ny film'}),
  list('featured', 'Utvalgte prosjekter', [
    project('project', 'Prosjekt', {required: true}),
    text('title', 'Tittel på kortet', {required: true, max: 80}),
    text('meta', 'Sted og type', {max: 80, hint: 'For eksempel Dalen · Industri og kontor.'}),
    textarea('text', 'Kort tekst', {max: 200, rows: 2}),
    image('image', 'Bilde', {alt: 'alt'}),
    text('alt', 'Tekst som beskriver bildet', {max: 140, requiredWith: 'image'}),
  ], {max: 6, sortable: true, itemLabel: row => row.title || 'Nytt kort'}),
  object('building','Hva vi bygger',[
    text('heading','Overskrift',{required:true}), textarea('intro','Innledning'),
    list('items','Byggtyper',[text('label','Lenketekst',{required:true}),field('category','category','Prosjektkategori',{required:true})],{sortable:true,max:20,itemLabel:r=>r.label || 'Ny byggtype'})
  ]),
  object('process','Slik jobber vi',[
    text('heading','Overskrift',{required:true}), textarea('intro','Innledning'),
    image('image','Prosessbilde',{alt:'alt'}),text('alt','Bildebeskrivelse',{requiredWith:'image'}),
    list('steps','Trinn',[text('title','Tittel',{required:true}),textarea('text','Beskrivelse')],{sortable:true,max:16,itemLabel:r=>r.title || 'Nytt trinn'})
  ]),
  object('quotes', 'Kundene våre', [
    text('heading', 'Overskrift', {required: true, max: 80}),
    list('items', 'Sitater', [
      textarea('text', 'Sitat', {required: true, max: 600, rows: 3, hint: 'Skriv uten anførselstegn. «» settes på automatisk.'}),
      text('name', 'Navn', {required: true, max: 80}),
      text('org', 'Firma', {max: 100}),
      project('project', 'Lenke til prosjektet (valgfritt)', {hint: 'Navnet under sitatet lenker til prosjektet.'}),
    ], {max: 9, itemLabel: row => row.name || 'Nytt sitat'}),
  ], {hint: 'Uten sitater vises ikke delen på forsiden.'}),
]

export const aboutFields = [
  text('heading', 'Overskrift', {required: true, max: 80}),
  textarea('intro', 'Ingress', {max: 300, rows: 2}),
  image('heroImage', 'Stort bilde', {alt: 'heroAlt'}),
  text('heroAlt', 'Tekst som beskriver bildet', {max: 140, requiredWith: 'heroImage'}),
  text('teamHeading', 'Overskrift over ansatte', {required: true, max: 80}),
  textarea('teamIntro', 'Tekst over ansatte', {max: 300, rows: 2}),
  list('people', 'Ansatte', [
    text('name', 'Navn', {required: true, max: 80}),
    text('role', 'Stilling', {max: 80}),
    email('email', 'E-post'),
    phone('phone', 'Telefon'),
    image('photo', 'Portrett', {hint: 'Navnet brukes som tekst til bildet.'}),
  ], {max: 12, sortable: true, itemLabel: row => row.name || 'Ny person'}),
  text('joinTitle', 'Rekruttering, uthevet', {max: 60}),
  text('joinText', 'Rekruttering, tekst', {max: 160}),
  email('joinEmail', 'E-post for søknader'),
  text('officeHeading', 'Overskrift om kontoret', {required: true, max: 80}),
  textarea('officeText', 'Tekst om kontoret', {max: 400, rows: 3}),
  image('officePhoto', 'Bilde av kontoret', {alt: 'officeAlt'}),
  text('officeAlt', 'Tekst som beskriver bildet', {max: 140, requiredWith: 'officePhoto'}),
  text('briefHeading', 'Overskrift før første samtale', { max: 80}),
  textarea('briefText', 'Innledning før første samtale', {max: 300, rows: 2}),
  list('briefItems', 'Før første samtale', text('', 'Punkt', {required: true, max: 80}), {max: 20, sortable: true}),
  text('closingHeading', 'Overskrift nederst', {required: true, max: 80}),
  textarea('closingText', 'Tekst nederst', {max: 300, rows: 2}),
]

// Heading and intro of each category page (/prosjekter/kategori/<kategori>/).
export const categoryPageFields = [
  list('categoryPages', 'Kategorisidene', [
    field('category', 'category', 'Kategori', {required: true}),
    text('heading', 'Overskrift', {required: true, max: 80, hint: 'Tomt felt gir navnet på kategorien.'}),
    textarea('intro', 'Innledning', {max: 600, rows: 4, hint: 'To til fire korte setninger om byggene i kategorien. Brukes også i søkeresultater.'}),
  ], {max: 20, itemLabel: row => row.heading || row.category || 'Ny kategori'}),
]

// ---------- Own pages (content/pages/<adresse>.json), built from blocks ----------

const optionalHeading = text('heading', 'Overskrift (valgfritt)', {max: 120})
const bodyText = (opts = {}) => textarea('text', 'Tekst', {required: true, max: 6000, rows: 7,
  hint: 'Skriv vanlig tekst. En tom linje gir nytt avsnitt. Linjer som starter med «- » blir en punktliste.', ...opts})

// Each block: a name, a one-line hint for the «Legg til blokk» menu, its fields and a fresh copy.
export const BLOCKS = {
  text: {label: 'Tekst', hint: 'Overskrift og avsnitt, gjerne med punktliste.',
    fields: [optionalHeading, bodyText()],
    make: () => ({type: 'text', heading: '', text: ''})},
  image: {label: 'Bilde', hint: 'Ett bilde, vanlig bredde eller hele bredden.',
    fields: [image('image', 'Bilde', {required: true, alt: 'alt'}), text('alt', 'Tekst som beskriver bildet', {max: 140, requiredWith: 'image'}),
      text('caption', 'Bildetekst (valgfritt)', {max: 200, hint: 'Står under bildet.'}),
      select('width', 'Bredde', {options: [{value: 'normal', label: 'Vanlig'}, {value: 'full', label: 'Hele bredden'}]})],
    make: () => ({type: 'image', image: '', alt: '', caption: '', width: 'normal'})},
  imageText: {label: 'Bilde og tekst', hint: 'Bilde på den ene siden, tekst på den andre.',
    fields: [image('image', 'Bilde', {required: true, alt: 'alt'}), text('alt', 'Tekst som beskriver bildet', {max: 140, requiredWith: 'image'}),
      optionalHeading, bodyText({rows: 5}),
      select('side', 'Bildet står', {options: [{value: 'left', label: 'Til venstre'}, {value: 'right', label: 'Til høyre'}]})],
    make: () => ({type: 'imageText', image: '', alt: '', heading: '', text: '', side: 'left'})},
  gallery: {label: 'Bildegalleri', hint: 'Flere bilder som åpnes større, som på prosjektsidene.',
    fields: [optionalHeading, gallery('images', 'Bilder', {min: 1, hint: 'Dra bildene i ⋮⋮ for å endre rekkefølgen.'}), galleryLayout('layout')],
    make: () => ({type: 'gallery', heading: '', images: [], layout: 'grid'})},
  facts: {label: 'Faktaliste', hint: 'Rader med overskrift og verdi, som «Fakta» på prosjektene.',
    fields: [optionalHeading, list('rows', 'Rader', [text('label', 'Overskrift', {required: true, max: 40}), text('value', 'Verdi', {required: true, max: 200})],
      {min: 1, max: 20, itemLabel: row => row.label || 'Ny rad'})],
    make: () => ({type: 'facts', heading: 'Fakta', rows: [{label: '', value: ''}]})},
  projects: {label: 'Prosjekter', hint: 'Prosjektkort fra en kategori, eller prosjekter du velger selv.',
    fields: [optionalHeading,
      select('source', 'Hvilke prosjekter', {required: true, structural: true, options: [{value: 'category', label: 'Alle i en kategori'}, {value: 'pick', label: 'Velg selv'}]}),
      field('category', 'category', 'Kategori', {showIf: row => row.source === 'category'}),
      list('projects', 'Prosjektene', project('', 'Prosjekt', {required: true}), {max: 12, showIf: row => row.source === 'pick'})],
    make: () => ({type: 'projects', heading: 'Prosjekter', source: 'category', category: '', projects: []})},
  contact: {label: 'Kontaktknapp', hint: 'Det mørke feltet med «Send forespørsel» og «Ring».',
    fields: [text('heading', 'Overskrift', {required: true, max: 80}), textarea('text', 'Tekst (valgfritt)', {max: 300, rows: 2})],
    make: () => ({type: 'contact', heading: 'Har du et prosjekt på gang?', text: 'Ring for en uforpliktende prat. Du trenger ikke ha tegninger klare.'})},
}

const snippet = value => { const s = String(value || '').replace(/\s+/g, ' ').trim(); return s.length > 40 ? s.slice(0, 38) + ' …' : s }
export const blockLabel = row => {
  const name = BLOCKS[row?.type]?.label || 'Ukjent blokk'
  const more = snippet(row?.heading || row?.text || row?.caption || row?.alt)
  return more ? `${name}: ${more}` : name
}

// Rules a block's fields cannot say alone.
function checkBlocks(rows) {
  const errors = []
  rows.forEach((row, i) => {
    if (!BLOCKS[row?.type]) errors.push({path: [i], message: 'Ukjent blokk. Fjern den.'})
    else if (row.type === 'projects' && row.source === 'category' && !row.category) errors.push({path: [i, 'category'], message: MESSAGES.required})
    else if (row.type === 'projects' && row.source === 'pick' && !(row.projects || []).length) errors.push({path: [i, 'projects'], message: MESSAGES.minItems(1)})
  })
  return errors
}

export function pageFields() {
  return [
    text('title', 'Tittel', {required: true, max: 100, hint: 'Den store overskriften øverst på siden. Brukes også i fanen og hos Google.'}),
    slug('slug', 'Adresse', {required: true, max: 60, hint: 'Siden får adressen /adresse/. Bytt den helst ikke etter publisering.'}),
    textarea('intro', 'Ingress (valgfritt)', {max: 300, rows: 2, hint: 'Kort tekst ved siden av tittelen.'}),
    boolean('inMenu', 'Vis i menyen øverst', {structural: true}),
    text('menuLabel', 'Tekst i menyen', {max: 30, hint: 'Tomt felt gir tittelen.', showIf: p => p.inMenu === true}),
    number('menuPosition', 'Plass i menyen', {min: 1, max: 12, step: 1, hint: '1 er først. Tomt felt: sist.', showIf: p => p.inMenu === true}),
    list('blocks', 'Innhold', row => BLOCKS[row?.type]?.fields || [], {max: 40, duplicate: true, itemLabel: blockLabel, check: checkBlocks,
      addLabel: '+ Legg til blokk', add: Object.values(BLOCKS).map(({label, hint, make}) => ({label, hint, make})),
      hint: 'Siden bygges av blokker, ovenfra og ned. Dra i ⋮⋮ for å flytte en blokk.'}),
    text('seoTitle', 'Tittel i søkeresultater (valgfritt)', {max: 70, hint: 'Tomt felt gir tittelen.'}),
    textarea('seoDescription', 'Beskrivelse i søkeresultater (valgfritt)', {max: 170, rows: 2, hint: 'Tomt felt gir ingressen. Helst under 155 tegn.'}),
  ]
}

// Addresses the site uses itself; an own page cannot take them.
export const RESERVED_PAGE_SLUGS = ['prosjekter', 'om-oss', 'kontakt', 'skisser-ditt-bygg', 'admin', 'assets', 'css', 'js', 'content', 'lib', 'demo', '404', 'kategori']

export function validatePage(doc, ctx = {}) {
  const errors = validateFields(pageFields(), doc, ctx)
  if (typeof doc?.published !== 'boolean') errors.push({path: ['published'], message: MESSAGES.select})
  if (doc?.inMenu !== undefined && typeof doc.inMenu !== 'boolean') errors.push({path: ['inMenu'], message: MESSAGES.select})
  if (ctx.fileSlug && doc?.slug !== ctx.fileSlug) errors.push({path: ['slug'], message: 'Adressen må være lik filnavnet.'})
  if (RESERVED_PAGE_SLUGS.includes(doc?.slug)) errors.push({path: ['slug'], message: 'Denne adressen brukes av nettstedet. Velg en annen.'})
  return errors
}

export function projectFields(categories = {}) {
  return [
    text('title', 'Navn på prosjektet', {required: true, max: 100}),
    slug('slug', 'Adresse', {required: true, max: 60, hint: 'Brukes i lenken /prosjekter/adresse/. Bytt den helst ikke etter publisering.'}),
    select('category', 'Kategori', {required: true, options: Object.entries(categories).map(([value, label]) => ({value, label}))}),
    text('sted', 'Sted', {required: true, max: 60}),
    textarea('lead', 'Kort tekst', {required: true, max: 300, rows: 2, hint: 'Vises på prosjektkortet og øverst på prosjektsiden.'}),
    text('headline', 'Overskrift på prosjektsiden', {max: 120, hint: 'Tomt felt gir navnet på prosjektet.'}),
    image('hero', 'Hovedbilde', {alt: 'heroAlt'}),
    text('heroAlt', 'Tekst som beskriver hovedbildet', {max: 140, requiredWith: 'hero'}),
    focus('heroFocus', 'Utsnitt av hovedbildet'),
    list('body', 'Brødtekst', textarea('', 'Avsnitt', {required: true, max: 1500, rows: 4}), {max: 20, sortable: true}),
    list('specs', 'Leveransen', text('', 'Punkt', {required: true, max: 160}), {max: 20, sortable: true}),
    text('client', 'Byggherre', {max: 100}),
    text('byggetid', 'Byggetid', {max: 60, hint: 'For eksempel Juni – november 2023.'}),
    text('completed', 'Ferdigstilt', {max: 7, pattern: 'completed', hint: 'Året bygget sto ferdig, for eksempel 2023 eller 2026-10. Brukes bare til å sortere prosjektene i admin. Tomt felt: året i byggetiden eller faktaene.',
      placeholder: p => { const d = projectDate({...p, completed: ''}); return d ? completedText(d) + ' (funnet i teksten)' : '' }}),
    list('facts', 'Fakta', [
      text('label', 'Overskrift', {required: true, max: 40}),
      text('value', 'Verdi', {required: true, max: 120}),
    ], {max: 12, sortable: true, itemLabel: row => row.label || 'Ny rad'}),
    gallery('gallery', 'Bilder', {hero: {src: 'hero', alt: 'heroAlt', focus: 'heroFocus'},
      hint: 'Hovedbildet vises på prosjektkortet og øverst på prosjektsiden. Resten vises i bildegalleriet. Dra bildene i ⋮⋮ for å endre rekkefølgen. Uten beskrivelse heter bildet «prosjektnavn, bilde 1».'}),
    galleryLayout('galleryLayout', 'Oppsett for bildegalleriet'),
    object('quote', 'Sitat fra kunden', [
      textarea('text', 'Sitat', {max: 600, rows: 3}),
      text('name', 'Navn', {max: 80, requiredWith: 'text'}),
      text('org', 'Firma', {max: 100}),
    ]),
    text('seoTitle', 'Tittel i søkeresultater (valgfritt)', {max: 70, hint: 'Tomt felt gir navnet og stedet, for eksempel «Vaskehall for Glitra, Moss».'}),
    textarea('seoDescription', 'Beskrivelse i søkeresultater (valgfritt)', {max: 170, rows: 2, hint: 'Tomt felt gir den korte teksten. Helst under 155 tegn.'}),
  ]
}

// Addresses the site uses itself and that no project may take.
export const RESERVED_SLUGS = ['kategori']

export const SECTIONS = {
  home: {label: 'Forside', fields: homeFields},
  about: {label: 'Om oss', fields: aboutFields},
  contact: {label: 'Kontakt', fields: contactFields},
  settings: {label: 'Innstillinger', fields: [...settingsFields]},
  nav: {label: 'Meny', fields: navFields},
  categoryPages: {label: 'Kategorier', fields: categoryPageFields},
}

const isEmpty = value => value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length)

export function checkUrl(value) {
  try {
    const u = new URL(value)
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname && !/\s/.test(value)
  } catch { return false }
}

// Returns a message for a single value, or '' when it is fine.
export function checkValue(def, value, ctx = {}, sibling = {}) {
  if (def.requiredWith && isEmpty(value) && !isEmpty(sibling[def.requiredWith])) return def.requiredWith.match(/image|photo|hero/i) ? MESSAGES.alt : MESSAGES.required
  if (isEmpty(value)) return def.required ? MESSAGES.required : ''
  switch (def.type) {
    case 'text': case 'textarea':
      if (typeof value !== 'string') return MESSAGES.required
      if (def.max && value.length > def.max) return MESSAGES.max(def.max)
      if (def.pattern && !PATTERNS[def.pattern].test(value.trim())) return PATTERN_MESSAGES[def.pattern] || MESSAGES.pattern
      return ''
    case 'url': return checkUrl(value) && (!def.https || /^https:\/\//i.test(value)) ? '' : MESSAGES.url
    case 'email': return PATTERNS.email.test(value) ? '' : MESSAGES.email
    case 'phone': return PATTERNS.phone.test(value) && value.replace(/\D/g, '').length >= 8 ? '' : MESSAGES.phone
    case 'link': return /^#[a-z0-9\-/]*$/i.test(value) || checkUrl(value) ? '' : MESSAGES.link
    case 'slug': return PATTERNS.slug.test(value) && value.length <= (def.max || 60) ? '' : MESSAGES.slug
    case 'video': return /^content\/uploads\/[a-z0-9-]+\.mp4$/.test(value) ? '' : 'Last opp en MP4-film.'
    case 'image': return typeof value === 'string' && PATTERNS.image.test(value) && !value.includes('..') ? '' : MESSAGES.image
    case 'focus': return validFocus(value) ? '' : MESSAGES.focus
    case 'galleryImage': {
      if (typeof value === 'string') return checkValue({type: 'image'}, value)
      if (typeof value !== 'object' || Array.isArray(value)) return MESSAGES.image
      const unknown = Object.keys(value).some(k => !['src', 'alt', 'focus'].includes(k))
      if (unknown) return MESSAGES.image
      return checkValue({type: 'image', required: true}, value.src)
        || (value.alt != null && (typeof value.alt !== 'string' || value.alt.length > 140) ? MESSAGES.max(140) : '')
        || (value.focus ? checkValue({type: 'focus'}, value.focus) : '')
    }
    case 'number': {
      const n = typeof value === 'number' ? value : NaN
      return Number.isFinite(n) && n >= def.min && n <= def.max ? '' : MESSAGES.number(def.min, def.max)
    }
    case 'category': return Object.hasOwn(ctx.categories || {},value) ? '' : MESSAGES.select
    case 'select': return def.options.some(o => o.value === value) ? '' : MESSAGES.select
    case 'project': return !ctx.projects || ctx.projects.includes(value) ? '' : MESSAGES.project
    case 'boolean': return typeof value === 'boolean' ? '' : MESSAGES.select
    default: return ''
  }
}

// Validates an object against a field list. Returns [{path: [...], message}].
export function validateFields(fields, data, ctx = {}, base = []) {
  const errors = []
  const obj = data && typeof data === 'object' ? data : {}
  for (const def of fields) {
    const value = obj[def.key]
    const path = [...base, def.key]
    if (def.type === 'list') {
      const rows = value ?? []
      if (!Array.isArray(rows)) { errors.push({path, message: MESSAGES.required}); continue }
      if (def.max && rows.length > def.max) errors.push({path, message: MESSAGES.maxItems(def.max)})
      if (def.min && rows.length < def.min) errors.push({path, message: MESSAGES.minItems(def.min)})
      rows.forEach((row, i) => {
        if (typeof def.of === 'function') errors.push(...validateFields(def.of(row), row, ctx, [...path, i]))
        else if (Array.isArray(def.of)) errors.push(...validateFields(def.of, row, ctx, [...path, i]))
        else {
          const message = checkValue(def.of, row, ctx)
          if (message) errors.push({path: [...path, i], message})
        }
      })
      if (def.check) errors.push(...def.check(rows).map(e => ({...e, path: [...path, ...e.path]})))
    } else if (def.type === 'object') {
      if (value != null) errors.push(...validateFields(def.fields, value, ctx, path))
    } else {
      const message = checkValue(def, value, ctx, obj)
      if (message) errors.push({path, message})
    }
  }
  return errors
}

export function validateSite(site, ctx = {}) {
  const errors = []
  const part = (key, fields) => errors.push(...validateFields(fields, site?.[key], ctx, [key]))
  part('settings', settingsFields)
  part('contact', contactFields)
  errors.push(...validateFields(homeFields, site?.home, {...ctx,categories:site?.categories}, ['home']))
  part('about', aboutFields)
  errors.push(...validateFields(navFields, site, ctx))
  errors.push(...validateFields(categoryPageFields, site, {...ctx, categories: site?.categories}))
  const cats = site?.categories
  if (!cats || typeof cats !== 'object' || !Object.keys(cats).length) errors.push({path: ['categories'], message: MESSAGES.required})
  else for (const [key, label] of Object.entries(cats)) {
    if (!PATTERNS.slug.test(key)) errors.push({path: ['categories', key], message: MESSAGES.pattern})
    else if (typeof label !== 'string' || !label.trim()) errors.push({path: ['categories', key], message: MESSAGES.required})
    else if (label.length > 40) errors.push({path: ['categories', key], message: MESSAGES.max(40)})
  }
  return errors
}

export function validateProject(doc, ctx = {}) {
  const errors = validateFields(projectFields(ctx.categories || {}), doc, ctx)
  if (typeof doc?.published !== 'boolean') errors.push({path: ['published'], message: MESSAGES.select})
  if (doc?.order !== undefined && !Number.isFinite(doc.order)) errors.push({path: ['order'], message: MESSAGES.number(0, 9999)})
  if (ctx.fileSlug && doc?.slug !== ctx.fileSlug) errors.push({path: ['slug'], message: 'Adressen må være lik filnavnet.'})
  if (RESERVED_SLUGS.includes(doc?.slug)) errors.push({path: ['slug'], message: 'Denne adressen brukes av nettstedet. Velg en annen.'})
  return errors
}

export const formatPath = path => path.join('.')
