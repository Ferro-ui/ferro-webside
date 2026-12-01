// A link that opens a visitor's sketch in the configurator. The inquiry e-mail carries it,
// so Ferro can see the same building in 3D. The sketch state is compact JSON, deflated with
// CompressionStream when the browser has it, written as base64url in ?skisse=… on the
// site address. The link never touches storage: the sketch lives only in memory, as usual.
// Format: '1z' + base64url(deflate-raw(json)) or '1j' + base64url(json).
const ferroSketchLink = (() => {
  const PARAM = 'skisse'
  const MAX = 6000 // characters in the parameter; longer links are left out of the e-mail
  const canDeflate = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'

  function toBase64url(bytes) {
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }
  function fromBase64url(text) {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url')
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4))
    return Uint8Array.from(binary, c => c.charCodeAt(0))
  }
  async function pipe(bytes, stream) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(stream))
    return new Uint8Array(await out.arrayBuffer())
  }

  // Pure: what goes into the link. Only plain data; the loader in js/sketch.js decides what is kept.
  const compact = state => JSON.parse(JSON.stringify(state ?? null))

  // Resolves the parameter value, or '' when the sketch does not fit in a link.
  async function encode(state, {deflate = canDeflate()} = {}) {
    const json = new TextEncoder().encode(JSON.stringify(compact(state)))
    const value = deflate ? '1z' + toBase64url(await pipe(json, new CompressionStream('deflate-raw'))) : '1j' + toBase64url(json)
    return value.length <= MAX ? value : ''
  }

  // Resolves a plain object that looks like a sketch, or null for anything else. Never throws.
  async function decode(value) {
    try {
      if (typeof value !== 'string' || value.length < 3 || value.length > MAX) return null
      const kind = value.slice(0, 2)
      let bytes = fromBase64url(value.slice(2))
      if (kind === '1z') {
        if (!canDeflate()) return null
        bytes = await pipe(bytes, new DecompressionStream('deflate-raw'))
      } else if (kind !== '1j') return null
      if (bytes.length > 200000) return null
      const data = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes))
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null
      if (!['length', 'width', 'height'].every(k => Number.isFinite(data[k]) && data[k] > 0)) return null
      return data
    } catch { return null }
  }

  // The site address (no query, no hash) + ?skisse=… + #byggskisse. '' when the sketch is too big.
  async function url(state, base) {
    const value = await encode(state)
    if (!value) return ''
    const address = new URL(base)
    address.search = '?' + PARAM + '=' + value
    address.hash = 'byggskisse'
    return address.href
  }

  const param = search => new URLSearchParams(search || '').get(PARAM)

  // Runs start(sketch | null). Without a link it runs at once, as before; with one it waits for decoding.
  function whenReady(start, search = typeof location !== 'undefined' ? location.search : '') {
    const value = param(search)
    if (!value) return start(null)
    decode(value).then(sketch => start(sketch), () => start(null))
  }

  return {PARAM, MAX, encode, decode, url, param, whenReady}
})()
