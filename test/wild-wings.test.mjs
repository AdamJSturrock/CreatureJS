// Wings of every kind on a plain flier body: they grow, they are the right kind for the flight layer,
// they stay within the joint budget, and they fold when the animal stands.
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/wild/wild.js'
import '../src/wild/modules/skin-wing.js'
import '../src/wild/modules/four-wing.js'
import { MODULES, rollParams } from '../src/wild/modules/index.js'
import { WING_MODULES } from '../src/wild/modules/wingkit.js'
import { invent } from '../src/wild/invent.js'
import { Rng } from '../src/core/rng.js'
import { Motion } from '../src/motion/index.js'
import { buildBody } from '../src/body/build.js'
for (const id of WING_MODULES) await import(`../src/wild/modules/${id}.js`)

const KIND = { 'bird-wings': 'bird', 'bat-wings': 'bat', 'pterosaur-wings': 'bat', 'insect-wings': 'insect', 'moth-wings': 'butterfly' }

function flier(id, seed = 7, extra = {}) {
  const d = invent(seed, { plan: 'flier', domain: 'air' })
  d.body = { ...(d.body ?? {}), form: id === 'insect-wings' || id === 'moth-wings' ? 'tandem' : 'membrane' }
  d.skin = { ...d.skin, covering: id === 'bird-wings' ? 'feather' : 'fur' }
  const r = new Rng(seed), body = d.body.form === 'tandem' ? 'four-wing' : 'skin-wing'
  d.modules = [{ slot: 'whole', id: body, params: rollParams(MODULES.get(body), r.fork('b')) }]
  if (id) d.modules.push({ slot: 'limb', id, params: { ...rollParams(MODULES.get(id), r.fork('w')), ...extra } })
  return grow(resolveGenome({ clade: 'wild', seed, size: 1.2, variation: 0.4, skin: { design: d } }))
}
const wingChains = plan => plan.chains.filter(c => c.role === 'wing')

test('every wing module is registered as a limb module that only fits animals that fly', () => {
  const walker = invent(3, { plan: 'quadruped', domain: 'land' })
  for (const id of WING_MODULES) {
    const m = MODULES.get(id)
    assert.ok(m, id)
    assert.equal(m.slot, 'limb')
    assert.equal(m.fits(walker), 0, `${id} would put wings on a walker`)
  }
})

test('each kind grows its wings with the flight layer\'s kind, inside the joint budget', () => {
  for (const id of WING_MODULES) for (const seed of [7, 31]) {
    const plan = flier(id, seed), wings = wingChains(plan), flap = plan.drives.filter(x => x.type === 'flap')
    assert.ok(wings.length === 2 || wings.length === 4, `${id}: ${wings.length} wing chains`)
    assert.equal(flap.length, 1, `${id}: one flap drive`)
    assert.equal(flap[0].kind, KIND[id], id)
    assert.ok(plan.joints.length <= 96, `${id} seed ${seed}: ${plan.joints.length} joints`)
    assert.ok(plan.parts.some(p => (p.kind === 'wingsheet' || p.kind === 'feather') && wingChains(plan).concat(plan.chains.filter(c => c.role === 'digit')).some(c => c.id === p.chain)), `${id}: skin or feathers on the wings`)
  }
})

test('a body leaves its wings to a wing module, and grows its own without one (positive control)', () => {
  const own = flier(null), withBat = flier('bat-wings')
  assert.equal(wingChains(own).length, 2)
  assert.ok(!own.chains.some(c => c.name.startsWith('finger2')), 'no bat fingers without the module')
  assert.ok(withBat.chains.some(c => c.role === 'digit' && c.name.startsWith('finger')), 'bat fingers with it')
  assert.equal(wingChains(withBat).length, 2, 'one pair, not two')
})

test('bat fingers carry the angle that closes them; insect blades are a hinge', () => {
  const bat = flier('bat-wings'), fingers = bat.chains.filter(c => c.role === 'digit' && c.name.startsWith('finger'))
  assert.ok(fingers.length >= 4 && fingers.every(f => f.style.fold > 0.3 && f.style.fold < Math.PI))
  // the flight layer measures the span to the arm's tip, so the arm must reach the wing tip
  for (const id of ['bat-wings', 'pterosaur-wings']) {
    const plan = flier(id), arm = wingChains(plan)[0], tipX = Math.abs(plan.joints[arm.tip].pos[0])
    const reach = Math.max(...plan.chains.filter(c => c.role === 'digit' && arm.joints.includes(c.parentJoint)).map(c => Math.abs(plan.joints[c.tip].pos[0])), 0)
    assert.ok(tipX >= reach * 0.95, `${id}: arm tip ${tipX.toFixed(3)} inside a finger reaching ${reach.toFixed(3)}`)
  }
  for (const w of wingChains(flier('insect-wings'))) assert.ok(w.joints.length - 1 < 3, 'insect blades fold flat, not in a Z')
})

test('standing, the flight layer folds the wings towards the body', () => {
  for (const id of ['bird-wings', 'insect-wings']) {
    const plan = flier(id), m = new Motion(plan)
    for (let i = 0; i < 45; i++) m.update(1 / 30, { velocity: [0, 0, 0] })
    const w = wingChains(plan)[0], tip = w.joints[w.joints.length - 1], root = w.joints[0]
    const bind = Math.hypot(...plan.joints[tip].pos.map((v, k) => v - plan.joints[root].pos[k]))
    const p = m.pose.worldP(tip), r = m.pose.worldP(root), posed = Math.hypot(p[0] - r[0], p[2] - r[2])
    const span = Math.abs(plan.joints[tip].pos[0] - plan.joints[root].pos[0]), folded = Math.abs(p[0] - r[0])
    assert.ok(folded < span * 0.85, `${id}: tip out ${folded.toFixed(3)} folded against ${span.toFixed(3)} spread`)
    assert.ok(bind > 0 && posed >= 0)
  }
})

test('a wing builds into a mesh', () => {
  const mesh = buildBody(flier('moth-wings'), 'herd')
  assert.ok(mesh.triangles > 1000)
  for (const v of mesh.position) assert.ok(Number.isFinite(v))
})
