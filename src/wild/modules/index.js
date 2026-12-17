// The module registry for wild animals.
//
// A module is one designed piece of anatomy that the inventor may choose for an animal it has
// never seen: a torso, a head, a limb, a tail, a covering, or a whole body plan such as a whale or
// a bell. Modules are distilled from the painted families and from biology, and they must look
// good on bodies nobody has tuned them for.
//
//   import { defineModule } from './index.js'   // from src/wild/modules/<name>.js
//   then add one line, import './<name>.js', to src/wild/modules/all.js
//
//   export default defineModule({
//     id: 'plough-head',          lower case, unique, stable (designs store it)
//     slot: 'head',               one of SLOTS
//     tags: ['grazer', 'heavy'],  optional, free words the judge and fieldGuide may read
//     fits(design) { ... },       0 to 1: how well this suits the animal's life (see LIFE below).
//                                 0 means never. Read only the design, never a seed.
//     params: {                   what the inventor may roll, and the editor may slide:
//       length: [0.8, 1.4],         a number range
//       count: { int: [3, 7] },     a whole number range
//       style: ['flat', 'keeled'],  a choice (or { pick: [...] })
//     },
//     why: 'it ploughs soft ground for roots',   optional one line for fieldGuide, or why(design, params)
//     excludes: ['horned', 'brow-ridge'],        optional ids or tags this module never shares an animal with
//                                               (either side's list is enough). fits() also sees the modules
//                                               chosen so far in design.modules, in slot order
//     grow(b, parts, design, ctx) { ... }        build it (below)
//   })
//
// grow(b, parts, design, ctx)
//   b        the PlanBuilder (src/core/plan.js). Builder units: the trunk is about 1 long.
//   parts    what has been grown so far, by slot. Read it to attach; return what you add:
//              torso  -> { body }                          body is a kit torso() result (spine, L, hip, shoulder, girdle...)
//              limb   -> { limbs: [{ chain, at, job }] }
//              neck   -> { neck }                          { chain } from kit.neck()
//              head   -> { head, jaw? }                    head chain
//              tail   -> { tail }
//              whole  -> { body, head?, neck?, tail?, limbs? }  anything it grew
//            Whatever grow returns is merged into parts for the modules after it.
//   design   the animal (see LIFE). Read it, never write it.
//   ctx      the clade context (size, age, allo, rng(label) for seeded randomness, genome) plus
//              params   this module's rolled parameters (always within its ranges)
//              g(id)    the wild clade's genes, so sliders still work
//              lean     true when the body broke the shape budget (60 masses, 60 carves; wild.js BUDGET) at
//                       first and is grown again: leave off optional detail. A whole module still over the
//                       budget when lean gives way to the plan's own grower.
//            A module may return { skin: {...} } (covering modules do) to merge into the plan's skin.
//
// Order of growth: whole, torso, limb, foot, neck, head, tail, armour, crest, organ, covering.
// A whole module fills torso, limb, foot, neck, head and tail itself, so no module is chosen for
// those slots. Declare `fills: [slots]` on the module to say otherwise. A whole module whose grow
// returns { ornaments: 'own' } dresses itself from design.hero, and the kit ornaments are skipped.
// Armour, crest, organ and covering modules still run on a whole body.
//
// LIFE: the design fields a module's fits() may read. Stable; new ones are only ever added.
//   domain   'land' | 'marsh' | 'sea' | 'air' | 'burrow'
//   size     metres along the body
//   diet     'plant' | 'meat' | 'omni' | 'insect' | 'filter' | 'carrion'
//   pace     'fleet' | 'steady' | 'heavy' | 'lurk' | 'leap' | 'stride' | 'glide' | 'drift' | 'swim' | 'crawl'
//   plan     'quadruped' | 'biped' | 'hexapod' | 'octopod' | 'centaur' | 'serpent' | 'swimmer' | 'flier'
//            | 'radial' | 'bell' | 'segmented'
//   legs     number of walking limbs
//   life     { home: biome, hunt, defend, sense, social, active } (see invent.js)
//   hero     the one feature it is known for
//
// No module imports three.js. Randomness only from ctx.rng(label).

export const SLOTS = ['whole', 'torso', 'limb', 'neck', 'head', 'tail', 'armour', 'crest', 'organ', 'covering', 'foot']

/** The slots a whole module fills unless it says otherwise. */
export const BODY = ['torso', 'limb', 'foot', 'neck', 'head', 'tail']

/** Every registered module by id. */
export const MODULES = new Map()

const isRange = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
const isChoice = v => (Array.isArray(v) && v.length && !isRange(v)) || (v && Array.isArray(v.pick))

/**
 * Register a module. Checks it at import time so mistakes show at once.
 * @param {object} m  { id, slot, fits, params, grow, tags?, why? }
 * @returns {object} the frozen module
 */
export function defineModule(m) {
  const where = `Wild module ${m?.id ?? '(no id)'}`
  for (const k of ['id', 'slot', 'fits', 'grow']) if (!m?.[k]) throw new TypeError(`${where} needs "${k}"`)
  if (!/^[a-z][a-z0-9_-]*$/.test(m.id)) throw new TypeError(`${where}: id must be lower case letters, digits, "_" or "-"`)
  if (!SLOTS.includes(m.slot)) throw new RangeError(`${where}: unknown slot "${m.slot}". Slots: ${SLOTS.join(', ')}`)
  if (typeof m.fits !== 'function' || typeof m.grow !== 'function') throw new TypeError(`${where}: fits and grow must be functions`)
  for (const [k, v] of Object.entries(m.params ?? {})) {
    const ok = isRange(v) ? v[0] <= v[1] : v?.int ? isRange(v.int) && v.int[0] <= v.int[1] : isChoice(v)
    if (!ok) throw new TypeError(`${where}: param "${k}" must be [min, max], { int: [min, max] } or a list of choices, got ${JSON.stringify(v)}`)
  }
  if (MODULES.has(m.id) && MODULES.get(m.id) !== m) throw new Error(`${where}: id is taken`)
  if (m.fills && !(Array.isArray(m.fills) && m.fills.every(f => SLOTS.includes(f)))) throw new TypeError(`${where}: fills must be a list of slots`)
  if (m.excludes && !(Array.isArray(m.excludes) && m.excludes.every(x => typeof x === 'string'))) throw new TypeError(`${where}: excludes must be a list of module ids or tags`)
  const out = Object.freeze({ tags: [], params: {}, ...(m.slot === 'whole' && !m.fills ? { fills: BODY } : {}), ...m })
  MODULES.set(m.id, out)
  return out
}

/** Modules for one slot, in id order so picks are stable however files were imported. */
export function modulesFor(slot) {
  return [...MODULES.values()].filter(m => m.slot === slot).sort((a, b) => a.id < b.id ? -1 : 1)
}

/** How well a module fits a design, 0 to 1. A fits() that throws counts as 0. */
export function fitOf(m, design) {
  try { const v = +m.fits(design); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0 } catch { return 0 }
}
const safeFit = fitOf

/**
 * Choose a module for a slot, weighted by how well each fits and by the seed.
 * A fit is raised to `sharp` so good fits win clearly but not always.
 * @param {string} slot
 * @param {object} design
 * @param {object} r  an Rng
 * @param {object} [o]  { sharp = 2, floor = 0.05, exclude: [ids] } modules fitting below floor are never chosen
 * @returns {object|null} the module, or null when none fits
 */
export function pickModule(slot, design, r, { sharp = 2, floor = 0.05, exclude = [] } = {}) {
  const list = modulesFor(slot).filter(m => !exclude.includes(m.id)).map(m => [m, safeFit(m, design)]).filter(([, f]) => f >= floor)
  if (!list.length) return null
  const total = list.reduce((s, [, f]) => s + f ** sharp, 0)
  let x = r.next() * total
  for (const [m, f] of list) if ((x -= f ** sharp) <= 0) return m
  return list[list.length - 1][0]
}

/**
 * Roll a module's parameters inside their ranges. Values in `given` win (clamped to range).
 * @returns {object} params
 */
export function rollParams(m, r, given = {}) {
  const out = {}
  for (const [k, v] of Object.entries(m.params ?? {})) {
    const g = given[k]
    if (isRange(v)) out[k] = Number.isFinite(g) ? Math.max(v[0], Math.min(v[1], g)) : round(v[0] + (v[1] - v[0]) * r.next())
    else if (v.int) out[k] = Number.isFinite(g) ? Math.round(Math.max(v.int[0], Math.min(v.int[1], g))) : v.int[0] + Math.floor(r.next() * (v.int[1] - v.int[0] + 1))
    else { const list = Array.isArray(v) ? v : v.pick; out[k] = list.includes(g) ? g : list[Math.floor(r.next() * list.length)] }
  }
  return out
}
const round = x => Math.round(x * 1000) / 1000

/**
 * Check one { slot, id, params } entry of a design. Returns a list of problems, empty when fine.
 */
export function checkUse(use) {
  const out = [], m = MODULES.get(use?.id)
  if (!m) return [`no module "${use?.id}". Known: ${[...MODULES.keys()].sort().join(', ') || 'none registered'}`]
  if (use.slot && use.slot !== m.slot) out.push(`module "${m.id}" fills slot "${m.slot}", not "${use.slot}"`)
  for (const [k, v] of Object.entries(use.params ?? {})) {
    const p = m.params[k]
    if (!p) { out.push(`module "${m.id}" has no param "${k}". Params: ${Object.keys(m.params).join(', ') || 'none'}`); continue }
    if (isRange(p) && !(v >= p[0] - 1e-9 && v <= p[1] + 1e-9)) out.push(`"${m.id}" param "${k}" is ${v}, outside ${p[0]} to ${p[1]}`)
    if (p.int && !(Number.isInteger(v) && v >= p.int[0] && v <= p.int[1])) out.push(`"${m.id}" param "${k}" is ${v}, needs a whole number from ${p.int[0]} to ${p.int[1]}`)
    if (isChoice(p) && !(Array.isArray(p) ? p : p.pick).includes(v)) out.push(`"${m.id}" param "${k}" is ${JSON.stringify(v)}; options are ${JSON.stringify(Array.isArray(p) ? p : p.pick)}`)
  }
  return out
}
