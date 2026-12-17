// The body answers the feet. Height, pitch and roll come from where the feet
// stand; bob and sway from which feet carry the weight; a dip after each heavy
// footfall settles on a spring that is slower for bigger animals. The spine
// bends with the girdles (an S-wave for sprawlers, flexion in a gallop) and the
// neck keeps the head steady in space.
//
// The support plane from the planted feet (Newell's normal) and a waist that hangs and
// conforms follow ideas from threejs-procedural-spider by Majid Manzarpour (MIT).
// The code here is our own.

import { clamp, lerp, sub, mad, norm, dot, qAxis, qMul, qInv, qNorm, qSlerp, qRotate, qEuler } from '../core/math.js'
import { toLocal, toWorld, upOf, surfaceAt, underside } from './frame.js'

const pow = (q, t) => qSlerp([0, 0, 0, 1], q, t)
const ankleOf = l => l.foot ? l.tip[1] - l.foot.bind[1] : l.tip[1]

// how much of the support plane's roll the body follows
const CONFORM = 0.7
const GIRDLE = { sprawl: 1.1, biped: 0.16, cursorial: 0.08, knuckle: 0.12, many: 0.12, hopper: 0.04 }
const CROUCH = { stand: 1, walk: 1, wave: 1, tetrapod: 0.99, tripod: 0.97, trot: 0.96, pace: 0.96, canter: 0.94, gallop: 0.91, bound: 0.9, run: 0.94, hop: 0.9 }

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
    // how far each girdle turns with its feet
    this.girdle = GIRDLE[a.style] ?? 0.1
    const f0 = Math.sqrt(m.gravity / Math.max(0.01, a.hip)) / (2 * Math.PI)
    this.omega = 2 * Math.PI * f0 * lerp(3.2, 1.6, heavy)
    this.zeta = lerp(0.6, 0.32, heavy)
    this.y = 0; this.vy = 0; this.pitch = 0; this.roll = 0; this.sway = 0; this.surge = 0
    this.lean = 0; this.tilt = 0; this.flex = 0; this.yaws = a.pairs.map(() => 0); this.bends = a.pairs.map(() => 0); this.bendTo = this.bends.slice()
    this.look = 0; this.rock = 0; this.nod = 0; this.nodV = 0; this.lift = 0; this.support = [0, 1, 0]; this.bob = 0; this.ceil = Infinity; this.raise = 0; this.hopTip = 0; this.jumpY = 0; this.flying = false
    // a footfall drops the body: harder when running, slower to settle when big
    footing.onLand = (i, s) => {
      const run = m.layer('gait')?.clock?.run ?? 0
      this.vy -= a.hip * lerp(0.012, 0.03, heavy) * s * this.omega * 1.4 * (1 + 1.2 * run) / Math.sqrt(a.legs.length / 2)
    }
  }
  update(dt) {
    const { m, a } = this, st = m.state, pose = m.pose, feet = this.footing.feet, legs = a.legs
    // in the air the feet carry nothing: hold the body's own offsets and let the jump arc move it
    if (this.flying) { this.bob *= 1 - Math.min(1, dt * 8); this.write(dt); return }
    const g = m.layer('gait'), clock = g?.clock ?? { run: 0, gait: 'stand', moving: false, froude: 0 }
    const k = x => 1 - Math.exp(-dt * x), run = clock.moving ? clock.run : 0
    const crouch = CROUCH[clock.moving ? clock.gait : 'stand'] ?? 0.97
    // where each foot is and the ground under it, in the body frame (y along the body's up)
    const local = feet.map(f => toLocal(m, f.stance ? f.station : f.pos))
    const ground = feet.map((f, i) => (f.stance ? local[i][1] : toLocal(m, f.to)[1]) - legs[i].tip[1])
    // desired hip height per pair: nominal over its ground, capped by what the stance legs can reach
    const caps = [], floors = []
    const want = this.pairs.map(p => {
      let gy = 0, w = 0, cap = Infinity, floor = -Infinity
      for (const l of p.legs) {
        const f = feet[l.i], wt = f.stance ? 1 : 0.4
        gy += ground[l.i] * wt; w += wt
        if (f.stance || f.t > 0.6) {
          // the ankle of a flat foot, and the highest the hip can be over it
          // the foot as it lies on its ground (tilted on a slope), seen from the body
          const fb = l.foot ? qRotate(qMul(qInv(pose.root.q), f.stance ? f.base : f.next), l.foot.bind) : [0, 0, 0], hp = f.stance ? local[l.i] : toLocal(m, mad(f.to, st.vel, -f.left))
          const dx = hp[0] - fb[0] - l.hip[0], dz = hp[2] - fb[2] - l.hip[2]
          // a foot so far out that only crouching could reach it is about to step: let it, rather than squat
          const R = Math.max(l.ik.reach * 0.94, l.ik.min * 1.06), h2 = R * R - dx * dx - dz * dz, low = (l.stand - ankleOf(l)) * 0.72
          if (h2 > low * low) cap = Math.min(cap, hp[1] - fb[1] + Math.sqrt(h2) - (l.hip[1] - p.y))
          // and never so low that the leg would have to fold tighter than its joints allow
          if (f.stance) { const r = Math.min(l.ik.min * 1.03, l.ik.reach * 0.95), f2 = r * r - dx * dx - dz * dz; if (f2 > 0) floor = Math.max(floor, hp[1] - fb[1] + Math.sqrt(f2) - (l.hip[1] - p.y)) }
        }
      }
      const nominal = gy / w + p.stand * crouch
      caps.push(cap); floors.push(floor)
      return Math.max(Math.min(nominal, cap), Math.min(floor, cap))
    })
    // support load: inverted pendulum while walking, compression while running
    let load = 0
    for (const f of feet) load += f.load
    load /= Math.max(1, legs.length / 2)
    const air = feet.every(f => !f.stance) ? 1 : 0
    // hoppers and bounders sink deep into each push-off and fly high between
    const hop = clock.moving && /hop|bound/.test(clock.gait)
    const amp = a.hip * clamp(0.012 + 0.02 * clamp(clock.froude) + 0.045 * run, 0, 0.08) * (1 - this.heavy * 0.6) * (hop ? 1.8 : 1)
    const bob = clock.moving ? lerp(amp * 0.6 * (load - 0.6), -amp * load + amp * 0.5 * air, run) : 0
    // fit the change of height and pitch through the pairs: how far each hip should move from bind
    let lift, slope = 0
    const P = this.pairs, off = P.map((p, i) => want[i] - p.y)
    // on one pair of legs the feet cannot say how the ground slopes along the body: ask the ground under the trunk
    if (P.length === 1) {
      lift = off[0]
      const sp = this.spine, zf = sp.points[sp.points.length - 1][2], zb = sp.points[0][2], up = upOf(m)
      if (Math.abs(zf - zb) > 1e-6) {
        const at = z => { const s = surfaceAt(m, toWorld(m, [0, 0, z]), up, m.plan.size); return toLocal(m, s.point)[1] }
        slope = (at(zf) - at(zb)) / (zf - zb) * 0.6
      }
    }
    else {
      let sz = 0, sy = 0, szz = 0, szy = 0
      P.forEach((p, i) => { const z = p.z - this.pivot[2]; sz += z; sy += off[i]; szz += z * z; szy += z * off[i] })
      const n = P.length, d = n * szz - sz * sz
      slope = d > 1e-9 ? (n * szy - sz * sy) / d : 0
      lift = (sy - slope * sz) / n
    }
    // what the straight fit leaves over bends the waist: each girdle reaches its own ground
    this.bendTo = P.map((p, i) => off[i] - lift - slope * (p.z - this.pivot[2]))
    // the pivot's lift from bind, as a spring that carries the footfall dips
    // never squat or stretch further than a body can, whatever its feet are doing over an edge: measured from
    // the ground under the body's pivot, which on a slope is well above or below the root
    let under = 0, un = 0
    P.forEach((p, i) => { let gy = 0, w = 0; for (const l of p.legs) { gy += ground[l.i]; w++ } under += gy / w; un++ })
    under = un ? under / un + (P.length > 1 ? slope * (this.pivot[2] - P.reduce((s, p) => s + p.z, 0) / P.length) : 0) : 0
    const target = under + clamp(lift - under, -a.hip * 0.45, a.hip * 0.25)
    // the stride's bob goes straight on the body; the spring carries the slower lift and the footfall dips
    this.bob += (bob - this.bob) * k(30)
    // implicit, so a tiny animal's stiff spring stays steady at any frame step
    const w = this.omega, acc = w * w * (target - this.y) - 2 * this.zeta * w * this.vy
    this.vy = (this.vy + dt * w * w * (target - this.y)) / (1 + 2 * this.zeta * w * dt + w * w * dt * dt); this.y += this.vy * dt
    if (!Number.isFinite(this.y) || dt === 0) { this.y = target; this.vy = 0 }
    this.ay = dt > 0 ? acc : 0
    // hard ceiling: no planted leg is ever pulled past its reach by the spring
    const tp = Math.tan(this.pitch)
    let ceil = Infinity
    P.forEach((p, i) => { if (caps[i] < Infinity) ceil = Math.min(ceil, caps[i] - p.y - (p.z - this.pivot[2]) * tp + this.bendTo[i]) })
    ceil = Math.max(ceil, under - a.hip * 0.45)
    this.ceil = ceil
    if (this.y > ceil) { this.y = ceil; if (this.vy > 0) this.vy = 0 }
    if (this.y < under - a.hip * 0.5) { this.y = under - a.hip * 0.5; if (this.vy < 0) this.vy = 0 }
    // and a hard floor: no planted leg is folded tighter than its joints allow, unless that breaks the ceiling
    let flo = -Infinity
    P.forEach((p, i) => { if (floors[i] > -Infinity) flo = Math.max(flo, floors[i] - p.y - (p.z - this.pivot[2]) * tp + this.bendTo[i]) })
    if (this.y < Math.min(flo, ceil)) { this.y = Math.min(flo, ceil); if (this.vy < 0) this.vy = 0 }
    // the support plane of the planted feet (Newell's normal round the feet in order), in the body frame
    const planted = []
    feet.forEach((f, i) => { if (f.stance) planted.push([local[i][0], ground[i], local[i][2]]) })
    let roll = 0
    if (planted.length >= 3) {
      planted.sort((u, v) => Math.atan2(u[0], u[2] - this.pivot[2]) - Math.atan2(v[0], v[2] - this.pivot[2]))
      let nx = 0, ny = 0, nz = 0
      for (let i = 0; i < planted.length; i++) {
        const A = planted[i], B = planted[(i + 1) % planted.length]
        nx += (A[1] - B[1]) * (A[2] + B[2]); ny += (A[2] - B[2]) * (A[0] + B[0]); nz += (A[0] - B[0]) * (A[1] + B[1])
      }
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz }
      if (ny > 1e-9) roll = Math.atan(-nx / ny)
      this.support = norm(qRotate(pose.root.q, [nx, ny, nz]))
    } else {
      let rn = 0
      for (const p of P) {
        const L = p.legs.find(l => l.side > 0), R = p.legs.find(l => l.side < 0)
        if (L && R) { const w = local[L.i][0] - local[R.i][0]; if (w > 1e-6) { roll += Math.atan((ground[L.i] - ground[R.i]) / w); rn++ } }
      }
      roll = rn ? roll / rn : 0
      this.support = upOf(m)
    }
    roll *= CONFORM
    // lean into turns and against acceleration; runners lean into their speed
    const v = st.speed, lean = clamp(-Math.atan(v * st.turn / m.gravity) * (a.style === 'many' ? 0.25 : 0.7), -0.35, 0.35)
    const tilt = clamp(Math.atan(st.accel[2] / m.gravity) * 0.45, -0.22, 0.22) + (a.style === 'biped' ? 0.1 : 0.04) * run
    this.lean += (lean - this.lean) * k(4); this.tilt += (tilt - this.tilt) * k(3)
    // weight over the stance feet
    let sx = 0, sw = 0, side = 0
    feet.forEach((f, i) => { if (f.stance) { sx += local[i][0]; sw++; side += legs[i].side * f.load } })
    const swayGain = a.style === 'biped' ? 0.32 * (1 - run * 0.6) : 0.08
    const sway = clock.moving && sw ? clamp(sx / sw * swayGain, -a.width, a.width) : 0
    this.sway += (sway - this.sway) * k(a.style === 'biped' ? 9 : 5)
    const hipRoll = a.style === 'biped' && clock.moving ? side * 0.05 * (1 - run * 0.4) : 0
    this.pitch += (Math.atan(slope) - this.pitch) * k(8)
    this.roll += (roll + hipRoll - this.roll) * k(8)
    // the pelvis rocks with the stance thigh, so the hip does not have to swing that far alone
    const hind = P[P.length - 1]
    let thigh = 0, tn = 0
    for (const l of hind.legs) {
      const f = feet[l.i]
      if (!f.stance) continue
      const fb = l.foot?.bind ?? [0, 0, 0], c = [local[l.i][0] - fb[0] - l.hip[0], local[l.i][1] - fb[1] - l.hip[1], local[l.i][2] - fb[2] - l.hip[2]]
      thigh += Math.atan2(c[2], -c[1]) - Math.atan2(l.ik.u0[2], -l.ik.u0[1]); tn++
    }
    const rock = clock.moving && tn ? clamp(-thigh / tn * 0.4 * clamp(clock.froude), -0.3, 0.3) : 0
    this.rock += (rock - this.rock) * k(10)
    // girdles turn with their feet; the spine carries the turn between them
    const gain = this.girdle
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
      flex = clamp((zoff(P[P.length - 1]) - zoff(P[0])) / a.reach * 0.45 * run, -0.35, 0.35)
    }
    this.flex += (flex - this.flex) * k(14)
    // a hopper tips nose-down as it lands ahead of its feet and lifts its nose as it pushes off behind them
    let tip = 0
    if (hop) {
      let z = 0, n = 0
      feet.forEach((f, i) => { if (f.stance) { z += (local[i][2] - legs[i].home[2]) / a.reach; n++ } })
      tip = n ? clamp(z / n * 0.6, -0.25, 0.25) : -0.08
    }
    this.hopTip += (tip - this.hopTip) * k(12)
    for (let i = 0; i < P.length; i++) this.bends[i] += (this.bendTo[i] - this.bends[i]) * k(10)
    // the head nods after the body drops: a damped spring kicked by the body's vertical acceleration
    const w0 = this.omega * 0.8, kick = clamp((this.ay ?? 0) / m.gravity, -2, 2)
    this.nodV = (this.nodV + dt * (-w0 * w0 * this.nod - kick * w0 * 0.08)) / (1 + 2 * 0.35 * w0 * dt + w0 * w0 * dt * dt)
    this.nod = clamp(this.nod + this.nodV * dt, -0.25, 0.25)
    this.write(dt)
  }
  write(dt) {
    const { m } = this, pose = m.pose, st = m.state, sp = this.spine
    const pitch = -this.pitch + this.tilt + this.hopTip, roll = this.roll + this.lean
    const R = qNorm(qMul(qAxis([0, 0, 1], roll), qAxis([1, 0, 0], pitch + this.rock)))
    const j0 = sp.joints[0], o0 = m.plan.joints[j0].pos, c = this.pivot
    const rel = qRotate(R, sub(o0, c))
    const T = [c[0] + rel[0] - o0[0] + this.sway, c[1] + rel[1] - o0[1] + Math.min(this.y + this.bob, this.ceil) + this.jumpY, c[2] + rel[2] - o0[2]]
    pose.move(j0, T)
    // spine: yaw from the girdles; sagittal flexion and the waist that lets each girdle meet its ground
    const n = sp.joints.length, P = this.pairs
    const at = (t, val) => {
      if (!P.length) return 0
      const pts = P.map((p, i) => [p.t, val(i)]).sort((x, y) => x[0] - y[0])
      if (t <= pts[0][0]) return pts[0][1]
      for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [t0, y0] = pts[i - 1], [t1, y1] = pts[i]; return lerp(y0, y1, (t - t0) / Math.max(1e-6, t1 - t0)) }
      return pts[pts.length - 1][1]
    }
    // vertical offsets of the spine joints in the body frame, turned into a pitch for each segment
    const drop = sp.joints.map((j, i) => at(sp.jt[i], q => this.bends[q]))
    let prevYaw = 0, prevPitch = 0
    for (let i = 0; i < n - 1; i++) {
      const j = sp.joints[i], y = at(sp.jt[i], q => this.yaws[q]), dy = y - prevYaw
      prevYaw = y
      const seg = Math.hypot(...sub(m.plan.joints[sp.joints[i + 1]].pos, m.plan.joints[j].pos)) || 1
      const segPitch = -Math.atan((drop[i + 1] - drop[i]) / seg) * this.flexSign
      let bend = (i === 0 ? -this.flex * 0.5 : this.flex / Math.max(1, n - 2)) + segPitch - prevPitch
      prevPitch = segPitch
      // the chest takes back most of the pelvis's rocking
      if (i === 1) bend -= this.rock * 0.6
      let q = qEuler(bend * this.flexSign, dy, 0)
      if (i === 0) q = qMul(R, q)
      pose.set(j, qNorm(qMul(q, pose.get(j))))
    }
    // the belly never goes through the ground: rise over whatever is under the trunk, quickly up, slowly down
    // the trunk's own joints, and the roots of what hangs from it (tail, neck, arms, shells), with their sides
    if (!this.belly) {
      this.belly = sp.joints.map((j, i) => ({ j, c: sp, t: sp.jt[i] }))
      const legs = new Set(this.a.legs.map(l => l.chain.id))
      for (const c of m.plan.chains) if (c.parent === sp.id && !legs.has(c.id) && c.build !== 'bones' && !['lid', 'ear', 'eye'].includes(c.role)) this.belly.push({ j: c.joints[0], c, t: 0 })
      this.trunk = pose.path(...this.belly.map(b => b.j))
    }
    pose.fkList(this.trunk)
    let pen = 0
    const up = upOf(m)
    for (const { j, c, t } of this.belly) {
      const p = pose.worldP(j), r = c.radiusAt(t), under = underside(m.plan, c)[c.joints.indexOf(j)], side = qRotate(pose.worldQ(j), [r * c.widthAt(t) * 0.8, 0, 0])
      for (const k of [0, 1, -1]) {
        const q = [p[0] + side[0] * k, p[1] + side[1] * k, p[2] + side[2] * k], s = surfaceAt(m, q, up, m.plan.size)
        const d = dot([p[0] - s.point[0], p[1] - s.point[1], p[2] - s.point[2]], s.normal)
        pen = Math.max(pen, (k ? under * 0.4 : under) - d)
        // well clear in the middle: the sides are too
        if (!k && d > under + r * 1.2) break
      }
    }
    // horns, tusks and spikes carried high on the legs (from the built body, where the legs stood last frame)
    if (m.mesh && !this.legProbes) this.legProbes = legProbes(m.mesh, m.plan, this.a.legs)
    for (const { j, off } of this.legProbes ?? []) {
      const q = pose.worldP(j), w = qRotate(pose.worldQ(j), off), p = [q[0] + w[0], q[1] + w[1], q[2] + w[2]], s = surfaceAt(m, p, up, m.plan.size)
      pen = Math.max(pen, -dot([p[0] - s.point[0], p[1] - s.point[1], p[2] - s.point[2]], s.normal))
    }
    // but never higher than the planted legs reach: a body cannot stand taller than its legs
    if (Number.isFinite(this.ceil)) pen = Math.min(pen, Math.max(0, this.ceil - this.y - this.bob))
    this.raise = Math.max(pen, this.raise * (dt > 0 ? Math.exp(-dt * 3) : 1), 0)
    if (Number.isFinite(this.ceil)) this.raise = Math.min(this.raise, Math.max(0, this.ceil - this.y - this.bob))
    if (this.raise > 1e-7) pose.move(j0, [0, this.raise, 0])
    // head steady in space: undo most of the body's pitch, roll and yaw wave through the neck
    if (this.head != null) {
      pose.fkList(this.above ??= pose.path(this.head))
      const Qh = pose.worldQ(this.head)
      this.look += (clamp(st.turn * 0.35, -0.5, 0.5) - this.look) * (1 - Math.exp(-dt * 5))
      const want = qMul(pose.root.q, qMul(qAxis([0, 1, 0], this.look), qAxis([1, 0, 0], pitch * 0.65 + this.nod)))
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
        const lh = toLocal(m, hp), lb = toLocal(m, base), y = lh[1], reachH = Math.hypot(lh[0] - lb[0], lh[2] - lb[2]) + 1e-6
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

/** The lowest vertices that ride on each leg above its foot (upper bones, and what they carry), as joint offsets. */
function legProbes(mesh, plan, legs) {
  const owner = new Map(), out = []
  for (const l of legs) for (const j of l.legJoints.slice(0, -2)) owner.set(j, [])
  const P = mesh.position
  for (let v = 0; v < mesh.count; v++) {
    const list = owner.get(mesh.skinIndex[v * 4])
    if (!list || mesh.skinWeight[v * 4] < 0.6) continue
    list.push({ y: P[v * 3 + 1], v })
    if (list.length > 24) { list.sort((a, b) => a.y - b.y); list.length = 3 }
  }
  for (const [j, list] of owner) {
    list.sort((a, b) => a.y - b.y)
    const o = plan.joints[j].pos
    for (const { v } of list.slice(0, 3)) out.push({ j, off: [P[v * 3] - o[0], P[v * 3 + 1] - o[1], P[v * 3 + 2] - o[2]] })
  }
  return out
}
