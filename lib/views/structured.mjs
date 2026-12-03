// Structured data (JSON-LD) for search engines. Only facts from content/ go in.

import {scriptJson} from '../util.mjs'
import {telHref} from '../util.mjs'
import {SITE_NAME, pagePath} from '../pages.mjs'

export const LEGAL_NAME = 'Ferro Stålentreprenør AS'

const abs = (path, siteUrl) => { try { return new URL(path, siteUrl).href } catch { return '' } }
const tag = data => `<script type="application/ld+json">${scriptJson(data)}</script>`

// "Ringsevja 3, 3830 Ulefoss" -> street, postal code and place.
export function postalAddress(address) {
  const m = String(address || '').match(/^(.*?),\s*(\d{4})\s+(.+)$/)
  if (!m) return address ? {'@type': 'PostalAddress', streetAddress: address, addressCountry: 'NO'} : undefined
  return {'@type': 'PostalAddress', streetAddress: m[1].trim(), postalCode: m[2], addressLocality: m[3].trim(), addressCountry: 'NO'}
}

export function organization(site) {
  const s = site.settings || {}, c = site.contact || {}
  const url = s.siteUrl
  const org = {
    '@type': 'GeneralContractor', '@id': abs('#firma', url), name: SITE_NAME, legalName: LEGAL_NAME, url,
    logo: abs('assets/img/ferro-logo.svg', url),
    ...(s.ogImage ? {image: abs(s.ogImage, url)} : {}),
    ...(c.phone ? {telephone: telHref(c.phone).replace(/^tel:/, '')} : {}),
    ...(c.email ? {email: c.email} : {}),
    ...(c.address ? {address: postalAddress(c.address)} : {}),
    ...(c.orgNr ? {identifier: {'@type': 'PropertyValue', propertyID: 'Organisasjonsnummer', value: c.orgNr.replace(/\s/g, '')}} : {}),
    ...(c.facebookUrl ? {sameAs: [c.facebookUrl]} : {}),
  }
  // The content says where Ferro delivers: "over hele Norge" / "i hele Norge".
  if (/(over|i) hele Norge/.test([s.description, site.about?.intro].join(' '))) org.areaServed = {'@type': 'Country', name: 'Norge'}
  return org
}

export function homeData(site) {
  const url = site.settings?.siteUrl
  return tag({'@context': 'https://schema.org', '@graph': [
    organization(site),
    {'@type': 'WebSite', '@id': abs('#nettsted', url), name: SITE_NAME, url, inLanguage: 'nb-NO', publisher: {'@id': abs('#firma', url)}},
  ]})
}

function breadcrumbs(items, siteUrl) {
  return {'@type': 'BreadcrumbList', itemListElement: items.map(([name, page], i) => ({'@type': 'ListItem', position: i + 1, name, item: abs(pagePath(page), siteUrl)}))}
}

export function categoryData(site, key) {
  const url = site.settings?.siteUrl
  return tag({'@context': 'https://schema.org', ...breadcrumbs([['Forside', {type: 'home'}], ['Prosjekter', {type: 'list'}], [site.categories[key], {type: 'category', key}]], url)})
}

export function projectData(site, p, meta) {
  const url = site.settings?.siteUrl
  const page = {type: 'project', slug: p.slug}
  return tag({'@context': 'https://schema.org', '@graph': [
    breadcrumbs([['Forside', {type: 'home'}], ['Prosjekter', {type: 'list'}], [p.title, page]], url),
    {'@type': 'CreativeWork', '@id': abs(pagePath(page) + '#prosjekt', url), url: abs(pagePath(page), url), name: p.title, headline: p.headline || p.title,
      description: meta.description, inLanguage: 'nb-NO',
      ...(p.hero ? {image: abs(p.hero, url)} : {}),
      ...(p.sted ? {contentLocation: {'@type': 'Place', name: p.sted}} : {}),
      creator: {'@id': abs('#firma', url)}},
  ]})
}
