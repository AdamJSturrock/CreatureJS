// Clean tubes along a chain: thin legs, tentacles, antennae, streamers, and the
// thin ends of field chains at low detail.
//
// Rings go where the tube turns or changes radius, so a swollen joint keeps its
// shape with few rings. Both ends close with a cap that meets the taper without
// a crease, and the base reaches back into the parent so it never floats.
import { add, scale, mad, sub, dot, cross, norm, perp, clamp, TAU } from '../core/math.js'
import { weigh } from './mesher.js'
import { SLOT } from './sink.js'
import { Charts } from './chart.js'

/**
 * Sweep `chain` into `sink`.
 * q        quality: detail scales ring and side counts
 * from     start here (0..1) instead of the base, for chains that are flesh up to that point
 * cell     the flesh cell size at this quality. Tubes thinner than `inflate * cell` swell to it
 * inflate  0 keeps the true radius. Low detail uses a little, so thin parts do not vanish
 * value    optional signed distance to the flesh (x, y, z) => d, for occlusion near the body
 * charts   the plan's Charts, for skin coordinates (made when not given)
 * style.slot may name another material slot, style.sides sets the side count at detail 1.
 */
export function sweepChain(plan, chain, sink, q = {}, { from = 0, cell = 0, inflate = 0, value = null, charts = new Charts(plan) } = {}) {
  const detail = q.detail ?? 1, slot = SLOT[chain.style.slot ?? 'flesh'], spans = chain.points.length - 1
  const swell = r => inflate > 0 && cell > 0 ? Math.sqrt(r * r + (inflate * cell) ** 2) : r
  // Direction of travel. A hinged chain is straight between its points, so it has corners.
  const dir = (t, side = 0) => {
    if (!chain.hinge) return chain.dir(t)
    const x = clamp(t) * spans, i = clamp(side < 0 ? Math.ceil(x) - 1 : Math.floor(x), 0, spans - 1)
    return norm(sub(chain.points[i + 1], chain.points[i]))
  }
  const radius = t => swell(chain.radiusAt(t))

  // Dense samples, then rings where turning, radius change and length add up.
  const N = 96, ts = [], cost = [0]
  for (let i = 0; i <= N; i++) ts.push(from + (1 - from) * i / N)
  const corners = chain.hinge ? chain.points.slice(1, -1).map((_, i) => (i + 1) / spans).filter(t => t > from + 1e-3 && t < 1 - 1e-3) : []
  for (let i = 1; i <= N; i++) {
    const a = ts[i - 1], b = ts[i], pa = chain.point(a), pb = chain.point(b), len = Math.hypot(...sub(pb, pa))
    const ra = radius(a), rb = radius(b), r = Math.max(1e-6, (ra + rb) / 2)
    const turn = chain.hinge ? 0 : Math.acos(clamp(dot(dir(a), dir(b)), -1, 1))
    cost.push(cost[i - 1] + (turn / 0.22 + Math.abs(rb - ra) / (r * 0.16) + len / (r * 5)) * detail)
  }
  const want = Math.max(2, Math.min(Math.round(72 * detail), Math.ceil(cost[N])))
  const rings = new Set([from, 1, ...corners])
  for (let k = 1; k < want; k++) {
    const c = cost[N] * k / want
    let i = 1
    while (i < N && cost[i] < c) i++
    const f = (c - cost[i - 1]) / Math.max(1e-9, cost[i] - cost[i - 1])
    rings.add(ts[i - 1] + (ts[i] - ts[i - 1]) * f)
  }
  // Near a corner, a ring closer than r * tan(half the bend) would fold over the mitre ring on the inside.
  const clear = corners.map(t => {
    const half = Math.acos(clamp(dot(dir(t, -1), dir(t, 1)), -1, 1)) / 2
    return { t, p: chain.point(t), d: radius(t) * Math.tan(Math.min(1.2, half)) * 1.3 + radius(t) * 0.1 }
  })
  const order = [...rings].filter(t => t >= from - 1e-9 && t <= 1 + 1e-9).sort((a, b) => a - b)
    .filter((t, i, a) => !i || t - a[i - 1] > 1e-5)
    .filter(t => t === from || t === 1 || clear.every(c => Math.abs(c.t - t) < 1e-9 || Math.hypot(...sub(chain.point(t), c.p)) > c.d))

  // Frames carried along without twist.
  let up = perp(chain.up, dir(from, 1)), hand = 0
  let rows = order.map(t => {
    const corner = corners.some(c => Math.abs(c - t) < 1e-6)
    const d = corner ? norm(add(dir(t, -1), dir(t, 1))) : dir(t, t >= 1 ? -1 : 1)
    up = perp(up, d)
    // The side's sign is chosen once, at the first ring: flipping it later would mirror the tube.
    let side = cross(up, d)
    if (hand === 0) hand = dot(side, chain.frame(clamp(t)).side) < 0 ? -1 : 1
    side = scale(side, hand)
    // A corner ring is a mitre: wider so both bones keep their thickness.
    const mitre = corner ? 1 / Math.max(0.5, Math.sqrt((1 + dot(dir(t, -1), dir(t, 1))) / 2)) : 1
    const e = 0.002, a = clamp(t - e, from, 1), b = clamp(t + e, from, 1)
    const slope = corner ? 0 : (radius(b) - radius(a)) / Math.max(1e-9, Math.hypot(...sub(chain.point(b), chain.point(a))))
    return { t, p: chain.point(t), dir: d, up, side, r: radius(t) * mitre, w: chain.widthAt(t), h: chain.heightAt(t), slope }
  })

  // Where the chain bends tighter than the tube is thick, rings would cross on the inside and fold.
  // Drop a ring close behind its neighbour whose rim reaches back past it, unless it is an end or a corner.
  const behind = (A, B) => {
    for (let k = 0; k < 8; k++) {
      const th = k / 8 * TAU, p = mad(mad(B.p, B.up, Math.cos(th) * B.r * B.h), B.side, Math.sin(th) * B.r * B.w)
      if (dot(sub(p, A.p), A.dir) < 0) return true
      const q = mad(mad(A.p, A.up, Math.cos(th) * A.r * A.h), A.side, Math.sin(th) * A.r * A.w)
      if (dot(sub(q, B.p), B.dir) > 0) return true
    }
    return false
  }
  const fixed = R => R.t === from || R.t === 1 || corners.some(c => Math.abs(c - R.t) < 1e-6)
  const close = (A, B) => Math.hypot(...sub(B.p, A.p)) < 2 * Math.max(A.r, B.r)
  for (let i = 1; i < rows.length; i++) if (close(rows[i - 1], rows[i]) && behind(rows[i - 1], rows[i])) {
    if (!fixed(rows[i])) rows.splice(i--, 1)
    else if (i > 1 && !fixed(rows[i - 1])) { rows.splice(i - 1, 1); i -= 2 }
  }

  // The base reaches back into whatever it grows from.
  const first = rows[0], parent = chain.parent >= 0 ? plan.chains[chain.parent] : null
  if (from > 0 || (parent && parent.build !== 'bones')) first.p = mad(first.p, first.dir, -first.r * (from > 0 ? 1.5 : 0.9))

  const start = sink.count, skin = { joints: [], weights: [] }, sides = Math.max(5, Math.round((chain.style.sides ?? 10) * Math.sqrt(detail)))
  const reach = Math.max(first.r * 4, cell * 1.5)
  const occlusion = (p, n) => {
    if (!value) return 1
    let occ = 0
    for (const [s, w] of [[0.5, 0.55], [1, 0.3], [2, 0.15]]) { const q = reach * s; occ += w * Math.max(0, q - value(p[0] + n[0] * q, p[1] + n[1] * q, p[2] + n[2] * q)) / q }
    return clamp(1 - occ)
  }
  // Rings start and end on the belly (theta = -pi and pi), which is where the chart's seam lies.
  const id = chain.id, flow = charts.flow[id]
  const vert = (p, n, t, theta, over, radial) => {
    const [u, v] = charts.at(id, t, theta, over)
    sink.vert(p, n, skin, { uv: [(theta / TAU + 0.5), t], chainT: [clamp(t), theta, clamp(t), theta], info: [id, id, 0, 0],
      field: [occlusion(p, n), 0, clamp(radial / reach), clamp(t)], chart: [u, v, u, v], flow })
  }
  const ring = (R, centre, radial, t, cap) => {
    weigh(plan, { a: id, A: { t: clamp(t) }, mix: 0 }, skin)
    const over = t <= from || t >= 1 ? dot(sub(centre, chain.point(t)), R.dir) : 0
    for (let k = 0; k <= sides; k++) {
      const th = -Math.PI + k / sides * TAU, c = Math.cos(th), s = Math.sin(th)
      const p = mad(mad(centre, R.up, c * radial * R.h), R.side, s * radial * R.w)
      const out = norm(add(scale(R.up, c / R.h), scale(R.side, s / R.w)))
      vert(p, norm(mad(scale(out, cap.c), R.dir, cap.s)), t, th, over, radial)
    }
  }
  // Caps are round cones: a sphere tangent to the taper, so the shading runs on without a ring.
  const capRings = Math.max(2, Math.round(3 * Math.sqrt(detail)))
  const cap = (R, sign) => {
    const phi0 = Math.atan(-R.slope * sign), rs = R.r / Math.cos(phi0), c = mad(R.p, R.dir, -sign * R.r * Math.tan(phi0)), out = []
    for (let k = 1; k < capRings; k++) {
      const phi = phi0 + (Math.PI / 2 - phi0) * k / capRings
      out.push({ centre: mad(c, R.dir, sign * rs * Math.sin(phi)), radial: rs * Math.cos(phi), cs: { c: Math.cos(phi), s: sign * Math.sin(phi) } })
    }
    return { rings: out, tip: mad(c, R.dir, sign * rs) }
  }
  const base = cap(first, -1), tip = cap(rows[rows.length - 1], 1)
  for (const k of base.rings.reverse()) ring(first, k.centre, k.radial, first.t, k.cs)
  for (const R of rows) {
    const s = R.slope, l = Math.sqrt(1 + s * s)
    ring(R, R.p, R.r, R.t, { c: 1 / l, s: -s / l })
  }
  const last = rows[rows.length - 1]
  for (const k of tip.rings) ring(last, k.centre, k.radial, 1, k.cs)
  const row = sides + 1, count = base.rings.length + rows.length + tip.rings.length
  // A tube's winding depends on the sign of its local axes.
  const flip = dot(cross(first.up, first.side), first.dir) < 0
  for (let i = 0; i < count - 1; i++) for (let k = 0; k < sides; k++) {
    const a = start + i * row + k, b = a + 1, c = b + row, d = a + row
    if (flip) sink.quad(a, d, c, b, slot); else sink.quad(a, b, c, d, slot)
  }
  // Close both ends on a point, one copy per side so each triangle's chart stays whole.
  const end = (R, p, n, t, ringStart, outward) => {
    weigh(plan, { a: id, A: { t }, mix: 0 }, skin)
    const over = dot(sub(p, chain.point(t)), R.dir)
    for (let k = 0; k < sides; k++) {
      const a = ringStart + k, v = sink.count
      vert(p, n, t, -Math.PI + (k + 0.5) / sides * TAU, over, 0)
      if (flip === outward) sink.tri(a, v, a + 1, slot); else sink.tri(a, a + 1, v, slot)
    }
  }
  end(first, base.tip, scale(first.dir, -1), clamp(first.t), start, false)
  end(last, tip.tip, last.dir, 1, start + (count - 1) * row, true)
  return { rings: count, sides, vertices: sink.count - start }
}
