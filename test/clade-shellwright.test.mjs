import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { buildBody } from '../src/body/build.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)

test('shellwright is registered with archetypes and 18 to 30 genes', () => {
  const c = CLADES.get('shellwright')
  assert.ok(c, 'clade registered')
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('24 seeds grow at game and herd quality, feet down, joints in budget', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'shellwright', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.ok(plan.contacts.length >= 6, `seed ${seed}: ${plan.contacts.length} feet`)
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

test('the big claw is far bigger than the small one, on the side the gene says', () => {
  for (const side of ['left', 'right']) {
    const plan = grow({ clade: 'shellwright', seed: 3, units: { 'claw.side': side, 'claw.size': 1.2, 'claw.minor': 0.3 } })
    const big = plan.chains.find(c => c.name === (side === 'left' ? 'claw.L' : 'claw.R'))
    const small = plan.chains.find(c => c.name === (side === 'left' ? 'claw.R' : 'claw.L'))
    assert.ok(big.radiusAt(1) > small.radiusAt(1) * 2.5, `${side}: ${big.radiusAt(1)} vs ${small.radiusAt(1)}`)
    assert.ok(plan.sockets.strike, 'strike socket')
    assert.equal(Math.sign(plan.sockets.strike.pos[0]), side === 'left' ? 1 : -1)
  }
})

test('knees arch above the carapace and leg pairs follow the gene', () => {
  for (const pairs of [3, 4]) {
    const plan = grow({ clade: 'shellwright', seed: 5, archetype: 'jewelback', units: { 'legs.count': pairs } })
    const legs = plan.chains.filter(c => c.role === 'leg')
    assert.equal(legs.length, pairs * 2)
    const top = Math.max(...plan.chains.filter(c => c.role === 'shell').map(c => Math.max(...c.points.map(p => p[1]))))
    for (const l of legs) assert.ok(plan.joints[l.joints[2]].pos[1] > top, `${l.name} knee below the shell`)
  }
})

test('every archetype resolves and keeps its own skin', () => {
  const schemes = new Set()
  for (const a of CLADES.get('shellwright').archetypes) {
    const g = resolveGenome({ clade: 'shellwright', archetype: a.name, seed: 2 })
    const plan = grow(g)
    schemes.add(plan.skin.scheme)
    assert.ok(plan.info.signature, 'signature action')
  }
  assert.ok(schemes.size >= 4)
})
