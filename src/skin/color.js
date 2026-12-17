// Colour spaces for the skin. Palettes are authored in OKLCH (lightness 0..1,
// chroma 0..~0.37, hue in degrees) because equal steps there look equal.
// Conversion matrices from Björn Ottosson's OKLab definition.

import { clamp, lerp } from '../core/math.js'

export const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
export const toGamma = c => c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055
/** 0xRRGGBB to linear rgb. */
export const hex = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map(toLinear)
/** Linear rgb to 0xRRGGBB. */
export const toHex = c => c.map(v => Math.round(clamp(toGamma(clamp(v))) * 255)).reduce((s, v) => s * 256 + v, 0)
/** '#rrggbb', 0xRRGGBB, [r,g,b] linear or { l, c, h } to linear rgb. */
export function linear(v) {
  if (typeof v === 'number') return hex(v)
  if (typeof v === 'string') return hex(parseInt(v.replace('#', ''), 16))
  if (Array.isArray(v)) return v.slice(0, 3)
  if (v && 'l' in v) return oklch(v.l, v.c ?? 0, v.h ?? 0)
  throw new TypeError(`Not a colour: ${v}`)
}

export function linearToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s]
}

export function oklabToLinear([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s]
}

const inGamut = c => c.every(v => v >= -1e-4 && v <= 1.0001)

/** OKLCH to linear rgb. Chroma is reduced until the colour fits sRGB, so hue and lightness hold. */
export function oklch(L, C, H) {
  const h = H * Math.PI / 180, ca = Math.cos(h), sa = Math.sin(h)
  let rgb = oklabToLinear([L, C * ca, C * sa])
  if (inGamut(rgb)) return rgb.map(v => clamp(v))
  let lo = 0, hi = C
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (inGamut(oklabToLinear([L, m * ca, m * sa]))) lo = m; else hi = m }
  return oklabToLinear([L, lo * ca, lo * sa]).map(v => clamp(v))
}

/** Linear rgb to [L, C, H degrees]. */
export function toOklch(rgb) {
  const [L, a, b] = linearToOklab(rgb.map(v => Math.max(0, v)))
  const H = Math.atan2(b, a) * 180 / Math.PI
  return [L, Math.hypot(a, b), H < 0 ? H + 360 : H]
}

/** Mix two linear colours in OKLab, which keeps mid tones from going grey or muddy. */
export function mixLab(a, b, t) {
  const A = linearToOklab(a), B = linearToOklab(b)
  return oklabToLinear([lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]).map(v => clamp(v))
}

/** Relative luminance of a linear colour. */
export const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

/** Shortest signed distance between two hues, degrees. */
export const hueDelta = (a, b) => ((b - a) % 360 + 540) % 360 - 180
