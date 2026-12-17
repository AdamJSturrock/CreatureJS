// Limb IK for the control rig. Works on any hinge or curve chain without
// knowing what animal it belongs to: every interior joint keeps the direction
// it bends in bind pose, and one factor scales all of those bends together
// until the limb is the right length. Hinge joints bend about their hinge and
// stop at their limits while the others carry on. Then the root swings the tip
// on to the goal. Knees never flip, and a zig-zag leg stays a zig-zag leg.

import { sub, add, dot, cross, len, norm, scale, qMul, qInv, qRotate, qAxis, qFromTo, qNorm } from '../core/math.js'
import { twistAngle, clampRotation, boneDir } from './limits.js'

/**
 * How each interior joint of a chain may bend: axis, bind angle and, for hinge joints, the
 * hinge's range. A joint with a hinge limit bends about its hinge, in the direction that
 * deepens its bind bend, so the solver never asks a knee for a turn it cannot make.
 */
export function bendAxes(plan, chain) {
  const P = chain.joints.map(j => plan.joints[j].pos), out = []
  for (let k = 1; k < P.length - 1; k++) {
    const a = norm(sub(P[k], P[k - 1])), b = norm(sub(P[k + 1], P[k])), c = cross(a, b), l = len(c)
    const bend = l < 1e-4 ? null : { axis: scale(c, 1 / l), angle: Math.atan2(l, dot(a, b)) }
    const lim = plan.joints[chain.joints[k]].limit
    if (lim?.axis) {
      const h = norm(lim.axis), lo = lim.min ?? -Math.PI, hi = lim.max ?? Math.PI
      const sign = bend ? (dot(h, bend.axis) >= 0 ? 1 : -1) : (lo + hi >= 0 ? 1 : -1)
      out[k] = { axis: scale(h, sign), angle: bend?.angle ?? 0.3, hinge: h, sign, min: lo, max: hi }
    } else out[k] = bend
  }
  return out
}

const parentQ = (pose, j) => { const a = pose.plan.joints[j].parent; return a < 0 ? pose.root.q : pose.worldQ(a) }
const offset = (pose, j) => { const o = j * 3; return [pose.offset[o] + pose.p[o], pose.offset[o + 1] + pose.p[o + 1], pose.offset[o + 2] + pose.p[o + 2]] }

/** World position of joint J[upto] when J[0..upto-1] carry local rotations qs. Needs pose.fk() above J[0]. */
function reachOf(pose, J, upto, qs) {
  let Q = parentQ(pose, J[0]), P = pose.worldP(J[0])
  for (let k = 0; k < upto; k++) {
    Q = qMul(Q, qs[k])
    P = add(P, qRotate(Q, offset(pose, J[k + 1])))
  }
  return P
}

/**
 * Move the tip of `chain` to `goal` (world). With `footQ` (world rotation of the
 * last joint before the tip) the foot keeps that whole orientation, toes and all;
 * with `footVec` (world vector from that joint to the tip) only its direction.
 * Either way the rest of the limb reaches the ankle. Writes local rotations, then runs fk.
 * Returns how far the tip ended from the goal, in metres.
 * @param {import('../motion/pose.js').Pose} pose
 */
export function solveLimb(pose, chain, goal, { footVec = null, footQ = null, bends = bendAxes(pose.plan, chain) } = {}) {
  const J = chain.joints, n = J.length - 1, plan = pose.plan
  if (n < 1) return 0
  pose.fk()
  if (footQ && n >= 2) footVec = qRotate(footQ, offset(pose, J[n]))
  const foot = footVec && n >= 2, e = foot ? n - 1 : n
  let fmax = 3
  for (let k = 1; k < e; k++) if (bends[k] && !bends[k].hinge) fmax = Math.min(fmax, (Math.PI - 0.2) / bends[k].angle)
  const ankleLimit = foot ? plan.joints[J[e]].limit : null
  // a limited ankle may not take the foot's whole turn: then solve again for the foot it could make
  for (let pass = 0; pass < (ankleLimit ? 3 : 1); pass++) {
    const G = foot ? sub(goal, footVec) : goal, P0 = pose.worldP(J[0]), want = len(sub(G, P0))
    const q0 = J.map(j => pose.get(j))
    const posed = f => q0.map((q, k) => {
      const b = bends[k]
      if (!(k > 0 && k < e && b)) return q
      const d = (f - 1) * b.angle
      if (!b.hinge) return qNorm(qMul(qAxis(b.axis, d), q))
      const a0 = twistAngle(q, b.hinge), a = Math.min(b.max, Math.max(b.min, a0 + b.sign * d))
      return qNorm(qMul(qAxis(b.hinge, a - a0), q))
    })
    const reach = f => len(sub(reachOf(pose, J, e, posed(f)), P0))
    let f = 1
    if (e > 1) {
      const lo = 0.02, hi = fmax
      if (reach(lo) <= want) f = lo
      else if (reach(hi) >= want) f = hi
      else {
        let a = lo, b = hi
        for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (reach(m) > want) a = m; else b = m }
        f = (a + b) / 2
      }
    }
    const qs = posed(f), E = reachOf(pose, J, e, qs), Qp = parentQ(pose, J[0])
    const R = qFromTo(norm(sub(E, P0)), norm(sub(G, P0)))
    qs[0] = qNorm(qMul(qMul(qMul(qInv(Qp), R), Qp), qs[0]))
    for (let k = 0; k < e; k++) pose.set(J[k], qs[k])
    pose.fk()
    if (!foot) break
    const Qe = pose.worldQ(J[e]), v = qRotate(Qe, offset(pose, J[n]))
    const Qn = footQ ?? qMul(qFromTo(norm(v), norm(footVec)), Qe)
    let q = qNorm(qMul(qInv(parentQ(pose, J[e])), Qn))
    if (ankleLimit) q = clampRotation(q, ankleLimit, boneDir(plan, J[e]))
    pose.set(J[e], q)
    pose.fk()
    const made = sub(pose.worldP(J[n]), pose.worldP(J[e]))
    if (len(sub(made, footVec)) < 1e-5 * (1 + len(footVec))) break
    footVec = made; footQ = null
  }
  return len(sub(pose.worldP(J[n]), goal))
}
