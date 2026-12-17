// Tentacles as limbs. Each arm in turn reaches, plants its outer third, pulls the body past and peels
// off from the base to the tip. At rest the tips curl and uncurl on rhythms that never repeat. One arm
// can reach for a point the host names in input.reach ([x, y, z] in the world, or null).
//
// plan.drives entry read here (all fields optional):
//
// { type: 'arms',
//   chains: ['arm0.L', ...],   default: tentacle and arm chains on the trunk
//   plant: 0.35,               share of each arm, from the tip, that holds the ground
//   stride: 0.45,              distance the body moves per cycle, in arm lengths
//   duty: 0.65,                share of the cycle each arm holds the ground
//   curl: 1 }                  how much idle tips curl
//
// Bodies that also jet hand their arms to the springs while state.jet (set by the jet layer) is high.

import { qAxis, qMul, clamp, smoothstep, lerp } from '../core/math.js'
import { drift, claim, aimRun, jointFrame } from './springs.js'
import { limbAxes } from './swim.js'

// Fit points X[0..n] to the arm's segment lengths with both ends held (backward and forward reaching), in place.
function fabrik(X, len, n, start, end, passes) {
  for (let it = 0; it < passes; it++) {
    X[n][0] = end[0]; X[n][1] = end[1]; X[n][2] = end[2]
    for (let k = n - 1; k >= 0; k--) {
      const A = X[k], B = X[k + 1], l = len[k + 1] - len[k], dx = A[0] - B[0], dy = A[1] - B[1], dz = A[2] - B[2], m = l / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1)
      A[0] = B[0] + dx * m; A[1] = B[1] + dy * m; A[2] = B[2] + dz * m
    }
    X[0][0] = start[0]; X[0][1] = start[1]; X[0][2] = start[2]
    for (let k = 1; k <= n; k++) {
      const A = X[k], B = X[k - 1], l = len[k] - len[k - 1], dx = A[0] - B[0], dy = A[1] - B[1], dz = A[2] - B[2], m = l / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1)
      A[0] = B[0] + dx * m; A[1] = B[1] + dy * m; A[2] = B[2] + dz * m
    }
  }
}

export function createArms(motion) {
  const { plan, pose, state, input } = motion
  const d = plan.drives.find(x => x.type === 'arms')
  if (!d) return null
  const trunk = new Set(plan.chains.filter(c => c.role === 'spine' || c.role === 'bell' || c.role === 'head' || c.parent < 0).map(c => c.id))
  const chains = d.chains ? d.chains.map(n => plan.chains.find(c => c.name === n)).filter(Boolean)
    : plan.chains.filter(c => (c.role === 'tentacle' || c.role === 'arm') && trunk.has(c.parent) && c.joints.length > 3)
  if (!chains.length) return null
  const size = plan.size || 1, seed = (plan.genome?.seed ?? 1) + ':arms', wob = drift(seed + ':w')
  const plantShare = d.plant ?? 0.35, duty = d.duty ?? 0.65, curlAmt = d.curl ?? 1
  const centre = [0, 0, 0]
  // order arms round the body so neighbours never step together
  const angle = c => { const p = c.point(0); return Math.atan2(p[0] - centre[0], p[2] - centre[2]) }
  const sorted = chains.slice().sort((a, b) => angle(a) - angle(b)), n = chains.length
  const arms = sorted.map((c, rank) => {
    const J = c.joints, m = J.length - 1, bind = J.map(j => plan.joints[j].pos)
    const len = [0]; for (let k = 1; k <= m; k++) len.push(len[k - 1] + Math.hypot(bind[k][0] - bind[k - 1][0], bind[k][1] - bind[k - 1][1], bind[k][2] - bind[k - 1][2]))
    const La = len[m], kp = Math.max(1, Math.round(m * (1 - plantShare)))
    const r = J.map(j => { const jj = plan.joints[j]; return plan.chains[jj.chain].radiusAt(jj.t) })
    claim(motion, c, { weight: 0, owner: 'arms' })
    return {
      c, J, m, bind, len, La, kp, r, axes: limbAxes(plan, c), offset: (rank * (Math.floor(n / 2) + 1) / n) % 1,
      curl: drift(seed + ':c' + rank), twist: drift(seed + ':t' + rank), plant: null, swing: null, reach: 0,
      pts: Array.from({ length: 13 }, () => [0, 0, 0]), acc: new Float64Array(13), targets: J.map(() => [0, 0, 0]),
      dir0: (() => { const p = bind[1], q = bind[0], l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) || 1; return [(p[0] - q[0]) / l, (p[1] - q[1]) / l, (p[2] - q[2]) / l] })()
    }
  })
  const La = arms.reduce((s, a) => s + a.La, 0) / n, stride = (d.stride ?? 0.45) * La
  let clock = 0, jetW = 0

  const world = p => { const q = pose.root.q, r = pose.root.pos, x = p[0], y = p[1], z = p[2]
    const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x)
    return [r[0] + x + q[3] * tx + q[1] * tz - q[2] * ty, r[1] + y + q[3] * ty + q[2] * tx - q[0] * tz, r[2] + z + q[3] * tz + q[0] * ty - q[1] * tx] }
  // where an arm's outer part rests, on the ground, for the body at root + ahead
  const home = (a, ahead) => {
    const out = []
    for (let k = a.kp; k <= a.m; k++) {
      const w = world(a.bind[k]); w[0] += ahead[0]; w[2] += ahead[2]
      w[1] = motion.sample(w[0], w[2]).height + a.r[k] * 0.8
      out.push(w)
    }
    return out
  }

  return {
    name: 'arms',
    update(dt) {
      const t = motion.time, v = state.vel ?? [0, 0, 0], speed = Math.hypot(v[0], v[2])
      jetW = state.jet ?? 0
      const w = 1 - jetW
      for (const a of arms) claim(motion, a.c, { weight: jetW })
      if (w < 1e-3) { for (const a of arms) { a.plant = null; a.swing = null } return }
      // keep the body at its own height over the ground, bobbing a little with the pulls
      const r = pose.root.pos, gy = motion.sample(r[0], r[2]).height
      const f = speed / stride * (1 + 0.08 * wob(t * 0.3))
      clock += f * dt
      const bob = Math.sin(clock * Math.PI * 2 * 2) * 0.012 * La * smoothstep(0, 0.3, speed / La)
      pose.move(0, [0, (gy - r[1] + bob) * w, 0])
      const base = jointFrame(pose, plan.joints[arms[0].J[0]].parent)
      const swingT = clamp((1 - duty) / Math.max(f, 1e-3), 0.3 * Math.sqrt(size), 1.4 * Math.sqrt(size))
      let swinging = arms.filter(a => a.swing).length
      // reach: the arm that points most towards the target
      let reacher = null
      if (input.reach) {
        let best = -Infinity
        for (const a of arms) { const b = world(a.bind[0]), tip = world(a.bind[a.m]), dx = tip[0] - b[0], dz = tip[2] - b[2], ex = input.reach[0] - b[0], ez = input.reach[2] - b[2], s = (dx * ex + dz * ez) / ((Math.hypot(dx, dz) * Math.hypot(ex, ez)) || 1); if (s > best) { best = s; reacher = a } }
      }
      for (const a of arms) {
        a.reach += ((a === reacher ? 1 : 0) - a.reach) * (dt > 0 ? 1 - Math.exp(-dt / 0.35) : 1)
        const lead = [v[0] * (swingT + duty / Math.max(f, 0.5) * 0.5), 0, v[2] * (swingT + duty / Math.max(f, 0.5) * 0.5)]
        if (!a.plant) a.plant = home(a, [0, 0, 0])
        // step when its turn comes and it has somewhere to go, or when it is stretched too far
        const ph = (clock + a.offset) % 1, drift0 = a.plant[0], h0 = world(a.bind[a.kp])
        const off = Math.hypot(drift0[0] - h0[0], drift0[2] - h0[2])
        const b0 = world(a.bind[0]), reachD = Math.hypot(drift0[0] - b0[0], drift0[1] - b0[1], drift0[2] - b0[2])
        const due = ph > duty && off > 0.08 * a.La, forced = (off > 0.42 * a.La || reachD > a.len[a.kp] * 0.97) && swinging < Math.ceil(n / 3)
        if (!a.swing && a !== reacher && (due && swinging < Math.ceil(n / 2) || forced)) {
          a.swing = { u: 0, from: a.plant.map(p => p.slice()), dur: swingT }
          swinging++
        }
        let outer = a.plant
        if (a.swing) {
          const s = a.swing
          s.u += dt / s.dur
          const to = home(a, lead), u = smoothstep(0, 1, Math.min(1, s.u))
          // peel from the base towards the tip, arc over, land tip first
          outer = s.from.map((p, i) => {
            const k = i / Math.max(1, s.from.length - 1), lu = smoothstep(k * 0.3, 0.7 + k * 0.3, Math.min(1, s.u))
            const q = [lerp(p[0], to[i][0], lu), lerp(p[1], to[i][1], lu), lerp(p[2], to[i][2], lu)]
            q[1] += Math.sin(Math.PI * Math.min(1, s.u)) * a.La * (0.12 + 0.12 * k)
            return q
          })
          if (s.u >= 1) { a.plant = to; a.swing = null; motion.emit('step', { pos: to[0], strength: 0.2, chain: a.c.name }) ; outer = a.plant }
          void u
        }
        // reaching overrides the walk
        if (a.reach > 0.01 && input.reach) {
          const b = world(a.bind[0]), T = input.reach, along = (i, cnt) => i / cnt
          outer = outer.map((p, i) => {
            const k = along(i, outer.length - 1), lift = Math.sin(Math.PI * k) * a.La * 0.08
            const q = [T[0] + (b[0] - T[0]) * (1 - k) * 0.25, T[1] + lift + (b[1] - T[1]) * (1 - k) * 0.25, T[2] + (b[2] - T[2]) * (1 - k) * 0.25]
            return [lerp(p[0], q[0], a.reach), lerp(p[1], q[1], a.reach), lerp(p[2], q[2], a.reach)]
          })
        }
        // the inner arm bridges from the body to the planted part in an arch that keeps its length
        const Q = base.Q, o = a.J[0] * 3, ox = pose.offset[o] + pose.p[o], oy = pose.offset[o + 1] + pose.p[o + 1], oz = pose.offset[o + 2] + pose.p[o + 2]
        let tx = 2 * (Q[1] * oz - Q[2] * oy), ty = 2 * (Q[2] * ox - Q[0] * oz), tz = 2 * (Q[0] * oy - Q[1] * ox)
        const P0 = [base.P[0] + ox + Q[3] * tx + Q[1] * tz - Q[2] * ty, base.P[1] + oy + Q[3] * ty + Q[2] * tx - Q[0] * tz, base.P[2] + oz + Q[3] * tz + Q[0] * ty - Q[1] * tx]
        const E = outer[0], E2 = outer[1] ?? E, Li = a.len[a.kp]
        const R = pose.root.q, d0 = a.dir0
        tx = 2 * (R[1] * d0[2] - R[2] * d0[1]); ty = 2 * (R[2] * d0[0] - R[0] * d0[2]); tz = 2 * (R[0] * d0[1] - R[1] * d0[0])
        const sx = d0[0] + R[3] * tx + R[1] * tz - R[2] * ty, sy = d0[1] + R[3] * ty + R[2] * tx - R[0] * tz, sz = d0[2] + R[3] * tz + R[0] * ty - R[1] * tx
        let ex = E2[0] - E[0], ey = E2[1] - E[1], ez = E2[2] - E[2]
        const el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1; ex /= el; ey /= el; ez /= el
        const Dx = E[0] - P0[0], Dy = E[1] - P0[1], Dz = E[2] - P0[2], D = Math.sqrt(Dx * Dx + Dy * Dy + Dz * Dz), mag = Li * (1 + 1.6 * clamp(1 - D / Li))
        // sample the arch by arc length, then settle the lengths exactly with FABRIK (base and plant held)
        const S = 12, pts = a.pts, acc = a.acc
        for (let i = 0; i <= S; i++) {
          const u = i / S, u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * mag, h01 = -2 * u3 + 3 * u2, h11 = (u3 - u2) * mag, pt = pts[i]
          pt[0] = h00 * P0[0] + h10 * sx + h01 * E[0] + h11 * ex
          pt[1] = h00 * P0[1] + h10 * sy + h01 * E[1] + h11 * ey
          pt[2] = h00 * P0[2] + h10 * sz + h01 * E[2] + h11 * ez
          if (i) { const qx = pt[0] - pts[i - 1][0], qy = pt[1] - pts[i - 1][1], qz = pt[2] - pts[i - 1][2]; acc[i] = acc[i - 1] + Math.sqrt(qx * qx + qy * qy + qz * qz) } else acc[0] = 0
        }
        const total = acc[S] || 1, targets = a.targets
        for (let k = 0, i = 1; k <= a.kp; k++) {
          const want = a.len[k] / Li * total
          while (i < S && acc[i] < want) i++
          const f2 = (want - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1), A0 = pts[i - 1], A1 = pts[i], tg = targets[k]
          tg[0] = A0[0] + (A1[0] - A0[0]) * f2; tg[1] = A0[1] + (A1[1] - A0[1]) * f2; tg[2] = A0[2] + (A1[2] - A0[2]) * f2
        }
        fabrik(targets, a.len, a.kp, P0, E, 2)
        for (let i = 1; i < outer.length; i++) { const tg = targets[a.kp + i], q = outer[i]; tg[0] = q[0]; tg[1] = q[1]; tg[2] = q[2] }
        aimRun(pose, a.J, targets, Q, P0, { weight: w })
        // the free tip curls and uncurls; planted tips only stir
        const planted = !a.swing && a.reach < 0.5, still = 1 - smoothstep(0, 0.25, speed / La)
        const amt = curlAmt * (planted ? 0.25 + 0.55 * still : 1) * w
        const c0 = a.curl(t * 0.11) * 0.5 + 0.5
        const from = planted ? Math.max(a.m - 1, Math.floor(a.m * 0.55)) : Math.floor(a.m * 0.55)
        for (let k = from; k < a.m; k++) {
          const x = (k - a.m * 0.55) / (a.m * 0.45), wave = a.curl(t * 0.23 - x * 0.6 + 7)
          const curl = amt * (0.12 + 0.5 * c0 * c0 + 0.18 * wave) * x * x * (a.swing ? 2.2 : 1)
          const yaw = amt * 0.25 * a.twist(t * 0.17 + x) * x
          const ax = a.axes[k]
          pose.turn(ax.j, qMul(qAxis(ax.sweep, yaw), qAxis(ax.lift, curl)))
        }
      }
    }
  }
}
