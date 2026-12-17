import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome } from '../src/genome/genome.js'
import '../src/wild/wild.js'
import { wild } from '../src/wild/judge.js'
import { MODULES } from '../src/wild/modules/index.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'

const MINE = ['massif', 'pillar-feet', 'heavy-brow', 'drapes', 'lantern-domes', 'knob-stilts', 'tendril-veil', 'giant-hide', 'heavy-tail']
// the first seed from `from` whose judged design uses a module
const seedWith = (id, from = 1) => { for (let s = from; s < from + 600; s++) { const d = wild(s); if (d.modules.some(m => m.id === id)) return [s, d] } return [null, null] }
const plantOf = (s, d) => grow(resolveGenome({ clade: 'wild', seed: s, size: d.size, variation: 0.4 }))

test('the giant and stilt modules are registered and fit only bodies they suit', () => {
  for (const id of MINE) assert.ok(MODULES.has(id), `${id} registered`)
  const ray = { plan: 'swimmer', domain: 'sea', size: 20, legs: 0, limbs: [], head: { family: 'shovel' }, pace: 'swim', diet: 'filter', tail: { type: 'fluke' } }
  for (const id of ['massif', 'lantern-domes', 'knob-stilts', 'tendril-veil', 'giant-hide', 'heavy-tail', 'pillar-feet']) assert.equal(MODULES.get(id).fits(ray), 0, `${id} stays off a sea ray`)
  const pony = { plan: 'quadruped', domain: 'land', size: 1.2, legs: 4, limbs: [{ type: 'unguligrade' }], head: { family: 'grazer' }, pace: 'fleet', diet: 'plant' }
  assert.equal(MODULES.get('knob-stilts').fits(pony), 0)
  assert.equal(MODULES.get('giant-hide').fits(pony), 0)
})

test('a giant never wears a toy scheme and its legs keep the body colour', () => {
  const m = MODULES.get('giant-hide'), d = { plan: 'quadruped', domain: 'land', size: 15, life: { home: 'savanna' }, skin: { covering: 'scale', scheme: 'warning', pattern: 'spots' } }
  const out = m.grow({}, {}, d, { rng: () => ({ pick: l => l[0] }), params: { cracks: 1, mottle: 0.8 } }).skin
  assert.notEqual(out.scheme, 'warning')
  assert.equal(out.covering.base, 'hide')
  assert.ok(['none', 'speckle', 'marbling'].includes(out.pattern.kind ?? out.pattern), `quiet pattern, got ${JSON.stringify(out.pattern)}`)
  assert.equal(out.palette.limb, out.palette.extremity)
})

test('stilts get round condyles at every inner joint, thin between', () => {
  const [s, d] = seedWith('knob-stilts')
  assert.ok(s, 'some seed uses knob-stilts')
  const plan = plantOf(s, d)
  const legs = plan.chains.filter(c => c.role === 'leg' && c.style?.kit === 'stilt')
  assert.ok(legs.length >= 2)
  for (const c of legs) {
    const n = c.points.length - 1, shaft = c.radiusAt(1.5 / n)
    let knob = 0
    for (let k = -8; k <= 8; k++) knob = Math.max(knob, c.radiusAt(1 / n + k * 0.006))
    assert.ok(knob > shaft * 1.6, `${c.name}: knob ${knob} vs shaft ${shaft}`)
  }
})

test('lantern domes glow from their own skin, a small share of the body', () => {
  const [s, d] = seedWith('lantern-domes')
  assert.ok(s, 'some seed uses lantern-domes')
  const plan = plantOf(s, d)
  assert.ok(plan.regions.includes('glow'), 'a glow region is carved')
  assert.ok(plan.parts.some(p => p.dome !== undefined), 'ribs of hide over the domes')
  const mesh = buildBody(plan, 'game'), painted = paint(plan, mesh)
  let lit = 0
  for (let v = 0; v < mesh.count; v++) if (painted.surface[v * 4 + 1] > 0.5) lit++
  assert.ok(lit > 0 && lit < mesh.count * 0.2, `${lit} of ${mesh.count} vertices glow`)
})

test('a giant tail is thick at the root and tapers to a blunt end', () => {
  const [s, d] = seedWith('heavy-tail')
  assert.ok(s, 'some seed uses heavy-tail')
  const tail = plantOf(s, d).chains.find(c => c.role === 'tail')
  assert.ok(tail.radiusAt(0) > tail.radiusAt(1) * 2.5 && tail.radiusAt(1) > tail.radiusAt(0) * 0.15, `root ${tail.radiusAt(0)} tip ${tail.radiusAt(1)}`)
})
