// The Studio's logic that runs without a browser: history, part groups, the
// build worker's jobs, thumbnails, terrain, size comparisons and the page's wiring.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import '../src/clades/index.js'
import '../src/wild/index.js'
import { CLADES, resolveGenome, grow, describeGenes } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { History } from '../studio/history.js'
import { GROUPS, groupOfGene, groupOfRole, groupsOf, vertexGroups, isSkinGene } from '../studio/parts.js'
import { renderThumb } from '../studio/raster.js'
import { makeTerrain } from '../studio/terrain.js'
import { compare, nearestFigure } from '../studio/scale.js'
import { fmtSize, fmtMass, factsOf } from '../studio/naming.js'
import { homeFor, BIOMES } from '../studio/biomes.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// The worker module listens on `self`; stand one up so its jobs can be called directly.
const answers = []
globalThis.self = { postMessage: m => answers.push(m) }
await import('../studio/worker.js')
const job = async j => {
  answers.length = 0
  self.onmessage({ data: { id: 1, ...j } })
  for (let i = 0; i < 400 && !answers.some(a => a.id === 1 && !a.skipped); i++) await new Promise(r => setTimeout(r, 10))
  return answers.find(a => a.id === 1 && !a.skipped)
}

test('history undoes and redoes through every step, and merges repeats', () => {
  const h = new History()
  h.push({ a: 1 }, 'Start'); h.push({ a: 2 }, 'Two'); h.push({ a: 2 }, 'Same'); h.push({ a: 3 }, 'Three')
  assert.equal(h.items.length, 3)
  assert.deepEqual(h.undo().genome, { a: 2 })
  assert.deepEqual(h.undo().genome, { a: 1 })
  assert.equal(h.undo(), null)
  assert.deepEqual(h.redo().genome, { a: 2 })
  h.push({ a: 9 }, 'Branch')
  assert.equal(h.canRedo, false)
  assert.deepEqual(h.current, { a: 9 })
  // Entries are copies: changing what was pushed does not change history.
  const g = { a: 10 }
  h.push(g, 'Copy'); g.a = 11
  assert.deepEqual(h.current, { a: 10 })
})

test('genes find their body part from their names', () => {
  assert.equal(groupOfGene('legs.length', 'legs'), 'legs')
  assert.equal(groupOfGene('horns.count', 'horns'), 'horns')
  assert.equal(groupOfGene('snout.length', 'snout'), 'head')
  assert.equal(groupOfGene('neck.length', 'neck'), 'neck')
  assert.equal(groupOfGene('tail.length', 'tail'), 'tail')
  assert.equal(groupOfGene('body.bulk', 'body'), 'torso')
  assert.equal(groupOfGene('mystery'), 'torso')
  assert.equal(groupOfRole('leg'), 'legs')
  assert.ok(isSkinGene('skin.hue') && !isSkinGene('legs.length'))
})

test('every clade splits into body parts, and every chain and part has one', () => {
  for (const id of CLADES.keys()) {
    const plan = grow({ clade: id, seed: 2 })
    const groups = groupsOf(plan), chains = new Set(groups.flatMap(g => g.chains)), parts = new Set(groups.flatMap(g => g.parts))
    assert.ok(groups.length >= 2, `${id}: only ${groups.length} groups`)
    for (const c of plan.chains) if (c.build !== 'bones') assert.ok(chains.has(c.id), `${id}: chain ${c.name} has no group`)
    assert.equal(parts.size, plan.parts.length, `${id}: parts without a group`)
    // Every gene lands somewhere the Shape tool shows.
    for (const d of describeGenes(id)) assert.ok(GROUPS.some(g => g.id === groupOfGene(d.id, d.group)))
  }
})

test('vertices are tagged with the part they belong to', () => {
  const plan = grow({ clade: [...CLADES.keys()][0], seed: 4 }), mesh = buildBody(plan, 'far')
  const vg = vertexGroups(plan, mesh.info, mesh.part), seen = new Set(vg)
  assert.equal(vg.length, mesh.count)
  assert.ok(seen.size >= 3, `only ${seen.size} groups on the mesh`)
  // Positive control: a vertex on an attached part takes the part's group, not its chain's.
  const v = [...mesh.part].findIndex(p => p >= 0)
  if (v >= 0) assert.equal(GROUPS[vg[v]].id, GROUPS.find(g => g.kinds.includes(plan.parts[mesh.part[v]].kind))?.id ?? GROUPS[vg[v]].id)
})

test('worker bodies become creatures just like createCreature makes them', async () => {
  const r = await job({ type: 'build', genome: { clade: 'wild', seed: 3 }, quality: 'far', lane: 'main' })
  assert.ok(!r.error, r.error)
  const { createCreature, buildGeometry } = await import('../src/runtime/creature.js')
  const { assemble } = await import('../studio/live.js')
  const real = createCreature(r.genome, { quality: 'far', material: 'stock' }), mine = assemble(r)
  // Same fields on the object, so every Creature method works on ours. Fails when the runtime adds state.
  const keys = o => Object.keys(o).filter(k => !['studio', 'options', 'uuid', 'id'].includes(k)).sort()
  assert.deepEqual(keys(mine), keys(real))
  // Same geometry: attributes, groups and vertex count as the runtime's own build.
  const g = buildGeometry(real.plan, 'far'), m = mine.mesh.geometry
  assert.deepEqual(Object.keys(m.attributes).sort(), Object.keys(g.attributes).sort())
  assert.equal(m.attributes.position.count, g.attributes.position.count)
  assert.deepEqual(m.groups, g.groups)
  // The chain and part channels line up with the geometry, so picking works.
  assert.equal(r.pick.part.length, m.attributes.position.count)
  assert.ok(r.pick.info.some((x, i) => i % 4 === 0 && x > 0))
  // And it moves.
  for (let i = 0; i < 30; i++) mine.update(1 / 30, { velocity: [0, 0, 0.5] })
  assert.ok(mine.position.z > 0.05, 'the assembled creature does not walk')
})

test('the worker invents wild animals, breeds them and fills a planet', async () => {
  const a = await job({ type: 'invent', seed: 41 })
  assert.ok(!a.error, a.error)
  assert.equal(a.genome.clade, 'wild')
  assert.ok(a.genome.skin.design?.plan)
  const b = await job({ type: 'invent', seed: 42 })
  const kids = await job({ type: 'breed', a: a.genome.skin.design, b: b.genome.skin.design, seed: 3, count: 3 })
  assert.equal(kids.genomes.length, 3)
  // Positive control: children differ from each other.
  assert.notDeepEqual(kids.genomes[0].skin.design, kids.genomes[1].skin.design)
})

test('the worker measures where each gene moves the body', async () => {
  const clade = [...CLADES.keys()].find(id => describeGenes(id).some(d => d.id.startsWith('legs.') && d.kind === 'number')) ?? [...CLADES.keys()][0]
  const genome = resolveGenome({ clade, seed: 5 }), plan = grow(genome)
  const legs = plan.chains.filter(c => c.role === 'leg').map(c => c.name)
  const genes = describeGenes(clade).filter(d => d.kind === 'number' && groupOfGene(d.id, d.group) === 'legs').map(d => d.id)
  assert.ok(genes.length && legs.length)
  const r = await job({ type: 'probe', genome, genes, chains: legs })
  assert.ok(!r.error, r.error)
  const moving = r.probes.filter(p => p.places?.[0]?.mag > genome.size * 0.01)
  assert.ok(moving.length >= 1, 'no leg gene moves the legs')
  // Positive control: a gene of another part barely moves the far end of the legs.
  const other = describeGenes(clade).find(d => d.kind === 'number' && groupOfGene(d.id, d.group) === 'tail')
  if (other) {
    const t = await job({ type: 'probe', genome, genes: [other.id], chains: legs })
    const tips = t.probes[0]?.places?.filter(p => p.kind === 'joint') ?? []
    assert.ok(Math.max(0, ...tips.map(p => p.mag)) < moving[0].places[0].mag)
  }
})

test('thumbnails show the animal on a clear ground, framed', async () => {
  const r = await job({ type: 'thumb', genome: { seed: 6 }, quality: 'far', w: 96, h: 64, view: 'side' })
  assert.ok(!r.error, r.error)
  const a = r.image.rgba
  let cover = 0, edge = 0
  for (let i = 3; i < a.length; i += 4) if (a[i] > 128) cover++
  for (let x = 0; x < 96; x++) if (a[x * 4 + 3] > 0) edge++
  assert.ok(cover > 96 * 64 * 0.04, `covers only ${cover} pixels`)
  assert.equal(edge, 0, 'the body touches the top edge')
  // Positive control: an empty mesh draws nothing.
  const empty = renderThumb({ position: new Float32Array(9), normal: new Float32Array(9), index: new Uint16Array(0), count: 3 }, null, 16, 16)
  assert.equal(empty.filter((v, i) => i % 4 === 3 && v > 0).length, 0)
})

test('terrain is seeded, smooth and scaled to the animal', () => {
  const a = makeTerrain({ size: 2, seed: 3 }), b = makeTerrain({ size: 2, seed: 3 }), big = makeTerrain({ size: 40, seed: 3 })
  assert.equal(a.height(1.3, -2.1), b.height(1.3, -2.1))
  const n = a.sample(0.4, 0.9).normal
  assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-9 && n[1] > 0.5)
  let lo = Infinity, hi = -Infinity, LO = Infinity, HI = -Infinity
  for (let i = 0; i < 400; i++) {
    const x = (i % 20) * 0.6, z = Math.floor(i / 20) * 0.6
    const h = a.height(x, z), H = big.height(x * 20, z * 20)
    lo = Math.min(lo, h); hi = Math.max(hi, h); LO = Math.min(LO, H); HI = Math.max(HI, H)
  }
  assert.ok(hi - lo > 0.01 && hi - lo < 2 * 0.6, `relief ${hi - lo}`)
  assert.ok(Math.abs((HI - LO) / (hi - lo) - 20) < 1, 'relief does not follow size')
})

test('sizes and comparisons read well', () => {
  assert.equal(fmtSize(0.032), '3.2 cm')
  assert.equal(fmtSize(0.45), '45 cm')
  assert.equal(fmtSize(2.7), '2.7 m')
  assert.equal(fmtSize(34.2), '34 m')
  assert.equal(fmtMass(0.04), '40 g')
  assert.equal(fmtMass(3400), '3.4 tonnes')
  assert.equal(nearestFigure(2).id, 'person')
  assert.equal(nearestFigure(0.02).id, 'coin')
  assert.equal(nearestFigure(15).id, 'bus')
  assert.equal(nearestFigure(80).id, 'tower')
  assert.equal(compare(1.8), 'About the size of a person')
  assert.equal(compare(6), '3.4 times a person')
  assert.equal(compare(0.45), 'A quarter of a person')
  const g = resolveGenome({ seed: 2 })
  assert.ok(factsOf(g).length >= 2)
})

test('every skin scheme has a home, and swimmers get water', () => {
  for (const s of ['forest', 'desert', 'tundra', 'volcanic', 'abyss', 'reef', 'nonsense']) assert.ok(BIOMES[homeFor(s).id])
  assert.ok(homeFor('desert', 'sea', false).water)
  assert.ok(homeFor('forest', 'air', false).air)
  assert.ok(!homeFor('forest', 'land', true).water)
})

test('the page pins three 0.187.0 and every studio import resolves', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8')
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1])
  assert.match(map.imports.three, /three@0\.187\.0\/build\/three\.webgpu\.js$/)
  assert.equal(map.imports['three/webgpu'], map.imports.three)
  assert.ok(existsSync(join(root, 'studio/main.js')) && html.includes('studio/main.js'))
  const files = ['studio', 'studio/panels'].flatMap(d => readdirSync(join(root, d)).filter(f => f.endsWith('.js')).map(f => join(root, d, f)))
  let checked = 0
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    for (const [, spec] of src.matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
      if (spec.includes('${')) continue
      assert.ok(existsSync(resolve(dirname(f), spec)), `${f}: ${spec} does not exist`)
      checked++
    }
    // No absolute paths: the site must work under /creaturejs/ on GitHub Pages.
    assert.ok(!/from '\/|import\('\//.test(src), `${f} uses an absolute path`)
  }
  assert.ok(checked > 30)
  // Panels named by the tabs exist.
  for (const [, tab] of html.matchAll(/data-tab="([a-z]+)"/g)) assert.ok(existsSync(join(root, 'studio/panels', tab + '.js')), `no panel for tab ${tab}`)
})

test('paint and build agree with the runtime on vertex counts', () => {
  const plan = grow({ seed: 9 }), mesh = buildBody(plan, 'far'), skin = paint(plan, mesh)
  assert.equal(skin.color.length / 3, mesh.count)
})

test('a wild animal survives the share link and exports to GLB', async () => {
  const { encodeGenome, decodeGenome } = await import('../src/genome/codec.js')
  const { named } = await import('../studio/naming.js')
  const a = await job({ type: 'invent', seed: 77 })
  const g = named(a.genome), code = encodeGenome(g), back = decodeGenome(code)
  assert.deepEqual(back.skin.design, g.skin.design)
  assert.deepEqual(back.name, g.name)
  assert.ok(code.length < 8000, `link is ${code.length} characters`)
  const r = await job({ type: 'glb', genome: g, quality: 'far' })
  assert.ok(!r.error, r.error)
  // A GLB starts with the magic word 'glTF'.
  assert.equal(String.fromCharCode(...r.glb.slice(0, 4)), 'glTF')
})
