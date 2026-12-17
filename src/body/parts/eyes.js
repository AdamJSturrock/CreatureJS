// An eye: ball with an iris disc in its uv, and lids that hug it.
import { mad, scale, norm, cross, perp, add, clamp, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'

/**
 * spec: at (centre), dir (gaze), radius, lidJoints { upper, lower } optional.
 * uv holds the angle from the gaze axis: u, v in [-1, 1], radius 1 at 90 degrees.
 */
export function eye(ctx, spec) {
  const { sink, plan } = ctx, a = ctx.anchor(spec), R = spec.radius * plan.unit, z = norm(spec.dir), x = cross(perp([0, 1, 0], z), z), y = cross(z, x)
  const rings = Math.max(5, Math.round(12 * ctx.detail)), sides = Math.max(8, Math.round(20 * ctx.detail)), start = sink.count
  for (let i = 0; i <= rings; i++) {
    const f = i / rings * Math.PI * 0.62, c = Math.cos(f), s = Math.sin(f)
    for (let k = 0; k <= sides; k++) {
      const th = k / sides * TAU, n = add(scale(z, c), add(scale(x, s * Math.cos(th)), scale(y, s * Math.sin(th))))
      const u = f / (Math.PI / 2)
      sink.vert(mad(a.pos, n, R), n, a.skin, { uv: [u * Math.cos(th), u * Math.sin(th)], info: [spec.chain, 0, 0, 0], field: [clamp(1.15 - u), 0, 0.5, u] })
    }
  }
  const row = sides + 1
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) { const q = start + i * row + k; sink.quad(q, q + row, q + row + 1, q + 1, SLOT.eye) }
}
