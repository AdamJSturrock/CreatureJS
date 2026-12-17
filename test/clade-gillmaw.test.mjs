import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, CLADES } from '../src/genome/genome.js'
import '../src/clades/gillmaw.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { validateBody } from '../src/body/validate.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1).filter(s => s % 3 === 1)
const chain = (plan, name) => plan.chains.find(c => c.name === name)

test('gillmaw is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('gillmaw')
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('24 seeds grow at game and herd quality with four feet on the ground', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'gillmaw', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 4, `seed ${seed}`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y}`)
    }
    for (const c of plan.chains) if (['leg', 'jaw', 'neck', 'head', 'tail'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    for (const q of seed % 6 ? ['herd'] : ['game', 'herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      for (const v of mesh.position) assert.ok(Number.isFinite(v))
      const skin = paint(plan, mesh)
      assert.equal(skin.color.length, mesh.count * 3)
      // no floating parts, every root sunk in, every number finite
      assert.deepEqual(validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind)).map(p => p.message), [], `seed ${seed} ${q}`)
    }
  }
})

test('the jaw is split in two lobes under a spade wider than the body', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'gillmaw', seed })
    const jaws = plan.chains.filter(c => c.role === 'jaw')
    assert.equal(jaws.length, 2, `seed ${seed}: jaws`)
    assert.ok(jaws.every(j => j.style.split), `seed ${seed}: jaw halves`)
    const head = chain(plan, 'head'), spine = chain(plan, 'spine')
    const span = Math.max(...plan.masses.filter(m => m.chain === head.id).map(m => Math.abs(m.c[0]) + m.r[0]))
    const body = Math.max(...[0.3, 0.5, 0.7].map(t => spine.radiusAt(t) * spine.widthAt(t)))
    assert.ok(span > body * 1.1, `seed ${seed}: spade ${span} vs body ${body}`)
  }
})

test('gill fronds follow the gene and the paddle stands taller than it is thick', () => {
  const fronds = v => grow({ clade: 'gillmaw', seed: 3, units: { 'gills.count': v } }).chains.filter(c => c.role === 'frill').length
  assert.equal(fronds(3), 6)
  assert.equal(fronds(7), 14)
  for (const seed of SEEDS.slice(0, 8)) {
    const tail = chain(grow({ clade: 'gillmaw', seed }), 'tail')
    assert.ok(tail.heightAt(0.85) / tail.widthAt(0.85) > 3, `seed ${seed}: tail blade`)
    // the paddle sweeps up above the root of the tail
    assert.ok(tail.point(1)[1] > tail.point(0)[1] + tail.radiusAt(0), `seed ${seed}: tail does not rise`)
  }
})

test('every archetype keeps crimson-red gills and a wet skin', () => {
  for (const a of CLADES.get('gillmaw').archetypes) {
    const plan = grow({ clade: 'gillmaw', seed: 2, archetype: a.name })
    const mesh = buildBody(plan, 'herd'), skin = paint(plan, mesh)
    // front-lit membranes are muted by the pigment governor; the hue must still be blood red
    const [r, g, b] = skin.palette.linear.membrane
    assert.ok(r > g * 1.3 && r > b * 1.2, `${a.name}: membrane ${skin.palette.roles.membrane.toString(16)}`)
    assert.ok(skin.covering.roughness < 0.45, `${a.name}: roughness ${skin.covering.roughness}`)
  }
})
