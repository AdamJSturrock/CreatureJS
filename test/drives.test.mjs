// Drives without legs and secondary motion: swim, fly, slither, jet, arms, springs.
// Synthetic plans stand in for clades, so these tests only depend on the plan contract.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { allometry } from '../src/genome/allometry.js'
import { Motion } from '../src/motion/index.js'

const finish = (b, size, medium, opts = {}) => {
  const plan = b.finish({ size, ...opts })
  plan.allo = allometry(size, { medium })
  plan.genome = { seed: 7 }
  return plan
}
/** Raise a finished plan by dy metres, so swimmers and fliers start clear of the ground. */
export function lift(plan, dy) {
  const up = p => { p[1] += dy }
  for (const j of plan.joints) up(j.pos)
  for (const c of plan.chains) c.points.forEach(up)
  for (const m of [...plan.masses, ...plan.carves]) up(m.c)
  // parts may keep points of their own (edges, spars): shift every [x, y, z] they hold
  const isP = v => Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number')
  for (const p of plan.parts) for (const [k, v] of Object.entries(p)) {
    if (k === 'dir' || k === 'bend' || !Array.isArray(v)) continue
    if (isP(v)) up(v); else if (v.every(isP)) v.forEach(up)
  }
  for (const k in plan.sockets) up(plan.sockets[k].pos)
  up(plan.bounds.min); up(plan.bounds.max)
  return plan
}
const line = (a, b, n) => Array.from({ length: n }, (_, i) => a.map((v, k) => v + (b[k] - v) * i / (n - 1)))

/** A snake: trunk, head, long tail. Drives: slither. */
export function snakePlan({ size = 2, drive = {} } = {}) {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 10, points: line([0, 0.03, -0.3], [0, 0.03, 0.3], 4), radius: [0.026, 0.03, 0.03, 0.026], width: 1.15, height: 0.85 })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: line([0, 0.03, 0.3], [0, 0.03, 0.4], 3), radius: [0.024, 0.021, 0.022], width: 1.1, height: 0.85 })
  b.chain({ name: 'head', role: 'head', on: neck, at: 1, points: [[0, 0.03, 0.4], [0, 0.032, 0.44], [0, 0.028, 0.48]], radius: [0.026, 0.024, 0.013], width: [1.25, 1.2, 0.9], height: [0.75, 0.7, 0.6] })
  b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 14, points: line([0, 0.03, -0.3], [0, 0.026, -0.6], 4), radius: [0.026, 0.02, 0.011, 0.003], width: 1.1, height: 0.85 })
  b.drive('slither', drive)
  return finish(b, size, 'land')
}

/** A fish or eel: trunk, head, tail with a caudal fin, a pair of pectoral fins and a dorsal frill. */
export function fishPlan({ size = 1.2, drive = { type: 'undulate' } } = {}) {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 6, points: line([0, 0, -0.15], [0, 0, 0.2], 4), radius: [0.07, 0.09, 0.085, 0.07], width: 0.55, height: 1.25 })
  b.chain({ name: 'head', role: 'head', on: spine, at: 1, points: [[0, 0, 0.2], [0, 0, 0.29], [0, -0.01, 0.36]], radius: [0.065, 0.05, 0.02], width: 0.6, height: 1 })
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: line([0, 0, -0.15], [0, 0.005, -0.55], 4), radius: [0.065, 0.04, 0.02, 0.012], width: 0.5, height: 1.2 })
  b.pair((s, n) => b.chain({ name: 'pectoral' + n, role: 'fin', on: spine, at: 0.8, points: [[s * 0.04, -0.03, 0.12], [s * 0.1, -0.06, 0.07], [s * 0.15, -0.08, 0.03]], radius: [0.014, 0.009, 0.004], width: 2.5, height: 0.4, build: 'sweep' }))
  b.chain({ name: 'caudal.top', role: 'fin', on: tail, at: 1, points: [[0, 0.005, -0.55], [0, 0.06, -0.62], [0, 0.11, -0.66]], radius: [0.01, 0.007, 0.003], width: 0.4, height: 2.5, build: 'sweep' })
  b.chain({ name: 'caudal.bottom', role: 'fin', on: tail, at: 1, points: [[0, 0.005, -0.55], [0, -0.05, -0.62], [0, -0.1, -0.66]], radius: [0.01, 0.007, 0.003], width: 0.4, height: 2.5, build: 'sweep' })
  b.chain({ name: 'dorsal', role: 'frill', on: spine, at: 0.6, joints: 3, points: [[0, 0.1, 0.05], [0, 0.16, 0.0], [0, 0.19, -0.06]], radius: [0.012, 0.008, 0.003], width: 0.4, height: 1, build: 'sweep' })
  b.drive(drive.type ?? 'undulate', drive)
  return lift(finish(b, size, 'sea'), size * 0.4)
}

/** A whale: deep body, head, tail with flukes, four hydrofoil flippers. Drives: vertical undulation and rowing. */
export function whalePlan({ size = 14 } = {}) {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 6, points: line([0, 0, -0.25], [0, 0.01, 0.25], 4), radius: [0.1, 0.13, 0.14, 0.13], width: 1, height: 1.05 })
  b.chain({ name: 'head', role: 'head', on: spine, at: 1, points: [[0, 0.01, 0.25], [0, 0.0, 0.38], [0, -0.02, 0.48]], radius: [0.12, 0.1, 0.05], width: 1.05, height: 0.9 })
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: line([0, 0, -0.25], [0, 0.02, -0.62], 4), radius: [0.1, 0.06, 0.03, 0.015], width: [1, 0.8, 0.7, 0.9], height: [1.05, 1.2, 1.1, 0.6] })
  b.pair((s, n) => b.chain({ name: 'fluke' + n, role: 'fin', on: tail, at: 1, points: [[s * 0.01, 0.02, -0.62], [s * 0.08, 0.02, -0.66], [s * 0.15, 0.02, -0.71]], radius: [0.016, 0.012, 0.004], width: 1, height: 0.3, build: 'sweep' }))
  b.pair((s, n) => b.chain({ name: 'fore' + n, role: 'fin', on: spine, at: 0.85, points: [[s * 0.1, -0.06, 0.17], [s * 0.2, -0.1, 0.12], [s * 0.3, -0.13, 0.05], [s * 0.36, -0.14, 0.0]], radius: [0.03, 0.022, 0.014, 0.006], width: 1, height: 0.3, build: 'sweep' }))
  b.pair((s, n) => b.chain({ name: 'hind' + n, role: 'fin', on: spine, at: 0.15, points: [[s * 0.09, -0.06, -0.16], [s * 0.17, -0.09, -0.2], [s * 0.24, -0.11, -0.25]], radius: [0.025, 0.017, 0.006], width: 1, height: 0.3, build: 'sweep' }))
  b.drive('undulate', { plane: 'vertical', from: 0.45, amplitude: 0.08 })
  b.drive('row', { chains: ['fore.L', 'fore.R', 'hind.L', 'hind.R'] })
  return lift(finish(b, size, 'sea'), size * 0.3)
}

/** A ray: flat body with three fin rays per side and a whip tail. Drives: ray. */
export function rayPlan({ size = 3 } = {}) {
  const b = new PlanBuilder()
  const body = b.chain({ name: 'body', role: 'spine', joints: 4, points: line([0, 0, -0.2], [0, 0, 0.22], 3), radius: [0.06, 0.08, 0.05], width: 1.6, height: 0.4 })
  b.pair((s, n) => {
    for (const [i, z, l] of [[0, 0.12, 0.3], [1, 0.0, 0.48], [2, -0.13, 0.3]]) {
      const zt = z - 0.06 - i * 0.04
      b.chain({ name: `wing${i}${n}`, role: 'fin', on: body, at: 0.5, joints: 4, points: [[s * 0.06, 0, z], [s * (0.06 + l * 0.5), 0.005, (z + zt) / 2], [s * (0.06 + l), 0.01, zt]], radius: [0.03, 0.016, 0.004], width: 1.5, height: 0.3, build: 'sweep' })
    }
  })
  b.chain({ name: 'tail', role: 'tail', on: body, at: 0, joints: 10, points: line([0, 0, -0.2], [0, 0, -0.9], 4), radius: [0.02, 0.01, 0.006, 0.003], build: 'sweep' })
  b.drive('ray', {})
  return lift(finish(b, size, 'sea', { measure: 'span' }), size * 0.3)
}

/** A bell with a skirt and hanging tentacles. Drives: jet, drift. */
export function jellyPlan({ size = 1 } = {}) {
  const b = new PlanBuilder()
  const bell = b.chain({ name: 'bell', role: 'bell', joints: 4, points: [[0, 0, 0], [0, 0.12, 0], [0, 0.22, 0], [0, 0.27, 0]], radius: [0.2, 0.21, 0.16, 0.05], up: [0, 0, 1] })
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), side = s > 0.01 ? '.L' : s < -0.01 ? '.R' : ''
    b.chain({ name: `skirt${i}${side}`, role: 'frill', on: bell, at: 0, joints: 3, points: [[s * 0.19, 0.01, c * 0.19], [s * 0.22, -0.08, c * 0.22], [s * 0.21, -0.16, c * 0.21]], radius: [0.03, 0.02, 0.006], width: 1.8, height: 0.3, build: 'sweep' })
    b.chain({ name: `tentacle${i}${side}`, role: 'tentacle', on: bell, at: 0, joints: 10, points: [[s * 0.12, 0, c * 0.12], [s * 0.13, -0.3, c * 0.13], [s * 0.12, -0.6, c * 0.12], [s * 0.1, -0.9, c * 0.1]], radius: [0.012, 0.009, 0.006, 0.002], build: 'sweep' })
  }
  b.drive('jet', {})
  b.drive('drift', {})
  return lift(finish(b, size, 'sea', { measure: 'height' }), size * 1.2)
}

/** A four-winged flier with a tail, perching legs and a head. Drives: flap. */
export function flierPlan({ size = 1.4, legs = true } = {}) {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: line([0, 0.3, -0.12], [0, 0.32, 0.14], 3), radius: [0.045, 0.055, 0.05], height: 1.2 })
  b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [[0, 0.32, 0.14], [0, 0.36, 0.2], [0, 0.38, 0.24]], radius: [0.035, 0.03, 0.03] })
  b.chain({ name: 'head', role: 'head', on: spine, at: 1, points: [[0, 0.38, 0.24], [0, 0.39, 0.3], [0, 0.37, 0.36]], radius: [0.035, 0.03, 0.01] })
  b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 6, points: line([0, 0.3, -0.12], [0, 0.29, -0.5], 3), radius: [0.03, 0.015, 0.004] })
  b.pair((s, n) => {
    for (const [k, at, z] of [['fore', 0.85, 0.1], ['hind', 0.25, -0.06]]) {
      const L = k === 'fore' ? 1 : 0.8
      b.chain({ name: k + 'wing' + n, role: 'wing', on: spine, at, points: [[s * 0.04, 0.34, z], [s * (0.04 + 0.16 * L), 0.35, z + 0.0], [s * (0.04 + 0.34 * L), 0.35, z - 0.02], [s * (0.04 + 0.48 * L), 0.35, z - 0.05], [s * (0.04 + 0.62 * L), 0.35, z - 0.1]], radius: [0.016, 0.012, 0.009, 0.006, 0.003], width: 3, height: 0.3, build: 'sweep' })
    }
    if (!legs) return
    const leg = b.chain({ name: 'leg' + n, role: 'leg', on: spine, at: 0.4, points: [[s * 0.04, 0.27, 0.0], [s * 0.06, 0.15, 0.04], [s * 0.06, 0.03, -0.01], [s * 0.06, 0.0, 0.03]], radius: [0.02, 0.012, 0.008, 0.006], build: 'sweep' })
    b.foot(leg, { radius: 0.006, kind: 'claw' })
  })
  b.drive('flap', {})
  const plan = finish(b, size, 'air', { measure: 'span' })
  return legs ? plan : lift(plan, size * 0.3)
}

/** An eight-armed walker: a mantle on a ring of tentacles. Drives: arms, jet. */
export function octopusPlan({ size = 1.5 } = {}) {
  const b = new PlanBuilder()
  const mantle = b.chain({ name: 'mantle', role: 'spine', joints: 3, points: [[0, 0.12, 0.02], [0, 0.22, -0.04], [0, 0.3, -0.12]], radius: [0.09, 0.11, 0.07], up: [0, 0, 1] })
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), side = s > 0.01 ? '.L' : s < -0.01 ? '.R' : ''
    b.chain({ name: `arm${i}${side}`, role: 'tentacle', on: mantle, at: 0, joints: 10, points: [[s * 0.06, 0.08, c * 0.06 + 0.02], [s * 0.2, 0.03, c * 0.2], [s * 0.4, 0.015, c * 0.4], [s * 0.6, 0.008, c * 0.6]], radius: [0.03, 0.02, 0.01, 0.003], build: 'sweep' })
  }
  b.drive('arms', {})
  b.drive('jet', { chain: 'mantle' })
  return finish(b, size, 'amphibious', { measure: 'span' })
}

/** A small tailed quadruped body without legs, for springs alone. */
export function tailPlan({ size = 1.5 } = {}) {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: line([0, 0.5, -0.3], [0, 0.52, 0.3], 3), radius: 0.12 })
  b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: line([0, 0.52, -0.3], [0, 0.5, -1.1], 4), radius: [0.06, 0.04, 0.02, 0.01] })
  b.pair((s, n) => b.chain({ name: 'ear' + n, role: 'ear', on: spine, at: 1, joints: 3, points: [[s * 0.06, 0.62, 0.3], [s * 0.1, 0.75, 0.28], [s * 0.12, 0.85, 0.26]], radius: [0.03, 0.02, 0.005] }))
  return finish(b, size, 'land', { ground: false })
}

const run = (plan, { seconds = 3, dt = 1 / 60, velocity = [0, 0, 0], each } = {}) => {
  const m = new Motion(plan)
  for (let t = 0; t < seconds; t += dt) { m.update(dt, { velocity }); each?.(m, t) }
  return m
}
// only the layers under test, so tail moods and fidgets do not move the chains
const alone = (m, keep = ['travel', 'springs']) => { m.layers = m.layers.filter(l => keep.includes(l.name)); return m }
const finite = pose => pose.P.every(Number.isFinite) && pose.Q.every(Number.isFinite)
const tipOf = (plan, name) => plan.chains.find(c => c.name === name).tip

test('springs: a tail lags when the body accelerates and settles after', () => {
  const plan = tailPlan(), m = alone(new Motion(plan)), tip = tipOf(plan, 'tail')
  const rest = () => { const p = m.pose.worldP(tip), r = m.pose.root.pos; return [p[0] - r[0], p[1] - r[1], p[2] - r[2]] }
  for (let i = 0; i < 400; i++) m.update(1 / 60)
  const settled = rest()
  // sudden sideways acceleration: the tip should swing the other way (positive control)
  let maxLag = 0
  for (let i = 0; i < 30; i++) { m.update(1 / 60, { velocity: [3, 0, 0], heading: 0 }); maxLag = Math.max(maxLag, settled[0] - rest()[0]) }
  assert.ok(maxLag > 0.02, `tail tip should trail the push, lagged ${maxLag.toFixed(3)} m`)
  for (let i = 0; i < 600; i++) m.update(1 / 60, { velocity: [0, 0, 0], heading: 0 })
  const end = rest()
  assert.ok(Math.hypot(end[0] - settled[0], end[1] - settled[1], end[2] - settled[2]) < 0.01, 'tail settles back')
})

test('springs: no explosion at any step up to 0.1 s, and calm after a teleport', () => {
  const plan = tailPlan(), m = new Motion(plan), tip = tipOf(plan, 'tail')
  for (const dt of [0.001, 0.016, 0.05, 0.1]) for (let i = 0; i < 100; i++) m.update(dt, { velocity: [Math.sin(i) * 6, 0, Math.cos(i * 0.7) * 6], heading: i * 0.3 })
  assert.ok(finite(m.pose))
  m.state.pos = [500, 0, -300]; m.update(1 / 60)
  const a = m.pose.worldP(tip); m.update(1 / 60); const b = m.pose.worldP(tip)
  assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 0.05, 'tail does not whip after a teleport')
})

test('slither: every part of the body passes through the curve the head drew (the head itself is steadied)', () => {
  const plan = snakePlan(), m = alone(new Motion(plan), ['travel', 'slither'])
  const head = plan.chains.find(c => c.name === 'head').base, mid = plan.chains.find(c => c.name === 'tail').joints[7]
  const track = [], L = 2
  let worst = 0, h = 0
  for (let i = 0; i < 900; i++) {
    h += 0.4 / 60
    m.update(1 / 60, { velocity: [Math.sin(h) * 0.5, 0, Math.cos(h) * 0.5] })
    const p = m.pose.worldP(head); track.push([p[0], p[2]])
    if (i > 500) {
      const q = m.pose.worldP(mid)
      let best = Infinity
      for (const t of track) best = Math.min(best, Math.hypot(t[0] - q[0], t[1] - q[2]))
      worst = Math.max(worst, best)
    }
  }
  assert.ok(worst < 0.04 * L, `tail strays ${(worst / L * 100).toFixed(1)}% of a body length from the head's track`)
  // the belly rests on the ground
  const y = m.pose.worldP(mid)[1]
  assert.ok(y > 0 && y < 0.05 * L, `belly height ${y.toFixed(3)}`)
})

const plans = { snake: snakePlan, fish: fishPlan, whale: whalePlan, ray: rayPlan, jelly: jellyPlan, flier: flierPlan, octopus: octopusPlan }
const side = (m, j) => { const p = m.pose.worldP(j), r = m.pose.root.pos, h = m.state.heading; return (p[0] - r[0]) * Math.cos(h) - (p[2] - r[2]) * Math.sin(h) }

test('undulate: the wave grows towards the tail and beats faster with speed (Strouhal)', () => {
  const plan = fishPlan(), tail = tipOf(plan, 'tail'), head = tipOf(plan, 'head')
  const beat = speed => {
    const m = alone(new Motion(plan), ['travel', 'swim'])
    let prev = 0, crossings = 0, hmax = 0, tmax = 0
    for (let i = 0; i < 600; i++) {
      m.update(1 / 60, { velocity: [0, 0, speed] })
      if (i < 240) continue
      const x = side(m, tail)
      if (prev < 0 && x >= 0) crossings++
      prev = x; tmax = Math.max(tmax, Math.abs(x)); hmax = Math.max(hmax, Math.abs(side(m, head)))
    }
    return { f: crossings / 6, tmax, hmax }
  }
  const slow = beat(0.6), fast = beat(1.8)
  assert.ok(fast.f > slow.f * 1.6, `beat ${slow.f.toFixed(2)} Hz slow, ${fast.f.toFixed(2)} Hz fast`)
  assert.ok(fast.tmax > fast.hmax * 3, `tail ${fast.tmax.toFixed(3)} m, head ${fast.hmax.toFixed(3)} m`)
})

test('flap: wings fold on the ground, take off when asked to climb, and beat in the air', () => {
  const plan = flierPlan(), m = new Motion(plan), tip = tipOf(plan, 'forewing.L'), bindTip = plan.joints[tip].pos
  for (let i = 0; i < 120; i++) m.update(1 / 60)
  const folded = m.pose.worldP(tip), r = m.pose.root.pos
  assert.equal(m.state.airborne, 0)
  assert.ok(Math.abs(folded[0] - r[0]) < Math.abs(bindTip[0]) * 0.6, 'folded wing tip comes in towards the body')
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < 240; i++) {
    m.update(1 / 60, { velocity: [0, i < 60 ? 1.5 : 0, 3] })
    if (i > 120) { const y = m.pose.worldP(tip)[1] - m.pose.root.pos[1]; lo = Math.min(lo, y); hi = Math.max(hi, y) }
  }
  assert.equal(m.state.airborne, 1)
  assert.ok(m.state.pos[1] > 0.3, `climbed to ${m.state.pos[1].toFixed(2)} m`)
  assert.ok(hi - lo > 0.2, `wing tip sweeps ${(hi - lo).toFixed(2)} m`)
})

test('jet: the bell squeezes quickly and refills slowly', () => {
  const plan = jellyPlan(), m = alone(new Motion(plan), ['travel', 'jet']), j = plan.chains.find(c => c.role === 'bell').joints[0]
  const s = []
  for (let i = 0; i < 900; i++) { m.update(1 / 120, { velocity: [0, 0.2, 0] }); s.push(m.pose.s[j]) }
  // time spent getting narrower against time spent getting wider
  let down = 0, up = 0
  for (let i = 300; i < s.length; i++) { if (s[i] < s[i - 1] - 1e-6) down++; else if (s[i] > s[i - 1] + 1e-6) up++ }
  assert.ok(Math.min(...s.slice(300)) < 0.85, 'the bell contracts')
  assert.ok(up > down * 1.5, `squeeze ${down} steps, refill ${up} steps`)
})

test('arms: a planted arm holds its ground while the body walks over it', () => {
  const plan = octopusPlan(), m = alone(new Motion(plan), ['travel', 'arms'])
  const arm = plan.chains.find(c => c.name.startsWith('arm')), tip = arm.joints[arm.joints.length - 3]
  const layer = m.layer('arms')
  let worst = 0, held = 0, last = null
  for (let i = 0; i < 600; i++) {
    m.update(1 / 60, { velocity: [0, 0, 0.25] })
    const p = m.pose.worldP(tip)
    if (last && i > 60) {
      const moved = Math.hypot(p[0] - last[0], p[2] - last[2])
      if (moved < 0.002) held++
      else if (moved < 0.02 && held > 10) worst = Math.max(worst, moved)
    }
    last = p
  }
  void layer
  assert.ok(held > 120, `outer arm held still for ${held} frames`)
})

test('drives: deterministic, finite at any step, and cheap', () => {
  for (const [name, make] of Object.entries(plans)) {
    const go = () => {
      const m = new Motion(make())
      for (let i = 0; i < 200; i++) m.update([1 / 60, 0.1, 0.001, 1 / 30][i % 4], { velocity: [Math.sin(i * 0.05), Math.cos(i * 0.03) * 0.3, 1 + Math.sin(i * 0.02)] })
      return m
    }
    const a = go(), b = go()
    assert.ok(finite(a.pose), `${name} stays finite`)
    assert.deepEqual(Array.from(a.pose.q), Array.from(b.pose.q), `${name} is deterministic`)
    // time each of our layers; a low percentile of single calls ignores a busy machine's interruptions
    const m = new Motion(make()), mine = ['swim', 'fly', 'slither', 'jet', 'arms', 'springs']
    for (const l of m.layers) if (mine.includes(l.name)) {
      const inner = l.update.bind(l); l.times = []; l.update = dt => { const t0 = performance.now(); inner(dt); l.times.push(performance.now() - t0) }
    }
    for (let i = 0; i < 400; i++) m.update(1 / 60, { velocity: [0.2, 0, 1] })
    for (const l of m.layers) if (l.times) {
      const ms = l.times.slice(100).sort((a, b) => a - b)[Math.floor(l.times.length * 0.2)]
      if (process.env.CREATURE_COST) console.log(`${name} ${l.name} ${(ms * 1000).toFixed(1)} us`)
      assert.ok(ms < 0.2, `${name} ${l.name} costs ${ms.toFixed(3)} ms`)
    }
  }
})

test('slither and undulate on one body: it slithers on land and swims in water', () => {
  const make = () => { const plan = snakePlan(); plan.drives.push({ type: 'undulate', plane: 'side', from: 0.1 }); return plan }
  const dry = new Motion(make()), wet = new Motion(make(), { water: () => 5 })
  for (let i = 0; i < 120; i++) { dry.update(1 / 60, { velocity: [0, 0, 0.5] }); wet.update(1 / 60, { velocity: [0, 0, 0.5] }) }
  assert.ok((dry.state.swim ?? 0) < 0.01, 'on land the swim layer stays out')
  assert.ok(wet.state.swim > 0.99, `in water it swims (${wet.state.swim})`)
})

test('flap: small fliers hover nose up when slow, big ones keep nearly level', () => {
  const pitch = size => {
    const m = new Motion(flierPlan({ size, legs: false }))
    for (let i = 0; i < 300; i++) m.update(1 / 60, { velocity: [0, 0, 0.05 * size] })
    const f = m.pose.worldQ(0), q = f, fwd = [2 * (q[0] * q[2] + q[3] * q[1]), 2 * (q[1] * q[2] - q[3] * q[0]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])]
    return Math.atan2(fwd[1], Math.hypot(fwd[0], fwd[2]))
  }
  const small = pitch(0.4), big = pitch(4)
  assert.ok(small > 0.3, `small flier pitches ${small.toFixed(2)} rad`)
  assert.ok(big < 0.25, `big flier pitches ${big.toFixed(2)} rad`)
})

test('flap: asked to run, a flier with feet takes off and holds its height; asked to walk, it lands and folds', () => {
  const plan = flierPlan(), m = new Motion(plan), tip = tipOf(plan, 'forewing.L')
  for (let i = 0; i < 60; i++) m.update(1 / 60, { velocity: [0, 0, m.gears.walk] })
  assert.equal(m.state.airborne, 0, 'walking keeps it on the ground')
  for (let i = 0; i < 360; i++) m.update(1 / 60, { velocity: [0, 0, m.gears.run] })
  assert.equal(m.state.airborne, 1)
  assert.ok(m.state.pos[1] > plan.size, `cruising at ${m.state.pos[1].toFixed(2)} m`)
  for (let i = 0; i < 600; i++) m.update(1 / 60, { velocity: [0, 0, m.gears.walk * 0.5] })
  assert.equal(m.state.airborne, 0, 'landed')
  const r = m.pose.root.pos, p = m.pose.worldP(tip)
  assert.ok(Math.abs(p[0] - r[0]) < Math.abs(plan.joints[tip].pos[0]) * 0.6, 'wings folded again')
})

/** A skin glider: a trunk with four limbs and a tail, no feet, no bell. Its only drive is drift. */
export function gliderPlan({ size = 0.5 } = {}) {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: line([0, 0, -0.15], [0, 0, 0.15], 3), radius: 0.06, width: 1.3, height: 0.8 })
  b.chain({ name: 'head', role: 'head', on: spine, at: 1, points: [[0, 0, 0.15], [0, 0.01, 0.22], [0, 0, 0.27]], radius: [0.045, 0.04, 0.015] })
  b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 6, points: line([0, 0, -0.15], [0, 0, -0.5], 3), radius: [0.03, 0.02, 0.008] })
  b.pair((s, n) => {
    b.chain({ name: 'arm' + n, role: 'arm', on: spine, at: 0.85, points: [[s * 0.05, 0, 0.1], [s * 0.1, -0.06, 0.14], [s * 0.12, -0.12, 0.12]], radius: [0.015, 0.011, 0.008], build: 'sweep' })
    b.chain({ name: 'leg' + n, role: 'arm', on: spine, at: 0.15, points: [[s * 0.05, 0, -0.1], [s * 0.1, -0.06, -0.12], [s * 0.12, -0.12, -0.08]], radius: [0.016, 0.012, 0.008], build: 'sweep' })
  })
  b.drive('drift', { bob: 0.02 })
  return finish(b, size, 'air', { ground: false })
}

test('flap: the wing beats at the rate Pennycuick gives for its mass, span and area', () => {
  const plan = flierPlan({ legs: false }), m = new Motion(plan), F = m.gears.fly
  const want = F.mass ** 0.375 * Math.sqrt(m.gravity) * F.span ** (-23 / 24) * F.area ** (-1 / 3) * 1.225 ** -0.375 * (F.kind === 'insect' ? 1.5 : 1)
  assert.ok(Math.abs(F.beat - want) < 1e-9, 'published beat is the relation')
  const tip = tipOf(plan, 'forewing.L')
  let prev = 0, up = 0, beats = 0
  for (let i = 0; i < 480; i++) {
    m.update(1 / 60, { velocity: [0, 0, F.cruise * 1.25] })
    const y = m.pose.worldP(tip)[1] - m.state.pos[1], dy = y - prev
    if (i >= 120 && dy < 0 && up > 0) beats++
    up = dy || up; prev = y
  }
  const seen = beats / 6
  assert.ok(seen > F.beat * 0.6 && seen < F.beat * 1.6, `beats ${seen.toFixed(1)} Hz, Pennycuick ${F.beat.toFixed(1)} Hz`)
})

test('nothing hangs: a drifting body with nothing to float on glides down and rests', () => {
  const plan = gliderPlan(), m = new Motion(plan, { pos: [0, 3, 0] })
  assert.ok(m.layer('fly'), 'it glides')
  let lastY = m.state.pos[1], rose = 0, spreadSeen = 0
  for (let i = 0; i < 900; i++) {
    m.update(1 / 60, { velocity: [0, i < 300 ? 1 : 0, 2] })
    if (m.state.pos[1] > lastY + 1e-6) rose++
    lastY = m.state.pos[1]; spreadSeen = Math.max(spreadSeen, m.state.fly ?? 0)
  }
  assert.equal(rose, 0, 'it never climbs, whatever it is asked')
  assert.ok(spreadSeen > 0.9, 'it spreads its limbs while gliding')
  assert.equal(m.state.airborne, 0, 'it comes to rest on the ground')
})

test('nothing hangs: a big legless flier asked to stop settles to the ground; a small one hovers', () => {
  const end = size => {
    const m = new Motion(flierPlan({ size, legs: false }))
    for (let i = 0; i < 600; i++) m.update(1 / 60, { velocity: [0, 0, 0] })
    return m.state.airborne
  }
  assert.equal(end(4), 0, 'big wings cannot hold still in the air')
  assert.equal(end(0.4), 1, 'small wings hover')
})

test('speeds follow mass: flight cruise near what animals of that weight fly at, swimming within the hump', async () => {
  const { topSwim } = await import('../src/motion/swim.js')
  for (const size of [0.3, 1.4, 6]) {
    const m = new Motion(flierPlan({ size, legs: false })), F = m.gears.fly, usual = Math.sqrt(2 * 47 * (F.mass * m.gravity) ** (1 / 3) / (1.225 * 0.6))
    assert.ok(F.cruise >= usual * 0.69 && F.cruise <= usual * 1.41, `cruise ${F.cruise.toFixed(1)} m/s, usual ${usual.toFixed(1)}`)
    assert.ok(F.stall < F.cruise && F.cruise < F.top)
  }
  const fish = new Motion(fishPlan()), S = fish.gears.swim
  assert.ok(S.top <= topSwim(S.mass) + 1e-9 && fish.gears.run <= S.top, 'swims no faster than its mass allows')
})

test('flap: nothing that heavy flies; a flightless winged body stays down and keeps its walking gears', () => {
  const light = new Motion(flierPlan({ size: 4, legs: true })), heavy = new Motion(flierPlan({ size: 9, legs: true }))
  assert.equal(light.gears.fly.canFly, true, `a ${light.gears.fly.mass.toFixed(0)} kg flier of ${light.gears.fly.span.toFixed(1)} m flies`)
  assert.equal(heavy.gears.fly.canFly, false, `a ${heavy.gears.fly.mass.toFixed(0)} kg body cannot`)
  for (let i = 0; i < 300; i++) heavy.update(1 / 60, { velocity: [0, i < 60 ? 3 : 0, heavy.gears.run] })
  assert.equal(heavy.state.airborne, 0, 'asked to climb and run, it stays on the ground')
  assert.ok(heavy.gears.run < heavy.gears.fly.cruise, 'its run gear is a run, not a flight')
})
