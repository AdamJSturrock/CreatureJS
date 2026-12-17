// How bodies change with size. Reference: a 1.5 m animal in 1 g.
// Limb thickness follows elastic similarity (McMahon), posture follows Biewener,
// cadence follows dynamic similarity (Froude).
import { clamp, remap } from '../core/math.js'

const REF = 1.5, log10 = x => Math.log(x) / Math.LN10

export const SIZE_CLASSES = [
  { id: 'mite', max: 0.05 }, { id: 'small', max: 0.5 }, { id: 'medium', max: 2 },
  { id: 'large', max: 6 }, { id: 'huge', max: 20 }, { id: 'colossal', max: Infinity }
]
export const sizeClass = size => SIZE_CLASSES.find(c => size <= c.max).id

/** medium: 'land', 'air', 'sea' or 'amphibious'. gravity in g. age 0 newborn, 0.6 adult, 1 elder. */
export function allometry(size, { medium = 'land', gravity = 1, age = 0.6 } = {}) {
  const x = size / REF, load = (medium === 'land' ? 1 : medium === 'amphibious' ? 0.5 : medium === 'air' ? 0.25 : 0.08) * Math.sqrt(gravity ?? 1)
  const young = clamp(1 - age / 0.35), elder = clamp((age - 0.75) / 0.25)
  return {
    limb: clamp(x ** (0.2 * load), 0.6, 1.9),            // radius multiplier for load-bearing legs
    head: clamp(x ** -0.12, 0.62, 1.4) * (1 + young * 0.35),
    eye: clamp(x ** -0.3, 0.3, 1.8) * (1 + young * 0.4),
    upright: clamp(remap(log10(size), -1.3, 1.3, 0, 1) * load),  // 0 sprawled and crouched, 1 pillars
    detail: x ** 0.5,                                   // scales and wrinkles across the body
    cadence: clamp(x ** -0.5, 0.12, 6),
    lag: x ** 0.45,                                     // how slowly tails and crests settle
    terrain: clamp(remap(size, 8, 30, 0, 1)),           // folds, terraces, passengers
    ornament: (1 - young * 0.7) * (1 + elder * 0.2), young, elder
  }
}
