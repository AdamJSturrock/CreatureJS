// Palettes are authored in OKLCH with ecological logic, then pass the same
// contrast rules, so no seed gives mud, clown colours or pastel toys.
// Most of the body is low in chroma; one small accent carries the saturation.

import { Rng } from '../core/rng.js'
import { clamp, lerp, smoothstep } from '../core/math.js'
import { oklch, toHex, toOklch, linear, hueDelta, mixLab } from './color.js'
import { layoutFor, ALL_COVERINGS } from './coverings.js'

/** Every colour role a palette fills. */
export const ROLES = ['dorsal', 'flank', 'ventral', 'limb', 'extremity', 'accent', 'inner', 'socket', 'hard', 'hardTip',
  'membrane', 'glow', 'iris', 'sclera', 'mark', 'mark2', 'tooth', 'dust', 'callus', 'gill']
const BODY = ['dorsal', 'flank', 'ventral', 'limb', 'extremity']

/**
 * Authored schemes. Body roles are [L, C] or [L, C, hue]; a missing hue is the scheme's `hue`.
 * `patterns` lists the markings the environment favours, most likely first.
 * `media` says where the scheme makes sense. `flat` allows a weakly countershaded body
 * (deep water, warning colours). `bold` lets the marks carry chroma. `markGlow` makes marks emit.
 */
export const SCHEMES = {
  forest: { about: 'Olive and bark under a closed canopy, dark disruptive stripes, rust throat', hue: 112,
    dorsal: [0.32, 0.04], flank: [0.4, 0.04, 100], ventral: [0.7, 0.03, 85], limb: [0.27, 0.03, 95], extremity: [0.2, 0.02, 70],
    mark: [0.18, 0.025, 85], mark2: [0.56, 0.045, 92], accent: [0.58, 0.16, 35], hard: [0.3, 0.025, 70], hardTip: [0.78, 0.035, 85],
    iris: [0.72, 0.15, 78], glow: 165, patterns: ['stripes', 'marbling', 'spots', 'bands'], media: ['land', 'air'] },
  jungle: { about: 'Deep teal-green with black rosettes, a yellow signal on the throat', hue: 152,
    dorsal: [0.3, 0.035], flank: [0.38, 0.035], ventral: [0.68, 0.028, 115], limb: [0.25, 0.028], extremity: [0.18, 0.018],
    mark: [0.15, 0.02, 175], mark2: [0.58, 0.05, 150], accent: [0.74, 0.16, 95], hard: [0.26, 0.02, 80], hardTip: [0.76, 0.04, 90],
    iris: [0.76, 0.16, 100], glow: 150, patterns: ['rosettes', 'spots', 'reticulated', 'stripes'], media: ['land'] },
  savanna: { about: 'Tawny gold over white, dark rosettes or blotches, burnt-orange signal', hue: 72,
    dorsal: [0.52, 0.065], flank: [0.6, 0.06], ventral: [0.84, 0.02, 85], limb: [0.5, 0.055], extremity: [0.26, 0.025, 60],
    mark: [0.25, 0.035, 55], mark2: [0.82, 0.025, 85], accent: [0.55, 0.14, 38], hard: [0.3, 0.02, 65], hardTip: [0.82, 0.03, 85],
    iris: [0.72, 0.14, 72], glow: 90, patterns: ['rosettes', 'spots', 'reticulated', 'mask', 'stripes'], media: ['land', 'air'] },
  desert: { about: 'Pale sand, a darker saddle and fine speckle, rust signal', hue: 78,
    dorsal: [0.6, 0.05], flank: [0.67, 0.045], ventral: [0.86, 0.015], limb: [0.58, 0.045], extremity: [0.4, 0.035, 60],
    mark: [0.4, 0.05, 62], mark2: [0.84, 0.03, 85], accent: [0.55, 0.15, 32], hard: [0.36, 0.03, 65], hardTip: [0.86, 0.03, 85],
    iris: [0.78, 0.12, 95], glow: 75, patterns: ['saddle', 'speckle', 'bands', 'flankStripe', 'mask'], media: ['land', 'air'] },
  canyon: { about: 'Rust and red rock, dark bands, a blue throat patch', hue: 52,
    dorsal: [0.42, 0.075], flank: [0.5, 0.07], ventral: [0.8, 0.03, 75], limb: [0.36, 0.055], extremity: [0.24, 0.03],
    mark: [0.24, 0.045, 45], mark2: [0.76, 0.04, 70], accent: [0.6, 0.12, 235], hard: [0.3, 0.025, 50], hardTip: [0.8, 0.035, 75],
    iris: [0.7, 0.14, 60], glow: 60, patterns: ['bands', 'tailRings', 'flankStripe', 'speckle'], media: ['land'] },
  tundra: { about: 'Snow and grey stone, near-neutral, dark points, a blood-red signal', hue: 240,
    dorsal: [0.72, 0.012], flank: [0.8, 0.01], ventral: [0.9, 0.008], limb: [0.64, 0.012], extremity: [0.26, 0.012],
    mark: [0.36, 0.015, 250], mark2: [0.6, 0.02, 240], accent: [0.5, 0.14, 22], hard: [0.26, 0.012, 60], hardTip: [0.84, 0.02, 80],
    iris: [0.74, 0.09, 220], glow: 200, patterns: ['socks', 'mask', 'speckle', 'saddle'], media: ['land', 'air', 'sea'] },
  slate: { about: 'Alpine stone with lichen flecks, orange signal', hue: 250,
    dorsal: [0.36, 0.018], flank: [0.44, 0.016], ventral: [0.7, 0.012, 80], limb: [0.3, 0.014], extremity: [0.22, 0.01],
    mark: [0.2, 0.012], mark2: [0.64, 0.04, 110], accent: [0.64, 0.15, 58], hard: [0.24, 0.01, 60], hardTip: [0.78, 0.02, 80],
    iris: [0.74, 0.13, 85], glow: 190, patterns: ['speckle', 'marbling', 'saddle', 'bands'], media: ['land', 'air'] },
  abyss: { about: 'Lightless water: black-red body, cyan photophores', hue: 18, flat: true,
    dorsal: [0.22, 0.05], flank: [0.25, 0.05], ventral: [0.3, 0.055, 14], limb: [0.2, 0.04], extremity: [0.16, 0.02],
    mark: [0.13, 0.02], mark2: [0.4, 0.06, 20], accent: [0.78, 0.14, 200], hard: [0.2, 0.02, 30], hardTip: [0.6, 0.04, 40],
    iris: [0.3, 0.05, 260], sclera: [0.18, 0.02, 20], glow: 200, patterns: ['ocelli', 'speckle', 'veins', 'bellyLine'], media: ['sea'] },
  pelagic: { about: 'Open water: blue-grey back, white belly on a sharp line, yellow fin edge', hue: 245,
    dorsal: [0.32, 0.04], flank: [0.45, 0.028], ventral: [0.86, 0.01, 240], limb: [0.3, 0.035], extremity: [0.24, 0.025],
    mark: [0.2, 0.03], mark2: [0.86, 0.01], accent: [0.76, 0.15, 95], hard: [0.24, 0.02, 250], hardTip: [0.8, 0.02, 80],
    iris: [0.26, 0.04, 250], glow: 210, patterns: ['bellyLine', 'bands', 'speckle', 'flankStripe'], media: ['sea', 'air'] },
  reef: { about: 'Cobalt with black bars and a yellow eyespot', hue: 255,
    dorsal: [0.38, 0.085], flank: [0.45, 0.08], ventral: [0.78, 0.03, 220], limb: [0.34, 0.07], extremity: [0.26, 0.045],
    mark: [0.19, 0.04, 260], mark2: [0.84, 0.12, 95], accent: [0.82, 0.16, 95], hard: [0.3, 0.03, 250], hardTip: [0.82, 0.03, 90],
    iris: [0.82, 0.15, 95], glow: 180, patterns: ['bands', 'ocelli', 'stripes', 'tailRings'], media: ['sea'] },
  volcanic: { about: 'Charcoal and ash, thin ember cracks that hold heat', hue: 30, markGlow: 0.5,
    dorsal: [0.2, 0.01], flank: [0.26, 0.012], ventral: [0.48, 0.015, 40], limb: [0.18, 0.008], extremity: [0.14, 0.005],
    mark: [0.55, 0.17, 42], mark2: [0.34, 0.015], accent: [0.7, 0.18, 50], hard: [0.16, 0.008, 40], hardTip: [0.55, 0.02, 50],
    iris: [0.78, 0.17, 58], glow: 45, bold: true, patterns: ['reticulated', 'veins', 'marbling'], media: ['land'] },
  marsh: { about: 'Murky olive with marbled blotches, a yellow belly, orange signal', hue: 102,
    dorsal: [0.34, 0.045], flank: [0.41, 0.045, 96], ventral: [0.66, 0.06, 98], limb: [0.3, 0.04], extremity: [0.25, 0.03],
    mark: [0.2, 0.03, 115], mark2: [0.6, 0.06, 100], accent: [0.62, 0.15, 32], hard: [0.26, 0.02, 70], hardTip: [0.74, 0.04, 90],
    iris: [0.66, 0.13, 72], glow: 130, patterns: ['marbling', 'spots', 'speckle', 'bellyLine'], media: ['land', 'sea'] },
  dusk: { about: 'Violet-grey of a long twilight, magenta signal, gold eyes', hue: 305,
    dorsal: [0.34, 0.035], flank: [0.42, 0.032], ventral: [0.72, 0.018, 320], limb: [0.29, 0.03], extremity: [0.22, 0.02],
    mark: [0.21, 0.035, 290], mark2: [0.7, 0.04, 310], accent: [0.62, 0.18, 350], hard: [0.24, 0.02, 300], hardTip: [0.8, 0.03, 60],
    iris: [0.78, 0.13, 85], glow: 320, patterns: ['stripes', 'ocelli', 'marbling', 'flankStripe'], media: ['land', 'air', 'sea'] },
  warning: { about: 'Blue-black with one bold warning colour in bands or spots', hue: 270, flat: true, bold: true,
    dorsal: [0.21, 0.02], flank: [0.23, 0.02], ventral: [0.3, 0.02], limb: [0.19, 0.015], extremity: [0.15, 0.01],
    mark: [0.8, 0.16, 92], mark2: [0.62, 0.19, 40], accent: [0.8, 0.16, 92], hard: [0.18, 0.01, 270], hardTip: [0.5, 0.02, 270],
    iris: [0.22, 0.02, 270], glow: 95, patterns: ['bands', 'tailRings', 'spots', 'stripes'], media: ['land', 'sea', 'air'] },
  bone: { about: 'Bleached bone and ivory, grey-brown cracks, a dark red signal', hue: 85,
    dorsal: [0.72, 0.028], flank: [0.78, 0.022], ventral: [0.88, 0.012], limb: [0.66, 0.028], extremity: [0.36, 0.028, 60],
    mark: [0.44, 0.032, 60], mark2: [0.66, 0.03, 70], accent: [0.5, 0.14, 25], hard: [0.36, 0.025, 60], hardTip: [0.9, 0.02, 85],
    iris: [0.45, 0.12, 30], glow: 40, patterns: ['reticulated', 'bands', 'speckle', 'socks'], media: ['land', 'air'] },
  oilslick: { about: 'Near-black with an oil-film sheen, teal signal, chartreuse eyes', hue: 290, sheen: 'iridescent',
    dorsal: [0.2, 0.03], flank: [0.25, 0.035, 250], ventral: [0.38, 0.03, 210], limb: [0.18, 0.02], extremity: [0.14, 0.015],
    mark: [0.12, 0.02], mark2: [0.4, 0.05, 220], accent: [0.72, 0.14, 175], hard: [0.15, 0.015, 280], hardTip: [0.55, 0.03, 250],
    iris: [0.82, 0.15, 115], glow: 170, patterns: ['marbling', 'bellyLine', 'veins', 'speckle'], media: ['land', 'sea', 'air'] },
  ochre: { about: 'Red clay and ochre over cream, dark mask and socks, a blue flash', hue: 58,
    dorsal: [0.45, 0.07], flank: [0.53, 0.065], ventral: [0.8, 0.03, 75], limb: [0.4, 0.055], extremity: [0.24, 0.03],
    mark: [0.26, 0.045, 45], mark2: [0.82, 0.03, 75], accent: [0.52, 0.15, 258], hard: [0.28, 0.02, 50], hardTip: [0.84, 0.03, 80],
    iris: [0.82, 0.13, 100], glow: 80, patterns: ['bands', 'saddle', 'mask', 'socks'], media: ['land'] },
  glacier: { about: 'Blue-white ice, slate marks, a red-orange signal', hue: 215,
    dorsal: [0.55, 0.03], flank: [0.65, 0.025], ventral: [0.86, 0.01], limb: [0.48, 0.03], extremity: [0.26, 0.025],
    mark: [0.32, 0.04, 225], mark2: [0.84, 0.02], accent: [0.64, 0.15, 30], hard: [0.3, 0.02, 230], hardTip: [0.86, 0.02, 200],
    iris: [0.6, 0.1, 190], glow: 195, patterns: ['spots', 'stripes', 'socks', 'mask'], media: ['land', 'sea', 'air'] },
  fungal: { about: 'Grey-mauve cave flesh, violet veining, green bioluminescent organs', hue: 320,
    dorsal: [0.4, 0.018], flank: [0.48, 0.016], ventral: [0.7, 0.012], limb: [0.36, 0.018], extremity: [0.3, 0.025, 350],
    mark: [0.32, 0.03, 300], mark2: [0.78, 0.03, 320], accent: [0.84, 0.15, 145], hard: [0.5, 0.02, 320], hardTip: [0.88, 0.02, 320],
    iris: [0.24, 0.03, 320], glow: 145, patterns: ['veins', 'speckle', 'ocelli'], media: ['land', 'sea'] },
  ash: { about: 'Smoke and charcoal, near-monochrome, a single red signal', hue: 60,
    dorsal: [0.3, 0.01], flank: [0.4, 0.01], ventral: [0.68, 0.012], limb: [0.26, 0.008], extremity: [0.17, 0.006],
    mark: [0.15, 0.008], mark2: [0.82, 0.01], accent: [0.58, 0.17, 25], hard: [0.18, 0.008, 60], hardTip: [0.8, 0.015, 80],
    iris: [0.8, 0.14, 88], glow: 30, patterns: ['stripes', 'mask', 'socks', 'saddle', 'speckle'], media: ['land', 'air'] },
  rust: { about: 'Iron-red world: oxide brown, black stripes, a teal signal', hue: 48,
    dorsal: [0.34, 0.06], flank: [0.42, 0.055], ventral: [0.7, 0.035, 65], limb: [0.29, 0.045], extremity: [0.2, 0.025],
    mark: [0.17, 0.03, 40], mark2: [0.66, 0.05, 55], accent: [0.72, 0.12, 185], hard: [0.24, 0.02, 40], hardTip: [0.8, 0.03, 70],
    iris: [0.76, 0.15, 75], glow: 180, patterns: ['stripes', 'spots', 'reticulated', 'tailRings'], media: ['land'] },
  lichen: { about: 'Grey-green with pale lichen blotches, a magenta signal', hue: 130,
    dorsal: [0.46, 0.03], flank: [0.54, 0.026], ventral: [0.76, 0.018, 100], limb: [0.4, 0.026], extremity: [0.28, 0.018],
    mark: [0.26, 0.026, 140], mark2: [0.78, 0.06, 110], accent: [0.6, 0.16, 335], hard: [0.26, 0.015, 90], hardTip: [0.8, 0.03, 90],
    iris: [0.72, 0.13, 78], glow: 140, patterns: ['speckle', 'marbling', 'spots', 'mask'], media: ['land', 'air'] },
  // Taken from the clade paintings: value structure, hue of the marks against the ground, one accent.
  scythe: { about: 'Slate back with rust bands, cream throat and belly, a red crest', hue: 250,
    dorsal: [0.42, 0.028], flank: [0.5, 0.022, 240], ventral: [0.8, 0.03, 75], limb: [0.44, 0.025, 40], extremity: [0.32, 0.02, 40],
    mark: [0.62, 0.08, 38], mark2: [0.8, 0.03, 75], accent: [0.5, 0.15, 28], hard: [0.3, 0.02, 40], hardTip: [0.82, 0.03, 75],
    iris: [0.6, 0.085, 100], glow: 40, patterns: ['stripes', 'bands', 'tailRings'], media: ['land'] },
  bellows: { about: 'Grey-brown hide with pale marbled streaks on the back, a pink-cream fold of belly and throat, amber glow', hue: 30,
    dorsal: [0.38, 0.02], flank: [0.47, 0.02], ventral: [0.74, 0.03, 40], limb: [0.4, 0.018], extremity: [0.32, 0.02],
    mark: [0.3, 0.02], mark2: [0.64, 0.02, 60], accent: [0.62, 0.13, 65], hard: [0.4, 0.03, 75], hardTip: [0.72, 0.04, 80],
    iris: [0.45, 0.07, 55], glow: 65, patterns: ['veins', 'marbling', 'speckle'], media: ['land'] },
  mudlash: { about: 'Mauve-brown skin with gold-ochre rings and blotches, red papillae', hue: 25,
    dorsal: [0.4, 0.045], flank: [0.48, 0.04], ventral: [0.7, 0.035, 45], limb: [0.44, 0.04], extremity: [0.36, 0.04],
    mark: [0.58, 0.08, 70], mark2: [0.3, 0.04, 20], accent: [0.45, 0.15, 25], hard: [0.32, 0.02, 40], hardTip: [0.7, 0.03, 70],
    iris: [0.58, 0.085, 85], glow: 30, patterns: ['bands', 'rosettes', 'marbling'], media: ['land', 'sea'] },
  jewel: { about: 'Green-gold lacquered shell with bronze edges, grey-brown legs', hue: 105,
    dorsal: [0.42, 0.06], flank: [0.46, 0.05, 80], ventral: [0.62, 0.03, 70], limb: [0.44, 0.03, 60], extremity: [0.32, 0.03, 50],
    mark: [0.3, 0.04, 140], mark2: [0.6, 0.06, 75], accent: [0.55, 0.14, 40], hard: [0.34, 0.03, 60], hardTip: [0.74, 0.04, 75],
    iris: [0.3, 0.04, 60], glow: 120, sheen: 'iridescent', patterns: ['reticulated', 'speckle'], media: ['land'] },
  kestrel: { about: 'Teal-green plumage over a pale belly, an orange beak and tail fan', hue: 195,
    dorsal: [0.42, 0.06], flank: [0.5, 0.05], ventral: [0.8, 0.02, 80], limb: [0.42, 0.02, 60], extremity: [0.3, 0.02, 60],
    mark: [0.3, 0.05, 210], mark2: [0.7, 0.04, 190], accent: [0.6, 0.16, 50], hard: [0.5, 0.12, 50], hardTip: [0.75, 0.06, 70],
    iris: [0.5, 0.08, 80], glow: 180, sheen: 'iridescent', patterns: ['bellyLine', 'speckle'], media: ['air'] },
  barnacle: { about: 'Charcoal whale-grey with white speckle and pale pleated throat', hue: 240,
    dorsal: [0.32, 0.012], flank: [0.4, 0.01], ventral: [0.78, 0.01], limb: [0.34, 0.012], extremity: [0.28, 0.01],
    mark: [0.22, 0.01], mark2: [0.86, 0.01], accent: [0.6, 0.12, 200], hard: [0.75, 0.02, 80], hardTip: [0.9, 0.01, 80],
    iris: [0.35, 0.05, 40], glow: 195, patterns: ['speckle', 'bellyLine'], media: ['sea'] }
}

/** Blood pigments a planet may use. They colour mouths, gills, membranes and thin skin. */
export const BLOOD = { haem: 24, cyanin: 235, chloro: 145, erythrin: 335, vanadin: 85 }

const NICHE = {
  hunter: ['stripes', 'rosettes', 'spots', 'marbling', 'mask'],
  ambusher: ['marbling', 'reticulated', 'speckle', 'rosettes'],
  grazer: ['flankStripe', 'saddle', 'bellyLine', 'socks', 'spots'],
  browser: ['reticulated', 'spots', 'bands', 'socks'],
  scavenger: ['saddle', 'speckle', 'mask', 'socks'],
  filterer: ['bellyLine', 'speckle', 'bands'],
  engineer: ['bands', 'marbling', 'tailRings']
}

/** Schemes that suit a medium, for picking one at random. */
export function schemesFor(medium = 'land') {
  const m = medium === 'amphibious' ? 'land' : medium
  return Object.keys(SCHEMES).filter(k => SCHEMES[k].media.includes(m))
}

const wrap = h => (h % 360 + 360) % 360
const bloodHue = planet => {
  const b = planet?.blood ?? planet?.ancestry?.blood
  if (b === undefined || b === null) return BLOOD.haem
  if (typeof b === 'string' && b in BLOOD) return BLOOD[b]
  if (typeof b === 'number' && b <= 360 && !(b > 0xff)) return b
  if (typeof b === 'object' && 'hue' in b) return b.hue
  return toOklch(linear(b))[2]
}
const starOf = planet => planet?.light?.star ?? planet?.star ?? planet?.world?.light?.star

/**
 * Build a palette.
 * opts: scheme (name, or omitted for a seeded pick), hueShift (degrees), planet (a planet record from
 *       src/genome/planet.js: ancestry.blood, glow and soil hues, mods.dark; or simply { blood, star }),
 *       seed (number or string), medium, niche, vary (0 no seeded variation, 1 default), roles (hex overrides),
 *       life (a way of life, see livingPalette: with no scheme the colours are made by rule from it).
 * Returns { scheme, about, patterns, lch, roles (hex), linear (linear rgb), flags }.
 */
export function palette(opts = {}) {
  if (opts.life && !opts.scheme) return livingPalette(opts.life, opts)
  const rng = new Rng(opts.seed ?? 1).fork('palette'), vary = opts.vary ?? 1
  const names = schemesFor(opts.medium)
  const scheme = opts.scheme && SCHEMES[opts.scheme] ? opts.scheme : rng.fork('scheme').pick(names.length ? names : Object.keys(SCHEMES))
  const S = SCHEMES[scheme], j = rng.fork('jitter')
  const shift = (opts.hueShift ?? 0) + j.bell() * 3 * vary, lMul = 1 + j.bell() * 0.035 * vary, cMul = 1 + j.bell() * 0.1 * vary
  const star = starOf(opts.planet), blood = bloodHue(opts.planet)
  const dark = clamp(opts.planet?.mods?.dark ?? opts.planet?.ancestry?.tone?.dark ?? (star === 'red' || star === 'M' ? 0.9 : star === 'blue' || star === 'B' || star === 'O' ? -0.9 : 0), -1, 1)
  const lch = {}
  const take = (role, v) => {
    if (!v) return null
    let [L, C, H = S.hue] = v
    H = wrap(H + shift)
    L = clamp(L * (role === 'accent' || role === 'glow' ? 1 : lMul), 0.08, 0.96)
    // Painted creatures keep their darkest skin near mid-grey so form reads: lift dark body tones part of the way.
    if ((BODY.includes(role) || role === 'mark2') && L < 0.45) L += (0.45 - L) * 0.22
    if (BODY.includes(role) || role === 'mark' || role === 'mark2') C *= cMul
    // Dim red stars breed dark skins, blue giants pale ones (planet.mods.dark, -1 pale .. 1 dark).
    if (BODY.includes(role)) {
      if (dark > 0) { L *= 1 - dark * 0.18; C *= 1 - dark * 0.1 } else if (dark < 0) { L = lerp(L, 0.95, -dark * 0.16); C *= 1 + dark * 0.2 }
    }
    return [L, C, H]
  }
  for (const r of ['dorsal', 'flank', 'ventral', 'limb', 'extremity', 'mark', 'mark2', 'accent', 'hard', 'hardTip', 'iris', 'sclera']) lch[r] = take(r, S[r])
  const d = lch.dorsal, f = lch.flank
  lch.sclera ??= j.chance(0.2) ? [0.74, 0.02, wrap(70 + shift)] : [0.2, 0.02, d[2]]
  lch.inner = [0.42, 0.12, blood]
  // Blood shows through thin tissue. Mixed in OKLab, so a blue body and red blood never pass through magenta.
  const viaLab = (a, b, t) => toOklch(mixLab(oklch(...a), oklch(...b), t))
  lch.socket = viaLab([Math.min(0.24, d[0] * 0.5), 0.02, d[2]], [0.2, 0.06, blood], 0.3)
  lch.membrane = viaLab([clamp(f[0] * 0.85 + 0.06, 0.3, 0.6), f[1] * 0.8, f[2]], [0.45, 0.1, blood], 0.15)
  // In front light a membrane is skin; the blood shows when it is backlit (materials scatter through `inner`).
  lch.membrane[1] = Math.min(lch.membrane[1], Math.max(0.03, f[1] * 1.3))
  lch.gill = [0.44, 0.16, blood]
  lch.glow = [0.86, 0.17, wrap((opts.planet?.glow ?? S.glow) + shift)]
  lch.tooth = [0.86, 0.025, wrap(80 + hueDelta(80, lch.hardTip[2]) * 0.3)]
  lch.dust = [0.58, 0.035, opts.planet?.soil ?? 70]
  lch.callus = [clamp(f[0] * 0.7 + 0.18), 0.015, f[2]]
  discipline(lch, S)
  for (const r in opts.roles ?? {}) if (ROLES.includes(r)) lch[r] = toOklch(linear(opts.roles[r]))
  govern(lch, S)
  const lin = {}, roles = {}
  for (const r of ROLES) { lin[r] = oklch(...lch[r]); roles[r] = toHex(lin[r]) }
  const prefer = NICHE[opts.niche] ?? []
  const patterns = [...S.patterns.filter(p => prefer.includes(p)), ...S.patterns.filter(p => !prefer.includes(p))]
  return { scheme, about: S.about, patterns, lch, roles, linear: lin, flags: { flat: !!S.flat, bold: !!S.bold, markGlow: S.markGlow ?? 0, sheen: S.sheen ?? null } }
}

/**
 * The fixed contrast rules. Mutates OKLCH triplets in place.
 * Body: chroma at most 0.085, pale colours near neutral (no pastel), hues within 30 degrees of the back (no clown),
 * belly at least 0.14 lighter than the back unless the scheme is flat, marks at least 0.14 away from the flank
 * in lightness so they read in greyscale, extremities no lighter than limbs, accent saturated but small.
 */
export function discipline(lch, S = {}) {
  const base = lch.dorsal[2]
  for (const r of BODY) {
    const c = lch[r]
    c[0] = clamp(c[0], 0.12, 0.95)
    c[1] = Math.min(c[1], 0.085, Math.max(0.012, 0.085 - Math.max(0, c[0] - 0.55) * 0.3))
    if (c[2] > 80 && c[2] < 128) c[1] = Math.min(c[1], 0.048)   // yellow and olive turn sickly or toy-like when strong
    else if (c[2] >= 35 && c[2] <= 80) c[1] = Math.min(c[1], 0.062 + Math.max(0, 0.45 - c[0]) * 0.1)   // orange reads as a toy unless dark
    else if (c[2] >= 128 && c[2] < 200) c[1] = Math.min(c[1], 0.05)
    const dh = hueDelta(base, c[2])
    if (Math.abs(dh) > 30 && r !== 'ventral') c[2] = wrap(base + Math.sign(dh) * 30)
    if (r === 'ventral' && Math.abs(dh) > 30) c[1] = Math.min(c[1], 0.04)
  }
  const d = lch.dorsal, v = lch.ventral, f = lch.flank
  if (!S.flat && v[0] < d[0] + 0.14) v[0] = Math.min(0.95, d[0] + 0.14)
  if (!S.flat && v[0] < d[0] + 0.14) d[0] = v[0] - 0.14
  if (f[0] < d[0]) f[0] = d[0]
  if (lch.extremity[0] > lch.limb[0] + 0.05) lch.extremity[0] = lch.limb[0] + 0.05
  for (const r of ['mark', 'mark2']) {
    const m = lch[r]
    if (!S.bold) m[1] = Math.min(m[1], r === 'mark2' ? 0.12 : 0.09)
    const gap = m[0] - f[0]
    if (Math.abs(gap) < 0.14) m[0] = clamp(gap < 0 || f[0] > 0.8 ? f[0] - 0.14 : f[0] + 0.14, 0.08, 0.95)
  }
  const a = lch.accent
  a[0] = clamp(a[0], 0.48, 0.84); a[1] = clamp(a[1], 0.11, 0.19)
  const i = lch.iris
  i[1] = Math.min(i[1], 0.17)
  return lch
}

/**
 * Chroma caps per role. Biological pigments are earthy: most of the body sits low, high chroma is kept
 * for one small accent and for light organs. Applied after clade overrides too.
 */
export const GOVERNOR = { dorsal: 0.07, flank: 0.07, ventral: 0.05, limb: 0.065, extremity: 0.06, mark: 0.08, mark2: 0.08, membrane: 0.06,
  inner: 0.13, gill: 0.16, socket: 0.04, hard: 0.05, hardTip: 0.04, tooth: 0.03, sclera: 0.03, iris: 0.085, accent: 0.16, glow: 0.13, dust: 0.05, callus: 0.03 }

/** The pigment governor. Mutates OKLCH triplets: caps chroma by role, keeps pale skin near neutral, keeps eyes earthy. */
export function govern(lch, S = {}) {
  for (const r in GOVERNOR) {
    const c = lch[r]
    if (!c) continue
    const bold = S.bold && (r === 'mark' || r === 'mark2' || r === 'accent')
    let cap = GOVERNOR[r] * (bold ? 2.2 : 1)
    if (S.material && BODY.includes(r)) cap = 0.2
    else if (S.show && (BODY.includes(r) || r === 'mark' || r === 'mark2' || r === 'accent')) cap = Math.max(cap, r === 'ventral' || r === 'extremity' ? 0.12 : 0.17)
    else if (BODY.includes(r) || r === 'membrane') cap = Math.min(cap, Math.max(0.012, 0.07 - Math.max(0, c[0] - 0.6) * 0.25))
    // Violet and magenta skins read as toys unless they stay close to grey, or are worn on purpose to be seen.
    if (!S.show && (BODY.includes(r) || r === 'membrane') && c[2] > 268 && c[2] < 352) cap = Math.min(cap, 0.012)
    c[1] = Math.min(c[1], cap)
  }
  // Even the blackest skin keeps enough value to show its form: below about L 0.17 a body reads as a hole.
  for (const k of ['dorsal', 'flank', 'limb', 'extremity']) if (lch[k]) lch[k][0] = Math.max(lch[k][0], k === 'extremity' ? 0.14 : 0.17)
  // One animal, one hand: limbs, feet and the dust on them stay near the body's own value and colour.
  const f = lch.flank
  for (const [k, dl, dc] of [['limb', 0.1, 0.02], ['extremity', 0.08, 0.02], ['dust', 0.07, 0.015]]) {
    const c = lch[k]
    if (!c || !f) continue
    c[0] = clamp(c[0], f[0] - (k === 'extremity' ? 0.2 : dl), f[0] + dl)
    c[1] = Math.min(c[1], f[1] + dc)
    if (c[1] > 0.02 && Math.abs(hueDelta(f[2], c[2])) > 35) c[2] = wrap(f[2] + Math.sign(hueDelta(f[2], c[2])) * 35)
  }
  // Pale bodies keep room for shading: the back stays below 0.66, flanks and limbs below 0.72.
  if (!S.show && !S.material) { lch.dorsal[0] = Math.min(lch.dorsal[0], 0.66); lch.flank[0] = Math.min(lch.flank[0], 0.72); lch.limb[0] = Math.min(lch.limb[0], 0.68) }
  if (lch.ventral[0] < lch.dorsal[0] + 0.1 && !S.flat) lch.ventral[0] = Math.min(0.92, lch.dorsal[0] + 0.14)
  lch.iris[0] = clamp(lch.iris[0], 0.3, 0.6)
  lch.inner[0] = clamp(lch.inner[0], 0.26, 0.52)
  lch.gill[0] = clamp(lch.gill[0], 0.32, 0.56)
  return lch
}

/*
 * Palettes made by rule for animals nobody designed: from home, covering, blood and way of life, in the
 * value and chroma range of hand-made palettes (backs L 0.24 to 0.45 at chroma about 0.02, bellies near
 * 0.64, marks darker than the flank, one accent near chroma 0.15).
 */
const HOME_TONES = {
  forest: { hues: [95, 60, 120], L: 0.33, soil: 60 }, jungle: { hues: [135, 55, 160], L: 0.3, soil: 50 },
  savanna: { hues: [72, 60, 85], L: 0.42, soil: 70 }, desert: { hues: [75, 60, 85], L: 0.45, soil: 75 },
  canyon: { hues: [45, 55, 35], L: 0.38, soil: 45 }, steppe: { hues: [65, 250, 40], L: 0.36, soil: 65 },
  tundra: { hues: [240, 80, 60], L: 0.44, soil: 70 }, volcanic: { hues: [40, 260, 60], L: 0.27, soil: 40, ember: true },
  marsh: { hues: [100, 60, 80], L: 0.32, soil: 70 }, cave: { hues: [30, 60, 20], L: 0.42, soil: 60, dark: true },
  reef: { hues: [230, 200, 60], L: 0.34, soil: 80 }, ocean: { hues: [240, 220, 250], L: 0.32, soil: 80 },
  abyss: { hues: [20, 290, 10], L: 0.24, soil: 30, flat: true, dark: true }, sky: { hues: [230, 60, 30], L: 0.36, soil: 70 }
}
const COVER_CHROMA = { fur: 0.026, hide: 0.016, scale: 0.03, plate: 0.022, feather: 0.032, slick: 0.034, chitin: 0.032, gel: 0.02, stone: 0.01 }
const PREY = new Set(['plant', 'filter', 'grazer', 'browser'])

/**
 * Colour roles chosen by rule. life: { home, covering, diet, defend, size, active, seed } (a wild design works as is).
 * opts: { planet, seed, hueShift }. Returns the same shape as palette(): { scheme: 'living', roles, lch, linear, patterns, flags }.
 */
export function livingPalette(life = {}, opts = {}) {
  // Seeded by the design itself when there is one, so every caller gets the same colours and purpose.
  const home = life.home ?? life.life?.home, seed = life.seed ?? opts.seed ?? 1, r = new Rng(seed).fork('living'), T = HOME_TONES[home] ?? HOME_TONES.forest
  const cover = typeof life.covering === 'object' ? life.covering?.base : life.covering ?? life.skin?.covering ?? 'hide'
  const size = life.size ?? 1, big = smoothstep(3, 20, size), warning = life.defend === 'warning'
  const blood = bloodHue(opts.planet), shift = (opts.hueShift ?? 0) + r.bell() * 4
  const H = wrap(r.pick(T.hues) + shift), Lb = clamp(T.L + r.bell() * 0.025 - big * 0.02, 0.22, 0.48)
  const C = (COVER_CHROMA[cover] ?? 0.02) * (0.8 + r.next() * 0.45) * (1 - big * 0.3) * (T.dark ? 0.7 : 1)
  const lch = {}
  lch.dorsal = warning ? [0.22, 0.012, H] : [Lb, C, H]
  lch.flank = warning ? [0.27, 0.014, H] : [Lb + 0.08, C * 1.1, wrap(H + 8)]
  const vh = T.flat ? H : cover === 'slick' ? wrap(75 + hueDelta(75, blood) * 0.25) : wrap(72 + r.bell() * 5)
  lch.ventral = T.flat ? [Lb + 0.07, C, H] : [clamp(Lb + 0.28, 0.56, 0.74), 0.024, vh]
  lch.limb = [lch.dorsal[0] + 0.02, lch.dorsal[1] * 0.9, H]
  lch.extremity = [lch.dorsal[0] - 0.05, lch.dorsal[1] * 0.6, wrap(H - 8)]
  // Warning animals wear one loud colour; everyone else marks in a darker, warmer shade of their own.
  lch.mark = warning ? [0.72, 0.15, r.pick([92, 60, 30])] : [clamp(Lb - 0.1, 0.14, 0.4), C * 1.4, wrap(H + 12)]
  lch.mark2 = [clamp(lch.ventral[0] - 0.06, 0.5, 0.7), 0.03, vh]
  const accentHue = T.hues[0] > 90 && T.hues[0] < 200 ? r.pick([30, 45, blood]) : T.hues[0] >= 200 ? r.pick([60, 45, 85]) : r.pick([215, 190, blood])
  lch.accent = [0.55, 0.15, accentHue]
  lch.inner = [0.42, 0.12, blood]
  lch.socket = [Math.max(0.1, Lb * 0.45), 0.015, H]
  lch.hard = cover === 'chitin' ? [clamp(Lb - 0.08, 0.14, 0.4), C * 1.2, H] : cover === 'scale' ? [0.28, 0.02, H] : [0.3, 0.02, 60]
  lch.hardTip = cover === 'chitin' ? [clamp(Lb + 0.18, 0.4, 0.7), C, H] : [0.74, 0.03, 80]
  lch.tooth = [0.84, 0.025, 85]
  lch.iris = T.dark ? [0.58, 0.03, 60] : PREY.has(life.diet) ? [0.33, 0.04, 50] : [0.55, 0.085, r.pick([80, 95, 60])]
  lch.sclera = [0.2, 0.015, H]
  lch.glow = [0.82, 0.13, opts.planet?.glow ?? (home === 'abyss' ? 195 : home === 'cave' ? 140 : home === 'reef' ? 180 : 60)]
  // Dust is the home's soil, but close to the animal's own value, so feet look dusty rather than stockinged.
  lch.dust = [(lch.flank[0] + 0.5) / 2, 0.025, opts.planet?.soil ?? T.soil]
  lch.callus = [clamp(lch.flank[0] + 0.15), 0.012, lch.flank[2]]
  lch.gill = [0.44, 0.16, blood]
  const viaLab = (a, b, t) => toOklch(mixLab(oklch(...a), oklch(...b), t))
  lch.membrane = viaLab([clamp(lch.flank[0] * 0.9 + 0.05, 0.3, 0.55), lch.flank[1] * 0.8, lch.flank[2]], [0.45, 0.1, blood], 0.15)
  // Purpose: most animals hide; some warn, some show off, some glow in the dark. strange widens the choice.
  const strange = clamp(life.strange ?? opts.strange ?? 0.5), lay = layoutFor({ ...life, covering: cover }, { strange, seed })
  const material = ALL_COVERINGS[lay.main], purpose = life.purpose ?? purposeOf(life, T, r.fork('purpose'), strange)
  if (purpose !== 'hide') dressFor(purpose, lch, r.fork('dress'), strange, { H, blood, T, cover, size })
  // A strange material brings its own body colours; purpose still decides the marks and the accent.
  for (const k in material?.palette ?? {}) lch[k] = material.palette[k].slice()
  const show = purpose === 'show' || purpose === 'warn' || purpose === 'mimic', S = { flat: !!T.flat || warning || show || !!material?.palette, bold: show || purpose === 'glow', show, material: !!material?.palette }
  // Roles a module or a person chose win, but pass the same governor as the rest.
  for (const k in opts.roles ?? {}) if (ROLES.includes(k)) lch[k] = toOklch(linear(opts.roles[k]))
  govern(lch, S)
  const lin = {}, roles = {}
  for (const k of ROLES) { lin[k] = oklch(...lch[k]); roles[k] = toHex(lin[k]) }
  const patterns = PURPOSE_PATTERNS[purpose] ?? (life.defend === 'camouflage' ? ['marbling', 'speckle', 'reticulated'] : ['speckle', 'stripes', 'spots', 'saddle'])
  return { scheme: 'living', purpose, strange, layout: lay, about: `made from ${home ?? 'its home'}, ${cover} and its blood, to ${purpose}`, patterns, lch, roles, linear: lin,
    flags: { flat: S.flat, bold: S.bold, show, purpose, markGlow: purpose === 'glow' ? 0.85 : T.ember && !warning ? 0.5 : 0, sheen: lch._sheen ?? null } }
}

const PURPOSE_PATTERNS = { show: ['bands', 'saddle', 'mask', 'ocelli', 'bellyLine'], warn: ['bands', 'spots', 'tailRings'], mimic: ['bands', 'tailRings'], glow: ['speckle', 'ocelli', 'veins', 'bands'] }

/** Why an animal wears its colours. Warning comes from its defence; showing off and glowing from its life and strange. */
export function purposeOf(life, T, r, strange = 0.5) {
  if (life.defend === 'warning') return 'warn'
  if (T.dark) return r.chance(0.55) ? 'glow' : 'hide'
  if (life.defend === 'camouflage') return r.chance(0.04 + strange * 0.08) ? 'mimic' : 'hide'
  // Big animals rarely show off with their whole body: the chance falls with size.
  const x = r.next(), big = 1 - smoothstep(2, 12, life.size ?? 1) * 0.7
  return x < (0.12 + strange * 0.32) * big ? 'show' : x < (0.15 + strange * 0.34) * big ? 'mimic' : 'hide'
}

/*
 * Palettes by purpose. Two or three colours placed cleanly beat ten: a dominant body colour, a second for
 * the marks, a third for belly or throat. Harmonies come from real animals at low strange and range freely
 * at high strange.
 */
const SHOWS = [
  { name: 'kingfisher', w: 1, A: [0.46, 0.13, 215], B: [0.62, 0.14, 55], C: [0.86, 0.02, 85] },
  { name: 'mandarin', w: 1, A: [0.56, 0.15, 50], B: [0.4, 0.13, 250], C: [0.7, 0.12, 140] },
  { name: 'paradise', w: 1, A: [0.12, 0.006, 280], B: [0.8, 0.16, 95], C: [0.55, 0.15, 200], velvet: true },
  { name: 'peacock', w: 1, A: [0.24, 0.02, 260], B: [0.48, 0.14, 240], C: [0.56, 0.16, 32], iridescent: true },
  { name: 'nudibranch', w: 0.8, A: [0.58, 0.12, 300], B: [0.68, 0.16, 55], C: [0.9, 0.02, 90] },
  { name: 'sunbird', w: 0.8, A: [0.4, 0.12, 150], B: [0.55, 0.17, 25], C: [0.82, 0.12, 95] },
  { name: 'pearl', w: 0.6, A: [0.86, 0.025, 200], B: [0.72, 0.06, 300], C: [0.92, 0.02, 80], iridescent: true, strange: 0.6 },
  { name: 'ember', w: 0.6, A: [0.1, 0.004, 30], B: [0.7, 0.17, 40], C: [0.3, 0.02, 30], strange: 0.5 },
  { name: 'split', w: 0.8, split: true, strange: 0.4 }
]
const WARNS = [
  { A: [0.2, 0.01, 270], B: [0.8, 0.16, 92] }, { A: [0.18, 0.01, 30], B: [0.6, 0.18, 30] },
  { A: [0.5, 0.15, 250], B: [0.16, 0.01, 260] }, { A: [0.62, 0.16, 55], B: [0.16, 0.01, 40] }, { A: [0.2, 0.01, 140], B: [0.72, 0.16, 140] }
]
function dressFor(purpose, lch, r, strange, { H, blood, size = 1 }) {
  // A big body wears its display in the marks; the body itself stays closer to earth. Black keeps enough value to show form.
  const calm = 1 - smoothstep(1.5, 8, size) * 0.65
  const set = (k, v) => { const body = k === 'dorsal' || k === 'flank' || k === 'limb' || k === 'extremity'; lch[k] = [clamp(v[0], body ? 0.15 : 0.04, 0.95), Math.max(0, v[1] * (body ? calm : 1)), wrap(v[2])] }
  let A, B, C
  if (purpose === 'show') {
    const pool = SHOWS.filter(h => (h.strange ?? 0) <= strange + 0.05), total = pool.reduce((s, h) => s + h.w, 0)
    let x = r.next() * total, h = pool[0]
    for (const p of pool) { x -= p.w; if (x <= 0) { h = p; break } }
    const turn = r.bell() * (8 + strange * 60)
    if (h.split) { const h0 = r.range(0, 360); A = [0.42, 0.13, h0]; B = [0.6, 0.16, h0 + 150]; C = [0.7, 0.13, h0 + 210] }
    else { A = [h.A[0], h.A[1], h.A[2] + turn]; B = [h.B[0], h.B[1], h.B[2] + turn]; C = [h.C[0], h.C[1], h.C[2] + turn * 0.5] }
    if (h.iridescent) lch._sheen = 'iridescent'
    if (h.velvet) lch._sheen = 'velvet'
  } else if (purpose === 'warn' || purpose === 'mimic') {
    const w = r.pick(WARNS), k = purpose === 'mimic' ? 0.7 : 1
    A = [w.A[0], w.A[1] * k, w.A[2] + r.bell() * 6]; B = [w.B[0], w.B[1] * k, w.B[2] + r.bell() * 6]; C = [0.3, 0.02, A[2]]
  } else {
    // Glow: a dark body that lets a few living lights carry the colour.
    A = [0.16, 0.02, H]; B = [0.5, 0.06, lch.glow[2]]; C = [0.24, 0.02, H]
  }
  set('dorsal', A); set('flank', [A[0] + 0.05, A[1] * 0.95, A[2] + 6]); set('limb', [A[0] - 0.02, A[1] * 0.85, A[2]])
  set('extremity', [A[0] - 0.06, A[1] * 0.6, A[2]]); set('ventral', C); set('mark', B); set('mark2', [Math.max(C[0], 0.6), C[1], C[2]])
  set('accent', [B[0], Math.max(B[1], 0.12), B[2]]); set('socket', [Math.max(0.06, A[0] * 0.4), 0.01, A[2]])
  set('callus', [clamp(A[0] + 0.15), 0.012, A[2]]); set('dust', [(A[0] + 0.5) / 2, 0.02, 60])
  if (purpose === 'glow') set('mark', [0.78, 0.15, lch.glow[2]])
}

/** Just the roles of livingPalette, as hex numbers, for a genome's skin.palette. */
export const livingRoles = (life, opts) => livingPalette(life, opts).roles

/**
 * Complete a partial set of chosen colour roles by rule, from the roles the animal already has and its blood,
 * never from a generic scheme: membranes from flank and blood, calluses from the flank, sockets from the back,
 * pale marks from the belly, tips of hard parts from the hard parts, and so on. Chosen roles are kept.
 * partial: { role: hex }. opts: { planet, life, covering, seed }. Returns { role: hex } for every role in ROLES.
 */
export function completeRoles(partial = {}, opts = {}) {
  const have = {}
  for (const k in partial) if (ROLES.includes(k)) have[k] = toOklch(linear(partial[k]))
  if (!Object.keys(have).length) return livingRoles(opts.life ?? {}, opts)
  const blood = bloodHue(opts.planet), get = k => have[k]
  const pick = (...ks) => ks.map(get).find(Boolean)
  const back = pick('dorsal', 'flank', 'limb') ?? [0.35, 0.02, 60], side = pick('flank', 'dorsal') ?? back
  const out = { ...have }
  const set = (k, v) => { if (!out[k]) out[k] = v }
  set('dorsal', [side[0] - 0.07, side[1], side[2]])
  set('flank', [back[0] + 0.07, back[1] * 1.1, back[2]])
  set('ventral', [clamp(back[0] + 0.28, 0.56, 0.74), 0.024, 75])
  set('limb', [back[0] + 0.02, back[1] * 0.9, back[2]])
  set('extremity', [back[0] - 0.05, back[1] * 0.6, back[2]])
  set('mark', [clamp(back[0] - 0.1, 0.14, 0.4), back[1] * 1.4, wrap(back[2] + 12)])
  set('mark2', [clamp(out.ventral[0] - 0.06, 0.5, 0.7), 0.03, out.ventral[2]])
  set('accent', [0.55, 0.15, blood])
  set('inner', [0.42, 0.12, blood])
  set('socket', [Math.max(0.1, out.dorsal[0] * 0.45), 0.015, out.dorsal[2]])
  set('hard', [0.3, 0.02, 60])
  set('hardTip', [clamp(out.hard[0] + 0.4, 0.6, 0.85), 0.03, out.hard[2]])
  set('tooth', [0.84, 0.025, 85])
  set('iris', [0.5, 0.07, 75])
  set('sclera', [0.2, 0.015, out.dorsal[2]])
  set('glow', [0.82, 0.13, opts.planet?.glow ?? 60])
  set('dust', [(out.flank[0] + 0.5) / 2, 0.025, opts.planet?.soil ?? 65])
  set('callus', [clamp(out.flank[0] + 0.15), 0.012, out.flank[2]])
  set('gill', [0.44, 0.16, blood])
  if (!out.membrane) out.membrane = toOklch(mixLab(oklch(clamp(out.flank[0] * 0.9 + 0.05, 0.3, 0.55), out.flank[1] * 0.8, out.flank[2]), oklch(0.45, 0.1, blood), 0.15))
  govern(out, {})
  const roles = {}
  for (const k of ROLES) roles[k] = k in partial ? (typeof partial[k] === 'number' ? partial[k] : toHex(linear(partial[k]))) : toHex(oklch(...out[k]))
  return roles
}
