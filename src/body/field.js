// Flesh as a signed distance field. Each chain is a tube round its centre line
// plus muscles and carves. A chain melts into its parent but never into its
// neighbours, so two thighs stay two thighs.
//
// A tube is the union of its segments. Radius, width and height are cubic
// within each segment, and a segment's end inside the chain follows the taper
// on, so tapers meet without a ring at every joint.

import { sub, dot, cross, scale, norm, perp, qRotate } from '../core/math.js'

const SEG = 63, MASS = 24
const SHAPE = { ellipsoid: 0, box: 1, capsule: 2, crease: 3, hollow: 4, wedge: 5 }
// Roles that move on their own, so two of them touching must not fuse.
const LIMBS = ['leg', 'arm', 'wing', 'fin', 'digit', 'tentacle', 'antenna', 'stalk']

function smin(a, b, k) {
  const h = k - Math.abs(a - b)
  return (a < b ? a : b) - (h > 0 ? h * h / (4 * k) : 0)
}
function smax(a, b, k) {
  const h = k - Math.abs(a - b)
  return (a > b ? a : b) + (h > 0 ? h * h / (4 * k) : 0)
}

// Segment record, SEG numbers:
//  0 start   3 axis   6 1/|axis|^2   7 |axis|
//  8 r0 r1 m0 m1   12 w0 w1 m0 m1   16 h0 h1 m0 m1   (cubic Hermite: values, then slopes per segment)
// 20 side   23 up   26 square   27 chain   28 t0   29 t1   30 elliptical   31 largest radius
// 32 lower bound factor   33 joint normal at the start   36 joint normal at the end (zero at the chain's ends)
// 39 blend reach: how far beyond its flesh this segment can still change the surface   40 cone factor
// 41 side and up at the start, 47 side and up at the end: shared with the neighbour where there is one
// 53 the next segment's radius cubic and length, 58 the previous segment's
const HIT = [0, 0]
let U = new Float64Array(256), Q = new Float64Array(256)

/** Distance to a chain's tube. `list` holds segment offsets. Writes the winning segment and its parameter to HIT. */
function tube(S, list, x, y, z) {
  const n = list.length
  if (n > U.length) { U = new Float64Array(n * 2); Q = new Float64Array(n * 2) }
  let near = Infinity, first = 0
  for (let i = 0; i < n; i++) {
    const s = list[i], px = x - S[s], py = y - S[s + 1], pz = z - S[s + 2], dx = S[s + 3], dy = S[s + 4], dz = S[s + 5]
    let u = (px * dx + py * dy + pz * dz) * S[s + 6]
    u = u < 0 ? 0 : u > 1 ? 1 : u
    const qx = px - dx * u, qy = py - dy * u, qz = pz - dz * u, q2 = qx * qx + qy * qy + qz * qz
    U[i] = u; Q[i] = q2
    if (q2 < near) { near = q2; first = i }
  }
  // The segment nearest the axis first, then only those whose lower bound can beat it.
  let best = piece(S, list[first], U[first], x, y, z, Q[first]), o = list[first], t = U[first]
  for (let i = 0; i < n; i++) {
    if (i === first) continue
    // Outside, a segment's value is at least (axis distance - largest radius) * cone factor.
    // Inside, only segments that are surely outside can be skipped.
    const s = list[i], lim = best > 0 ? best / S[s + 32] + S[s + 31] : S[s + 31]
    if (Q[i] >= lim * lim) continue
    const d = piece(S, s, U[i], x, y, z, Q[i])
    if (d < best) { best = d; o = s; t = U[i] }
  }
  HIT[0] = o; HIT[1] = t
  return best
}

// One segment. At a joint inside the chain its round end follows the taper on, so it stays
// inside the neighbour on a straight run instead of bulging past it.
function piece(S, o, t, x, y, z, q2) {
  return section(S, o, t, x, y, z, q2)
}

const hermite = (S, o, t, t2, t3) => (2 * t3 - 3 * t2 + 1) * S[o] + (3 * t2 - 2 * t3) * S[o + 1] + (t3 - 2 * t2 + t) * S[o + 2] + (t3 - t2) * S[o + 3]

// Signed distance across the cross-section at parameter t of segment o.
function section(S, o, t, x, y, z, q2) {
  // k, one per segment, turns radial distance on a steep taper into true distance, and is
  // constant so that it never steepens the field away from the surface.
  const t2 = t * t, t3 = t2 * t, k = S[o + 40]
  let r = hermite(S, o + 8, t, t2, t3)
  if (t === 0 || t === 1) {
    const L = S[o + 7], e = ((x - S[o] - S[o + 3] * t) * S[o + 3] + (y - S[o + 1] - S[o + 4] * t) * S[o + 4] + (z - S[o + 2] - S[o + 5] * t) * S[o + 5]) / L
    if (t === 0 ? S[o + 33] + S[o + 34] + S[o + 35] !== 0 : S[o + 36] + S[o + 37] + S[o + 38] !== 0) {
      // Past a joint, follow the neighbour's own radius where it is thinner, so this end
      // never stands proud of the neighbour, straight or bent.
      const n = t === 1 ? o + 53 : o + 58
      let u = t === 1 ? e / S[n + 4] : 1 + e / S[n + 4]
      u = u < 0 ? 0 : u > 1 ? 1 : u
      const rn = hermite(S, n, u, u * u, u * u * u)
      if (rn < r) r = rn
    } else {
      // The chain's own end: a sphere tangent to the taper, so a steep end has no crease.
      let sg = (t === 0 ? -S[o + 10] : S[o + 11]) / L
      sg = sg > 1.5 ? 1.5 : sg < -1.5 ? -1.5 : sg
      const out = t === 0 ? -e : e, c = out - sg * r
      q2 += c * c - out * out
      r *= Math.sqrt(1 + sg * sg)
    }
  }
  if (S[o + 30] === 0) return (Math.sqrt(q2) - r) * k
  const w = hermite(S, o + 12, t, t2, t3), h = hermite(S, o + 16, t, t2, t3)
  const px = x - S[o] - S[o + 3] * t, py = y - S[o + 1] - S[o + 4] * t, pz = z - S[o + 2] - S[o + 5] * t
  // Round ends use the frame shared with the neighbouring segment, so both agree across the joint.
  const fr = t === 0 ? o + 41 : t === 1 ? o + 47 : o + 20
  const a = (px * S[fr] + py * S[fr + 1] + pz * S[fr + 2]) / w
  const b = (px * S[fr + 3] + py * S[fr + 4] + pz * S[fr + 5]) / h
  const c2 = Math.max(0, q2 - a * a * w * w - b * b * h * h)
  let l = Math.sqrt(a * a + b * b + c2)
  const g = Math.sqrt(a * a / (w * w) + b * b / (h * h) + c2)
  const sq = S[o + 26]
  if (sq > 0) { const a2 = a * a, b2 = b * b; l += (Math.sqrt(Math.sqrt(a2 * a2 + b2 * b2 + c2 * c2)) - l) * sq }
  if (g < 1e-9) return -r * Math.min(w, h)
  const f = Math.max(l, r * 0.5) / g
  // Inside, scaling by the narrower axis keeps the field from steepening on flat sections.
  return (l - r) * (l < r ? Math.min(1, w, h) : Math.min(1.6, f)) * k
}

// Distance from a point to a segment's centre line, less its largest radius. A lower bound for culling.
function axisGap(S, o, x, y, z) {
  const px = x - S[o], py = y - S[o + 1], pz = z - S[o + 2], dx = S[o + 3], dy = S[o + 4], dz = S[o + 5]
  let u = (px * dx + py * dy + pz * dz) * S[o + 6]
  u = u < 0 ? 0 : u > 1 ? 1 : u
  const qx = px - dx * u, qy = py - dy * u, qz = pz - dz * u
  return (Math.sqrt(qx * qx + qy * qy + qz * qz) - S[o + 31]) * S[o + 32]
}

function ellipsoid(M, o, x, y, z) {
  x -= M[o]; y -= M[o + 1]; z -= M[o + 2]
  const a = (x * M[o + 3] + y * M[o + 4] + z * M[o + 5]), b = (x * M[o + 6] + y * M[o + 7] + z * M[o + 8]), c = (x * M[o + 9] + y * M[o + 10] + z * M[o + 11])
  // axes are stored divided by the radius
  const l = Math.sqrt(a * a + b * b + c * c), rmin = M[o + 12]
  if (l < 1e-6) return -rmin
  const ia = M[o + 3] * a + M[o + 6] * b + M[o + 9] * c, ib = M[o + 4] * a + M[o + 7] * b + M[o + 10] * c, ic = M[o + 5] * a + M[o + 8] * b + M[o + 11] * c
  return Math.max((l - 1) * l / Math.sqrt(ia * ia + ib * ib + ic * ic), l < 1 ? -rmin : -Infinity)
}

// Rounded box: unit axes at o+3, inner half sizes at o+15, edge radius at o+18.
function box(M, o, x, y, z) {
  x -= M[o]; y -= M[o + 1]; z -= M[o + 2]
  const a = Math.abs(x * M[o + 3] + y * M[o + 4] + z * M[o + 5]) - M[o + 15]
  const b = Math.abs(x * M[o + 6] + y * M[o + 7] + z * M[o + 8]) - M[o + 16]
  const c = Math.abs(x * M[o + 9] + y * M[o + 10] + z * M[o + 11]) - M[o + 17]
  const pa = a > 0 ? a : 0, pb = b > 0 ? b : 0, pc = c > 0 ? c : 0, m = a > b ? (a > c ? a : c) : (b > c ? b : c)
  return Math.sqrt(pa * pa + pb * pb + pc * pc) + (m < 0 ? m : 0) - M[o + 18]
}

// Tapered capsule: start at o, axis at o+15, 1/|axis|^2 at o+18, radii at o+19 and o+20. Writes t to `T[0]`.
const T = [0]
function rod(M, o, x, y, z) {
  const px = x - M[o], py = y - M[o + 1], pz = z - M[o + 2], dx = M[o + 15], dy = M[o + 16], dz = M[o + 17]
  let t = (px * dx + py * dy + pz * dz) * M[o + 18]
  t = t < 0 ? 0 : t > 1 ? 1 : t
  T[0] = t
  const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - (M[o + 19] + (M[o + 20] - M[o + 19]) * t)
}

// Keel: frame across, up and along at o+3, o+6, o+9; length 15; sizes w0 h0 w1 h1 at 16; bevel 20; base depth 21.
// Section: a ridge (isosceles triangle, apex up) on a box that reaches `base` down, extruded and rounded.
function wedge(M, o, x, y, z) {
  x -= M[o]; y -= M[o + 1]; z -= M[o + 2]
  const lx = Math.abs(x * M[o + 3] + y * M[o + 4] + z * M[o + 5]), ly = x * M[o + 6] + y * M[o + 7] + z * M[o + 8], lz = x * M[o + 9] + y * M[o + 10] + z * M[o + 11]
  const L = M[o + 15], t = lz <= 0 ? 0 : lz >= L ? 1 : lz / L, rd = M[o + 20], base = M[o + 21]
  const w = Math.max(1e-6, M[o + 16] + (M[o + 18] - M[o + 16]) * t - rd), h = Math.max(1e-6, M[o + 17] + (M[o + 19] - M[o + 17]) * t - rd)
  // Exact distance to the triangle with its apex at (0, h) and base corners at (+-w, 0).
  const px = lx, py = h - ly, dq = w * w + h * h
  let k = (px * w + py * h) / dq
  k = k < 0 ? 0 : k > 1 ? 1 : k
  const ax = px - w * k, ay = py - h * k
  k = px / w
  k = k < 0 ? 0 : k > 1 ? 1 : k
  const bx = px - w * k, by = py - h
  const side = Math.min(py * w - px * h, h - py), tri = -Math.sqrt(Math.min(ax * ax + ay * ay, bx * bx + by * by)) * (side > 0 ? 1 : -1)
  const qx = lx - w, qy = Math.abs(ly + base / 2) - base / 2
  const slab = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0)
  const d2 = Math.min(tri, slab), dz = Math.abs(lz - L / 2) - L / 2
  return Math.hypot(Math.max(d2, 0), Math.max(dz, 0)) + Math.min(Math.max(d2, dz), 0) - rd
}

/** Signed distance to any packed mass or carve. A crease returns its distance to the groove's edge, a hollow to its footprint. */
function prim(M, o, x, y, z) {
  const type = M[o + 14]
  return type === 0 || type === 4 ? ellipsoid(M, o, x, y, z) : type === 1 ? box(M, o, x, y, z) : type === 5 ? wedge(M, o, x, y, z) : rod(M, o, x, y, z)
}

// How far a hollow presses the skin in: zero with zero slope at its rim, deepest near its shifted centre.
function hollow(M, o, x, y, z) {
  x -= M[o]; y -= M[o + 1]; z -= M[o + 2]
  let a = x * M[o + 3] + y * M[o + 4] + z * M[o + 5], b = x * M[o + 6] + y * M[o + 7] + z * M[o + 8], c = x * M[o + 9] + y * M[o + 10] + z * M[o + 11]
  const f = a * a + b * b + c * c
  if (f >= 1) return 0
  x -= M[o + 15]; y -= M[o + 16]; z -= M[o + 17]
  a = x * M[o + 3] + y * M[o + 4] + z * M[o + 5]; b = x * M[o + 6] + y * M[o + 7] + z * M[o + 8]; c = x * M[o + 9] + y * M[o + 10] + z * M[o + 11]
  const p = Math.min(1, a * a + b * b + c * c)
  return M[o + 21] * (1 - f) * (1 - f) * (1 - p)
}

// How far a crease pushes the surface in at a point. Fades at both ends of the line.
function crease(M, o, x, y, z) {
  const e = rod(M, o, x, y, z)
  if (e >= 0) return 0
  const u = -e / (M[o + 19] + (M[o + 20] - M[o + 19]) * T[0]), t = T[0], end = Math.min(t, 1 - t) * 4
  const fade = end >= 1 ? 1 : end * end * (3 - 2 * end)
  return M[o + 21] * u * u * fade
}

const cut = (C, o, d, x, y, z) => C[o + 14] === 3 ? d + crease(C, o, x, y, z) : C[o + 14] === 4 ? d + hollow(C, o, x, y, z) : smax(d, -prim(C, o, x, y, z), C[o + 13])

// Where a chain's segments start and end: every control point and every knot of its radius,
// width and height lists, and more where a curved centre line turns.
function breaks(c, upto) {
  const spans = c.points.length - 1, set = new Set()
  const add = t => { if (t <= upto + 1e-9) set.add(Math.round(t * 1e7) / 1e7) }
  for (let i = 0; i <= spans; i++) add(i / spans)
  for (const list of [c.radius, c.width, c.height]) if (Array.isArray(list) && list.length > 2) for (let i = 1; i < list.length - 1; i++) add(i / (list.length - 1))
  if (upto < 1) add(upto)
  const ts = [...set].sort((a, b) => a - b)
  if (c.hinge) return ts
  const out = [ts[0]]
  for (let i = 1; i < ts.length; i++) {
    const a = ts[i - 1], b = ts[i]
    let turn = 0, prev = c.dir(a)
    for (let k = 1; k <= 8; k++) { const d = c.dir(a + (b - a) * k / 8); turn += Math.acos(Math.min(1, dot(prev, d))); prev = d }
    const n = Math.min(16, Math.max(2, Math.ceil(turn / 0.07)))
    for (let k = 1; k <= n; k++) out.push(a + (b - a) * k / n)
  }
  return out
}

export class Field {
  /**
   * plan   a finished BodyPlan
   * opts.upto   per chain id, where its flesh ends (0..1). Chains swept from some t on are cut there; 0 leaves them out.
   * opts.skip   a Set of mass indices to leave out;  opts.skipCarves  the same for carves
   * opts.tubes  count swept chains as flesh too (for checks, not for meshing)
   * opts.floor  per chain id, a least thickness in metres: a thin stretch is kept that thick, not cut
   * opts.slit   width of the gap kept between sibling limbs that touch away from their parent (0: none)
   */
  constructor(plan, { upto = null, skip = null, skipCarves = null, tubes = false, floor = null, slit = 0 } = {}) {
    this.plan = plan
    this.floor = floor ?? {}
    this.slit = slit
    this.limb = plan.chains.map(c => LIMBS.includes(c.role))
    this.parentOf = plan.chains.map(c => c.parent)
    /** Numbers per packed mass or carve: work lists hold offsets, offset / stride is the index. */
    this.stride = MASS
    const chains = plan.chains, n = chains.length
    this.n = n
    this.upto = chains.map(c => c.build === 'field' || (tubes && c.build === 'sweep') ? upto?.[c.id] ?? 1 : 0)
    this.blend = chains.map(c => Math.max(1e-5, c.blend))
    const segs = []
    this.segsOf = chains.map(() => [])
    for (const c of chains) if (this.upto[c.id] > 0) this.chainSegments(c, segs, this.upto[c.id], this.segsOf[c.id])
    // Chains that are not flesh all the way still need along() over their whole length.
    this.alongOf = chains.map(c => this.upto[c.id] < 1 ? this.chainSegments(c, segs, 1, []) : this.segsOf[c.id])
    this.S = new Float64Array(segs)
    const pack = list => {
      const out = new Float64Array(list.length * MASS)
      list.forEach((m, i) => {
        const o = i * MASS, type = SHAPE[m.shape ?? 'ellipsoid']
        out.set(m.c, o)
        out[o + 13] = m.k; out[o + 14] = type
        if (type === 5) {
          const d = sub(m.to, m.c), L = Math.sqrt(dot(d, d)), along = norm(d), up = perp(m.up ?? [0, 1, 0], along), across = cross(up, along)
          out.set(across, o + 3); out.set(up, o + 6); out.set(along, o + 9)
          out[o + 12] = Math.min(...m.size); out[o + 15] = L; out.set(m.size, o + 16); out[o + 20] = m.round; out[o + 21] = m.base
          return
        }
        if (type === 2 || type === 3) {
          const d = sub(m.to, m.c)
          out.set(d, o + 15); out[o + 18] = 1 / Math.max(1e-12, dot(d, d))
          out[o + 19] = m.r[0]; out[o + 20] = m.r[1]; out[o + 21] = m.depth ?? 0
          out[o + 12] = Math.min(m.r[0], m.r[1])
          return
        }
        const ax = [0, 1, 2].map(k => qRotate(m.rot, [+(k === 0), +(k === 1), +(k === 2)]))
        for (let k = 0; k < 3; k++) out.set(type === 1 ? ax[k] : scale(ax[k], 1 / m.r[k]), o + 3 + k * 3)
        out[o + 12] = Math.min(...m.r)
        if (type === 1) { for (let k = 0; k < 3; k++) out[o + 15 + k] = m.r[k] - m.round; out[o + 18] = m.round }
        if (type === 4) { out.set(m.shift ?? [0, 0, 0], o + 15); out[o + 21] = m.depth ?? 0 }
      })
      return out
    }
    this.M = pack(plan.masses); this.C = pack(plan.carves)
    // Masses and carves of a chain that is not flesh here have nothing to shape.
    this.massesOf = chains.map(() => []); this.carvesOf = chains.map(() => [])
    plan.masses.forEach((m, i) => { if (this.segsOf[m.chain].length && !skip?.has(i)) this.massesOf[m.chain].push(i * MASS) })
    plan.carves.forEach((m, i) => { if (!m.all && this.segsOf[m.chain].length && !skipCarves?.has(i)) this.carvesOf[m.chain].push(i * MASS) })
    this.globalCarves = plan.carves.map((c, i) => c.all && !skipCarves?.has(i) ? i * MASS : -1).filter(i => i >= 0)
    this.reaches()
    this.kmax = Math.max(1e-5, ...this.blend, ...plan.masses.map(m => m.k), ...plan.carves.map(m => m.k))
    this.val = new Float64Array(n); this.self = new Float64Array(n).fill(1e9)
    this.all = this.near(0, 0, 0, Infinity)
    // Calls without a work list use a cached list for their patch of space. Values up to `reach`
    // are exact with it; anything further is evaluated again with everything.
    this.patch = (plan.bodyLength ?? plan.size ?? 1) * 0.06
    this.reach = this.patch
    this.cache = new Map()
  }

  chainSegments(c, segs, upto, list) {
    const ts = breaks(c, upto)
    // Slopes of a list at t, measured inside the segment so knots use the correct side.
    const slope = (f, t, toward) => { const e = 1e-5 * Math.sign(toward - t); return (f(t + e) - f(t)) / e }
    const W = t => c.widthAt(t), H = t => c.heightAt(t), least = this.floor[c.id] ?? 0
    const R = t => Math.max(c.radiusAt(t), least / Math.min(W(t), H(t)))
    const round = c.square === 0 && [c.width, c.height].every(v => typeof v === 'number' && v === 1) &&
      ts.every(t => Math.abs(c.widthAt(t) - 1) + Math.abs(c.heightAt(t) - 1) < 1e-4)
    let up = null, prev = -1
    for (let i = 1; i < ts.length; i++) {
      const t0 = ts[i - 1], t1 = ts[i], a = c.point(t0), b = c.point(t1), d = sub(b, a), L2 = dot(d, d)
      if (L2 < 1e-16) continue
      const dir = norm(d), dt = t1 - t0, L = Math.sqrt(L2)
      up = perp(up ?? c.up, dir)
      const side = c.frame((t0 + t1) / 2).side, u = norm(cross(dir, side)), uu = dot(u, up) < 0 ? scale(u, -1) : u
      const cubic = f => [f(t0), f(t1), slope(f, t0, t1) * dt, slope(f, t1, t0) * dt]
      const r = cubic(R), w = cubic(W), h = cubic(H)
      const big = Math.max(r[0], r[1]) * Math.max(1, w[0], w[1], h[0], h[1]) * (1 + 1.5 * Math.max(Math.abs(r[2]), Math.abs(r[3])) / L) * 1.15
      let steep = 0
      for (let k = 0; k <= 8; k++) { const q = t0 + dt * k / 8; steep = Math.max(steep, Math.abs(slope(R, Math.min(q, 1 - 1e-4), 1)) / (L / dt)) }
      const o = segs.length
      list.push(o)
      segs.push(...a, ...d, 1 / L2, L, ...r, ...w, ...h, ...side, ...uu, c.square, c.id, t0, t1, round ? 0 : 1, big, 0.9 * Math.min(1, w[0], w[1], h[0], h[1]) / Math.sqrt(1 + steep * steep), 0, 0, 0, 0, 0, 0, this.blend[c.id], 1 / Math.sqrt(1 + steep * steep), ...side, ...uu, ...side, ...uu, ...r, L, ...r, L)
      if (prev >= 0) {
        const m = norm([segs[prev + 3] / segs[prev + 7] + dir[0], segs[prev + 4] / segs[prev + 7] + dir[1], segs[prev + 5] / segs[prev + 7] + dir[2]])
        for (let k = 0; k < 3; k++) { segs[prev + 36 + k] = m[k]; segs[o + 33 + k] = m[k] }
        const js = norm([0, 1, 2].map(k => segs[prev + 20 + k] + side[k])), ju = perp([0, 1, 2].map(k => segs[prev + 23 + k] + uu[k]), js)
        for (let k = 0; k < 3; k++) { segs[prev + 47 + k] = segs[o + 41 + k] = js[k]; segs[prev + 50 + k] = segs[o + 44 + k] = ju[k] }
        for (let k = 0; k < 5; k++) { segs[prev + 53 + k] = segs[o + 8 + k] ?? 0; segs[o + 58 + k] = segs[prev + 8 + k] }
        segs[prev + 57] = L; segs[o + 62] = segs[prev + 7]
      }
      prev = o
    }
    return list
  }

  // A segment or mass only needs a blend's reach where the flesh it blends with is close.
  reaches() {
    const { S, M, plan } = this, chains = plan.chains
    const value = (q, x, y, z) => {
      let d = this.segsOf[q].length ? tube(S, this.segsOf[q], x, y, z) : 1e9
      for (const o of this.massesOf[q]) d = Math.min(d, prim(M, o, x, y, z))
      return d
    }
    const related = c => [...(chains[c].parent >= 0 ? [[chains[c].parent, this.blend[c]]] : []), ...chains.filter(q => q.parent === c).map(q => [q.id, this.blend[q.id]])]
    for (let c = 0; c < this.n; c++) {
      if (!this.segsOf[c].length) continue
      const rel = related(c).filter(([q]) => this.segsOf[q].length)
      for (const o of this.segsOf[c]) {
        let wide = 0
        for (let k = 0; k <= 4; k++) {
          const u = k / 4, x = S[o] + S[o + 3] * u, y = S[o + 1] + S[o + 4] * u, z = S[o + 2] + S[o + 5] * u, r = S[o + 31]
          for (const [q, b] of rel) if (value(q, x, y, z) - r < b * 1.25) wide = Math.max(wide, b)
          for (const m of this.massesOf[c]) if (prim(M, m, x, y, z) - r < M[m + 13] * 1.25) wide = Math.max(wide, M[m + 13])
        }
        S[o + 39] = wide
      }
      for (const m of this.massesOf[c]) {
        let wide = M[m + 13]
        const r = Math.max(M[m + 12], M[m + 19] || 0, M[m + 20] || 0) * 2, x = M[m], y = M[m + 1], z = M[m + 2]
        for (const [q, b] of rel) if (value(q, x, y, z) - r < b * 1.25) wide = Math.max(wide, b)
        if (tube(S, this.segsOf[c], x, y, z) - r < this.blend[c] * 1.25 && chains[c].parent >= 0) wide = Math.max(wide, this.blend[c])
        M[m + 22] = wide
      }
    }
  }

  /**
   * Primitives that can change the surface within `reach` of a point: the working set for a block of space.
   * Filters `from`, which must have been made for a region that holds this one.
   */
  near(x, y, z, reach, from = this.all) {
    const { S, M, C, blend } = this, groups = [], chains = this.plan.chains
    if (reach === Infinity) {
      for (let c = 0; c < this.n; c++) if (this.segsOf[c].length) groups.push({ c, s: this.segsOf[c], m: this.massesOf[c], k: this.carvesOf[c], kids: [], b: blend[c] })
    } else {
      for (const g of from.groups) {
        const s = [], m = []
        for (const o of g.s) if (axisGap(S, o, x, y, z) < reach + S[o + 39]) s.push(o)
        for (const o of g.m) if (prim(M, o, x, y, z) * 0.8 < reach + M[o + 22]) m.push(o)
        if (!s.length && !m.length) continue
        const k = []
        for (const o of g.k) if (prim(C, o, x, y, z) * 0.8 < reach + C[o + 13]) k.push(o)
        groups.push({ c: g.c, s, m, k, kids: [], b: g.b })
      }
    }
    const slot = new Map()
    groups.forEach((g, i) => slot.set(g.c, i))
    groups.forEach((g, i) => { const p = slot.get(chains[g.c].parent); if (p !== undefined) groups[p].kids.push(i) })
    const glob = reach === Infinity ? this.globalCarves : from.glob.filter(o => prim(C, o, x, y, z) * 0.8 < reach + C[o + 13])
    return { groups, glob, gv: new Float64Array(groups.length), slot }
  }

  /** The cached work list for the patch of space round a point. */
  local(x, y, z) {
    const c = this.patch, i = Math.floor(x / c), j = Math.floor(y / c), k = Math.floor(z / c)
    const key = ((k + 2048) * 4096 + (j + 2048)) * 4096 + (i + 2048)
    let w = this.cache.get(key)
    if (!w) { w = this.near((i + 0.5) * c, (j + 0.5) * c, (k + 0.5) * c, c * 0.87 + this.reach); this.cache.set(key, w) }
    return w
  }

  /** Signed distance, negative inside. `work` comes from near(); without one, a cached list for the place is used. */
  eval(x, y, z, work) {
    if (work) return this.value(x, y, z, work)
    const d = this.value(x, y, z, this.local(x, y, z))
    return d < this.reach * 0.5 ? d : this.value(x, y, z, this.all)
  }

  value(x, y, z, work) {
    const { S, M, C, self } = this, G = work.groups, gv = work.gv
    let best = 1e9
    for (let w = G.length - 1; w >= 0; w--) {
      const g = G[w], m = g.m, k = g.k, kids = g.kids
      let d = g.s.length ? tube(S, g.s, x, y, z) : 1e9
      for (let i = 0; i < m.length; i++) { const o = m[i]; d = smin(d, prim(M, o, x, y, z), M[o + 13]) }
      for (let i = 0; i < k.length; i++) d = cut(C, k[i], d, x, y, z)
      self[g.c] = d
      let v = d
      // children come later in the list, so they are done
      for (let i = 0; i < kids.length; i++) { const q = kids[i], e = smin(d, gv[q], G[q].b); if (e < v) v = e }
      gv[w] = v
      if (v < best) best = v
    }
    // Sibling limbs that touch away from their parent are kept a slit apart, so they move freely and
    // never fuse into a loop. Inside the parent's own flesh nothing is cut.
    if (this.slit > 0 && best < this.slit) {
      const gap = this.slit, limb = this.limb, par = this.parentOf
      for (let i = 0; i < G.length; i++) {
        const A = G[i].c
        if (!limb[A]) continue
        for (let j = i + 1; j < G.length; j++) {
          const B = G[j].c
          if (!limb[B] || par[A] !== par[B]) continue
          const a = gv[i], b = gv[j]
          if (a > gap || b > gap) continue
          let cutAt = gap - Math.abs(a - b)
          // Only clear of the parent and of the limbs' blends into it, so the body itself is never notched.
          const p = work.slot?.get(par[A]), clear = p === undefined ? Infinity : self[par[A]] - Math.max(G[i].b, G[j].b) - gap
          if (clear < cutAt) cutAt = clear
          if (cutAt > best) best = cutAt
        }
      }
    }
    const glob = work.glob
    for (let i = 0; i < glob.length; i++) best = cut(C, glob[i], best, x, y, z)
    return best
  }

  /** Unit gradient by a tetrahedral stencil. Also sets out.value (the mean of the four samples) and out.slope. */
  normal(x, y, z, e, work, out = [0, 0, 0]) {
    if (!work) { work = this.local(x, y, z); if (Math.abs(this.value(x, y, z, work)) > this.reach * 0.4) work = this.all }
    const a = this.eval(x + e, y - e, z - e, work), b = this.eval(x - e, y - e, z + e, work)
    const c = this.eval(x - e, y + e, z - e, work), d = this.eval(x + e, y + e, z + e, work)
    const nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l
    out.slope = l / (4 * e)
    out.value = (a + b + c + d) / 4
    return out
  }

  /** Which chain owns a point and where along and round it the point lies. fresh = false reuses the last eval nearby. */
  locate(x, y, z, work, fresh = true) {
    if (!work) { work = this.local(x, y, z); if (this.value(x, y, z, work) > this.reach * 0.5) work = this.all; fresh = true }
    if (fresh) this.value(x, y, z, work)
    const G = work.groups, chains = this.plan.chains
    let a = -1, da = 1e9
    for (const g of G) if (this.self[g.c] < da) { da = this.self[g.c]; a = g.c }
    let b = -1, db = 1e9
    if (a >= 0) for (const g of G) if (g.c !== a && this.self[g.c] < db && (chains[g.c].parent === a || chains[a].parent === g.c)) { db = this.self[g.c]; b = g.c }
    // The work list holds the segments near here, which is all along() needs, unless the chain is cut short.
    const own = c => { const g = G.find(g => g.c === c); return g && g.s.length && this.upto[c] === 1 ? g.s : undefined }
    return { a, da, b, db, A: a >= 0 ? this.along(a, x, y, z, own(a)) : null, B: b >= 0 ? this.along(b, x, y, z, own(b)) : null }
  }

  /** Parameter t and angle theta of a point on one chain, and `over`, metres past its base (negative) or tip. */
  along(c, x, y, z, list = this.alongOf[c]) {
    const S = this.S
    if (!list.length) return { t: 0, theta: 0 }
    // The nearest point of the centre line, as a bone sees it: on a steep taper the segment whose
    // surface wins can lie far up the chain, which would tear the skin weights apart.
    let o = list[0], u = 0, best = Infinity
    for (let i = 0; i < list.length; i++) {
      const s = list[i], px = x - S[s], py = y - S[s + 1], pz = z - S[s + 2], dx = S[s + 3], dy = S[s + 4], dz = S[s + 5]
      let v = (px * dx + py * dy + pz * dz) * S[s + 6]
      v = v < 0 ? 0 : v > 1 ? 1 : v
      const qx = px - dx * v, qy = py - dy * v, qz = pz - dz * v, q2 = qx * qx + qy * qy + qz * qz
      if (q2 < best) { best = q2; o = s; u = v }
    }
    const px = x - S[o] - S[o + 3] * u, py = y - S[o + 1] - S[o + 4] * u, pz = z - S[o + 2] - S[o + 5] * u
    const a = px * S[o + 20] + py * S[o + 21] + pz * S[o + 22], b = px * S[o + 23] + py * S[o + 24] + pz * S[o + 25]
    // How far past the chain's base or tip the point lies, along the axis there.
    let over = 0
    if ((u === 0 && S[o + 33] + S[o + 34] + S[o + 35] === 0) || (u === 1 && S[o + 36] + S[o + 37] + S[o + 38] === 0)) over = (px * S[o + 3] + py * S[o + 4] + pz * S[o + 5]) / S[o + 7]
    return { t: S[o + 28] + (S[o + 29] - S[o + 28]) * u, theta: Math.atan2(a, b), over }
  }

  /** March from the centre line outwards to the finished surface. */
  surface(chain, t, theta) {
    const f = chain.frame(t), c = Math.cos(theta), s = Math.sin(theta)
    const d = norm([0, 1, 2].map(k => f.up[k] * c * chain.heightAt(t) + f.side[k] * s * chain.widthAt(t)))
    const R = chain.radiusAt(t), joint = chain.boneAt(t)
    if (t > this.upto[chain.id] + 1e-6) {
      const pos = chain.skin(t, theta), along = perp(f.dir, d)
      return { pos, normal: d, along, side: cross(d, along), joint }
    }
    let r = 0, inner = 0
    const p = k => [f.pos[0] + d[0] * k, f.pos[1] + d[1] * k, f.pos[2] + d[2] * k]
    const work = this.near(f.pos[0], f.pos[1], f.pos[2], R * Math.max(2, chain.widthAt(t), chain.heightAt(t)) * 2 + this.kmax)
    for (let i = 0; i < 48; i++) {
      const q = p(r), e = this.eval(q[0], q[1], q[2], work)
      if (e > 0) break
      inner = r; r += Math.max(-e * 0.6, R * 0.02)
    }
    for (let i = 0; i < 12; i++) { const m = (inner + r) / 2, q = p(m); if (this.eval(q[0], q[1], q[2], work) > 0) r = m; else inner = m }
    const pos = p(r), normal = this.normal(pos[0], pos[1], pos[2], R * 0.04, work)
    const along = perp(f.dir, normal)
    return { pos, normal: [normal[0], normal[1], normal[2]], along, side: cross(normal, along), joint }
  }
  carveAt(i, x, y, z) { return prim(this.C, i * MASS, x, y, z) }
}
