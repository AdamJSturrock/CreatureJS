// Genomes as short URL-safe strings, for links, saves and chat.
//   x1.hexhorn.<core>[.<extras>]
// core is packed bits in base64url: a gene-set check, seed, size, age, sex,
// archetype, axes and every gene at the same 1/1000 steps the genome uses, so
// decode(encode(g)) equals g exactly. extras is base64url JSON holding only what
// differs from what the core would resolve to (custom skin, temperament,
// planet, niche, name).

import { hash } from '../core/rng.js'
import { CLADES, resolveGenome, AXES } from './genome.js'
import { makePlanet, WORLDS } from './planet.js'
import { toBase64, fromBase64, stableJson, fromSig } from './util.js'

const FORMAT = 'x1'

class Writer {
  constructor() { this.bytes = []; this.acc = 0; this.n = 0 }
  put(v, bits) {
    for (let i = bits - 1; i >= 0; i--) {
      this.acc = this.acc << 1 | (v >>> i & 1)
      if (++this.n === 8) { this.bytes.push(this.acc); this.acc = 0; this.n = 0 }
    }
  }
  done() { if (this.n) this.bytes.push(this.acc << 8 - this.n); return Uint8Array.from(this.bytes) }
}
class Reader {
  constructor(bytes) { this.bytes = bytes; this.i = 0 }
  get(bits) {
    let v = 0
    for (let k = 0; k < bits; k++, this.i++) {
      const byte = this.bytes[this.i >> 3]
      if (byte === undefined) throw new SyntaxError('This genome code is cut short')
      v = v * 2 + (byte >> 7 - (this.i & 7) & 1)
    }
    return v
  }
}

const signature = clade => hash(clade.id + ':' + Object.keys(clade.genes).join(',')) & 0xfff
const archetypes = clade => clade.archetypes?.length ? clade.archetypes : [{ name: 'typical' }]
const same = (a, b) => stableJson(a ?? null) === stableJson(b ?? null)

/** A genome (or partial genome) as a short URL-safe string. */
export function encodeGenome(input) {
  const g = resolveGenome(input), clade = CLADES.get(g.clade), types = archetypes(clade)
  const w = new Writer()
  w.put(signature(clade), 12)
  w.put(g.seed >>> 0, 32)
  let e = Math.floor(Math.log10(g.size)) - 3, m = Math.round(e < 0 ? g.size * 10 ** -e : g.size / 10 ** e)
  if (m >= 10000) { m = Math.round(m / 10); e++ }
  if (e + 6 < 0 || e + 6 > 7) throw new RangeError(`Size ${g.size} m cannot be encoded (0.001 to 99990 m)`)
  w.put(m, 14); w.put(e + 6, 3)
  w.put(Math.round(g.age * 100), 7)
  w.put(g.sex, 1)
  const ai = types.findIndex(t => t.name === g.archetype)
  w.put(ai >= 0 && ai < 31 ? ai : 31, 5)
  for (const a of AXES) w.put(Math.round(g.axes[a] * 100) + 100, 8)
  for (const id of Object.keys(clade.genes)) w.put(Math.round(g.genes[id] * 1000), 10)

  const core = { clade: g.clade, seed: g.seed, size: g.size, age: g.age, sex: g.sex, axes: g.axes, genes: g.genes, archetype: ai >= 0 && ai < 31 ? g.archetype : undefined }
  const base = resolveGenome(ai >= 0 && ai < 31 ? core : { ...core, archetype: undefined }, { strict: false })
  const extra = {}
  if (!(ai >= 0 && ai < 31)) extra.archetype = g.archetype
  const skin = {}
  for (const k of Object.keys(g.skin)) if (!same(g.skin[k], base.skin[k])) skin[k] = g.skin[k]
  if (Object.keys(skin).length) extra.skin = skin
  if (!same(g.temper, base.temper)) extra.temper = g.temper
  for (const k of ['niche', 'domain', 'name']) if (g[k] !== undefined) extra[k] = g[k]
  if (g.planet) extra.planet = shortPlanet(g.planet)
  const parts = [FORMAT, g.clade, toBase64(w.done())]
  if (Object.keys(extra).length) parts.push(toBase64(new TextEncoder().encode(JSON.stringify(extra))))
  return parts.join('.')
}

function shortPlanet(p) {
  const preset = Object.keys(WORLDS).find(k => same(WORLDS[k], p.world))
  const short = { seed: p.seed, world: preset ?? p.world }
  const rebuilt = makePlanet({ seed: p.seed, world: p.world })
  if (p.name !== rebuilt.name) short.name = p.name
  if (!same({ ...rebuilt, name: p.name }, p)) return p
  return short
}

/** The genome back from encodeGenome's string. Throws a clear error on a damaged or foreign code. */
export function decodeGenome(code) {
  if (typeof code !== 'string') throw new TypeError('decodeGenome takes the string made by encodeGenome')
  const parts = code.trim().split('.')
  if (parts[0] !== FORMAT) throw new SyntaxError(`Not a CreatureJS genome code (it should start with "${FORMAT}.")`)
  if (parts.length < 3 || parts.length > 4) throw new SyntaxError('A genome code has three or four parts separated by dots')
  const clade = CLADES.get(parts[1])
  if (!clade) throw new RangeError(`This code is for clade "${parts[1]}", which is not loaded. Known clades: ${[...CLADES.keys()].sort().join(', ')}`)
  const r = new Reader(fromBase64(parts[2]))
  if (r.get(12) !== signature(clade)) throw new RangeError(`This code was made with a different version of the ${clade.id} clade (its genes have changed since)`)
  const seed = r.get(32), m = r.get(14), e = r.get(3) - 6
  const age = r.get(7) / 100, sex = r.get(1), ai = r.get(5)
  const axes = {}
  for (const a of AXES) axes[a] = (r.get(8) - 100) / 100
  const genes = {}
  for (const id of Object.keys(clade.genes)) genes[id] = Math.min(1000, r.get(10)) / 1000
  let extra = {}
  if (parts[3]) {
    try { extra = JSON.parse(new TextDecoder().decode(fromBase64(parts[3]))) } catch { throw new SyntaxError('The extras part of this genome code is damaged') }
  }
  const types = archetypes(clade)
  const archetype = extra.archetype ?? (ai < 31 ? types[ai]?.name : undefined)
  return resolveGenome({ clade: clade.id, seed, size: fromSig(m, e), age, sex, axes, genes, ...extra, archetype }, { strict: false })
}
