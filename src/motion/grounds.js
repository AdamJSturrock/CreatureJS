// Ready-made ground and surface functions for Motion, tests and tools.
// A ground is (x, z) -> { height, normal }. A surface is (point, up) -> { point, normal } or null:
// the first solid point found looking from `point` along -up, which lets climbers walk up walls.

import { Rng } from '../core/rng.js'

const normalOf = (h, x, z, e) => {
  const dx = (h(x + e, z) - h(x - e, z)) / (2 * e), dz = (h(x, z + e) - h(x, z - e)) / (2 * e)
  const l = Math.hypot(dx, 1, dz)
  return [-dx / l, 1 / l, -dz / l]
}
const wrap = (h, e) => (x, z) => ({ height: h(x, z), normal: normalOf(h, x, z, e) })

/** Level ground at height y. */
export const flat = (y = 0) => () => ({ height: y, normal: [0, 1, 0] })

/** A plane rising `angle` radians towards `dir` (an angle about +Y, 0 = +Z). */
export function slope(angle = 0.25, dir = 0) {
  const t = Math.tan(angle), sx = Math.sin(dir) * t, sz = Math.cos(dir) * t, l = Math.hypot(sx, 1, sz)
  const n = [-sx / l, 1 / l, -sz / l]
  return (x, z) => ({ height: x * sx + z * sz, normal: n })
}

/** Long rolling hills, scaled to a body of `size` metres. */
export function hills(size = 1, amount = 0.06) {
  const k = 2 * Math.PI / (size * 3), a = amount * size
  return wrap((x, z) => a * Math.sin(x * k * 0.7 + 1) * Math.cos(z * k), size * 0.01)
}

/** Broken ground: bumps a few feet across on top of gentle swells, seeded. */
export function rough(size = 1, amount = 0.05, seed = 1) {
  const r = new Rng(seed), waves = []
  for (let i = 0; i < 7; i++) {
    const f = (1.3 + i * 1.7) / size, a = amount * size / (1 + i * 0.7), d = r.range(0, Math.PI * 2)
    waves.push([Math.cos(d) * f, Math.sin(d) * f, a, r.range(0, Math.PI * 2)])
  }
  return wrap((x, z) => { let h = 0; for (const [kx, kz, a, p] of waves) h += a * Math.sin(x * kx + z * kz + p); return h }, size * 0.005)
}

/** Turn a ground into a surface. */
export const asSurface = ground => (p, up) => {
  if (up[1] < 0.2) return null
  const g = ground(p[0], p[2])
  return { point: [p[0], g.height, p[2]], normal: g.normal ?? [0, 1, 0] }
}

/**
 * A floor at y = 0 with a vertical wall facing -Z at z = `at`, `height` tall, with a flat top.
 * Good for climbing tests: walk at +Z, climb the face, cross the top.
 */
export function wall({ at = 2, height = 2, depth = 2 } = {}) {
  const solid = p => p[2] >= at && p[2] <= at + depth && p[1] <= height
  const field = p => {
    // signed distance to the wall block, then the floor
    const dz = Math.max(at - p[2], p[2] - at - depth), dy = p[1] - height
    const box = dz > 0 && dy > 0 ? Math.hypot(dz, dy) : Math.max(dz, dy)
    return Math.min(box, p[1])
  }
  const grad = p => {
    const e = 1e-3, f = field(p)
    const n = [field([p[0] + e, p[1], p[2]]) - f, field([p[0], p[1] + e, p[2]]) - f, field([p[0], p[1], p[2] + e]) - f]
    const l = Math.hypot(...n) || 1
    return n.map(v => v / l)
  }
  return (p, up) => {
    // march from a little above the point along -up until inside or near the surface
    const start = [p[0] + up[0] * 0.5, p[1] + up[1] * 0.5, p[2] + up[2] * 0.5]
    let t = 0
    for (let i = 0; i < 64; i++) {
      const q = [start[0] - up[0] * t, start[1] - up[1] * t, start[2] - up[2] * t], d = field(q)
      if (d < 1e-4 || solid(q)) return { point: q, normal: grad([q[0] + up[0] * 1e-3, q[1] + up[1] * 1e-3, q[2] + up[2] * 1e-3]) }
      t += Math.max(d, 1e-3)
      if (t > 8) break
    }
    return null
  }
}
