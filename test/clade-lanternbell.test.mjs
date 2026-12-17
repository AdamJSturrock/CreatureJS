import { test } from 'node:test'
import assert from 'node:assert/strict'
import '../src/clades/index.js'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { SLOT } from '../src/body/sink.js'
import { validateBody } from '../src/body/validate.js'

const clade = CLADES.get('lanternbell')
const slotTris = (mesh, slot) => mesh.groups.filter(g => g.slot === slot).reduce((s, g) => s + g.count / 3, 0)

test('lanternbell: random seeds build, stay under the joint cap and float', () => {
  for (const seed of [1, 3, 8, 13]) {
    const plan = grow({ clade: 'lanternbell', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 0)
    const mesh = buildBody(plan, seed < 3 ? 'game' : 'herd')
    for (let i = 0; i < mesh.position.length; i++) assert.ok(Number.isFinite(mesh.position[i]), `seed ${seed}: bad vertex`)
    assert.ok(slotTris(mesh, SLOT.gel) > 0, 'glowing organs')
    assert.ok(slotTris(mesh, SLOT.membrane) > 0, 'curtains')
    // roots are tested against field flesh only, so parts that sit on tube chains are left out of that check
    const onTube = p => p.part === undefined || plan.chains[plan.parts[p.part].chain].build === 'sweep'
    const bad = validateBody(plan, mesh).filter(p => ['island', 'finite', 'stab'].includes(p.kind) || (p.kind === 'root' && !onTube(p)))
    assert.deepEqual(bad.map(p => p.message), [], `seed ${seed}`)
  }
})

test('lanternbell: the bell is hollow underneath', () => {
  const plan = grow({ clade: 'lanternbell', seed: 4 }), mesh = buildBody(plan, 'herd')
  const P = mesh.position, rim = plan.sockets.core.pos[1]
  // no flesh on the axis just above the rim: the cavity is open
  let inside = 0
  for (let v = 0; v < mesh.count; v++) if (mesh.part[v] < 0 && Math.hypot(P[v * 3], P[v * 3 + 2]) < plan.unit * 0.05 && P[v * 3 + 1] > rim && P[v * 3 + 1] < rim + plan.unit * 0.06) inside++
  assert.equal(inside, 0)
})

test('lanternbell: the crown coil follows its gene', () => {
  const horns = genes => grow({ clade: 'lanternbell', seed: 6, genes }).parts.filter(p => p.kind === 'horn' && p.ridges > 10).length
  assert.equal(horns({ 'crown.size': 0.6 }), 1)
  assert.equal(horns({ 'crown.size': 0 }), 0)
})

test('lanternbell: drives and sockets for the jet', () => {
  const plan = grow({ clade: 'lanternbell', seed: 7 })
  const jet = plan.drives.find(d => d.type === 'jet'), names = new Set(plan.chains.map(c => c.name))
  assert.ok(jet && jet.skirt.length >= 9 && jet.skirt.every(n => names.has(n)))
  assert.ok(plan.chains.filter(c => c.role === 'tentacle').length >= 8)
  for (const c of plan.chains) if (c.build !== 'bones' || c.role === 'tentacle') assert.ok(c.limits?.length, `${c.name} has no limits`)
  for (const s of ['core', 'mouth', 'eyes']) assert.ok(plan.sockets[s])
})

test('lanternbell: archetypes differ', () => {
  assert.ok(clade.archetypes.length >= 4)
  const sizes = clade.archetypes.map(a => resolveGenome({ clade: 'lanternbell', archetype: a.name, seed: 1, variation: 0 }).size)
  assert.ok(Math.max(...sizes) / Math.min(...sizes) > 5)
})
