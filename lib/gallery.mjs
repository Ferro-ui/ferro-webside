// Gallery photos. A photo is either a plain path ("assets/…/bilde.webp", the old form that most
// content files still use) or {src, alt, focus}. The admin writes the object form only when the
// photo gets a description or a focus point, so untouched content stays as it is.

import {escape} from './util.mjs'

// "40% 30%": the point of the photo that must stay visible when it is cropped.
export const FOCUS = /^(\d{1,3}(?:\.\d+)?)% (\d{1,3}(?:\.\d+)?)%$/

export function validFocus(value) {
  const m = FOCUS.exec(String(value ?? ''))
  return !!m && Number(m[1]) <= 100 && Number(m[2]) <= 100
}

export function galleryItem(value) {
  if (typeof value === 'string') return {src: value, alt: '', focus: ''}
  if (value && typeof value === 'object') return {src: String(value.src ?? ''), alt: String(value.alt ?? ''), focus: String(value.focus ?? '')}
  return {src: '', alt: '', focus: ''}
}

// The shortest form of a photo: the path alone when it has no description and no focus point.
export function compactItem({src = '', alt = '', focus = ''}) {
  if (!alt && !focus) return src
  return {src, ...(alt ? {alt} : {}), ...(focus ? {focus} : {})}
}

export const galleryItems = list => (Array.isArray(list) ? list : []).map(galleryItem).filter(item => item.src)

// The style attribute that keeps the focus point in view where a photo is cropped.
export const focusStyle = focus => validFocus(focus) ? ` style="object-position: ${escape(focus)}"` : ''

// A point clicked on the photo (0–1 across and down) as a focus value.
export function focusFromPoint(x, y) {
  const pct = v => Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 100)
  return `${pct(x)}% ${pct(y)}%`
}

// The point of a focus value as fractions, for drawing the marker. Centre when not set.
export function focusPoint(focus) {
  const m = FOCUS.exec(String(focus ?? ''))
  return m ? {x: Number(m[1]) / 100, y: Number(m[2]) / 100} : {x: 0.5, y: 0.5}
}

export const GALLERY_LAYOUTS = [
  {value: 'grid', label: 'Rutenett'},
  {value: 'feature', label: 'Stort første bilde'},
]
