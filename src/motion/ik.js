// Inverse kinematics on plain arrays. Stateless: the same pose and target always
// give the same answer, so nothing can wind up, flip or pop between frames.
//
// A limb is solved as a bent chain that keeps its bind shape: every joint's
// bend in the limb plane is the bind bend times one shared factor `s`, found so
// that the end reaches the target. Two segments use the law of cosines; three
// or more use a short bisection on the same one-number problem. Joint limits
// on hinge axes become a range for `s`, so a knee can never bend backwards.

import { sub, dot, cross, norm, perp, len, qMul, qInv, qRotate, qFromTo, qLook, qNorm, qAxis, clamp } from '../core/math.js'

const wrap = a => a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a

/** Local rotation for joint j that gives it world rotation Q, with its parent as it stands in pose.Q. */
export function localFromWorld(pose, j, Q) {
  const a = pose.plan.joints[j].parent
  return a < 0 ? qNorm(qMul(qInv(pose.root.q), Q)) : qNorm(qMul(qInv(pose.worldQ(a)), Q))
}

/** World rotation of joint j's parent (the root rotation for the first joint). */
export function parentQ(pose, j) {
  const a = pose.plan.joints[j].parent
  return a < 0 ? pose.root.q : pose.worldQ(a)
}

/**
 * Turn joint j on top of its current local rotation so that the world point `from`
 * (carried rigidly by j) swings towards world point `to`. Needs pose.Q and pose.P current for j.
 * weight 0..1. Returns the world rotation that was applied.
 */
export function aim(pose, j, from, to, weight = 1) {
  const o = pose.worldP(j), a = norm(sub(from, o)), b = norm(sub(to, o))
  let r = qFromTo(a, b)
  if (weight < 1) r = qNorm([r[0] * weight, r[1] * weight, r[2] * weight, 1 + (r[3] - 1) * weight])
  const Qp = parentQ(pose, j), local = qMul(qInv(Qp), qMul(r, Qp))
  pose.set(j, qNorm(qMul(local, pose.get(j))))
  return r
}

/** Interior angle at the middle joint of a two bone limb with lengths a, b reaching distance d. */
export function triangle(a, b, d) {
  return Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1))
}

/**
 * Precompute what solveLimb needs for a run of joints, base first, ending at the joint that should reach the target.
 * bend: a direction the middle joints should push towards when the bind chain is straight (default forward, +Z).
 * Returns { joints, len, dir, u0, n0, k, kb, reach, lo, hi }.
 */
export function limbRig(plan, joints, { bend = [0, 0, 1], zig = true } = {}) {
  const P = joints.map(j => plan.joints[j].pos), n = joints.length - 1
  const lens = [], dirs = []
  for (let i = 0; i < n; i++) { const d = sub(P[i + 1], P[i]); lens.push(len(d)); dirs.push(norm(d)) }
  const u0 = norm(sub(P[n], P[0]))
  // bend plane: the largest bend in the bind chain, else the hint
  let n0 = null, best = 1e-4
  for (let i = 1; i < n; i++) { const c = cross(dirs[i - 1], dirs[i]), l = len(c); if (l > best) { best = l; n0 = norm(c) } }
  const first = joints.map(j => plan.joints[j].limit).find((l, i) => i > 0 && i < n && l?.axis)
  if (first) n0 = dot(first.axis, n0 ?? first.axis) < 0 ? norm(first.axis).map(v => -v) : norm(first.axis)
  if (!n0 || len(perp(n0, u0)) < 0.5) n0 = norm(cross(u0, perp(bend, u0)))
  n0 = perp(n0, u0)
  const v0 = cross(n0, u0)
  const theta = dirs.map(d => Math.atan2(dot(d, v0), dot(d, u0)))
  const kb = [0], k = [0]
  let straight = true
  for (let i = 1; i < n; i++) { kb.push(wrap(theta[i] - theta[i - 1])); if (Math.abs(kb[i]) > 0.05) straight = false }
  for (let i = 1; i < n; i++) k.push(straight ? (zig && i % 2 === 0 ? 0.5 : -0.5) : kb[i])
  // limits as a range for the shared factor s
  let lo = 0, hi = Math.min(...k.slice(1).map(x => Math.abs(x) > 1e-6 ? 2.9 / Math.abs(x) : 1e9), 1e9)
  for (let i = 1; i < n; i++) {
    const lim = plan.joints[joints[i]].limit
    if (!lim?.axis || Math.abs(k[i]) < 1e-6) continue
    const c = dot(norm(lim.axis), n0)
    if (Math.abs(c) < 0.6) continue
    // local angle about the limit axis is sign(c) * (s * k - kb)
    const sg = Math.sign(c), a = (lim.min ?? -Math.PI) * sg, b = (lim.max ?? Math.PI) * sg
    const s1 = (Math.min(a, b) + kb[i]) / k[i], s2 = (Math.max(a, b) + kb[i]) / k[i]
    lo = Math.max(lo, Math.min(s1, s2)); hi = Math.min(hi, Math.max(s1, s2))
  }
  if (hi < lo) hi = lo
  const rig = { joints, len: lens, dir: dirs, u0, n0, k, kb, reach: lens.reduce((a, b) => a + b, 0), lo, hi, straight }
  // the shortest the limb can fold to within its limits
  rig.min = planar(rig, hi, [0, 0])
  return rig
}

// end distance of the planar chain at bend factor s, and the end angle
function planar(rig, s, out) {
  let x = 0, y = 0, b = 0
  for (let i = 0; i < rig.len.length; i++) { if (i) b += s * rig.k[i]; x += rig.len[i] * Math.cos(b); y += rig.len[i] * Math.sin(b) }
  out[0] = Math.hypot(x, y); out[1] = Math.atan2(y, x)
  return out[0]
}

/** The bend factor that makes the chain span distance d, within the rig's limits. */
export function bendFor(rig, d) {
  const t = [0, 0], { lo, hi } = rig
  if (rig.len.length === 2 && Math.abs(rig.k[1]) > 1e-6) {
    const a = rig.len[0], b = rig.len[1]
    const c = clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1)
    return clamp(Math.acos(c) / Math.abs(rig.k[1]), lo, hi)
  }
  let a = lo, b = hi
  const fa = planar(rig, a, t) - d, fb = planar(rig, b, t) - d
  if (fa <= 0) return a
  if (fb >= 0) return b
  let ya = fa, yb = fb
  for (let i = 0; i < 14; i++) {
    const m = (a + b) / 2, y = planar(rig, m, t) - d
    if (y > 0) { a = m; ya = y } else { b = m; yb = y }
  }
  return a + (b - a) * ya / (ya - yb)
}

/** Soft reach: distances up to `start` pass through, beyond it they ease towards `max` and never pass it. */
export function softReach(d, max, start = max * 0.97) {
  if (d <= start) return d
  const w = max - start
  return start + w * (1 - Math.exp(-(d - start) / w))
}

function bindFrame(rig, i) {
  const f = rig.frames ??= []
  return f[i] ??= qLook(rig.dir[i], rig.n0)
}

/**
 * Solve a limb without touching the pose: the plane, bend and segment directions that reach `target`.
 * Options as solveLimb. Returns { start, u, v, nn, s, b0, dirs, points, reached, wanted, limited }.
 */
export function planLimb(pose, rig, target, opts = {}) {
  const { joints } = rig, j0 = joints[0], Qp = parentQ(pose, j0), a = pose.plan.joints[j0].parent
  const base = a < 0 ? null : pose.worldP(a)
  const off = sub(pose.plan.joints[j0].pos, base ? pose.plan.joints[a].pos : [0, 0, 0])
  const o3 = j0 * 3, r = qRotate(Qp, [off[0] + pose.p[o3], off[1] + pose.p[o3 + 1], off[2] + pose.p[o3 + 2]])
  const root = base ?? pose.root.pos, start = [root[0] + r[0], root[1] + r[1], root[2] + r[2]]
  let to = sub(target, start)
  const want = len(to), rest = qRotate(Qp, rig.u0)
  let u = want > 1e-9 ? [to[0] / want, to[1] / want, to[2] / want] : rest, limited = 0
  // a hip or shoulder only swings so far from its bind direction
  if (opts.cone && want > 1e-9) {
    const c = dot(u, rest), ang = Math.acos(clamp(c, -1, 1))
    if (ang > opts.cone) {
      const side = perp(u, rest), k = opts.cone
      u = [rest[0] * Math.cos(k) + side[0] * Math.sin(k), rest[1] * Math.cos(k) + side[1] * Math.sin(k), rest[2] * Math.cos(k) + side[2] * Math.sin(k)]
      limited = ang - k
    }
  }
  const d = softReach(want, rig.reach * (opts.reach ?? 0.98))
  let nn
  if (opts.pole) nn = norm(cross(u, perp(opts.pole, u)))
  else if (opts.normal) nn = perp(opts.normal, u)
  else nn = perp(qRotate(qFromTo(rest, u), qRotate(Qp, rig.n0)), u)
  // knee swivel: turn the limb plane about the hip-to-end axis
  if (opts.swivel) nn = qRotate(qAxis(u, opts.swivel), nn)
  const v = cross(nn, u)
  const s = bendFor(rig, d), t = [0, 0]
  planar(rig, s, t)
  const dirs = [], points = [start]
  let b = -t[1], p = start
  for (let i = 0; i < rig.len.length; i++) {
    if (i) b += s * rig.k[i]
    const c = Math.cos(b), sn = Math.sin(b), dir = [u[0] * c + v[0] * sn, u[1] * c + v[1] * sn, u[2] * c + v[2] * sn]
    dirs.push(dir)
    p = [p[0] + dir[0] * rig.len[i], p[1] + dir[1] * rig.len[i], p[2] + dir[2] * rig.len[i]]
    points.push(p)
  }
  return { start, u, v, nn, s, dirs, points, reached: t[0], wanted: want, limited, Qp, rig }
}

/** World rotation of segment i of a planned limb (what solveLimb would write), for placing things carried by it. */
export function segmentQ(L, i) {
  return qMul(qLook(L.dirs[i], L.nn), qInv(bindFrame(L.rig, i)))
}

/**
 * Bend a limb so its last joint reaches `target` (world). Writes local rotations for rig.joints except the last.
 * Needs pose.Q and pose.P current for the parent of the first joint.
 * opts.normal  world normal of the limb plane; default: the bind plane carried by the parent and swung to the target
 * opts.pole    world direction the middle joints should push towards (overrides normal)
 * opts.swivel  radians to turn the limb plane about the base-to-end axis (keeps a shin out of the ground)
 * opts.cone    largest angle the base-to-end line may swing from its bind direction
 * opts.reach   fraction of full length where the soft limit tops out (default 0.98)
 * opts.end     world rotation for the last joint (a foot), written as its local rotation
 * Returns { s, reached: distance actually spanned, wanted: distance asked for, limited, Q: world rotation of each segment }.
 */
export function solveLimb(pose, rig, target, opts = {}) {
  return writeLimb(pose, planLimb(pose, rig, target, opts), opts)
}

/** Write a planned limb (planLimb) into the pose. opts.end as solveLimb. */
export function writeLimb(pose, L, opts = {}) {
  const rig = L.rig, { joints } = rig
  let W = L.Qp
  const out = []
  for (let i = 0; i < rig.len.length; i++) {
    const Q = qMul(qLook(L.dirs[i], L.nn), qInv(bindFrame(rig, i)))
    pose.set(joints[i], qNorm(qMul(qInv(W), Q)))
    out.push(Q); W = Q
  }
  if (opts.end) pose.set(joints[joints.length - 1], qNorm(qMul(qInv(W), opts.end)))
  return { s: L.s, reached: L.reached, wanted: L.wanted, limited: L.limited, Q: out, start: L.start, points: L.points }
}
