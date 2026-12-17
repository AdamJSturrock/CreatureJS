// A genome is small JSON: a clade, a seed, a size and genes from 0 to 1.
// Genes are normalised so that breeding, mutation and sliders never leave the clade's range.
//
// Individuals of a clade vary along a few hidden axes that move many genes
// together, so a herd looks related but different and never random:
//   robust   -1 gracile (slender, long limbed) to 1 robust (heavy, thick, short limbed)
//   ornate   -1 plain to 1 ornate (horns, crests, frills, spines, glow)
//   age      young to old also moves ornament and girth a little
// A gene's response to the axes is read from its name ('body.bulk' is robust,
// 'horns.count' is ornate) or set by the clade with gene(..., { axes: { robust: 0.5 } }).

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'
import { PlanBuilder } from '../core/plan.js'
import { allometry } from './allometry.js'
import { resolvePlanet, planetMods } from './planet.js'
import { roundTo, roundSig, hint, plain, editDistance } from './util.js'

/** The genome format this library writes. Older formats are upgraded on read. */
export const GENOME_VERSION = 1
export const CLADES = new Map()
/** Hidden axes stored on every genome, each from -1 to 1. */
export const AXES = ['robust', 'ornate']
export const NICHES = ['grazer', 'browser', 'hunter', 'ambusher', 'scavenger', 'filterer', 'engineer']
export const DOMAINS = ['land', 'sea', 'air', 'amphibious', 'burrower']
/** Temperament every individual carries, each 0 to 1 (read by the life layer). */
export const TEMPER = { bold: 0.5, calm: 0.5, curious: 0.5, social: 0.5 }
const TEMPER_ALIAS = { boldness: 'bold', calmness: 'calm', curiosity: 'curious', sociability: 'social' }
const alias = t => { const o = {}; for (const k in t ?? {}) o[TEMPER_ALIAS[k] ?? k] = t[k]; return o }

// The fifth argument (or an object in place of the label) holds optional extras:
// { label, group, axes: { robust, ornate, mature } }
const extras = (label, more) => label && typeof label === 'object' ? label : { label, ...more }
/** A number gene. `typical` is where the clade sits; 0.5 in the genome means exactly that. */
export const gene = (min, max, typical = (min + max) / 2, label, more) => ({ min, max, typical, ...extras(label, more) })
/** A whole-number gene. */
export const count = (min, max, typical = min, label, more) => ({ min, max, typical, ...extras(label, more), whole: true })
/** A choice gene. The first option is typical. */
export const choice = (options, label, more) => ({ options, ...extras(label, more) })

/**
 * Register a clade. Checks genes and archetypes so mistakes show at import time.
 * Optional `primary: true` makes it the clade a genome without one grows, and `sizeOf(input)` gives
 * the typical size in metres for a genome that names none (a clade whose individuals differ in kind).
 */
export function defineClade(clade) {
  for (const k of ['id', 'name', 'genes', 'size', 'grow']) if (!clade[k]) throw new TypeError(`Clade ${clade.id ?? '(no id)'} needs "${k}"`)
  if (!/^[a-z][a-z0-9_-]*$/.test(clade.id)) throw new TypeError(`Clade id "${clade.id}" must be lower case letters, digits, "_" or "-"`)
  const where = `Clade ${clade.id}`
  for (const [id, d] of Object.entries(clade.genes)) {
    if (d.options) { if (!Array.isArray(d.options) || !d.options.length) throw new TypeError(`${where}: choice gene "${id}" needs a list of options`) }
    else if (![d.min, d.max, d.typical].every(Number.isFinite) || d.min > d.typical || d.typical > d.max)
      throw new RangeError(`${where}: gene "${id}" needs numbers with min <= typical <= max, got ${d.min}, ${d.typical}, ${d.max}`)
  }
  const s = clade.size
  if (!(s.min > 0 && s.min <= s.typical && s.typical <= s.max)) throw new RangeError(`${where}: size needs 0 < min <= typical <= max, got ${s.min}, ${s.typical}, ${s.max}`)
  const names = new Set()
  for (const a of clade.archetypes ?? []) {
    if (!a.name) throw new TypeError(`${where}: every archetype needs a name`)
    if (names.has(a.name)) throw new TypeError(`${where}: two archetypes are called "${a.name}"`)
    names.add(a.name)
    for (const [id, v] of Object.entries(a.genes ?? {})) {
      const d = clade.genes[id]
      if (!d) throw new RangeError(`${where}: archetype "${a.name}" sets gene "${id}", which the clade does not have.${hint(id, Object.keys(clade.genes))}`)
      if (d.options) { if (!d.options.includes(v)) throw new RangeError(`${where}: archetype "${a.name}" sets "${id}" to ${JSON.stringify(v)}; options are ${JSON.stringify(d.options)}`) }
      else if (!(v >= d.min - 1e-9 && v <= d.max + 1e-9)) throw new RangeError(`${where}: archetype "${a.name}" sets "${id}" to ${v}, outside ${d.min} to ${d.max}`)
    }
  }
  CLADES.set(clade.id, Object.freeze(clade))
  return clade
}

/** Map a normalised gene to its value: 0 gives min, 0.5 typical, 1 max. */
export function readGene(def, x) {
  if (def.options) return def.options[Math.min(def.options.length - 1, Math.floor(clamp(x) * def.options.length))]
  const v = x < 0.5 ? lerp(def.min, def.typical, clamp(x) * 2) : lerp(def.typical, def.max, clamp(x) * 2 - 1)
  return def.whole ? Math.round(v) : v
}
/** The inverse, for writing archetypes in real units. */
export function writeGene(def, v) {
  if (def.options) { const i = def.options.indexOf(v); if (i < 0) throw new RangeError(`No option ${v}`); return (i + 0.5) / def.options.length }
  return v <= def.typical ? (v - def.min) / Math.max(1e-9, def.typical - def.min) / 2 : 0.5 + (v - def.typical) / Math.max(1e-9, def.max - def.typical) / 2
}

// How far one hidden axis at its limit moves a fully loaded gene, in normalised units.
const AXIS = 0.32
const words = id => id.toLowerCase().split(/[^a-z]+/).filter(Boolean)
const ROBUST = /^(bulk|mass|girth|thick|thickness|heavy|stout|muscle|muscles|brawn|broad|breadth|wide|width|depth|deep|chest|shoulder|shoulders|hump|belly|armor|armour|plate|plates|jaw|jowl|jowls|brow|keel|thigh|thighs|feet|foot|paw|paws|knuckle|knuckles|forearm|forearms|claw|claws|nails)$/
const GRACILE = /^(slender|thin|lean|gracile|delicate|slim)$/
const LONG = /^(length|long|reach|height|tall|span)$/
const LIMB = /^(leg|legs|limb|limbs|arm|arms|neck|tail|stilt|stilts|finger|fingers|digit|digits|forearm|forearms|shin|thigh)$/
const ORNATE = /^(horn|horns|antler|antlers|spines|spike|spikes|quill|quills|crest|crests|frill|frills|fin|fins|sail|sails|plume|plumes|tuft|tufts|mane|ruff|hood|dome|domes|lure|lures|streamer|streamers|glow|ornament|ornaments|barb|barbs|beard|tendril|tendrils|feather|feathers|casque|tusk|tusks|ear|ears|whisker|whiskers|gill|gills|wattle|dewlap|knob|knobs|boss|bosses|ridge|ridges|filament|filaments)$/

/** How a gene responds to the hidden axes. From the clade when given, otherwise read from its name. */
export function geneLoadings(id, def) {
  if (def.axes) return { robust: def.axes.robust ?? 0, ornate: def.axes.ornate ?? 0, mature: def.axes.mature ?? 0 }
  if (def.options) return { robust: 0, ornate: 0, mature: 0 }
  const w = words(id), has = re => w.some(x => re.test(x))
  let robust = 0, ornate = 0, mature = 0
  if (has(ROBUST) && !has(LONG)) robust += 0.8
  if (has(GRACILE)) robust -= 0.7
  if (has(LONG) && has(LIMB)) robust -= 0.35
  if (has(ORNATE)) { ornate += 0.8; mature += 0.4 }
  if (robust > 0) mature += 0.25
  return { robust, ornate, mature }
}

const humanLabel = id => {
  const w = id.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[.\-_ ]+/).filter(Boolean).map(s => s.toLowerCase())
  if (w[w.length - 1] === 'count' && w.length > 1) return cap(`${w.slice(0, -1).join(' ')} count`)
  return cap(w.join(' '))
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
const groupOf = (id, def) => def.group ?? (id.includes('.') ? id.slice(0, id.indexOf('.')) : id)

/**
 * Gene descriptions for building sliders and editors:
 * [{ id, label, group, kind: 'number' | 'count' | 'choice', min, max, typical, step, options, axes }]
 */
export function describeGenes(cladeId) {
  const clade = cladeOf(cladeId)
  return Object.entries(clade.genes).map(([id, d]) => {
    const out = { id, label: d.label ?? humanLabel(id), group: groupOf(id, d) }
    if (d.options) Object.assign(out, { kind: 'choice', options: [...d.options], typical: d.options[0] })
    else Object.assign(out, { kind: d.whole ? 'count' : 'number', min: d.min, max: d.max, typical: d.typical, step: d.whole ? 1 : niceStep(d.max - d.min) })
    out.axes = geneLoadings(id, d)
    return out
  })
}
const niceStep = range => 10 ** Math.floor(Math.log10(Math.max(1e-6, range) / 100))

/** Gene groups that are inherited together, as { group: [geneIds] }. */
export function geneGroups(cladeId) {
  const clade = cladeOf(cladeId), out = {}
  for (const [id, d] of Object.entries(clade.genes)) (out[groupOf(id, d)] ??= []).push(id)
  return out
}

/** A genome's genes in real units (what grow() hands the clade, before planet rules). */
export function geneValues(genome) {
  const g = resolveGenome(genome), clade = CLADES.get(g.clade), out = {}
  for (const id of Object.keys(clade.genes)) out[id] = readGene(clade.genes[id], g.genes[id])
  return out
}

function cladeOf(id) {
  const clade = CLADES.get(id)
  if (!clade) {
    const ids = [...CLADES.keys()].sort()
    throw new RangeError(`Unknown clade "${id}".${hint(id, ids)} Known clades: ${ids.join(', ') || 'none (import a clade first)'}`)
  }
  return clade
}

function seedOf(seed) {
  if (seed === undefined || seed === null) return hash(1)
  if (typeof seed === 'number') {
    if (!Number.isFinite(seed)) throw new TypeError(`seed must be a finite number or a string, got ${seed}`)
    return seed >>> 0
  }
  if (typeof seed === 'string') return hash(seed)
  throw new TypeError(`seed must be a number or a string, got ${typeof seed}`)
}

const isObj = v => v && typeof v === 'object' && !Array.isArray(v)
function unit(v, what, lo = 0, hi = 1) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`${what} must be a number from ${lo} to ${hi}, got ${JSON.stringify(v)}`)
  if (v < lo - 1e-6 || v > hi + 1e-6) throw new RangeError(`${what} is ${v}; it must lie from ${lo} to ${hi}`)
  return clamp(v, lo, hi)
}
const FIELDS = ['v', 'clade', 'archetype', 'seed', 'size', 'age', 'sex', 'axes', 'genes', 'units', 'variation', 'skin', 'temper', 'planet', 'niche', 'domain', 'name']

/**
 * Fill in a partial genome. Same input, same genome, on every machine, and
 * resolving a resolved genome gives it back unchanged.
 *
 * input: { clade, seed, archetype, size (m), age (0 newborn, 0.6 adult, 1 elder), sex (0 or 1),
 *          genes: { id: 0..1 }, units: { id: real value or option }, axes: { robust, ornate },
 *          variation (1 normal spread, 0 the archetype exactly), skin, temper, planet, niche, domain, name }
 * options: { strict } when false, unknown genes and archetypes are dropped instead of throwing.
 */
export function resolveGenome(input = {}, { strict = true } = {}) {
  if (!isObj(input)) throw new TypeError(`A genome is an object such as { clade: 'hexhorn', seed: 7 }, got ${JSON.stringify(input)}`)
  if (input.v !== undefined && !(Number.isInteger(input.v) && input.v >= 1)) throw new TypeError(`genome.v must be a whole number, got ${JSON.stringify(input.v)}`)
  if (input.v > GENOME_VERSION) throw new RangeError(`This genome uses format ${input.v}, written by a newer CreatureJS. This version reads format ${GENOME_VERSION} and older`)
  for (const k of Object.keys(input)) if (!FIELDS.includes(k)) {
    const near = FIELDS.find(f => editDistance(k, f) <= (f.length > 4 ? 2 : 1))
    if (near && strict) throw new TypeError(`Unknown genome field "${k}". Did you mean "${near}"?`)
  }
  const seed = seedOf(input.seed), rng = new Rng(seed), ids = [...CLADES.keys()].sort()
  if (!ids.length) throw new Error('No clades are registered. Import the clades (src/clades/index.js) before resolving genomes')
  // a genome that names no clade grows the primary clade when one is registered (the wild inventor), else any
  const primary = ids.find(id => CLADES.get(id).primary)
  const clade = cladeOf(input.clade ?? primary ?? rng.fork('clade').pick(ids))

  const types = clade.archetypes?.length ? clade.archetypes : [{ name: 'typical', genes: {} }]
  let type = input.archetype == null ? null : types.find(a => a.name === input.archetype)
  if (input.archetype != null && !type && strict)
    throw new RangeError(`${clade.id} has no archetype "${input.archetype}".${hint(input.archetype, types.map(t => t.name))} Archetypes: ${types.map(t => t.name).join(', ')}`)
  type ??= rng.fork('archetype').pick(types)

  const spread = input.variation === undefined ? 1 : unit(input.variation, 'variation', 0, 4)
  if (input.axes !== undefined && !isObj(input.axes)) throw new TypeError('genome.axes must be an object such as { robust: 0.3, ornate: -0.2 }')
  const axes = {}
  for (const a of AXES) {
    const v = input.axes?.[a]
    axes[a] = v !== undefined ? roundTo(unit(v, `axes.${a}`, -1, 1), 2)
      : roundTo(clamp(rng.fork('axis:' + a).bell() * 0.45 * spread + (type.axes?.[a] ?? 0), -1, 1), 2)
  }
  const age = input.age !== undefined ? roundTo(unit(input.age, 'age'), 2) : roundTo(clamp(0.6 + rng.fork('age').bell() * 0.09 * spread, 0.42, 0.92), 2)

  const given = input.genes ?? {}, units = input.units ?? {}
  for (const [what, set] of [['genes', given], ['units', units]]) {
    if (!isObj(set)) throw new TypeError(`genome.${what} must be an object of gene values such as { "legs.length": 0.7 }`)
    if (strict) for (const k of Object.keys(set)) if (!clade.genes[k])
      throw new RangeError(`${clade.id} has no gene "${k}".${hint(k, Object.keys(clade.genes))} Genes: ${Object.keys(clade.genes).join(', ')}`)
  }
  const mature = clamp((age - 0.6) / 0.25, -1, 1), genes = {}
  for (const id of Object.keys(clade.genes)) {
    const def = clade.genes[id]
    let x
    if (given[id] !== undefined) {
      if (typeof given[id] !== 'number' || !Number.isFinite(given[id])) throw new TypeError(`Gene "${id}" must be a number from 0 to 1, got ${JSON.stringify(given[id])}`)
      if (given[id] < -1e-6 || given[id] > 1 + 1e-6) throw new RangeError(`Gene "${id}" is ${given[id]}. Genes are normalised from 0 to 1 (0.5 is typical for the clade); pass real values in "units" instead`)
      x = given[id]
    } else if (units[id] !== undefined) {
      const v = units[id]
      if (def.options && !def.options.includes(v)) throw new RangeError(`Gene "${id}" has no option ${JSON.stringify(v)}. Options: ${JSON.stringify(def.options)}`)
      if (!def.options && (typeof v !== 'number' || v < def.min - 1e-9 || v > def.max + 1e-9)) throw new RangeError(`Gene "${id}" takes ${def.min} to ${def.max} in real units, got ${JSON.stringify(v)}`)
      x = writeGene(def, v)
    } else {
      const r = rng.fork('gene:' + id), set = type.genes && id in type.genes
      if (def.options) x = set ? writeGene(def, type.genes[id]) : r.next()
      else {
        const L = geneLoadings(id, def), base = set ? writeGene(def, type.genes[id]) : 0.5
        x = base + spread * (r.bell() * 0.07 + AXIS * (L.robust * axes.robust + L.ornate * axes.ornate + L.mature * mature))
      }
    }
    genes[id] = roundTo(clamp(x), 3)
  }

  const planet = plain(resolvePlanet(input.planet ?? null), 'planet')
  const s = clade.size, mods = planetMods(planet), medium = clade.medium ?? 'land'
  const limit = !mods ? 1 : medium === 'air' ? mods.maxFlier : medium === 'sea' ? 1 : medium === 'amphibious' ? Math.sqrt(mods.sizeLimit) : mods.sizeLimit
  let size
  if (input.size !== undefined) {
    if (typeof input.size !== 'number' || !(input.size > 0) || !Number.isFinite(input.size)) throw new TypeError(`size is in metres and must be above 0, got ${JSON.stringify(input.size)}`)
    size = clamp(input.size, s.min, s.max)
  } else {
    const r = rng.fork('size'), own = clade.sizeOf?.({ ...input, seed })
    size = (own ?? type.size ?? s.typical) * Math.sqrt(limit) * (1 + r.bell() * 0.08 * spread) * (1 + 0.05 * axes.robust)
    size = clamp(size, s.min, Math.max(s.min, s.max * Math.min(1, limit)))
  }
  size = roundSig(size, 4)

  let sex
  if (input.sex === undefined) sex = rng.fork('sex').chance() ? 1 : 0
  else if (input.sex === 0 || input.sex === 1) sex = input.sex
  else throw new TypeError(`sex must be 0 or 1, got ${JSON.stringify(input.sex)}`)

  for (const k of ['skin', 'temper']) if (input[k] !== undefined && input[k] !== null && !isObj(input[k])) throw new TypeError(`genome.${k} must be an object`)
  const skin = { ...plain(type.skin, 'skin'), ...plain(input.skin, 'skin') }
  let temper
  if (input.temper) temper = plain(input.temper, 'temper')
  else {
    temper = {}
    const base = { ...TEMPER, ...alias(clade.temper), ...alias(type.temper) }, r = rng.fork('temper')
    for (const k of Object.keys(base).sort()) {
      const v = base[k], d = r.bell() * 0.08 * spread
      if (typeof v === 'number' && v >= 0 && v <= 1) temper[k] = roundTo(clamp(v + d), 3)
    }
  }

  const out = { v: GENOME_VERSION, clade: clade.id, archetype: type.name, seed, size, age, sex, axes, genes, skin, temper }
  if (input.niche != null) {
    if (!NICHES.includes(input.niche)) throw new RangeError(`Unknown niche "${input.niche}".${hint(input.niche, NICHES)} Niches: ${NICHES.join(', ')}`)
    out.niche = input.niche
  }
  if (input.domain != null) {
    if (!DOMAINS.includes(input.domain)) throw new RangeError(`Unknown domain "${input.domain}".${hint(input.domain, DOMAINS)} Domains: ${DOMAINS.join(', ')}`)
    out.domain = input.domain
  }
  if (input.name != null) {
    const n = typeof input.name === 'string' ? { common: input.name } : input.name
    if (!isObj(n) || typeof n.common !== 'string') throw new TypeError('genome.name is a string or { common, binomial }')
    out.name = n.binomial ? { common: n.common, binomial: String(n.binomial) } : { common: n.common }
  }
  out.planet = planet
  return out
}

/** Genome to BodyPlan. */
export function grow(input) {
  const genome = resolveGenome(input)
  const clade = CLADES.get(genome.clade), b = new PlanBuilder({ genome, clade: clade.id }), rng = new Rng(genome.seed)
  const allo = allometry(genome.size, { medium: clade.medium, planet: genome.planet, age: genome.age })
  const ctx = { genome, size: genome.size, age: genome.age, sex: genome.sex, planet: genome.planet, axes: genome.axes, niche: genome.niche, domain: genome.domain, allo, rng: label => rng.fork('grow:' + label) }
  const factor = genome.planet ? planetFactors(clade, genome, ctx) : {}
  const g = id => {
    const def = clade.genes[id]
    if (!def) throw new RangeError(`${clade.id} has no gene "${id}".${hint(id, Object.keys(clade.genes))}`)
    const v = readGene(def, genome.genes[id]), f = factor[id]
    return f === undefined ? v : def.whole ? Math.round(v * f) : v * f
  }
  const end = clade.grow(b, g, ctx) ?? {}
  const plan = b.finish({ size: genome.size, measure: clade.measure ?? 'length', ...end })
  plan.skin = { ...(clade.skin?.(g, ctx) ?? {}), ...genome.skin }
  plan.allo = ctx.allo
  plan.temper = { ...clade.temper, ...genome.temper }
  return plan
}

// A planet stretches legs (gravity), girth (cold), ears and frills (heat) and
// wings (thin air). A clade that reads allo.limbLength, allo.bulk,
// allo.appendage or allo.wing applies that rule itself; for the others grow
// scales the genes whose names match, so every clade reacts and none twice.
const READS = new WeakMap()
function allometryReads(clade, genome, ctx) {
  if (READS.has(clade)) return READS.get(clade)
  const seen = new Set(), allo = new Proxy(ctx.allo, { get(t, k) { seen.add(k); return t[k] } })
  try { clade.grow(new PlanBuilder({ genome, clade: clade.id }), id => readGene(clade.genes[id], genome.genes[id]), { ...ctx, allo }) } catch { /* only the reads matter */ }
  READS.set(clade, seen)
  return seen
}
const RULES = [
  ['limbLength', /^(leg|legs|limb|limbs|stilt|stilts|shin|thigh)$/, /^(length|long|reach|height)$/],
  ['bulk', /^(body|trunk|torso)$/, /^(bulk|girth)$/],
  ['appendage', /^(ear|ears|sail|sails|frill|frills|fin|fins|plume|plumes|hood|ruff|dome|domes|crest|gill|gills)$/, /^(length|long|size|span|height|area)$/],
  ['wing', /^(wing|wings)$/, /^(length|span|size|area)$/]
]
function planetFactors(clade, genome, ctx) {
  const reads = allometryReads(clade, genome, ctx), mods = planetMods(genome.planet), out = {}
  const share = { land: 1, burrower: 1, amphibious: 0.6, air: 0.5, sea: 0.1 }[clade.medium ?? 'land'] ?? 1
  for (const [id, d] of Object.entries(clade.genes)) {
    if (d.options || !(d.min > 0)) continue
    const w = words(id)
    for (const [k, part, attr] of RULES) {
      if (reads.has(k) || !w.some(x => part.test(x)) || !w.some(x => attr.test(x))) continue
      const f = k === 'limbLength' ? 1 + (mods.limbLength - 1) * share : k === 'wing' ? Math.sqrt(mods.wingArea) : mods[k]
      if (f !== 1) out[id] = f
      break
    }
  }
  return out
}
