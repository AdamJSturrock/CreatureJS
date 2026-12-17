// Small helpers shared by the genome modules: exact rounding, suggestions,
// URL-safe base64 and stable hashing of plain data.

import { hash } from '../core/rng.js'

/** Round to a step that is a power of ten, so the same double comes back from JSON. */
export function roundTo(x, digits) {
  const p = 10 ** digits
  return Math.round(x * p) / p
}

/** Round to four significant digits. Gives the same double as parsing the printed number. */
export function roundSig(x, sig = 4) {
  if (!(x > 0)) return x
  let e = Math.floor(Math.log10(x)) - (sig - 1)
  let m = Math.round(e < 0 ? x * 10 ** -e : x / 10 ** e)
  if (m >= 10 ** sig) { m = Math.round(m / 10); e++ }
  return fromSig(m, e)
}
export const fromSig = (m, e) => e < 0 ? m / 10 ** -e : m * 10 ** e

/** Edit distance, for "did you mean" hints. */
export function editDistance(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = t
    }
  }
  return d[b.length]
}

/** The closest name in `list`, or '' when nothing is close. */
export function closest(name, list) {
  let best = '', score = Infinity
  for (const n of list) {
    const s = editDistance(String(name).toLowerCase(), n.toLowerCase())
    if (s < score) { score = s; best = n }
  }
  return score <= Math.max(2, String(name).length * 0.4) ? best : ''
}
export const hint = (name, list) => { const c = closest(name, list); return c ? ` Did you mean "${c}"?` : '' }

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** Bytes to base64url without padding. */
export function toBase64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = bytes[i] << 16 | (bytes[i + 1] ?? 0) << 8 | (bytes[i + 2] ?? 0)
    s += B64[n >> 18 & 63] + B64[n >> 12 & 63]
    if (i + 1 < bytes.length) s += B64[n >> 6 & 63]
    if (i + 2 < bytes.length) s += B64[n & 63]
  }
  return s
}
export function fromBase64(s) {
  const out = []
  let n = 0, bits = 0
  for (const ch of s) {
    const v = B64.indexOf(ch)
    if (v < 0) throw new SyntaxError(`"${ch}" is not part of a genome code`)
    n = n << 6 | v; bits += 6
    if (bits >= 8) { bits -= 8; out.push(n >> bits & 255) }
  }
  return Uint8Array.from(out)
}

/** JSON with sorted keys and numbers rounded to `digits`, for hashing and comparing. */
export function stableJson(value, digits = 6) {
  const walk = v => {
    if (typeof v === 'number') return Number.isFinite(v) ? roundTo(v, digits) + 0 : String(v)
    if (ArrayBuffer.isView(v)) return Array.from(v, walk)
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const o = {}
      for (const k of Object.keys(v).sort()) if (v[k] !== undefined && typeof v[k] !== 'function') o[k] = walk(v[k])
      return o
    }
    return v
  }
  return JSON.stringify(walk(value))
}
export const hashJson = (value, digits) => hash(stableJson(value, digits))

/** Deep copy of plain JSON data. Throws on things JSON cannot hold. */
export function plain(value, what = 'value') {
  if (value === undefined || value === null) return value
  const s = JSON.stringify(value, (k, v) => {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new TypeError(`${what}${k ? '.' + k : ''} is ${v}; genomes hold finite numbers only`)
    if (typeof v === 'function') throw new TypeError(`${what}${k ? '.' + k : ''} is a function; genomes are plain JSON`)
    return v
  })
  return JSON.parse(s)
}
