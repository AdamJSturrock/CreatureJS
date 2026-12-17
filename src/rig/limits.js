// Joint limits for the control rig. A limit is measured from bind pose, where every
// joint has an identity rotation, so a local rotation can be checked directly.
//   { axis, min, max, swing }  a hinge: turn about `axis` between min and max, plus up to
//                              `swing` radians off the axis (default 0.15)
//   { max, twist }             a cone: the bone may swing `max` radians off its bind
//                              direction and twist up to `twist` about itself (default 0.6)
// The clamp itself is the motion limits layer's, so both agree.

import { norm, sub, clamp } from '../core/math.js'
import { clampRotation as clampLimit } from '../motion/limits.js'

/** Signed angle of the part of q that turns about unit `axis`, in (-PI, PI]. */
export function twistAngle(q, axis) {
  const s = q[3] < 0 ? -1 : 1
  const d = (q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]) * s
  return 2 * Math.atan2(d, q[3] * s)
}

/** Bind direction of the bone that starts at joint j. A tip joint uses the bone before it, as the limits layer does. */
export function boneDir(plan, j) {
  const joint = plan.joints[j], c = plan.chains[joint.chain], k = c.joints.indexOf(j)
  if (k >= 0 && k < c.joints.length - 1) return norm(sub(plan.joints[c.joints[k + 1]].pos, joint.pos))
  return joint.parent >= 0 ? norm(sub(joint.pos, plan.joints[joint.parent].pos)) : [0, 0, 1]
}

/**
 * Clamp a local rotation to a joint limit, exactly as the motion limits layer does, so a
 * pose made with controls and a pose made by locomotion obey the same rules.
 * @param {number[]} q  local rotation, xyzw
 * @param {object|null} limit  plan joint limit
 * @param {number[]} [dir]  bind direction of the bone (cones turn about it)
 */
export function clampRotation(q, limit, dir) {
  return limit ? clampLimit(q, limit, dir ?? [0, 0, 1]) : q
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
