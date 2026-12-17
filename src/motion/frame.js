// The body frame: where the creature's origin is, which way is up for it and
// which way it faces. On ground the frame only turns about +Y; a climber's frame
// tilts with the surface under its feet, so the same footing and body code walk
// floors, walls and ceilings.

import { qRotate, qInv, qMul, qAxis, qFromTo, qNorm, dot, cross, norm, len } from '../core/math.js'

/** Point in the body frame (x left, y up, z forward) from a world point. */
export function toLocal(m, p) {
  const r = m.pose.root
  return qRotate(qInv(r.q), [p[0] - r.pos[0], p[1] - r.pos[1], p[2] - r.pos[2]])
}
/** World point from a point in the body frame. */
export function toWorld(m, v) {
  const r = m.pose.root, w = qRotate(r.q, v)
  return [r.pos[0] + w[0], r.pos[1] + w[1], r.pos[2] + w[2]]
}
/** The body's up in the world. */
export const upOf = m => m.state.up ?? [0, 1, 0]

/**
 * The surface under a world point, seen along -up: { point, normal }.
 * Ground mode samples ground(x, z); with a surface function the probe starts `probe` metres up.
 */
export function surfaceAt(m, p, up = upOf(m), probe = 0) {
  if (m.surface) {
    // along the body's up first; over a convex edge, half way to world up; then straight down
    const tries = up[1] > 0.999 ? [up] : [up, norm([up[0], up[1] + 1, up[2]]), [0, 1, 0]]
    for (const d of tries) {
      if (len(d) < 1e-6) continue
      const s = m.surface([p[0] + d[0] * probe, p[1] + d[1] * probe, p[2] + d[2] * probe], d)
      if (s) return s
    }
    // nothing within reach: say so, at the point itself
    return { point: [p[0], p[1], p[2]], normal: up, miss: true }
  }
  const g = m.sample(p[0], p[2])
  return { point: [p[0], g.height, p[2]], normal: g.normal ?? [0, 1, 0] }
}

/** Rotation whose +Y is `up` and whose +Z is as near `forward` as the surface allows. */
export function frameQ(up, forward) {
  let f = [forward[0] - up[0] * dot(forward, up), forward[1] - up[1] * dot(forward, up), forward[2] - up[2] * dot(forward, up)]
  if (len(f) < 1e-6) f = Math.abs(up[1]) < 0.9 ? cross([0, 1, 0], up) : [0, 0, 1]
  const z = norm(f), x = cross(up, z)
  // columns x, up, z to a quaternion
  const m00 = x[0], m11 = up[1], m22 = z[2], t = m00 + m11 + m22
  let q
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(up[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - up[0]) / s, s / 4] }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (up[0] + x[1]) / s, (z[0] + x[2]) / s, (up[2] - z[1]) / s] }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(up[0] + x[1]) / s, s / 4, (z[1] + up[2]) / s, (z[0] - x[2]) / s] }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(z[0] + x[2]) / s, (z[1] + up[2]) / s, s / 4, (x[1] - up[0]) / s] }
  return qNorm(q)
}

/** The frame `ahead` seconds from now: turned by the yaw rate about up. */
export function frameAhead(m, ahead) {
  const st = m.state, q = m.pose.root.q, up = upOf(m)
  return qNorm(qMul(qAxis(up, st.turn * Math.min(ahead, 0.8)), q))
}

/** Tilt the foot's flat frame from the body's up to the surface normal. */
export const settleOn = (q, up, normal) => qNorm(qMul(qFromTo(up, normal), q))

const UNDER = new WeakMap()
/**
 * How far flesh reaches below each joint of a chain in bind pose: its own radius, or a mass hung on it
 * (a belly, a dewlap, a heavy jaw) if that reaches lower. One number per joint of the chain.
 */
export function underside(plan, c) {
  let all = UNDER.get(plan)
  if (!all) UNDER.set(plan, all = new Map())
  if (all.has(c.id)) return all.get(c.id)
  const J = plan.joints, out = c.joints.map((j, i) => c.radiusAt(c.jt[i]) * Math.max(Math.min(1, c.heightAt(c.jt[i])), 0.6 * c.widthAt(c.jt[i])))
  const seg = c.joints.length > 1 ? Math.hypot(...[0, 1, 2].map(k => J[c.joints[1]].pos[k] - J[c.joints[0]].pos[k])) : c.radiusAt(0)
  for (const m of plan.masses) {
    if (m.chain !== c.id) continue
    const low = m.c[1] - Math.max(m.r[1], Math.min(m.r[0], m.r[2]) * 0.5)
    c.joints.forEach((j, i) => {
      const p = J[j].pos, d = Math.hypot(m.c[0] - p[0], m.c[2] - p[2])
      if (d < seg * 0.75 + Math.max(m.r[0], m.r[2])) out[i] = Math.max(out[i], p[1] - low)
    })
  }
  all.set(c.id, out)
  return out
}
