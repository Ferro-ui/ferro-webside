import {escape} from '../util.mjs'
import {ASSET_IMAGES} from '../asset-images.mjs'

// Uploads from the admin come with 1280 and 640 px copies next to the original:
// content/uploads/name.webp, name-1280.webp, name-640.webp.
// Photos under assets/ follow the same naming; lib/asset-images.mjs lists their size
// and which copies exist (scripts/image-manifest.mjs writes it).
export const UPLOAD_WIDTHS = [640, 1280]
export const MAX_UPLOAD_SIDE = 2400

export const isUpload = path => /^content\/uploads\/[^/]+\.webp$/.test(String(path || ''))
export const variantPath = (path, width) => String(path).replace(/\.webp$/, `-${width}.webp`)
export const uploadFamily = path => isUpload(path) ? [path, ...UPLOAD_WIDTHS.map(w => variantPath(path, w))] : [path]

// Where a photo is shown decides which copy the browser needs.
export const SIZES = {
  half: '(max-width: 700px) 100vw, 50vw',
  card: '(max-width: 490px) 100vw, (max-width: 760px) 50vw, 33vw',
  feature: '(max-width: 760px) 92vw, (max-width: 1520px) 30vw, 460px',
  wide: '(max-width: 1520px) 94vw, 1440px',
  person: '(max-width: 490px) 112px, (max-width: 760px) 50vw, (max-width: 979px) 33vw, 25vw',
}

// {width, height, widths: [[url-path, w], ...]} or null when nothing is known.
export function imageSet(path) {
  if (isUpload(path)) return {widths: [...UPLOAD_WIDTHS.map(w => [variantPath(path, w), w]), [path, MAX_UPLOAD_SIDE]]}
  const known = ASSET_IMAGES[path]
  if (!known) return null
  const [width, height, smaller = []] = known
  return {width, height, widths: [...smaller.map(w => [variantPath(path, w), w]), [path, width]]}
}

// The 640 px copy of a photo when there is one, for small pictures (film neighbours, gallery thumbnails).
export const smallCopy = path => imageSet(path)?.widths.find(([, w]) => w === 640)?.[0] || path

export function srcsetFor(path, img = x => x, sizes = SIZES.half) {
  const set = imageSet(path)
  if (!set || set.widths.length < 2) return ''
  const urls = set.widths.map(([p, w]) => [img(p), w])
  // Data URLs contain commas and cannot sit in srcset. They only occur in the admin preview.
  if (urls.some(([u]) => /^(data|blob):/.test(u))) return ''
  return ` srcset="${escape(urls.map(([u, w]) => `${u} ${w}w`).join(', '))}" sizes="${escape(sizes)}"`
}

// width/height attributes from the real file, so the box is reserved before the photo loads.
export function dimsFor(path, fallback = '') {
  const set = imageSet(path)
  return set?.width ? ` width="${set.width}" height="${set.height}"` : fallback
}
