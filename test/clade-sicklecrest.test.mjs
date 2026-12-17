import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, CLADES } from '../src/genome/genome.js'
import '../src/clades/sicklecrest.js'
import { buildBody } from '../src/body/build.js'
import { meshProblems } from '../src/body/check.js'
import { validateBody } from '../src/body/validate.js'

// 24 seeds grow; a sample of them is meshed, so the file runs in a few seconds
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1), MESHED = new Set([1, 5, 9, 14, 20])
const chain = (plan, name) => plan.chains.find(c => c.name === name)
// The crest is the one horn on the head that rises from the skull roof.
const crestOf = plan => plan.parts.find(p => p.kind === 'horn' && p.chain === chain(plan, 'head').id && p.dir?.[1] > 0.5)
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

test('sicklecrest is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('sicklecrest')
  assert.ok(c)
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
  for (const a of c.archetypes) assert.doesNotThrow(() => grow({ clade: 'sicklecrest', seed: 1, archetype: a.name }), a.name)
})

test('24 seeds grow, a sample meshes clean at game and herd quality, both feet on the ground, at most 96 joints', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'sicklecrest', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 2, `seed ${seed}`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y}`)
    }
    for (const c of plan.chains) if (['leg', 'arm', 'jaw', 'neck', 'tail', 'spine', 'eye', 'digit'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    for (const k of ['mouth', 'eyes', 'strike', 'saddle', 'core']) assert.ok(plan.sockets[k], `seed ${seed}: no ${k} socket`)
    for (const q of !MESHED.has(seed) ? [] : seed === 1 ? ['game', 'herd'] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      assert.deepEqual(meshProblems(mesh, plan.joints.length), [], `seed ${seed} ${q}`)
      // every part touches the body, sinks its root and stays finite
      assert.deepEqual(validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind)).map(p => p.message), [], `seed ${seed} ${q}`)
      // no part may fly off the body: everything stays below the crest's own reach
      let top = -Infinity
      for (let i = 1; i < mesh.position.length; i += 3) top = Math.max(top, mesh.position[i])
      assert.ok(top < plan.bounds.max[1] * 1.5, `seed ${seed} ${q}: a vertex at ${top}`)
    }
  }
})

test('legs fold in a Z: knee forward of the hip, heel behind the knee, toes forward of the heel', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'sicklecrest', seed }), leg = chain(plan, 'leg.L'), P = leg.joints.map(j => plan.joints[j].pos)
    const [hip, knee, ankle, ball, toe] = P
    assert.ok(knee[2] > hip[2] && ankle[2] < knee[2] && toe[2] > ball[2], `seed ${seed}`)
    assert.ok(ankle[1] > hip[1] * 0.35, `seed ${seed}: heel too low for a cursor`)
    // the hip stands about as high as the body is long without its tail
    const body = len(chain(plan, 'spine').point(0), chain(plan, 'head').point(1))
    assert.ok(hip[1] > body * 0.55, `seed ${seed}: hip ${hip[1]} for body ${body}`)
  }
})

test('the crest is a flattened blade that leaves the brow and sweeps back over the neck', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'sicklecrest', seed }), crest = crestOf(plan)
    assert.ok(crest, `seed ${seed}: no crest`)
    assert.ok(crest.flat < 0.5 && crest.curve > 0.8, `seed ${seed}: crest is not a curved blade`)
    assert.ok(crest.dir[2] < 0.05, `seed ${seed}: crest leans forward`)
    assert.ok(crest.at[2] > chain(plan, 'neck').point(1)[2], `seed ${seed}: crest root behind the skull`)
  }
  // positive control: the crest gene scales the blade
  const size = v => crestOf(grow({ clade: 'sicklecrest', seed: 1, units: { 'horns.size': v } })).length
  assert.ok(size(1.3) > size(0.5) * 2, `${size(1.3)} vs ${size(0.5)}`)
})

test('the beak hooks below the eye and the mouth is modelled open and closed at rest', () => {
  for (const seed of SEEDS.slice(0, 6)) {
    const plan = grow({ clade: 'sicklecrest', seed }), head = chain(plan, 'head'), jaw = chain(plan, 'jaw')
    const eye = plan.sockets.eyes.pos, tip = head.point(1)
    assert.ok(tip[1] < eye[1] && tip[2] > eye[2], `seed ${seed}: beak tip not below and ahead of the eyes`)
    assert.ok(jaw.style.open > 0 && plan.rest[jaw.base][0] < 0, `seed ${seed}`)
  }
})
