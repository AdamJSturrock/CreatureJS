// Genomes, codes, breeding, planets, names, field guides and the catalog.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import '../src/clades/index.js'
import { CLADES, resolveGenome, grow, describeGenes, defineClade, geneValues, readGene } from '../src/genome/genome.js'
import { encodeGenome, decodeGenome } from '../src/genome/codec.js'
import { breed, mutate, distance, herd } from '../src/genome/breed.js'
import { createBiosphere } from '../src/genome/biosphere.js'
import { makePlanet, worldModifiers, WORLDS } from '../src/genome/planet.js'
import { allometry } from '../src/genome/allometry.js'
import { nameSpecies, NameBook } from '../src/genome/names.js'
import { cleanWord } from '../src/genome/words.js'
import { fieldGuide, measurePlan } from '../src/genome/fieldGuide.js'
import { SPECIES, findSpecies, createPicker, speciesGenome } from '../src/genome/catalog.js'
import { hashJson } from '../src/genome/util.js'

const real = [...CLADES.keys()].sort()
const first = real.find(c => c !== 'stalker') ?? real[0]

// Synthetic clades so the biosphere has every domain to work with, whatever clades are loaded.
const base = CLADES.get('stalker') ?? CLADES.get(real[0])
const fake = (id, medium, size, ecology) => defineClade({ ...base, id, name: id, medium, size, ecology, archetypes: undefined })
fake('test-grazer', 'land', { min: 0.1, max: 30, typical: 3 }, { domains: ['land'], niches: ['grazer', 'browser'], covering: 'hide' })
fake('test-giant', 'land', { min: 8, max: 80, typical: 25 }, { domains: ['land'], niches: ['grazer'], covering: 'hide' })
fake('test-swimmer', 'sea', { min: 0.5, max: 80, typical: 10 }, { domains: ['sea'], niches: ['filterer', 'hunter'], covering: 'slick' })
fake('test-flier', 'air', { min: 0.3, max: 45, typical: 4 }, { domains: ['air'], niches: ['hunter', 'filterer', 'scavenger'], covering: 'feather' })
fake('test-wader', 'amphibious', { min: 1, max: 10, typical: 3 }, { domains: ['amphibious'], niches: ['ambusher', 'scavenger'], covering: 'slick' })

test('resolveGenome is deterministic, idempotent and survives JSON', () => {
  for (const clade of real) for (let seed = 1; seed <= 6; seed++) {
    const g = resolveGenome({ clade, seed, planet: seed % 2 ? 'heavy' : null })
    assert.deepEqual(resolveGenome({ clade, seed, planet: seed % 2 ? 'heavy' : null }), g)
    const back = resolveGenome(JSON.parse(JSON.stringify(g)))
    assert.equal(JSON.stringify(back), JSON.stringify(g), `${clade} ${seed}`)
    assert.equal(JSON.stringify(resolveGenome(g)), JSON.stringify(g))
    for (const v of Object.values(g.genes)) assert.equal(v, Math.round(v * 1e3) / 1e3)
  }
})

test('resolveGenome explains mistakes', () => {
  const genes = Object.keys(CLADES.get(first).genes), g0 = genes[0]
  assert.throws(() => resolveGenome({ clade: first.slice(0, -1) + 'x' }), /Did you mean "/)
  assert.throws(() => resolveGenome({ clade: first, genes: { [g0 + 'z']: 0.2 } }), new RegExp(`Did you mean "${g0.replace('.', '\\.')}"`))
  assert.throws(() => resolveGenome({ clade: first, genes: { [g0]: 1.4 } }), /normalised from 0 to 1/)
  assert.throws(() => resolveGenome({ clade: first, gene: {} }), /Did you mean "genes"/)
  assert.throws(() => resolveGenome({ clade: first, archetype: 'nope-such' }), /no archetype/)
  assert.throws(() => resolveGenome({ clade: first, size: -2 }), /metres/)
  assert.throws(() => resolveGenome({ clade: first, sex: 3 }), /sex/)
  assert.throws(() => resolveGenome({ clade: first, v: 99 }), /newer/)
  assert.throws(() => resolveGenome('hexhorn'), /object/)
  assert.throws(() => defineClade({ ...base, id: 'test-bad', archetypes: [{ name: 'a', genes: { 'no.such': 1 } }] }), /does not have/)
})

test('units are real values and describeGenes feeds sliders', () => {
  const d = describeGenes(first)
  assert.equal(d.length, Object.keys(CLADES.get(first).genes).length)
  const num = d.find(x => x.kind === 'number')
  assert.ok(num.min <= num.typical && num.typical <= num.max && num.label && num.group)
  const g = resolveGenome({ clade: first, seed: 1, units: { [num.id]: num.max } })
  assert.equal(g.genes[num.id], 1)
  assert.ok(Math.abs(geneValues(g)[num.id] - num.max) < 1e-9)
})

test('hidden axes move related genes together', () => {
  const clade = CLADES.get('stalker') ? 'stalker' : first
  const bulkGene = Object.keys(CLADES.get(clade).genes).find(k => /bulk/.test(k))
  const xs = [], ys = []
  for (let seed = 1; seed <= 80; seed++) { const g = resolveGenome({ clade, seed, archetype: CLADES.get(clade).archetypes?.[0]?.name }); xs.push(g.axes.robust); ys.push(g.genes[bulkGene]) }
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length, mx = mean(xs), my = mean(ys)
  const r = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0) * ys.reduce((s, y) => s + (y - my) ** 2, 0))
  assert.ok(r > 0.6, `robust axis and ${bulkGene} correlate at ${r.toFixed(2)}`)
  // Positive control: forcing the axis moves the gene the predicted way.
  const lo = resolveGenome({ clade, seed: 3, axes: { robust: -1, ornate: 0 } }), hi = resolveGenome({ clade, seed: 3, axes: { robust: 1, ornate: 0 } })
  assert.ok(hi.genes[bulkGene] > lo.genes[bulkGene] + 0.2)
  const plain = resolveGenome({ clade, seed: 3, variation: 0, archetype: CLADES.get(clade).archetypes?.[0]?.name })
  assert.equal(plain.axes.robust, 0)
})

test('genome codes are short and decode exactly', () => {
  for (const clade of real) for (let seed = 1; seed <= 8; seed++) {
    const g = resolveGenome({ clade, seed, age: seed === 3 ? 0.1 : undefined, planet: seed === 2 ? 'denseAir' : null, skin: seed === 4 ? { scheme: 'dusk' } : undefined, temper: seed === 5 ? { bold: 1 } : undefined })
    const code = encodeGenome(g)
    assert.match(code, /^[A-Za-z0-9._-]+$/)
    assert.deepEqual(decodeGenome(code), g, code)
    if (seed === 1) assert.ok(code.length < 100, code)
  }
  const code = encodeGenome({ clade: first, seed: 1 })
  assert.throws(() => decodeGenome(code.slice(0, 14)), /cut short|damaged|different version/)
  assert.throws(() => decodeGenome('hello'), /Not a CreatureJS genome code/)
})

test('a child resembles both parents', () => {
  const clade = first, types = CLADES.get(clade).archetypes ?? []
  const a = resolveGenome({ clade, seed: 3, archetype: types[0]?.name, axes: { robust: -0.9, ornate: -0.8 } })
  const b = resolveGenome({ clade, seed: 11, archetype: types[1]?.name, axes: { robust: 0.9, ornate: 0.9 } })
  const stranger = resolveGenome({ clade, seed: 999 })
  let closer = 0
  for (let seed = 0; seed < 30; seed++) {
    const k = breed(a, b, { seed })
    assert.equal(k.clade, clade)
    const da = distance(k, a), db = distance(k, b), ab = distance(a, b)
    assert.ok(da < ab && db < ab, `child ${seed} sits between its parents`)
    if (Math.max(da, db) < distance(k, stranger) + 0.05) closer++
  }
  assert.ok(closer > 24)
  assert.deepEqual(breed(a, b, { seed: 4 }), breed(a, b, { seed: 4 }))
  assert.notDeepEqual(breed(a, b, { seed: 4 }).genes, breed(a, b, { seed: 5 }).genes)
})

test('breeding across clades takes the mother clade and the father skin', () => {
  if (real.filter(c => c !== 'stalker').length < 2) return
  const [m, f] = real.filter(c => c !== 'stalker')
  const mother = resolveGenome({ clade: m, seed: 1 }), father = resolveGenome({ clade: f, seed: 2, skin: { scheme: 'dusk' } })
  const k = breed(mother, father, { seed: 1 })
  assert.equal(k.clade, m)
  assert.equal(k.skin.scheme, 'dusk')
  const shared = Object.keys(mother.genes).filter(id => id in father.genes && /^head\./.test(id))
  for (const id of shared) assert.ok(Math.abs(k.genes[id] - father.genes[id]) <= Math.abs(k.genes[id] - mother.genes[id]) + 0.08, id)
})

test('mutation is small, seeded and optional', () => {
  const g = resolveGenome({ clade: first, seed: 9 })
  assert.deepEqual(mutate(g, { rate: 0 }).genes, g.genes)
  const m = mutate(g, { rate: 1, seed: 2 })
  assert.ok(distance(m, g) > 0.01 && distance(m, g) < 0.2)
  const h = herd(g, 6, { seed: 1, young: 0.5 })
  assert.equal(new Set(h.map(x => x.seed)).size, 6)
  assert.ok(h.every(x => distance(x, g) < 0.15))
})

test('world rules are clamped and reach the body through allometry', () => {
  for (const w of Object.keys(WORLDS)) for (const [k, v] of Object.entries(worldModifiers(w))) assert.ok(Number.isFinite(v), `${w} ${k}`)
  const extreme = worldModifiers({ gravity: 6, air: 20, light: { flux: 0.01, star: 'M' }, temperature: -120, water: 0 })
  assert.ok(extreme.sizeLimit >= 0.4 && extreme.limbRadius <= 1.5 && extreme.eye <= 1.5 && extreme.bulk <= 1.18)
  const heavy = makePlanet({ seed: 1, world: 'heavy' })
  const a = allometry(3, {}), h = allometry(3, { planet: heavy })
  assert.ok(h.limb > a.limb * 1.3 && h.limbLength < 0.8)
  // Positive control: legs really come out shorter on a heavy world, for a clade that reads allo.limbLength.
  // Leg length against trunk length, so a clade measured by span or height still shows it.
  const along = c => { let len = 0; for (let i = 1; i <= 16; i++) { const p = c.point(i / 16), q = c.point((i - 1) / 16); len += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) } return len }
  const legs = plan => {
    const trunk = plan.chains.filter(c => c.role === 'spine').reduce((s, c) => s + along(c), 0) || plan.size
    return plan.chains.filter(c => c.role === 'leg').reduce((s, c) => s + along(c), 0) / trunk
  }
  for (const clade of real.filter(c => c !== 'stalker')) {
    const g = { clade, seed: 1, axes: { robust: 0, ornate: 0 } }, earth = grow(g)
    if (!earth.chains.some(c => c.role === 'leg')) continue
    // The rule applies in proportion to how much weight the legs carry in the clade's medium.
    const limit = { land: 0.95, burrower: 0.95, amphibious: 0.97, air: 0.99 }[CLADES.get(clade).medium ?? 'land']
    if (!limit) continue
    const ratio = legs(grow({ ...g, planet: heavy })) / legs(earth)
    assert.ok(ratio < limit, `${clade} legs on a heavy world: ${ratio.toFixed(3)}`)
  }
})

test('a biosphere has a food web over land, sea and air with a spread of sizes', () => {
  const b = createBiosphere({ seed: 'kepler', world: 'garden', count: 14 })
  assert.equal(b.species.length, 14)
  assert.deepEqual(createBiosphere({ seed: 'kepler', world: 'garden', count: 14 }), b)
  const domains = new Set(b.species.map(s => s.domain))
  for (const d of ['land', 'sea', 'air']) assert.ok(domains.has(d), d)
  assert.ok(new Set(b.ecology.map(e => e.sizeClass)).size >= 3)
  assert.equal(new Set(b.species.map(s => s.name.common)).size, 14)
  assert.equal(new Set(b.species.map(s => s.name.binomial)).size, 14)
  for (const [i, e] of b.ecology.entries()) {
    if (['hunter', 'ambusher'].includes(e.niche)) assert.ok(e.prey.length || e.diet.includes('carrion'), `predator ${i} eats`)
    else assert.ok(e.diet.length || e.prey.length)
  }
  for (const s of b.species) { assert.equal(s.planet.name, b.name); resolveGenome(s); assert.ok(s.skin.scheme) }
  const heavy = createBiosphere({ seed: 'kepler', world: 'heavy', count: 14 })
  for (const s of heavy.species) if (s.domain === 'land') assert.ok(s.size <= CLADES.get(s.clade).size.max * heavy.modifiers.sizeLimit + 1e-6)
  const sea = w => createBiosphere({ seed: 3, world: w, count: 16 }).species.filter(s => s.domain === 'sea').length
  assert.ok(sea('ocean') > sea('scorch'))
  assert.throws(() => createBiosphere({ world: 'moon-of-cheese' }), /Unknown world/)
})

test('names are unique, pronounceable and clean', () => {
  const book = new NameBook('t'), seen = new Set()
  for (let seed = 1; seed <= 40; seed++) {
    const n = nameSpecies({ clade: first, seed, niche: 'hunter' }, book)
    assert.ok(!seen.has(n.common)); seen.add(n.common)
    assert.match(n.binomial, /^[A-Z][a-z]+ [a-z]+$/)
    assert.ok(cleanWord(n.common) && cleanWord(n.binomial))
  }
  for (const w of ['shitar', 'Cumvorax', 'fuckus', 'Analoceras', 'Homo', 'Canis']) assert.equal(cleanWord(w), false, w)
  for (const w of ['Vexidrepanus', 'basalticum', 'Shellwright', 'Bellowsback']) assert.equal(cleanWord(w), true, w)
  for (const s of SPECIES) assert.ok(cleanWord(s.name.common) && cleanWord(s.name.binomial), s.id)
})

test('field guide entries are measured from the body', () => {
  const small = fieldGuide({ clade: first, seed: 2, size: CLADES.get(first).size.min })
  const big = fieldGuide({ clade: first, seed: 2, size: CLADES.get(first).size.max })
  for (const e of [small, big]) {
    assert.ok(!/—/.test(e.text), 'no em dashes')
    assert.ok(e.text.length > 120 && e.text.length < 900)
    if (e.facts.legs) assert.match(e.text, /legs|knuckles/)
  }
  const ratio = big.facts.length / small.facts.length
  assert.ok(big.facts.mass / small.facts.mass > ratio ** 2.5, 'weight grows with volume')
  const plan = grow({ clade: first, seed: 2 }), f = measurePlan(plan)
  assert.ok(Math.abs(f.length - (plan.bounds.max[2] - plan.bounds.min[2])) < 1e-9)
  assert.equal(f.legs, plan.contacts.length)
})

test('the catalog has at least four species for every loaded clade', () => {
  for (const clade of real.filter(c => c !== 'stalker' && !c.startsWith('test-'))) {
    const list = findSpecies({ clade })
    assert.ok(list.length >= 4, `${clade} has ${list.length}`)
    for (const s of list) {
      const g = speciesGenome(s)
      const types = (CLADES.get(clade).archetypes ?? []).map(a => a.name)
      if (s.archetype) assert.ok(types.includes(s.archetype), `${s.id} archetype ${s.archetype} exists`)
      for (const [k, v] of Object.entries(s.units)) assert.equal(readGene(CLADES.get(clade).genes[k], g.genes[k]), v, `${s.id} ${k}`)
    }
  }
  const all = findSpecies({ all: true, tags: ['menacing'], sort: '-size' })
  assert.ok(all.length > 3 && all.every((s, i) => !i || all[i - 1].size >= s.size))
  assert.ok(findSpecies({ all: true, excludeTags: ['land'] }).every(s => s.domain !== 'land'))
  if (findSpecies().length) {
    const p = createPicker({}, 3), q = createPicker({}, 3)
    assert.deepEqual(p.take(5), q.take(5))
  }
})

// Hash the rounded plan of 200 genomes. Run here and in a fresh process: they must agree.
const SCRIPT = `
import '../src/clades/index.js'
import { CLADES, grow } from '../src/genome/genome.js'
import { hashJson } from '../src/genome/util.js'
const ids = [...CLADES.keys()].sort(), out = []
for (let i = 0; i < 200; i++) out.push(hashJson(grow({ clade: ids[i % ids.length], seed: i * 7 + 1, planet: i % 5 ? null : 'redDwarf' }), 5))
console.log(JSON.stringify(out))
`
function edited(dir, since) {
  for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (e.isFile() && statSync(join(e.parentPath ?? e.path, e.name)).mtimeMs > since) return true
  }
  return false
}
function hashes() {
  const ids = [...CLADES.keys()].filter(c => !c.startsWith('test-')).sort(), out = []
  for (let i = 0; i < 200; i++) out.push(hashJson(grow({ clade: ids[i % ids.length], seed: i * 7 + 1, planet: i % 5 ? null : 'redDwarf' }), 5))
  return out
}

test('the same genome grows the same plan, run after run', t => {
  const started = Date.now()
  const random = Math.random
  Math.random = () => { throw new Error('Math.random used while growing') }
  let here
  try { here = hashes() } finally { Math.random = random }
  const dir = fileURLToPath(new URL('.', import.meta.url))
  assert.deepEqual(hashes(), here, 'growing again in the same process')
  const there = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', SCRIPT], { cwd: dir, encoding: 'utf8' }))
  // When the source changes while the test runs, the fresh process grows different code.
  if (JSON.stringify(here) !== JSON.stringify(there) && edited(new URL('../src/', import.meta.url), started - 2000)) t.diagnostic('source changed during the run; cross-process check skipped')
  else assert.deepEqual(here, there)
  // Positive control: one gene changed, a different plan.
  const g = resolveGenome({ clade: first, seed: 1 }), id = Object.keys(g.genes)[0]
  assert.notEqual(hashJson(grow(g), 5), hashJson(grow({ ...g, genes: { ...g.genes, [id]: g.genes[id] > 0.5 ? 0.1 : 0.9 } }), 5))
})
