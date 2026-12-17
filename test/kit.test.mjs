import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { buildBody } from '../src/body/build.js'
import { allometry } from '../src/genome/allometry.js'
import * as kit from '../src/clades/kit/index.js'
import { qRotate } from '../src/core/math.js'
import { Field } from '../src/body/field.js'
import { validateBody } from '../src/body/validate.js'

const ctx = { allo: allometry(2) }
const legsFor = { cursorial: 'digitigrade', heavy: 'pillar', hunched: 'knuckle', sprawled: 'sprawled', segmented: 'arched', dome: 'arched' }

function creature(type, o = {}) {
  const b = new PlanBuilder(), body = kit.torso(b, { type, hip: type === 'sprawled' ? 0.3 : 0.8, ...o.torso }, ctx)
  const leg = o.leg ?? legsFor[type], legs = []
  legs.push(...kit.pair(b, body, { type: leg, at: 'hind', ...o.limb }, ctx))
  legs.push(...kit.pair(b, body, { type: leg, at: 'fore', ...o.limb }, ctx))
  if (type === 'segmented' || type === 'dome') legs.push(...kit.pair(b, body, { type: leg, at: 0.5, name: 'mid', ...o.limb }, ctx))
  const tail = kit.tail(b, body, { type: o.tail ?? 'whip' }, ctx)
  return { b, body, legs, tail }
}
const finite = plan => plan.joints.every(j => j.pos.every(Number.isFinite)) && plan.masses.every(m => m.c.every(Number.isFinite) && m.r.every(v => v > 0))

test('every torso builds, grounds its feet and meshes', () => {
  for (const type of Object.keys(kit.TORSOS)) {
    const { b, legs } = creature(type), plan = b.finish({ size: 2 })
    assert.ok(finite(plan), type)
    assert.equal(plan.contacts.length, legs.length, `${type}: one contact per leg`)
    const floor = Math.min(...plan.contacts.map(c => plan.joints[c.joint].pos[1] - c.radius))
    assert.ok(Math.abs(floor) < 1e-6, `${type}: feet on the ground`)
    const mesh = buildBody(plan, 'far')
    assert.ok(mesh.triangles > 200, `${type}: meshed`)
    assert.ok(mesh.position.every(Number.isFinite), `${type}: finite vertices`)
  }
})

test('every limb, foot and tail type builds', () => {
  for (const type of kit.LIMB_TYPES) {
    const { b } = creature('cursorial', { leg: type })
    assert.ok(finite(b.finish({ size: 2 })), type)
  }
  for (const type of Object.keys(kit.FEET)) {
    const { b } = creature('cursorial', { limb: { foot: type } })
    assert.ok(finite(b.finish({ size: 2 })), type)
  }
  for (const type of kit.TAIL_TYPES) {
    const { b, tail } = creature('cursorial', { tail: type })
    assert.equal(tail.chain.role, 'tail')
    assert.ok(finite(b.finish({ size: 2 })), type)
  }
})

test('options at both ends of their ranges stay finite', () => {
  for (const end of [0, 1]) {
    const pick = ranges => Object.fromEntries(Object.entries(ranges).map(([k, r]) => [k, r[end]]))
    const torso = pick(kit.TORSO_RANGES), limb = pick(kit.LIMB_RANGES)
    delete limb.reach
    for (const type of ['cursorial', 'heavy', 'segmented']) {
      const { b } = creature(type, { torso, limb })
      assert.ok(finite(b.finish({ size: 2 })), `${type} at ${end ? 'max' : 'min'}`)
    }
  }
})

test('runners tuck the belly up and heavy animals let it hang', () => {
  const run = creature('cursorial').body, heavy = creature('heavy').body
  assert.ok(run.belly > run.chestBottom + 0.1 * run.L, 'tucked waist above the brisket')
  assert.ok(heavy.belly < heavy.chestBottom + 0.02 * heavy.L, 'heavy belly at or below the brisket')
})

test('knees fold the way they are bent', () => {
  const { legs } = creature('cursorial')
  const hind = legs[0], knee = hind.chain.limits[1], hock = hind.chain.limits[2]
  // the stifle and hock bend in opposite senses about the side axis
  assert.ok(Math.abs(knee.axis[0]) > 0.9 && Math.abs(hock.axis[0]) > 0.9)
  assert.ok(Math.sign(knee.axis[0]) !== Math.sign(hock.axis[0]), 'zigzag leg')
  // each joint can fold further than it can straighten
  for (const l of [knee, hock]) assert.ok(l.max > -l.min)
})

test('limbs hang from high on the trunk and carry no flesh above their root joint', () => {
  const { b, body, legs } = creature('cursorial')
  // flesh above the pivot swings the opposite way to the leg and tears away from the trunk at every stride
  const reach = m => Math.hypot(...[0, 1, 2].map(k => qRotate(m.rot, [+(k === 0), +(k === 1), +(k === 2)])[1] * m.r[k]))
  for (const leg of legs) {
    const top = Math.max(...b.masses.filter(m => m.chain === leg.chain.id && m.shape === 'ellipsoid').map(m => m.c[1] + reach(m)))
    assert.ok(top < leg.root.pos[1] + 0.015 * body.L, `${leg.chain.name}: muscle stays below the joint (${(top - leg.root.pos[1]).toFixed(3)})`)
    // and the joint itself is high: above the belly line and the brisket, not hanging from them
    assert.ok(leg.root.pos[1] > (leg.where === 'fore' ? body.chestBottom : body.belly), `${leg.chain.name} hangs from high on the trunk`)
  }
})

test('free limbs do not stand on the ground', () => {
  const b = new PlanBuilder(), body = kit.torso(b, { hip: 0.8 }, ctx)
  kit.pair(b, body, { type: 'digitigrade', at: 'hind' }, ctx)
  const arms = kit.pair(b, body, { type: 'raptorial', at: 'fore' }, ctx)
  const plan = b.finish({ size: 2 })
  assert.equal(plan.contacts.length, 2)
  assert.ok(arms.every(a => a.chain.role === 'arm'))
})

test('the same options give the same plan', () => {
  const a = creature('heavy', { tail: 'club' }).b.finish({ size: 3 }), c = creature('heavy', { tail: 'club' }).b.finish({ size: 3 })
  assert.equal(JSON.stringify(a), JSON.stringify(c))
})

test('dress keeps one accent and one rhythm', () => {
  const { b, body } = creature('cursorial')
  const head = b.chain({ name: 'head', role: 'head', on: body.spine, at: 1, points: [body.neck.pos, [0, body.neck.pos[1] + 0.1, body.neck.pos[2] + 0.3]], radius: 0.08 })
  const out = kit.dress(b, [
    { kind: 'horns', type: 'swept', on: head, tier: 'accent' },
    { kind: 'horns', type: 'nasal', on: head, tier: 'accent' },
    { kind: 'spines', on: body.spine, tier: 'rhythm' },
    { kind: 'plates', on: body.spine, tier: 'rhythm' }
  ], ctx)
  assert.deepEqual(out.map(o => o.tier), ['accent', 'rhythm', 'calm', 'calm'])
  assert.ok(b.parts.filter(p => p.kind === 'horn').length === 3)
})

// Surface height under a point, found by walking up from below the ground until we leave the flesh.
const floorAt = (field, x, z, top) => { let y = -0.05; while (y < top && field.eval(x, y, z) > 0) y += 0.0005; return y }

test('the ground presses pads flat', () => {
  const b = new PlanBuilder(), out = kit.build(b, { torso: { type: 'heavy' }, fore: { type: 'pillar' } }, ctx)
  const plan = b.finish({ size: 2 }), field = new Field(plan), leg = plan.chains[out.fore[0].chain.id], tip = plan.joints[leg.tip].pos, r = leg.radiusAt(1)
  const centre = floorAt(field, tip[0], tip[2], r), aside = floorAt(field, tip[0] + r * 0.5, tip[2], r)
  assert.ok(centre < r * 0.15, 'the sole touches the ground')
  assert.ok(Math.abs(aside - centre) < r * 0.05, `flat sole: ${centre.toFixed(4)} vs ${aside.toFixed(4)}`)
})

test('the flank hollow sinks the skin', () => {
  const b = new PlanBuilder(), body = kit.torso(b, { type: 'cursorial', hip: 0.8 }, ctx)
  const plan = b.finish({ size: 2 }), spine = plan.chains[body.spine.id]
  const flat = { ...plan, carves: plan.carves.filter(c => c.shape === 'crease') }
  const out = f => { const p = spine.point(0.4); let x = 0; while (x < 1 && f.eval(x, p[1] - 0.02, p[2]) < 0) x += 0.0005; return x }
  const carved = out(new Field(plan)), smooth = out(new Field(flat))
  assert.ok(smooth - carved > 0.004, `hollow depth ${(smooth - carved).toFixed(4)} m`)
})

test('kit bodies mesh sound: no floating parts, every root sunk in, all numbers finite', () => {
  const bodies = [
    { torso: { type: 'cursorial' }, fore: { type: 'digitigrade' }, hind: { type: 'digitigrade' }, tail: { type: 'club' } },
    { torso: { type: 'heavy' }, fore: { type: 'pillar' }, hind: { type: 'pillar' }, tail: { type: 'plume' } },
    { torso: { type: 'sprawled' }, fore: { type: 'sprawled', foot: 'webbed' }, hind: { type: 'sprawled' }, legs: 0.32 }
  ]
  for (const o of bodies) {
    const b = new PlanBuilder()
    kit.build(b, o, ctx)
    const plan = b.finish({ size: 2 }), mesh = buildBody(plan, 'game')
    const bad = validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind))
    assert.deepEqual(bad.map(p => `${p.kind}: ${p.message}`), [], o.torso.type)
  }
})

test('forms() dresses hand-built limbs and leaves kit limbs alone', () => {
  const b = new PlanBuilder(), body = kit.torso(b, { hip: 0.8 }, ctx)
  // a hand-built slender leg, as a sculptor would lay it
  const leg = b.chain({ name: 'leg.L', role: 'leg', on: body.spine, at: 0.1, points: [[0.09, 0.8, -0.4], [0.11, 0.5, -0.25], [0.12, 0.25, -0.45], [0.12, 0.04, -0.4]], radius: [0.09, 0.07, 0.05, 0.04] })
  kit.limb(b, body, { type: 'digitigrade', at: 'fore' }, ctx)
  const before = b.carves.length + b.masses.length, kitLeg = b.chains.find(c => c.style?.kit)
  const owned = id => [...b.masses, ...b.carves].filter(m => m.chain === id).length, kitBefore = owned(kitLeg.id)
  const out = kit.forms(b, ctx)
  assert.ok(out.edges > 0 && out.tendons > 0, JSON.stringify(out))
  assert.ok(b.carves.length + b.masses.length > before)
  assert.equal(owned(kitLeg.id), kitBefore, 'kit limbs are already dressed')
  assert.ok(owned(leg.id) > 0)
})

test('the shared limb genes: any genome stands, proportions move as designed, knees sit forward', async () => {
  const { readGene } = await import('../src/genome/genome.js')
  const { Rng } = await import('../src/core/rng.js')
  const defs = kit.limbGenes({ pairs: ['fore', 'hind'] }), rng = new Rng(7)
  const make = (values, done = true) => {
    const g = id => readGene(defs[id], values[id] ?? 0.5), b = new PlanBuilder()
    const fore = kit.limbOptions(g, 'fore'), hind = kit.limbOptions(g, 'hind')
    const o = kit.build(b, { fore: { type: 'digitigrade', ...fore }, hind: { type: 'digitigrade', ...hind }, legs: 0.85 * hind.length }, ctx)
    return { b, o, plan: done ? b.finish({ size: 2 }) : null }
  }
  for (let i = 0; i < 12; i++) {
    const values = Object.fromEntries(Object.keys(defs).map(k => [k, rng.next()]))
    const { plan } = make(values)
    assert.ok(finite(plan), `genome ${i}`)
    const floor = Math.min(...plan.contacts.map(c => plan.joints[c.joint].pos[1] - c.radius))
    assert.ok(Math.abs(floor) < 1e-6 && plan.contacts.length === 4, `genome ${i} stands`)
  }
  // the lower bones carry the variety: long feet against short ones
  const ratio = v => { const leg = make({ 'limbs.lower': v }).o.hind[0].points, l = k => Math.hypot(...leg[k + 1].map((x, j) => x - leg[k][j])); return l(2) / l(0) }
  assert.ok(ratio(1) > ratio(0) * 1.6, 'lower bones lengthen')
  // the stifle sits towards the front of the leg: more flesh behind it than in front
  // measured on the unfinished plan, in builder units
  const { b, o } = make({}, false), hind = o.hind[0], knee = hind.points[1], front = [0, 0, 1]
  const reach = dir => { let k = 0; while (k < 0.5 && kit.depthAt(b, [hind.chain], knee.map((x, j) => x + dir[j] * k)) < 0) k += 0.002; return k }
  assert.ok(reach([0, 0, -1]) > reach(front) * 1.8, `behind ${reach([0, 0, -1]).toFixed(3)} vs front ${reach(front).toFixed(3)}`)
})
