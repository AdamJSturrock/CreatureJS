// What the skin is made of, as data for the materials.
// roughness 0..1, sheen (soft rim of fur and down), clearcoat (wet or lacquered layer),
// iridescence (thin-film colour), translucency (light through thin parts),
// detail: the micro-relief map kind (see textures.js), size: its spacing in metres on a
// 1.5 m animal, depth: relief strength 0..1.

export const COVERINGS = {
  fur: { roughness: 0.86, sheen: 0.65, clearcoat: 0, iridescence: 0, translucency: 0.12, detail: 'fur', size: 0.005, depth: 0.35 },
  hide: { roughness: 0.72, sheen: 0.08, clearcoat: 0, iridescence: 0, translucency: 0.2, detail: 'wrinkle', size: 0.035, depth: 0.55 },
  scale: { roughness: 0.48, sheen: 0.04, clearcoat: 0.15, iridescence: 0.04, translucency: 0.08, detail: 'pebble', size: 0.011, depth: 0.6 },
  plate: { roughness: 0.55, sheen: 0, clearcoat: 0.2, iridescence: 0, translucency: 0.02, detail: 'overlap', size: 0.03, depth: 0.7 },
  feather: { roughness: 0.78, sheen: 0.45, clearcoat: 0, iridescence: 0.12, translucency: 0.15, detail: 'barbs', size: 0.007, depth: 0.3 },
  slick: { roughness: 0.26, sheen: 0, clearcoat: 0.75, iridescence: 0.02, translucency: 0.35, detail: 'pores', size: 0.006, depth: 0.25 },
  gel: { roughness: 0.1, sheen: 0, clearcoat: 1, iridescence: 0.05, translucency: 0.85, detail: 'pores', size: 0.004, depth: 0.08 },
  stone: { roughness: 0.92, sheen: 0, clearcoat: 0, iridescence: 0, translucency: 0, detail: 'cracked', size: 0.08, depth: 0.85 },
  chitin: { roughness: 0.34, sheen: 0, clearcoat: 0.6, iridescence: 0.25, translucency: 0.06, detail: 'chitin', size: 0.009, depth: 0.4 }
}

/**
 * Resolve a covering for a plan. `name` is a key of COVERINGS or an object of overrides with `base`.
 * The detail spacing grows with the square root of size (plan.allo.detail), so a colossal animal
 * carries many more scales than a small one, each of them larger in metres.
 */
export function covering(name = 'hide', plan = {}) {
  const spec = typeof name === 'string' ? { base: name } : { base: 'hide', ...name }
  const base = COVERINGS[spec.base] ?? COVERINGS.hide
  const out = { name: COVERINGS[spec.base] ? spec.base : 'hide', ...base, ...spec }
  delete out.base
  out.size = out.size * (plan.allo?.detail ?? 1)
  return out
}
