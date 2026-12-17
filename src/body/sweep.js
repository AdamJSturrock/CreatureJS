// Clean tubes along a chain: thin legs, tentacles, antennae, streamers.
import { add, scale, mad, sub, dot, cross, norm, perp, clamp, TAU } from '../core/math.js'
import { weigh } from './mesher.js'
import { SLOT } from './sink.js'

/** detail scales ring and side counts. style.slot may name another material slot. */
export function sweepChain(plan, chain, sink, { detail = 1 } = {}) {
  const spans = chain.points.length - 1
  const rings = Math.max(3, Math.round((chain.hinge ? spans * 5 : Math.max(8, (chain.joints.length - 1) * 2.5)) * detail)), sides = Math.max(5, Math.round((chain.style.sides ?? 10) * detail))
  const slot = SLOT[chain.style.slot ?? 'flesh'], rows = [], unit = chain.radiusAt(0)
  let up = perp(chain.up, chain.dir(0))
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, p = chain.point(t), dir = chain.dir(t)
    up = perp(up, dir)
    let side = cross(up, dir)
    if (dot(side, chain.frame(t).side) < 0) side = scale(side, -1)
    rows.push({ t, p, dir, up, side, r: chain.radiusAt(t), w: chain.widthAt(t), h: chain.heightAt(t) })
  }
  const start = sink.count, skin = { joints: [], weights: [] }
  for (let i = 0; i <= rings; i++) {
    const R = rows[i], a = rows[Math.max(0, i - 1)], b = rows[Math.min(rings, i + 1)]
    const slope = (b.r - a.r) / Math.max(1e-9, Math.sqrt(dot(sub(b.p, a.p), sub(b.p, a.p))))
    weigh(plan, { a: chain.id, A: { t: R.t }, mix: 0 }, skin)
    for (let k = 0; k <= sides; k++) {
      const th = k / sides * TAU, c = Math.cos(th), s = Math.sin(th)
      const p = mad(mad(R.p, R.up, c * R.r * R.h), R.side, s * R.r * R.w)
      const n = norm(mad(add(scale(R.up, c / R.h), scale(R.side, s / R.w)), R.dir, -slope))
      const theta = th > Math.PI ? th - TAU : th
      sink.vert(p, n, skin, { uv: [k / sides, R.t], chainT: [R.t, theta, 0, 0], info: [chain.id, 0, 0, 0], field: [clamp(0.55 + R.t * 3 * (R.r / unit + 0.2)), 0, 0.3, R.t] })
    }
  }
  // A tube's winding depends on the sign of its local axes.
  const flip = dot(cross(rows[0].up, rows[0].side), rows[0].dir) < 0, row = sides + 1
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) {
    const a = start + i * row + k, b = a + 1, c = b + row, d = a + row
    if (flip) sink.quad(a, b, c, d, slot); else sink.quad(a, d, c, b, slot)
  }
  const end = rows[rings], tip = sink.vert(mad(end.p, end.dir, end.r * 0.6), end.dir, skin, { uv: [0.5, 1], chainT: [1, 0, 0, 0], info: [chain.id, 0, 0, 0], field: [1, 0, 0.3, 1] })
  for (let k = 0; k < sides; k++) { const a = start + rings * row + k; if (flip) sink.tri(a, a + 1, tip, slot); else sink.tri(a, tip, a + 1, slot) }
}
