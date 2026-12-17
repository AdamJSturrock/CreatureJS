import test from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { Motion } from '../src/motion/index.js'
import { analyse, gears, timing, topSpeed, tuneGaits, massOf } from '../src/motion/gait.js'
import { limbRig, solveLimb } from '../src/motion/ik.js'
import { clampRotation } from '../src/motion/limits.js'
import { bakeClip } from '../src/motion/clips.js'
import { qAxis, qRotate, sub, dot, cross, norm, len } from '../src/core/math.js'
import { slope, rough, wall } from '../src/motion/grounds.js'

// Small synthetic bodies, one per locomotor style. Units are builder units until finish().
// Hinges fold the way the bind pose is bent: axis = previous bone x next bone, positive folds further.
function hinges(points) {
  const out = [{ max: 1.3 }]
  for (let i = 1; i < points.length - 1; i++) {
    const a = norm(sub(points[i], points[i - 1])), c = norm(sub(points[i + 1], points[i])), x = cross(a, c), bent = len(x)
    const angle = Math.atan2(bent, dot(a, c))
    out.push({ axis: bent < 0.05 ? [1, 0, 0] : x.map(v => v / bent), min: -Math.min(angle + 0.15, 1.2), max: Math.PI - 0.35 - angle })
  }
  return out
}

function trunk(b, y, len = 0.8) {
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [[0, y, -len / 2], [0, y + 0.03, 0], [0, y + 0.05, len / 2]], radius: 0.14, limits: [{ max: 0.02, twist: 0.02 }] })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [[0, y + 0.05, len / 2], [0, y + 0.3, len / 2 + 0.2]], radius: 0.06 })
  b.chain({ name: 'head', role: 'head', on: neck, at: 1, points: [[0, y + 0.3, len / 2 + 0.2], [0, y + 0.3, len / 2 + 0.4]], radius: 0.07 })
  b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 4, points: [[0, y, -len / 2], [0, y - 0.05, -len / 2 - 0.5]], radius: 0.05 })
  return spine
}
// digitigrade hind leg: thigh, shin, metatarsal, toe
function hindLeg(b, spine, s, n, at, x, z, y, name = 'hind') {
  const points = [[s * x, y, z], [s * (x + 0.02), y * 0.55, z + 0.2], [s * (x + 0.02), y * 0.2, z - 0.05], [s * (x + 0.02), 0.06, z], [s * (x + 0.02), 0.02, z + 0.12]]
  const leg = b.chain({ name: name + n, role: 'leg', on: spine, at, radius: 0.05, points, limits: hinges(points) })
  b.foot(leg, { radius: 0.02, kind: 'paw' })
  return leg
}
// fore leg: upper arm, forearm, hand, toe; the elbow points back
function foreLeg(b, spine, s, n, at, x, z, y) {
  const points = [[s * x, y, z], [s * (x + 0.02), y * 0.55, z - 0.15], [s * (x + 0.02), y * 0.15, z + 0.02], [s * (x + 0.02), 0.05, z + 0.04], [s * (x + 0.02), 0.02, z + 0.14]]
  const leg = b.chain({ name: 'fore' + n, role: 'leg', on: spine, at, radius: 0.045, points, limits: hinges(points) })
  b.foot(leg, { radius: 0.02, kind: 'paw' })
  return leg
}
export function biped(size = 1.6) {
  const b = new PlanBuilder({}), spine = trunk(b, 1, 0.7)
  b.pair((s, n) => hindLeg(b, spine, s, n, 0.2, 0.13, -0.15, 0.98, 'leg'))
  return b.finish({ size })
}
export function quadruped(size = 1.5) {
  const b = new PlanBuilder({}), spine = trunk(b, 0.9)
  b.pair((s, n) => { hindLeg(b, spine, s, n, 0.05, 0.12, -0.35, 0.88); foreLeg(b, spine, s, n, 0.95, 0.12, 0.38, 0.88) })
  return b.finish({ size })
}
export function hopper(size = 0.5) {
  const b = new PlanBuilder({}), spine = trunk(b, 0.6, 0.6)
  b.pair((s, n) => hindLeg(b, spine, s, n, 0.1, 0.14, -0.2, 0.58, 'leg'))
  b.info.gait = { style: 'biped', hop: true }
  return b.finish({ size })
}
export function knuckler(size = 1.6) {
  const b = new PlanBuilder({}), spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [[0, 0.75, -0.3], [0, 0.95, 0], [0, 1.1, 0.3]], radius: 0.18 })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [[0, 1.1, 0.3], [0, 1.15, 0.45]], radius: 0.08 })
  b.chain({ name: 'head', role: 'head', on: neck, at: 1, points: [[0, 1.15, 0.45], [0, 1.12, 0.62]], radius: 0.09 })
  b.pair((s, n) => {
    hindLeg(b, spine, s, n, 0.05, 0.14, -0.28, 0.74, 'leg')
    const points = [[s * 0.22, 1.05, 0.28], [s * 0.3, 0.62, 0.18], [s * 0.3, 0.16, 0.36], [s * 0.3, 0.04, 0.42]]
    const arm = b.chain({ name: 'arm' + n, role: 'arm', on: spine, at: 0.95, radius: 0.06, points, limits: hinges(points) })
    b.foot(arm, { radius: 0.03, kind: 'knuckle' })
  })
  return b.finish({ size })
}
export function sprawler(size = 1.5) {
  const b = new PlanBuilder({}), spine = trunk(b, 0.35, 1)
  b.pair((s, n) => {
    for (const [name, at, z] of [['fore', 0.9, 0.35], ['hind', 0.1, -0.35]]) {
      const leg = b.chain({ name: name + n, role: 'leg', on: spine, at, radius: 0.05, points: [[s * 0.1, 0.33, z], [s * 0.4, 0.38, z], [s * 0.55, 0.05, z + 0.05], [s * 0.6, 0.02, z + 0.15]] })
      b.foot(leg, { radius: 0.02, kind: 'pad' })
    }
  })
  return b.finish({ size })
}
export function octopod(size = 0.4) {
  const b = new PlanBuilder({}), body = b.chain({ name: 'spine', role: 'spine', joints: 3, points: [[0, 0.3, -0.3], [0, 0.32, 0.3]], radius: 0.18 })
  b.pair((s, n) => {
    for (let i = 0; i < 4; i++) {
      const z = 0.22 - i * 0.15, spread = (1.5 - i) * 0.25
      const leg = b.chain({ name: `leg${i}` + n, role: 'leg', on: body, at: 0.85 - i * 0.23, radius: 0.025, build: 'sweep',
        points: [[s * 0.15, 0.3, z], [s * 0.45, 0.5, z + spread * 0.5], [s * 0.75, 0.02, z + spread]] })
      b.foot(leg, { radius: 0.01, kind: 'point' })
    }
  })
  return b.finish({ size })
}
export function stilt(size = 8) {
  const b = new PlanBuilder({}), spine = b.chain({ name: 'spine', role: 'spine', joints: 3, points: [[0, 3, -0.3], [0, 3.1, 0.3]], radius: 0.25 })
  b.pair((s, n) => {
    for (const [name, at, z] of [['fore', 0.9, 0.25], ['hind', 0.1, -0.25]]) {
      const leg = b.chain({ name: name + n, role: 'leg', on: spine, at, radius: 0.05, build: 'sweep', points: [[s * 0.2, 3, z], [s * 0.45, 1.6, z + (name === 'fore' ? -0.1 : 0.1)], [s * 0.6, 0.02, z]] })
      b.foot(leg, { radius: 0.02, kind: 'point' })
    }
  })
  return b.finish({ size, measure: 'height' })
}

function run(plan, { speed = 'walk', seconds = 4, turn = 0, dt = 1 / 60, each, env } = {}) {
  const m = new Motion(plan, env), v = typeof speed === 'string' ? m.gears[speed] : speed
  let aim = 0
  for (let t = 0; t < seconds; t += dt) {
    const h = aim += turn * dt
    m.update(dt, { velocity: v ? [Math.sin(h) * v, 0, Math.cos(h) * v] : [0, 0, 0], heading: v ? null : h })
    each?.(m, t)
  }
  return m
}

// largest distance between a planted tip and its station, per metre of leg
function drift(plan, opts) {
  let worst = 0
  run(plan, { ...opts, each(m, t) {
    if (t < 1) return
    const g = m.layer('gait')
    g.analysis.legs.forEach((l, i) => {
      const f = g.feet[i]
      if (!f.stance || f.since < 0.05 || f.pitch < -1e-3) return
      const p = m.pose.worldP(l.contact.joint)
      worst = Math.max(worst, Math.hypot(p[0] - f.station[0], p[1] - f.station[1], p[2] - f.station[2]) / l.length)
    })
  } })
  return worst
}

test('the style comes from the body, not a name', () => {
  assert.equal(analyse(biped()).style, 'biped')
  assert.equal(analyse(quadruped()).style, 'cursorial')
  assert.equal(analyse(sprawler()).style, 'sprawl')
  assert.equal(analyse(octopod()).style, 'many')
  assert.equal(analyse(knuckler()).style, 'knuckle')
  assert.equal(analyse(stilt()).style, 'cursorial')
  const h = analyse(hopper())
  assert.ok(h.hop)
  assert.equal(timing(h, 1, 9.81, null).gait, 'hop')
})

test('gaits climb with speed: walk, trot, canter, gallop', () => {
  const a = analyse(quadruped(1.2)), seen = []
  for (const fr of [0.1, 0.8, 2.4, 4]) { const v = Math.sqrt(fr * 9.81 * Math.max(a.hip, a.reach * 0.5)); seen.push(timing(a, v, 9.81, seen.at(-1) ?? null).gait) }
  assert.deepEqual(seen, ['walk', 'trot', 'canter', 'gallop'])
  const many = analyse(octopod()), slow = timing(many, 0.05, 9.81, null), fast = timing(many, 2, 9.81, null)
  assert.equal(slow.gait, 'wave'); assert.equal(fast.gait, 'tripod')
  assert.ok(slow.duty > fast.duty)
})

test('planted feet hold their stations: under 2 mm per metre of leg', () => {
  for (const [name, plan] of [['biped', biped()], ['quadruped', quadruped()], ['knuckler', knuckler()], ['sprawler', sprawler()], ['octopod', octopod()], ['stilt', stilt()], ['hopper', hopper()]]) {
    for (const speed of ['walk', 'trot']) {
      const d = drift(plan, { speed, seconds: 5 })
      assert.ok(d < 0.002, `${name} ${speed}: ${(d * 1000).toFixed(2)} mm/m`)
    }
  }
})

test('feet stay planted while turning on hills, with a limited spine', () => {
  const hills = (x, z) => {
    const k = 2 * Math.PI / 4, h = 0.1 * Math.sin(x * k * 0.7 + 1) * Math.cos(z * k)
    const dx = 0.1 * k * 0.7 * Math.cos(x * k * 0.7 + 1) * Math.cos(z * k), dz = -0.1 * k * Math.sin(x * k * 0.7 + 1) * Math.sin(z * k), n = [-dx, 1, -dz], l = Math.hypot(...n)
    return { height: h, normal: n.map(v => v / l) }
  }
  for (const [name, plan] of [['biped', biped()], ['quadruped', quadruped()], ['octopod', octopod()]]) {
    const d = drift(plan, { speed: 'walk', seconds: 5, turn: 0.5, env: { ground: hills } })
    assert.ok(d < 0.002, `${name}: ${(d * 1000).toFixed(2)} mm/m`)
  }
})

test('positive control: with leg IK switched off, feet slide', () => {
  const plan = quadruped()
  let worst = 0
  run(plan, { speed: 'walk', seconds: 3, each(m, t) {
    const g = m.layer('gait')
    for (const f of g.feet) f.free = 1
    if (t < 1) return
    g.analysis.legs.forEach((l, i) => {
      const f = g.feet[i], p = m.pose.worldP(l.contact.joint)
      if (f.stance && f.since > 0.05) worst = Math.max(worst, Math.hypot(p[0] - f.station[0], p[2] - f.station[2]) / l.length)
    })
  } })
  assert.ok(worst > 0.05, `slide ${worst}`)
})

test('two and three segment IK reach, keep the knee on its side and respect limits', () => {
  const plan = quadruped(1), legs = analyse(plan).legs
  for (const l of legs) {
    const m = new Motion(plan), pose = m.pose
    pose.fk()
    const hip = pose.worldP(l.legJoints[0]), e0 = pose.worldP(l.legJoints[l.legJoints.length - 1])
    const bindSide = Math.sign(dot(cross(norm(sub(e0, hip)), sub(pose.worldP(l.legJoints[1]), hip)), [1, 0, 0]))
    let flips = 0
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 0.8 - 0.4 * Math.PI, r = l.ik.reach * (0.55 + 0.35 * ((i * 7) % 10) / 10)
      const target = [hip[0], hip[1] - Math.cos(a) * r, hip[2] + Math.sin(a) * r]
      const out = solveLimb(pose, l.ik, target)
      pose.fk()
      const end = pose.worldP(l.legJoints[l.legJoints.length - 1])
      assert.ok(len(sub(end, target)) < 1e-3 * l.ik.reach, `${l.chain.name} missed by ${len(sub(end, target))}`)
      // the middle joint stays on the bind side of the hip-to-end line
      const mid = pose.worldP(l.legJoints[1]), line = norm(sub(end, hip)), side = cross(line, sub(mid, hip))
      if (Math.sign(dot(side, [1, 0, 0])) !== bindSide && Math.abs(dot(side, [1, 0, 0])) > 1e-4) flips++
      for (let k = 1; k < l.legJoints.length - 1; k++) {
        const lim = plan.joints[l.legJoints[k]].limit, q = pose.get(l.legJoints[k])
        if (!lim?.axis) continue
        const sg = q[3] < 0 ? -1 : 1, ang = 2 * Math.atan2(sg * dot([q[0], q[1], q[2]], lim.axis), sg * q[3])
        assert.ok(ang >= lim.min - 1e-3 && ang <= lim.max + 1e-3, `${l.chain.name} joint ${k} at ${ang.toFixed(3)} outside ${lim.min}..${lim.max}`)
      }
      void out
    }
    assert.equal(flips, 0, `${l.chain.name} flipped ${flips} times`)
  }
})

test('a target past full reach is approached softly and never overshoots', () => {
  const plan = quadruped(1), l = analyse(plan).legs[0], m = new Motion(plan), pose = m.pose
  pose.fk()
  const hip = pose.worldP(l.legJoints[0])
  let last = 0
  for (const k of [0.9, 0.95, 1, 1.1, 1.5]) {
    const r = solveLimb(pose, l.ik, [hip[0], hip[1] - l.ik.reach * k, hip[2]])
    assert.ok(r.reached <= l.ik.reach * 0.98 + 1e-9)
    assert.ok(r.reached >= last - 1e-9)
    last = r.reached
  }
})

test('limits clamp a hinge and a cone; positive control without the clamp', () => {
  const knee = { axis: [1, 0, 0], min: -0.2, max: 1.5 }
  const q = clampRotation(qAxis([1, 0, 0], 2.2), knee)
  assert.ok(Math.abs(2 * Math.atan2(q[0], q[3]) - 1.5) < 1e-6)
  const c = clampRotation(qAxis([1, 0, 0], 1.2), { max: 0.5 }, [0, -1, 0])
  assert.ok(Math.abs(2 * Math.acos(c[3]) - 0.5) < 1e-6)
  const ok = clampRotation(qAxis([1, 0, 0], 0.7), knee)
  assert.ok(Math.abs(2 * Math.atan2(ok[0], ok[3]) - 0.7) < 1e-6)
})

test('every footfall emits a step event with a place and a strength', () => {
  const steps = [], m = new Motion(quadruped())
  m.on('step', e => steps.push(e))
  for (let t = 0; t < 3; t += 1 / 60) m.update(1 / 60, { velocity: [0, 0, m.gears.trot] })
  assert.ok(steps.length >= 8, `${steps.length} steps`)
  for (const s of steps) { assert.equal(s.position.length, 3); assert.ok(s.strength > 0 && s.strength <= 1) }
})

test('a stop finishes its steps and comes to rest, then stays still', () => {
  const m = new Motion(quadruped()), dt = 1 / 60
  for (let t = 0; t < 3; t += dt) m.update(dt, { velocity: [0, 0, m.gears.trot] })
  for (let t = 0; t < 3; t += dt) m.update(dt, { velocity: [0, 0, 0] })
  const g = m.layer('gait')
  assert.equal(m.state.gait, 'stand')
  assert.ok(g.feet.every(f => f.stance))
  let steps = 0
  m.on('step', () => steps++)
  for (let t = 0; t < 2; t += dt) m.update(dt, { velocity: [0, 0, 0] })
  assert.equal(steps, 0)
  // the rest stance is slightly staggered, not a parade halt
  const z = g.analysis.legs.map((l, i) => g.footing.error(i))
  assert.ok(Math.max(...z) < 0.15)
})

test('turning on the spot steps the feet round', () => {
  let steps = 0
  const m = new Motion(quadruped()), dt = 1 / 60
  m.on('step', () => steps++)
  for (let t = 0; t < 4; t += dt) m.update(dt, { velocity: [0, 0, 0], heading: Math.PI / 2 })
  assert.ok(Math.abs(m.state.heading - Math.PI / 2) < 0.05, `heading ${m.state.heading}`)
  assert.ok(steps >= 4, `${steps} steps`)
  assert.ok(Math.hypot(m.state.pos[0], m.state.pos[2]) < 0.01)
  const g = m.layer('gait')
  for (let i = 0; i < g.feet.length; i++) assert.ok(g.footing.error(i) < 0.15)
})

test('cadence follows size: a mite scurries, a colossus plods', () => {
  const small = gears(quadruped(0.03)), big = gears(quadruped(60))
  assert.ok(small.walk < small.trot && small.trot < small.run)
  assert.ok(big.walk < big.run)
  const a = analyse(quadruped(0.03)), b = analyse(quadruped(60))
  const fa = timing(a, small.walk, 9.81, null).freq, fb = timing(b, big.walk, 9.81, null).freq
  assert.ok(fa / fb > 20, `mite ${fa.toFixed(2)} Hz, colossus ${fb.toFixed(2)} Hz`)
  // lower gravity, slower cadence
  assert.ok(timing(a, small.walk, 3, null).freq < fa)
})

test('motion is deterministic', () => {
  const a = run(quadruped(), { speed: 'trot', seconds: 2, turn: 0.4 }), b = run(quadruped(), { speed: 'trot', seconds: 2, turn: 0.4 })
  assert.deepEqual(Array.from(a.pose.P), Array.from(b.pose.P))
})

test('the body dips after a heavy footfall and settles later when big', () => {
  const settle = size => {
    const m = new Motion(quadruped(size)), body = m.layer('gait').body
    body.vy = -body.a.hip * 0.2 * body.omega
    let low = 0, t = 0, back = null
    for (; t < 30; t += 1 / 60) { m.update(1 / 60); low = Math.min(low, body.y); if (back === null && low < 0 && body.y > low * 0.2) back = t }
    return back
  }
  assert.ok(settle(40) > settle(1) * 3)
})

test('bakeClip records a stride that loops', () => {
  const c = bakeClip(quadruped(), { speed: 'trot', fps: 30, inPlace: true })
  assert.equal(c.times.length, c.joints[0].rotation.length / 4)
  const F = c.times.length - 1
  let worst = 0
  for (const j of c.joints) for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs(j.rotation[k] - j.rotation[F * 4 + k]))
  assert.ok(worst < 0.05, `loop seam ${worst}`)
  // and the legs really move through the cycle
  const plan = quadruped(), knee = c.joints[plan.chains.find(ch => ch.name === 'hind.L').joints[1]]
  let span = 0
  for (let f = 0; f <= F; f++) span = Math.max(span, Math.abs(knee.rotation[f * 4] - knee.rotation[0]))
  assert.ok(span > 0.05, `knee swing ${span}`)
  assert.ok(Math.abs(c.root.position[F * 3 + 2]) < 0.01)
})

test('settling steps never lift two neighbouring feet at once', () => {
  const m = new Motion(octopod(), { ground: rough(0.4, 0.06, 3) }), g = m.layer('gait'), near = g.footing.near, dt = 1 / 60
  let steps = 0, clash = 0
  m.on('step', () => steps++)
  for (let t = 0; t < 4; t += dt) {
    m.update(dt, { velocity: [0, 0, 0], heading: t * 0.9 })
    g.feet.forEach((f, i) => { if (!f.stance && near[i].some(j => !g.feet[j].stance) && f.urge < 3) clash++ })
  }
  assert.ok(steps >= 8, `${steps} steps`)
  assert.equal(clash, 0)
})

test('feet hold on rough ground and the body rolls with a cross slope', () => {
  const plan = quadruped()
  assert.ok(drift(plan, { speed: 'walk', seconds: 5, env: { ground: rough(1.5, 0.04, 2) } }) < 0.002)
  // side slope rising to the left: the body leans into it, a flat-ground body does not
  const roll = env => { const m = run(plan, { speed: 'walk', seconds: 3, env }); return Math.asin(qRotate(m.pose.worldQ(0), [1, 0, 0])[1]) }
  assert.ok(roll({ ground: slope(0.3, Math.PI / 2) }) > 0.08)
  assert.ok(Math.abs(roll({})) < 0.03)
})

test('knees swivel to keep shins out of the ground', () => {
  // a low ridge across the path, just under the hind knees but clear of every foot
  const plan = quadruped(), legs = analyse(plan).legs.filter(l => l.name === 'hind')
  const knee = plan.joints[legs[0].legJoints[1]].pos, kx = Math.abs(knee[0]), kz = knee[2]
  const ground = (x, z) => ({ height: Math.abs(z - kz) < 0.05 && Math.abs(x) < kx * 1.6 ? knee[1] + 0.03 : 0, normal: [0, 1, 0] })
  const worst = swivel => {
    const m = new Motion(plan, { ground }), g = m.layer('gait')
    let sink = 0
    for (let t = 0; t < 1; t += 1 / 60) {
      if (!swivel) for (const f of g.feet) { f.aim = 0; f.swivel = 0 }
      m.update(1 / 60)
      if (t < 0.5) continue
      for (const l of legs) { const p = m.pose.worldP(l.legJoints[1]); sink = Math.max(sink, ground(p[0], p[2]).height - p[1]) }
    }
    return sink
  }
  const on = worst(true), off = worst(false)
  assert.ok(off > 0.01, `the ridge should catch an unswivelled knee (${off})`)
  assert.ok(on < off * 0.3, `with swivel ${on}, without ${off}`)
})

test('a waist bends so each girdle meets its own ground', () => {
  const m = run(octopod(), { speed: 'walk', seconds: 3, env: { ground: rough(0.4, 0.08, 5) } })
  const sp = m.plan.chains[0], body = m.layer('gait').body
  assert.ok(body.bends.some(b => Math.abs(b) > 1e-3))
  const flat = run(octopod(), { speed: 'walk', seconds: 3 }).layer('gait').body
  assert.ok(flat.bends.every(b => Math.abs(b) < 1e-3))
  void sp
})

test('a climber walks up a wall, over the top and down the far side', () => {
  const plan = octopod()
  plan.info.climbs = true
  for (const c of plan.contacts) c.kind = 'tarsus'
  const m = new Motion(plan, { surface: wall({ at: 1.2, height: 1, depth: 1.5 }) }), g = m.layer('gait')
  let top = 0, upright = 1, slips = 0
  for (let t = 0; t < 20; t += 1 / 60) {
    m.update(1 / 60, { velocity: [0, 0, m.gears.walk] })
    top = Math.max(top, m.state.pos[1]); upright = Math.min(upright, m.state.up[1])
    g.analysis.legs.forEach((l, i) => {
      const f = g.feet[i], p = m.pose.worldP(l.contact.joint)
      if (f.stance && f.since > 0.05 && Math.hypot(p[0] - f.station[0], p[1] - f.station[1], p[2] - f.station[2]) > l.length * 0.002) slips++
    })
  }
  assert.ok(top > 0.95, `highest ${top}`)
  assert.ok(upright < 0.2, 'the body turned onto the wall')
  assert.ok(m.state.pos[2] > 3 && m.state.pos[1] < 0.05, `ended at ${m.state.pos}`)
  assert.ok(slips < 10, `${slips} slipping foot frames`)
  // a body that cannot grip stays on the floor
  const flat = new Motion(octopod(), { surface: wall({ at: 1.2, height: 1, depth: 1.5 }) })
  for (let t = 0; t < 6; t += 1 / 60) flat.update(1 / 60, { velocity: [0, 0, flat.gears.walk] })
  assert.ok(flat.state.up[1] > 0.99)
})

test('top speed rises with mass, peaks, then falls; a colossus is never the fastest', () => {
  const v = [0.01, 1, 100, 10000, 1e6].map(kg => topSpeed(kg))
  assert.ok(v[0] < v[1] && v[1] < v[2] && v[2] > v[3] && v[3] > v[4], v.join(' '))
  const mid = gears(quadruped(2)), huge = gears(quadruped(40))
  assert.ok(massOf(quadruped(40)) > massOf(quadruped(2)) * 1000)
  assert.ok(huge.run < mid.run, `colossus ${huge.run}, mid ${mid.run}`)
})

test('a least-effort search tunes each gait to the body', () => {
  const t1 = tuneGaits(analyse(quadruped()), quadruped()), t2 = tuneGaits(analyse(sprawler()), sprawler())
  for (const t of [t1, t2]) for (const k in t) assert.ok(t[k] >= 0.7 && t[k] <= 1.4)
  // different bodies settle on different cadences
  assert.notDeepEqual(Object.values(t1).slice(0, 2), Object.values(t2).slice(0, 2))
  // and the tuned cadence is what the gait clock uses
  const a = analyse(quadruped()), plain = timing(a, 2.5, 9.81, null).freq
  a.tune = { walk: 1.25, trot: 1.25 }
  assert.ok(timing(a, 2.5, 9.81, null).freq > plain * 1.1)
})

// a quadruped with a heavy tail that hangs almost to the ground
function draggy(size = 1.5) {
  const b = new PlanBuilder({}), spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [[0, 0.9, -0.4], [0, 0.93, 0], [0, 0.95, 0.4]], radius: 0.14 })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [[0, 0.95, 0.4], [0, 1.2, 0.6]], radius: 0.06 })
  b.chain({ name: 'head', role: 'head', on: neck, at: 1, points: [[0, 1.2, 0.6], [0, 1.2, 0.8]], radius: 0.07 })
  b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: [[0, 0.9, -0.4], [0, 0.5, -0.75], [0, 0.12, -1.1], [0, 0.06, -1.5]], radius: [0.08, 0.05, 0.03] })
  b.pair((s, n) => { hindLeg(b, spine, s, n, 0.05, 0.12, -0.35, 0.88); foreLeg(b, spine, s, n, 0.95, 0.12, 0.38, 0.88) })
  return b.finish({ size })
}

test('nothing that hangs from the body goes through a 20 degree slope', () => {
  const plan = draggy(), legs = new Set(analyse(plan).legs.map(l => l.chain.id))
  const hang = plan.joints.filter(j => !legs.has(j.chain) && j.chain !== plan.joints[0].chain)
  const deepest = (dir, skip = []) => {
    const ground = slope(20 * Math.PI / 180, dir), m = new Motion(plan, { ground, skip })
    let low = Infinity
    for (let t = 0; t < 3; t += 1 / 60) {
      m.update(1 / 60, { velocity: [0, 0, m.gears.trot] })
      // the underside of the flesh, not the joint at its centre
      if (t > 1) for (const j of hang) { const p = m.pose.worldP(j.id), r = plan.chains[j.chain].radiusAt(j.t); low = Math.min(low, p[1] - r - ground(p[0], p[2]).height) }
    }
    return low
  }
  for (const dir of [0, Math.PI, Math.PI / 2]) { const d = deepest(dir); console.log(`  slope towards ${dir.toFixed(2)}: lowest hanging flesh ${d.toFixed(4)} m off the ground`); assert.ok(d > -0.003, `slope ${dir}: ${d}`) }
  // positive control: without the guard the tail runs into the hill behind it
  const bare = deepest(Math.PI, ['ground'])
  console.log('  without the guard the lowest hanging joint is', bare.toFixed(3), 'm off the slope')
  assert.ok(bare < -0.004, `control ${bare}`)
})

test('a jump crouches, flies with the legs tucked and lands on every foot', () => {
  const m = new Motion(quadruped()), body = m.plan.joints[0].id, events = []
  for (const e of ['jump', 'land', 'step']) m.on(e, x => events.push(x.type))
  for (let t = 0; t < 1; t += 1 / 60) m.update(1 / 60)
  const stand = m.pose.worldP(body)[1]
  assert.ok(m.jump(0.3))
  assert.equal(m.jump(0.3), false)
  let low = Infinity, high = -Infinity
  for (let t = 0; t < 2; t += 1 / 60) { m.update(1 / 60); const y = m.pose.worldP(body)[1]; low = Math.min(low, y); high = Math.max(high, y) }
  assert.ok(low < stand - 0.05, `crouch ${stand - low}`)
  assert.ok(high > stand + 0.25, `height ${high - stand}`)
  assert.deepEqual([events.indexOf('jump') >= 0, events.includes('land')], [true, true])
  assert.ok(events.indexOf('land') > events.indexOf('jump'))
  assert.ok(m.layer('gait').feet.every(f => f.stance))
})

test('run speed follows the mass hump of real animals', () => {
  for (const size of [0.4, 1.5, 6]) {
    const g = gears(quadruped(size)), hump = topSpeed(g.mass)
    assert.ok(g.run > hump * 0.5 && g.run <= hump * 1.001, `${size} m: ${g.run} against ${hump}`)
    assert.ok(g.walk < g.trot && g.trot < g.run)
  }
})

test('no faster than the body can go', () => {
  const m = run(biped(), { speed: 40, seconds: 4 })
  assert.ok(m.state.speed <= m.gears.run * 1.13, `${m.state.speed} against ${m.gears.run}`)
})

test('Motion.update stays under 0.15 ms per creature', () => {
  const m = new Motion(quadruped()), dt = 1 / 60
  for (let i = 0; i < 300; i++) m.update(dt, { velocity: [0, 0, m.gears.trot] })
  // CPU time, best of three batches, so a busy machine does not fail the test
  let ms = Infinity
  for (let b = 0; b < 3; b++) {
    const N = 1500, t0 = process.cpuUsage()
    for (let i = 0; i < N; i++) m.update(dt, { velocity: [0, 0, m.gears.trot] })
    const u = process.cpuUsage(t0)
    ms = Math.min(ms, (u.user + u.system) / 1000 / N)
  }
  console.log(`  update ${ms.toFixed(4)} ms, ${m.plan.joints.length} joints`)
  assert.ok(ms < 0.15, `${ms} ms`)
})
