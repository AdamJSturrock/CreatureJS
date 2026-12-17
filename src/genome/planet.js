// Planets make animals. A planet is plain JSON that rides on every genome
// (genome.planet) and reaches clades and skin as ctx.planet. allometry() reads
// planet.mods, so every clade reacts to gravity, air, light and cold without
// extra work.

import { Rng, hash } from '../core/rng.js'
import { clamp } from '../core/math.js'
import { roundTo } from './util.js'
import { inventWord, capital } from './words.js'

/**
 * A world: gravity in g, air in atmospheres, light.flux relative to Earth,
 * light.star a spectral class (M red dwarf, K, G, F, A, B blue giant),
 * temperature in Celsius (yearly mean), water 0 desert to 1 ocean.
 */
export const WORLDS = {
  garden: { gravity: 1, air: 1, light: { flux: 1, star: 'G' }, temperature: 18, water: 0.6 },
  heavy: { gravity: 2.3, air: 1.7, light: { flux: 1.15, star: 'K' }, temperature: 24, water: 0.45 },
  lowGravity: { gravity: 0.36, air: 0.55, light: { flux: 0.85, star: 'G' }, temperature: 6, water: 0.3 },
  redDwarf: { gravity: 0.9, air: 1.2, light: { flux: 0.45, star: 'M' }, temperature: 13, water: 0.5 },
  ocean: { gravity: 1.1, air: 1.3, light: { flux: 0.95, star: 'G' }, temperature: 21, water: 0.94 },
  deepFreeze: { gravity: 1, air: 0.8, light: { flux: 0.35, star: 'K' }, temperature: -42, water: 0.45 },
  denseAir: { gravity: 0.8, air: 4.5, light: { flux: 0.7, star: 'F' }, temperature: 29, water: 0.5 },
  twilightRim: { gravity: 1.05, air: 1.4, light: { flux: 0.22, star: 'M' }, temperature: 3, water: 0.35 },
  scorch: { gravity: 1.2, air: 0.9, light: { flux: 2.3, star: 'A' }, temperature: 41, water: 0.12 }
}

const ALIAS = { 'low-gravity': 'lowGravity', lowgravity: 'lowGravity', 'red-dwarf': 'redDwarf', reddwarf: 'redDwarf', 'deep-freeze': 'deepFreeze',
  deepfreeze: 'deepFreeze', 'dense-air': 'denseAir', denseair: 'denseAir', 'twilight-rim': 'twilightRim', twilightrim: 'twilightRim' }
const STARS = { M: 0.65, K: 0.3, G: 0, F: -0.15, A: -0.38, B: -0.55 }
const STAR_NAMES = { 'red dwarf': 'M', orange: 'K', yellow: 'G', white: 'F', 'blue giant': 'B', blue: 'B' }

/** A preset name or a partial world, filled in from the garden world and checked. */
export function resolveWorld(world = 'garden') {
  if (typeof world === 'string') {
    const id = WORLDS[world] ? world : ALIAS[world.toLowerCase()]
    if (!id) throw new RangeError(`Unknown world "${world}". Presets: ${Object.keys(WORLDS).join(', ')}`)
    world = WORLDS[id]
  }
  if (!world || typeof world !== 'object') throw new TypeError('A world is a preset name or { gravity, air, light: { flux, star }, temperature, water }')
  const base = WORLDS.garden, light = { ...base.light, ...world.light }
  const star = STARS[light.star] !== undefined ? light.star : STAR_NAMES[String(light.star).toLowerCase()]
  if (!star) throw new RangeError(`Unknown star "${light.star}". Use M, K, G, F, A or B (red dwarf to blue giant)`)
  const num = (k, v, lo, hi) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`world.${k} must be a number, got ${v}`)
    if (v < lo || v > hi) throw new RangeError(`world.${k} is ${v}; it must lie between ${lo} and ${hi}`)
    return roundTo(v, 3)
  }
  return {
    gravity: num('gravity', world.gravity ?? base.gravity, 0.05, 6),
    air: num('air', world.air ?? base.air, 0.01, 20),
    light: { flux: num('light.flux', light.flux, 0.01, 10), star },
    temperature: num('temperature', world.temperature ?? base.temperature, -120, 90),
    water: num('water', world.water ?? base.water, 0, 1)
  }
}

/**
 * World to body. Every rule is clamped so no world breaks a clade.
 * sizeLimit   largest land animal relative to 1 g        g^-0.65
 * limbRadius  leg thickness                              g^0.45
 * limbLength  leg length                                 g^-0.38
 * wingArea    wing area needed                           air^-0.42
 * maxFlier    largest flier                              (air/g)^0.55
 * eye         eye size                                   flux^-0.28
 * bulk        body girth, larger in the cold (Bergmann)
 * appendage   ears, sails, frills, larger in the heat (Allen)
 * dark        -1 pale (blue giants) to 1 dark (red dwarfs)
 * glow        how much the planet's animals lean on bioluminescence, 0 to 1
 */
export function worldModifiers(world) {
  const w = resolveWorld(world), g = w.gravity, a = w.air, f = w.light.flux, T = w.temperature
  const r = v => roundTo(v, 3)
  return {
    sizeLimit: r(clamp(g ** -0.65, 0.4, 2.2)),
    limbRadius: r(clamp(g ** 0.45, 0.7, 1.5)),
    limbLength: r(clamp(g ** -0.38, 0.72, 1.35)),
    wingArea: r(clamp(a ** -0.42, 0.5, 1.6)),
    maxFlier: r(clamp((a / g) ** 0.55, 0.3, 3)),
    eye: r(clamp(f ** -0.28, 0.8, 1.5)),
    bulk: r(clamp(1 - (T - 18) * 0.004, 0.86, 1.18)),
    appendage: r(clamp(1 + (T - 18) * 0.006, 0.78, 1.25)),
    dark: r(clamp(STARS[w.light.star] + clamp(-Math.log2(f), -1, 2) * 0.12, -1, 1)),
    glow: r(clamp(0.15 + (1 - f) * 0.45 + w.water * 0.2, 0, 1))
  }
}

// Blood pigments tint mouths, gills and membranes. `cold` favours copper bloods.
// hue is in OKLCH degrees, the form the skin palette reads.
const BLOOD = [
  { id: 'haem', hue: 24, hex: 0x8c1d22, cold: 0 }, { id: 'cyanin', hue: 235, hex: 0x24468f, cold: 1 },
  { id: 'erythrin', hue: 335, hex: 0x7a2a62, cold: 0.4 }, { id: 'chloro', hue: 145, hex: 0x2c6a45, cold: 0.6 },
  { id: 'vanadin', hue: 85, hex: 0x8f7a1c, cold: -0.5 }]
const PUPILS = ['slit', 'round', 'bar', 'w', 'ring', 'cross', 'pinhole']
const PORTS = ['nostrils', 'spiracles', 'slits', 'vents']
const PATTERNS = ['bands', 'saddle', 'stripes', 'spots', 'rosettes', 'marbling', 'reticulated', 'ocelli', 'speckle', 'flankStripe', 'veins']
const GLOW_MODES = ['pulse', 'wave', 'flicker', 'steady']
const GLOW_PLACES = ['lures', 'lines', 'spots', 'throat', 'eyes']

/**
 * What every creature of a planet shares: blood pigment, eye plan, breathing
 * port, pattern family, glow signature and skin tone. Deterministic from seed and world.
 */
export function makeAncestry(seed, world) {
  const w = resolveWorld(world), mods = worldModifiers(w), rng = new Rng(hash('ancestry/' + seed))
  const cold = clamp((10 - w.temperature) / 40, -1, 1)
  const weights = BLOOD.map(b => Math.max(0.15, 1 + b.cold * cold * 1.5))
  const blood = BLOOD[weighted(rng.fork('blood'), weights)]
  const e = rng.fork('eyes'), pairs = [1, 1, 1, 2, 2, 3][e.int(0, 5)]
  const pupil = mods.eye > 1.2 && e.chance(0.4) ? e.pick(['ring', 'pinhole', 'round']) : e.pick(PUPILS)
  const p = rng.fork('breath')
  const port = w.water > 0.85 && p.chance(0.5) ? 'slits' : w.air > 2.5 && p.chance(0.5) ? 'spiracles' : p.pick(PORTS)
  const pat = rng.fork('pattern'), first = pat.pick(PATTERNS)
  let second = pat.pick(PATTERNS)
  if (second === first) second = PATTERNS[(PATTERNS.indexOf(first) + 3) % PATTERNS.length]
  const gl = rng.fork('glow')
  // Water and dim light push glow towards blue-green; red dwarf worlds towards amber and red.
  const hue = Math.round(w.light.star === 'M' ? gl.range(15, 60) : w.water > 0.8 ? gl.range(160, 215) : gl.range(0, 360))
  const t = rng.fork('tone')
  return {
    blood: { id: blood.id, hue: blood.hue, hex: blood.hex },
    eyes: { pairs, pupil },
    breath: port,
    pattern: { family: first, second },
    glow: { hue, mode: gl.pick(GLOW_MODES), place: gl.pick(GLOW_PLACES), amount: mods.glow },
    tone: { dark: mods.dark, hueShift: Math.round(t.range(-12, 12)) },
    soil: Math.round(rng.fork('soil').range(w.temperature > 25 ? 40 : 55, w.temperature > 25 ? 75 : 95))
  }
}

function weighted(rng, weights) {
  let s = 0
  for (const w of weights) s += w
  let x = rng.next() * s
  for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return i }
  return weights.length - 1
}

/**
 * The planet record carried by genomes. Plain JSON:
 * { v, seed, name, world, mods, ancestry, glow, soil }
 * glow and soil are hues in OKLCH degrees for the skin palette (the same as
 * ancestry.glow.hue and ancestry.soil). `seed` may be a number or a string.
 */
export function makePlanet({ seed = 1, world = 'garden', name } = {}) {
  const w = resolveWorld(world), key = typeof seed === 'number' ? seed >>> 0 : String(seed)
  const ancestry = makeAncestry(key, w)
  return {
    v: 1, seed: key, name: name ?? capital(inventWord(new Rng(hash('planet-name/' + key)), { syllables: 2 + (hash(key) % 2) })),
    world: w, mods: worldModifiers(w), ancestry, glow: ancestry.glow.hue, soil: ancestry.soil
  }
}

/** Anything a user may put in genome.planet: null, a preset name, a world, or a planet. */
export function resolvePlanet(input) {
  if (input === null || input === undefined) return null
  if (typeof input === 'string') return makePlanet({ seed: input, world: input })
  if (typeof input !== 'object') throw new TypeError('genome.planet must be null, a preset world name or a planet object')
  if (input.world && input.mods && input.ancestry) return input
  if (input.world) return makePlanet({ seed: input.seed ?? 1, world: input.world, name: input.name })
  return makePlanet({ seed: input.seed ?? 1, world: input })
}

/** Planet modifiers, or all ones when there is no planet. */
export function planetMods(planet) {
  if (!planet) return null
  return planet.mods ?? worldModifiers(planet.world ?? planet)
}
