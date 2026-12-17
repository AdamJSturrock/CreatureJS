// Surface nets on a graded rectilinear grid. Cells are fine across the head
// and feet and coarse across the trunk, yet the result is one watertight mesh.
// The field is only sampled near the surface: space is culled in blocks, down
// to leaves of 4 cells, and each block hands its children a shorter list of the
// primitives that can reach it.

import { clamp, smooth, norm, sub, perp, cross, dot } from '../core/math.js'
import { SLOT } from './sink.js'
import { Charts } from './chart.js'

const LEAF = 2, TOP = 32

/** Local grid spacing along axis k at coordinate x, for base cell h. Spacing shrinks inside focus intervals. */
function spacing(h, focus, k, x) {
  let s = h
  for (const f of focus) {
    const d = Math.abs(x - f.at[k]) - f.radius
    s = Math.min(s, h * (1 / f.detail + (1 - 1 / f.detail) * smooth(d / (f.radius * 0.8 + h * 4))))
  }
  return s
}

/** The coarsest grid spacing at point p, for base cell h. */
export const cellAt = (plan, h, p) => Math.max(spacing(h, plan.focuses, 0, p[0]), spacing(h, plan.focuses, 1, p[1]), spacing(h, plan.focuses, 2, p[2]))

/** Grid lines along one axis. */
function axis(lo, hi, h, focus, k) {
  const lines = [lo]
  let x = lo
  while (x < hi && lines.length < 2048) { x += spacing(h, focus, k, x + spacing(h, focus, k, x) * 0.5); lines.push(x) }
  return new Float64Array(lines)
}

/** Rough area of the field flesh, from the chains alone. Only a first guess for the cell size. */
export function fleshArea(plan, upto = null) {
  let area = 0
  for (const c of plan.chains) if (c.build === 'field') {
    const end = upto?.[c.id] ?? 1
    for (let i = 0; i < 12; i++) {
      const t0 = i / 12 * end, t1 = (i + 1) / 12 * end, a = c.point(t0), b = c.point(t1), t = (t0 + t1) / 2
      area += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 2 * Math.PI * c.radiusAt(t) * (c.widthAt(t) + c.heightAt(t)) / 2
    }
  }
  for (const m of plan.masses) if (!m.shape || m.shape === 'ellipsoid') area += 4 * Math.PI * ((m.r[0] * m.r[1]) ** 1.6 / 3 + (m.r[0] * m.r[2]) ** 1.6 / 3 + (m.r[1] * m.r[2]) ** 1.6 / 3) ** (1 / 1.6) * 0.35
  return area
}

/** Bounds of the field flesh. */
function fleshBounds(plan, field) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  const grow = (p, r) => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k] - r); hi[k] = Math.max(hi[k], p[k] + r) } }
  for (const c of plan.chains) if (field.segsOf[c.id].length) {
    const end = field.upto[c.id]
    for (let i = 0; i <= 24; i++) { const t = i / 24 * end; grow(c.point(t), c.radiusAt(t) * Math.max(1, c.widthAt(t), c.heightAt(t))) }
  }
  for (const m of plan.masses) if (field.segsOf[m.chain].length) { grow(m.c, Math.max(...m.r) * (m.shape === 'box' ? 1.75 : 1)); if (m.to) grow(m.to, Math.max(...m.r)) }
  return { lo, hi }
}

/**
 * Sample the field on a rectilinear grid, finely only near the surface.
 * Returns D (values, exact near the surface, sign-correct elsewhere) and the live leaves with their working sets.
 */
function sampleGrid(field, X, Y, Z, band, wide = 0, keep = 0) {
  const nx = X.length, ny = Y.length, nz = Z.length, D = new Float32Array(nx * ny * nz)
  const lx = Math.ceil(nx / LEAF), ly = Math.ceil(ny / LEAF), lz = Math.ceil(nz / LEAF)
  const leaves = new Array(lx * ly * lz).fill(null), live = []
  let evals = 0
  const at = (i, j, k) => (k * ny + j) * nx + i
  const fill = (i0, j0, k0, size, v) => {
    for (let k = k0; k < Math.min(nz, k0 + size); k++) for (let j = j0; j < Math.min(ny, j0 + size); j++) D.fill(v, at(i0, j, k), at(Math.min(nx, i0 + size) - 1, j, k) + 1)
  }
  const box = (i0, j0, k0, size) => {
    const i1 = Math.min(nx - 1, i0 + size), j1 = Math.min(ny - 1, j0 + size), k1 = Math.min(nz - 1, k0 + size)
    const cx = (X[i0] + X[i1]) / 2, cy = (Y[j0] + Y[j1]) / 2, cz = (Z[k0] + Z[k1]) / 2
    return { cx, cy, cz, r: Math.hypot(X[i1] - X[i0], Y[j1] - Y[j0], Z[k1] - Z[k0]) / 2 }
  }
  const leaf = (i0, j0, k0, work, top) => {
    for (let k = k0; k < Math.min(nz, k0 + LEAF); k++) for (let j = j0; j < Math.min(ny, j0 + LEAF); j++) {
      let o = at(i0, j, k)
      const y = Y[j], z = Z[k]
      for (let i = i0; i < Math.min(nx, i0 + LEAF); i++) D[o++] = field.eval(X[i], y, z, work)
    }
    evals += LEAF ** 3
    const id = ((k0 / LEAF) * ly + j0 / LEAF) * lx + i0 / LEAF
    leaves[id] = { i0, j0, k0, work, top }
    live.push(id)
  }
  const visit = (i0, j0, k0, size, parent, top) => {
    const { cx, cy, cz, r } = box(i0, j0, k0, size)
    const d = parent.groups.length ? field.eval(cx, cy, cz, parent) : 1e9
    evals++
    // Tight on purpose: a leaf the surface reaches after all is woken when the cells are extracted.
    if (Math.abs(d) > r * 1.25 + keep) return fill(i0, j0, k0, size, d > 0 ? Math.max(d - r, band * 0.1) : Math.min(d + r, -band * 0.1))
    const work = field.near(cx, cy, cz, r + band + (size === TOP ? wide : 0), parent)
    if (size === TOP) top = work
    if (size === LEAF) return leaf(i0, j0, k0, work, top)
    const s = size / 2
    for (let k = k0; k < Math.min(nz, k0 + size); k += s) for (let j = j0; j < Math.min(ny, j0 + size); j += s) for (let i = i0; i < Math.min(nx, i0 + size); i += s) visit(i, j, k, s, work, top)
  }
  for (let k = 0; k < nz; k += TOP) for (let j = 0; j < ny; j += TOP) for (let i = 0; i < nx; i += TOP) visit(i, j, k, TOP, field.all, null)
  /** Evaluate a culled leaf after all, when the surface turned out to reach it. */
  const wake = id => {
    if (leaves[id]) return false
    const i0 = id % lx * LEAF, j0 = Math.floor(id / lx) % ly * LEAF, k0 = Math.floor(id / (lx * ly)) * LEAF
    const { cx, cy, cz, r } = box(i0, j0, k0, LEAF)
    const top = field.near(cx, cy, cz, r + band + wide)
    leaf(i0, j0, k0, field.near(cx, cy, cz, r + band, top), top)
    return true
  }
  return { D, X, Y, Z, nx, ny, nz, lx, ly, leaves, live, wake, get evals() { return evals } }
}

/**
 * The base cell size that gives about `triangles` flesh triangles, counting focus regions.
 * Measured on a coarse grid: each grid edge crossing the surface stands for a patch whose
 * fine cell count is known from the local spacing.
 */
export function cellSize(plan, field, triangles) {
  const { lo, hi } = fleshBounds(plan, field)
  if (lo[0] > hi[0]) return { h: 0 }
  const area = fleshArea(plan, field.upto)
  let h = Math.sqrt(3 * area / triangles)
  // The coarse grid is kept exact out to the occlusion reach, so the mesher can read occlusion from it.
  const H = h * 2.5, pad = H * 1.5 + aoReach(area, h) * 1.6
  const L = [0, 1, 2].map(k => { const n = Math.ceil((hi[k] - lo[k] + 2 * pad) / H); return Float64Array.from({ length: n + 1 }, (_, i) => lo[k] - pad + i * H) })
  const g = sampleGrid(field, L[0], L[1], L[2], H * 1.5, 0, aoReach(area, h) * 1.2)
  const { D, nx, ny } = g, crossings = [[], [], []]
  for (const id of g.live) {
    const { i0, j0, k0 } = g.leaves[id]
    for (let k = k0; k < Math.min(L[2].length, k0 + LEAF); k++) for (let j = j0; j < Math.min(ny, j0 + LEAF); j++) for (let i = i0; i < Math.min(nx, i0 + LEAF); i++) {
      const o = (k * ny + j) * nx + i, a = D[o], p = [L[0][i], L[1][j], L[2][k]]
      const step = [1, nx, nx * ny], n = [nx, ny, L[2].length], idx = [i, j, k]
      for (let e = 0; e < 3; e++) {
        if (idx[e] + 1 >= n[e]) continue
        const b = D[o + step[e]]
        if ((a < 0) === (b < 0)) continue
        const q = p.slice(); q[e] += H * clamp(a / (a - b))
        crossings[e].push(q)
      }
    }
  }
  // T(h) = 2 * sum over crossings of H^2 / (s_a s_b), s the fine spacing across the crossing edge.
  for (let it = 0; it < 3; it++) {
    let sum = 0
    for (let e = 0; e < 3; e++) {
      const a = (e + 1) % 3, b = (e + 2) % 3
      for (const q of crossings[e]) sum += h * h / (spacing(h, plan.focuses, a, q[a]) * spacing(h, plan.focuses, b, q[b]))
    }
    if (!sum) break
    h *= Math.sqrt(2 * H * H / (h * h) * sum / triangles)
  }
  return { h, evals: g.evals, grid: g }
}

const aoReach = (area, h) => Math.sqrt(area) * 0.035 + h

/** Trilinear value of a uniform sampled grid, far outside it. */
export function lookup(g, x, y, z) {
  const { X, Y, Z, D, nx, ny, nz } = g, H = X[1] - X[0]
  const fx = (x - X[0]) / H, fy = (y - Y[0]) / H, fz = (z - Z[0]) / H
  if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 1e3
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k
  const o = (k * ny + j) * nx + i, a = nx, b = nx * ny
  const c00 = D[o] + (D[o + 1] - D[o]) * u, c10 = D[o + a] + (D[o + a + 1] - D[o + a]) * u
  const c01 = D[o + b] + (D[o + b + 1] - D[o + b]) * u, c11 = D[o + b + a] + (D[o + b + a + 1] - D[o + b + a]) * u
  const c0 = c00 + (c10 - c00) * v, c1 = c01 + (c11 - c01) * v
  return c0 + (c1 - c0) * w
}

// Per chain, per joint: how far bending spreads round that joint, as a share of the bones beside it.
// Thick limbs bend over about their radius, so a pillar leg's knee is not a crease between two drums.
const REACH = new WeakMap()
function blendReach(plan, c) {
  let r = REACH.get(c)
  if (r) return r
  r = c.joints.map((id, j) => {
    const p = plan.joints[id].pos, prev = j > 0 ? plan.joints[c.joints[j - 1]].pos : null, next = j < c.joints.length - 1 ? plan.joints[c.joints[j + 1]].pos : null
    const len = Math.min(prev ? Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) : Infinity, next ? Math.hypot(p[0] - next[0], p[1] - next[1], p[2] - next[2]) : Infinity)
    const thick = c.radiusAt(c.jt[j]) * Math.min(c.widthAt(c.jt[j]), c.heightAt(c.jt[j]))
    return Math.min(0.5, Math.max(c.soft * 0.5, Number.isFinite(len) ? 0.7 * thick / len : 0))
  })
  REACH.set(c, r)
  return r
}

/**
 * Skin weights from where a point lies on its chain and the neighbouring chain, or from
 * loc.mixes = [[chain, t, share], ...] when several chains share the point.
 */
export function weigh(plan, loc, out = { joints: [], weights: [] }) {
  const J = out.joints, W = out.weights
  J.length = W.length = 0
  const push = (j, w) => { if (w < 1e-4 || j < 0) return; const i = J.indexOf(j); if (i < 0) { J.push(j); W.push(w) } else W[i] += w }
  const chain = (id, t, w) => {
    const c = plan.chains[id], n = c.joints.length - 1, reach = blendReach(plan, c)
    let j = 0
    while (j < n - 1 && t >= c.jt[j + 1]) j++
    const a = c.jt[j], b = c.jt[j + 1], f = (t - a) / (b - a)
    // Bending spreads over the joint's own reach: a share of the bone, or most of the limb's radius on a thick limb.
    const sb = Math.max(0.02, reach[j]), sa = Math.max(0.02, reach[j + 1])
    const before = j > 0 ? 0.5 * (1 - smooth(f / sb)) : 0, after = j < n - 1 ? 0.5 * (1 - smooth((1 - f) / sa)) : 0
    push(c.joints[j], w * (1 - before - after)); push(c.joints[Math.max(0, j - 1)], w * before); push(c.joints[Math.min(n - 1, j + 1)], w * after)
  }
  if (loc.mixes) for (const [c, t, w] of loc.mixes) chain(c, t, w)
  else {
    const mixB = loc.mix
    chain(loc.a, loc.A.t, 1 - mixB)
    if (mixB > 0) chain(loc.b, loc.B.t, mixB)
  }
  while (J.length > 4) { let k = 0; for (let i = 1; i < W.length; i++) if (W[i] < W[k]) k = i; J.splice(k, 1); W.splice(k, 1) }
  let s = 0
  for (const w of W) s += w
  for (let i = 0; i < W.length; i++) W[i] /= s
  return out
}

/**
 * Shares of the chains round a located point, for skinning: its own chain, its parent and its
 * nearest child, each up to half where their flesh meets. Where it meets another chain near their
 * roots (a leg and the neck, two thighs) the shared parent takes the seam, so it moves with the bone
 * both hang from; further out (an arm lying on the head) the touching skin is shared half and half.
 * Reads field.self as left by the last evaluation at the point.
 */
export function skinMix(plan, field, loc, x, y, z, work) {
  const a = loc.a, A = plan.chains[a], p = A.parent, self = field.self
  const k = c => { const ch = plan.chains[c], t = c === a ? loc.A.t : 0; return Math.max(ch.blend, ch.radiusAt(clamp(t)) * 2.0) }
  const share = (d, kk) => 0.5 * (1 - smooth((d - loc.da) / kk))
  // Every child near the point takes its own share, so skin between two limbs (the chest between the
  // forelegs) mixes both evenly instead of jumping from one to the other at the midline.
  let mp = 0, ms = 0, mc = 0, sib = -1, mo = 0
  const kids = [], touch = []
  for (const g of work.groups) {
    const c = g.c
    if (c === a) continue
    if (c === p) mp = Math.max(mp, share(self[c], k(a)))
    else if (plan.chains[c].parent === a) { const m = share(self[c], k(c)); if (m > 1e-3) kids.push([c, m]) }
    else if (plan.chains[a].parent !== c) { const m = 1 - smooth((self[c] - loc.da) / k(a)); if (m > 1e-3) touch.push([c, m]); if (m > ms) { ms = m; sib = c } }
  }
  if (p < 0) mp = 0
  // A limb shares with its parent only round its root, and a child only near its own root: further
  // out, a short thick leg would otherwise follow the trunk and swell like a balloon when it bends.
  if (mp > 0 || ms > 0) {
    const f = 1 - smooth(loc.A.t * chainLength(A) / (rootRadius(A) * 2.5))
    mp *= f
    // Where another chain touches this one: near the roots the shared parent takes the seam; further
    // out the two parts move apart, so the touching skin is shared half and half and stretches evenly.
    mo = ms * (1 - f) * 0.5
    ms = p >= 0 && plan.chains[sib]?.parent === p ? ms * f : 0
  }
  for (const kid of kids) {
    const C = plan.chains[kid[0]], tc = field.along(kid[0], x, y, z, work.groups.find(g => g.c === kid[0])?.s).t
    kid[1] *= 1 - smooth(tc * chainLength(C) / (rootRadius(C) * 2.5)); kid.push(tc)
  }
  mc = kids.reduce((s, x) => s + x[1], 0)
  if (mc > 0.5) { for (const kid of kids) kid[1] *= 0.5 / mc; mc = 0.5 }
  if (mp + mc > 0.75) { const f = 0.75 / (mp + mc); mp *= f; mc *= f; for (const kid of kids) kid[1] *= f }
  // On a seam with a sibling both sides belong wholly to the parent, so they move as one.
  if (ms > mp) { mp = ms; if (mc > 1 - mp) { const f = (1 - mp) / mc; mc *= f; for (const kid of kids) kid[1] *= f } }
  if (mp + mc + mo > 1) mo = Math.max(0, 1 - mp - mc)
  const mixes = [[a, loc.A.t, Math.max(0, 1 - mp - mc - mo)]]
  // The touching skin's share goes to every chain it touches, by closeness, so it never jumps between them.
  const tsum = touch.reduce((s, x) => s + x[1], 0)
  if (mo > 1e-3) for (const [c, m] of touch) { const w = mo * m / tsum; if (w > 1e-3) mixes.push([c, field.along(c, x, y, z, work.groups.find(g => g.c === c)?.s).t, w]) }
  if (mp > 1e-3) mixes.push([p, field.along(p, x, y, z, work.groups.find(g => g.c === p)?.s).t, mp])
  for (const [c, w, tc] of kids) if (w > 1e-3) mixes.push([c, tc, w])
  return mixes
}

const LENGTH = new WeakMap()
function chainLength(c) {
  let L = LENGTH.get(c)
  if (L === undefined) { L = 0; let p = c.point(0); for (let i = 1; i <= 16; i++) { const q = c.point(i / 16); L += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q } LENGTH.set(c, L) }
  return L
}
const rootRadius = c => c.radiusAt(0) * Math.max(c.widthAt(0), c.heightAt(0))

/** Share of the neighbouring chain at a located point, 0 to 0.5. Wider than the visible blend so shoulders roll. */
export function chainMix(plan, loc) {
  if (loc.b < 0) return 0
  const limb = plan.chains[loc.a].parent === loc.b ? loc.a : loc.b, c = plan.chains[limb]
  const t = limb === loc.a ? loc.A.t : loc.B.t
  const k = Math.max(c.blend, c.radiusAt(clamp(t)) * 0.8)
  return 0.5 * (1 - smooth((loc.db - loc.da) / k))
}

/**
 * Mesh the field flesh of `plan` into `sink`.
 * h is the base cell size (see cellSize). relax smooths the vertex spacing.
 */
export function meshField(plan, field, sink, { h, coarse, relax = 1, triangles = 12000, charts = new Charts(plan) } = {}) {
  const T0 = performance.now(), time = {}
  if (!h) ({ h, grid: coarse } = cellSize(plan, field, triangles))
  if (!h) return { h: 0, vertices: 0 }
  const { lo, hi } = fleshBounds(plan, field)
  const area = fleshArea(plan, field.upto), reach = aoReach(area, h)
  const pad = h * 2.5 + field.kmax * 0.25
  const [X, Y, Z] = [0, 1, 2].map(k => axis(lo[k] - pad, hi[k] + pad, h, plan.focuses, k))
  const nx = X.length, ny = Y.length, nz = Z.length
  if (nx * ny * nz > 3e7) throw new RangeError(`Grid too large: ${nx}x${ny}x${nz}`)
  const g = sampleGrid(field, X, Y, Z, h * 1.5, coarse ? 0 : reach * 2.2), D = g.D
  time.sample = performance.now() - T0

  // One vertex per crossing cell, at the mean of its edge crossings. Leaves that the surface
  // reaches after all are evaluated, and they and their neighbours extracted again.
  const off = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], d = new Float64Array(8)
  const found = new Map(), byLeaf = new Map()
  const leafOf = (i, j, k) => (Math.floor(k / LEAF) * g.ly + Math.floor(j / LEAF)) * g.lx + Math.floor(i / LEAF)
  const extract = id => {
    for (const o of byLeaf.get(id) ?? []) found.delete(o)
    const L = g.leaves[id], mine = []
    if (!L) return mine
    const { i0, j0, k0 } = L
    for (let k = k0; k < Math.min(nz - 1, k0 + LEAF); k++) for (let j = j0; j < Math.min(ny - 1, j0 + LEAF); j++) for (let i = i0; i < Math.min(nx - 1, i0 + LEAF); i++) {
      const o = (k * ny + j) * nx + i
      let mask = 0
      for (let q = 0; q < 8; q++) { d[q] = D[o + off[q]]; if (d[q] < 0) mask |= 1 << q }
      if (!mask || mask === 255) continue
      let x = 0, y = 0, z = 0, n = 0
      for (const [a, b] of E) {
        if ((d[a] < 0) === (d[b] < 0)) continue
        const t = clamp(d[a] / (d[a] - d[b]), 0.02, 0.98)
        x += (a & 1) + ((b & 1) - (a & 1)) * t
        y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t
        z += (a >> 2) + ((b >> 2) - (a >> 2)) * t
        n++
      }
      found.set(o, { o, i, j, k, id, p: [X[i] + (X[i + 1] - X[i]) * x / n, Y[j] + (Y[j + 1] - Y[j]) * y / n, Z[k] + (Z[k + 1] - Z[k]) * z / n] })
      mine.push(o)
    }
    byLeaf.set(id, mine)
    return mine
  }
  let check = []
  for (const id of g.live) check.push(...extract(id))
  // Every crossing edge needs its four cells. Wake the leaves that are missing one, until none are.
  for (let pass = 0; check.length && pass < 400; pass++) {
    const woke = new Set()
    const need = (i, j, k) => { if (i >= 0 && j >= 0 && k >= 0 && !found.has((k * ny + j) * nx + i)) { const id = leafOf(i, j, k); if (g.wake(id)) woke.add(id) } }
    for (const o of check) {
      const c = found.get(o)
      if (!c) continue
      const { i, j, k } = c, s0 = D[o] < 0
      if ((D[o + 1] < 0) !== s0) { need(i, j - 1, k - 1); need(i, j, k - 1); need(i, j - 1, k) }
      if ((D[o + nx] < 0) !== s0) { need(i - 1, j, k - 1); need(i, j, k - 1); need(i - 1, j, k) }
      if ((D[o + nx * ny] < 0) !== s0) { need(i - 1, j - 1, k); need(i, j - 1, k); need(i - 1, j, k) }
    }
    check = []
    const again = new Set()
    for (const id of woke) {
      const i = id % g.lx, j = Math.floor(id / g.lx) % g.ly, k = Math.floor(id / (g.lx * g.ly))
      for (let c = 0; c < 8; c++) { const a = i - (c & 1), b = j - (c >> 1 & 1), e = k - (c >> 2); if (a >= 0 && b >= 0 && e >= 0) again.add((e * g.ly + b) * g.lx + a) }
    }
    for (const id of again) check.push(...extract(id))
  }
  const cells = [...found.values()], VI = new Int32Array(nx * ny * nz).fill(-1), P = []
  cells.forEach((c, v) => { VI[c.o] = v; P.push(c.p[0], c.p[1], c.p[2]) })
  const quads = []
  const face = (a, b, c, e, flip) => {
    if (a < 0 || b < 0 || c < 0 || e < 0) return
    if (flip) quads.push(a, b, c, e); else quads.push(a, e, c, b)
  }
  for (const c of cells) {
    const { o, i, j, k } = c, s0 = D[o] < 0
    // For each axis, the four cells round the edge leaving this corner.
    if (j && k && (D[o + 1] < 0) !== s0) face(VI[o - nx - nx * ny], VI[o - nx * ny], VI[o], VI[o - nx], s0)
    if (i && k && (D[o + nx] < 0) !== s0) face(VI[o - 1 - nx * ny], VI[o - 1], VI[o], VI[o - nx * ny], s0)
    if (i && j && (D[o + nx * ny] < 0) !== s0) face(VI[o - 1 - nx], VI[o - nx], VI[o], VI[o - 1], s0)
  }
  time.extract = performance.now() - T0 - time.sample

  // Slide vertices on to the surface, even out their spacing, and slide again.
  const n = cells.length, N = new Float64Array(n * 3), P0 = Float64Array.from(P), grad = [0, 0, 0], eps = h * 0.15
  const project = v => {
    const work = g.leaves[cells[v].id].work, o = v * 3
    field.normal(P[o], P[o + 1], P[o + 2], eps, work, grad)
    const m = clamp(grad.value / Math.max(0.35, grad.slope), -h, h)
    P[o] -= grad[0] * m; P[o + 1] -= grad[1] * m; P[o + 2] -= grad[2] * m
    N[o] = grad[0]; N[o + 1] = grad[1]; N[o + 2] = grad[2]
  }
  // First step: direction from the cell's corners, one evaluation.
  for (let v = 0; v < n; v++) {
    const { o: c, i, j, k, id } = cells[v], o = v * 3
    for (let q = 0; q < 8; q++) d[q] = D[c + off[q]]
    let gx = (d[1] - d[0] + d[3] - d[2] + d[5] - d[4] + d[7] - d[6]) / (4 * (X[i + 1] - X[i]))
    let gy = (d[2] - d[0] + d[3] - d[1] + d[6] - d[4] + d[7] - d[5]) / (4 * (Y[j + 1] - Y[j]))
    let gz = (d[4] - d[0] + d[5] - d[1] + d[6] - d[2] + d[7] - d[3]) / (4 * (Z[k + 1] - Z[k]))
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
    gx /= l; gy /= l; gz /= l
    // The value at the vertex from the cell's corners: the first step needs no evaluation.
    const fx = (P[o] - X[i]) / (X[i + 1] - X[i]), fy = (P[o + 1] - Y[j]) / (Y[j + 1] - Y[j]), fz = (P[o + 2] - Z[k]) / (Z[k + 1] - Z[k])
    const c00 = d[0] + (d[1] - d[0]) * fx, c10 = d[2] + (d[3] - d[2]) * fx, c01 = d[4] + (d[5] - d[4]) * fx, c11 = d[6] + (d[7] - d[6]) * fx
    const val = (c00 + (c10 - c00) * fy) * (1 - fz) + (c01 + (c11 - c01) * fy) * fz
    const m = clamp(val / Math.max(0.35, l), -h, h)
    P[o] -= gx * m; P[o + 1] -= gy * m; P[o + 2] -= gz * m
    N[o] = gx; N[o + 1] = gy; N[o + 2] = gz
  }
  const nbr = neighbours(n, quads)
  for (let r = 0; r < relax; r++) {
    const S = new Float64Array(n * 3)
    for (let v = 0; v < n; v++) {
      const o = v * 3, a = nbr.start[v], b = nbr.start[v + 1]
      if (a === b) continue
      let x = 0, y = 0, z = 0
      for (let q = a; q < b; q++) { const u = nbr.list[q] * 3; x += P[u]; y += P[u + 1]; z += P[u + 2] }
      const dx = x / (b - a) - P[o], dy = y / (b - a) - P[o + 1], dz = z / (b - a) - P[o + 2]
      const u = dx * N[o] + dy * N[o + 1] + dz * N[o + 2]
      S[o] = (dx - N[o] * u) * 0.5; S[o + 1] = (dy - N[o + 1] * u) * 0.5; S[o + 2] = (dz - N[o + 2] * u) * 0.5
    }
    for (let i = 0; i < n * 3; i++) P[i] += S[i]
  }
  const locs = new Array(n)
  for (let v = 0; v < n; v++) {
    project(v)
    const o = v * 3
    const work = g.leaves[cells[v].id].work
    locs[v] = field.locate(P[o], P[o + 1], P[o + 2], work, false)
    if (locs[v].a >= 0) locs[v].mixes = skinMix(plan, field, locs[v], P[o], P[o + 1], P[o + 2], work)
  }
  time.project = performance.now() - T0 - time.sample - time.extract

  // Mean curvature from the normals of neighbours, scaled to the body.
  const curve = new Float64Array(n), scaleK = Math.sqrt(area) * 0.02
  for (let v = 0; v < n; v++) {
    const o = v * 3, a = nbr.start[v], b = nbr.start[v + 1]
    let s = 0
    for (let q = a; q < b; q++) {
      const u = nbr.list[q] * 3, dx = P[u] - P[o], dy = P[u + 1] - P[o + 1], dz = P[u + 2] - P[o + 2]
      s += ((N[u] - N[o]) * dx + (N[u + 1] - N[o + 1]) * dy + (N[u + 2] - N[o + 2]) * dz) / Math.max(1e-12, dx * dx + dy * dy + dz * dz)
    }
    curve[v] = b > a ? s / (b - a) : 0
  }

  // Occlusion and thickness come from the field round each vertex.
  const base = sink.count, skin = { joints: [], weights: [] }, wide = new Map()
  const wideOf = id => {
    let w = wide.get(id)
    if (!w) {
      const L = g.leaves[id], i1 = Math.min(nx - 1, L.i0 + LEAF), j1 = Math.min(ny - 1, L.j0 + LEAF), k1 = Math.min(nz - 1, L.k0 + LEAF)
      const r = Math.hypot(X[i1] - X[L.i0], Y[j1] - Y[L.j0], Z[k1] - Z[L.k0]) / 2
      w = field.near((X[L.i0] + X[i1]) / 2, (Y[L.j0] + Y[j1]) / 2, (Z[L.k0] + Z[k1]) / 2, r + h * 2 + reach * 2.2, L.top)
      wide.set(id, w)
    }
    return w
  }
  // Quads to triangles along the shorter diagonal, then split vertices where two sheets of skin meet.
  const tris = []
  for (let q = 0; q < quads.length; q += 4) {
    const a = quads[q], b = quads[q + 1], c = quads[q + 2], e = quads[q + 3]
    const q2 = (u, v) => (P[u * 3] - P[v * 3]) ** 2 + (P[u * 3 + 1] - P[v * 3 + 1]) ** 2 + (P[u * 3 + 2] - P[v * 3 + 2]) ** 2
    if (q2(a, c) <= q2(b, e)) tris.push(a, b, c, a, c, e); else tris.push(a, b, e, b, c, e)
  }
  // Where a coarse grid folds the skin (a mouth smaller than a cell), the field's normal can face
  // against the triangles. There the normal follows the faces round the vertex instead.
  const fold = new Float64Array(n * 3), bad = new Uint8Array(n)
  const flipped = t => {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2]
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx
    return fx * (N[a] + N[b] + N[c]) + fy * (N[a + 1] + N[b + 1] + N[c + 1]) + fz * (N[a + 2] + N[b + 2] + N[c + 2]) < 0
  }
  // Folded triangles first go back to where surface nets put their corners, which rarely folds.
  for (let t = 0; t < tris.length; t += 3) if (flipped(t)) for (let e = 0; e < 3; e++) { const o = tris[t + e] * 3; P[o] = P0[o]; P[o + 1] = P0[o + 1]; P[o + 2] = P0[o + 2] }
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2]
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx
    let m = 0
    for (const o of [a, b, c]) { fold[o] += fx; fold[o + 1] += fy; fold[o + 2] += fz; m += fx * N[o] + fy * N[o + 1] + fz * N[o + 2] }
    if (m < 0) { bad[a / 3] = 1; bad[b / 3] = 1; bad[c / 3] = 1 }
  }
  for (let v = 0; v < n; v++) if (bad[v]) {
    const o = v * 3, l = Math.hypot(fold[o], fold[o + 1], fold[o + 2])
    if (l > 0) { N[o] = fold[o] / l; N[o + 1] = fold[o + 1] / l; N[o + 2] = fold[o + 2] / l }
  }
  const copies = unpinch(tris, n, P), total = n + copies.length, V = []
  // After the split, so a blob that only met the body at one pinched vertex counts as apart.
  const dropped = dropLoose(plan, field, tris, total, copies.length ? [...P, ...copies.flatMap(c => c.p)] : P, h)
  for (let v = 0; v < total; v++) {
    const src = v < n ? v : copies[v - n].of, o = src * 3, a = N[o], b = N[o + 1], c = N[o + 2], id = cells[src].id, work = g.leaves[id].work
    const x = v < n ? P[o] : copies[v - n].p[0], y = v < n ? P[o + 1] : copies[v - n].p[1], z = v < n ? P[o + 2] : copies[v - n].p[2]
    const value = coarse ? (x, y, z) => lookup(coarse, x, y, z) : (x, y, z) => field.eval(x, y, z, wideOf(id))
    let occ = 0
    for (const [s, w] of AO) { const q = reach * s; occ += w * Math.max(0, q - value(x + a * q, y + b * q, z + c * q)) / q }
    const inside = -value(x - a * reach, y - b * reach, z - c * reach)
    const loc = locs[src]
    loc.mix = chainMix(plan, loc)
    let region = 0, rd = h * 0.75
    const near = c => { const i = c / field.stride, q = Math.abs(field.carveAt(i, x, y, z)); if (q < rd && plan.carves[i].region) { rd = q; region = plan.carves[i].region } }
    for (const gr of work.groups) for (const k of gr.k) near(k)
    for (const k of work.glob) near(k)
    weigh(plan, loc, skin)
    const B = loc.b >= 0 ? loc.b : loc.a
    // Skin past a chain's base belongs to its parent's chart: no pole where a neck or limb meets the trunk.
    let mix = B === loc.a ? 0 : loc.mix
    if (B !== loc.a && plan.chains[loc.a].parent === B && loc.A.over < 0) mix = Math.max(mix, smooth(-loc.A.over / (plan.chains[loc.a].radiusAt(0) * 0.6)))
    V.push({ p: [x, y, z], n: [a, b, c], skin: { joints: skin.joints.slice(), weights: skin.weights.slice() }, loc, a: loc.a, b: B, mix, region,
      field: [clamp(1 - occ), clamp(curve[src] * scaleK, -1, 1), clamp(inside / reach), 0], ca: null, cb: null, ch: null })
  }
  // Weights diffuse a few steps over the skin, so no edge jumps from one bone to the next.
  // On a coarse mesh each step reaches further, which is where jumps would be worst.
  smoothWeights(V, n, nbr, 5, plan)
  for (let v = n; v < total; v++) V[v].skin = V[copies[v - n].of].skin

  // Skin charts. Each triangle uses one pair of chains and an unwrapped u, so vertices on chain
  // borders and on the belly seam are repeated with their own chart values.
  const chartOf = (r, c) => {
    if (c === r.a && r.ca) return r.ca
    if (c === r.b && r.cb) return r.cb
    let x = r.ch?.get(c)
    if (!x) {
      const L = c === r.loc.a ? r.loc.A : c === r.loc.b ? r.loc.B : field.along(c, r.p[0], r.p[1], r.p[2])
      x = { t: L.t, theta: L.theta, uv: charts.at(c, L.t, L.theta, L.over ?? 0) }
      if (c === r.a) r.ca = x
      else if (c === r.b) r.cb = x
      else (r.ch ??= new Map()).set(c, x)
    }
    return x
  }
  const share = (r, A, B) => {
    if (A === B) return 0
    const w = c => c === r.a ? 1 - r.mix : c === r.b ? r.mix : 0, wa = w(A), wb = w(B)
    return wa + wb > 0 ? wb / (wa + wb) : 0
  }
  const emit = (r, A, B, sA, sB) => {
    const ca = chartOf(r, A), cb = chartOf(r, B)
    return sink.vert(r.p, r.n, r.skin, {
      chainT: [ca.t, ca.theta, cb.t, cb.theta], info: [A, B, share(r, A, B), r.region], field: r.field,
      chart: [ca.uv[0] + sA, ca.uv[1], cb.uv[0] + sB, cb.uv[1]], flow: charts.flow[A]
    })
  }
  for (const r of V) emit(r, r.a, r.b, 0, 0)
  const extra = new Map(), sh = [[0, 0, 0], [0, 0, 0]]
  // Shifts by whole turns that give three values of u their smallest span: cut the circle at the widest gap.
  const unwrap = (u0, u1, u2, K, out) => {
    const lo = u0 < u1 ? (u0 < u2 ? u0 : u2) : (u1 < u2 ? u1 : u2), hi = u0 > u1 ? (u0 > u2 ? u0 : u2) : (u1 > u2 ? u1 : u2)
    out[0] = out[1] = out[2] = 0
    if (hi - lo <= K * 0.5) return
    const u = [u0, u1, u2]
    let best = Infinity
    for (let s = 0; s < 3; s++) {
      let a = Infinity, b = -Infinity
      for (let e = 0; e < 3; e++) { const x = u[e] - u[s] + (u[e] < u[s] ? K : 0); if (x < a) a = x; if (x > b) b = x }
      if (b - a < best) { best = b - a; for (let e = 0; e < 3; e++) out[e] = u[e] < u[s] ? K : 0 }
    }
    // Keep the triangle near its own corners: shift the set back so its middle is in [-K/2, K/2].
    let a = Infinity, b = -Infinity
    for (let e = 0; e < 3; e++) { const x = u[e] + out[e]; if (x < a) a = x; if (x > b) b = x }
    const back = Math.round((a + b) / 2 / K) * K
    for (let e = 0; e < 3; e++) out[e] -= back
  }
  let repeats = 0
  for (let t = 0; t < tris.length; t += 3) {
    let pivot = tris[t]
    for (let e = 1; e < 3; e++) if (V[tris[t + e]].mix > V[pivot].mix) pivot = tris[t + e]
    const P0 = V[pivot], A = P0.a, B = P0.b, R0 = V[tris[t]], R1 = V[tris[t + 1]], R2 = V[tris[t + 2]]
    unwrap(chartOf(R0, A).uv[0], chartOf(R1, A).uv[0], chartOf(R2, A).uv[0], charts.K[A], sh[0])
    unwrap(chartOf(R0, B).uv[0], chartOf(R1, B).uv[0], chartOf(R2, B).uv[0], charts.K[B], sh[1])
    const out = [0, 0, 0]
    for (let e = 0; e < 3; e++) {
      const v = tris[t + e], r = V[v], sA = sh[0][e], sB = sh[1][e]
      if (r.a === A && r.b === B && !sA && !sB) { out[e] = base + v; continue }
      const key = `${v},${A},${B},${sA},${sB}`
      let i = extra.get(key)
      if (i === undefined) { i = emit(r, A, B, sA, sB); extra.set(key, i); repeats++ }
      out[e] = i
    }
    sink.tri(out[0], out[1], out[2], SLOT.flesh)
  }
  time.vertices = performance.now() - T0 - time.sample - time.extract - time.project
  for (const k in time) time[k] = Math.round(time[k] * 10) / 10
  return { h, grid: [nx, ny, nz], leaves: g.live.length, vertices: n, repeats, evals: g.evals, dropped, time }
}

/**
 * Pieces of flesh not joined to the main body, under a quarter of its size. A tube does not hold
 * flesh: a chain with flesh beyond its thin stretch stays flesh all along (see build.js).
 * They are taken out of `tris`, and returned with what made them (the chain, and the mass or carve
 * nearest their middle) so the plan's author can be told.
 */
function dropLoose(plan, field, tris, n, P, h) {
  const root = Int32Array.from({ length: n }, (_, i) => i), find = x => { while (root[x] !== x) x = root[x] = root[root[x]]; return x }
  for (let t = 0; t < tris.length; t += 3) { const a = find(tris[t]); root[find(tris[t + 1])] = a; root[find(tris[t + 2])] = find(a) }
  const size = new Map()
  for (let t = 0; t < tris.length; t += 3) { const r = find(tris[t]); size.set(r, (size.get(r) ?? 0) + 1) }
  if (size.size < 2) return []
  // Touching means a vertex within 0.7 of a cell of another piece: a wider gap shows as a crack.
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0], near = h * 0.7, cell = near, key = (i, j, k) => `${i},${j},${k}`
  const grid = new Map(), members = new Map()
  for (let v = 0; v < n; v++) { const r = find(v); if (!size.has(r)) continue; if (!members.has(r)) members.set(r, []); members.get(r).push(v) }
  const mark = r => { for (const v of members.get(r)) { const k = key(Math.floor(P[v * 3] / cell), Math.floor(P[v * 3 + 1] / cell), Math.floor(P[v * 3 + 2] / cell)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(v) } }
  mark(main)
  const touches = (r, v) => {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], i = Math.floor(x / cell), j = Math.floor(y / cell), k = Math.floor(z / cell)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const u of grid.get(key(i + a, j + b, k + c)) ?? []) if (find(u) !== r && Math.hypot(P[u * 3] - x, P[u * 3 + 1] - y, P[u * 3 + 2] - z) < near) return true
    return false
  }
  // A small piece that is not joined to the body is a crack or a crumb even when it nearly touches.
  // A big one is meant to be there: it is held when it touches, and kept either way for the author to see.
  const big = r => size.get(r) > size.get(main) * 0.25
  let loose = [...size.keys()].filter(r => r !== main && !big(r))
  for (const r of size.keys()) if (r !== main && big(r) && members.get(r).some(v => touches(r, v))) mark(r)
  if (!loose.length) return []
  const out = [], gone = new Set(loose)
  for (const r of loose) {
    let cx = 0, cy = 0, cz = 0
    const vs = members.get(r)
    for (const v of vs) { cx += P[v * 3]; cy += P[v * 3 + 1]; cz += P[v * 3 + 2] }
    cx /= vs.length; cy /= vs.length; cz /= vs.length
    const loc = field.locate(cx, cy, cz)
    let mass = -1, carve = -1, md = Infinity
    plan.masses.forEach((m, i) => { if (m.chain !== loc.a) return; const d = Math.hypot(m.c[0] - cx, m.c[1] - cy, m.c[2] - cz) - Math.max(...m.r); if (d < md) { md = d; mass = i } })
    plan.carves.forEach((m, i) => { const d = Math.hypot(m.c[0] - cx, m.c[1] - cy, m.c[2] - cz) - Math.max(...m.r); if (d < md) { md = d; carve = i; mass = -1 } })
    out.push({ chain: plan.chains[loc.a]?.name, mass, carve, at: [cx, cy, cz], triangles: size.get(r) })
  }
  let w = 0
  for (let t = 0; t < tris.length; t += 3) if (!gone.has(find(tris[t]))) { tris[w++] = tris[t]; tris[w++] = tris[t + 1]; tris[w++] = tris[t + 2] }
  tris.length = w
  return out
}

/**
 * Average each vertex's weights with its neighbours', `steps` times, keeping four joints. A vertex
 * only takes joints of its own chain, its parent and its children: two legs that touch stay two legs.
 */
function smoothWeights(V, n, nbr, steps, plan) {
  const chainOf = plan.joints.map(j => j.chain), chains = plan.chains
  const ok = V.slice(0, n).map(r => { const a = r.a, s = new Set([a]); if (chains[a].parent >= 0) s.add(chains[a].parent); for (const c of chains) if (c.parent === a) s.add(c.id); for (const j of r.skin.joints) s.add(chainOf[j]); return s })
  let cur = []
  for (let v = 0; v < n; v++) { const m = new Map(), s = V[v].skin; for (let i = 0; i < s.joints.length; i++) m.set(s.joints[i], s.weights[i]); cur.push(m) }
  for (let step = 0; step < steps; step++) {
    const next = new Array(n)
    for (let v = 0; v < n; v++) {
      const acc = new Map(), a = nbr.start[v], b = nbr.start[v + 1]
      for (const [j, w] of cur[v]) acc.set(j, w * 0.5)
      if (b > a) { const k = 0.5 / (b - a), mine = ok[v]; for (let q = a; q < b; q++) for (const [j, w] of cur[nbr.list[q]]) if (mine.has(chainOf[j])) acc.set(j, (acc.get(j) ?? 0) + w * k) }
      else for (const [j, w] of cur[v]) acc.set(j, w)
      next[v] = acc
    }
    cur = next
  }
  for (let v = 0; v < n; v++) {
    const top = [...cur[v]].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0)
    V[v].skin = { joints: top.map(x => x[0]), weights: top.map(x => x[1] / sum) }
  }
}

/**
 * Where a gap is about one cell wide, surface nets lets two sheets of skin share a vertex.
 * Give each fan of triangles round such a vertex its own copy, nudged towards its fan,
 * so every edge has exactly two triangles. Rewrites `tris`, returns the copies.
 */
function unpinch(tris, n, P) {
  const key = (a, b) => a < b ? a * n + b : b * n + a, keys = new Float64Array(tris.length)
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) keys[t + e] = key(tris[t + e], tris[t + (e + 1) % 3])
  keys.sort()
  const bad = new Set(), pinched = []
  for (let i = 0; i < keys.length;) {
    let j = i + 1
    while (j < keys.length && keys[j] === keys[i]) j++
    if (j - i > 2) { const k = keys[i]; bad.add(Math.floor(k / n)); bad.add(k % n); pinched.push(k) }
    i = j
  }
  if (!bad.size) return []
  const count = { get(k) { let lo = 0, hi = keys.length; while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m] < k) lo = m + 1; else hi = m } let c = 0; while (lo + c < keys.length && keys[lo + c] === k) c++; return c } }
  // At a pinched edge, a triangle's partner is the next one met when turning from it into the solid.
  const onEdge = new Map(pinched.map(k => [k, []]))
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) { const l = onEdge.get(key(tris[t + e], tris[t + (e + 1) % 3])); if (l) l.push(t) }
  const pairs = []
  for (const [k, list] of onEdge) {
    const v = Math.floor(k / n), w = k % n, at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
    const pv = at(v), ax = norm(sub(at(w), pv)), e1 = perp(ax[0] < 0.9 ? [1, 0, 0] : [0, 1, 0], ax), e2 = cross(ax, e1)
    const items = list.map(t => {
      const third = [0, 1, 2].map(e => tris[t + e]).find(u => u !== v && u !== w), d = sub(at(third), pv)
      const e = [0, 1, 2].find(e => tris[t + e] === v), forward = tris[t + (e + 1) % 3] === w
      return { t, forward, angle: Math.atan2(dot(d, e2), dot(d, e1)) }
    }).sort((a, b) => a.angle - b.angle)
    items.forEach((it, i) => {
      if (!it.forward) return
      const next = items[(i - 1 + items.length) % items.length]
      if (!next.forward) pairs.push([it.t, next.t])
    })
  }
  const around = new Map()
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) { const v = tris[t + e]; if (bad.has(v)) { if (!around.has(v)) around.set(v, []); around.get(v).push(t) } }
  const copies = [], orig = tris.slice()
  for (const [v, list] of around) {
    // Join triangles round v that share a clean edge.
    const root = list.map((_, i) => i), find = i => root[i] === i ? i : (root[i] = find(root[i]))
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = orig.slice(list[i], list[i] + 3), B = orig.slice(list[j], list[j] + 3)
      for (const w of A) if (w !== v && B.includes(w) && count.get(key(v, w)) === 2) root[find(i)] = find(j)
    }
    const slot = new Map(list.map((t, i) => [t, i]))
    for (const [a, b] of pairs) if (slot.has(a) && slot.has(b)) root[find(slot.get(a))] = find(slot.get(b))
    const groups = new Map()
    list.forEach((t, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t) })
    if (groups.size < 2) continue
    let first = true
    for (const fan of groups.values()) {
      let cx = 0, cy = 0, cz = 0
      for (const t of fan) for (let e = 0; e < 3; e++) { const u = orig[t + e] * 3; cx += P[u]; cy += P[u + 1]; cz += P[u + 2] }
      const m = fan.length * 3, o = v * 3, p = [P[o] + (cx / m - P[o]) * 0.2, P[o + 1] + (cy / m - P[o + 1]) * 0.2, P[o + 2] + (cz / m - P[o + 2]) * 0.2]
      if (first) { first = false; continue }
      const id = n + copies.length
      copies.push({ of: v, p })
      for (const t of fan) for (let e = 0; e < 3; e++) if (orig[t + e] === v) tris[t + e] = id
    }
  }
  return copies
}

// Occlusion samples: distance along the normal in units of `reach`, and weight.
const AO = [[0.5, 0.5], [1, 0.31], [2, 0.19]]

/** Vertex neighbours from quads, as a compact list. */
function neighbours(n, quads) {
  const count = new Int32Array(n + 1)
  for (let q = 0; q < quads.length; q++) count[quads[q]] += 2
  const start = new Int32Array(n + 1)
  for (let v = 0; v < n; v++) start[v + 1] = start[v] + count[v]
  const fillAt = start.slice(0, n), list = new Int32Array(start[n])
  for (let q = 0; q < quads.length; q += 4) for (let e = 0; e < 4; e++) {
    const a = quads[q + e], b = quads[q + (e + 1) % 4]
    list[fillAt[a]++] = b; list[fillAt[b]++] = a
  }
  // Each edge is shared by two quads, so every neighbour appears twice. Keep one.
  const out = new Int32Array(list.length), s2 = new Int32Array(n + 1)
  let m = 0
  for (let v = 0; v < n; v++) {
    s2[v] = m
    for (let q = start[v]; q < start[v + 1]; q++) {
      let dup = false
      for (let r = s2[v]; r < m; r++) if (out[r] === list[q]) { dup = true; break }
      if (!dup) out[m++] = list[q]
    }
  }
  s2[n] = m
  return { start: s2, list: out }
}
