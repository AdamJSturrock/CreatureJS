// How bodies change with size. Reference: a 1.5 m animal in 1 g.
// Limb thickness follows elastic similarity (McMahon), posture follows Biewener,
// cadence follows dynamic similarity (Froude). A planet (genome.planet) adds its
// world rules on top, so every clade that reads allometry reacts to its world.
import { clamp, remap } from '../core/math.js'
import { planetMods } from './planet.js'

const REF = 1.5, log10 = x => Math.log(x) / Math.LN10

export const SIZE_CLASSES = [
  { id: 'mite', max: 0.05 }, { id: 'small', max: 0.5 }, { id: 'medium', max: 2 },
  { id: 'large', max: 6 }, { id: 'huge', max: 20 }, { id: 'colossal', max: Infinity }
]
export const sizeClass = size => SIZE_CLASSES.find(c => size <= c.max).id

// How much of the body's weight the limbs carry in each medium.
const LOAD = { land: 1, burrower: 1, amphibious: 0.5, air: 0.25, sea: 0.08 }

/**
 * medium: 'land', 'air', 'sea', 'amphibious' or 'burrower'. gravity in g (defaults to the planet's).
 * age 0 newborn, 0.6 adult, 1 elder. planet: genome.planet, or null.
 *
 * Returns multipliers a clade applies to its own proportions:
 * limb       radius of load-bearing legs
 * limbLength length of load-bearing legs (planet gravity only)
 * head, eye  head and eye size
 * neck       neck length (big land animals carry shorter, thicker necks)
 * bulk       trunk girth (cold worlds, big bodies)
 * appendage  ears, sails, frills, fins (hot worlds)
 * wing       wing area (thin air needs more)
 * upright    0 sprawled and crouched, 1 pillars
 * detail     scales and wrinkles across the body
 * fold       0 smooth to 1 deep skin folds and creases (big and old)
 * cadence    steps per second relative to the reference animal
 * lag        how slowly tails and crests settle
 * terrain    0 to 1: folds, terraces, passengers on colossal backs
 * ornament   horns, crests and spines (small when young, a little larger when old)
 * dark       -1 pale to 1 dark skin from the star
 * glow       0 to 1 how much the planet leans on bioluminescence
 */
export function allometry(size, { medium = 'land', gravity, age = 0.6, planet = null } = {}) {
  const mods = planetMods(planet)
  const g = gravity ?? planet?.world?.gravity ?? 1
  const share = LOAD[medium] ?? 1
  const x = size / REF, load = share * Math.sqrt(g)
  const young = clamp(1 - age / 0.35), elder = clamp((age - 0.75) / 0.25)
  // A planet rule applies in proportion to how much the limbs carry.
  const by = (k, s = share) => mods ? 1 + (mods[k] - 1) * s : 1
  const big = clamp(remap(log10(size), 0.3, 1.6, 0, 1))
  return {
    limb: clamp(x ** (0.13 * load), 0.65, 1.6) * by('limbRadius'),
    limbLength: by('limbLength'),
    head: clamp(x ** -0.12, 0.62, 1.4) * (1 + young * 0.35),
    eye: clamp(x ** -0.3, 0.3, 1.8) * (1 + young * 0.4) * (mods ? mods.eye : 1),
    neck: clamp(x ** (-0.06 * load), 0.75, 1.15),
    bulk: (1 + big * 0.08 * share) * (mods ? mods.bulk : 1),
    appendage: (mods ? mods.appendage : 1) * (1 - young * 0.3),
    wing: mods ? mods.wingArea : 1,
    upright: clamp(remap(log10(size), -1.3, 1.3, 0, 1) * load),
    detail: x ** 0.5,
    fold: clamp(big * 0.8 + elder * 0.3),
    cadence: clamp(x ** -0.5 * Math.sqrt(g), 0.12, 6),
    lag: x ** 0.45,
    terrain: clamp(remap(size, 8, 30, 0, 1)),
    ornament: (1 - young * 0.7) * (1 + elder * 0.2), young, elder,
    dark: mods ? mods.dark : 0,
    glow: mods ? mods.glow : 0,
    gravity: g
  }
}
