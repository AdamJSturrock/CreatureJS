// The body kit: designed, parametric anatomy that clade sculptors call from grow().
// See docs/PARTS.md for the catalogue.

export { torso, TORSOS, TORSO_RANGES } from './torso.js'
export { limb, LIMBS, LIMB_TYPES, LIMB_RANGES } from './limbs.js'
export { foot, FEET, FOOT_RANGES } from './feet.js'
export { tail, TAILS, TAIL_TYPES, TAIL_RANGES } from './tails.js'
export { horns, crest, spines, sail, plates, throatSac, dewlap, mane, ruff, glow, dress, HORN_SETS, ORNAMENTS } from './ornaments.js'
export { slab, belly, fold, skinHit, side } from './shape.js'

import { limb } from './limbs.js'

/**
 * A left and right limb with the same options. Returns [left, right].
 * @param {import('../../core/plan.js').PlanBuilder} b
 */
export function pair(b, body, o, ctx) {
  return [limb(b, body, { ...o, side: 1 }, ctx), limb(b, body, { ...o, side: -1 }, ctx)]
}
