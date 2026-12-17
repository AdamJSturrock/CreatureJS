import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import '../src/clades/hexhorn.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { validateBody } from '../src/body/validate.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)
const chain = (plan, name) => plan.chains.find(c => c.name === name)

test('hexhorn is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('hexhorn')
  assert.ok(c)
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('24 seeds grow at game and herd quality with six feet on the ground', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'hexhorn', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 6, `seed ${seed}`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: foot ${plan.chains[f.chain].name} at ${y}`)
    }
    for (const c of plan.chains) if (['leg', 'jaw', 'neck', 'head', 'tail', 'spine'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    // meshing is the slow part: build a sample of the seeds
    for (const q of seed % 12 === 0 ? ['game'] : seed % 3 ? [] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      for (const v of mesh.position) assert.ok(Number.isFinite(v))
      // no part floats free or sits on the skin without a root
      assert.deepEqual(validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind)).map(p => p.message), [], `seed ${seed} ${q}`)
      // the trunk must stay flesh: a trunk that turns into a tube loses its masses and plates float
      assert.ok(!mesh.stats.swept.includes(chain(plan, 'spine').id), `seed ${seed} ${q}: the spine was swept`)
    }
  }
})

test('legs step up in girth from the rear pair to the front pillars', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'hexhorn', seed })
    const r = n => chain(plan, n).radiusAt(0.5)
    assert.ok(r('fore.L') > r('mid.L') && r('mid.L') > r('hind.L'), `seed ${seed}: ${r('fore.L')} ${r('mid.L')} ${r('hind.L')}`)
  }
  // positive control: the taper gene moves the hind legs towards the front ones
  const ratio = v => { const p = grow({ clade: 'hexhorn', seed: 1, units: { 'legs.taper': v } }); return chain(p, 'hind.L').radiusAt(0.5) / chain(p, 'fore.L').radiusAt(0.5) }
  assert.ok(ratio(0.96) > ratio(0.6) * 1.06, `${ratio(0.96)} vs ${ratio(0.6)}`)
})

test('the back climbs to the hump and the head hangs below it, horn wider than the forelegs', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'hexhorn', seed })
    const spine = chain(plan, 'spine'), head = chain(plan, 'head')
    assert.ok(spine.point(0.8)[1] > spine.point(0)[1] * 1.12, `seed ${seed}: no wedge`)
    assert.ok(head.point(1)[1] < spine.point(1)[1], `seed ${seed}: head above the hump`)
    const horns = plan.parts.filter(p => p.kind === 'horn' && p.chain === head.id && p.at && Math.abs(p.dir[0]) > 0.5)
    assert.equal(horns.length, 2, `seed ${seed}: plough horn arms`)
    const reach = Math.max(...horns.map(h => Math.abs(h.at[0]) + h.length * plan.unit * 0.55))
    const foot = Math.abs(plan.joints[chain(plan, 'fore.L').tip].pos[0])
    assert.ok(reach > foot * 0.8, `seed ${seed}: horn reach ${reach} vs foot ${foot}`)
  }
})

test('the plate count follows its gene and the plates glow at the seams', () => {
  const plates = n => grow({ clade: 'hexhorn', seed: 2, units: { 'plates.count': n, 'vents.glow': 0.8 } })
  const centre = plan => plan.parts.filter(p => p.kind === 'plate' && p.chain === 0 && p.theta === 0).length
  assert.equal(centre(plates(5)), 5)
  assert.equal(centre(plates(7)), 7)
  assert.ok(plates(5).parts.some(p => p.slot === 'gel'))
  assert.ok(!grow({ clade: 'hexhorn', seed: 2, units: { 'vents.glow': 0 } }).parts.some(p => p.slot === 'gel'))
})

test('every archetype resolves and paints its own palette', () => {
  const seen = new Set()
  for (const a of CLADES.get('hexhorn').archetypes) {
    const plan = grow(resolveGenome({ clade: 'hexhorn', archetype: a.name, seed: 3 }))
    const mesh = buildBody(plan, 'herd'), skin = paint(plan, mesh)
    assert.ok(skin.color.every(Number.isFinite))
    seen.add(skin.palette?.scheme ?? plan.skin.scheme)
  }
  assert.ok(seen.size >= 4, [...seen].join(', '))
})
