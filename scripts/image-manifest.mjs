// Writes lib/asset-images.mjs: pixel size and smaller copies of the photos under assets/.
// A photo name.webp may have name-1280.webp and name-640.webp next to it (the same
// convention as admin uploads). The render uses this for srcset, sizes, width and height.
// Usage: node scripts/image-manifest.mjs   (run after adding or replacing photos)
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const VARIANT = /-(640|1280)\.webp$/

export function webpSize(buf) {
  const chunk = buf.toString('ascii', 12, 16)
  if (chunk === 'VP8X') return {w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3)}
  if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return {w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1} }
  if (chunk === 'VP8 ') return {w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff}
  return null
}

function walk(dir) {
  return fs.readdirSync(path.join(root, dir), {withFileTypes: true}).flatMap(e =>
    e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name])
}

function main() {
  const images = {}
  for (const file of walk('assets').filter(f => f.endsWith('.webp') && !VARIANT.test(f)).sort()) {
    const size = webpSize(fs.readFileSync(path.join(root, file)))
    if (!size) continue
    const widths = [640, 1280].filter(w => w < size.w && fs.existsSync(path.join(root, file.replace(/\.webp$/, `-${w}.webp`))))
    images[file] = widths.length ? [size.w, size.h, widths] : [size.w, size.h]
  }
  const out = '// Written by scripts/image-manifest.mjs. [width, height, smaller copies]\nexport const ASSET_IMAGES = {\n' +
    Object.entries(images).map(([k, v]) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n') + ',\n}\n'
  fs.writeFileSync(path.join(root, 'lib/asset-images.mjs'), out)
  console.log(Object.keys(images).length + ' bilder, ' + Object.values(images).filter(v => v[2]).length + ' med mindre kopier')
}

if (import.meta.url === `file://${process.argv[1]}`) main()
