// Invents animals nobody has designed. It does not roll dice for each part: it first decides how
// the animal lives (where, how big, what it eats, how it gets away), and the body follows from that.
// The result is a design: small JSON that says which modules to grow and how. A person or a tool can
// edit it, and build.js turns it into a BodyPlan.

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'

/** Pick a key of { option: weight }. */
export function choose(r, weights) {
  const list = Object.entries(weights).filter(([, w]) => w > 0), total = list.reduce((s, [, w]) => s + w, 0)
  let x = r.next() * total
  for (const [k, w] of list) if ((x -= w) <= 0) return k
  return list[list.length - 1][0]
}
const span = (r, a, b) => a * Math.exp(Math.log(b / a) * r.next())

/**
 * @param {number|string} seed
 * @param {object} wish  any of { domain, size, legs, diet, pace, covering, hero } to hold fixed
 * @returns {object} design
 */
export function invent(seed, wish = {}) {
  const r = new Rng(hash('wild/' + seed)), f = k => r.fork(k)
  // How it lives.
  const domain = wish.domain ?? choose(f('domain'), { land: 0.72, air: 0.14, marsh: 0.14 })
  const size = wish.size ?? { land: () => span(f('size'), 0.12, 34), air: () => span(f('size'), 0.2, 7), marsh: () => span(f('size'), 0.3, 12) }[domain]()
  const big = size > 7, small = size < 0.7
  const diet = wish.diet ?? choose(f('diet'), big ? { plant: 0.7, meat: 0.15, omni: 0.15 } : small ? { insect: 0.35, plant: 0.3, omni: 0.25, meat: 0.1 } : { meat: 0.4, plant: 0.35, omni: 0.25 })
  const pace = wish.pace ?? (domain === 'marsh' ? 'lurk' : choose(f('pace'), big ? { heavy: 0.7, stride: 0.3 } : { fleet: 0.42, steady: 0.22, lurk: 0.16, leap: small ? 0.2 : 0.07, stride: 0.1 }))

  // How many limbs, and what each pair is for.
  let legs = wish.legs ?? +choose(f('legs'), domain === 'air' ? { 2: 0.8, 4: 0.2 } : pace === 'leap' ? { 2: 0.7, 4: 0.3 } : small ? { 4: 0.3, 6: 0.38, 8: 0.2, 2: 0.12 } : { 4: 0.46, 6: 0.28, 2: 0.2, 8: big ? 0 : 0.06 })
  const crawler = legs >= 6 && !big && f('crawler').chance(small ? 0.75 : 0.3) || legs === 8
  const hind = crawler ? 'arched' : pace === 'lurk' ? 'sprawled' : pace === 'leap' ? 'hopper' : pace === 'stride' ? 'stilt' : pace === 'heavy' ? 'pillar' : pace === 'steady' ? choose(f('hind'), { plantigrade: 0.6, unguligrade: 0.4 }) : choose(f('hind'), { digitigrade: 0.65, unguligrade: diet === 'meat' ? 0 : 0.35 })
  const job = legs === 2 ? (domain === 'air' ? 'wing' : choose(f('arms'), { raptorial: 0.55, none: 0.15, tentacle: 0.12, wing: 0.18 })) : 'leg'
  const knuckle = legs === 4 && pace === 'steady' && f('knuckle').chance(0.45)
  const fore = job === 'leg' ? knuckle ? 'knuckle' : hind === 'hopper' ? 'plantigrade' : hind : job
  // A six-limbed animal may keep its front pair for hunting, like a mantis.
  const grasp = legs >= 6 && diet === 'meat' && f('grasp').chance(0.6)
  const torso = crawler ? choose(f('torso'), { segmented: 0.6, dome: 0.4 }) : { sprawled: 'sprawled', pillar: 'heavy' }[hind] ?? (knuckle ? 'hunched' : choose(f('torso'), pace === 'steady' ? { heavy: 0.4, hunched: 0.35, cursorial: 0.25 } : { cursorial: 0.85, hunched: 0.15 }))
  const T = f('trunk'), u = (a, b) => T.range(a, b)
  const limbs = [
    { job: 'leg', type: hind, at: 'hind', thick: u(0.8, 1.2) },
    ...legs >= 6 ? [{ job: 'leg', type: crawler ? 'arched' : hind, at: legs === 8 ? 0.36 : 0.5, thick: u(0.75, 1) }] : [],
    ...legs === 8 ? [{ job: 'leg', type: 'arched', at: 0.66, thick: u(0.75, 1) }] : [],
    ...fore === 'none' ? [] : [{ job: grasp ? 'strike' : job === 'leg' ? 'leg' : { wing: 'fly', raptorial: 'strike', tentacle: 'grasp' }[job], type: grasp ? 'raptorial' : fore, at: 'fore', thick: u(0.8, 1.2), reach: job === 'wing' ? u(1.2, 1.8) : undefined }]
  ]

  // One thing it is known for. Everything else stays quiet.
  const H = f('hero')
  const hero = wish.hero ?? choose(H, {
    horns: diet === 'plant' ? 1 : 0.45, sail: torso === 'cursorial' || torso === 'sprawled' ? 0.5 : 0.15, plates: pace === 'heavy' || pace === 'steady' ? 0.7 : 0.2, spines: 0.45,
    neck: diet === 'plant' && !crawler ? 0.5 : 0.05, tail: crawler ? 0.3 : 0.55, head: crawler ? 0.2 : 0.45, crest: 0.4, glow: 0.3
  })
  const N = f('neck'), reach = { sprawled: 0.2, segmented: 0.15, dome: 0.15 }[torso]
  const neck = { length: reach ?? (hero === 'neck' ? N.range(0.9, 1.35) : diet === 'plant' && !big ? N.range(0.45, 0.75) : N.range(0.28, 0.5)), rise: reach ? 0.2 : hero === 'neck' ? N.range(0.9, 1.2) : diet === 'meat' ? N.range(0.4, 0.8) : N.range(0.6, 1), thick: N.range(0.85, 1.25), curve: N.next() }

  const D = f('head')
  const family = crawler ? choose(D, { insect: 0.7, turret: 0.3 }) : choose(D, {
    meat: { predator: 0.6, serpent: domain === 'marsh' ? 0.3 : 0.12, casque: 0.14, shovel: domain === 'marsh' ? 0.5 : 0.04 }, plant: { grazer: 0.6, dome: 0.2, casque: 0.1, flat: 0.15 },
    omni: { round: small ? 0.5 : 0.2, flat: 0.35, predator: 0.15, dome: 0.15 }, insect: { round: 0.45, casque: 0.2, serpent: 0.2, flat: 0.15 }
  }[diet])
  const head = { family, length: (crawler ? D.range(0.22, 0.32) : D.range(0.27, 0.38)) * (hero === 'head' ? 1.4 : 1), width: D.range(0.85, 1.2), muzzle: D.range(0.8, 1.3), temper: clamp((diet === 'meat' ? 0.75 : 0.3) + D.bell() * 0.12), diet: diet === 'insect' ? 'insect' : diet, pairs: +choose(D, { 1: 0.66, 2: 0.24, 3: 0.1 }) }

  const A = f('tail')
  const tail = crawler && hero !== 'tail' ? A.chance(0.3) ? { type: 'stinger', length: A.range(0.7, 1.1) } : null : {
    type: choose(A, domain === 'marsh' ? { paddle: 0.7, rudder: 0.3 } : domain === 'air' ? { fan: 0.6, split: 0.25, whip: 0.15 } : legs === 2 ? { rudder: 0.75, whip: 0.25 } : pace === 'heavy' ? { club: 0.35, whip: 0.4, rudder: 0.25 } : { whip: 0.35, rudder: 0.2, plume: small ? 0.3 : 0.12, prehensile: small ? 0.15 : 0.04, club: 0.1, split: 0.06 }),
    length: A.range(0.55, 1.1) * (hero === 'tail' ? 1.8 : legs === 2 ? 1.25 : 1)
  }

  const O = f('ornament'), k = h => hero === h
  const ornaments = []
  if (k('horns') || (diet === 'plant' && !crawler && O.chance(0.25))) ornaments.push({ kind: 'horns', on: 'head', type: choose(O, { swept: 0.3, spiral: 0.22, forked: 0.15, antler: small ? 0.05 : 0.18, crown: 0.08, nasal: 0.14, plough: big ? 0.15 : 0.03 }), size: k('horns') ? O.range(1.1, 1.7) : O.range(0.45, 0.7) })
  if (k('sail')) ornaments.push({ kind: 'sail', on: 'spine', height: O.range(0.35, 0.6) })
  if (k('plates')) ornaments.push({ kind: 'plates', on: 'spine', size: O.range(0.16, 0.24) })
  if (k('spines') || (!crawler && O.chance(0.2))) ornaments.push({ kind: 'spines', on: 'spine', length: k('spines') ? O.range(0.14, 0.26) : 0.06, count: O.int(7, 14) })
  if (k('crest') && !crawler) ornaments.push({ kind: 'crest', on: 'head', height: O.range(1.3, 2) })
  if (k('glow')) ornaments.push({ kind: 'glow', on: 'spine' })

  // What it wears, and the colours of where it lives.
  const C = f('skin'), warm = !crawler && domain !== 'marsh'
  const covering = wish.covering ?? (crawler ? 'chitin' : domain === 'marsh' ? 'slick' : choose(C, { hide: big ? 0.65 : 0.22, scale: 0.3, fur: warm && !big ? 0.3 : 0.03, feather: domain === 'air' ? 0.6 : 0.06, plate: pace === 'heavy' ? 0.15 : 0.03 }))
  const places = domain === 'marsh' ? ['marsh', 'jungle', 'fungal', 'reef', 'lichen'] : crawler ? ['oilslick', 'rust', 'jungle', 'volcanic', 'fungal', 'warning', 'slate'] : ['forest', 'savanna', 'desert', 'canyon', 'tundra', 'slate', 'volcanic', 'dusk', 'bone', 'ochre', 'glacier', 'ash', 'rust', 'lichen', 'jungle']
  const skin = { covering, scheme: C.pick(places), pattern: C.chance(0.35) ? 'none' : choose(C, { bands: 1, stripes: 1, saddle: 1, spots: 1, rosettes: 0.6, marbling: 0.8, reticulated: 0.6, speckle: 1, flankStripe: 0.6 }) }

  return {
    seed, domain, size, diet, pace, legs, hero, torso: { type: torso, arch: u(-0.03, 0.12), breadth: undefined, ribs: diet === 'meat' ? u(0.4, 0.8) : u(0, 0.4), ridge: u(0.1, 0.7), hump: pace === 'heavy' && T.chance(0.6) ? u(0.5, 1) : undefined },
    legLength: { stilt: lerp(1.5, 2.3, T.next()), sprawled: u(0.26, 0.4), arched: u(0.36, 0.6), pillar: u(0.65, 0.9), hopper: u(0.6, 0.8) }[hind] ?? u(0.75, 1.15), crouch: pace === 'fleet' ? u(0.2, 0.6) : u(0, 0.35),
    limbs, neck, head, tail, ornaments, skin
  }
}
