// Invents animals nobody has designed. It does not roll dice for each part: it first decides how
// the animal lives (where, how big, what it eats, how it hunts, hides and senses), and the body
// follows from that. The result is a design: small JSON that says which body plan and modules to
// grow and how, with the reason for each visible choice in `why`. A person or a tool can edit it,
// and wild.js grows it.

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'
import { pickModule, rollParams, modulesFor, fitOf, MODULES } from './modules/index.js'
import { uprightBody } from './upright.js'
import { shellBody } from './shell.js'
import { vary, settle } from './variety.js'
import './modules/all.js'

/** Pick a key of { option: weight }. */
export function choose(r, weights) {
  const list = Object.entries(weights).filter(([, w]) => w > 0), total = list.reduce((s, [, w]) => s + w, 0)
  let x = r.next() * total
  for (const [k, w] of list) if ((x -= w) <= 0) return k
  return list[list.length - 1][0]
}
const span = (r, a, b) => a * Math.exp(Math.log(b / a) * r.next())

const TWIN_HEADS = false

/** The design format this inventor writes. */
export const DESIGN_VERSION = 1

/**
 * Homes. heat and light run 0 to 1, open is how far an animal can see across it. schemes are palette
 * names (src/skin/palette.js) that suit the place.
 */
export const HOMES = {
  forest: { domains: { land: 1, air: 0.35, burrow: 0.15 }, schemes: ['forest', 'lichen', 'jungle'], heat: 0.5, light: 0.45, open: 0.2, about: 'closed forest' },
  jungle: { domains: { land: 1, marsh: 0.45, air: 0.45 }, schemes: ['jungle', 'warning', 'fungal'], heat: 0.85, light: 0.4, open: 0.1, about: 'hot jungle' },
  savanna: { domains: { land: 1, air: 0.3, burrow: 0.2 }, schemes: ['savanna', 'ochre', 'bone'], heat: 0.75, light: 0.9, open: 1, about: 'open grassland' },
  desert: { domains: { land: 1, burrow: 0.6, air: 0.15 }, schemes: ['desert', 'canyon', 'bone'], heat: 1, light: 1, open: 1, about: 'desert' },
  canyon: { domains: { land: 1, air: 0.5, burrow: 0.3 }, schemes: ['canyon', 'rust', 'ochre'], heat: 0.7, light: 0.8, open: 0.6, about: 'red canyons' },
  steppe: { domains: { land: 1, air: 0.3, burrow: 0.2 }, schemes: ['dusk', 'ash', 'slate'], heat: 0.35, light: 0.2, open: 1, about: 'twilight steppe under a dim star' },
  tundra: { domains: { land: 1, burrow: 0.35, sea: 0.15 }, schemes: ['tundra', 'glacier', 'slate'], heat: 0.05, light: 0.6, open: 0.9, about: 'frozen tundra' },
  volcanic: { domains: { land: 1, burrow: 0.4, air: 0.2 }, schemes: ['volcanic', 'ash', 'rust'], heat: 0.9, light: 0.35, open: 0.7, about: 'ash fields round live volcanoes' },
  marsh: { domains: { marsh: 1, land: 0.3, air: 0.3 }, schemes: ['marsh', 'lichen', 'fungal'], heat: 0.6, light: 0.5, open: 0.4, about: 'silt marsh' },
  cave: { domains: { land: 0.8, burrow: 0.6, sea: 0.15 }, schemes: ['fungal', 'bone', 'slate'], heat: 0.4, light: 0, open: 0.2, about: 'lightless caves' },
  reef: { domains: { sea: 1 }, schemes: ['reef', 'warning', 'pelagic'], heat: 0.8, light: 0.8, open: 0.5, about: 'warm reef' },
  ocean: { domains: { sea: 1, air: 0.25 }, schemes: ['pelagic', 'slate', 'dusk'], heat: 0.5, light: 0.6, open: 1, about: 'open ocean' },
  abyss: { domains: { sea: 1 }, schemes: ['abyss', 'oilslick', 'dusk'], heat: 0.2, light: 0, open: 1, about: 'the deep' },
  sky: { domains: { air: 1 }, schemes: ['dusk', 'pelagic', 'glacier'], heat: 0.4, light: 0.9, open: 1, about: 'open sky' }
}

const DOMAIN_ODDS = { land: 0.56, sea: 0.15, air: 0.12, marsh: 0.1, burrow: 0.07 }

/** Body plans, and what kind of life each suits. */
export const PLANS = ['quadruped', 'biped', 'upright', 'shelled', 'hexapod', 'octopod', 'centaur', 'serpent', 'segmented', 'swimmer', 'flier', 'radial', 'bell']
const PLAN_ODDS = {
  land: { quadruped: 0.36, biped: 0.12, upright: 0.08, shelled: 0.05, hexapod: 0.13, centaur: 0.05, serpent: 0.08, segmented: 0.06, octopod: 0.06, radial: 0.03 },
  marsh: { quadruped: 0.36, serpent: 0.2, swimmer: 0.12, hexapod: 0.1, radial: 0.1, segmented: 0.06, centaur: 0.04, upright: 0.04, shelled: 0.07 },
  sea: { swimmer: 0.6, bell: 0.14, radial: 0.14, serpent: 0.12 },
  air: { flier: 0.82, bell: 0.18 },
  burrow: { serpent: 0.38, quadruped: 0.36, segmented: 0.26 }
}
// Body length in metres, low and high, by plan.
const SIZES = {
  quadruped: [0.15, 30], biped: [0.3, 9], upright: [0.35, 3.2], shelled: [0.05, 2.5], hexapod: [0.05, 9], octopod: [0.03, 2.5], centaur: [0.8, 6], serpent: [0.4, 18],
  segmented: [0.05, 4], swimmer: [0.4, 50], flier: [0.12, 9], radial: [0.15, 6], bell: [0.2, 24]
}

/**
 * How the animal lives. Every later choice reads this.
 * @param {object} r  an Rng
 * @param {object} wish  fields to hold fixed
 */
export function life(r, wish = {}) {
  const f = k => r.fork(k)
  // where it lives first, then the place: most animals walk
  // a wished plan lives only where that plan can
  const can = wish.plan ? Object.fromEntries(Object.entries(DOMAIN_ODDS).map(([k, v]) => [k, PLAN_ODDS[k]?.[wish.plan] ? v * PLAN_ODDS[k][wish.plan] : 0])) : DOMAIN_ODDS
  const domain = wish.domain ?? (wish.home ? choose(f('domain'), HOMES[wish.home].domains) : choose(f('domain'), can))
  const homeOdds = {}
  for (const [k, h] of Object.entries(HOMES)) homeOdds[k] = h.domains[domain] ?? 0
  const home = wish.home ?? choose(f('home'), homeOdds), H = HOMES[home] ?? HOMES.forest
  const plan = wish.plan ?? choose(f('plan'), PLAN_ODDS[domain] ?? PLAN_ODDS.land)
  const [lo, hi] = SIZES[plan] ?? [0.2, 10]
  let size = wish.size ?? span(f('size'), lo, hi)
  if (wish.size === undefined && domain === 'burrow') size = Math.min(size, 4)
  if (wish.size === undefined && H.heat < 0.15 && plan !== 'swimmer') size *= 1.25
  const big = size > 6, small = size < 0.5
  const filterer = (domain === 'sea' && big) || plan === 'bell'
  const diet = wish.diet ?? choose(f('diet'), filterer ? { filter: 0.7, meat: 0.2, plant: 0.1 }
    : domain === 'sea' ? { meat: 0.6, filter: 0.15, omni: 0.15, plant: 0.1 }
    : big ? { plant: 0.7, meat: 0.18, omni: 0.12 }
    : small ? { insect: 0.38, plant: 0.25, omni: 0.25, meat: 0.12 }
    : { meat: 0.38, plant: 0.36, omni: 0.2, carrion: 0.06 })
  const hunt = wish.hunt ?? choose(f('hunt'), {
    plant: { graze: H.open, browse: 1 - H.open * 0.6, dig: domain === 'burrow' ? 1.2 : 0.15 },
    meat: { chase: H.open * (big ? 0.4 : 1), ambush: 0.8 + (1 - H.light) * 0.4, stalk: 0.6, strike: plan === 'serpent' ? 1.2 : 0.3, snare: plan === 'radial' || plan === 'bell' ? 1.5 : 0 },
    omni: { forage: 1, dig: 0.4, browse: 0.3 },
    insect: { probe: 0.7, snap: 0.8, dig: 0.4 },
    filter: { filter: 1 },
    carrion: { scavenge: 1 }
  }[diet])
  const predator = diet === 'meat'
  const defend = wish.defend ?? choose(f('defend'), {
    flee: predator ? 0.2 : H.open * 1.2, armour: big || plan === 'hexapod' ? 0.8 : 0.35, spines: 0.45, size: big ? 1 : 0,
    camouflage: 0.5 + (1 - H.open) * 0.6, warning: small ? 0.6 : 0.25, bluff: 0.35, burrow: domain === 'burrow' ? 1.2 : 0
  })
  const dark = H.light < 0.15
  const sense = wish.sense ?? choose(f('sense'), {
    sight: dark ? 0.15 : 1.1 + (predator ? 0.4 : 0), smell: 0.6, hearing: (1 - H.light) * 0.8 + 0.2, touch: dark ? 1.2 : 0.25,
    heat: predator && !small ? 0.35 : 0, electric: domain === 'sea' ? 0.5 : domain === 'marsh' ? 0.3 : 0
  })
  const social = wish.social ?? choose(f('social'), {
    solitary: predator ? 1 : 0.5, pair: 0.4, herd: diet === 'plant' && !small ? 1.2 : 0.1, pack: predator && !big ? 0.6 : 0,
    swarm: small && plan !== 'quadruped' ? 0.7 : 0, school: domain === 'sea' ? 0.8 : 0
  })
  const active = wish.active ?? (dark ? 'always' : choose(f('active'), { day: H.light, night: 0.5 + (sense === 'hearing' || sense === 'smell' ? 0.4 : 0), dusk: 0.35 }))
  return { home, domain, plan, size, diet, hunt, defend, sense, social, active }
}

/**
 * Invent an animal.
 * @param {number|string} seed
 * @param {object} wish  any of { home, domain, plan, size, diet, hunt, defend, sense, social, active, legs, pace,
 *   covering, hero } to hold fixed
 * @param {object} [o]  { modules = true } false skips choosing modules (shape statistics only)
 * @returns {object} design
 */
export function invent(seed, wish = {}, { modules = true } = {}) {
  const r = new Rng(hash('wild/' + seed)), f = k => r.fork(k)
  const L = life(r.fork('life'), wish), why = {}
  const { home, domain, plan, size, diet, hunt, defend, sense, social } = L
  const H = HOMES[home], big = size > 6, small = size < 0.5, cold = H.heat < 0.2, hot = H.heat > 0.8, dark = H.light < 0.15
  why.home = `lives in ${H.about}`

  // How it moves follows from the plan and how it feeds.
  const pace = wish.pace ?? {
    upright: 'steady', shelled: 'crawl', swimmer: 'swim', bell: 'drift', flier: 'glide', serpent: 'crawl', segmented: 'crawl', radial: 'crawl', octopod: 'crawl'
  }[plan] ?? (domain === 'marsh' ? 'lurk' : choose(f('pace'), big ? { heavy: 0.8, stride: size < 14 ? 0.12 : 0 }
    : hunt === 'chase' || defend === 'flee' ? { fleet: 0.85, leap: small ? 0.3 : 0.05, stride: size > 2 ? 0.06 : 0 }
    : hunt === 'ambush' ? { lurk: 0.6, steady: 0.4 }
    : { fleet: 0.32, steady: 0.36, lurk: 0.12, leap: small ? 0.2 : 0.05, stride: size > 2 ? 0.04 : 0 }))

  const body = { quadruped: legged, biped: legged, hexapod: legged, octopod: legged, centaur: legged, segmented: legged }[plan]
  const shape = plan === 'upright' ? uprightBody(f('body'), { ...L, form: wish.form }, why)
    : plan === 'shelled' ? shellBody(f('body'), { ...L, form: wish.form }, why)
    : (body ?? other)(f('body'), L, pace, why, wish)

  // One thing it is known for. Everything else stays quiet.
  const legsOn = !!body || plan === 'upright', crawler = shape.crawler
  const heroOdds = {
    horns: legsOn && !crawler ? (diet === 'plant' ? 1 : defend === 'armour' || defend === 'bluff' ? 0.6 : 0.3) : 0,
    sail: (plan === 'quadruped' || plan === 'serpent' || plan === 'swimmer' || plan === 'biped') ? (hot ? 0.8 : 0.3) : 0,
    plates: defend === 'armour' ? 1.4 : legsOn ? 0.15 : 0,
    spines: defend === 'spines' ? 1.4 : 0.25,
    neck: hunt === 'browse' && legsOn && !crawler && plan !== 'centaur' ? 1.2 : plan === 'swimmer' && shape.form === 'flipper' ? 0.8 : 0,
    tail: shape.tail ? 0.35 : 0,
    head: legsOn ? (hunt === 'chase' || hunt === 'strike' ? 0.6 : 0.3) : plan === 'serpent' ? 0.4 : 0,
    crest: !crawler && (defend === 'bluff' || social === 'herd' || social === 'pair') ? 0.9 : 0.2,
    glow: dark ? 1.6 : 0.1,
    frill: plan === 'serpent' || defend === 'bluff' ? 0.6 : 0,
    arms: plan === 'centaur' ? 1.5 : plan === 'upright' ? 1.2 : 0,
    shell: plan === 'shelled' ? 6 : 0
  }
  const hero = wish.hero ?? choose(f('hero'), heroOdds)
  why.hero = {
    horns: diet === 'plant' ? 'rivals wrestle with their horns for mates' : 'its horns warn off attackers', sail: hot ? 'a sail sheds heat in the sun' : 'a sail shows its size to rivals',
    plates: 'plates armour it against bites', spines: 'spines make it a painful mouthful', neck: hunt === 'browse' ? 'a long neck reaches food others cannot' : 'a long neck strikes at fish from a still body',
    tail: 'its tail is a weapon and a counterweight', head: 'a big head carries a crushing bite', crest: 'a crest signals to its own kind',
    glow: dark ? 'it makes its own light where there is none' : 'it glows to court', frill: 'a frill flares to look bigger', arms: 'free arms grasp and handle food',
    shell: 'its shell is a house it can withdraw into'
  }[hero]

  const neck = neckOf(f('neck'), L, shape, hero)
  const head = headOf(f('head'), L, shape, hero, why)
  const tail = tailOf(f('tail'), L, shape, hero, pace, why)
  const ornaments = ornamentsOf(f('ornament'), L, shape, hero, why)
  const skin = skinOf(f('skin'), L, shape, hero, why, wish)

  const design = {
    v: DESIGN_VERSION, id: `wild-${seed}`, seed, ...L, pace, legs: shape.legs, hero,
    life: { home, hunt, defend, sense, social: L.social, active: L.active },
    ...shape.fields, neck, head, tail, ornaments, skin, modules: [], why
  }
  delete design.crawler
  // a build from life, a head from the whole range, an extreme, a posture, a coat (src/wild/variety.js)
  if (wish.variety !== false) vary(design, f('variety'), wish)
  design.modules = modules ? chooseModules(f('modules'), design) : []
  if (modules && wish.variety !== false) settle(design, f('variety/settle'))
  const star = design.modules.find(u => u.hero)
  if (star) {
    // the module is the focal point now: the body's own ornaments step back to quiet spines at most
    const m = MODULES.get(star.id)
    design.hero = star.id
    design.ornaments = design.ornaments.filter(o => o.kind === 'spines').map(o => ({ ...o, length: Math.min(o.length, 0.08) }))
    why.hero = typeof m.why === 'function' ? m.why(design, star.params) : m.why ?? why.hero
  }
  return design
}

// --- walking bodies --------------------------------------------------------

function legged(T, L, pace, why, wish) {
  const { plan, size, diet, hunt, defend, domain } = L, big = size > 6, small = size < 0.5
  const u = (a, b) => T.range(a, b)
  const legs = wish.legs ?? { quadruped: 4, biped: 2, hexapod: 6, octopod: 8, centaur: 4, segmented: 2 * T.int(5, 9) }[plan]
  const many = plan === 'segmented'
  const crawler = plan === 'octopod' || many || (plan === 'hexapod' && (small || T.chance(0.4)))
  const hind = crawler ? 'arched' : pace === 'lurk' ? 'sprawled' : pace === 'leap' ? 'hopper' : pace === 'stride' ? 'stilt'
    : pace === 'heavy' ? 'pillar' : pace === 'steady' ? choose(T, { plantigrade: 0.6, unguligrade: 0.4 })
    : choose(T, { digitigrade: 0.65, unguligrade: diet === 'meat' ? 0 : 0.35 })
  if (domain === 'burrow' && !crawler) why.legs = 'short strong legs dig'
  // A heavy animal on two legs needs a long tail and a low body to balance: big bipeds stride on stilts or run.
  const bipedHind = plan === 'biped' ? (hind === 'pillar' || hind === 'sprawled' ? 'digitigrade' : hind) : hind
  const knuckle = plan === 'quadruped' && pace === 'steady' && T.chance(0.4)
  let fore = plan === 'biped'
    ? choose(T, { raptorial: diet === 'meat' || diet === 'insect' ? 1 : 0.2, none: 0.3, wing: domain === 'air' ? 1 : 0.12 })
    : plan === 'centaur' ? choose(T, { raptorial: diet === 'meat' ? 0.6 : 0.2, knuckle: 1 })
    : knuckle ? 'knuckle' : bipedHind === 'hopper' ? 'plantigrade' : bipedHind
  const grasp = (plan === 'hexapod' || plan === 'octopod') && (diet === 'meat' || diet === 'insect') && T.chance(0.55)
  if (grasp) why.arms = 'its front pair is folded into hunting arms'
  // one great claw crushes shells while the small one feeds, as on a fiddler crab
  const asym = grasp && (diet === 'meat' || diet === 'omni') && T.chance(0.35) ? { part: 'claw', side: T.chance() ? 1 : -1, k: +T.range(1.4, 1.8).toFixed(2) } : undefined
  if (asym) why.asym = 'one great claw crushes shells while the small one feeds'
  if (plan === 'centaur') why.arms = 'it walks on four legs and keeps two arms free to handle food'
  if (plan === 'biped' && fore === 'raptorial') why.arms = 'short hooked arms pin prey'
  if (fore === 'wing') why.arms = 'its arms are wings, folded when it walks'
  // a two-legged trunk is a lean, level beam balanced over the hips, never a sack on sticks
  const torso = plan === 'biped' ? 'cursorial' : crawler ? (many ? 'segmented' : choose(T, { segmented: 0.6, dome: 0.4 }))
    : { sprawled: 'sprawled', pillar: 'heavy' }[bipedHind] ?? (knuckle ? 'hunched' : choose(T, pace === 'steady' ? { heavy: plan === 'centaur' ? 0 : 0.2, hunched: 0.35, cursorial: 0.45 } : { cursorial: 0.85, hunched: 0.15 }))
  const limbs = [{ job: 'leg', type: bipedHind, at: 'hind', thick: u(0.85, 1.2) * (plan === 'biped' ? 1.15 : 1) }]
  if (many) {
    const pairs = legs / 2
    for (let i = 1; i < pairs - 1; i++) limbs.push({ job: 'leg', type: 'arched', at: +(i / (pairs - 1)).toFixed(3), thick: u(0.7, 0.9) })
  } else if (legs >= 6 || plan === 'centaur') {
    limbs.push({ job: 'leg', type: crawler ? 'arched' : bipedHind, at: legs === 8 ? 0.36 : 0.5, thick: u(0.75, 1) })
    if (legs === 8) limbs.push({ job: 'leg', type: 'arched', at: 0.66, thick: u(0.75, 1) })
  }
  if (fore !== 'none') {
    const job = grasp ? 'strike' : plan === 'centaur' ? 'grasp' : fore === 'wing' ? 'fly' : fore === 'raptorial' ? 'strike' : fore === 'tentacle' ? 'grasp' : 'leg'
    limbs.push({ job, type: grasp ? 'raptorial' : fore, at: plan === 'centaur' ? 'arms' : 'fore', thick: u(0.8, 1.15), reach: fore === 'wing' ? u(1.2, 1.7) : fore === 'tentacle' ? u(0.7, 1.1) : undefined })
  }
  // hip height in trunk lengths: a horse stands about two thirds of its length at the hip
  const legLength = { stilt: u(1.2, 1.6), sprawled: u(0.26, 0.38), arched: u(0.36, 0.6), pillar: u(0.55, 0.75), hopper: u(0.55, 0.75), plantigrade: u(0.5, 0.7), unguligrade: u(0.65, 0.9) }[bipedHind] ?? u(0.6, 0.85)
  return {
    legs, crawler, tail: true,
    fields: {
      legs, torso: {
        type: torso, arch: u(-0.03, 0.12), ribs: diet === 'meat' ? u(0.4, 0.8) : u(0, 0.4), ridge: u(0.1, 0.7), hump: pace === 'heavy' ? u(0.3, 0.7) : undefined, segments: many ? 4 : undefined,
        // big animals carry their gut high and tight; a hanging sack reads as fat, not heavy
        belly: torso === 'heavy' ? u(0.15, 0.3) : undefined, sag: torso === 'heavy' ? u(0, 0.15) : undefined, depth: plan === 'biped' ? u(0.36, 0.44) : undefined,
        // a giant reads as heavy, not fat, by structure: high withers over a tucked flank and a visible spine
        ...(torso === 'heavy' ? { tuck: u(0.3, 0.5), slope: u(0.12, 0.2), ridge: u(0.5, 0.8) } : {})
      },
      asym, legLength: plan === 'biped' ? Math.max(legLength, 0.75) : legLength, crouch: pace === 'fleet' ? u(0.2, 0.6) : u(0, 0.35), limbs
    }
  }
}

// --- everything that does not walk on legs ---------------------------------

function other(T, L, pace, why) {
  const { plan, size, diet, domain, hunt } = L, u = (a, b) => T.range(a, b)
  if (plan === 'serpent') {
    const worm = domain === 'burrow' || (diet === 'insect' && T.chance(0.5))
    why.body = worm ? 'a blunt, legless body pushes through soil' : domain === 'sea' ? 'a long body sculls through water' : 'a legless body slides through cover'
    return { legs: 0, tail: false, fields: { body: { form: worm ? 'worm' : 'snake', length: u(7, 12), girth: worm ? u(0.85, 1.1) : u(0.8, 1.15), raise: hunt === 'strike' || hunt === 'ambush' ? u(0.15, 0.32) : u(0, 0.1), curve: u(0.6, 1.3), fins: domain === 'sea' || domain === 'marsh' ? u(0.6, 1.2) : 0 } } }
  }
  if (plan === 'swimmer') {
    const form = choose(T, { fluke: size > 3 ? 1 : 0.3, eel: 0.6, ray: diet === 'filter' || hunt === 'ambush' ? 0.9 : 0.4, flipper: 0.6 })
    why.body = { fluke: 'a horizontal fluke drives it like a whale', eel: 'it swims by waving its whole body', ray: 'broad fins beat like wings underwater', flipper: 'four flippers row it through the water' }[form]
    return { legs: 0, form, tail: form !== 'ray' || true, fields: { body: { form, length: u(0.9, 1.25), girth: form === 'eel' ? u(0.55, 0.8) : form === 'ray' ? u(0.5, 0.7) : u(0.9, 1.25), fins: u(0.7, 1.3), span: form === 'ray' ? u(1.2, 1.7) : u(0.6, 1.1) } } }
  }
  if (plan === 'flier') {
    const form = choose(T, { membrane: 0.55, tandem: size < 2 ? 0.45 : 0.1, glider: size < 1.5 ? 0.35 : 0.05 })
    why.body = { membrane: 'skin stretched between long fingers makes its wings', tandem: 'two pairs of wings let it hover', glider: 'skin between its legs lets it glide from height' }[form]
    const legs = form === 'glider' ? 4 : 2, span = u(1.3, 1.9), slim = form !== 'glider'
    const limbs = [{ job: 'leg', type: 'digitigrade', at: 'hind', thick: u(0.7, 0.9) }]
    if (form === 'glider') limbs.push({ job: 'leg', type: 'digitigrade', at: 'fore', thick: u(0.7, 0.9) })
    else limbs.push({ job: 'fly', type: 'wing', at: 'fore', thick: u(0.85, 1.1), reach: span })
    if (form === 'tandem') limbs.push({ job: 'fly', type: 'wing', at: 0.3, thick: u(0.75, 0.95), reach: span * 0.8 })
    return { legs, form, tail: true, fields: { body: { form, span }, torso: { type: 'cursorial', depth: slim ? 0.4 : 0.36, breadth: slim ? 0.7 : 1.1, tuck: 0.8, ribs: u(0, 0.3), ridge: u(0.1, 0.4), arch: u(0, 0.08) }, legLength: form === 'glider' ? u(0.45, 0.6) : u(0.5, 0.7), crouch: u(0.2, 0.5), limbs } }
  }
  if (plan === 'radial') {
    const arms = +choose(T, { 3: 0.15, 4: 0.3, 5: 0.25, 6: 0.15, 7: 0.15 })
    why.body = domain === 'sea' ? 'arms all round let it grip from any side' : 'it pulls itself along on its arms, any way round'
    return { legs: arms, tail: false, fields: { body: { form: 'radial', arms, reach: u(1.5, 2.1), dome: u(0.7, 1) } } }
  }
  if (plan === 'bell') {
    why.body = domain === 'air' ? 'a gas-filled bell keeps it aloft' : 'it pulses its bell to drift and rise'
    return { legs: 0, tail: false, fields: { body: { form: 'bell', tentacles: T.int(6, 14), trail: u(1.2, 2.6), dome: u(0.8, 1.3) } } }
  }
  return { legs: 0, tail: true, fields: { body: { form: plan } } }
}

// --- the parts every plan shares -------------------------------------------

function neckOf(N, L, shape, hero) {
  const { plan, diet, hunt, size } = L, big = size > 6
  if (['serpent', 'radial', 'bell', 'segmented', 'octopod'].includes(plan) || shape.crawler) return { length: 0.15, rise: 0.2, thick: 1, curve: 0.5 }
  if (plan === 'upright') return { length: shape.fields.body.neck, rise: 1.4, thick: 1, curve: 0.3 }
  if (plan === 'shelled') return { length: shape.fields.body.neck ?? 0.15, rise: 0.4, thick: 1, curve: 0.3 }
  if (plan === 'swimmer') return { length: hero === 'neck' ? N.range(0.8, 1.2) : 0.15, rise: hero === 'neck' ? 0.5 : 0.05, thick: 1, curve: 0.3 }
  if (plan === 'centaur') return { length: N.range(0.2, 0.32), rise: 0.6, thick: N.range(0.9, 1.15), curve: N.next() }
  return {
    length: hero === 'neck' ? N.range(0.9, 1.3) : hunt === 'browse' && !big ? N.range(0.45, 0.72) : N.range(0.28, 0.5),
    rise: hero === 'neck' ? N.range(0.9, 1.2) : diet === 'meat' ? N.range(0.4, 0.75) : N.range(0.6, 1),
    thick: N.range(0.9, 1.25), curve: N.next()
  }
}

function headOf(D, L, shape, hero, why) {
  const { plan, diet, hunt, sense, domain, size, home } = L, small = size < 0.5, dark = HOMES[home].light < 0.15
  const family = plan === 'upright' || plan === 'shelled' ? shape.fields.head : shape.crawler ? choose(D, { insect: 0.7, turret: 0.3 })
    : plan === 'radial' || plan === 'bell' ? 'turret'
    : plan === 'serpent' ? choose(D, { serpent: 1, predator: diet === 'meat' ? 0.4 : 0, shovel: domain === 'marsh' ? 0.4 : 0.1, flat: shape.fields?.body?.form === 'worm' ? 0.6 : 0 })
    : choose(D, {
      meat: { predator: 0.6, serpent: domain === 'marsh' ? 0.3 : 0.12, casque: 0.14, shovel: domain === 'marsh' || domain === 'sea' ? 0.5 : 0.04 },
      plant: { grazer: hunt === 'graze' ? 0.8 : 0.4, dome: 0.2, casque: 0.12, flat: 0.15 },
      omni: { round: small ? 0.5 : 0.2, flat: 0.35, predator: 0.15, dome: 0.15 },
      insect: { round: 0.45, casque: 0.25, serpent: 0.2, flat: 0.15 },
      filter: { shovel: 0.7, flat: 0.4, grazer: 0.2 },
      carrion: { casque: 0.6, predator: 0.4, flat: 0.2 }
    }[diet])
  // extra eyes are for small animals that must watch all round; a giant has two
  const pairs = size > 4 ? 1 : dark && sense !== 'sight' ? +choose(D, { 1: 0.45, 2: 0.4, 3: size < 1 ? 0.15 : 0 }) : +choose(D, { 1: 0.75, 2: 0.2, 3: size < 1 ? 0.05 : 0 })
  // Stalked eyes see over cover or out of water while the body hides.
  const stalks = !shape.crawler && (domain === 'marsh' || (plan === 'serpent' && hunt === 'ambush')) && D.chance(0.3)
  if (stalks) why.eyes = 'eyes on stalks watch above the water while the body stays under'
  else if (dark && sense === 'touch') why.eyes = 'small eyes; it finds its way by touch in the dark'
  else if (pairs > 1) why.eyes = `${pairs} pairs of eyes watch all round`
  else if (sense === 'sight' && diet === 'meat') why.eyes = 'eyes face forward to judge a strike'
  // two heads: one feeds while the other keeps watch. Two faces cut about fifty shapes on their own, past
  // the body's whole budget, so for now no animal is invented with two (a design may still ask for them)
  const twin = TWIN_HEADS && ['quadruped', 'centaur'].includes(plan) && (L.social === 'herd' || L.defend === 'bluff') && D.chance(0.07)
  if (twin) why.heads = 'two heads: one feeds while the other keeps watch'
  // a trunk reaches food and water without bending a heavy neck
  const trunk = ['quadruped', 'centaur'].includes(plan) && (hunt === 'browse' || hunt === 'forage' || sense === 'smell') && size > 1 && hero !== 'neck' && D.chance(0.22) ? D.range(0.7, 1.2) : 0
  if (trunk) why.trunk = 'a long trunk reaches food and water without bending its neck'
  const temper = clamp((diet === 'meat' ? 0.75 : diet === 'carrion' ? 0.6 : 0.3) + D.bell() * 0.12)
  return {
    family, length: (shape.crawler ? D.range(0.22, 0.32) : plan === 'serpent' ? D.range(0.5, 0.7) : D.range(0.27, 0.38)) * (hero === 'head' ? 1.35 : 1),
    width: D.range(0.85, 1.2), muzzle: D.range(0.8, 1.3), temper, diet: ['insect', 'filter', 'carrion'].includes(diet) ? diet === 'insect' ? 'insect' : diet === 'filter' ? 'plant' : 'meat' : diet,
    pairs, stalks, count: twin ? 2 : 1, feelers: sense === 'touch' && HOMES[home].light < 0.5 && !shape.crawler && !trunk ? D.range(0.6, 1.2) : 0, trunk
  }
}

function tailOf(A, L, shape, hero, pace, why) {
  const { plan, domain, size, diet } = L
  if (!shape.tail) return null
  if (plan === 'upright') return shape.fields.body.tail === 'prop' ? { type: 'rudder', length: A.range(0.85, 1.1) } : { type: 'fan', length: 0.32 }
  if (shape.crawler && hero !== 'tail') return A.chance(0.35) ? { type: 'stinger', length: A.range(0.7, 1.1) } : null
  if (plan === 'swimmer') {
    const form = shape.form
    return { type: form === 'fluke' ? 'fluke' : form === 'eel' ? 'paddle' : form === 'ray' ? 'whip' : choose(A, { paddle: 0.5, rudder: 0.5 }), length: A.range(0.6, 1) * (form === 'ray' ? 1.8 : 1) }
  }
  if (plan === 'flier') return { type: choose(A, { fan: 0.4, split: 0.3, whip: 0.3 }), length: A.range(0.6, 1.1) * (hero === 'tail' ? 1.6 : 1) }
  const type = choose(A, domain === 'marsh' ? { paddle: 0.7, rudder: 0.3 } : plan === 'biped' ? { rudder: 0.75, whip: 0.25 }
    : pace === 'heavy' ? { club: 0.35, whip: 0.4, rudder: 0.25 }
    : { whip: 0.35, rudder: 0.2, plume: size < 0.7 ? 0.3 : 0.1, prehensile: size < 0.7 ? 0.15 : 0.04, club: 0.1, split: 0.06 })
  // Allen's rule: cold animals carry short tails, necks and ears that lose little heat
  const chill = HOMES[L.home].heat < 0.2 ? 0.75 : 1
  if (hero === 'tail') return { type, length: A.range(0.55, 1.05) * 1.7 }
  if (plan === 'biped') why.tail = 'a long tail balances it over its hips'
  if (type === 'club') why.tail = 'a clubbed tail swings at attackers'
  if (type === 'prehensile') why.tail = 'it hangs and steadies itself by its tail'
  return { type, length: A.range(0.55, 1.05) * (plan === 'biped' ? 1.3 : chill) }
}

function ornamentsOf(O, L, shape, hero, why) {
  const { plan, diet, size, defend } = L, big = size > 6, small = size < 0.7, k = h => hero === h, out = []
  const legsOn = ['quadruped', 'biped', 'upright', 'hexapod', 'centaur'].includes(plan) && !shape.crawler
  if (k('horns') || (legsOn && diet === 'plant' && O.chance(0.2))) out.push({ kind: 'horns', on: 'head', type: choose(O, { swept: 0.3, spiral: big ? 0.22 : 0.1, forked: 0.15, antler: small ? 0.05 : 0.18, crown: 0.08, nasal: 0.14, plough: big ? 0.15 : 0.03 }), size: k('horns') ? O.range(1.1, 1.6) : O.range(0.45, 0.7) })
  if (k('sail')) out.push({ kind: 'sail', on: 'spine', height: O.range(0.35, 0.6) })
  if (k('plates')) out.push({ kind: 'plates', on: 'spine', size: O.range(0.16, 0.24) })
  if (k('spines') || (legsOn && defend === 'spines' && O.chance(0.5))) out.push({ kind: 'spines', on: 'spine', length: k('spines') ? O.range(0.14, 0.26) : 0.07, count: O.int(7, 14) })
  if ((k('crest') || k('frill')) && plan !== 'radial' && plan !== 'bell' && !shape.crawler) out.push({ kind: 'crest', on: 'head', height: O.range(1.3, 2) })
  if (k('glow')) out.push({ kind: 'glow', on: 'spine' })
  return out
}

function skinOf(C, L, shape, hero, why, wish) {
  const { plan, domain, size, defend, home } = L, H = HOMES[home], big = size > 6
  const covering = wish.covering ?? shape.fields?.covering ?? (shape.crawler || plan === 'segmented' ? 'chitin'
    : plan === 'bell' ? 'gel' : plan === 'radial' ? (domain === 'sea' ? 'gel' : 'slick')
    : domain === 'sea' ? choose(C, { slick: 0.6, scale: 0.3, gel: H.light < 0.15 ? 0.5 : 0.05 })
    : domain === 'marsh' ? 'slick'
    // traits that go together: armour wears plates or scales, cold wears fur, heat never does
    : choose(C, {
      hide: big ? 0.65 : 0.22, scale: (H.heat > 0.6 ? 0.45 : 0.2) + (defend === 'armour' ? 0.6 : 0),
      fur: H.heat > 0.8 || plan === 'serpent' ? 0 : H.heat < 0.2 ? 1.6 : H.heat < 0.6 && !big ? 0.5 : 0.03,
      feather: plan === 'flier' && shape.form !== 'membrane' ? 0.4 : plan === 'biped' ? 0.12 : 0.03, plate: defend === 'armour' ? 1 : 0.03 }))
  if (covering === 'fur' && H.heat < 0.2) why.skin = 'thick fur and short extremities against the cold'
  else if ((covering === 'plate' || covering === 'scale') && defend === 'armour') why.skin = `${covering === 'plate' ? 'bony plates' : 'heavy scales'} turn teeth`
  const scheme = defend === 'warning' && C.chance(0.6) ? 'warning' : C.pick(H.schemes)
  if (scheme === 'warning') why.colour = 'bright colours warn that it is poisonous'
  else if (defend === 'camouflage') why.colour = `coloured like the ${H.about.replace(/^(the|open|closed|hot|warm|frozen) /, '')} it hides in`
  const pattern = defend === 'camouflage' ? choose(C, { marbling: 1, reticulated: 0.6, speckle: 1, saddle: 0.6, rosettes: 0.6 })
    : C.chance(0.35) ? 'none' : choose(C, { bands: 1, stripes: 1, saddle: 1, spots: 1, rosettes: 0.6, marbling: 0.8, reticulated: 0.6, speckle: 1, flankStripe: 0.6 })
  return { covering, scheme, pattern }
}

// Modules from the registry for the slots this design leaves open, chosen by how well they fit.
function chooseModules(r, design) {
  // Modules know about each other: each fits() sees the modules chosen before it in design.modules,
  // and a module never joins one it excludes or that excludes it (by id or tag).
  const out = [], seen = () => ({ ...design, modules: out })
  const clash = m => out.some(u => {
    const o = MODULES.get(u.id)
    return o && ((m.excludes ?? []).some(x => x === o.id || o.tags.includes(x)) || (o.excludes ?? []).some(x => x === m.id || m.tags.includes(x)))
  })
  const exclude = slot => modulesFor(slot).filter(clash).map(m => m.id)
  const take = (slot, odds) => {
    // a module made for exactly this kind of animal is always used; weaker fits only sometimes
    const now = seen(), skip = exclude(slot)
    const sure = modulesFor(slot).some(m => !skip.includes(m.id) && fitOf(m, now) >= 0.8)
    if (!r.fork(slot).chance(odds) && !sure) return
    const m = pickModule(slot, now, r.fork(slot + '/pick'), { exclude: skip, ...(sure ? { floor: 0.8 } : {}) })
    if (m) out.push({ slot, id: m.id, params: rollParams(m, r.fork(slot + '/params')) })
  }
  take('whole', 0.5)
  // a whole body has its own trunk, limbs and head: nothing foreign is bolted on to them
  const filled = new Set(out.flatMap(u => MODULES.get(u.id)?.fills ?? []))
  for (const slot of ['torso', 'head', 'tail', 'limb', 'foot', 'covering']) if (!filled.has(slot)) take(slot, 0.45)
  // armour, crests and organs are loud: one at most, and it becomes the animal's hero
  const loud = ['armour', 'crest', 'organ'], pickLoud = r.fork('loud')
  const first = pickLoud.int(0, loud.length - 1), sure = loud.some(slot => modulesFor(slot).some(m => !clash(m) && fitOf(m, seen()) >= 0.8))
  if (pickLoud.chance(0.4) || sure) for (const slot of [...loud.slice(first), ...loud.slice(0, first)]) {
    // a hero is something the animal is built for: half a fit at least
    const m = pickModule(slot, seen(), r.fork(slot + '/pick'), { floor: sure ? 0.8 : 0.5, exclude: exclude(slot) })
    if (m) { out.push({ slot, id: m.id, params: rollParams(m, r.fork(slot + '/params')), hero: true }); break }
  }
  return out
}
