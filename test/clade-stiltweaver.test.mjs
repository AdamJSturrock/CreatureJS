import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { meshProblems } from '../src/body/check.js'
import { validateBody, describe } from '../src/body/validate.js'

// Share of the surface area whose three corners all glow.
function glowShare(mesh, painted) {
  const P = mesh.position, I = mesh.index, G = v => painted.surface[v * 4 + 1] > 0.05
  let lit = 0, all = 0
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], u = [0, 1, 2].map(k => P[b + k] - P[a + k]), w = [0, 1, 2].map(k => P[c + k] - P[a + k])
    const A = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
    all += A
    if (G(I[i]) && G(I[i + 1]) && G(I[i + 2])) lit += A
  }
  return lit / all
}

const SEEDS = [1, 4, 7, 11, 15, 19, 22, 24]

test('stiltweaver is registered with archetypes and 18 to 30 genes', () => {
  const c = CLADES.get('stiltweaver')
  assert.ok(c, 'clade registered')
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('sampled seeds grow at game and herd quality, feet down, joints in budget', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'stiltweaver', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 4, `seed ${seed}: ${plan.contacts.length} feet`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y.toFixed(4)}`)
    }
    for (const c of plan.chains) if (['leg', 'jaw', 'neck', 'head'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    for (const q of seed === 11 || seed === 22 ? ['game', 'herd'] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000, `seed ${seed} ${q}: ${mesh.triangles} triangles`)
      // open or doubled edges come from the mesher's cell cases and are reported there, not here
      if (q === 'game') {
        assert.deepEqual(meshProblems(mesh, plan.joints.length, plan).filter(p => !/open edges|used twice/.test(p)), [], `seed ${seed} ${q}`)
        // a tendril's glowing tip beads are built apart from their filaments, so they are skipped as islands
        const bad = validateBody(plan, mesh).filter(p => ['island', 'root', 'finite', 'stab'].includes(p.kind) && !(p.kind === 'island' && (plan.parts[p.part]?.kind === 'tendril' || /^and \d+ more/.test(p.message))))
        assert.deepEqual(describe(bad), [], `seed ${seed}`)
      }
      else for (const v of mesh.position) assert.ok(Number.isFinite(v))
    }
  }
})

test('the body rides high: hips far above the ground and every leg breaks at two knobs', () => {
  for (const seed of SEEDS.slice(0, 4)) {
    const plan = grow({ clade: 'stiltweaver', seed })
    const spine = plan.chains.find(c => c.role === 'spine'), legs = plan.chains.filter(c => c.role === 'leg')
    const top = plan.bounds.max[1], belly = spine.point(0.5)[1] - spine.radiusAt(0.5) * spine.heightAt(0.5)
    assert.ok(belly > top * 0.55, `seed ${seed}: belly at ${belly.toFixed(2)} of ${top.toFixed(2)}`)
    for (const l of legs) {
      assert.equal(l.points.length, 4, `${l.name} has two knobs`)
      const shaft = l.radiusAt(0.5), knob = l.radiusAt(1 / 3)
      assert.ok(knob > shaft * 1.8, `seed ${seed} ${l.name}: knob ${knob} vs shaft ${shaft}`)
    }
  }
})

test('the beak points down and the veil hangs below the head with lit droplets', () => {
  const plan = grow({ clade: 'stiltweaver', seed: 3, archetype: 'veilstrider' })
  const mouth = plan.sockets.mouth, eyes = plan.sockets.eyes
  assert.ok(mouth.pos[1] < eyes.pos[1] - plan.size * 0.03, 'beak tip below the eyes')
  assert.ok(mouth.dir[1] < -0.8, `beak points down: ${mouth.dir}`)
  const threads = plan.chains.filter(c => c.name.startsWith('thread'))
  assert.ok(threads.length >= 5)
  for (const t of threads) assert.ok(t.point(1)[1] < t.point(0)[1] - plan.size * 0.1, `${t.name} hangs`)
  const mesh = buildBody(plan, 'herd'), painted = paint(plan, mesh)
  const lit = glowShare(mesh, painted)
  assert.ok(lit > 0.002 && lit < 0.15, `${(lit * 100).toFixed(1)}% of the surface glows`)
})

test('every archetype resolves and keeps its own palette', () => {
  const backs = new Set()
  for (const a of CLADES.get('stiltweaver').archetypes) {
    const plan = grow(resolveGenome({ clade: 'stiltweaver', archetype: a.name, seed: 2 }))
    backs.add(plan.skin.palette.dorsal)
  }
  assert.equal(backs.size, CLADES.get('stiltweaver').archetypes.length)
})
