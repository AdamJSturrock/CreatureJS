// One description of how a creature's surfaces respond to light, shared by the
// stock, GLSL and TSL materials. Read from what paint() returns, with defaults.

import { reliefLayers, bodyLength } from './surface.js'
import { reliefName, featuresOf } from './detail.js'

const num = (x, d) => typeof x === 'number' && Number.isFinite(x) ? x : d
const rgb = (x, d) => Array.isArray(x) && x.length >= 3 && x.every(Number.isFinite) ? [x[0], x[1], x[2]] : d
const luma = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

/** Micro-relief kinds by name, for the procedural relief on hard parts. Shaders switch on the number. */
export const DETAIL_KINDS = { none: 0, pebble: 1, scale: 1, overlap: 2, plate: 2, wrinkle: 3, hide: 3, fur: 4, barbs: 5, feather: 5, pores: 6, cracked: 7, stone: 7, chitin: 8 }

/** Defaults when paint gives no material hints. */
export const PRESETS = {
  hide: { roughness: 0.72, sheen: 0.08, clearcoat: 0, iridescence: 0, translucency: 0.2, detail: 'wrinkle', size: 0.035, depth: 0.55 }
}

/**
 * Resolve the look of a creature.
 * @param {object} plan
 * @param {object} [painted]  what paint(plan, mesh) returned: .material hints, .palette.linear, .reliefs, .patternMap
 * @returns {object} { covering, body, hard, glow, wet, glass, reliefs, patternMap, iris, irisDark, sclera, scatter, sheenColor }
 */
export function resolveLook(plan, painted = {}) {
  const m = painted.material ?? {}, pal = painted.palette?.linear ?? {}, skin = plan.skin ?? {}
  const base = PRESETS.hide, glow = typeof skin.glow === 'object' && skin.glow ? skin.glow : {}
  const size = num(m.detailSize, base.size * (plan.allo?.detail ?? 1)), covering = m.covering ?? 'hide'
  const chitin = covering === 'chitin', gel = covering === 'gel', slick = covering === 'slick'
  // Irises stay natural: most of their colour drained towards grey, and darker.
  const raw = rgb(pal.iris, [0.5, 0.3, 0.08]), y = luma(raw), muted = raw.map(c => (y + (c - y) * 0.55) * 0.75)
  // A dark iris still has to read against its pupil: lift it to a floor so the eye is never a black bead.
  const lift = Math.max(1, 0.09 / Math.max(1e-4, luma(muted))), iris = muted.map(c => Math.min(1, c * lift + (luma(muted) < 0.02 ? 0.04 : 0)))
  const L = bodyLength(plan)
  const look = {
    covering,
    body: {
      roughness: num(m.roughness, num(painted.covering?.roughness, base.roughness)),
      sheen: num(m.sheen, base.sheen),
      clearcoat: num(m.clearcoat, base.clearcoat),
      // Chitin and glassy gel carry a thin-film sheen, as beetles and comb jellies do.
      // Most of a chitin animal's film sits on its shell (the hard parts); limbs keep a trace of it.
      iridescence: chitin ? Math.min(0.3, num(m.iridescence, 0.25)) : gel ? Math.max(0.35, num(m.iridescence, 0)) : num(m.iridescence, base.iridescence),
      translucency: num(m.translucency, base.translucency),
      detail: m.detail ?? base.detail,
      detailScale: 1 / Math.max(1e-4, size),
      detailStrength: num(m.detailDepth, base.depth)
    },
    hard: { roughness: num(skin.hardRoughness, chitin ? 0.38 : 0.55), clearcoat: num(skin.hardClearcoat, chitin ? 0.5 : 0.15), iridescence: num(skin.hardIridescence, chitin ? 0.6 : 0) },
    glow: { mode: glow.mode ?? 'pulse', speed: num(glow.speed, 0.3), strength: num(glow.strength, 4), color: rgb(m.glow ?? pal.glow, [0.09, 0.86, 0.69]) },
    // Wet film: clearcoat strength where the relief channel says the skin is wet.
    wet: slick || gel ? 0.9 : num(m.clearcoat, 0) > 0.3 ? 0.6 : 0.35,
    // Glassy bodies let the light through and show the organs inside.
    glass: gel ? { transmission: 0.82, ior: 1.34, thickness: 0.12 * L, attenuationColor: rgb(pal.membrane ?? pal.glow, [0.6, 0.8, 0.9]), attenuationDistance: 0.35 * L } : null,
    iris, irisDark: iris.map(c => c * 0.16), sclera: rgb(pal.sclera, [0.3, 0.27, 0.22]).map(c => c * 0.55),
    scatter: rgb(pal.inner, [0.6, 0.12, 0.08]).map(c => c * 0.9 + 0.04),
    sheenColor: rgb(m.sheenColor ?? pal.flank, [0.5, 0.5, 0.5]),
    patternMap: { repeat: 4, amount: 0.06, softness: 0.015, ...(painted.patternMap ?? m.patternMap ?? {}) }
  }
  look.reliefs = reliefLayers(painted, look, plan, reliefName, featuresOf)
  // Horns, claws and teeth: one relief (growth rings) read in their own chart, already in tiles.
  const hr = painted.hardRelief ?? m.hardRelief
  look.hardReliefs = hr && reliefName(hr.map) ? [{ map: hr.map, repeat: 1, depth: num(hr.depth, 0.6), mask: 0, tile: featuresOf(hr.map) * num(hr.size, 0.01) }] : []
  return look
}

/** Thin-film thickness in nanometres, on three before and after r187. */
export function thinFilm(material, lo, hi) {
  if ('iridescenceThicknessMinimum' in material) { material.iridescenceThicknessMinimum = lo; material.iridescenceThicknessMaximum = hi }
  else material.iridescenceThicknessRange = [lo, hi]
  return material
}
