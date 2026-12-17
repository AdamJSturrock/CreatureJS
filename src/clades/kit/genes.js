// One limb gene set for the whole body. Front and hind limbs are built by shared genes and vary
// together, so every pair reads the same genes plus a small difference of its own. The upper
// bones stay conservative; hands and feet carry the variety. Every gene is a multiplier on a
// designed default inside a safe range, so no random genome can break a leg.

import { gene } from '../../genome/genome.js'
import { clamp } from '../../core/math.js'

/**
 * Gene definitions to spread into a clade's `genes`.
 * @param {object} o  prefix (default 'limbs'), pairs (default ['fore', 'hind']), loose (fliers,
 *   climbers and bipeds: the pairs may differ a lot)
 * @returns {object} gene definitions keyed `<prefix>.<name>` and `<prefix>.<pair>.<name>`
 */
export function limbGenes({ prefix = 'limbs', pairs = ['fore', 'hind'], loose = false } = {}) {
  const p = prefix, d = loose ? [0.6, 1.5] : [0.9, 1.1], out = {
    // shared by every pair
    [`${p}.length`]: gene(0.8, 1.25, 1, 'leg length'),
    [`${p}.thick`]: gene(0.75, 1.35, 1, 'leg bulk'),
    [`${p}.crouch`]: gene(0, 0.8, 0.3, 'how bent the legs stand'),
    [`${p}.splay`]: gene(0, 0.6, 0.15, 'how far the feet stand out'),
    // proportions from shoulder to toe: conservative above, varied below
    [`${p}.upper`]: gene(0.93, 1.08, 1, 'thigh and upper arm'),
    [`${p}.middle`]: gene(0.85, 1.2, 1, 'shin and forearm'),
    [`${p}.lower`]: gene(0.65, 1.45, 1, 'cannon, hand and foot'),
    [`${p}.toe`]: gene(0.75, 1.35, 1, 'toe length'),
    [`${p}.claw`]: gene(0.5, 1.6, 1, 'claw length'),
    [`${p}.spread`]: gene(0.7, 1.35, 1, 'toe spread')
  }
  // a small difference per pair
  for (const q of pairs) {
    out[`${p}.${q}.length`] = gene(d[0], d[1], 1, `${q} legs against the others`)
    out[`${p}.${q}.thick`] = gene(loose ? 0.6 : 0.9, loose ? 1.6 : 1.12, 1, `${q} leg bulk against the others`)
  }
  return out
}

/**
 * Read the limb genes for one pair.
 * @param {Function} g  the clade's gene reader from grow()
 * @param {string} pair  'fore', 'hind', 'mid' ...
 * @param {object} o  prefix (default 'limbs')
 * @returns {object} { length, thick, crouch, splay, segments: [upper, middle, lower], foot: { toe, clawK, spreadK } }
 *   length is a multiplier for the leg's reach or the hip height; the rest can be passed straight to limb()
 */
export function limbOptions(g, pair, { prefix = 'limbs' } = {}) {
  const p = prefix, read = (id, fallback = 1) => { try { return g(id) } catch { return fallback } }
  const length = clamp(read(`${p}.length`) * read(`${p}.${pair}.length`), 0.5, 1.9)
  const thick = clamp(read(`${p}.thick`) * read(`${p}.${pair}.thick`), 0.55, 1.7)
  return {
    length, thick, crouch: read(`${p}.crouch`, 0.3), splay: read(`${p}.splay`, 0.15),
    segments: [read(`${p}.upper`), read(`${p}.middle`), read(`${p}.lower`)],
    foot: { toe: clamp(read(`${p}.toe`), 0.6, 1.6), clawK: clamp(read(`${p}.claw`), 0.4, 1.8), spreadK: clamp(read(`${p}.spread`), 0.6, 1.5) }
  }
}
