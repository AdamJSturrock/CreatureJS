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
//
// Reactive steps with neighbour locks and the knee swivel search follow ideas from
// threejs-procedural-spider by Majid Manzarpour (MIT); the code here is our own.

import { clamp, lerp, smooth, add, scale, dot, mad, qAxis, qMul, qInv, qRotate, qNorm, qSlerp } from '../core/math.js'
import { upOf, surfaceAt, frameAhead, settleOn, toWorld } from './frame.js'
import { planLimb, writeLimb, segmentQ } from './ik.js'
import { limitsFor, applyLimits } from './limits.js'

const minJerk = t => { t = clamp(t); return t * t * t * (10 - 15 * t + 6 * t * t) }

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
  sucker: { peel: 0.6, land: 0, swing: 0.4 },
  tarsus: { peel: 0.4, land: 0.2, swing: 0.7 },
  hook: { peel: 0.6, land: 0.35, swing: 0.9 }
}

export class Footing {
  /** @param {import('./index.js').Motion} m @param {object} a analysis from gait.analyse */
  constructor(m, a) {
    this.m = m; this.a = a
    const rng = m.rng.fork('stance')
    this.minSwing = 0.18 / Math.sqrt(9.81 / Math.max(0.01, a.hip)) * Math.PI
    // feet that should not leave the ground together: the next leg along each side and the partner across
    this.near = a.legs.map(l => a.legs.filter(o => o !== l && (o.pair === l.pair || (o.side === l.side && Math.abs(o.pair - l.pair) === 1))).map(o => o.i))
    this.spacing = Math.max(a.width * 0.5, a.reach * 0.18)
    this.feet = a.legs.map(l => {
      // a slightly staggered rest stance, the same every time for this creature
      const rest = [rng.range(-0.03, 0.03) * l.length, 0, rng.range(-0.07, 0.07) * l.length]
      const f = { stance: true, station: [0, 0, 0], normal: [0, 1, 0], base: [0, 0, 0, 1], next: [0, 0, 0, 1], pos: [0, 0, 0], from: [0, 0, 0], to: [0, 0, 0],
        t: 0, lift: 0, pitch: 0, heel: 0, since: 1, free: 0, rest, roll: ROLL[l.kind] ?? ROLL.paw, load: 0, swingTime: 0.3, left: 0,
        reactive: false, end: 0, swivel: 0, aim: 0, urge: 0, reach: 0, tol: 0 }
      this.ground(l, this.home(l, f, 0, 0), f.station, f.normal)
      f.base = settleOn(m.pose.root.q, upOf(m), f.normal)
      f.pos = f.station.slice(); f.to = f.station.slice(); f.next = f.base.slice()
      return f
    })
  }
  /** Where foot l would rest under the body `ahead` seconds from now (on the body's ground plane). */
  home(l, f, ahead, run) {
    const m = this.m, st = m.state, root = m.pose.root
    const narrow = this.a.style === 'biped' ? lerp(1, 0.55, run) : lerp(1, 0.85, run)
    const still = st.speed < m.gears.walk * 0.15 ? 1 : 0
    // running feet land further forward of the hip, so the leg is not dragged far behind at toe-off
    const lead = l.ik.reach * 0.12 * run
    const local = [l.home[0] * narrow + f.rest[0] * still, 0, l.home[2] + f.rest[2] * still + lead]
    const w = qRotate(frameAhead(m, ahead), local)
    // where the body will be: current velocity, eased towards what the host asks for
    const want = m.input.velocity ?? [0, 0, 0], d = [want[0] - st.vel[0], want[1] - st.vel[1], want[2] - st.vel[2]], dv = Math.hypot(...d)
    const k = Math.min(dv, m.gears.accel * ahead) * 0.5 * ahead / Math.max(dv, 1e-9)
    return [root.pos[0] + st.vel[0] * ahead + d[0] * k + w[0], root.pos[1] + st.vel[1] * ahead + d[1] * k + w[1], root.pos[2] + st.vel[2] * ahead + d[2] * k + w[2]]
  }
  /** The station for a point: on the surface under it, the tip lifted by its own height along the normal. */
  ground(l, p, out, normal) {
    let s = surfaceAt(this.m, p, upOf(this.m), l.length)
    // no foothold there (past an edge): look closer in under the body
    for (let i = 1; s.miss && i <= 4; i++) {
      const c = this.m.pose.root.pos, q = [p[0] + (c[0] - p[0]) * i * 0.2, p[1] + (c[1] - p[1]) * i * 0.2, p[2] + (c[2] - p[2]) * i * 0.2]
      s = surfaceAt(this.m, q, upOf(this.m), l.length)
    }
    const n = s.normal ?? [0, 1, 0], k = l.tip[1] + (l.lift ?? 0)
    out[0] = s.point[0] + n[0] * k; out[1] = s.point[1] + n[1] * k; out[2] = s.point[2] + n[2] * k
    if (normal) { normal[0] = n[0]; normal[1] = n[1]; normal[2] = n[2] }
    return out
  }
  /** How far each foot is from where it would rest, in leg lengths, plus how far it is turned. */
  error(i) {
    const l = this.a.legs[i], f = this.feet[i], h = this.home(l, f, 0, 0), up = upOf(this.m)
    const d = [h[0] - f.station[0], h[1] - f.station[1], h[2] - f.station[2]], u = dot(d, up)
    const a = qRotate(f.base, [0, 0, 1]), b = qRotate(this.m.pose.root.q, [0, 0, 1])
    const turn = Math.acos(clamp(dot(a, b), -1, 1))
    return Math.hypot(d[0] - up[0] * u, d[1] - up[1] * u, d[2] - up[2] * u) / l.length + turn * 0.25
  }
  /**
   * Advance every foot. clock = { phase, freq, duty, off[], moving, running, run, froude }.
   * A foot lifts when its phase says so, or sooner when it is stretched, crowded or left far from home:
   * reactive steps wait while a neighbour is in the air unless the leg is about to run out of reach.
   */
  update(dt, clock) {
    const { m, a } = this, st = m.state, legs = a.legs, feet = this.feet, up = upOf(m), Qi = qInv(m.pose.root.q)
    const queue = []
    let flying = 0
    for (const f of feet) if (!f.stance) flying++
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i], f = feet[i]
      const duty = clamp(clock.duty + (l.arm ? 0.08 : 0), 0.2, 0.92)
      const psi = ((clock.phase - clock.off[i]) % 1 + 1) % 1, window = psi >= duty
      const remain = (1 - psi) / clock.freq, stanceTime = duty / clock.freq
      if (f.stance) {
        f.since += dt
        // the ankle where the IK will put it (pivoting on toe or heel as the foot rolls)
        const hipW = mad(this.hip(l), st.vel, dt), ank = l.foot ? ankleFor(l, { ...f, pos: f.station }, footRotation(f)) : f.station
        const chord = [ank[0] - hipW[0], ank[1] - hipW[1], ank[2] - hipW[2]], cl = Math.hypot(...chord)
        // reach now, and where it is heading by the next frame
        const now = cl / l.ik.reach, growing = f.since > dt * 1.5 && now > f.reach, reach = growing ? now + (now - f.reach) : now
        f.reach = now
        // how far the hip swings from its bind line to reach this foot
        // fore-aft only: how far the chord leans forward or back of where it leans at rest, in the body frame
        const lc = qRotate(Qi, chord), lean = c => Math.atan2(c[2], Math.hypot(c[0], c[1]))
        const swing = Math.abs(lean(lc) - (l.restLean ??= lean([l.home[0] - (l.foot?.bind[0] ?? 0) - l.hip[0], l.stand * 0 - (l.hip[1] - (l.foot ? l.tip[1] - l.foot.bind[1] : l.tip[1])), l.home[2] - (l.foot?.bind[2] ?? 0) - l.hip[2]])))
        const behind = dot([f.station[0] - hipW[0], f.station[1] - hipW[1], f.station[2] - hipW[2]], st.vel) < 0
        // how far from home: worth the work only when standing, or late enough in a stance to matter
        const err = !clock.moving || f.since > stanceTime * 0.5 ? this.error(i) : 0
        let crowd = false
        for (const j of this.near[i]) {
          const o = feet[j].stance ? feet[j].station : feet[j].to
          if (Math.hypot(o[0] - f.station[0], o[1] - f.station[1], o[2] - f.station[2]) < this.spacing * 0.45) crowd = true
        }
        // a leg whose reach is growing (left behind, or swung away by its girdle) steps before it runs out
        const fold = l.ik.min / l.ik.reach
        const stretched = (reach > (behind || growing ? Math.max(0.94, fold + 0.03) : 1.02) || (behind && swing > l.hipMax * 0.97)) && f.since > 0.04
        // a leg folded as far as its joints allow cannot hold a foot any closer: step it out
        const cramped = now < fold + 0.01 && f.since > 0.04
        const critical = reach > 0.985 || swing > l.hipMax * 1.12
        // stretched legs must step now; a cramped one waits its turn, since the body rising helps it more
        f.urge = (critical ? 10 : 0) + (stretched ? 3 : 0) + (cramped ? 1.5 : 0) + err * 2 + (crowd ? 1 : 0)
        const due = clock.running && window && clock.moving && remain > this.minSwing * 0.6 && f.since > this.minSwing * 0.5
        // standing still, a foot that just stepped as close as it could does not try again for nothing
        if (clock.moving) f.tol = 0
        // crowding is worth a step while walking; standing, only if the last step did not already try
        const settle = f.since > this.minSwing * 0.5 && (err > (clock.moving ? 0.32 : Math.max(0.1, f.tol)) || (crowd && (clock.moving || f.tol === 0)))
        if (due) { this.lift(i, remain, clock, false); flying++; continue }
        if (stretched || cramped || critical || settle) queue.push(i)
        f.pos[0] = f.station[0]; f.pos[1] = f.station[1]; f.pos[2] = f.station[2]
        // roll: settle after touchdown, peel off towards the end of stance
        const p = clock.moving ? f.since / Math.max(stanceTime, 1e-3) : 0, R = f.roll
        const flat = Math.max(0.06, stanceTime * 0.18), land = R.land * (1 - smooth(f.since / flat))
        // a foot only peels once it has settled, even if its phase already says it is late
        const peel = !clock.moving ? 0 : R.peel * smooth((f.since - flat) / flat) * (window ? 1 : smooth((p - 0.62) / 0.38) * clamp(clock.run * 0.5 + 0.6))
        f.pitch = land + peel
        f.heel = f.pitch < 0 ? 1 : 0
        f.load = Math.sin(Math.PI * clamp(p))
        continue
      }
      this.swing(i, dt, clock, window, remain, stanceTime)
    }
    // reactive steps, most urgent first, never two neighbours at once unless a leg is about to give out
    if (queue.length) {
      queue.sort((x, y) => feet[y].urge - feet[x].urge)
      const cap = Math.max(1, Math.floor(legs.length / 2))
      for (const i of queue) {
        // a leg running out of reach steps regardless; settling and crowded feet wait their turn
        const f = feet[i], urgent = f.urge >= 3
        if (!f.stance) continue
        if (!urgent && (flying >= cap || this.near[i].some(j => !feet[j].stance))) continue
        const critical = f.urge >= 10
        const time = clamp((1 - clock.duty) / clock.freq, this.minSwing, this.minSwing * 2.5)
        this.lift(i, critical ? this.minSwing : time, clock, true)
        flying++
      }
    }
    this.ready = true
  }
  lift(i, time, clock, reactive) {
    const l = this.a.legs[i], f = this.feet[i], st = this.m.state, stanceTime = clock.duty / clock.freq
    f.stance = false; f.t = 0; f.from = f.pos.slice(); f.reactive = reactive
    f.swingTime = time; f.end = this.m.time + time
    const speed = Math.hypot(st.vel[0], st.vel[1], st.vel[2])
    f.lift = l.length * (clock.moving ? 0.045 + 0.05 * clamp(clock.froude) + 0.1 * clock.run : 0.04) * (this.a.style === 'many' ? 1.5 : 1) +
      (clock.moving ? speed * stanceTime * 0.06 : 0)
  }
  swing(i, dt, clock, window, remain, stanceTime) {
    const { m, a } = this, l = a.legs[i], f = this.feet[i], st = m.state, up = upOf(m)
    // with the clock stopped, a swing left over (after a jump or a fall) finishes on its own time
    if (!clock.running && !f.reactive) { f.reactive = true; f.end = m.time + this.minSwing * (1 - f.t) }
    // a swing lasts three frames at least, however small and quick the animal
    const left = Math.max(f.reactive ? f.end - m.time : window && f.swingTime > this.minSwing * 0.5 ? remain : this.minSwing * 0.35, dt * 3 * (1 - f.t))
    f.left = left
    f.load = 0
    if (f.t < 0.75) {
      const ahead = left + (clock.moving ? stanceTime * 0.5 : 0)
      this.ground(l, this.home(l, f, ahead, clock.moving ? clock.run : 0), f.to, f.normal)
      f.next = settleOn(frameAhead(m, ahead), up, f.normal)
      // never land where the leg will not reach: pull the spot in towards where the hip will be
      const hip = mad(this.hip(l), st.vel, left), fb = l.foot ? qRotate(f.next, l.foot.bind) : [0, 0, 0]
      for (let k = 0; k < 3; k++) {
        const d = [f.to[0] - fb[0] - hip[0], f.to[1] - fb[1] - hip[1], f.to[2] - fb[2] - hip[2]], dl = Math.hypot(...d), far = dl - l.ik.reach * 0.92
        if (far <= 0) break
        const u = dot(d, up), flat = [d[0] - up[0] * u, d[1] - up[1] * u, d[2] - up[2] * u], fl = Math.hypot(...flat) || 1
        const pull = Math.min(fl * 0.9, far * dl / fl)
        this.ground(l, [f.to[0] - flat[0] / fl * pull, f.to[1] - flat[1] / fl * pull, f.to[2] - flat[2] / fl * pull], f.to, f.normal)
      }
    }
    f.t = f.t + (1 - f.t) * Math.min(1, dt / Math.max(left, dt))
    const s = minJerk(f.t / 0.9), A = f.from, B = f.to, run = clock.moving ? clock.run : 0
    const arc = Math.sin(Math.PI * clamp(f.t) ** lerp(0.85, 0.6, run))
    for (let k = 0; k < 3; k++) f.pos[k] = lerp(A[k], B[k], s) + up[k] * f.lift * arc
    // never through the ground on the way
    const under = surfaceAt(m, f.pos, up, l.length), gap = dot([f.pos[0] - under.point[0], f.pos[1] - under.point[1], f.pos[2] - under.point[2]], up) - l.tip[1]
    if (gap < f.lift * arc * 0.5) { const k = f.lift * arc * 0.5 - gap; f.pos[0] += up[0] * k; f.pos[1] += up[1] * k; f.pos[2] += up[2] * k }
    // running legs fold up under the hip on the way forward
    const tuck = clock.moving ? clamp(run * 0.7 + (clock.froude - 0.6) * 0.15, 0, 0.7) : 0
    if (tuck > 0.01) {
      // heel up behind the hip: the knee folds, the thigh stays near its own range
      const h = this.hip(l), q = m.pose.root.q, back = qRotate(q, [0, -l.ik.reach * 0.6, -l.ik.reach * 0.22]), w = tuck * Math.sin(Math.PI * clamp(f.t) ** 0.7) ** 1.5
      for (let k = 0; k < 3; k++) f.pos[k] = lerp(f.pos[k], h[k] + back[k], w)
    }
    f.base = qSlerp(f.base, f.next, smooth(f.t * 1.4))
    const R = f.roll
    f.pitch = f.t < 0.5 ? lerp(R.peel, R.swing, smooth(f.t * 2)) : lerp(R.swing, R.land, smooth(f.t * 2 - 1))
    f.heel = R.heel ? smooth((f.t - 0.4) / 0.5) : 0
    if (f.t > 0.995) {
      f.stance = true; f.since = 0; f.reactive = false; f.pos = f.to.slice(); f.station = f.to.slice(); f.base = f.next.slice()
      if (!clock.moving) f.tol = this.error(i) + 0.05
      const speed = Math.hypot(st.vel[0], st.vel[1], st.vel[2]), g = m.gravity
      const strength = clamp(0.25 + 0.75 * Math.sqrt(speed * speed / (g * a.hip) / 2.5)) * clamp(1 / (a.legs.length / 4) ** 0.5, 0.4, 1)
      m.emit('step', { leg: i, name: l.chain.name, position: f.station.slice(), normal: f.normal.slice(), strength, size: m.plan.size })
      this.onLand?.(i, strength)
    }
  }
  /** Every foot down at once, under its hip: the end of a jump. */
  plant() {
    const m = this.m, up = upOf(m)
    this.a.legs.forEach((l, i) => {
      const f = this.feet[i]
      this.ground(l, this.home(l, f, 0, 0), f.station, f.normal)
      f.base = settleOn(m.pose.root.q, up, f.normal); f.next = f.base.slice()
      f.pos = f.station.slice(); f.to = f.station.slice(); f.stance = true; f.since = 0; f.reactive = false; f.pitch = 0; f.heel = 0
      m.emit('step', { leg: i, name: l.chain.name, position: f.station.slice(), normal: f.normal.slice(), strength: 1, size: m.plan.size })
    })
  }
  /** Dangle the feet under the hips while the body is not supported; `fold` 0.5 tucks them up for a jump. */
  float(dt, fold = 0.8) {
    const k = Math.min(1, dt * 6), up = upOf(this.m)
    this.a.legs.forEach((l, i) => {
      const f = this.feet[i], h = this.hip(l), want = [h[0] - up[0] * l.length * fold, h[1] - up[1] * l.length * fold, h[2] - up[2] * l.length * fold]
      f.stance = false; f.t = 0; f.reactive = false
      for (let j = 0; j < 3; j++) f.pos[j] += (want[j] - f.pos[j]) * k
      f.from = f.pos.slice(); f.pitch += (f.roll.swing - f.pitch) * k
      f.base = qSlerp(f.base, this.m.pose.root.q, k)
    })
  }
  /** World position of the hip of leg l, with the body as it stood after the last update. */
  hip(l) {
    if (this.ready) return this.m.pose.worldP(l.joints[0])
    return toWorld(this.m, l.hip)
  }
}

/** World rotation of a foot: flat on its surface, facing as it landed, then rolled about its own lateral axis. */
export function footRotation(f) {
  const flat = f.base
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
  const heelPivot = add(f.pos, qRotate(f.base, back))
  return [lerp(tipPivot[0], heelPivot[0], f.heel), lerp(tipPivot[1], heelPivot[1], f.heel), lerp(tipPivot[2], heelPivot[2], f.heel)]
}

// knee plane turns tried when a shin would cut the ground
const SWIVELS = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.8, -1.8, Math.PI]

/**
 * The leg IK layer. Two ways for other layers to take a leg back:
 *   motion.state.slack 0..1   loosens every leg towards what earlier layers posed (lying down, dying)
 *   feet[i].free 0..1         loosens one leg (a strike with a fore claw, a raised paw)
 * Swinging legs keep their hip within its limit cone. When a knee or shin would go through the ground the
 * knee plane swivels about the hip-to-foot line to the clearest turn, eased over a few frames.
 */
export function createFeet(m) {
  const g = m.layer('gait')
  if (!g?.footing) return null
  const { legs } = g.analysis, solved = m.solved ??= new Set()
  // legs and their toes are posed here; the limits layer after must not move a planted toe
  for (const l of legs) { for (const j of l.joints) solved.add(j); for (const c of descend(m.plan, l.chain.id)) for (const j of c.joints) solved.add(j) }
  const above = m.pose.path(...legs.map(l => m.plan.joints[l.joints[0]].parent))
  // the body the legs hang from is limited before the legs are solved, so nothing moves a hip afterwards
  const early = limitsFor(m.plan, above)
  for (const j of above) solved.add(j)
  const thick = legs.map(l => Math.max(l.chain.radiusAt?.(0.5) ?? l.radius, l.radius) * 0.8)
  const clear = (f, p) => m.surface ? dot([p[0] - f.station[0], p[1] - f.station[1], p[2] - f.station[2]], f.normal) : p[1] - m.sample(p[0], p[2]).height
  // horns, tusks and spikes carried by a leg above its foot: where they sit on each segment in bind
  const J = m.plan.joints
  const carried = legs.map(l => {
    const out = [], near = l.length * 0.3 + l.radius * 3, tip = J[l.contact.joint].pos
    for (const p of m.plan.parts) {
      if (p.chain !== l.chain.id || !p.dir) continue
      const at = p.at ?? (p.t !== undefined ? l.chain.point(p.t) : null)
      if (!at || Math.hypot(at[0] - tip[0], at[1] - tip[1], at[2] - tip[2]) < near) continue
      const d = Math.hypot(...p.dir) || 1, len = (p.length ?? 0) * (m.plan.unit ?? 1), far = [at[0] + p.dir[0] / d * len, at[1] + p.dir[1] / d * len, at[2] + p.dir[2] / d * len]
      let k = 0, best = Infinity
      for (let i = 0; i < l.legJoints.length - 1; i++) { const q = J[l.legJoints[i]].pos, e = Math.hypot(at[0] - q[0], at[1] - q[1], at[2] - q[2]); if (e < best) { best = e; k = i } }
      const o = J[l.legJoints[k]].pos
      out.push({ k, off: [far[0] - o[0], far[1] - o[1], far[2] - o[2]] })
    }
    return out
  })
  const sink = (i, f, pts, L) => {
    let s = 0
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
      s += Math.max(0, thick[i] - clear(f, mid))
      if (k < pts.length - 1) s += Math.max(0, thick[i] - clear(f, b))
    }
    if (L) for (const { k, off } of carried[i]) { const w = qRotate(segmentQ(L, k), off), p = pts[k]; s += Math.max(0, -clear(f, [p[0] + w[0], p[1] + w[1], p[2] + w[2]])) }
    return s
  }
  // with the built body, each leg keeps the few vertices of its lower bones that sit lowest in bind; after
  // each solve the foot is moved so the lowest of them just meets the ground, whatever the pose did to it
  const plan = m.plan, soles = m.mesh ? legs.map(l => soleProbes(m.mesh, plan, l)) : null
  const legPath = legs.map(l => m.pose.path(...l.joints, ...descend(plan, l.chain.id).flatMap(c => c.joints)))
  return {
    name: 'feet', slack: true,
    update(dt) {
      const pose = m.pose, feet = g.footing.feet, slack = clamp(m.state.slack ?? 0)
      applyLimits(pose, early)
      pose.fkList(above)
      for (let i = 0; i < legs.length; i++) {
        const l = legs[i], f = feet[i], loose = 1 - (1 - slack) * (1 - clamp(f.free))
        if (loose >= 1) continue
        const before = loose > 1e-3 ? l.joints.map(j => pose.get(j)) : null
        const W = l.foot ? footRotation(f) : null, n = f.normal, sole = f.sole ?? 0
        let target = l.foot ? ankleFor(l, f, W) : f.pos
        if (sole) target = [target[0] + n[0] * sole, target[1] + n[1] * sole, target[2] + n[2] * sole]
        // a swinging foot the leg cannot fold close enough to is carried out sideways and along at the same
        // height, rather than pushed past its mark into the ground
        if (!f.stance) {
          const a = pose.plan.joints[l.legJoints[0]].parent, hip = a >= 0 ? pose.worldP(l.legJoints[0]) : null, need = l.ik.min * 1.02
          if (hip) {
            const up = upOf(m), d = [target[0] - hip[0], target[1] - hip[1], target[2] - hip[2]], dy = dot(d, up)
            const hv = [d[0] - up[0] * dy, d[1] - up[1] * dy, d[2] - up[2] * dy], hl = Math.hypot(...hv)
            if (Math.hypot(...d) < need && Math.abs(dy) < need) {
              const want = Math.sqrt(need * need - dy * dy), dir = hl > 1e-6 ? hv.map(v => v / hl) : qRotate(pose.root.q, [0, 0, 1])
              target = [hip[0] + up[0] * dy + dir[0] * want, hip[1] + up[1] * dy + dir[1] * want, hip[2] + up[2] * dy + dir[2] * want]
            }
          }
        }
        // a leg with no foot bone still sets its tip flat on the ground, so pads, nails and spikes meet it
        // a swinging hip keeps inside its range, until the last of the swing, when the foot must reach its spot
        const opts = { end: W ?? (f.stance ? f.base : undefined), cone: f.stance || f.t > 0.8 ? undefined : l.hipMax * 0.85, swivel: f.swivel }
        // a swinging thigh stays inside its hip's range: tighten the reach cone by however far it would go past
        f.swivel += (f.aim - f.swivel) * (dt > 0 ? 1 - Math.exp(-dt * 8) : 1)
        opts.swivel = f.swivel
        let now = planLimb(pose, l.ik, target, opts)
        if (opts.cone) {
          const thigh = Math.acos(clamp(dot(now.dirs[0], qRotate(now.Qp, l.ik.dir[0])), -1, 1)), over = thigh - l.hipMax
          if (over > 0) {
            const chord = Math.acos(clamp(dot(now.u, qRotate(now.Qp, l.ik.u0)), -1, 1))
            opts.cone = Math.max(0.05, Math.min(opts.cone, chord - over))
            now = planLimb(pose, l.ik, target, opts)
          }
        }
        // keep the shin out of the ground
        if (sink(i, f, now.points, now) > 1e-4 || Math.abs(f.aim) > 1e-3) {
          let best = f.aim, score = Infinity
          for (const a of SWIVELS) {
            const L = planLimb(pose, l.ik, target, { ...opts, swivel: a })
            const sc = sink(i, f, L.points, L) * 50 / l.length + Math.abs(a) * 0.02 + Math.abs(a - f.aim) * 0.01
            if (sc < score) { score = sc; best = a }
          }
          f.aim = best
        }
        writeLimb(pose, now, opts)
        if (before) l.joints.forEach((j, k) => pose.set(j, qSlerp(pose.get(j), before[k], loose)))
        // a planted foot meets the ground with its own lowest flesh: measure, and ease the gap shut
        if (soles && f.stance && soles[i].length) {
          pose.fkList(legPath[i])
          let low = Infinity
          for (const { j, off } of soles[i]) {
            const q = pose.worldP(j), w = qRotate(pose.worldQ(j), off), p = [q[0] + w[0], q[1] + w[1], q[2] + w[2]]
            const g = surfaceAt(m, p, upOf(m), l.length * 0.5)
            low = Math.min(low, dot([p[0] - g.point[0], p[1] - g.point[1], p[2] - g.point[2]], g.normal))
          }
          if (Number.isFinite(low)) f.sole = clamp(sole - low * (dt > 0 ? Math.min(1, dt * 20) : 1), -l.length * 0.3, l.length * 0.3)
        }
      }
    }
  }
}

/** The lowest few vertices of a leg's lower bones and toes in bind, each as an offset from its own joint. */
export function soleProbes(mesh, plan, l, count = 6) {
  const own = new Set(l.joints.slice(-3))
  for (const c of descend(plan, l.chain.id)) for (const j of c.joints) own.add(j)
  const P = mesh.position, found = []
  for (let v = 0; v < mesh.count; v++) {
    const j = mesh.skinIndex[v * 4]
    if (!own.has(j) || mesh.skinWeight[v * 4] < 0.6) continue
    // anything the lower leg carries counts, however far it reaches: a claw laid forward along the ground too
    found.push({ y: P[v * 3 + 1], j, v })
  }
  found.sort((a, b) => a.y - b.y)
  // the lowest, and the furthest reaching fore, aft and to each side among the low ones: on a slope any can touch first
  const low = found.length ? found[0].y + l.length * 0.12 : 0, base = found.filter(f => f.y <= low)
  const pick = new Set(found.slice(0, count))
  for (const [k, sg] of [[0, 1], [0, -1], [2, 1], [2, -1]]) {
    let best = null
    for (const f of base) if (!best || sg * P[f.v * 3 + k] > sg * P[best.v * 3 + k]) best = f
    if (best) pick.add(best)
  }
  return [...pick].map(({ j, v }) => { const o = plan.joints[j].pos; return { j, off: [P[v * 3] - o[0], P[v * 3 + 1] - o[1], P[v * 3 + 2] - o[2]] } })
}

/** Every chain that hangs, at any depth, from chain `id`. */
export function descend(plan, id) {
  const out = [], ids = new Set([id])
  for (const c of plan.chains) if (ids.has(c.parent)) { ids.add(c.id); out.push(c) }
  return out
}
