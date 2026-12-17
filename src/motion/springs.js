// Secondary motion: tails, ears, antennae, tentacles, frills, trunks and stalks
// follow through, sag and settle as spring-damper chains. Also the small shared
// helpers the legless drives use (body axis, chain aiming, noise, claims).
//
// Each particle springs towards where the earlier layers put its joint. The
// spring is integrated in closed form relative to that moving goal, so only the
// goal's acceleration drives it, it is stable at any time step, and a teleport
// just resets it. Lengths are kept by following the leader from the base.

import { qMul, qInv, qRotate, qFromTo, qSlerp, clamp } from '../core/math.js'
import { hash } from '../core/rng.js'

// ---------------------------------------------------------------- noise

/** Smooth seeded gradient noise in about [-1, 1]. noise1(seed)(t). Integer hashing only. */
export function noise1(seed) {
  const s = hash(seed) | 0
  const grad = i => {
    let h = Math.imul(i ^ s, 0x27d4eb2d)
    h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13
    return ((h >>> 0) / 4294967296) * 2 - 1
  }
  return t => {
    const i = Math.floor(t), f = t - i, u = f * f * f * (f * (f * 6 - 15) + 10)
    const a = grad(i) * f, b = grad(i + 1) * (f - 1)
    return (a + (b - a) * u) * 2
  }
}

/** Two octaves of noise: a rhythm that drifts and never repeats. */
export function drift(seed) {
  const a = noise1(seed + ':a'), b = noise1(seed + ':b')
  return t => a(t) * 0.7 + b(t * 2.3 + 17.1) * 0.3
}

// ---------------------------------------------------------------- claims

const CLAIMS = new WeakMap()

/**
 * A drive tells the springs what it does with a chain.
 * opts: { weight 0..1 (0 = springs leave it alone), hz (frequency scale), zeta, sag, drag }
 * Stored on the motion, so drives created before the springs layer are seen by it.
 */
export function claim(motion, chain, opts = {}) {
  let m = CLAIMS.get(motion)
  if (!m) CLAIMS.set(motion, m = new Map())
  m.set(chain.id ?? chain, { ...m.get(chain.id ?? chain), ...opts })
}
export const claimOf = (motion, chain) => CLAIMS.get(motion)?.get(chain.id ?? chain)

// ---------------------------------------------------------------- skeleton helpers

/** Ancestors of joint j, itself first, the root last. */
export function ancestors(plan, j) {
  const out = []
  for (let k = j; k >= 0; k = plan.joints[k].parent) out.push(k)
  return out
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const len3 = a => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])

/**
 * The body's centre line from the front tip to the tail tip, through the skeleton.
 * Returns { joints, s, length, lca, front, back } where s is bind arc length from the front tip,
 * front is the run [lca .. front tip] and back the run [first tail joint .. tail tip], both parents first.
 */
export function bodyAxis(plan) {
  const root = plan.chains[0], byRole = r => plan.chains.filter(c => c.role === r)
  const z = j => plan.joints[j].pos[2]
  const head = byRole('head')[0]
  let frontLeaf = head ? head.tip : (z(root.tip) >= z(root.base) ? root.tip : root.base)
  // the longest run of tail chains from the trunk
  let backLeaf = -1, best = 0
  for (const t of byRole('tail')) {
    const tipz = z(t.tip), reach = Math.abs(tipz - z(root.base)) + len3(sub3(plan.joints[t.tip].pos, plan.joints[t.base].pos))
    if (tipz < z(t.base) + 1e-9 && reach > best) { best = reach; backLeaf = t.tip }
  }
  if (backLeaf < 0) backLeaf = z(root.tip) >= z(root.base) ? root.base : root.tip
  if (backLeaf === frontLeaf) backLeaf = root.base === frontLeaf ? root.tip : root.base
  const A = ancestors(plan, frontLeaf), B = ancestors(plan, backLeaf), inB = new Set(B)
  const lca = A.find(j => inB.has(j))
  const frontPart = A.slice(0, A.indexOf(lca)), backPart = B.slice(0, B.indexOf(lca)).reverse()
  const joints = [...frontPart, lca, ...backPart]
  const s = [0]
  for (let i = 1; i < joints.length; i++) s.push(s[i - 1] + len3(sub3(plan.joints[joints[i]].pos, plan.joints[joints[i - 1]].pos)))
  return { joints, s, length: s[s.length - 1] || 1, lca, li: frontPart.length, front: [lca, ...frontPart.slice().reverse()], back: backPart }
}

/** World (root-space if rootSpace) rotation and position of joint j from the pose's local values, without a full FK. */
export function jointFrame(pose, j, rootSpace = false) {
  const plan = pose.plan, chain = ancestors(plan, j).reverse()
  let Q = rootSpace ? [0, 0, 0, 1] : pose.root.q, P = rootSpace ? [0, 0, 0] : pose.root.pos
  for (const k of chain) {
    const o = k * 3, r = qRotate(Q, [pose.offset[o] + pose.p[o], pose.offset[o + 1] + pose.p[o + 1], pose.offset[o + 2] + pose.p[o + 2]])
    P = [P[0] + r[0], P[1] + r[1], P[2] + r[2]]
    Q = qMul(Q, pose.get(k))
  }
  return { Q, P }
}

const boneOf = (pose, j) => { const o = j * 3; return [pose.offset[o] + pose.p[o], pose.offset[o + 1] + pose.p[o + 1], pose.offset[o + 2] + pose.p[o + 2]] }

/**
 * Turn a run of joints (each the parent of the next) so every bone points at the next target.
 * Lengths are kept. parentQ, P0: frame of the run's parent and position of run[0], in any common space.
 * targets[k] is where run[k] should be (targets[0] is ignored). weight blends from the current pose.
 * When `write` is set the world frames go into pose.Q / pose.P so later code can read them.
 * Returns the frame of the last joint.
 */
export function aimRun(pose, run, targets, parentQ, P0, { weight = 1, write = false } = {}) {
  // scalar maths throughout: this runs for every joint of every drive, every frame
  const q = pose.q, off = pose.offset, dp = pose.p
  let qx = parentQ[0], qy = parentQ[1], qz = parentQ[2], qw = parentQ[3], px = P0[0], py = P0[1], pz = P0[2]
  const last = run.length - 1
  for (let k = 0; k <= last; k++) {
    const j = run[k], o4 = j * 4, lx = q[o4], ly = q[o4 + 1], lz = q[o4 + 2], lw = q[o4 + 3]
    let wx = qw * lx + qx * lw + qy * lz - qz * ly, wy = qw * ly - qx * lz + qy * lw + qz * lx
    let wz = qw * lz + qx * ly - qy * lx + qz * lw, ww = qw * lw - qx * lx - qy * ly - qz * lz
    if (write) { pose.Q[o4] = wx; pose.Q[o4 + 1] = wy; pose.Q[o4 + 2] = wz; pose.Q[o4 + 3] = ww; pose.P[j * 3] = px; pose.P[j * 3 + 1] = py; pose.P[j * 3 + 2] = pz }
    if (k === last) { qx = wx; qy = wy; qz = wz; qw = ww; break }
    const c3 = run[k + 1] * 3, ox = off[c3] + dp[c3], oy = off[c3 + 1] + dp[c3 + 1], oz = off[c3 + 2] + dp[c3 + 2]
    const L = Math.sqrt(ox * ox + oy * oy + oz * oz)
    // current bone direction: W applied to the offset
    let tx = 2 * (wy * oz - wz * oy), ty = 2 * (wz * ox - wx * oz), tz = 2 * (wx * oy - wy * ox)
    let cx = ox + ww * tx + wy * tz - wz * ty, cy = oy + ww * ty + wz * tx - wx * tz, cz = oz + ww * tz + wx * ty - wy * tx
    const t = targets[k + 1]
    let dx = t[0] - px, dy = t[1] - py, dz = t[2] - pz
    // a short bone aimed at a target the chain cannot quite reach would kink: follow the target curve instead
    const tk = targets[k]
    if (tk && k > 0) {
      const ex = px - tk[0], ey = py - tk[1], ez = pz - tk[2]
      if (L * L < (ex * ex + ey * ey + ez * ez) * 4) { dx = t[0] - tk[0]; dy = t[1] - tk[1]; dz = t[2] - tk[2] }
    }
    const dl = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (dl > 1e-9 && L > 1e-9) {
      cx /= L; cy /= L; cz /= L; dx /= dl; dy /= dl; dz /= dl
      const d = cx * dx + cy * dy + cz * dz
      let rx, ry, rz, rw
      if (d < -0.999999) {
        // half turn about any axis at right angles
        rx = 0; ry = -cz; rz = cy; rw = 0
        if (ry * ry + rz * rz < 1e-6) { rx = cz; ry = 0; rz = -cx }
        const l = Math.sqrt(rx * rx + ry * ry + rz * rz); rx /= l; ry /= l; rz /= l
      } else {
        rx = cy * dz - cz * dy; ry = cz * dx - cx * dz; rz = cx * dy - cy * dx; rw = 1 + d
        const l = Math.sqrt(rx * rx + ry * ry + rz * rz + rw * rw); rx /= l; ry /= l; rz /= l; rw /= l
      }
      if (weight < 1) { rx *= weight; ry *= weight; rz *= weight; rw = 1 - weight + rw * weight; const l = Math.sqrt(rx * rx + ry * ry + rz * rz + rw * rw); rx /= l; ry /= l; rz /= l; rw /= l }
      // W = R * W
      const nx = rw * wx + rx * ww + ry * wz - rz * wy, ny = rw * wy - rx * wz + ry * ww + rz * wx
      const nz = rw * wz + rx * wy - ry * wx + rz * ww, nw = rw * ww - rx * wx - ry * wy - rz * wz
      wx = nx; wy = ny; wz = nz; ww = nw
      // local = conj(Q) * W
      q[o4] = qw * wx - qx * ww - qy * wz + qz * wy
      q[o4 + 1] = qw * wy + qx * wz - qy * ww - qz * wx
      q[o4 + 2] = qw * wz - qx * wy + qy * wx - qz * ww
      q[o4 + 3] = qw * ww + qx * wx + qy * wy + qz * wz
      if (write) { pose.Q[o4] = wx; pose.Q[o4 + 1] = wy; pose.Q[o4 + 2] = wz; pose.Q[o4 + 3] = ww }
    }
    tx = 2 * (wy * oz - wz * oy); ty = 2 * (wz * ox - wx * oz); tz = 2 * (wx * oy - wy * ox)
    px += ox + ww * tx + wy * tz - wz * ty; py += oy + ww * ty + wz * tx - wx * tz; pz += oz + ww * tz + wx * ty - wy * tx
    qx = wx; qy = wy; qz = wz; qw = ww
  }
  return { Q: [qx, qy, qz, qw], P: [px, py, pz] }
}

/**
 * Place the body axis on target positions given in the creature's root space (one per ax.joints entry).
 * B is the body's attitude: the frame the axis root is turned from, so roll comes through.
 * The axis root is moved to its target with the hierarchy root's offset.
 */
export function fitAxis(pose, ax, T, B = [0, 0, 0, 1], { weight = 1 } = {}) {
  const plan = pose.plan, lca = ax.lca, li = ax.li
  // joints between the hierarchy root and the axis root keep their rotation; the root takes B
  const rel = sub3(plan.joints[lca].pos, plan.joints[0].pos), t = T[li]
  if (lca !== 0) pose.set(0, weight < 1 ? qSlerp(pose.get(0), B, weight) : B)
  const Bw = weight < 1 ? qSlerp([0, 0, 0, 1], B, weight) : B
  const rb = qRotate(Bw, rel), base = boneOf(pose, 0)
  const want = [t[0] - rb[0], t[1] - rb[1], t[2] - rb[2]]
  pose.move(0, [(want[0] - base[0]) * weight, (want[1] - base[1]) * weight, (want[2] - base[2]) * weight])
  const P0 = lca === 0 ? boneOf(pose, 0) : [boneOf(pose, 0)[0] + rb[0], boneOf(pose, 0)[1] + rb[1], boneOf(pose, 0)[2] + rb[2]]
  // the axis root aims along the chord through its neighbours so both runs leave it smoothly
  const front = ax.front.map((j, i) => T[li - i]), parent = lca === 0 ? Bw : qMul(Bw, jointFrame(pose, plan.joints[lca].parent, true).Q)
  if (lca === 0) pose.set(0, [0, 0, 0, 1])
  const head = aimRun(pose, ax.front, front, parent, P0, { weight })
  void head
  if (ax.back.length) {
    const Ql = qMul(parent, pose.get(lca)), off = qRotate(Ql, boneOf(pose, ax.back[0]))
    const back = ax.back.map((j, i) => T[li + 1 + i])
    aimRun(pose, ax.back, back, Ql, [P0[0] + off[0], P0[1] + off[1], P0[2] + off[2]], { weight })
  }
  if (lca === 0 && weight >= 1) { /* the root joint's rotation now carries B and the fit */ }
}

// ---------------------------------------------------------------- springs

const PRESET = {
  tail: { hz: 1.9, zeta: 0.4, sag: 0.12, fall: 0.45 },
  ear: { hz: 3.2, zeta: 0.32, sag: 0.04 },
  antenna: { hz: 2.6, zeta: 0.22, sag: 0.06 },
  tentacle: { hz: 0.9, zeta: 0.75, sag: 0.55 },
  frill: { hz: 2.4, zeta: 0.4, sag: 0.08 },
  trunk: { hz: 1.2, zeta: 0.55, sag: 0.4 },
  stalk: { hz: 2.2, zeta: 0.28, sag: 0.04 },
  jowl: { hz: 2.8, zeta: 0.35, sag: 0.3 }
}
/** Roles the springs layer moves. A chain may also opt in with style.spring = { hz, zeta, sag }. */
export const SPRING_ROLES = Object.keys(PRESET)

// Closed-form step of e'' + 2 zeta w e' + w^2 e = 0 over dt, as a 2x2 matrix.
function stepMatrix(w, z, dt) {
  const E = Math.exp(-z * w * dt)
  if (Math.abs(z - 1) < 0.02) {
    return [E * (1 + w * dt), E * dt, -E * w * w * dt, E * (1 - w * dt)]
  }
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z), C = Math.cos(wd * dt), S = Math.sin(wd * dt)
    return [E * (C + z * w * S / wd), E * S / wd, -E * w * w * S / wd, E * (C - z * w * S / wd)]
  }
  const q = Math.sqrt(z * z - 1), r1 = -w * (z - q), r2 = -w * (z + q), e1 = Math.exp(r1 * dt), e2 = Math.exp(r2 * dt), d = r1 - r2
  return [(-r2 * e1 + r1 * e2) / d, (e1 - e2) / d, (-r1 * r2 * e1 + r1 * r2 * e2) / d, (r1 * e1 - r2 * e2) / d]
}

/**
 * Springs layer. Every chain with a spring role (or style.spring) follows through.
 * Drives can soften or skip chains with claim(motion, chain, { weight, hz, zeta, sag, drag }).
 */
export function createSprings(motion) {
  const { plan, pose } = motion, lag = plan.allo?.lag ?? Math.pow((plan.size ?? 1.5) / 1.5, 0.45)
  const size = plan.size ?? len3(sub3(plan.bounds?.max ?? [1, 1, 1], plan.bounds?.min ?? [0, 0, 0]))
  const items = []
  for (const c of plan.chains) {
    const base = c.style?.spring ?? PRESET[c.role]
    if (!base || c.joints.length < 2) continue
    const n = c.joints.length - 1, len = [], t = [], r = []
    let total = 0
    for (let k = 0; k <= n; k++) {
      const j = c.joints[k]
      len.push(k ? len3(boneOf(pose, j)) : 0); total += len[k]
      t.push(c.jt[k]); r.push(c.radiusAt(c.jt[k]))
    }
    items.push({ c, n, base, len, t, r, total, x: new Float64Array((n + 1) * 3), v: new Float64Array((n + 1) * 3), a: new Float64Array((n + 1) * 3), M: [], dt: -1, ready: false })
  }
  if (!items.length) return null
  const g = motion.gravity ?? 9.81

  function setup(it, dt) {
    const cl = claimOf(motion, it.c) ?? {}, b = it.base
    it.weight = cl.weight ?? 1
    it.sag = cl.sag ?? b.sag
    const key = dt + ':' + cl.hz + ':' + cl.zeta + ':' + cl.drag
    if (key === it.key) return
    it.key = key
    const hz = (cl.hz ?? 1) * b.hz / lag, zeta = clamp((cl.zeta ?? b.zeta) * Math.pow(lag, -0.15), 0.12, 3)
    it.M = []; it.w = []
    for (let k = 1; k <= it.n; k++) {
      // stiffness falls towards the tip
      const w = Math.PI * 2 * hz * (1 - (b.fall ?? 0.55) * it.t[k])
      it.w[k] = w
      it.M[k] = stepMatrix(w, zeta * (1 + (cl.drag ?? 0) * it.t[k]), dt)
    }
    it.dt = dt
  }

  return {
    update(dt) {
      pose.fk()
      const sub = motion.state.submerged ?? 0
      for (const it of items) {
        if (claimOf(motion, it.c)?.weight === 0) { it.ready = false; continue }
        const { c, n, x, v, a, len } = it, J = c.joints
        // goals: where earlier layers put each joint
        const P = pose.P
        const jump = it.ready ? Math.hypot(P[J[0] * 3] - a[0], P[J[0] * 3 + 1] - a[1], P[J[0] * 3 + 2] - a[2]) : Infinity
        if (!it.ready || jump > Math.max(size * 2, it.total * 3) + 60 * dt * size) {
          for (let k = 0; k <= n; k++) for (let i = 0; i < 3; i++) { x[k * 3 + i] = a[k * 3 + i] = P[J[k] * 3 + i]; v[k * 3 + i] = 0 }
          it.ready = true
          continue
        }
        if (dt <= 0) {
          // hold the current offsets
          for (let k = 0; k <= n; k++) for (let i = 0; i < 3; i++) { const d = P[J[k] * 3 + i] - a[k * 3 + i]; a[k * 3 + i] += d; x[k * 3 + i] += d }
        } else {
          setup(it, dt)
          const gs = g * it.sag * (1 - 0.85 * sub)
          // far above the ground nothing can touch it
          const clearance = P[J[0] * 3 + 1] - motion.sample(P[J[0] * 3], P[J[0] * 3 + 2]).height > it.total * 1.05
          let px = P[J[0] * 3], py = P[J[0] * 3 + 1], pz = P[J[0] * 3 + 2], arc = 0
          const ox = x[0], oy = x[1], oz = x[2]
          x[0] = px; x[1] = py; x[2] = pz
          v[0] = (px - ox) / dt; v[1] = (py - oy) / dt; v[2] = (pz - oz) / dt
          a[0] = px; a[1] = py; a[2] = pz
          for (let k = 1; k <= n; k++) {
            const o = k * 3, M = it.M[k], w = it.w[k]
            arc += len[k]
            const sagY = -Math.min(gs / (w * w), arc * 0.6)
            const gx = P[J[k] * 3], gy = P[J[k] * 3 + 1] + sagY, gz = P[J[k] * 3 + 2]
            const ux = (gx - a[o]) / dt, uy = (gy - a[o + 1]) / dt, uz = (gz - a[o + 2]) / dt
            let ex = x[o] - a[o], ey = x[o + 1] - a[o + 1], ez = x[o + 2] - a[o + 2]
            let dx = v[o] - ux, dy = v[o + 1] - uy, dz = v[o + 2] - uz
            // bound the energy a violent jerk can put in
            const el = Math.hypot(ex, ey, ez), emax = arc * 0.9
            if (el > emax) { const s = emax / el; ex *= s; ey *= s; ez *= s }
            const dl = Math.hypot(dx, dy, dz), dmax = emax * w * 1.5
            if (dl > dmax) { const s = dmax / dl; dx *= s; dy *= s; dz *= s }
            const ox = x[o], oy = x[o + 1], oz = x[o + 2]
            let nx = gx + M[0] * ex + M[1] * dx, ny = gy + M[0] * ey + M[1] * dy, nz = gz + M[0] * ez + M[1] * dz
            a[o] = gx; a[o + 1] = gy; a[o + 2] = gz
            // keep the bone length, following the leader
            let bx = nx - px, by = ny - py, bz = nz - pz, bl = Math.hypot(bx, by, bz) || 1
            nx = px + bx / bl * len[k]; ny = py + by / bl * len[k]; nz = pz + bz / bl * len[k]
            // rest gently on the ground
            const floor = clearance ? -Infinity : motion.sample(nx, nz).height + it.r[k] * 0.8
            if (ny < floor) {
              ny += (floor - ny) * 0.85
              bx = nx - px; by = ny - py; bz = nz - pz; bl = Math.hypot(bx, by, bz) || 1
              nx = px + bx / bl * len[k]; ny = py + by / bl * len[k]; nz = pz + bz / bl * len[k]
            }
            x[o] = nx; x[o + 1] = ny; x[o + 2] = nz
            v[o] = (nx - ox) / dt; v[o + 1] = (ny - oy) / dt; v[o + 2] = (nz - oz) / dt
            px = nx; py = ny; pz = nz
          }
        }
        // turn the joints to the particles
        const targets = it.targets ?? (it.targets = Array.from({ length: n + 1 }, () => [0, 0, 0]))
        for (let k = 0; k <= n; k++) { const tg = targets[k]; tg[0] = x[k * 3]; tg[1] = x[k * 3 + 1]; tg[2] = x[k * 3 + 2] }
        const parent = plan.joints[J[0]].parent
        const Qp = parent < 0 ? pose.root.q : pose.worldQ(parent)
        aimRun(pose, J, targets, Qp, pose.worldP(J[0]), { weight: it.weight, write: true })
      }
    }
  }
}

// ---------------------------------------------------------------- attitude

const ATTITUDE = new WeakMap()

/**
 * The body's pitch and bank follow the path in 3D. Several drives can ask; the first layer to
 * claim it (in layer order) owns it, so it is applied once. Returns the shared state.
 */
export function attitude(motion, owner) {
  let a = ATTITUDE.get(motion)
  if (!a) ATTITUDE.set(motion, a = { owner, pitch: 0, roll: 0, q: [0, 0, 0, 1], time: -1 })
  return a
}

/**
 * Advance the shared attitude once per update: pitch towards the climb angle, bank into turns.
 * bank 0..1 scales the coordinated-turn bank angle. lag is a time constant in seconds.
 */
export function steer(motion, dt, { bank = 1, pitch = 1, lag = 0.3, hold = 0 } = {}) {
  const a = attitude(motion), st = motion.state
  if (a.time === motion.time && dt > 0) return a
  a.time = motion.time
  const v = st.vel ?? motion.input.velocity ?? [0, 0, 0], h = Math.hypot(v[0], v[2]), sp = Math.hypot(h, v[1])
  const climb = sp > 1e-3 ? Math.atan2(v[1], h) * clamp(sp / (0.15 * (motion.plan.size || 1))) : 0
  const g = motion.gravity || 9.81, turn = st.turn ?? 0
  const roll = -Math.atan(clamp(turn * h / g, -3, 3)) * bank
  const k = dt > 0 ? 1 - Math.exp(-dt / Math.max(0.02, lag)) : 1
  a.pitch += (climb * pitch + hold - a.pitch) * k
  a.roll += (roll - a.roll) * k
  // nose up is a negative turn about +X; left side down is a negative turn about +Z
  const hp = -a.pitch / 2, hr = a.roll / 2
  a.q = [Math.sin(hp) * Math.cos(hr), -Math.sin(hp) * Math.sin(hr), Math.cos(hp) * Math.sin(hr), Math.cos(hp) * Math.cos(hr)]
  return a
}

/** Turn the whole body by q (root space) about pivot c, on top of what is there. */
export function turnBody(pose, q, c) {
  const o = boneOf(pose, 0), d = sub3(o, c), r = qRotate(q, d)
  pose.move(0, [c[0] + r[0] - o[0], c[1] + r[1] - o[1], c[2] + r[2] - o[2]])
  pose.set(0, qMul(q, pose.get(0)))
}

/** Centre of the body in root space. */
export const centreOf = plan => { const b = plan.bounds; return b ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2] : [0, 0, 0] }
