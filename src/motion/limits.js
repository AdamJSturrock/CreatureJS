// Joint limits, applied last so no layer can bend a knee backwards or twist a
// neck off. Legs solved by IK already respect their limits inside the solver,
// so they are skipped here and their planted feet stay planted.
//
// A limit is { axis, min, max, twist, swing } in radians, relative to bind pose:
//   with axis: a hinge. Turn about axis is kept in [min, max]; turn off the axis up to `swing` (default 0.15).
//   without:   a cone. The bone may swing up to `max` from its bind direction and twist up to `twist` (default 0.6).

import { norm, sub, dot, qMul, qInv, qAxis, qNorm, clamp } from '../core/math.js'

const wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI

// split q into a twist about unit axis a and the swing that remains: q = swing * twist
function split(q, a) {
  const p = dot([q[0], q[1], q[2]], a)
  let t = [a[0] * p, a[1] * p, a[2] * p, q[3]]
  const l = Math.hypot(...t)
  t = l < 1e-9 ? [0, 0, 0, 1] : t.map(v => v / l)
  return { twist: t, swing: qMul(q, qInv(t)), angle: wrap(2 * Math.atan2(dot([t[0], t[1], t[2]], a), t[3])) }
}
function limitAngle(q, max) {
  const s = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]), w = Math.abs(q[3]), ang = 2 * Math.atan2(s, w)
  if (ang <= max || s < 1e-9) return q
  const sg = q[3] < 0 ? -1 : 1, k = Math.sin(max / 2) / s
  return [q[0] * k * sg, q[1] * k * sg, q[2] * k * sg, Math.cos(max / 2)]
}

/**
 * Clamp a local rotation to a joint limit.
 * @param {number[]} q local rotation xyzw
 * @param {object} limit { axis, min, max, twist, swing }
 * @param {number[]} bone the joint's bind bone direction, used by cone limits
 */
export function clampRotation(q, limit, bone = [0, 0, 1]) {
  if (limit.axis) {
    const a = norm(limit.axis), { twist, swing, angle } = split(q, a)
    const ang = clamp(angle, limit.min ?? -Math.PI, limit.max ?? Math.PI)
    const t = ang === angle ? twist : qAxis(a, ang)
    return qNorm(qMul(limitAngle(swing, limit.swing ?? 0.15), t))
  }
  const { twist, swing, angle } = split(q, bone)
  const max = limit.max ?? Math.PI, tw = limit.twist ?? 0.6
  const t = Math.abs(angle) > tw ? qAxis(bone, clamp(angle, -tw, tw)) : twist
  return qNorm(qMul(limitAngle(swing, max), t))
}

/** Limit entries { j, limit, bone } for the joints in `ids` that have a limit. */
export function limitsFor(plan, ids) {
  const { joints } = plan, list = []
  for (const id of ids) {
    const j = joints[id]
    // the root joint's rotation is the attitude of the whole body, not a joint of it
    if (!j.limit || j.parent < 0) continue
    const child = joints.find(c => c.parent === j.id && c.chain === j.chain)
    const bone = child ? norm(sub(child.pos, j.pos)) : j.parent >= 0 ? norm(sub(j.pos, joints[j.parent].pos)) : [0, 0, 1]
    list.push({ j: j.id, limit: j.limit, bone })
  }
  return list
}

/** Clamp every listed joint of a pose to its limit. */
export function applyLimits(pose, list) {
  for (const { j, limit, bone } of list) pose.set(j, clampRotation(pose.get(j), limit, bone))
}

/**
 * The limits layer. Joints the leg IK solves, and the joints the legs hang from
 * (which the feet layer clamps before it solves), are left alone here.
 */
export function createLimits(m) {
  const skip = m.solved ?? new Set()
  const list = limitsFor(m.plan, m.plan.joints.map(j => j.id).filter(id => !skip.has(id)))
  if (!list.length) return null
  return { name: 'limits', update() { applyLimits(m.pose, list) } }
}
