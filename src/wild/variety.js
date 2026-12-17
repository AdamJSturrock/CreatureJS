// Variety: so a hundred seeds look like a hundred species, not one animal in a hundred coats.
//
// The inventor decides how an animal lives; this file then decides which of life's many builds for that
// way of life it takes, and pushes it away from the middle, always for a reason:
//   recipe    a whole build from life (recipes/): hound or elephant, moon jelly or lion's mane
//   head      a head from the whole range: tiny, huge, round, flat-faced, wide, tall, long, tube, trunk...
//   extreme   one animal in three pushes one proportion far, and the rest of the body answers for it
//   posture   crouched, reared, hunched, neck up, head low, sitting, tail up or curled, S-necked
//   colour    a natural coat a home alone would not give, for a reason: white, black, rufous, tawny, slate,
//             two-tone, flushed bare skin. Vivid display colours are the skin's purposes (src/skin/palette.js)
//
//   vary(design, rng, wish)     before modules are chosen, so their fits see the new body
//   settle(design, rng)         after: the recipe's whole-body module and its settings, and the stars
//
// A seed's recipe is drawn from the seed itself, not from each judged candidate, so the judge chooses the
// best animal of one build and cannot drift every seed back to the same safe build. wish.recipe holds a
// recipe; wish.avoid lists recipes (or looks) not to draw, so a browser can keep the last few out.

import { Rng, hash } from '../core/rng.js'
import { clamp } from '../core/math.js'
import { oklch, toHex } from '../skin/color.js'
import { RECIPES, recipesFor, helpers } from './recipes/index.js'
import { MODULES, rollParams, fitOf } from './modules/index.js'
import './recipes/walkers.js'
import './recipes/others.js'
import './recipes/fish.js'
import './recipes/bells.js'

export { RECIPES, recipesFor }

const WALKERS = ['quadruped', 'biped', 'centaur', 'hexapod']
const base = seed => String(seed).split('#')[0]

/** Pick a key of { option: weight } with an Rng. */
function choose(r, w) {
  const list = Object.entries(w).filter(([, v]) => v > 0), total = list.reduce((s, [, v]) => s + v, 0)
  if (!list.length) return null
  let x = r.next() * total
  for (const [k, v] of list) if ((x -= v) <= 0) return k
  return list[list.length - 1][0]
}

/** The life a recipe's fits() reads. Pace is left out: the judged candidates of one seed differ in it. */
const lifeOf = d => ({ plan: d.plan, size: d.size, diet: d.diet, domain: d.domain, ...d.life })

/**
 * Choose a recipe for a design's life, or null when its plan has none.
 * @param {object} d  design
 * @param {object} r  Rng
 * @param {object} [wish]  { recipe, avoid: [ids] }
 */
export function pickRecipe(d, r, wish = {}) {
  if (wish.recipe && RECIPES.get(wish.recipe)?.plans.includes(d.plan)) return RECIPES.get(wish.recipe)
  const avoid = new Set(wish.avoid ?? []), L = lifeOf(d), w = {}
  // a wished body form (an upright bird, a snail) keeps only the recipes that grow that form
  const form = wish.form ?? null
  for (const x of recipesFor(d.plan)) if (!avoid.has(x.id) && !(form && x.form && x.form !== form)) w[x.id] = Math.max(0, +x.fits(L) || 0)
  // the life tilts the draw without deciding it: a good fit is favoured, but every build that fits at all
  // keeps a fair share, and every recipe of the plan a small one, so no life is held to one build
  const top = Math.max(0, ...Object.values(w))
  for (const k in w) w[k] = (w[k] > 0.05 ? w[k] ** 0.45 : w[k]) + top * 0.05
  // a wished form no recipe grows keeps the inventor's own body
  if (form && !Object.keys(w).length) return null
  const id = choose(r, w)
  return id ? RECIPES.get(id) : null
}

// --- heads -------------------------------------------------------------------------------------------

/** Head looks. Each edits design.head; depth and eyeSize are read by the head kit through plans.js face(). */
export const HEAD_LOOKS = {
  long: h => ({ muzzle: Math.max(h.muzzle ?? 1, 1.2) * 1.1, width: (h.width ?? 1) * 0.9, length: h.length * 1.12 }),
  narrow: h => ({ width: 0.68, muzzle: Math.max(h.muzzle ?? 1, 1.1) }),
  short: h => ({ muzzle: 0.62, length: h.length * 0.85 }),
  tiny: h => ({ length: h.length * 0.58 }),
  huge: h => ({ length: h.length * 1.5, width: (h.width ?? 1) * 1.1 }),
  round: h => ({ family: 'round', muzzle: 0.6, width: Math.max(h.width ?? 1, 1.05) }),
  flatFace: h => ({ family: 'flat', muzzle: 0.48, width: 1.2 }),
  wide: h => ({ width: 1.5, muzzle: Math.min(h.muzzle ?? 1, 0.85) }),
  tall: h => ({ depth: 1.35, width: (h.width ?? 1) * 0.9 }),
  trunk: h => ({ trunk: 1.1, family: ['grazer', 'dome', 'flat', 'round'].includes(h.family) ? h.family : 'grazer' }),
  casque: h => ({ family: 'casque' }),
  tube: h => ({ muzzle: 2, width: 0.55, length: h.length * 1.2, family: h.family === 'insect' ? 'grazer' : h.family }),
  hammer: h => ({ family: 'shovel', width: 2, muzzle: 0.55 }),
  none: h => ({ length: h.length * 0.38 })
}
// heads open to each plan when its recipe says nothing; whole bodies that grow their own head have none
const PLAN_HEADS = {
  quadruped: ['long', 'narrow', 'short', 'tiny', 'huge', 'round', 'flatFace', 'wide', 'tall', 'trunk', 'tube'],
  centaur: ['long', 'short', 'round', 'flatFace', 'wide', 'tall', 'casque'],
  biped: ['long', 'narrow', 'short', 'tiny', 'huge', 'casque', 'tall', 'wide'],
  hexapod: ['long', 'short', 'huge', 'wide', 'tall', 'hammer'],
  upright: ['long', 'short', 'round', 'flatFace', 'wide', 'tall', 'tiny', 'huge'],
  flier: ['long', 'short', 'tiny', 'round', 'casque', 'tube', 'flatFace'],
  swimmer: ['long', 'short', 'huge', 'wide', 'hammer', 'tall'],
  serpent: ['wide', 'narrow', 'huge', 'long', 'hammer']
}

function headLook(d, r, recipe) {
  // shelled heads are sized to their shell openings and stay as the shell grower makes them
  if (!d.head || ['bell', 'radial', 'shelled'].includes(d.plan) || d.head.family === 'insect' || d.head.family === 'turret') return
  const own = recipe?.heads, open = PLAN_HEADS[d.plan] ?? []
  // a recipe's own head stays most of the time; otherwise a look it allows, or any the plan allows
  const p = own ? 0.45 : 0.7
  if (!r.chance(p)) return
  const list = own && r.chance(0.75) ? own : open
  const look = r.pick(list)
  if (!look || !HEAD_LOOKS[look]) return
  Object.assign(d.head, HEAD_LOOKS[look](d.head))
  d.head.look = look
  if (look === 'trunk' && !d.why.trunk) d.why.trunk = 'a long trunk reaches food and water without bending its neck'
}

// --- extremes ------------------------------------------------------------------------------------------

/** Push one proportion far; the rest of the body answers for it. Each returns a reason. */
export const EXTREMES = {
  neck(d) {
    d.neck.length = clamp(d.neck.length * 1.9, 0.7, 1.35); d.neck.rise = clamp(Math.max(d.neck.rise, 0.95), 0.1, 1.25); d.neck.thick = clamp((d.neck.thick ?? 1) * 0.85, 0.7, 1.3)
    d.head.length *= 0.85
    if (d.legLength) d.legLength = clamp(d.legLength * 1.12, 0.3, 1.5)
    if (d.torso) d.torso.slope = clamp((d.torso.slope ?? 0.04) + 0.12, -0.2, 0.35)
    return 'a very long neck reaches what others cannot; high shoulders carry it'
  },
  legs(d) {
    if (d.plan === 'upright') { d.body.legs = clamp(d.body.legs * 1.35, 0.6, 1.6); d.body.arms = clamp(d.body.arms * 1.1, 0.5, 1.7); return 'very long legs carry it over tall grass' }
    d.legLength = clamp(d.legLength * 1.45, 0.3, d.plan === 'biped' ? 2.1 : 1.55)
    for (const l of d.limbs ?? []) if (l.job === 'leg') l.thick = clamp((l.thick ?? 1) * 1.08, 0.6, 1.6)
    d.neck.length = clamp(d.neck.length * 1.3, 0.15, 1.3)
    if (d.tail) d.tail.length *= 0.8
    if (d.torso) d.torso.depth = clamp((d.torso.depth ?? 0.46) * 0.92, 0.3, 0.6)
    return 'stilt legs lift it high; a longer neck brings its mouth back to the ground'
  },
  body(d) {
    if (d.plan === 'serpent') { d.body.length = clamp(d.body.length * 1.3, 6, 15); d.body.girth *= 0.9; return 'an extremely long thin body' }
    d.torso.length = clamp((d.torso.length ?? 1) * 1.5, 1, 1.8)
    d.legLength = clamp(d.legLength * 0.72, 0.25, 1.4)
    if (d.tail) d.tail.length *= 1.15
    d.neck.length = clamp(d.neck.length * 0.8, 0.15, 1.3)
    return 'a long low body on short legs slips through cover'
  },
  head(d) {
    d.head.length *= 1.45; d.head.width = clamp((d.head.width ?? 1) * 1.1, 0.5, 2)
    if (d.neck) { d.neck.thick = clamp((d.neck.thick ?? 1) * 1.25, 0.6, 1.5); d.neck.length = clamp(d.neck.length * 0.8, 0.15, 1.3) }
    for (const l of d.limbs ?? []) if (l.at === 'fore' && l.job === 'leg') l.thick = clamp((l.thick ?? 1) * 1.12, 0.6, 1.6)
    if (d.plan === 'serpent') d.body.girth *= 1.08
    return 'a huge head for its body, on a thick short neck and heavy shoulders'
  },
  tail(d) {
    if (!d.tail) return null
    d.tail.length = clamp(d.tail.length * 1.8, 0.3, 2.6); d.tail.thick = clamp((d.tail.thick ?? 1) * 1.2, 0.3, 1.8)
    if (d.torso) d.torso.hips = clamp((d.torso.hips ?? 1) * 1.1, 0.6, 1.3)
    return 'a tail far longer than its body: balance, a whip and a prop'
  },
  belly(d) {
    if (!d.torso) return null
    Object.assign(d.torso, { belly: 0.9, sag: 0.5, depth: clamp((d.torso.depth ?? 0.46) + 0.08, 0.3, 0.65), breadth: clamp((d.torso.breadth ?? 1) * 1.15, 0.6, 1.8), tuck: 0.05 })
    d.legLength = clamp(d.legLength * 0.85, 0.25, 1.4)
    for (const l of d.limbs ?? []) if (l.job === 'leg') l.thick = clamp((l.thick ?? 1) * 1.15, 0.6, 1.6)
    return 'a great gut for slow food, slung between sturdy legs'
  },
  eyes(d) {
    if (!d.head) return null
    d.head.eyeSize = 1.6; d.head.width = clamp((d.head.width ?? 1) * 1.08, 0.5, 2)
    return 'huge eyes gather what little light there is'
  },
  ears(d) {
    // one pair: great flat fans on a big animal, tall leaves on a small one
    d.star = 'leaf-ears'; d.starShape = d.size > 1.5 ? 'lop' : d.size > 0.4 ? 'fennec' : 'hare'
    return d.size > 1.5 ? 'enormous flat ears fan away the heat' : 'enormous ears catch every sound and shed heat'
  },
  arms(d) {
    if (d.plan !== 'upright') return null
    d.body.arms = clamp(d.body.arms * 1.3, 0.5, 1.7); d.body.shoulders = clamp(d.body.shoulders * 1.1, 0.9, 1.65)
    return 'arms longer than its legs, on broad shoulders'
  }
}
const PLAN_EXTREMES = {
  quadruped: ['neck', 'legs', 'body', 'head', 'tail', 'belly', 'eyes', 'ears'],
  centaur: ['neck', 'legs', 'head', 'tail'], biped: ['neck', 'legs', 'head', 'tail', 'eyes'], hexapod: ['legs', 'head', 'tail'],
  upright: ['legs', 'arms', 'head', 'eyes'], serpent: ['body', 'head'], flier: ['tail', 'eyes', 'head']
}

function extreme(d, r, recipe) {
  // a third of all animals: the plans without extremes (bells, crawlers, swimmers) are made up for here
  if (!r.chance(0.45)) return
  // a whole body grown by a module reads only some of these: keep to the ones that show
  const own = recipe?.extremes, open = PLAN_EXTREMES[d.plan]
  if (!open) return
  const list = (own && r.chance(0.7) ? own : open).filter(k => open.includes(k))
  const k = r.pick(list.length ? list : open), why = EXTREMES[k]?.(d)
  if (why) { d.extreme = k; d.why.extreme = why }
}

// --- posture ---------------------------------------------------------------------------------------------

/** Ways to stand. Each edits the design's neck, trunk, legs and tail. */
export const POSES = {
  level: () => {},
  crouched: d => { d.crouch = clamp(Math.max(d.crouch ?? 0, 0.7), 0, 1); d.neck.rise = clamp(d.neck.rise - 0.2, 0.1, 1.3) },
  reared: d => { if (d.torso) d.torso.slope = clamp((d.torso.slope ?? 0.04) + 0.2, -0.2, 0.35); d.neck.rise = clamp(d.neck.rise + 0.25, 0.1, 1.3) },
  hunched: d => { if (d.torso) Object.assign(d.torso, { arch: 0.18, hump: clamp((d.torso.hump ?? 0) + 0.35, 0, 1) }); d.neck.rise = clamp(d.neck.rise * 0.5, 0.1, 1.3); d.neck.droop = 0.7 },
  neckUp: d => { d.neck.rise = clamp(Math.max(d.neck.rise, 1.15), 0.1, 1.3); d.neck.curve = 0.1 },
  headLow: d => { d.neck.rise = 0.12; d.neck.droop = 0.9 },
  sitting: d => { if (d.torso) d.torso.slope = clamp(Math.max(d.torso.slope ?? 0, 0.22), -0.2, 0.35); d.crouch = clamp(Math.max(d.crouch ?? 0, 0.75), 0, 1) },
  tailUp: d => { if (d.tail) Object.assign(d.tail, { droop: -0.3, lift: 1.1 }) },
  tailCurl: d => { if (d.tail) Object.assign(d.tail, { curl: 1.7, lift: 0.6 }) },
  sNeck: d => { d.neck.curve = 1; d.neck.rise = clamp(Math.max(d.neck.rise, 0.9), 0.1, 1.3) }
}
const PLAN_POSES = { quadruped: Object.keys(POSES), centaur: ['level', 'neckUp', 'headLow', 'tailUp', 'tailCurl'], biped: ['level', 'crouched', 'neckUp', 'headLow', 'sNeck', 'tailUp'], hexapod: ['level', 'headLow', 'reared', 'tailUp'] }

function posture(d, r, recipe) {
  if (!d.neck || !PLAN_POSES[d.plan] && !recipe?.poses) return
  const list = recipe?.poses && r.chance(0.65) ? recipe.poses : PLAN_POSES[d.plan] ?? recipe.poses
  const k = r.pick(list)
  if (!POSES[k]) return
  POSES[k](d)
  // a tail may also be carried differently, whatever the stance
  if (d.tail && d.plan !== 'swimmer' && r.chance(0.25)) POSES[r.pick(['tailUp', 'tailCurl'])](d)
  d.pose = k
}

// --- colour ------------------------------------------------------------------------------------------------

const hx = (L, C, H) => toHex(oklch(clamp(L, 0.05, 0.97), Math.max(0, C), ((H % 360) + 360) % 360))

/**
 * Colour roles for a look: a ground (back, flank, belly, limbs, feet) from L, C and hue, marks and an accent.
 * o: { L, C, H, belly (lightness of the belly), mark: [L, C, H], mark2, accent, membrane }
 */
function roles(o) {
  const { L, C, H } = o, out = {}
  out.dorsal = hx(L, C, H)
  out.flank = hx(L + 0.05, C * 1.05, H + 4)
  out.ventral = hx(o.belly ?? clamp(L + 0.25, 0.5, 0.9), o.bellyC ?? Math.min(C, 0.03), o.bellyH ?? H)
  out.limb = hx(L + 0.02, C * 0.95, H)
  out.extremity = hx(L - 0.06, C * 0.7, H - 6)
  if (o.mark) out.mark = hx(...o.mark)
  out.mark2 = hx(...(o.mark2 ?? o.mark ?? [clamp(L - 0.12, 0.1, 0.9), C, H + 10]))
  if (o.accent) out.accent = hx(...o.accent)
  if (o.membrane) out.membrane = hx(...o.membrane)
  if (o.glow) out.glow = hx(...o.glow)
  return out
}

/**
 * Natural coats a home alone would not give, each for a reason. odds(d) says how likely the life makes it;
 * make(d, r) returns role colours (they still pass the skin's governor) and a pattern. Vivid colours for
 * display, warning, mimicry and light are the skin's purposes (src/skin/palette.js) and are left to it.
 */
export const LOOKS = {
  blood: {
    odds: d => ['slick', 'gel'].includes(d.skin?.covering) ? 0.35 : 0.03,
    why: 'thin bare skin flushed with its blood',
    make(d, r) {
      const H = r.pick([20, 15, 350, 30])
      return { roles: roles({ L: r.range(0.52, 0.6), C: 0.07, H, belly: 0.78, bellyC: 0.04, mark: [0.36, 0.07, H - 8] }), pattern: r.pick(['veins', 'marbling', 'none']) }
    }
  },
  white: {
    odds: d => (['tundra', 'cave'].includes(d.life?.home) ? 0.9 : 0.04) * (d.domain === 'sea' ? 0.5 : 1),
    why: d => d.life?.home === 'cave' ? 'pale as bone: nothing in the dark needs colour' : 'white against the snow',
    make(d, r) {
      const H = r.pick([80, 60, 220])
      return { roles: roles({ L: 0.66, C: 0.012, H, belly: 0.9, mark: [0.45, 0.02, H] }), pattern: r.pick(['none', 'speckle', 'socks']) }
    }
  },
  black: {
    odds: d => ['volcanic', 'forest', 'jungle', 'abyss', 'steppe'].includes(d.life?.home) ? 0.25 : 0.06,
    why: d => d.life?.home === 'volcanic' ? 'black as the lava rock it lives on' : 'black: it hunts and hides in shadow',
    make(d, r) {
      const H = r.pick([260, 30, 140])
      return { roles: roles({ L: 0.17, C: 0.012, H, belly: r.range(0.3, 0.36), mark: [0.3, 0.02, H] }), pattern: r.pick(['none', 'mask', 'speckle']) }
    }
  },
  rufous: {
    odds: d => ['forest', 'canyon', 'savanna', 'steppe', 'desert'].includes(d.life?.home) && ['fur', 'feather', 'hide'].includes(d.skin?.covering) ? 0.45 : 0.06,
    why: 'a red-brown coat that grey-sighted hunters cannot tell from the leaves',
    make(d, r) {
      const H = r.range(40, 56)
      return { roles: roles({ L: r.range(0.46, 0.54), C: 0.07, H, belly: r.range(0.84, 0.9), mark: [r.range(0.2, 0.26), 0.03, H - 10], mark2: [0.9, 0.01, 85] }), pattern: r.pick(['socks', 'mask', 'bellyLine', 'none']) }
    }
  },
  twotone: {
    odds: () => 0.2,
    why: 'a bold two-tone coat breaks up its outline',
    make(d, r) {
      const H = r.pick([60, 30, 250, 100, 0]), dark = r.range(0.18, 0.24), pale = r.range(0.8, 0.88)
      return { roles: roles({ L: dark, C: 0.02, H, belly: pale, bellyC: 0.015, mark: [dark, 0.02, H], mark2: [pale, 0.015, H] }), pattern: r.pick(['saddle', 'bellyLine', 'bands', 'socks']) }
    }
  },
  tawny: {
    odds: d => ['savanna', 'desert', 'steppe', 'canyon'].includes(d.life?.home) ? 0.45 : 0.08,
    why: 'a sandy coat the colour of dry grass',
    make(d, r) {
      const H = r.range(68, 82)
      return { roles: roles({ L: r.range(0.56, 0.64), C: 0.065, H, belly: 0.86, mark: [r.range(0.3, 0.38), 0.05, H - 15] }), pattern: r.pick(['spots', 'rosettes', 'stripes', 'speckle', 'none']) }
    }
  },
  pied: {
    odds: d => d.life?.social === 'herd' ? 0.3 : 0.06,
    why: 'a pied coat of dark patches on pale, each animal marked its own way, so the herd knows its own',
    make(d, r) {
      const H = r.pick([60, 40, 250]), dark = r.range(0.18, 0.26)
      return { roles: roles({ L: 0.62, C: 0.015, H, belly: 0.86, mark: [dark, 0.02, H], mark2: [dark, 0.02, H] }), pattern: r.pick(['spots', 'saddle', 'marbling']) }
    }
  },
  slate: {
    odds: d => ['tundra', 'steppe', 'ocean', 'sky', 'canyon'].includes(d.life?.home) ? 0.35 : 0.08,
    why: 'a cool grey coat the colour of stone and shadow',
    make(d, r) {
      const H = r.range(230, 260)
      return { roles: roles({ L: r.range(0.36, 0.46), C: 0.02, H, belly: 0.78, mark: [0.22, 0.02, H], mark2: [0.84, 0.01, 85] }), pattern: r.pick(['speckle', 'stripes', 'mask', 'none']) }
    }
  }
}
// how many in a hundred take any look at all; the rest keep the colours their home and purpose give them
const LOOK_SHARE = 0.4

function colour(d, r, wish) {
  if (!d.skin || d.life?.defend === 'warning') return
  if (!r.chance(LOOK_SHARE) && !wish.look) return
  const avoid = new Set(wish.avoid ?? []), w = {}
  for (const [k, v] of Object.entries(LOOKS)) if (!avoid.has(k)) w[k] = v.odds(d)
  const k = wish.look && LOOKS[wish.look] ? wish.look : choose(r, w)
  if (!k) return
  const L = LOOKS[k], got = L.make(d, r.fork(k))
  // the coat is kept apart from a person's palette edits, and only while the animal keeps its home
  d.skin = { ...d.skin, look: k, coat: { home: d.life?.home, roles: got.roles } }
  if (got.pattern) d.skin.pattern = got.pattern
  d.why.colour = typeof L.why === 'function' ? L.why(d) : L.why
}

// --- stars ---------------------------------------------------------------------------------------------------

/**
 * Shapes for each star module: at least four distinct presets inside its settings, so the same star does
 * not come back looking the same. A preset fills only the settings it names; the rest stay rolled.
 */
export const STAR_SHAPES = {
  'leaf-ears': {
    hare: { length: 3, width: 0.25, pairs: 1, lift: 0.45, splay: 0.25, curl: 0.15 },
    fennec: { length: 2.4, width: 0.36, pairs: 1, lift: 0.35, splay: 0.55, curl: 0.2 },
    lop: { length: 3.2, width: 0.3, pairs: 1, lift: -0.15, splay: 0.35, curl: 0.5 },
    double: { length: 1.8, width: 0.34, pairs: 2, lift: 0.2, splay: 0.5, curl: 0.35 },
    round: { length: 1.6, width: 0.36, pairs: 1, lift: 0.1, splay: 0.55, curl: 0.15 }
  },
  'blade-crest': {
    sabre: { length: 2.2, sweep: 1.3, rake: 0.3, blade: 0.24 },
    axe: { length: 1.4, sweep: 0.8, rake: -0.15, blade: 0.34 },
    fin: { length: 1.8, sweep: 1, rake: 0.1, blade: 0.28, ridges: 14 },
    hook: { length: 1.6, sweep: 1.3, rake: -0.1, blade: 0.3, ridges: 8 }
  },
  'gill-plumes': {
    ferns: { count: 3, length: 1.45, spread: 0.75, back: 0.8 },
    ruff: { count: 6, length: 0.75, spread: 1.15, back: 0.35 },
    fan: { count: 5, length: 1.1, spread: 1.15, back: 0.5 },
    horns: { count: 4, length: 1.3, spread: 0.8, back: 0.35 }
  },
  lures: {
    rod: { count: 4, length: 0.45, from: 0.9 },
    row: { count: 9, length: 0.25, from: 0.55 },
    crown: { count: 6, length: 0.35, from: 0.9 },
    spaced: { count: 5, length: 0.3, from: 0.7 }
  },
  'feather-mane': {
    ruff: { length: 0.7, spread: 1.05, density: 1.3, lift: 0.7 },
    cape: { length: 1.4, spread: 1.05, density: 1, lift: 0.35 },
    ridge: { length: 1, spread: 0.7, density: 0.8, lift: 0.6 },
    shag: { length: 1.2, spread: 0.9, density: 1.3, lift: 0.4 }
  },
  drapes: {
    jowls: { cheeks: 4, throat: 0, length: 0.7, depth: 1.3 },
    wattles: { cheeks: 2, throat: 5, length: 1.4, depth: 0.7 },
    beard: { cheeks: 2, throat: 3, length: 1.2, depth: 1 },
    dewlap: { cheeks: 3, throat: 1, length: 1.4, depth: 1.3 }
  },
  'fin-curtains': {
    sail: { height: 1.3, lower: 0, pleats: 0.7 },
    skirt: { height: 0.8, lower: 1, pleats: 1.4 },
    ribbon: { height: 1, lower: 0.5, pleats: 1 },
    frill: { height: 0.7, lower: 0.3, pleats: 1.4 }
  },
  'seed-tail': {
    puff: { size: 0.6, spread: 6.2, density: 1.3, glow: 0 },
    plume: { size: 1.3, spread: 3.2, density: 0.8, glow: 0.2 },
    lantern: { size: 0.9, spread: 5, density: 1, glow: 1 },
    brush: { size: 1, spread: 3.6, density: 1.3, glow: 0 }
  }
}
// The stars seen most often keep their place only this often; otherwise another loud piece that fits the
// animal takes it, or the body's own ornaments stay its feature. Measured on 300 fresh animals.
const STAR_KEEP = { 'leaf-ears': 0.5, lures: 0.5, 'gill-plumes': 0.65, drapes: 0.7, 'fin-curtains': 0.7 }

function stars(d, mods, r) {
  const i = mods.findIndex(u => u.hero)
  if (i >= 0 && STAR_KEEP[mods[i].id] !== undefined && !r.chance(STAR_KEEP[mods[i].id])) {
    const gone = mods.splice(i, 1)[0], seen = { ...d, modules: mods }
    const alt = [...MODULES.values()].filter(m => ['armour', 'crest', 'organ'].includes(m.slot) && m.id !== gone.id && STAR_KEEP[m.id] === undefined && !mods.some(u => u.id === m.id))
      .map(m => [m, fitOf(m, seen)]).filter(([m, f]) => f >= 0.5 && !clash(m, mods))
    if (alt.length) { const [m] = r.pick(alt); mods.push({ slot: m.slot, id: m.id, params: rollParams(m, r.fork('alt')), hero: true }) }
  }
  for (const u of mods) {
    const shapes = STAR_SHAPES[u.id]
    if (!shapes) continue
    const k = r.pick(Object.keys(shapes))
    u.params = rollParams(MODULES.get(u.id), r.fork(u.id), shapes[k])
    u.shape = k
  }
}
const clash = (m, mods) => mods.some(u => { const o = MODULES.get(u.id); return o && ((m.excludes ?? []).some(x => x === o.id || o.tags.includes(x)) || (o.excludes ?? []).some(x => x === m.id || m.tags.includes(x))) })

// --- the two hooks ---------------------------------------------------------------------------------------------

// A recipe may change the form of a flier or a shelled animal: its limbs and covering follow.
function normalise(d) {
  if (d.plan === 'flier' && d.body?.form) {
    const thick = d.limbs?.find(l => l.at === 'hind')?.thick ?? 0.8, span = d.body.span ?? 1.6
    if (d.body.form === 'glider') { d.legs = 4; return }
    d.legs = 2
    d.limbs = [{ job: 'leg', type: 'digitigrade', at: 'hind', thick }, { job: 'fly', type: 'wing', at: 'fore', thick: 1, reach: span }]
    if (d.body.form === 'tandem') d.limbs.push({ job: 'fly', type: 'wing', at: 0.3, thick: 0.85, reach: span * 0.8 })
  }
  if (d.plan === 'shelled') {
    if (d.body.form === 'snail') { d.legs = 0; d.skin = { ...d.skin, covering: 'slick' }; d.head.family = 'flat' }
    else { d.legs = 4; if (d.head) d.head.stalks = false; if (d.skin?.covering === 'slick') d.skin = { ...d.skin, covering: 'plate' } }
  }
  if (d.plan === 'swimmer' && d.body?.form && d.tail) {
    const f = d.body.form, t = d.tail
    d.tail = { ...t, type: f === 'fluke' ? 'fluke' : f === 'eel' ? 'paddle' : f === 'ray' ? 'whip' : ['paddle', 'rudder'].includes(t.type) ? t.type : 'rudder' }
  }
}

/**
 * Before modules are chosen: the recipe, head, extreme, posture and colour of a fresh design.
 * @param {object} d  the design (changed in place)
 * @param {object} r  an Rng forked for this
 * @param {object} [wish]  { recipe, avoid, look }
 * @returns {object} d
 */
export function vary(d, r, wish = {}) {
  const pick = new Rng(hash('variety/' + base(d.seed))), recipe = pickRecipe(d, pick, wish)
  if (recipe) {
    recipe.build(d, r.fork('recipe'), helpers(d, r.fork('recipe/k')))
    d.recipe = recipe.id
    if (recipe.about) d.why.body = recipe.about
  }
  normalise(d)
  // the animal's hero stays its hero: a long neck, a big head or a long tail survives the recipe
  if (d.hero === 'neck' && d.neck && WALKERS.includes(d.plan)) d.neck.length = Math.max(d.neck.length, 0.9)
  if (d.hero === 'head' && d.head) d.head.length *= 1.25
  if (d.hero === 'tail' && d.tail) d.tail.length = Math.max(d.tail.length, 1.3)
  headLook(d, r.fork('head'), recipe)
  extreme(d, r.fork('extreme'), recipe)
  posture(d, r.fork('pose'), recipe)
  colour(d, r.fork('colour'), wish)
  return d
}

/**
 * After modules are chosen: the recipe's whole-body module and its settings; a star the extreme asked for.
 * @param {object} d  the design (changed in place)
 * @param {object} r  an Rng forked for this
 */
export function settle(d, r) {
  const recipe = RECIPES.get(d.recipe), mods = d.modules ?? []
  if (recipe?.whole) {
    const at = mods.findIndex(u => u.slot === 'whole'), m = MODULES.get(recipe.whole)
    if (recipe.whole === 'plan') { if (at >= 0) mods.splice(at, 1) }
    else if (m) {
      const use = { slot: 'whole', id: m.id, params: rollParams(m, r.fork('whole'), recipe.params?.(r.fork('given')) ?? {}) }
      if (at >= 0) mods[at] = use
      // pieces chosen for the old body that the new one refuses go
      for (let i = mods.length - 1; i >= 0; i--) if (mods[i] !== use && MODULES.get(mods[i].id) && clash(MODULES.get(mods[i].id), [use])) mods.splice(i, 1)
      if (at < 0) {
        // a whole body brings its own trunk, limbs, neck, head and tail: modules for those go
        const fills = new Set(m.fills ?? [])
        for (let i = mods.length - 1; i >= 0; i--) if (fills.has(mods[i].slot)) mods.splice(i, 1)
        mods.unshift(use)
      }
    }
  }
  stars(d, mods, r.fork('stars'))
  if (d.star && MODULES.has(d.star)) {
    // the extreme's star at its largest, in the shape the extreme asked for
    const m = MODULES.get(d.star), big = Object.fromEntries(Object.entries(m.params).filter(([, v]) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)).map(([k, v]) => [k, v[1]]))
    const given = { ...big, ...STAR_SHAPES[m.id]?.[d.starShape], length: big.length }
    for (let i = mods.length - 1; i >= 0; i--) if (mods[i].hero || mods[i].id === m.id) { if (mods[i].id === m.id) mods.splice(i, 1); else delete mods[i].hero }
    mods.push({ slot: m.slot, id: m.id, params: rollParams(m, r.fork('star'), given), hero: true, shape: d.starShape })
  }
  delete d.star; delete d.starShape
  d.modules = mods
  return d
}
