// Families of wild animals: kin of one species, children of two, a lineage under a world's rules,
// and a planet of species that share an ancestor. All work on designs, so the result can be grown,
// edited and saved like any other.

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'
import { invent, life, HOMES, choose } from './invent.js'
import { judge, wild } from './judge.js'
import { validateDesign } from './design.js'
import { MODULES, fitOf, rollParams } from './modules/index.js'

const copy = x => JSON.parse(JSON.stringify(x))
// numbers that are counts or identities never drift
const FIXED = new Set(['v', 'seed', 'legs', 'arms', 'tentacles', 'pairs', 'segments', 'count', 'pick', 'at', 'rays'])

// Nudge every free number in a design by up to `k` (a share), in place.
function drift(x, r, k, path = '') {
  if (Array.isArray(x)) { x.forEach((v, i) => { if (typeof v === 'number') { if (!Number.isInteger(v)) x[i] = round(v * (1 + r.bell() * k)) } else if (v && typeof v === 'object') drift(v, r, k, path) }); return x }
  for (const [key, v] of Object.entries(x)) {
    if (FIXED.has(key) || key === 'why' || key === 'life' || key === 'params') continue
    if (typeof v === 'number' && !Number.isInteger(v)) x[key] = round(v * (1 + r.bell() * k))
    else if (v && typeof v === 'object') drift(v, r, k, path + '.' + key)
  }
  return x
}
const round = v => Math.round(v * 1000) / 1000

// keep numbers the growers clamp anyway inside their ranges, so a design stays valid
function tidy(d) {
  if (typeof d.legLength === 'number') d.legLength = clamp(d.legLength, 0.25, 2.5)
  d.size = clamp(d.size, 0.03, 60)
  if (d.head) d.head.temper = clamp(d.head.temper ?? 0.5)
  for (const u of d.modules ?? []) {
    const m = MODULES.get(u.id)
    if (m) u.params = rollParams(m, new Rng(1), u.params)
  }
  return d
}

/**
 * Variations that are clearly one species: same body plan, parts and colours; proportions,
 * size and ornament sizes vary a little, and males carry a larger hero feature.
 * @param {object} design
 * @param {number} n
 * @param {object} [o]  { seed, spread = 1 }
 * @returns {object[]} designs
 */
export function kin(design, n = 6, { seed = 1, spread = 1 } = {}) {
  const out = []
  for (let i = 0; i < n; i++) {
    const r = new Rng(hash(`kin/${design.id ?? design.seed}/${seed}/${i}`)), d = drift(copy(design), r, 0.05 * spread)
    d.size = round(design.size * (1 + r.bell() * 0.08 * spread))
    d.sex = r.chance() ? 1 : 0
    // the hero feature is a display: larger in males
    for (const o of d.ornaments ?? []) for (const k of ['size', 'height', 'length']) if (typeof o[k] === 'number') o[k] = round(o[k] * (d.sex ? 1.12 : 0.85))
    for (const u of d.modules ?? []) {
      const m = MODULES.get(u.id)
      if (!m) continue
      const p = {}
      for (const [k, v] of Object.entries(u.params ?? {})) p[k] = typeof v === 'number' && !Number.isInteger(v) ? v * (1 + r.bell() * 0.06 * spread) : v
      u.params = rollParams(m, r, p)
    }
    d.id = `${design.id ?? 'wild'}/kin${i}`
    out.push(tidy(d))
  }
  return out
}

// what a child can take from each parent, as groups of fields inherited together
const GROUPS = ['torso', 'legLength', 'crouch', 'limbs', 'neck', 'head', 'tail', 'ornaments', 'skin', 'body']

/**
 * A child of two wild designs. Parts are swapped whole (a head, a tail, a covering, a module);
 * numbers that both parents have are blended. When the parents have different body plans the
 * child takes one parent's plan and only the parts of the other that fit it.
 * @param {object} a
 * @param {object} b
 * @param {object} [o]  { seed, mutation = 0.03 }
 * @returns {object} design
 */
export function breed(a, b, { seed = 1, mutation = 0.03 } = {}) {
  const r = new Rng(hash(`breed/${a.id ?? a.seed}/${b.id ?? b.seed}/${seed}`))
  const lead = r.chance() ? a : b, other = lead === a ? b : a, same = a.plan === b.plan
  const d = copy(lead)
  // life: each habit from either parent, but the plan and domain stay with the body
  for (const k of ['hunt', 'defend', 'sense', 'social', 'active']) if (other.life?.[k] && r.chance()) {
    const v = other.life[k]
    if (k === 'hunt' && other.diet !== lead.diet) continue
    d.life[k] = v
  }
  for (const g of GROUPS) {
    if (!(g in other) || !r.chance()) continue
    if (!same && ['torso', 'legLength', 'crouch', 'limbs', 'body'].includes(g)) continue
    if (g === 'tail' && (!d.tail || !other.tail)) continue
    d[g] = copy(other[g])
  }
  if (same && typeof a.legLength === 'number' && typeof b.legLength === 'number') d.legLength = round(lerp(a.legLength, b.legLength, r.next()))
  d.size = round(Math.sqrt(a.size * b.size) * (1 + r.bell() * 0.06))
  // modules: per slot from either parent, kept only where they fit the child
  const slots = new Set([...(a.modules ?? []), ...(b.modules ?? [])].map(u => u.slot)), mods = []
  for (const slot of slots) {
    const pool = [a, b].map(p => (p.modules ?? []).filter(u => u.slot === slot)).filter(l => l.length)
    const pickFrom = pool[r.int(0, pool.length - 1)]
    for (const u of pickFrom) { const m = MODULES.get(u.id); if (m && fitOf(m, d) > 0.15) mods.push(copy(u)) }
  }
  d.modules = mods
  if (d.modules.filter(u => u.hero).length > 1) d.modules = d.modules.filter((u, i, l) => !u.hero || l.findIndex(v => v.hero) === i)
  if (r.chance(0.5)) d.hero = other.hero
  drift(d, r, mutation)
  d.id = `${a.id ?? a.seed}x${b.id ?? b.seed}/${seed}`
  d.parents = [a.id ?? String(a.seed), b.id ?? String(b.seed)]
  tidy(d)
  return validateDesign(d).length ? tidy(copy(lead)) : d
}

/**
 * How well a design suits a world, 0 to 1. world: { gravity (g), air (atm), temperature (C), light (0..1), water (0..1) }.
 * Rules: strong gravity wants short, thick legs and low bodies; thin air wants big wings or none;
 * cold wants bulk, fur and short extremities; heat wants sails, frills and slim bodies; darkness
 * wants glow, feelers and big eyes; dry worlds have few swimmers.
 */
export function worldFit(d, world = {}) {
  const g = world.gravity ?? 1, air = world.air ?? 1, T = world.temperature ?? 15, light = world.light ?? 0.7, water = world.water ?? 0.5
  let s = 1
  const legs = (d.limbs ?? []).filter(l => l.job === 'leg')
  if (legs.length && typeof d.legLength === 'number') {
    const thick = legs.reduce((m, l) => m + (l.thick ?? 1), 0) / legs.length, slender = d.legLength / thick
    s *= clamp(1 - Math.max(0, slender * g - 0.9) * 0.5)
  }
  if (d.plan === 'flier') s *= clamp(0.4 + 0.6 * Math.min(1, air / g) * (d.size < 3 / g ? 1 : 0.6))
  const cold = clamp((5 - T) / 40), hot = clamp((T - 28) / 30)
  if (cold > 0) {
    s *= 1 - cold * 0.3 * (d.skin?.covering === 'fur' ? 0 : 1)
    s *= 1 - cold * 0.2 * clamp(((d.tail?.length ?? 0) + (d.neck?.length ?? 0)) - 0.9)
  }
  if (hot > 0) s *= 1 - hot * 0.25 * (d.skin?.covering === 'fur' ? 1 : 0) - hot * 0.1 * (['sail', 'crest', 'frill'].includes(d.hero) ? -1 : 0)
  if (light < 0.2) s *= (d.hero === 'glow' || d.head?.feelers > 0 || d.ornaments?.some(o => o.kind === 'glow')) ? 1 : 0.8
  if (water < 0.2 && ['swimmer', 'bell'].includes(d.plan) && d.domain === 'sea') s *= 0.3
  return clamp(s)
}

// small heritable changes, each with words for the lineage's history
const MUTATIONS = [
  ['longer legs', d => { if (typeof d.legLength === 'number') d.legLength = round(d.legLength * 1.12) }],
  ['shorter legs', d => { if (typeof d.legLength === 'number') d.legLength = round(d.legLength * 0.88) }],
  ['thicker legs', d => { for (const l of d.limbs ?? []) if (l.job === 'leg') l.thick = round(clamp((l.thick ?? 1) * 1.12, 0.55, 1.7)) }],
  ['a longer neck', d => { d.neck.length = round(clamp(d.neck.length * 1.15, 0.15, 1.4)) }],
  ['a shorter neck', d => { d.neck.length = round(clamp(d.neck.length * 0.87, 0.15, 1.4)) }],
  ['a longer tail', d => { if (d.tail) d.tail.length = round(d.tail.length * 1.15) }],
  ['a shorter tail', d => { if (d.tail) d.tail.length = round(d.tail.length * 0.85) }],
  ['a bigger head', d => { d.head.length = round(d.head.length * 1.1) }],
  ['larger size', d => { d.size = round(clamp(d.size * 1.2, 0.03, 60)) }],
  ['smaller size', d => { d.size = round(clamp(d.size / 1.2, 0.03, 60)) }],
  ['fur', d => { if (!['chitin', 'gel'].includes(d.skin.covering)) d.skin.covering = 'fur' }],
  ['bare skin', d => { if (d.skin.covering === 'fur') d.skin.covering = 'hide' }],
  ['a glowing organ', d => { if (!d.ornaments.some(o => o.kind === 'glow')) d.ornaments.push({ kind: 'glow', on: 'spine' }) }],
  ['touch feelers', d => { d.head.feelers = round(Math.max(d.head.feelers ?? 0, 0.8)) }],
  ['a sail', d => { if (!d.ornaments.some(o => o.kind === 'sail') && ['quadruped', 'biped', 'serpent'].includes(d.plan)) { d.ornaments.unshift({ kind: 'sail', on: 'spine', height: 0.4 }); d.hero = 'sail' } }],
  ['wider wings', d => { for (const l of d.limbs ?? []) if (l.job === 'fly') l.reach = round(clamp((l.reach ?? 1.4) * 1.12, 0.2, 2.5)) }]
]

/**
 * A small real evolution. A population of the design's kin is scored by the judge (can it stand,
 * does it read) and by how well it suits the world, the better half breeds, children mutate, and
 * this repeats. Returns the best design and the history of the lineage.
 * @param {object} design
 * @param {object} [o]  { generations = 8, world = {}, population = 12, seed = 1 }
 * @returns {{ design: object, history: { generation: number, score: number, change: string }[] }}
 */
export function evolve(design, { generations = 8, world = {}, population = 12, seed = 1 } = {}) {
  const r = new Rng(hash(`evolve/${design.id ?? design.seed}/${seed}`))
  const fitness = d => judge(d).score * worldFit(d, world)
  let pop = kin(design, population, { seed, spread: 0.6 }).map(d => ({ d, f: fitness(d), notes: [] }))
  const history = [], start = fitness(design)
  for (let gen = 1; gen <= generations; gen++) {
    pop.sort((x, y) => y.f - x.f)
    const parents = pop.slice(0, Math.max(2, population >> 1)), next = parents.slice(0, 2)
    while (next.length < population) {
      const a = parents[r.int(0, parents.length - 1)], b = parents[r.int(0, parents.length - 1)]
      const child = { d: breed(a.d, b.d, { seed: hash(`${gen}/${next.length}/${seed}`), mutation: 0.02 }), notes: [...a.notes] }
      if (r.chance(0.6)) {
        const [what, fn] = MUTATIONS[r.int(0, MUTATIONS.length - 1)]
        fn(child.d); child.notes.push(what)
      }
      if (validateDesign(child.d).length) continue
      child.f = fitness(child.d)
      next.push(child)
    }
    pop = next
    const best = pop.reduce((m, x) => x.f > m.f ? x : m)
    history.push({ generation: gen, score: round(best.f), change: best.notes[best.notes.length - 1] ?? 'none' })
  }
  const best = pop.reduce((m, x) => x.f > m.f ? x : m), out = best.d
  out.id = `${design.id ?? design.seed}/evolved${seed}`
  out.lineage = { from: design.id ?? String(design.seed), generations, start: round(start), end: round(best.f), changes: [...new Set(best.notes)] }
  return { design: out, history }
}

/**
 * A planet's wild species: one ancestor, and species that keep its eye plan, pattern, covering
 * family and signature, spread over the planet's homes and adapted to its world.
 * @param {number|string} seed
 * @param {object} [o]  { count = 10, world = {}, generations = 3 }
 * @returns {{ seed, world, ancestry: object, species: object[] }}
 */
export function planet(seed, { count = 10, world = {}, generations = 3 } = {}) {
  const r = new Rng(hash('planet/' + seed)), ancestor = wild(`planet/${seed}/ancestor`)
  const ancestry = {
    eyes: ancestor.head.pairs, pattern: ancestor.skin.pattern === 'none' ? 'speckle' : ancestor.skin.pattern,
    signature: r.pick(['spines', 'glow', 'crest', 'plates']), tail: ancestor.tail?.type ?? 'whip', scheme: ancestor.skin.scheme
  }
  const dry = (world.water ?? 0.5) < 0.2, domains = dry ? { land: 0.7, burrow: 0.2, air: 0.1 } : { land: 0.5, sea: 0.18, air: 0.12, marsh: 0.12, burrow: 0.08 }
  const species = []
  for (let i = 0; i < count; i++) {
    // spread species over domains so the planet has a fauna, not ten cousins of one shape
    const domain = choose(r.fork('domain' + i), domains)
    let d = wild(`planet/${seed}/${i}`, { domain })
    d.head.pairs = d.head.stalks || d.head.family === 'insect' ? d.head.pairs : ancestry.eyes
    if (d.skin.pattern !== 'none' && r.fork('pattern' + i).chance(0.7)) d.skin.pattern = ancestry.pattern
    if (d.tail && d.tail.type !== 'fluke' && d.plan !== 'swimmer' && r.fork('tail' + i).chance(0.4)) d.tail.type = ancestry.tail
    // the signature: every species keeps a trace of it, quiet unless it is the hero
    if (!d.modules.some(u => u.hero) && !d.ornaments.some(o => o.kind === ancestry.signature) && ['quadruped', 'biped', 'hexapod', 'centaur', 'serpent'].includes(d.plan)) {
      d.ornaments.push(ancestry.signature === 'spines' ? { kind: 'spines', on: 'spine', length: 0.07, count: 9 } : ancestry.signature === 'plates' ? { kind: 'plates', on: 'spine', size: 0.12 } : ancestry.signature === 'crest' ? { kind: 'crest', on: 'head', height: 1.1 } : { kind: 'glow', on: 'spine' })
    }
    d.why.ancestry = `it shares the ${ancestry.signature} and eye plan of its planet's ancestor`
    if (generations > 0 && Object.keys(world).length) d = evolve(d, { generations, world, population: 8, seed: i }).design
    d.id = `planet-${seed}-${i}`
    species.push(d)
  }
  return { seed, world, ancestry, species }
}
