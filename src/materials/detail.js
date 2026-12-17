// Detail maps from src/skin/textures.js as three.js textures, shared by every creature.
// Packed RGBA: tangent-space normal x and y, height, cavity.

import { DataTexture, RGBAFormat, UnsignedByteType, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, NoColorSpace } from 'three'
import { detailMap, DETAILS } from '../skin/textures.js'

/** Features across one tile of each map, so a tile is this many detail spacings wide. */
export const FEATURES = { pebble: 16, overlap: 10, wrinkle: 12, pores: 32, chitin: 16, fur: 48, barbs: 16, cracked: 8 }

const ALIASES = { scale: 'pebble', plate: 'overlap', hide: 'wrinkle', stone: 'cracked', feather: 'barbs' }
const cache = new Map()

/** The detail kind a covering's detail name maps to, or null. */
export function detailKind(name) {
  const k = ALIASES[name] ?? name
  return DETAILS.includes(k) ? k : null
}

/**
 * A shared, mipmapped, repeating texture for a detail kind. Do not dispose it: other creatures use it.
 * @param {string} kind  one of DETAILS in src/skin/textures.js
 * @returns {DataTexture|null}
 */
export function detailTexture(kind) {
  kind = detailKind(kind)
  if (!kind) return null
  if (cache.has(kind)) return cache.get(kind)
  const map = detailMap(kind, { size: 256 }), n = map.size, data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = map.normal[i * 4]; data[i * 4 + 1] = map.normal[i * 4 + 1]
    data[i * 4 + 2] = map.normal[i * 4 + 3]; data[i * 4 + 3] = map.cavity[i]
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.colorSpace = NoColorSpace
  t.name = 'xeno.detail.' + kind
  t.needsUpdate = true
  cache.set(kind, t)
  return t
}

/** Texture coordinates per metre of bind space for a look: one tile spans FEATURES detail spacings. */
export function detailRepeat(look, kind) {
  return look.body.detailScale / (FEATURES[detailKind(kind)] ?? 12)
}
