// Names, sizes and the short facts line under the species name.

import { CLADES, resolveGenome } from '../src/genome/genome.js'
import { nameSpecies } from '../src/genome/names.js'

/** A genome with a name, keeping one it already has. */
export function named(genome) {
  const g = resolveGenome(genome)
  if (g.name) return g
  try { return resolveGenome({ ...g, name: nameSpecies(g) }) } catch { return g }
}

/** A length for people: 3.2 cm, 45 cm, 2.7 m, 34 m. */
export function fmtSize(m) {
  if (m < 0.1) return `${(m * 100).toFixed(1).replace(/\.0$/, '')} cm`
  if (m < 1) return `${Math.round(m * 100)} cm`
  if (m < 10) return `${m.toFixed(1).replace(/\.0$/, '')} m`
  return `${Math.round(m)} m`
}

/** A mass for people: 40 g, 12 kg, 3.4 tonnes. */
export function fmtMass(kg) {
  if (kg < 1) return `${Math.max(1, Math.round(kg * 1000))} g`
  if (kg < 1000) return `${Math.round(kg)} kg`
  const t = kg / 1000
  return t < 10 ? `${t.toFixed(1).replace(/\.0$/, '')} tonnes` : `${Math.round(t).toLocaleString('en')} tonnes`
}

const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s

/** The facts line: clade, size and the archetype or niche. */
export function factsOf(genome) {
  const clade = CLADES.get(genome.clade), measure = { length: 'long', height: 'tall', span: 'across' }[clade?.measure ?? 'length'] ?? 'long'
  const out = [clade?.name ?? cap(genome.clade), `${fmtSize(genome.size)} ${measure}`]
  if (genome.niche) out.push(cap(genome.niche))
  else if (genome.archetype && genome.archetype !== 'typical') out.push(cap(genome.archetype))
  return out
}
