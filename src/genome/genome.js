// A genome is small JSON: a clade, a seed, a size and genes from 0 to 1.
// Genes are normalised so that breeding, mutation and sliders never leave the clade's range.

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'
import { PlanBuilder } from '../core/plan.js'
import { allometry } from './allometry.js'

export const CLADES = new Map()

/** A number gene. `typical` is where the clade sits; 0.5 in the genome means exactly that. */
export const gene = (min, max, typical = (min + max) / 2, label) => ({ min, max, typical, label })
/** A whole-number gene. */
export const count = (min, max, typical = min, label) => ({ min, max, typical, label, whole: true })
/** A choice gene. The first option is typical. */
export const choice = (options, label) => ({ options, label })

export function defineClade(clade) {
  for (const k of ['id', 'name', 'genes', 'size', 'grow']) if (!clade[k]) throw new TypeError(`Clade needs ${k}`)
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

/** Fill in a partial genome. Same input, same genome, on every machine. */
export function resolveGenome(input = {}) {
  const seed = typeof input.seed === 'number' ? input.seed >>> 0 : hash(input.seed ?? 1)
  const rng = new Rng(seed), ids = [...CLADES.keys()]
  const clade = CLADES.get(input.clade ?? rng.fork('clade').pick(ids))
  if (!clade) throw new RangeError(`Unknown clade "${input.clade}". Known: ${ids.join(', ')}`)
  const types = clade.archetypes ?? [{ name: 'typical', genes: {} }]
  const type = types.find(a => a.name === input.archetype) ?? rng.fork('archetype').pick(types)
  const spread = input.variation ?? 1, genes = {}
  for (const id of Object.keys(clade.genes)) {
    const def = clade.genes[id], r = rng.fork('gene:' + id), base = type.genes && id in type.genes ? writeGene(def, type.genes[id]) : 0.5
    const wobble = def.options ? 0 : r.bell() * 0.13 * spread
    const free = def.options && !(type.genes && id in type.genes) ? r.next() : base
    genes[id] = Math.round(clamp(input.genes?.[id] ?? free + wobble) * 1e4) / 1e4
  }
  const r = rng.fork('size'), s = clade.size
  const size = input.size ?? type.size ?? s.typical * (1 + r.bell() * 0.08 * spread)
  return {
    v: 1, clade: clade.id, archetype: type.name, seed, size: clamp(size, s.min, s.max), age: input.age ?? 0.6, sex: input.sex ?? (rng.fork('sex').chance() ? 1 : 0),
    genes, skin: { ...type.skin, ...input.skin }, planet: input.planet ?? null
  }
}

/** Genome to BodyPlan. */
export function grow(input) {
  const genome = input.v === 1 && input.genes && CLADES.get(input.clade) && Object.keys(CLADES.get(input.clade).genes).every(k => k in input.genes) ? input : resolveGenome(input)
  const clade = CLADES.get(genome.clade), b = new PlanBuilder({ genome, clade: clade.id }), rng = new Rng(genome.seed)
  const g = id => { const def = clade.genes[id]; if (!def) throw new RangeError(`${clade.id} has no gene "${id}"`); return readGene(def, genome.genes[id]) }
  const ctx = { genome, size: genome.size, age: genome.age, sex: genome.sex, planet: genome.planet, allo: allometry(genome.size, { medium: clade.medium, gravity: genome.planet?.gravity, age: genome.age }), rng: label => rng.fork('grow:' + label) }
  const end = clade.grow(b, g, ctx) ?? {}
  const plan = b.finish({ size: genome.size, measure: clade.measure ?? 'length', ...end })
  plan.skin = { ...(clade.skin?.(g, ctx) ?? {}), ...genome.skin }
  plan.allo = ctx.allo
  plan.temper = { ...clade.temper, ...genome.temper }
  return plan
}
