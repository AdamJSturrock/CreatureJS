import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, resolveGenome, CLADES } from '../src/genome/genome.js'
import '../src/clades/vaultknuckle.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { validateBody } from '../src/body/validate.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)
const chain = (plan, name) => plan.chains.find(c => c.name === name)

test('vaultknuckle is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('vaultknuckle')
  assert.ok(c)
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('24 seeds grow with knuckles and feet on the ground and joints in budget', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'vaultknuckle', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 4, `seed ${seed}`)
    for (const f of plan.contacts) {
      const y = plan.joints[f.joint].pos[1] - f.radius
      assert.ok(Math.abs(y) < plan.size * 0.005, `seed ${seed}: ${plan.chains[f.chain].name} at ${y}`)
    }
    for (const c of plan.chains) if (['leg', 'arm', 'jaw', 'neck', 'head', 'spine', 'digit'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    // meshing is the slow part: build a sample of the seeds
    for (const q of seed % 12 === 0 ? ['game'] : seed % 4 ? [] : ['herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      for (const v of mesh.position) assert.ok(Number.isFinite(v))
      // no part floats free or sits on the skin without a root
      assert.deepEqual(validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind)).map(p => p.message), [], `seed ${seed} ${q}`)
      assert.ok(!mesh.stats.swept.includes(chain(plan, 'spine').id), `seed ${seed} ${q}: the spine was swept`)
    }
  }
})

test('a knuckle-walker: arms longer and thicker than the legs, shoulders well above the hips, no tail', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const plan = grow({ clade: 'vaultknuckle', seed })
    const arm = chain(plan, 'arm.L'), leg = chain(plan, 'leg.L'), spine = chain(plan, 'spine')
    const len = c => c.joints.slice(1).reduce((s, j, i) => s + Math.hypot(...[0, 1, 2].map(k => plan.joints[j].pos[k] - plan.joints[c.joints[i]].pos[k])), 0)
    assert.ok(len(arm) > len(leg) * 1.25, `seed ${seed}: arm ${len(arm)} leg ${len(leg)}`)
    assert.ok(arm.radiusAt(0.3) > leg.radiusAt(0.3), `seed ${seed}`)
    assert.ok(spine.point(1)[1] > spine.point(0)[1] * 1.6, `seed ${seed}: hunch`)
    assert.ok(!plan.chains.some(c => c.role === 'tail'))
    // the elbows bow out past the hands
    const elbow = plan.joints[arm.joints[1]].pos[0], hand = plan.joints[arm.tip].pos[0]
    assert.ok(Math.abs(elbow) > Math.abs(hand), `seed ${seed}: elbow ${elbow} hand ${hand}`)
  }
})

test('each hand has one vault claw and three fingers; eye pairs follow the gene', () => {
  const plan = grow({ clade: 'vaultknuckle', seed: 5 })
  const arm = chain(plan, 'arm.L')
  assert.equal(plan.parts.filter(p => p.kind === 'claw' && p.chain === arm.id).length, 1)
  assert.equal(plan.chains.filter(c => c.role === 'digit' && c.name.endsWith('.L')).length, 3)
  const eyes = n => grow({ clade: 'vaultknuckle', seed: 5, units: { 'eyes.pairs': n } }).parts.filter(p => p.kind === 'eye').length
  assert.equal(eyes(1), 2)
  assert.equal(eyes(2), 4)
  assert.equal(eyes(3), 6)
})

test('every archetype resolves and paints its own palette', () => {
  const seen = new Set()
  for (const a of CLADES.get('vaultknuckle').archetypes) {
    const plan = grow(resolveGenome({ clade: 'vaultknuckle', archetype: a.name, seed: 3 }))
    const mesh = buildBody(plan, 'far'), skin = paint(plan, mesh)
    assert.ok(skin.color.every(Number.isFinite))
    seen.add(plan.skin.scheme)
  }
  assert.ok(seen.size >= 4, [...seen].join(', '))
})
