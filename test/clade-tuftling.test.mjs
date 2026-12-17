import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, CLADES } from '../src/genome/genome.js'
import '../src/clades/tuftling.js'
import { buildBody } from '../src/body/build.js'
import { meshProblems } from '../src/body/check.js'
import { validateBody } from '../src/body/validate.js'
import { SLOT } from '../src/body/sink.js'

// 24 seeds grow; a sample of them is meshed, so the file runs in a few seconds
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1), MESHED = new Set([1, 5, 9, 14, 20])
const chain = (plan, name) => plan.chains.find(c => c.name === name)
const length = c => { let s = 0, p = c.point(0); for (let i = 1; i <= 16; i++) { const q = c.point(i / 16); s += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q } return s }
const ears = plan => plan.chains.filter(c => c.role === 'ear')

test('tuftling is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('tuftling')
  assert.ok(c)
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
  for (const a of c.archetypes) assert.doesNotThrow(() => grow({ clade: 'tuftling', seed: 1, archetype: a.name }), a.name)
})

test('24 seeds grow, a sample meshes clean at game and herd quality, both feet on the ground, at most 96 joints', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'tuftling', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 2, `seed ${seed}`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y}`)
    }
    for (const c of plan.chains) if (['leg', 'arm', 'jaw', 'neck', 'tail', 'spine', 'ear', 'eye', 'digit'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    assert.equal(plan.info.gait.hop, true)
    for (const q of !MESHED.has(seed) ? [] : seed === 1 ? ['game', 'herd'] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      assert.deepEqual(meshProblems(mesh, plan.joints.length), [], `seed ${seed} ${q}`)
      // every part touches the body, sinks its root and stays finite
      assert.deepEqual(validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind)).map(p => p.message), [], `seed ${seed} ${q}`)
    }
  }
})

test('the ears dwarf the head and the shins are thin beside the haunch', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'tuftling', seed }), head = chain(plan, 'head')
    const longest = Math.max(...ears(plan).map(length))
    assert.ok(longest > length(head) * 1.8, `seed ${seed}: ear ${longest} head ${length(head)}`)
    const leg = chain(plan, 'leg.L')
    assert.ok(leg.radiusAt(0.4) < leg.radiusAt(0) * 0.6, `seed ${seed}: shin not thin`)
  }
  // positive controls: the ear genes change the ears
  const ear = v => Math.max(...ears(grow({ clade: 'tuftling', seed: 1, units: { 'ears.size': v } })).map(length))
  assert.ok(ear(1.25) > ear(0.55) * 2, `${ear(1.25)} vs ${ear(0.55)}`)
  assert.equal(ears(grow({ clade: 'tuftling', seed: 1, units: { 'ears.pairs': 1 } })).length, 2)
  assert.equal(ears(grow({ clade: 'tuftling', seed: 1, units: { 'ears.pairs': 2 } })).length, 4)
})

test('the tail drops behind and loops up to a seed head that glows', () => {
  for (const seed of SEEDS.slice(0, 6)) {
    const plan = grow({ clade: 'tuftling', seed }), tail = chain(plan, 'tail')
    let low = Infinity
    for (let i = 0; i <= 20; i++) low = Math.min(low, tail.point(i / 20)[1])
    assert.ok(tail.point(1)[1] > low + plan.sockets.core.pos[1] * 0.15, `seed ${seed}: no loop`)
  }
  const plan = grow({ clade: 'tuftling', seed: 1, units: { 'glow.strength': 1 } }), mesh = buildBody(plan, 'herd')
  const glow = mesh.groups.find(g => g.slot === SLOT.gel)
  assert.ok(glow && glow.count > 0, 'the seed head has no glowing filaments')
  const dark = buildBody(grow({ clade: 'tuftling', seed: 1, units: { 'glow.strength': 0 } }), 'herd')
  assert.ok(!dark.groups.some(g => g.slot === SLOT.gel), 'glow 0 still glows')
})
