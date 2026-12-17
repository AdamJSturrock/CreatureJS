import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)
const domeCores = plan => plan.parts.filter(p => p.slot === 'gel' && p.dome !== undefined)

test('bellowsback is registered with archetypes and 18 to 30 genes', () => {
  const c = CLADES.get('bellowsback')
  assert.ok(c, 'clade registered')
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('24 seeds grow at game and herd quality, feet down, joints in budget', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'bellowsback', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 4, `seed ${seed}: ${plan.contacts.length} feet`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y.toFixed(4)}`)
    }
    for (const c of plan.chains) if (['leg', 'jaw', 'neck', 'head', 'tail', 'trunk'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    for (const q of seed % 6 ? ['herd'] : ['game', 'herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000, `seed ${seed} ${q}: ${mesh.triangles} triangles`)
      for (const v of mesh.position) assert.ok(Number.isFinite(v))
    }
  }
})

test('the dome count follows the gene and the tallest dome sits over the shoulder', () => {
  for (const n of [2, 4, 6]) {
    const plan = grow({ clade: 'bellowsback', seed: 4, units: { 'domes.count': n } })
    const cores = domeCores(plan)
    assert.equal(cores.length, n)
    const tallest = cores.reduce((a, c) => c.length > a.length ? c : a)
    const hip = plan.joints[plan.chains.find(c => c.name === 'hind.L').base].pos[2]
    const shoulder = plan.joints[plan.chains.find(c => c.name === 'fore.L').base].pos[2]
    assert.ok(tallest.at[2] > lerpZ(hip, shoulder, 0.45), `tallest dome at z ${tallest.at[2]} is not over the shoulder`)
  }
})
const lerpZ = (a, b, t) => a + (b - a) * t

test('the back climbs from rump to shoulder and the head hangs below the withers', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'bellowsback', seed })
    const spine = plan.chains.find(c => c.role === 'spine'), head = plan.chains.find(c => c.role === 'head')
    const rump = spine.point(0)[1], withers = spine.point(1)[1]
    assert.ok(withers > rump * 1.25, `seed ${seed}: withers ${withers} vs rump ${rump}`)
    assert.ok(head.point(1)[1] < withers, `seed ${seed}: the head is carried above the withers`)
  }
})

test('every archetype resolves, glows from its domes and keeps its own palette', () => {
  const backs = new Set()
  for (const a of CLADES.get('bellowsback').archetypes) {
    const plan = grow(resolveGenome({ clade: 'bellowsback', archetype: a.name, seed: 2 }))
    backs.add(plan.skin.palette.dorsal)
    const mesh = buildBody(plan, 'herd'), painted = paint(plan, mesh)
    let lit = 0
    for (let v = 0; v < mesh.count; v++) if (painted.surface[v * 4 + 1] > 0.5) lit++
    assert.ok(lit > 0 && lit < mesh.count * 0.15, `${a.name}: ${lit} of ${mesh.count} vertices glow`)
  }
  assert.equal(backs.size, CLADES.get('bellowsback').archetypes.length)
})
