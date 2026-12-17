// Breeding and mutation.
//
// Genes travel in linked groups (by default the part before the dot: every
// 'head.*' gene goes together). Each group is either blended, with one weight
// for the whole group, or inherited from one parent nearly whole (dominant),
// so a child reads as a mix of recognisable features rather than an average.
// Choice genes are always dominant.
//
// Between clades the child takes the mother's clade (first argument). Genes
// whose names both clades share are inherited as usual; the father's skin,
// temperament and his head and ornament genes, where the names match, win.

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'
import { CLADES, resolveGenome, geneLoadings, AXES } from './genome.js'
import { roundTo, roundSig } from './util.js'

const groupOf = (id, def) => def.group ?? (id.includes('.') ? id.slice(0, id.indexOf('.')) : id)
const HEAD = /^(head|skull|snout|muzzle|jaw|jaws|eye|eyes|brow|beak|casque|mouth|face|crest|horn|horns|ear|ears)$/

/**
 * A child of two genomes.
 * options: seed (number or string), mutation (strength, default 0.03), rate (share of genes that mutate, default 0.25), age.
 * Returns a full genome.
 */
export function breed(mother, father, { seed = 0, mutation = 0.03, rate = 0.25, age } = {}) {
  const a = resolveGenome(mother), b = resolveGenome(father)
  const rng = new Rng(hash(`breed/${a.seed}/${b.seed}/${seed}`))
  const clade = CLADES.get(a.clade), other = CLADES.get(b.clade), cross = a.clade !== b.clade
  const genes = {}, groups = {}

  for (const [id, def] of Object.entries(clade.genes)) (groups[groupOf(id, def)] ??= []).push(id)
  for (const [group, ids] of Object.entries(groups)) {
    const r = rng.fork('group:' + group)
    const dominant = r.chance(0.45), fromB = r.chance(0.5)
    const w = dominant ? (fromB ? 0.88 : 0.12) : clamp(0.5 + r.bell() * 0.14, 0.2, 0.8)
    for (const id of ids) {
      const def = clade.genes[id], shared = id in b.genes && other.genes[id] && sameKind(def, other.genes[id])
      if (!shared) { genes[id] = a.genes[id]; continue }
      let k = w
      // Across clades the father's face and ornament carry over.
      if (cross && (HEAD.test(group) || geneLoadings(id, def).ornate > 0.3)) k = 0.85
      if (def.options) genes[id] = r.fork(id).chance(k) ? b.genes[id] : a.genes[id]
      else genes[id] = lerp(a.genes[id], b.genes[id], k)
    }
  }

  const m = rng.fork('mutation')
  for (const id of Object.keys(genes)) {
    const r = m.fork(id)
    if (r.chance(rate)) genes[id] = clade.genes[id].options ? (r.chance(0.15) ? r.next() : genes[id]) : genes[id] + r.bell() * mutation
    genes[id] = roundTo(clamp(genes[id]), 4)
  }

  const axes = {}
  for (const k of AXES) axes[k] = roundTo(clamp((a.axes[k] + b.axes[k]) / 2 + rng.fork('axis:' + k).bell() * 0.08, -1, 1), 2)

  // Size: geometric mean, with the father's size first moved into the mother's clade range.
  const s = clade.size, lb = cross ? place(b.size, other.size, s) : b.size
  const size = roundSig(clamp(Math.exp((Math.log(a.size) + Math.log(lb)) / 2) * (1 + rng.fork('size').bell() * 0.04), s.min, s.max), 4)

  const skin = cross ? { ...a.skin, ...b.skin } : blendSkin(a.skin, b.skin, rng.fork('skin'))
  const temper = {}
  for (const k of new Set([...Object.keys(a.temper), ...Object.keys(b.temper)])) {
    const x = a.temper[k], y = b.temper[k]
    temper[k] = typeof x === 'number' && typeof y === 'number' ? roundTo(cross ? lerp(x, y, 0.75) : lerp(x, y, rng.fork('temper:' + k).range(0.3, 0.7)), 3) : y ?? x
  }

  const near = distance(genes, a.genes) <= distance(genes, b.genes) || cross ? a : b
  const child = {
    clade: clade.id, archetype: near.clade === clade.id ? near.archetype : a.archetype,
    seed: hash(`child/${a.seed}/${b.seed}/${seed}`), size, age: age ?? 0.6, sex: rng.fork('sex').chance() ? 1 : 0,
    axes, genes, skin, temper, planet: a.planet ?? b.planet
  }
  if (!cross && a.niche && a.niche === b.niche) child.niche = a.niche
  if (!cross && a.domain && a.domain === b.domain) child.domain = a.domain
  if (!cross && a.name && b.name && a.name.common === b.name.common) child.name = a.name
  return resolveGenome(child)
}

const sameKind = (x, y) => !!x.options === !!y.options

// Where a size sits in one clade's range (on a log scale), moved to another's.
function place(size, from, to) {
  const t = clamp((Math.log(size) - Math.log(from.min)) / Math.max(1e-9, Math.log(from.max) - Math.log(from.min)))
  return Math.exp(lerp(Math.log(to.min), Math.log(to.max), t))
}

function blendSkin(a, b, rng) {
  const out = {}
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k], y = b[k]
    if (x === undefined || y === undefined) out[k] = x ?? y
    else if (typeof x === 'number' && typeof y === 'number') out[k] = roundTo(lerp(x, y, rng.fork(k).range(0.3, 0.7)), 4)
    else if (k === 'palette' && x && y && typeof x === 'object') out[k] = blendSkin(x, y, rng.fork(k))
    else out[k] = rng.fork(k).chance() ? y : x
  }
  return out
}

/** Distance between two gene sets over the genes they share, 0 to 1. */
export function distance(a, b) {
  const ga = a.genes ?? a, gb = b.genes ?? b
  let s = 0, n = 0
  for (const k of Object.keys(ga)) if (k in gb) { s += (ga[k] - gb[k]) ** 2; n++ }
  return n ? Math.sqrt(s / n) : 1
}

/**
 * A mutated copy. rate: share of genes that change (default 0.2).
 * strength: typical change in normalised units (default 0.08). seed: which mutation.
 */
export function mutate(genome, { rate = 0.2, strength = 0.08, seed = 0 } = {}) {
  const g = resolveGenome(genome), clade = CLADES.get(g.clade), rng = new Rng(hash(`mutate/${g.seed}/${seed}`))
  const genes = {}
  for (const id of Object.keys(g.genes)) {
    const r = rng.fork(id), def = clade.genes[id]
    let x = g.genes[id]
    if (r.chance(rate)) x = def.options ? (r.chance(0.3) ? r.next() : x) : x + r.bell() * strength
    genes[id] = roundTo(clamp(x), 4)
  }
  const r = rng.fork('size')
  const size = r.chance(rate) ? roundSig(clamp(g.size * (1 + r.bell() * strength * 0.5), clade.size.min, clade.size.max), 4) : g.size
  return resolveGenome({ ...g, genes, size })
}

/**
 * Another individual of the same species: the same clade, skin, name and
 * planet, with its own build, size, age and temperament around the species.
 * options: seed, spread (1 normal), age (default: an adult age), sex.
 */
export function individual(species, { seed = 1, spread = 1, age, sex } = {}) {
  const g = resolveGenome(species), clade = CLADES.get(g.clade), rng = new Rng(hash(`individual/${g.seed}/${seed}`))
  const dr = rng.fork('robust').bell() * 0.3 * spread, dor = rng.fork('ornate').bell() * 0.3 * spread
  const a = age ?? roundTo(clamp(0.6 + rng.fork('age').bell() * 0.1 * spread, 0.4, 0.95), 2)
  const genes = {}
  for (const [id, def] of Object.entries(clade.genes)) {
    if (def.options) { genes[id] = g.genes[id]; continue }
    const L = geneLoadings(id, def)
    genes[id] = roundTo(clamp(g.genes[id] + 0.2 * (L.robust * dr + L.ornate * dor + L.mature * clamp((a - g.age) / 0.25, -1, 1)) + rng.fork(id).bell() * 0.035 * spread), 4)
  }
  const temper = {}
  for (const [k, v] of Object.entries(g.temper)) temper[k] = typeof v === 'number' ? roundTo(clamp(v + rng.fork('temper:' + k).bell() * 0.06 * spread), 3) : v
  const grown = clamp(a / 0.6, 0.25, 1)
  const size = roundSig(clamp(g.size * (1 + rng.fork('size').bell() * 0.07 * spread) * (a < 0.6 ? grown : 1), clade.size.min, clade.size.max), 4)
  return resolveGenome({
    ...g, seed: hash(`ind/${g.seed}/${seed}`), genes, temper, size, age: a, sex: sex ?? (rng.fork('sex').chance() ? 1 : 0),
    axes: { robust: roundTo(clamp(g.axes.robust + dr, -1, 1), 2), ornate: roundTo(clamp(g.axes.ornate + dor, -1, 1), 2) }
  })
}

/** A group of individuals of one species. young: share of juveniles (default 0.25). */
export function herd(species, count, { seed = 1, young = 0.25, spread = 1 } = {}) {
  const rng = new Rng(hash(`herd/${seed}`))
  return Array.from({ length: count }, (_, i) => {
    const r = rng.fork('member:' + i)
    return individual(species, { seed: hash(`${seed}/${i}`), spread, age: r.chance(young) ? roundTo(r.range(0.12, 0.34), 2) : undefined })
  })
}
