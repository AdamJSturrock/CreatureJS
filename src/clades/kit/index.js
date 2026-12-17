// The body kit: designed, parametric anatomy that clade sculptors call from grow().
// See docs/PARTS.md for the catalogue.

export { torso, neck, TORSOS, TORSO_RANGES } from './torso.js'
export { limb, webs, LIMBS, LIMB_TYPES, LIMB_RANGES } from './limbs.js'
export { foot, FEET, FOOT_RANGES } from './feet.js'
export { tail, TAILS, TAIL_TYPES, TAIL_RANGES } from './tails.js'
export { horns, crest, spines, sail, plates, throatSac, dewlap, mane, ruff, glow, dress, HORN_SETS, ORNAMENTS } from './ornaments.js'
export { slab, belly, fold, hollow, ruck, skinHit, depthAt, side } from './shape.js'
export { forms, heroCell } from './forms.js'
export { limbGenes, limbOptions } from './genes.js'

import { limb, webs } from './limbs.js'
import { torso } from './torso.js'
import { tail as growTail } from './tails.js'
import { TORSOS } from './torso.js'

/**
 * A left and right limb with the same options. Returns [left, right].
 * @param {import('../../core/plan.js').PlanBuilder} b
 */
export function pair(b, body, o, ctx) {
  return [limb(b, body, { ...o, side: 1 }, ctx), limb(b, body, { ...o, side: -1 }, ctx)]
}

// What each leg asks of the trunk it carries, so a combination never looks bolted together.
const ASKS = {
  hopper: { slope: 0.26, tuck: 0.35 },
  knuckle: { type: 'hunched', slope: 0.22 },
  stilt: { depth: 0.36, breadth: 0.8, tuck: 1 },
  sprawled: { type: 'sprawled' },
  arched: { type: 'segmented' },
  pillar: { type: 'heavy' }
}

/**
 * A whole walking body in one call: torso, fore, hind and optional middle limbs, and a tail.
 * The torso takes its posture from the legs (hopper hind legs tip the back up, knuckle-walking arms
 * raise the shoulders, stilts slim the trunk), and the hip height comes from `legs`, the leg length
 * in body lengths (0.25 to 2.5).
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} o  { torso: {...}, fore: {...}, hind: {...}, mid: {...} or null, tail: {...} or null, legs, length,
 *   webs: options for webs() between tentacle arms, or false }
 * @returns {object} { body, fore: [left, right], hind: [left, right], mid, tail }
 */
export function build(b, o = {}, ctx = {}) {
  const fore = { type: 'digitigrade', ...o.fore }, hind = { type: fore.type === 'knuckle' ? 'plantigrade' : fore.type, ...o.hind }
  const asks = { ...ASKS[fore.type], ...ASKS[hind.type] }, given = o.torso ?? {}
  const type = given.type ?? asks.type ?? 'cursorial', preset = TORSOS[type] ?? {}
  const t = { ...given, type }
  for (const k of ['slope', 'tuck']) if (asks[k] !== undefined && given[k] === undefined) t[k] = Math.max(asks[k], preset[k] ?? 0)
  for (const k of ['depth', 'breadth']) if (asks[k] !== undefined && given[k] === undefined) t[k] = Math.min(asks[k], preset[k] ?? 1)
  const L = t.length ?? o.length ?? 1, legs = Math.min(2.5, Math.max(0.25, o.legs ?? ({ sprawled: 0.32, segmented: 0.5, dome: 0.5, heavy: 0.75, hunched: 0.75 }[type] ?? 0.9)))
  const body = torso(b, { ...t, length: L, hip: t.hip ?? legs * L }, ctx)
  const out = { body, hind: pair(b, body, { at: 'hind', order: 2, ...hind }, ctx), fore: pair(b, body, { at: 'fore', order: 0, ...fore }, ctx) }
  if (o.mid) out.mid = pair(b, body, { at: 0.5, name: 'mid', order: 1, type: fore.type, ...o.mid }, ctx)
  // radial arms are joined at the root by an umbrella of skin
  const sets = [out.fore, out.mid, out.hind].filter(Boolean)
  if (sets.length && sets.every(p => p[0].type === 'tentacle') && o.webs !== false) {
    const ring = [...sets.map(p => p[0]), ...sets.reverse().map(p => p[1])]
    out.webs = webs(b, ring, { ring: true, ...o.webs })
  }
  if (o.tail) out.tail = growTail(b, body, o.tail, ctx)
  return out
}
