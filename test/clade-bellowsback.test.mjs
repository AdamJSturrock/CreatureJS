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

test('bellowsback is registered with archetypes and 18 to 30 genes', () => {
  const c = CLADES.get('bellowsback')
  assert.ok(c, 'clade registered')
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('sampled seeds grow at game and herd quality, feet down, joints in budget', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'bellowsback', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 4, `seed ${seed}: ${plan.contacts.length} feet`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y.toFixed(4)}`)
    }
    for (const c of plan.chains) if (['leg', 'jaw', 'neck', 'head', 'tail', 'trunk'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    for (const q of seed === 11 || seed === 22 ? ['game', 'herd'] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000, `seed ${seed} ${q}: ${mesh.triangles} triangles`)
      // open or doubled edges come from the mesher's cell cases and are reported there, not here
      if (q === 'game') {
        assert.deepEqual(meshProblems(mesh, plan.joints.length, plan).filter(p => !/open edges|used twice/.test(p)), [], `seed ${seed} ${q}`)
        assert.deepEqual(describe(validateBody(plan, mesh).filter(p => ['island', 'root', 'finite', 'stab'].includes(p.kind))), [], `seed ${seed}`)
      }
      else for (const v of mesh.position) assert.ok(Number.isFinite(v))
    }
  }
})

test('the dome count follows the gene and the tallest dome sits over the shoulder', () => {
  for (const n of [2, 4, 6]) {
    const plan = grow({ clade: 'bellowsback', seed: 4, units: { 'domes.count': n } })
    const tops = new Map()
    for (const p of plan.parts) if (p.dome !== undefined) {
      const y = p.at[1] + p.length * plan.unit
      if (!tops.has(p.dome) || tops.get(p.dome)[1] < y) tops.set(p.dome, [p.at[2], y])
    }
    assert.equal(tops.size, n)
    const tallest = [...tops.values()].reduce((a, c) => c[1] > a[1] ? c : a)
    const hip = plan.joints[plan.chains.find(c => c.name === 'hind.L').base].pos[2]
    const shoulder = plan.joints[plan.chains.find(c => c.name === 'fore.L').base].pos[2]
    assert.ok(tallest[0] > lerpZ(hip, shoulder, 0.45), `tallest dome at z ${tallest[0]} is not over the shoulder`)
  }
})
const lerpZ = (a, b, t) => a + (b - a) * t

test('the back climbs from rump to shoulder and the head hangs below the withers', () => {
  for (const seed of SEEDS.slice(0, 4)) {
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
    const mesh = buildBody(plan, 'game'), painted = paint(plan, mesh)
    const lit = glowShare(mesh, painted)
    assert.ok(lit > 0.003 && lit < 0.15, `${a.name}: ${(lit * 100).toFixed(1)}% of the surface glows`)
  }
  assert.equal(backs.size, CLADES.get('bellowsback').archetypes.length)
})
