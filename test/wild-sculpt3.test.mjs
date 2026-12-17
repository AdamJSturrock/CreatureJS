import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome } from '../src/genome/genome.js'
import '../src/wild/wild.js'
import { invent } from '../src/wild/invent.js'
import { MODULES, rollParams } from '../src/wild/modules/index.js'
import { buildBody } from '../src/body/build.js'
import { validateBody } from '../src/body/validate.js'
import { Rng } from '../src/core/rng.js'

const MINE = ['shingle-armour', 'plough-horn', 'forequarters', 'armoured-skull', 'broad-face', 'pauldrons', 'vault-hand', 'knuckle-walker', 'charger']
// the territory: armoured animals, six-legged animals and knuckle-walkers on four or six legs
const mine = d => d.legs >= 4 && ['quadruped', 'hexapod'].includes(d.plan) && d.torso?.type !== 'segmented' &&
  (d.plan === 'hexapod' || d.life?.defend === 'armour' || d.hero === 'plates' || d.limbs.some(l => l.type === 'knuckle'))
const seeds = (from, n, keep = mine) => { const out = []; for (let s = from; out.length < n && s < from + 3000; s++) if (keep(invent(s))) out.push(s); return out }
// a design with chosen modules forced on, params rolled from the seed
const forced = (s, ids) => {
  const d = invent(s), r = new Rng(s)
  for (const id of ids) { const m = MODULES.get(id); if (m.fits(d) < 0.05) continue; d.modules = d.modules.filter(u => u.slot !== m.slot); d.modules.push({ slot: m.slot, id, params: rollParams(m, r.fork(id)) }) }
  return d
}
const plant = (s, d) => grow(resolveGenome({ clade: 'wild', seed: s, size: d.size, variation: 0.4, skin: { design: d } }))

test('the modules register in the right slots and fit only bodies they can dress', () => {
  for (const id of MINE) assert.ok(MODULES.has(id), id)
  const snake = invent(seeds(1, 1, d => d.plan === 'serpent')[0]), fish = invent(seeds(1, 1, d => d.plan === 'swimmer')[0])
  for (const id of MINE) { assert.equal(MODULES.get(id).fits(snake), 0, `${id} on a snake`); assert.equal(MODULES.get(id).fits(fish), 0, `${id} on a fish`) }
})

test('territory seeds grow with every fitting module forced on: finite, rooted parts', () => {
  // the kinds these modules add; other modules' parts are judged by their own tests
  const ours = new Set(['plate', 'horn', 'claw'])
  for (const s of seeds(9100, 4)) {
    const d = forced(s, MINE), plan = plant(s, d), mesh = buildBody(plan, 'far')
    for (const v of mesh.position) assert.ok(Number.isFinite(v))
    const bad = validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind) && (p.kind === 'finite' || ours.has(plan.parts[p.part]?.kind)))
    assert.deepEqual(bad.map(p => p.message), [], `seed ${s}`)
  }
})

test('knuckle-walkers stand on big arms with the shoulders well above the hips', () => {
  for (const s of seeds(9300, 4, d => mine(d) && MODULES.get('knuckle-walker').fits(d) > 0)) {
    const plan = plant(s, forced(s, ['knuckle-walker'])), spine = plan.chains.find(c => c.name === 'spine')
    const arm = plan.chains.find(c => c.name === 'fore.L'), leg = plan.chains.find(c => c.name === 'hind.L')
    assert.ok(spine.point(1)[1] > spine.point(0)[1] * 1.25, `seed ${s}: no hunch`)
    assert.ok(arm.radiusAt(0.5) > leg.radiusAt(0.5), `seed ${s}: arms thinner than legs`)
    assert.ok(!plan.chains.some(c => c.role === 'tail'), `seed ${s}: has a tail`)
    // positive control: the plain inventor's body for the same seed has no such hunch guarantee, but must still grow
    assert.ok(plant(s, invent(s)).chains.length > 4)
  }
})

test('chargers step up in leg girth to the front and carry the head below the withers', () => {
  for (const s of seeds(9500, 4, d => mine(d) && MODULES.get('charger').fits(d) > 0.5)) {
    const plan = plant(s, forced(s, ['charger'])), c = n => plan.chains.find(x => x.name === n)
    assert.ok(c('fore.L').radiusAt(0.4) > c('hind.L').radiusAt(0.4), `seed ${s}: front legs not the thickest`)
    assert.ok(c('head').point(1)[1] < c('spine').point(1)[1] + 0.05 * plan.size, `seed ${s}: head carried high`)
  }
})

test('shingle armour lays a keeled row on the midline and side rows', () => {
  const s = seeds(9700, 1, d => mine(d) && MODULES.get('shingle-armour').fits(d) > 0.3)[0]
  const plan = plant(s, forced(s, ['shingle-armour'])), sp = plan.chains.find(x => x.name === 'spine')
  const plates = plan.parts.filter(p => p.kind === 'plate' && p.chain === sp.id)
  assert.ok(plates.filter(p => p.theta === 0).length >= 5, 'keel row')
  assert.ok(plates.some(p => p.theta > 0.5) && plates.some(p => p.theta < -0.5), 'side rows')
  // positive control: without the module there are no such plates
  const bare = plant(s, { ...invent(s), modules: [] })
  assert.equal(bare.parts.filter(p => p.kind === 'plate' && p.chain === bare.chains.find(x => x.name === 'spine').id && p.theta === 0).length, 0)
})
