// Recipes: whole builds taken from life, so one body plan is not one animal. A four-legged walker may be
// grown as a hound, a cat, a bear, an elephant or a frog; a bell as a moon jelly, a box jelly or a lion's
// mane. A recipe is chosen after the inventor has decided how the animal lives, and only among the
// recipes that suit that life; it then rewrites the body: proportions, posture, head, tail, and which
// whole-body module grows it, with which settings.
//
//   import { defineRecipe } from './index.js'
//   export default defineRecipe({
//     id: 'hound',                    lower case, unique, stable (designs store it in design.recipe)
//     plans: ['quadruped'],           the body plans it can rewrite
//     about: 'a deep-chested runner', one line for the animal's description
//     fits(L) { ... },                0 to 1 from the life: { plan, size, diet, hunt, defend, domain, pace, home, social }
//     build(d, r, k) { ... },         rewrite the design d in place. r is an Rng for this animal, k the helpers below
//     whole: 'plan' | 'sprawler',     optional: grow with this whole-body module, or 'plan' for the plan's own grower
//     params(r) { ... },              optional: settings for that module, kept inside its ranges
//     heads, poses, extremes          optional lists of head looks, postures and extremes it allows (see variety.js)
//   })

import { clamp } from '../../core/math.js'

/** Every recipe by id. */
export const RECIPES = new Map()

/** Register a recipe. Checked at import so mistakes show at once. */
export function defineRecipe(r) {
  const where = `Recipe ${r?.id ?? '(no id)'}`
  for (const k of ['id', 'plans', 'fits', 'build']) if (!r?.[k]) throw new TypeError(`${where} needs "${k}"`)
  if (RECIPES.has(r.id)) throw new Error(`${where}: id is taken`)
  const out = Object.freeze({ heads: null, poses: null, extremes: null, ...r })
  RECIPES.set(r.id, out)
  return out
}

/** Recipes that can rewrite a plan, in id order so picks are stable however files were imported. */
export function recipesFor(plan) {
  return [...RECIPES.values()].filter(r => r.plans.includes(plan)).sort((a, b) => a.id < b.id ? -1 : 1)
}

/**
 * Helpers a recipe's build() gets as `k`. Each writes into the design and keeps values in the ranges the
 * growers accept.
 */
export function helpers(d, r) {
  const u = (a, b) => +r.range(a, b).toFixed(3)
  return {
    u,
    /** Limb types and thickness for the walking legs. hind and fore are LIMBS types; mids follow the hind. */
    legs(o) {
      for (const l of d.limbs ?? []) {
        if (l.job !== 'leg') continue
        const fore = l.at === 'fore'
        const type = fore ? o.fore ?? o.hind : o.hind
        if (type) l.type = type
        const t = fore ? o.foreThick ?? o.thick : o.thick
        if (t) l.thick = +clamp(t, 0.6, 1.6).toFixed(3)
      }
      if (o.length !== undefined) d.legLength = +clamp(o.length, 0.25, 2.4).toFixed(3)
      if (o.crouch !== undefined) d.crouch = +clamp(o.crouch, 0, 1).toFixed(3)
    },
    /** Trunk proportions (src/clades/kit/torso.js TORSO_RANGES). */
    torso(o) { d.torso = { ...d.torso, ...o } },
    /** Neck: length (trunk lengths), rise (radians), thick, curve, droop, crest. */
    neck(o) { d.neck = { ...d.neck, ...o } },
    /** Head: family, length, width, muzzle, depth, trunk, ... */
    head(o) { d.head = { ...d.head, ...o } },
    /** Tail: { type, length, droop, lift, curl, thick, ... }, or null for none. */
    tail(o) { d.tail = o === null ? null : { ...(d.tail ?? { type: 'whip', length: 0.8 }), ...o } },
    /** Body fields of the legless plans (serpent, swimmer, bell, radial, upright, shelled). */
    body(o) { d.body = { ...d.body, ...o } },
    pace(p) { d.pace = p }
  }
}
