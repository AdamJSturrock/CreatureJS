// The runner, biped and hopper modules: they register, they grow on bodies nobody tuned them for,
// and the rules they carry hold (hips under the middle, crests rooted in bone, ears that do not
// change the animal's scale, claws where the arms are).
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/wild/wild.js'
import { MODULES, rollParams } from '../src/wild/modules/index.js'
import { invent } from '../src/wild/invent.js'
import { Rng } from '../src/core/rng.js'
import { buildBody } from '../src/body/build.js'
import { validateBody } from '../src/body/validate.js'

const MINE = ['runner-frame', 'lean-chest', 'blade-crest', 'leaf-ears', 'seed-tail', 'feather-mane', 'sickle-claws']
const territory = d => d.plan === 'biped' || d.pace === 'fleet' || d.pace === 'leap'

// Fresh seeds in the territory, with each of these modules forced on wherever it fits.
function forced(from, count, ids = MINE) {
  const out = []
  for (let s = from; out.length < count && s < from + 5000; s++) {
    const d = invent(s)
    if (!territory(d)) continue
    for (const id of ids) {
      const m = MODULES.get(id)
      if (m.fits(d) < 0.3) continue
      d.modules = d.modules.filter(u => u.slot !== m.slot)
      d.modules.push({ slot: m.slot, id, params: rollParams(m, new Rng(s * 7 + id.length)) })
    }
    out.push({ seed: s, design: d, plan: grow(resolveGenome({ clade: 'wild', seed: s, size: d.size, variation: 0.4, skin: { design: d } })) })
  }
  return out
}

test('every runner module is registered with a slot, a fit and parameters', () => {
  for (const id of MINE) {
    const m = MODULES.get(id)
    assert.ok(m, id)
    assert.equal(typeof m.fits, 'function')
    assert.ok(Object.keys(m.params).length >= 3, id)
  }
  // fits read only the design: a sea animal never gets a runner's parts
  const sea = invent(1, { domain: 'sea' })
  for (const id of ['runner-frame', 'blade-crest', 'leaf-ears', 'feather-mane']) assert.equal(MODULES.get(id).fits(sea), 0, id)
})

test('fresh territory seeds grow with the modules forced on, parts rooted and finite', () => {
  forced(77000, 4).forEach(({ seed, plan }, i) => {
    assert.ok(plan.joints.length < 200, `seed ${seed}: ${plan.joints.length} joints`)
    if (i > 0) return
    const mesh = buildBody(plan, 'herd')
    const bad = validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind) && MINE_PART(plan, p.part)).map(p => p.message)
    assert.deepEqual(bad, [], `seed ${seed}`)
  })
})
// a problem part belongs to these modules when it sits on a chain they made or is one of their kinds
const MINE_PART = (plan, i) => i === undefined || ['horn', 'membrane', 'tendril', 'tuft', 'claw'].includes(plan.parts[i]?.kind)

test('the runner frame stands a biped over its hips', () => {
  let n = 0
  for (const { seed, design, plan } of forced(78000, 6, ['runner-frame'])) {
    if (design.plan !== 'biped') continue
    n++
    const spine = plan.chains.find(c => c.name === 'spine'), legs = plan.chains.filter(c => c.role === 'leg')
    assert.equal(legs.length, 2, `seed ${seed}`)
    const hipZ = plan.joints[legs[0].base].pos[2], rump = spine.point(0)[2], chest = spine.point(1)[2]
    if (design.pace === 'leap') {
      // a hopper sits upright: the chest stands over the hips, not out in front of them
      const hipY = plan.joints[legs[0].base].pos[1], top = spine.point(1)
      assert.ok(top[1] > hipY * 1.4 && top[2] - hipZ < (top[1] - hipY) * 1.2, `seed ${seed}: hopper leans out over its feet`)
      continue
    }
    // the hip lies in the middle of the trunk, not at its back end (a quadruped's place for it)
    assert.ok(hipZ > rump + (chest - rump) * 0.15 && hipZ < rump + (chest - rump) * 0.6, `seed ${seed}: hip ${hipZ} rump ${rump} chest ${chest}`)
    // and the tail behind balances the neck and head in front
    const tail = plan.chains.find(c => c.role === 'tail'), head = plan.chains.find(c => c.role === 'head')
    if (tail && design.pace !== 'leap') assert.ok(hipZ - tail.point(1)[2] > (head.point(1)[2] - hipZ) * 0.5, `seed ${seed}: no counterweight`)
  }
  assert.ok(n >= 3, `only ${n} bipeds`)
})

test('crest, ears, plume and claws land where they belong', () => {
  const crested = forced(79000, 4, ['blade-crest']).filter(x => x.plan.parts.some(p => p.module === 'blade-crest'))
  assert.ok(crested.length >= 2, 'blade crest rarely fits')
  for (const { plan } of crested) {
    const crest = plan.parts.find(p => p.module === 'blade-crest'), h = plan.chains[crest.chain]
    // it rises and leans back over the neck, and its root is within the head's reach
    assert.ok(crest.dir[1] > 0.6 && crest.dir[2] < 0.05, `crest leans forward: ${crest.dir}`)
    const d = Math.min(...[0, 0.25, 0.5, 0.75, 1].map(t => Math.hypot(...h.point(t).map((v, i) => v - crest.at[i]))))
    assert.ok(d < h.radiusAt(0.5) * 2.5, 'crest root far from the skull')
  }
  // ears never change the animal's scale: the same seed with and without them measures the same
  const d0 = invent(79500, { plan: 'biped', pace: 'leap', size: 0.4 }), d1 = JSON.parse(JSON.stringify(d0))
  d0.modules = d0.modules.filter(u => u.id !== 'leaf-ears' && u.slot !== 'organ')
  d1.modules = d1.modules.filter(u => u.slot !== 'organ').concat([{ slot: 'organ', id: 'leaf-ears', params: { length: 3.2, width: 0.3, pairs: 2, lift: 0.1, splay: 0.4, curl: 0.3 } }])
  const a = grow(resolveGenome({ clade: 'wild', seed: 79500, size: 0.4, skin: { design: d0 } })), b = grow(resolveGenome({ clade: 'wild', seed: 79500, size: 0.4, skin: { design: d1 } }))
  assert.ok(b.chains.some(c => c.role === 'ear'), 'no ears grown')
  assert.ok(Math.abs(a.unit - b.unit) < a.unit * 0.01, `ears rescaled the animal: ${a.unit} vs ${b.unit}`)
  // the plume sits at the tip of the tail
  const plumed = forced(79600, 2, ['seed-tail']).filter(x => x.plan.parts.some(p => p.kind === 'tendril'))
  for (const { plan } of plumed) {
    const t = plan.parts.find(p => p.kind === 'tendril')
    assert.equal(plan.chains[t.chain].role, 'tail')
  }
})
