import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome } from '../src/genome/genome.js'
import '../src/wild/wild.js'
import { invent } from '../src/wild/invent.js'
import { MODULES, rollParams } from '../src/wild/modules/index.js'
import { Rng } from '../src/core/rng.js'
import { buildBody } from '../src/body/build.js'
import '../src/wild/modules/arthropod.js'

// Seeds from a range nobody tunes on; the module is forced in so every seed exercises it.
function forced(id, from, n) {
  const m = MODULES.get(id), out = []
  for (let s = from; out.length < n && s < from + 3000; s++) {
    const d = invent(s)
    if (!(m.fits(d) > 0.5)) continue
    d.modules = [{ slot: m.slot, id, params: rollParams(m, new Rng(s)) }, ...d.modules.filter(u => u.slot !== m.slot)]
    out.push({ s, d, plan: grow(resolveGenome({ clade: 'wild', seed: s, size: d.size, skin: { design: d } })) })
  }
  return out
}

test('arthropod fits crawling plans only', () => {
  const m = MODULES.get('arthropod')
  assert.equal(m.fits({ plan: 'quadruped', torso: { type: 'cursorial' } }), 0)
  assert.equal(m.fits({ plan: 'octopod', torso: { type: 'dome' } }), 1)
  assert.equal(m.fits({ plan: 'segmented', torso: { type: 'segmented' } }), 1)
})

test('arthropods grow on random seeds: feet down, joints in budget, legs are jointed shells', () => {
  for (const { s, d, plan } of forced('arthropod', 9100, 10)) {
    assert.ok(plan.joints.length <= 96, `seed ${s}: ${plan.joints.length} joints`)
    assert.ok(plan.contacts.length >= 6, `seed ${s}: ${plan.contacts.length} feet`)
    for (const f of plan.contacts) assert.ok(Math.abs(plan.joints[f.joint].pos[1] - f.radius) < plan.size * 0.01, `seed ${s}: foot off the ground`)
    // every walking leg is a bone chain wrapped in a shell, never a bare stick
    const legs = plan.chains.filter(c => c.role === 'leg')
    for (const l of legs) assert.ok(plan.parts.some(p => p.kind === 'exo' && p.chain === l.id), `seed ${s}: ${l.name} has no shell`)
    assert.ok(plan.parts.some(p => p.kind === 'eye'), `seed ${s}: no eyes`)
  }
})

test('a centipede spreads its legs along the whole body, not in a comb at the front', () => {
  const c = forced('arthropod', 9300, 30).find(x => x.d.plan === 'segmented')
  assert.ok(c, 'a many-legged seed')
  const zs = c.plan.chains.filter(ch => ch.role === 'leg').map(ch => c.plan.joints[ch.base].pos[2])
  const spread = Math.max(...zs) - Math.min(...zs), body = c.plan.bounds.max[2] - c.plan.bounds.min[2]
  assert.ok(spread > body * 0.45, `legs span ${spread.toFixed(3)} of ${body.toFixed(3)}`)
})

test('arthropods build a mesh at herd quality', () => {
  for (const { s, plan } of forced('arthropod', 9500, 3)) {
    const mesh = buildBody(plan, 'herd')
    assert.ok(mesh.triangles > 500, `seed ${s}`)
  }
})
