// Relief and break-up maps from src/skin/textures.js as three.js textures, shared by every creature.
//   normal: tangent x, tangent y, height, cavity      extra: roughness offset, value offset, island id, translucency
// Offsets are centred on 128. Older skin modules only have detailMap(); then extra is neutral.

import { DataTexture, RGBAFormat, UnsignedByteType, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, NoColorSpace } from 'three'
import * as T from '../skin/textures.js'

/** Features across one tile of each first-generation map. */
export const FEATURES = { pebble: 16, overlap: 10, wrinkle: 12, pores: 32, chitin: 16, fur: 48, barbs: 16, cracked: 8 }

// Covering detail names to relief names, and relief names to the old detail maps.
const TO_RELIEF = { scale: 'pebble', overlap: 'shingle', plate: 'shingle', wrinkle: 'cracked', hide: 'cracked', pores: 'pore', fur: 'grain', barbs: 'barb', feather: 'barb', stone: 'cracked' }
const TO_OLD = { pebble: 'pebble', shingle: 'overlap', scute: 'overlap', cracked: 'cracked', wart: 'pebble', pore: 'pores', fold: 'wrinkle', pleat: 'wrinkle', chitin: 'chitin', facet: 'chitin', grain: 'fur', barb: 'barbs', growth: 'wrinkle', bark: 'cracked' }
const cache = new Map()

/** The relief name a covering detail or relief name maps to, or null. */
export function reliefName(name) {
  if (!name) return null
  const list = T.RELIEFS ?? []
  if (list.includes(name)) return name
  const r = TO_RELIEF[name] ?? name
  if (list.includes(r)) return r
  // Old skin module: keep the name if detailMap knows it.
  return (T.DETAILS ?? []).includes(name) ? name : (T.DETAILS ?? []).includes(TO_OLD[r]) ? r : null
}

function texture(data, n, name) {
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.colorSpace = NoColorSpace
  t.name = name
  t.needsUpdate = true
  return t
}

/**
 * Shared textures for a relief: { normal, extra, size, features }. Do not dispose them: other creatures use them.
 * @param {string} name  a relief name (src/skin/textures.js RELIEFS) or a covering detail name
 */
export function reliefTextures(name) {
  const r = reliefName(name)
  if (!r) return null
  if (cache.has(r)) return cache.get(r)
  let out
  if (T.reliefMap && (T.RELIEFS ?? []).includes(r)) {
    const m = T.reliefMap(r)
    out = { normal: texture(m.normal, m.size, 'creature.relief.' + r), extra: texture(m.extra, m.size, 'creature.extra.' + r), size: m.size, features: m.features ?? 12 }
  } else {
    const old = (T.DETAILS ?? []).includes(r) ? r : TO_OLD[r], m = T.detailMap(old, { size: 256 }), n = m.size
    const data = new Uint8Array(n * n * 4), extra = new Uint8Array(n * n * 4).fill(128)
    for (let i = 0; i < n * n; i++) {
      data[i * 4] = m.normal[i * 4]; data[i * 4 + 1] = m.normal[i * 4 + 1]; data[i * 4 + 2] = m.normal[i * 4 + 3]; data[i * 4 + 3] = m.cavity[i]
      extra[i * 4 + 2] = 0; extra[i * 4 + 3] = 0
    }
    out = { normal: texture(data, n, 'creature.relief.' + r), extra: texture(extra, n, 'creature.extra.' + r), size: n, features: FEATURES[old] ?? 12 }
  }
  cache.set(r, out)
  return out
}

/** The shared pattern break-up texture (RGBA: organic fbm, cell distance, fibres, cell id), or null with an older skin module. */
export function breakupTexture() {
  if (!T.breakupMap) return null
  if (cache.has('breakup')) return cache.get('breakup')
  const m = T.breakupMap()
  const t = texture(m.data, m.size, 'creature.breakup')
  cache.set('breakup', t)
  return t
}

/** How many features one tile of a relief holds. */
export function featuresOf(name) {
  const r = reliefName(name)
  return T.FEATURES?.[r] ?? FEATURES[r] ?? FEATURES[TO_OLD[r]] ?? 12
}
