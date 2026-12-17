// Joint limits from the plan. A limit is measured from bind pose, where every
// joint has an identity rotation, so a local rotation can be checked directly.
//   { axis, min, max, twist }  a hinge: turn about `axis` between min and max,
//                              plus up to `twist` radians of play any other way (default 0.1)
//   { max, twist }             a cone: the bone may swing `max` radians off its bind
//                              direction and roll up to `twist` about itself (default max)

import { norm, sub, clamp, qMul, qInv, qNorm, qAxis } from '../core/math.js'

/** Signed angle of the part of q that turns about unit `axis`, in (-PI, PI]. */
export function twistAngle(q, axis) {
  const s = q[3] < 0 ? -1 : 1
  const d = (q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]) * s
  return 2 * Math.atan2(d, q[3] * s)
}

const angleOf = q => 2 * Math.acos(clamp(Math.abs(q[3]), 0, 1))

function limitSwing(swing, max) {
  const a = angleOf(swing)
  if (a <= max || a < 1e-9) return swing
  const s = swing[3] < 0 ? -1 : 1, l = Math.hypot(swing[0], swing[1], swing[2])
  return qAxis([swing[0] * s / l, swing[1] * s / l, swing[2] * s / l], max)
}

/** Bind direction of the bone that starts at joint j, or null for a tip. */
export function boneDir(plan, j) {
  const c = plan.chains[plan.joints[j].chain], k = c.joints.indexOf(j)
  if (k < 0 || k >= c.joints.length - 1) return null
  return norm(sub(plan.joints[c.joints[k + 1]].pos, plan.joints[j].pos))
}

/**
 * Clamp a local rotation to a joint limit. Returns a new quaternion.
 * @param {number[]} q  local rotation, xyzw
 * @param {object|null} limit  plan joint limit
 * @param {number[]|null} dir  bind direction of the bone (needed for cones)
 */
export function clampRotation(q, limit, dir) {
  if (!limit) return q
  if (limit.axis) {
    const axis = norm(limit.axis), a = twistAngle(q, axis)
    const twist = qAxis(axis, a), swing = qMul(q, qInv(twist))
    const lo = limit.min ?? -Math.PI, hi = limit.max ?? Math.PI
    return qNorm(qMul(limitSwing(swing, limit.twist ?? 0.1), qAxis(axis, clamp(a, lo, hi))))
  }
  if (!dir) return limitSwing(q, limit.max ?? Math.PI)
  const a = twistAngle(q, dir), twist = qAxis(dir, a), swing = qMul(q, qInv(twist))
  const t = limit.twist ?? limit.max ?? Math.PI
  return qNorm(qMul(limitSwing(swing, limit.max ?? Math.PI), qAxis(dir, clamp(a, -t, t))))
}

/** Angle between two rotations, radians. */
export function qAngle(a, b) {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])
  return 2 * Math.acos(clamp(d, 0, 1))
}

/**
 * Clamp joints of a pose in place. Returns the largest correction in radians,
 * so a caller can tell whether a limit was reached.
 */
export function clampJoints(pose, joints, dirs) {
  let worst = 0
  for (const j of joints) {
    const lim = pose.plan.joints[j].limit
    if (!lim) continue
    const q = pose.get(j), c = clampRotation(q, lim, dirs?.[j] ?? boneDir(pose.plan, j))
    const e = qAngle(q, c)
    if (e > 1e-6) { pose.set(j, c); worst = Math.max(worst, e) }
  }
  return worst
}
