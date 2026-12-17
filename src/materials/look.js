// One description of how a creature's surfaces respond to light, shared by the
// stock, GLSL and TSL materials. Read from what paint() returns, with defaults.

const num = (x, d) => typeof x === 'number' && Number.isFinite(x) ? x : d
const rgb = (x, d) => Array.isArray(x) && x.length >= 3 && x.every(Number.isFinite) ? [x[0], x[1], x[2]] : d

/** Micro-relief kinds by name. Shaders switch on the number. */
export const DETAIL_KINDS = { none: 0, pebble: 1, scale: 1, overlap: 2, plate: 2, wrinkle: 3, hide: 3, fur: 4, barbs: 5, feather: 5, pores: 6, cracked: 7, stone: 7, chitin: 8 }

/** Defaults when paint gives no material hints. */
export const PRESETS = {
  hide: { roughness: 0.72, sheen: 0.08, clearcoat: 0, iridescence: 0, translucency: 0.2, detail: 'wrinkle', size: 0.035, depth: 0.55 }
}

/**
 * Resolve the look of a creature.
 * @param {object} plan
 * @param {object} [painted]  the result of paint(plan, mesh): uses .material hints and .palette.linear
 * @returns {{ covering: string, body: object, hard: object, glow: object, iris: number[], irisDark: number[], sclera: number[], scatter: number[], sheenColor: number[] }}
 */
export function resolveLook(plan, painted = {}) {
  const m = painted.material ?? {}, pal = painted.palette?.linear ?? {}, skin = plan.skin ?? {}
  const base = PRESETS.hide, glow = typeof skin.glow === 'object' && skin.glow ? skin.glow : {}
  const size = num(m.detailSize, base.size * (plan.allo?.detail ?? 1))
  const iris = rgb(pal.iris, [0.8, 0.45, 0.06])
  return {
    covering: m.covering ?? 'hide',
    body: {
      roughness: num(m.roughness, num(painted.covering?.roughness, base.roughness)),
      sheen: num(m.sheen, base.sheen),
      clearcoat: num(m.clearcoat, base.clearcoat),
      iridescence: num(m.iridescence, base.iridescence),
      translucency: num(m.translucency, base.translucency),
      detail: m.detail ?? base.detail,
      detailScale: 1 / Math.max(1e-4, size),
      detailStrength: num(m.detailDepth, base.depth)
    },
    hard: { roughness: num(skin.hardRoughness, 0.32), clearcoat: num(skin.hardClearcoat, 0.55), iridescence: num(skin.hardIridescence, m.covering === 'chitin' ? 0.5 : 0) },
    glow: { mode: glow.mode ?? 'pulse', speed: num(glow.speed, 0.3), strength: num(glow.strength, 3), color: rgb(m.glow ?? pal.glow, [0.09, 0.86, 0.69]) },
    iris, irisDark: rgb(pal.irisDark, iris.map(c => c * 0.18)), sclera: rgb(pal.sclera, [0.55, 0.5, 0.42]),
    scatter: rgb(pal.inner, [0.6, 0.12, 0.08]).map(c => c * 0.9 + 0.04),
    sheenColor: rgb(m.sheenColor ?? pal.flank, [0.5, 0.5, 0.5])
  }
}

/** Thin-film thickness in nanometres, on three before and after r187. */
export function thinFilm(material, lo, hi) {
  if ('iridescenceThicknessMinimum' in material) { material.iridescenceThicknessMinimum = lo; material.iridescenceThicknessMaximum = hi }
  else material.iridescenceThicknessRange = [lo, hi]
  return material
}
