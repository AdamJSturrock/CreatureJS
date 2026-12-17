// What the skin is made of, as data for the materials.
// roughness 0..1 (dry hide 0.8 to 0.9, damp skin 0.4 to 0.55, keratin 0.5 to 0.65), sheen (soft rim of fur
// and down), clearcoat (wet or lacquered layer), iridescence (thin-film colour), translucency (light through
// thin parts), wet (0 dry .. 1 always wet), detail: the first-generation micro-relief kind, size: its spacing.
//
// reliefs: up to three layers [map, spacing, depth 0..1, mask]. Spacing is metres on a 1.5 m animal, or, when negative,
// a share of body length (middle-sized forms such as folds keep their place on the body at any size). The map is a relief
// from textures.js; the mask names where the layer shows (see MASKS in paint.js):
//   body   everywhere, easing off in folds       back   all but belly, throat and shins
//   belly  belly, throat and plated shins        shins  the fronts of lower legs
//   folds  rings where joints bend, necks, trunks, limb roots, throats
//   face   head and thin skin                    all    everywhere
//   head   head and jaw, fading down the neck: folded head plates meet the body's rows there

export const COVERINGS = {
  fur: { roughness: 0.88, sheen: 0.65, clearcoat: 0, iridescence: 0, translucency: 0.12, wet: 0, detail: 'fur', size: 0.005, depth: 0.35,
    reliefs: [['grain', 0.004, 0.55, 'body'], ['fold', -0.03, 0.45, 'folds'], ['pore', 0.002, 0.35, 'face']] },
  hide: { roughness: 0.85, sheen: 0.06, clearcoat: 0, iridescence: 0, translucency: 0.18, wet: 0, detail: 'wrinkle', size: 0.035, depth: 0.55,
    reliefs: [['cracked', 0.009, 1, 'body'], ['fold', -0.025, 1, 'folds'], ['cracked', 0.045, 0.7, 'body']] },
  scale: { roughness: 0.58, sheen: 0.03, clearcoat: 0.1, iridescence: 0.04, translucency: 0.08, wet: 0, detail: 'pebble', size: 0.011, depth: 0.6,
    reliefs: [['shingle', 0.011, 0.85, 'back'], ['scute', 0.022, 0.85, 'belly'], ['plate', 0.024, 0.85, 'head']] },
  plate: { roughness: 0.6, sheen: 0, clearcoat: 0.15, iridescence: 0, translucency: 0.02, wet: 0, detail: 'overlap', size: 0.03, depth: 0.7,
    reliefs: [['shingle', 0.03, 0.9, 'back'], ['scute', 0.05, 0.85, 'belly'], ['fold', -0.028, 0.8, 'folds']] },
  feather: { roughness: 0.8, sheen: 0.45, clearcoat: 0, iridescence: 0.12, translucency: 0.15, wet: 0, detail: 'barbs', size: 0.007, depth: 0.3,
    reliefs: [['barb', 0.012, 0.5, 'body'], ['scute', 0.006, 0.75, 'shins'], ['pore', 0.002, 0.3, 'face']] },
  slick: { roughness: 0.48, sheen: 0, clearcoat: 0.45, iridescence: 0.02, translucency: 0.3, wet: 0.6, detail: 'pores', size: 0.006, depth: 0.3,
    reliefs: [['wart', 0.022, 0.75, 'back'], ['fold', -0.022, 0.8, 'folds'], ['pore', 0.003, 0.5, 'all']] },
  gel: { roughness: 0.22, sheen: 0, clearcoat: 1, iridescence: 0.05, translucency: 0.85, wet: 1, detail: 'pores', size: 0.004, depth: 0.08,
    reliefs: [['pore', 0.004, 0.25, 'all']] },
  stone: { roughness: 0.9, sheen: 0, clearcoat: 0, iridescence: 0, translucency: 0, wet: 0, detail: 'cracked', size: 0.08, depth: 0.85,
    reliefs: [['bark', 0.07, 1, 'back'], ['cracked', 0.02, 0.8, 'body'], ['fold', -0.03, 0.8, 'folds']] },
  chitin: { roughness: 0.45, sheen: 0, clearcoat: 0.6, iridescence: 0.25, translucency: 0.06, wet: 0, detail: 'chitin', size: 0.009, depth: 0.4,
    reliefs: [['chitin', 0.02, 0.6, 'body'], ['pleat', 0.004, 0.7, 'folds'], ['facet', 0.004, 0.4, 'face']] }
}

/** Keratin and enamel of hard parts: roughness, and the relief their materials may use. */
export const HARD = { horn: 0.6, claw: 0.55, tusk: 0.45, tooth: 0.35, beak: 0.52, plate: 0.58, spine: 0.55, relief: ['growth', 0.012, 0.7] }

/**
 * Resolve a covering for a plan. `name` is a key of COVERINGS or an object of overrides with `base`.
 * Detail spacing grows with the square root of size (plan.allo.detail), so a colossal animal
 * carries many more scales than a small one, each of them larger in metres.
 */
export function covering(name = 'hide', plan = {}) {
  const spec = typeof name === 'string' ? { base: name } : { base: 'hide', ...name }
  const base = COVERINGS[spec.base] ?? COVERINGS.hide
  const out = { name: COVERINGS[spec.base] ? spec.base : 'hide', ...base, ...spec }
  delete out.base
  const grow = plan.allo?.detail ?? 1
  out.size = out.size * grow
  const body = plan.bodyLength ?? plan.size ?? 1
  out.reliefs = (spec.reliefs ?? base.reliefs).map(([map, size, depth, mask]) => ({ map, size: size < 0 ? -size * body : size * grow, depth, mask }))
  return out
}
