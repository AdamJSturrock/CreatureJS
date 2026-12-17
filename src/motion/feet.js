// Footholds and leg IK.
//
// Footing: every foot holds a world station through stance and swings along an
// arc to a predicted station: where its home under the hip will be at mid-stance,
// given the body's velocity and turn rate. Ground height and normal are sampled
// per foot. Toes peel off at the end of stance and land heel or toe first by foot
// kind. The gait clock only says when a foot may lift and when it should be down;
// each foot keeps its own swing, so changing gait never teleports a foot.
//
// createFeet: the IK layer, run after every other layer, bends each leg to its foot.

import { clamp, lerp, smooth, add, scale, qAxis, qMul, qFromTo, qRotate, qNorm, qSlerp } from '../core/math.js'
import { solveLimb } from './ik.js'
import { limitsFor, applyLimits } from './limits.js'

const minJerk = t => { t = clamp(t); return t * t * t * (10 - 15 * t + 6 * t * t) }
const yawRot = (h, v) => { const c = Math.cos(h), s = Math.sin(h); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c] }

// how far a foot rolls (radians): peel at toe-off, angle at touchdown (+ toes first, - heel first), whether the heel strikes
const ROLL = {
  paw: { peel: 0.75, land: 0.12, swing: 1.1 },
  pad: { peel: 0.9, land: -0.3, swing: 0.6, heel: true },
  hoof: { peel: 0.55, land: 0.1, swing: 1.3 },
  claw: { peel: 0.5, land: 0.15, swing: 0.8 },
  pillar: { peel: 0.25, land: 0.02, swing: 0.3 },
  point: { peel: 0, land: 0, swing: 0 },
  flipper: { peel: 0.5, land: 0.1, swing: 0.9 },
  knuckle: { peel: 0.45, land: 0.15, swing: 0.6 },
  sucker: { peel: 0.6, land: 0, swing: 0.4 }
}

export class Footing {
  /** @param {import('./index.js').Motion} m @param {object} a analysis from gait.analyse */
  constructor(m, a) {
    this.m = m; this.a = a
    const rng = m.rng.fork('stance'), st = m.state
    this.minSwing = 0.18 / Math.sqrt(9.81 / Math.max(0.01, a.hip)) * Math.PI
    this.feet = a.legs.map(l => {
      // a slightly staggered rest stance, the same every time for this creature
      const rest = [rng.range(-0.03, 0.03) * l.length, 0, rng.range(-0.07, 0.07) * l.length]
      const f = { stance: true, station: [0, 0, 0], normal: [0, 1, 0], yaw: st.heading, pos: [0, 0, 0], from: [0, 0, 0], to: [0, 0, 0],
        t: 0, lift: 0, pitch: 0, heel: 0, since: 1, free: 0, rest, roll: ROLL[l.kind] ?? ROLL.paw, yaw0: st.heading, load: 0, swingTime: 0.3, left: 0 }
      this.ground(l, this.home(l, f, 0, 0), f.station, f.normal)
      f.pos = f.station.slice(); f.to = f.station.slice()
      return f
    })
  }
  /** Where foot l would rest under the body `ahead` seconds from now. */
  home(l, f, ahead, run) {
    const st = this.m.state, h = st.heading + st.turn * Math.min(ahead, 0.8)
    const narrow = this.a.style === 'biped' ? lerp(1, 0.55, run) : lerp(1, 0.85, run)
    const still = st.speed < this.m.gears.walk * 0.15 ? 1 : 0
    const local = [l.home[0] * narrow + f.rest[0] * still, 0, l.home[2] + f.rest[2] * still]
    const w = yawRot(h, local)
    // where the body will be: current velocity, eased towards what the host asks for
    const want = this.m.input.velocity ?? [0, 0, 0], dx = want[0] - st.vel[0], dz = want[2] - st.vel[2], dv = Math.hypot(dx, dz)
    const reach = Math.min(dv, this.m.gears.accel * ahead) * 0.5 * ahead / Math.max(dv, 1e-9)
    return [st.pos[0] + st.vel[0] * ahead + dx * reach + w[0], 0, st.pos[2] + st.vel[2] * ahead + dz * reach + w[2]]
  }
  ground(l, p, out, normal) {
    const g = this.m.sample(p[0], p[2]), n = g.normal ?? [0, 1, 0], k = l.tip[1]
    out[0] = p[0] + n[0] * k; out[1] = g.height + n[1] * k; out[2] = p[2] + n[2] * k
    if (normal) { normal[0] = n[0]; normal[1] = n[1]; normal[2] = n[2] }
    return out
  }
  /** How far each foot is from where it would rest, in leg lengths. */
  error(i) {
    const l = this.a.legs[i], f = this.feet[i], h = this.home(l, f, 0, 0)
    const yaw = Math.abs(Math.atan2(Math.sin(this.m.state.heading - f.yaw), Math.cos(this.m.state.heading - f.yaw)))
    return Math.hypot(h[0] - f.station[0], h[2] - f.station[2]) / l.length + yaw * 0.25
  }
  /**
   * Advance every foot. clock = { phase, freq, duty, off[], moving, running, run, froude }.
   */
  update(dt, clock) {
    const { m, a } = this, st = m.state, legs = a.legs
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i], f = this.feet[i]
      const duty = clamp(clock.duty + (l.arm ? 0.08 : 0), 0.2, 0.92)
      const psi = ((clock.phase - clock.off[i]) % 1 + 1) % 1, window = psi >= duty
      const remain = (1 - psi) / clock.freq, stanceTime = duty / clock.freq
      if (f.stance) {
        f.since += dt
        const hipW = this.hip(l), fb = l.foot ? yawRot(f.yaw, l.foot.bind) : [0, 0, 0]
        const reach = Math.hypot(hipW[0] - f.station[0] + fb[0], hipW[1] - f.station[1] + fb[1], hipW[2] - f.station[2] + fb[2]) / l.ik.reach
        // a foot left behind steps before its leg runs out of reach, whatever the clock says
        const behind = (f.station[0] - hipW[0]) * st.vel[0] + (f.station[2] - hipW[2]) * st.vel[2] < 0
        const stretched = reach > (behind ? 0.94 : 1.02) && f.since > 0.04
        const wants = clock.moving || this.error(i) > 0.1
        if (stretched || (clock.running && window && wants && remain > this.minSwing * 0.6 && f.since > this.minSwing * 0.5)) {
          f.stance = false; f.t = 0; f.from = f.pos.slice(); f.yaw0 = f.yaw
          f.swingTime = stretched && !window ? this.minSwing : remain
          f.lift = l.length * (clock.moving ? 0.045 + 0.05 * clamp(clock.froude) + 0.1 * clock.run : 0.035) * (a.style === 'many' ? 1.5 : 1) +
            (clock.moving ? Math.hypot(st.vel[0], st.vel[2]) * stanceTime * 0.06 : 0)
        } else {
          f.pos[0] = f.station[0]; f.pos[1] = f.station[1]; f.pos[2] = f.station[2]
          // roll: settle after touchdown, peel off towards the end of stance
          const p = clock.moving ? f.since / Math.max(stanceTime, 1e-3) : 0, R = f.roll
          const settle = R.land * (1 - smooth(f.since / Math.max(0.06, stanceTime * 0.18)))
          const peel = clock.moving && window ? R.peel : clock.moving ? R.peel * smooth((p - 0.62) / 0.38) * clamp(clock.run * 0.5 + 0.6) : 0
          f.pitch = settle + peel
          f.heel = settle < 0 ? 1 : 0
          f.load = Math.sin(Math.PI * clamp(p))
          continue
        }
      }
      // swing
      const left = window && f.swingTime > this.minSwing * 0.5 ? remain : Math.max(dt, this.minSwing * 0.35)
      f.t = f.t + (1 - f.t) * Math.min(1, dt / Math.max(left, dt))
      f.left = left
      f.load = 0
      if (f.t < 0.75) {
        const ahead = left + (clock.moving ? stanceTime * 0.5 : 0)
        this.ground(l, this.home(l, f, ahead, clock.run), f.to, f.normal)
        f.yaw = st.heading + st.turn * Math.min(left + stanceTime * 0.5, 0.8)
      }
      const s = minJerk(f.t / 0.9), A = f.from, B = f.to, run = clock.moving ? clock.run : 0
      const arc = Math.sin(Math.PI * clamp(f.t) ** lerp(0.85, 0.6, run))
      f.pos[0] = lerp(A[0], B[0], s); f.pos[2] = lerp(A[2], B[2], s)
      const floor = this.ground(l, f.pos, [0, 0, 0])[1]
      f.pos[1] = Math.max(lerp(A[1], B[1], s) + f.lift * arc, floor + f.lift * arc * 0.5)
      // running legs fold up under the hip on the way forward
      const tuck = clock.moving ? clamp(run * 0.7 + (clock.froude - 0.6) * 0.15, 0, 0.7) : 0
      if (tuck > 0.01) {
        const h = this.hip(l), u = yawRot(st.heading, [0, 0, -l.ik.reach * 0.12]), w = tuck * Math.sin(Math.PI * clamp(f.t) ** 0.7) ** 1.5
        const under = [h[0] + u[0], Math.max(h[1] - l.ik.reach * 0.55, floor + f.lift), h[2] + u[2]]
        for (let k = 0; k < 3; k++) f.pos[k] = lerp(f.pos[k], under[k], w)
      }
      const R = f.roll
      f.pitch = f.t < 0.5 ? lerp(R.peel, R.swing, smooth(f.t * 2)) : lerp(R.swing, R.land, smooth(f.t * 2 - 1))
      f.heel = R.heel ? smooth((f.t - 0.4) / 0.5) : 0
      if (f.t > 0.995) {
        f.stance = true; f.since = 0; f.pos = f.to.slice(); f.station = f.to.slice()
        const speed = Math.hypot(st.vel[0], st.vel[2]), g = m.gravity
        const strength = clamp(0.25 + 0.75 * Math.sqrt(speed * speed / (g * a.hip) / 2.5)) * clamp(1 / (a.legs.length / 4) ** 0.5, 0.4, 1)
        m.emit('step', { leg: i, name: l.chain.name, position: f.station.slice(), normal: f.normal.slice(), strength, size: m.plan.size })
        this.onLand?.(i, strength)
      }
    }
    this.ready = true
  }
  /** Dangle the feet under the hips while the body is not supported. */
  float(dt) {
    const k = Math.min(1, dt * 6)
    this.a.legs.forEach((l, i) => {
      const f = this.feet[i], h = this.hip(l), want = [h[0], h[1] - l.length * 0.8, h[2]]
      f.stance = false; f.t = 0
      for (let j = 0; j < 3; j++) f.pos[j] += (want[j] - f.pos[j]) * k
      f.from = f.pos.slice(); f.pitch += (f.roll.swing - f.pitch) * k
    })
  }
  /** World position of the hip of leg l, with the body as it stands now. */
  hip(l) {
    if (this.ready) return this.m.pose.worldP(l.joints[0])
    const st = this.m.state, w = yawRot(st.heading, l.hip)
    return [st.pos[0] + w[0], st.pos[1] + w[1], st.pos[2] + w[2]]
  }
}

/** World rotation of a foot: flat on the ground at its yaw, then rolled about its own lateral axis. */
export function footRotation(f) {
  const flat = qMul(qFromTo([0, 1, 0], f.normal), qAxis([0, 1, 0], f.yaw))
  if (!f.pitch) return flat
  return qNorm(qMul(qAxis(qRotate(flat, [1, 0, 0]), f.pitch), flat))
}

/**
 * Where the ankle must go so the foot lies as footRotation says, with f.pos as the tip's flat station.
 * Toe-off pivots on the tip; heel strike pivots on the heel (f.heel blends the two).
 */
export function ankleFor(l, f, W) {
  const back = scale(l.foot.bind, -1)
  const tipPivot = add(f.pos, qRotate(W, back))
  if (!f.heel) return tipPivot
  const flat = qMul(qFromTo([0, 1, 0], f.normal), qAxis([0, 1, 0], f.yaw))
  const heelPivot = add(f.pos, qRotate(flat, back))
  return [lerp(tipPivot[0], heelPivot[0], f.heel), lerp(tipPivot[1], heelPivot[1], f.heel), lerp(tipPivot[2], heelPivot[2], f.heel)]
}

/**
 * The leg IK layer. Two ways for other layers to take a leg back:
 *   motion.state.slack 0..1   loosens every leg towards what earlier layers posed (lying down, dying)
 *   feet[i].free 0..1         loosens one leg (a strike with a fore claw, a raised paw)
 */
export function createFeet(m) {
  const g = m.layer('gait')
  if (!g?.footing) return null
  const { legs } = g.analysis, solved = m.solved ??= new Set()
  for (const l of legs) for (const j of l.joints) solved.add(j)
  const above = m.pose.path(...legs.map(l => m.plan.joints[l.joints[0]].parent))
  // the body the legs hang from is limited before the legs are solved, so nothing moves a hip afterwards
  const early = limitsFor(m.plan, above)
  for (const j of above) solved.add(j)
  return {
    name: 'feet', slack: true,
    update() {
      const pose = m.pose, feet = g.footing.feet, slack = clamp(m.state.slack ?? 0)
      applyLimits(pose, early)
      pose.fkList(above)
      for (let i = 0; i < legs.length; i++) {
        const l = legs[i], f = feet[i], loose = 1 - (1 - slack) * (1 - clamp(f.free))
        if (loose >= 1) continue
        const before = loose > 1e-3 ? l.joints.map(j => pose.get(j)) : null
        if (l.foot) {
          const W = footRotation(f)
          solveLimb(pose, l.ik, ankleFor(l, f, W), { end: W })
        } else solveLimb(pose, l.ik, f.pos)
        if (before) l.joints.forEach((j, k) => pose.set(j, qSlerp(pose.get(j), before[k], loose)))
      }
    }
  }
}
