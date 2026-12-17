import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, CLADES } from '../src/genome/genome.js'
import '../src/clades/veilray.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { sampleCurve, mix, scale, add, sub, cross } from '../src/core/math.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1).filter(s => s % 3 === 1)

test('veilray is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('veilray'), n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('sampled seeds grow at herd quality (game for some), flying with no feet', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'veilray', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 0)
    assert.equal(plan.grounded, false)
    for (const c of plan.chains) if (['wing', 'jaw', 'head', 'tail', 'tentacle'].includes(c.role) && c.build !== 'bones') assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    assert.ok(plan.drives.some(d => d.type === 'ray'))
    for (const k of ['mouth', 'eyes', 'core', 'saddle']) assert.ok(plan.sockets[k], `seed ${seed}: socket ${k}`)
    for (const q of seed % 9 === 1 ? ['game', 'herd'] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      for (const v of mesh.position) assert.ok(Number.isFinite(v))
      assert.equal(paint(plan, mesh).color.length, mesh.count * 3)
    }
  }
})

// Where a window's centre lands in metres, from the part's own stations.
function windowCentre(plan, spec, w) {
  const u = plan.unit, shift = sub(spec.at, scale(spec.o, u)), W = p => add(scale(p, u), shift)
  const le = W(sampleCurve(spec.le, w[0])), te = W(sampleCurve(spec.te, w[0])), c = sub(te, le), chord = Math.hypot(...c)
  const d = sub(W(sampleCurve(spec.le, Math.min(1, w[0] + 0.01))), W(sampleCurve(spec.le, Math.max(0, w[0] - 0.01))))
  let up = cross(d, c); const l = Math.hypot(...up); up = scale(up, (up[1] < 0 ? -1 : 1) / l)
  return add(mix(le, te, w[1]), scale(up, (spec.camber ?? 0.03) * 4 * w[1] * (1 - w[1]) * chord))
}

test('the wing windows are open holes, and closing them fills them (positive control)', () => {
  const near = (plan, windows) => {
    const g = { clade: 'veilray', seed: 3, archetype: 'sunveil', units: { 'windows.count': windows } }
    const p = grow(g), mesh = buildBody(p, 'game'), wingIx = p.parts.findIndex(x => x.kind === 'veilwing')
    const spec = (plan ?? p).parts[wingIx], w = spec.windows[1] ?? spec.windows[0], c = windowCentre(plan ?? p, spec, w), r = Math.min(w[2], w[3]) * p.unit * 0.6
    let hits = 0
    const used = new Uint8Array(mesh.count)
    for (const i of mesh.index) used[i] = 1
    for (let v = 0; v < mesh.count; v++) if (used[v] && mesh.part[v] === wingIx && Math.hypot(mesh.position[v * 3] - c[0], mesh.position[v * 3 + 1] - c[1], mesh.position[v * 3 + 2] - c[2]) < r) hits++
    return { hits, plan: p }
  }
  const open = near(null, 7)
  assert.ok(open.plan.parts.find(x => x.kind === 'veilwing').windows.length >= 3, 'windows asked for')
  assert.equal(open.hits, 0, 'nothing inside an open window')
  // Same place on a wing without windows: the membrane is there.
  const shut = near(open.plan, 0)
  assert.ok(shut.hits > 0, 'membrane fills the place when the windows are closed')
})

test('every archetype builds, and the streamers do not count towards the span', () => {
  for (const a of CLADES.get('veilray').archetypes) {
    const plan = grow({ clade: 'veilray', archetype: a.name, seed: 5 })
    const st = plan.chains.filter(c => c.name.startsWith('streamer'))
    assert.equal(st.length, 2)
    for (const c of st) assert.ok(c.style.ignoreSize)
    const span = plan.bounds.max[0] - plan.bounds.min[0]
    assert.ok(Math.abs(span - plan.size) < plan.size * 0.02, `${a.name}: span ${span} for size ${plan.size}`)
  }
})
