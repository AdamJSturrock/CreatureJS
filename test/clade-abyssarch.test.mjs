import { test } from 'node:test'
import assert from 'node:assert/strict'
import '../src/clades/index.js'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { Field } from '../src/body/field.js'
import { SLOT } from '../src/body/sink.js'
import { validateBody } from '../src/body/validate.js'

const clade = CLADES.get('abyssarch')

test('abyssarch: random seeds build at game and herd quality', () => {
  for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
    const plan = grow({ clade: 'abyssarch', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 0, 'a swimmer has no feet')
    for (const q of seed < 4 ? ['game', 'herd'] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000, `seed ${seed} ${q}: ${mesh.triangles} triangles`)
      for (let i = 0; i < mesh.position.length; i++) assert.ok(Number.isFinite(mesh.position[i]), `seed ${seed} ${q}: bad vertex`)
      if (q === 'game') assert.deepEqual(validateBody(plan, mesh).filter(p => ['island', 'root', 'stab', 'finite'].includes(p.kind)).map(p => p.message), [], `seed ${seed}`)
    }
  }
})

test('abyssarch: every moving chain has limits, and the drives name real chains', () => {
  const plan = grow({ clade: 'abyssarch', seed: 5 })
  for (const c of plan.chains) if (c.build !== 'bones' || c.role === 'eye') assert.ok(c.limits?.length, `${c.name} has no limits`)
  const names = new Set(plan.chains.map(c => c.name))
  const row = plan.drives.find(d => d.type === 'row')
  for (const n of row.chains) assert.ok(names.has(n), `row drive names ${n}`)
  for (const s of ['mouth', 'eyes', 'saddle', 'core']) assert.ok(plan.sockets[s], `socket ${s}`)
  assert.ok(plan.info.signature?.phases?.length >= 3)
})

test('abyssarch: eyes sit in open sockets, not buried in the head', () => {
  for (const seed of [1, 2, 3, 9]) {
    const plan = grow({ clade: 'abyssarch', seed }), field = new Field(plan)
    const eyes = plan.parts.filter(p => p.kind === 'eye')
    assert.ok(eyes.length >= 2)
    for (const e of eyes) {
      const d = field.eval(e.at[0], e.at[1], e.at[2], field.all), r = e.radius * plan.unit
      assert.ok(d > -0.5 * r, `seed ${seed}: eye centre ${(-d / r).toFixed(2)} radii inside the flesh`)
    }
  }
})

test('abyssarch: lure bulbs glow and vanish with the gene', () => {
  const gel = genes => {
    const mesh = buildBody(grow({ clade: 'abyssarch', seed: 4, genes }), 'herd')
    return mesh.groups.filter(g => g.slot === SLOT.gel).reduce((s, g) => s + g.count, 0)
  }
  assert.ok(gel({ 'lures.count': 1 }) > 0, 'lures make gel bulbs')
  assert.equal(gel({ 'lures.count': 0 }), 0, 'no lures, no gel')
})

test('abyssarch: archetypes differ in size and skin', () => {
  assert.ok(clade.archetypes.length >= 4)
  const sizes = clade.archetypes.map(a => resolveGenome({ clade: 'abyssarch', archetype: a.name, seed: 1, variation: 0 }).size)
  assert.ok(Math.max(...sizes) / Math.min(...sizes) > 3)
  const schemes = new Set(clade.archetypes.map(a => grow({ clade: 'abyssarch', archetype: a.name, seed: 1 }).skin.scheme))
  assert.ok(schemes.size >= 4)
})
