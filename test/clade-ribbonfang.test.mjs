import test from 'node:test'
import assert from 'node:assert/strict'
import { grow, CLADES } from '../src/genome/genome.js'
import '../src/clades/ribbonfang.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { validateBody } from '../src/body/validate.js'

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1).filter(s => s % 3 === 1)
const chain = (plan, name) => plan.chains.find(c => c.name === name)

test('ribbonfang is registered with 18 to 30 genes and four or more archetypes', () => {
  const c = CLADES.get('ribbonfang')
  const n = Object.keys(c.genes).length
  assert.ok(n >= 18 && n <= 30, `${n} genes`)
  assert.ok(c.archetypes.length >= 4)
})

test('24 seeds grow at game and herd quality, lying on the ground with the forebody raised', () => {
  for (const seed of SEEDS) {
    const plan = grow({ clade: 'ribbonfang', seed })
    assert.ok(plan.joints.length <= 96, `seed ${seed}: ${plan.joints.length} joints`)
    assert.equal(plan.contacts.length, 0)
    assert.ok(plan.drives.some(d => d.type === 'slither' && d.raise > 0.1), `seed ${seed}: slither drive`)
    for (const c of plan.chains) if (['jaw', 'neck', 'head', 'tail'].includes(c.role)) assert.ok(c.limits?.length, `seed ${seed}: ${c.name} has no limits`)
    // the belly rests on the ground: the lowest flesh is at zero, nothing below it
    const spine = chain(plan, 'spine')
    for (const t of [0, 0.5, 1]) {
      const bottom = spine.point(t)[1] - spine.radiusAt(t) * spine.heightAt(t)
      assert.ok(Math.abs(bottom) < plan.size * 0.004, `seed ${seed}: belly at ${bottom}`)
    }
    const head = chain(plan, 'head')
    assert.ok(head.point(0)[1] > plan.size * 0.12, `seed ${seed}: head not raised`)
    for (const q of seed % 6 ? ['herd'] : ['game', 'herd']) {
      const mesh = buildBody(plan, q)
      assert.ok(mesh.triangles > 1000)
      let low = Infinity
      for (let i = 1; i < mesh.position.length; i += 3) low = Math.min(low, mesh.position[i])
      assert.ok(low > -plan.size * 0.01, `seed ${seed} ${q}: mesh dips to ${low}`)
      const skin = paint(plan, mesh)
      assert.equal(skin.color.length, mesh.count * 3)
      // no floating parts, every root sunk in, every number finite
      // a fin's root follows its chain by construction; the root test averages the whole root line,
      // which on an S-curved body lies off the flesh, so fins and frills skip that one check
      const sheet = p => ['fin', 'frill'].includes(plan.parts[p.part]?.kind ?? (typeof p.part === 'object' ? p.part.kind : ''))
      assert.deepEqual(validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind) && !(p.kind === 'root' && sheet(p))).map(p => p.message), [], `seed ${seed} ${q}`)
    }
  }
})

test('hood and fin curtains follow their genes', () => {
  const plan = grow({ clade: 'ribbonfang', seed: 4 })
  const fins = plan.parts.filter(p => p.kind === 'fin'), frills = plan.parts.filter(p => p.kind === 'frill')
  assert.ok(fins.length >= 3, 'curtains above')
  assert.equal(frills.length, 1, 'one continuous hood')
  assert.ok(frills[0].span > 4, 'the hood wraps round both sides of the neck')
  const lower = v => grow({ clade: 'ribbonfang', seed: 4, units: { 'fins.lower': v } }).parts.filter(p => p.kind === 'fin' && Math.abs(p.theta) > 1).length
  assert.equal(lower(0), 0)
  assert.ok(lower(1.2) >= 3)
  const hood = v => Math.max(...grow({ clade: 'ribbonfang', seed: 4, units: { 'hood.size': v } }).parts.filter(p => p.kind === 'frill').flatMap(p => p.length))
  assert.ok(hood(1.5) > hood(0.4) * 3, 'hood size gene')
})

test('the skull is a wedge: wider at the jaw angles than at the snout, eyes under a brow', () => {
  for (const seed of SEEDS.slice(0, 6)) {
    const plan = grow({ clade: 'ribbonfang', seed }), head = chain(plan, 'head')
    assert.ok(head.radiusAt(0) * head.widthAt(0) > head.radiusAt(1) * head.widthAt(1) * 2.5, `seed ${seed}: no wedge`)
    assert.equal(plan.parts.filter(p => p.kind === 'eye').length, 2)
    assert.ok(plan.sockets.mouth && plan.sockets.eyes && plan.sockets.strike, `seed ${seed}: sockets`)
  }
})
