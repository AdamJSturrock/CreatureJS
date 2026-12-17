import test from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { Rng } from '../src/core/rng.js'
import { buildBody } from '../src/body/build.js'
import { headFrame } from '../src/clades/kit/head.js'
import { mouthOn, FEEDING } from '../src/clades/kit/mouths/index.js'
import { mouthCheck } from '../src/clades/kit/mouths/check.js'

// A plain body, neck and skull, the way a module that sculpts its own head grows one, with a mouth on it.
function plain(diet, opts = {}) {
  const b = new PlanBuilder({ clade: 'test' })
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 3, points: [[0, 1, -0.6], [0, 1.02, -0.2], [0, 1, 0.2]], radius: [0.22, 0.25, 0.24] })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [[0, 1.05, 0.25], [0, 1.15, 0.45], [0, 1.22, 0.62]], radius: [0.17, 0.1, 0.075], blend: 0.1 })
  const L = 0.5, fr = headFrame(neck, { at: 1, length: L, pitch: 0.2 })
  const head = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 1, points: [fr.P(0, 0.06, 0), fr.P(0, 0.08, 0.3), fr.P(0, 0.05, 0.62), fr.P(0, 0.02, 0.92)],
    radius: [0.17 * L, 0.18 * L, 0.14 * L, 0.11 * L], width: [1.05, 1.1, 0.95, 0.85], height: [0.95, 0.92, 0.92, 0.92], square: 0.5, blend: 0.06 * L })
  const m = mouthOn(b, { head, frame: fr, diet, eye: 0.5, rng: new Rng(3), ...opts })
  return { b, m, plan: b.finish({ size: 2, ground: false }) }
}

test('a plain hinged jaw passes the mouth check for every diet', () => {
  for (const diet of ['meat', 'plant', 'omni', 'insect']) {
    const { plan } = plain(diet), r = mouthCheck(plan, buildBody(plan, 'game'))
    assert.ok(r.pass, `${diet}: ${r.fails.join('; ')}`)
    assert.ok(r.numbers.teeth > 6, `${diet}: teeth ${r.numbers.teeth}`)
    assert.equal(r.numbers.clash, 0)
    assert.ok(r.numbers.jawSkin > 50, `${diet}: the jaw is flesh, not a tube (${r.numbers.jawSkin})`)
  }
})

test('diet shapes the jaw: hunters gape wide with the corner far back, grazers chew side to side', () => {
  const jaw = diet => plain(diet).plan.chains.find(c => c.name === 'jaw').style
  const meat = jaw('meat'), plant = jaw('plant')
  assert.ok(meat.gape > plant.gape + 0.3, `gape ${meat.gape} vs ${plant.gape}`)
  assert.ok(meat.corner < plant.corner, `the corner sits further back on a hunter: ${meat.corner} vs ${plant.corner}`)
  assert.ok(plant.chew > 0 && meat.chew === 0)
  assert.equal(meat.mouth.feed, 'hunter')
  for (const k of ['bite', 'chew', 'gulp', 'sip', 'call']) assert.ok(FEEDING.grazer[k], k)
})

test('positive control: a jaw that peels from its lip, with no gape, teeth or tongue, fails', () => {
  // the old way: a jaw tube pressed up into the skull, nothing cut between them, nothing inside
  const b = new PlanBuilder({ clade: 'test' })
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 2, points: [[0, 1, -0.6], [0, 1, 0.2]], radius: 0.22 })
  const head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, joints: 1, points: [[0, 1.1, 0.25], [0, 1.08, 0.5], [0, 1.02, 0.75]], radius: [0.09, 0.08, 0.05], blend: 0.04 })
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.1, joints: 1, points: [[0, 1.06, 0.3], [0, 1.0, 0.5], [0, 0.98, 0.72]], radius: [0.06, 0.05, 0.035], blend: 0.04, style: { axis: [1, 0, 0] } })
  b.rest(jaw.base, [-0.2, 0, 0])
  const plan = b.finish({ size: 1, ground: false }), r = mouthCheck(plan, buildBody(plan, 'game'))
  assert.equal(r.pass, false)
  const all = r.fails.join('; ')
  for (const want of ['style.gape', 'no teeth', 'no tongue']) assert.ok(all.includes(want), `expected "${want}" in: ${all}`)
})

test('positive control: teeth that bite through each other are caught', () => {
  const { plan } = plain('meat')
  const jaw = plan.chains.find(c => c.name === 'jaw'), head = plan.chains.find(c => c.role === 'head')
  const upper = plan.parts.find(p => p.kind === 'tooth' && p.chain === head.id)
  // a lower tooth put exactly where an upper one closes, pointing up into it
  plan.parts.push({ ...upper, chain: jaw.id, dir: upper.dir.map(v => -v), at: upper.at.map((v, i) => v + upper.dir[i] * upper.length * plan.unit * 0.9) })
  plan.rest[jaw.joints[0]] = [0, 0, 0]
  assert.ok(mouthCheck(plan).numbers.clash > 0)
})

test('a head with no mouth fails', () => {
  const b = new PlanBuilder({ clade: 'test' })
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 2, points: [[0, 1, -0.6], [0, 1, 0.2]], radius: 0.22 })
  b.chain({ name: 'head', role: 'head', on: spine, at: 1, joints: 1, points: [[0, 1.1, 0.25], [0, 1.02, 0.75]], radius: 0.08 })
  assert.deepEqual(mouthCheck(b.finish({ size: 1, ground: false })).fails, ['a head with no mouth'])
})

test('the same seed grows the same mouth', () => {
  assert.equal(JSON.stringify(plain('omni').plan), JSON.stringify(plain('omni').plan))
})
