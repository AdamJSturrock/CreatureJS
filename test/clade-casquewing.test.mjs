import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, CLADES } from '../src/genome/genome.js'
import '../src/clades/casquewing.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { sampleCurve, mix, scale, add, sub } from '../src/core/math.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1).filter(s => s % 3 === 2)

test('casquewing is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('casquewing'), n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('sampled seeds grow with both feet on the ground, four wings and at most 96 joints', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'casquewing', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 2)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot at ${y}`)
    }
    // Nothing of the flesh hangs below the ground.
    assert.ok(plan.bounds.min[1] > -plan.size * 0.01, `seed ${seed}: flesh reaches ${plan.bounds.min[1]}`)
    assert.equal(plan.chains.filter(c => c.role === 'wing').length, 4)
    for (const c of plan.chains) if (['leg', 'jaw', 'neck', 'head', 'tail', 'wing', 'digit'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    assert.ok(plan.drives.some(d => d.type === 'flap'))
    for (const q of seed % 9 === 2 ? ['game', 'herd'] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      for (const v of mesh.position) assert.ok(Number.isFinite(v))
      assert.equal(paint(plan, mesh).color.length, mesh.count * 3)
    }
  }
})

test('the casque windows are open, and a casque without them is solid there (positive control)', () => {
  const look = (ref, windows) => {
    const p = grow({ clade: 'casquewing', seed: 4, archetype: 'helmkite', units: { 'casque.windows': windows } }), mesh = buildBody(p, 'game')
    const ix = p.parts.findIndex(x => x.kind === 'veilwing' && x.helm), spec = (ref ?? p).parts[ix], w = spec.windows[spec.windows.length - 1]
    const u = (ref ?? p).unit, shift = sub(spec.at, scale(spec.o, u)), W = q => add(scale(q, u), shift)
    const c = mix(W(sampleCurve(spec.le, w[0])), W(sampleCurve(spec.te, w[0])), w[1]), r = Math.min(w[2], w[3]) * u * 0.6
    const used = new Uint8Array(mesh.count)
    for (const i of mesh.index) used[i] = 1
    let hits = 0
    // the helm is a thick blade in the mid plane: measure across it in the side view only
    for (let v = 0; v < mesh.count; v++) if (used[v] && mesh.part[v] === ix && Math.hypot(mesh.position[v * 3 + 1] - c[1], mesh.position[v * 3 + 2] - c[2]) < r) hits++
    return { hits, p }
  }
  const open = look(null, 9)
  assert.ok(open.p.parts.find(x => x.helm).windows.length >= 6)
  assert.equal(open.hits, 0)
  assert.ok(look(open.p, 3).hits > 0, 'the smallest window is solid when only three are cut')
})

test('the beak teeth sit on the cutting edges, not in the air', () => {
  const plan = grow({ clade: 'casquewing', seed: 2, archetype: 'sawbill' })
  const teeth = plan.parts.filter(p => p.kind === 'spike' && (plan.chains[p.chain].name === 'head' || plan.chains[p.chain].name === 'jaw') && p.at)
  assert.ok(teeth.length >= 10)
  const mesh = buildBody(plan, 'herd'), beakVerts = []
  plan.parts.forEach((p, i) => { if (p.kind === 'beak') beakVerts.push(i) })
  const pts = []
  for (let v = 0; v < mesh.count; v++) if (beakVerts.includes(mesh.part[v])) pts.push([mesh.position[v * 3], mesh.position[v * 3 + 1], mesh.position[v * 3 + 2]])
  for (const t of teeth) {
    let best = Infinity
    for (const q of pts) best = Math.min(best, Math.hypot(q[0] - t.at[0], q[1] - t.at[1], q[2] - t.at[2]))
    assert.ok(best < plan.size * 0.03, `tooth ${best / plan.size} of size from the beak`)
  }
})
