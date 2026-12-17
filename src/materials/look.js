// One description of how a creature's surfaces respond to light, shared by the
// stock, GLSL and TSL materials. Read from plan.skin; every field has a default.

const num = (x, d) => typeof x === 'number' && Number.isFinite(x) ? x : d

/**
 * Resolve the look of a plan.
 * plan.skin.covering may be a name or an object { roughness, sheen, clearcoat, iridescence, translucency, detail, detailScale }.
 * plan.skin.glow may be { mode: 'steady' | 'pulse' | 'wave', speed, color }.
 * @param {object} plan
 */
export function resolveLook(plan) {
  const skin = plan.skin ?? {}, cov = typeof skin.covering === 'object' && skin.covering ? skin.covering : {}
  const name = typeof skin.covering === 'string' ? skin.covering : cov.name ?? 'hide'
  const preset = PRESETS[name] ?? PRESETS.hide
  const glow = typeof skin.glow === 'object' && skin.glow ? skin.glow : {}
  const unit = plan.allo?.detail ?? 1
  return {
    covering: name,
    body: {
      roughness: num(cov.roughness, preset.roughness),
      sheen: num(cov.sheen, preset.sheen),
      clearcoat: num(cov.clearcoat, preset.clearcoat),
      iridescence: num(cov.iridescence, preset.iridescence),
      translucency: num(cov.translucency, preset.translucency),
      detail: cov.detail ?? preset.detail,
      // Detail repeats per metre of bind space. Big animals get finer detail relative to their size.
      detailScale: num(cov.detailScale, preset.detailScale) * unit,
      detailStrength: num(cov.detailStrength, preset.detailStrength)
    },
    hard: { roughness: num(skin.hardRoughness, 0.32), clearcoat: num(skin.hardClearcoat, 0.6), iridescence: num(skin.hardIridescence, name === 'chitin' ? 0.6 : 0) },
    glow: { mode: glow.mode ?? 'pulse', speed: num(glow.speed, 0.35), strength: num(glow.strength, 2.2) }
  }
}

export const PRESETS = {
  hide: { roughness: 0.7, sheen: 0, clearcoat: 0, iridescence: 0, translucency: 0.35, detail: 'hide', detailScale: 9, detailStrength: 0.55 },
  fur: { roughness: 0.85, sheen: 0.8, clearcoat: 0, iridescence: 0, translucency: 0.2, detail: 'fur', detailScale: 14, detailStrength: 0.6 },
  scale: { roughness: 0.5, sheen: 0, clearcoat: 0.25, iridescence: 0.05, translucency: 0.2, detail: 'scale', detailScale: 18, detailStrength: 0.75 },
  plate: { roughness: 0.45, sheen: 0, clearcoat: 0.35, iridescence: 0, translucency: 0.1, detail: 'plate', detailScale: 6, detailStrength: 0.7 },
  feather: { roughness: 0.8, sheen: 0.5, clearcoat: 0, iridescence: 0.15, translucency: 0.15, detail: 'feather', detailScale: 16, detailStrength: 0.5 },
  slick: { roughness: 0.28, sheen: 0, clearcoat: 0.7, iridescence: 0.05, translucency: 0.5, detail: 'pores', detailScale: 22, detailStrength: 0.35 },
  gel: { roughness: 0.15, sheen: 0, clearcoat: 1, iridescence: 0.1, translucency: 0.9, detail: 'pores', detailScale: 10, detailStrength: 0.2 },
  stone: { roughness: 0.9, sheen: 0, clearcoat: 0, iridescence: 0, translucency: 0, detail: 'stone', detailScale: 5, detailStrength: 0.85 },
  chitin: { roughness: 0.35, sheen: 0, clearcoat: 0.8, iridescence: 0.45, translucency: 0.15, detail: 'chitin', detailScale: 12, detailStrength: 0.5 }
}
