// The body answers the feet. Height, pitch and roll come from where the feet
// stand; bob and sway from which feet carry the weight; a dip after each heavy
// footfall settles on a spring that is slower for bigger animals. The spine
// bends with the girdles (an S-wave for sprawlers, flexion in a gallop) and the
// neck keeps the head steady in space.

import { clamp, lerp, sub, mad, qAxis, qMul, qInv, qNorm, qSlerp, qRotate, qEuler } from '../core/math.js'

const yawInv = (h, v) => { const c = Math.cos(h), s = Math.sin(h); return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c] }
const pow = (q, t) => qSlerp([0, 0, 0, 1], q, t)
const ankleOf = l => l.foot ? l.tip[1] - l.foot.bind[1] : l.tip[1]

const GIRDLE = { sprawl: 1.1, biped: 0.16, cursorial: 0.08, knuckle: 0.12, many: 0.12, hopper: 0.04 }
const CROUCH = { stand: 1, walk: 0.985, wave: 0.99, tetrapod: 0.985, tripod: 0.97, trot: 0.96, pace: 0.96, canter: 0.94, gallop: 0.91, bound: 0.9, run: 0.94, hop: 0.9 }

export class Body {
  constructor(m, a, footing) {
    this.m = m; this.a = a; this.footing = footing
    const plan = m.plan, J = plan.joints
    this.spine = plan.chains[J[0].chain]
    const sp = this.spine, dz = sp.points[sp.points.length - 1][2] - sp.points[0][2]
    this.flexSign = dz >= 0 ? 1 : -1
    this.pivot = [0, 0, 0]
    for (const l of a.legs) for (let k = 0; k < 3; k++) this.pivot[k] += l.hip[k] / a.legs.length
    this.pivot[0] = 0
    this.pairs = a.pairs.map(p => ({ legs: p, z: p.reduce((s, l) => s + l.hip[2], 0) / p.length, y: p.reduce((s, l) => s + l.hip[1], 0) / p.length, stand: p.reduce((s, l) => s + l.stand, 0) / p.length,
      t: sp.jt[Math.max(0, sp.joints.indexOf(p[0].chain.parentJoint))] ?? 0.5, on: sp.joints.includes(p[0].chain.parentJoint) }))
    // neck: chains that lead from the body to the head
    const head = plan.chains.find(c => c.role === 'head')
    this.head = head?.base ?? null
    this.neck = []
    if (head) {
      let c = plan.chains[head.parent]
      while (c && c.role === 'neck') { this.neck.unshift(...c.joints.filter(j => !J[j].end)); c = plan.chains[c.parent] }
    }
    const size = plan.size, heavy = clamp((Math.log10(size) - 0.5) / 1.3)
    this.heavy = heavy
    const f0 = Math.sqrt(m.gravity / Math.max(0.01, a.hip)) / (2 * Math.PI)
    this.omega = 2 * Math.PI * f0 * lerp(3.2, 1.6, heavy)
    this.zeta = lerp(0.6, 0.32, heavy)
    this.y = 0; this.vy = 0; this.pitch = 0; this.roll = 0; this.sway = 0; this.surge = 0
    this.lean = 0; this.tilt = 0; this.flex = 0; this.yaws = a.pairs.map(() => 0); this.look = 0
    this.lift = 0
    footing.onLand = (i, s) => { this.vy -= a.hip * lerp(0.012, 0.03, heavy) * s * this.omega * 1.4 / Math.sqrt(a.legs.length / 2) }
  }
  update(dt) {
    const { m, a } = this, st = m.state, pose = m.pose, feet = this.footing.feet, legs = a.legs
    const g = m.layer('gait'), clock = g?.clock ?? { run: 0, gait: 'stand', moving: false, froude: 0 }
    const root = pose.root.pos, heading = st.heading, k = x => 1 - Math.exp(-dt * x)
    const crouch = CROUCH[clock.moving ? clock.gait : 'stand'] ?? 0.97
    // where each foot is, in the body frame
    const local = feet.map(f => yawInv(heading, sub(f.stance ? f.station : f.pos, root)))
    const ground = feet.map((f, i) => (f.stance ? f.station[1] : f.to[1]) - legs[i].tip[1])
    // desired hip height per pair: nominal over its ground, capped by what the stance legs can reach
    const caps = []
    const want = this.pairs.map(p => {
      let gy = 0, w = 0, cap = Infinity
      for (const l of p.legs) {
        const f = feet[l.i], wt = f.stance ? 1 : 0.4
        gy += ground[l.i] * wt; w += wt
        if (f.stance || f.t > 0.6) {
          // the ankle of a flat foot, and the highest the hip can be over it
          const fb = l.foot?.bind ?? [0, 0, 0], hp = f.stance ? local[l.i] : yawInv(heading, sub(mad(f.to, st.vel, -f.left), root)), dx = hp[0] - fb[0] - l.hip[0], dz = hp[2] - fb[2] - l.hip[2]
          // a foot so far out that only crouching could reach it is about to step: let it, rather than squat
          const R = l.ik.reach * 0.93, h2 = R * R - dx * dx - dz * dz, low = (l.stand - ankleOf(l)) * 0.72
          if (h2 > low * low) cap = Math.min(cap, (f.stance ? f.station[1] : f.to[1]) - fb[1] + Math.sqrt(h2) - (l.hip[1] - p.y))
        }
      }
      const nominal = gy / w + p.stand * crouch
      caps.push(cap)
      return Math.min(nominal, cap)
    })
    // support load: inverted pendulum while walking, compression while running
    let load = 0
    for (const f of feet) load += f.load
    load /= Math.max(1, legs.length / 2)
    const air = feet.every(f => !f.stance) ? 1 : 0
    const amp = a.hip * clamp(0.012 + 0.02 * clamp(clock.froude) + 0.045 * clock.run, 0, 0.08) * (1 - this.heavy * 0.6)
    const bob = clock.moving ? lerp(amp * 0.6 * (load - 0.6), -amp * load + amp * 0.5 * air, clock.run) : 0
    // fit the change of height and pitch through the pairs: how far each hip should move from bind
    let lift, slope = 0
    const P = this.pairs, off = P.map((p, i) => want[i] - root[1] - p.y)
    if (P.length === 1) lift = off[0]
    else {
      let sz = 0, sy = 0, szz = 0, szy = 0
      P.forEach((p, i) => { const z = p.z - this.pivot[2]; sz += z; sy += off[i]; szz += z * z; szy += z * off[i] })
      const n = P.length, d = n * szz - sz * sz
      slope = d > 1e-9 ? (n * szy - sz * sy) / d : 0
      lift = (sy - slope * sz) / n
    }
    // the pivot's lift from bind, as a spring that carries the footfall dips
    const target = lift + bob
    const acc = this.omega * this.omega * (target - this.y) - 2 * this.zeta * this.omega * this.vy
    this.vy += acc * dt; this.y += this.vy * dt
    if (!Number.isFinite(this.y) || dt === 0) { this.y = target; this.vy = 0 }
    // hard ceiling: no planted leg is ever pulled past its reach by the spring
    const tp = Math.tan(this.pitch)
    let ceil = Infinity
    P.forEach((p, i) => { if (caps[i] < Infinity) ceil = Math.min(ceil, caps[i] - root[1] - p.y - (p.z - this.pivot[2]) * tp) })
    if (this.y > ceil) { this.y = ceil; if (this.vy > 0) this.vy = 0 }
    // roll from the ground left and right
    let roll = 0, rn = 0
    for (const p of P) {
      const L = p.legs.find(l => l.side > 0), R = p.legs.find(l => l.side < 0)
      if (L && R) { const w = local[L.i][0] - local[R.i][0]; if (w > 1e-6) { roll += Math.atan((ground[L.i] - ground[R.i]) / w); rn++ } }
    }
    roll = rn ? roll / rn * 0.6 : 0
    // lean into turns and against acceleration
    const v = st.speed, lean = clamp(-Math.atan(v * st.turn / m.gravity) * (a.style === 'many' ? 0.25 : 0.7), -0.35, 0.35)
    const tilt = clamp(Math.atan(st.accel[2] / m.gravity) * 0.45, -0.22, 0.22)
    this.lean += (lean - this.lean) * k(4); this.tilt += (tilt - this.tilt) * k(3)
    // weight over the stance feet
    let sx = 0, sw = 0, side = 0
    feet.forEach((f, i) => { if (f.stance) { sx += local[i][0]; sw++; side += legs[i].side * f.load } })
    const swayGain = a.style === 'biped' ? 0.32 * (1 - clock.run * 0.6) : 0.08
    const sway = clock.moving && sw ? clamp(sx / sw * swayGain, -a.width, a.width) : 0
    this.sway += (sway - this.sway) * k(a.style === 'biped' ? 9 : 5)
    const hipRoll = a.style === 'biped' && clock.moving ? side * 0.05 * (1 - clock.run) : 0
    this.pitch += (Math.atan(slope) - this.pitch) * k(8)
    this.roll += (roll + hipRoll - this.roll) * k(8)
    // girdles turn with their feet; the spine carries the turn between them
    const gain = GIRDLE[a.style] ?? 0.1
    P.forEach((p, n) => {
      const L = p.legs.find(l => l.side > 0), R = p.legs.find(l => l.side < 0)
      let yaw = 0
      if (L && R && clock.moving) {
        const dz = (local[L.i][2] - L.home[2]) - (local[R.i][2] - R.home[2]), w = Math.max(1e-6, local[L.i][0] - local[R.i][0])
        yaw = -gain * Math.atan2(dz, Math.max(w, a.reach * 0.6))
      }
      this.yaws[n] += (yaw - this.yaws[n]) * k(12)
    })
    // flexion in bounding gaits: gathered when the hind feet are forward and the fore feet back
    let flex = 0
    if (P.length >= 2 && clock.moving && /canter|gallop|bound/.test(clock.gait)) {
      const zoff = p => p.legs.reduce((s, l) => s + local[l.i][2] - l.home[2], 0) / p.legs.length
      flex = clamp((zoff(P[P.length - 1]) - zoff(P[0])) / a.reach * 0.45 * clock.run, -0.35, 0.35)
    }
    this.flex += (flex - this.flex) * k(14)
    this.write(dt)
  }
  write(dt) {
    const { m, a } = this, pose = m.pose, st = m.state, sp = this.spine
    const pitch = -this.pitch + this.tilt, roll = this.roll + this.lean
    const R = qNorm(qMul(qAxis([0, 0, 1], roll), qAxis([1, 0, 0], pitch)))
    const j0 = sp.joints[0], o0 = m.plan.joints[j0].pos, c = this.pivot
    const rel = qRotate(R, sub(o0, c))
    const T = [c[0] + rel[0] - o0[0] + this.sway, c[1] + rel[1] - o0[1] + this.y, c[2] + rel[2] - o0[2]]
    pose.move(j0, T)
    // spine: yaw from the girdles, sagittal flexion spread along the chain
    const n = sp.joints.length, P = this.pairs
    const yawAt = t => {
      if (!P.length) return 0
      const sorted = P.map((p, i) => [p.t, this.yaws[i]]).sort((x, y) => x[0] - y[0])
      if (t <= sorted[0][0]) return sorted[0][1]
      for (let i = 1; i < sorted.length; i++) if (t <= sorted[i][0]) { const [t0, y0] = sorted[i - 1], [t1, y1] = sorted[i]; return lerp(y0, y1, (t - t0) / Math.max(1e-6, t1 - t0)) }
      return sorted[sorted.length - 1][1]
    }
    let prev = 0
    for (let i = 0; i < n - 1; i++) {
      const j = sp.joints[i], y = yawAt(sp.jt[i]), dy = y - prev
      prev = y
      const bend = i === 0 ? -this.flex * 0.5 : this.flex / Math.max(1, n - 2)
      let q = qEuler(bend * this.flexSign, dy, 0)
      if (i === 0) q = qMul(R, q)
      pose.set(j, qNorm(qMul(q, pose.get(j))))
    }
    // head steady in space: undo most of the body's pitch, roll and yaw wave through the neck
    if (this.head != null) {
      pose.fkList(this.above ??= pose.path(this.head))
      const Qh = pose.worldQ(this.head)
      this.look += (clamp(st.turn * 0.35, -0.5, 0.5) - this.look) * (1 - Math.exp(-dt * 5))
      const want = qMul(pose.root.q, qMul(qAxis([0, 1, 0], this.look), qAxis([1, 0, 0], pitch * 0.3)))
      const fix = qNorm(qMul(want, qInv(Qh)))
      const list = this.neck.length ? this.neck : [this.head], w = this.neck.length ? 0.85 : 0.6
      const share = pow(fix, w / list.length)
      let pj = -2, pq = null
      for (const j of list) {
        const a = m.plan.joints[j].parent, Qp = a === pj ? pq : a < 0 ? pose.root.q : pose.worldQ(a)
        const q = qNorm(qMul(qMul(qInv(Qp), qMul(share, Qp)), pose.get(j)))
        pose.set(j, q)
        pj = j; pq = qMul(Qp, q)
      }
      // and steady in height: the neck takes up most of the body's bob, the head keeps its attitude
      if (this.neck.length) {
        pose.fkList(this.above)
        const hp = pose.worldP(this.head), base = pose.worldP(this.neck[0]), keep = pose.worldQ(this.head)
        const y = hp[1] - pose.root.pos[1], reachH = Math.hypot(hp[0] - base[0], hp[2] - base[2]) + 1e-6
        this.headY = this.headY === undefined || dt === 0 ? y : this.headY + (y - this.headY) * (1 - Math.exp(-dt * 2.5))
        const turn = clamp((y - this.headY) * 0.7 / reachH, -0.2, 0.2)
        if (Math.abs(turn) > 1e-5) {
          const j0 = this.neck[0], a = m.plan.joints[j0].parent, Qp = a < 0 ? pose.root.q : pose.worldQ(a)
          const R = qAxis(qRotate(pose.root.q, [1, 0, 0]), turn)
          pose.set(j0, qNorm(qMul(qMul(qInv(Qp), qMul(R, Qp)), pose.get(j0))))
          pose.fkList(this.above)
          const hpq = pose.worldQ(m.plan.joints[this.head].parent)
          pose.set(this.head, qNorm(qMul(qInv(hpq), keep)))
        }
      }
    }
    this.lift = this.y
  }
}
