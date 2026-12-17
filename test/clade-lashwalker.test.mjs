import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { buildBody } from '../src/body/build.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)

test('lashwalker is registered with archetypes and 18 to 30 genes', () => {
  const c = CLADES.get('lashwalker')
  assert.ok(c, 'clade registered')
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('24 seeds grow at game and herd quality, four feet down, joints in budget', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'lashwalker', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 4, `seed ${seed}: walking arms`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.01, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y.toFixed(4)}`)
    }
    for (const q of seed % 6 ? ['herd'] : ['game', 'herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 500, `seed ${seed} ${q}: ${mesh.triangles} triangles`)
      for (const v of mesh.position) assert.ok(Number.isFinite(v))
    }
  }
})

test('there is no spine chain longer than the hub, and the arm count follows the gene', () => {
  for (const arms of [6, 7, 8]) {
    const plan = grow({ clade: 'lashwalker', seed: 4, units: { 'arms.count': arms } })
    const limbs = plan.chains.filter(c => c.role === 'leg' || c.role === 'tentacle')
    assert.equal(limbs.length, arms)
    const spine = plan.chains.filter(c => c.role === 'spine')
    assert.equal(spine.length, 1)
    const s = spine[0], len = Math.hypot(...s.points[0].map((v, i) => v - s.points[s.points.length - 1][i]))
    assert.ok(len < plan.size * 0.25, `hub ${len.toFixed(3)} m`)
  }
})

test('lashes curl: the tip turns well away from the direction it set out in', () => {
  const plan = grow({ clade: 'lashwalker', seed: 2, archetype: 'turretlash', units: { 'arms.count': 7 } })
  for (const c of plan.chains.filter(c => c.role === 'tentacle')) {
    const d0 = c.dir(0.02), d1 = c.dir(0.98), cos = d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]
    assert.ok(cos < 0.2, `${c.name} hardly curls (${cos.toFixed(2)})`)
  }
})

test('eyes have bar pupils and lids; every archetype keeps its own skin', () => {
  const schemes = new Set()
  for (const a of CLADES.get('lashwalker').archetypes) {
    const plan = grow(resolveGenome({ clade: 'lashwalker', archetype: a.name, seed: 2 }))
    const eyes = plan.parts.filter(p => p.kind === 'eye')
    assert.equal(eyes.length, 2)
    for (const e of eyes) { assert.equal(e.pupil, 'bar'); assert.ok(e.lids) }
    schemes.add(plan.skin.scheme)
  }
  assert.ok(schemes.size >= 4)
})
