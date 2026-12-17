// Surface nets on a graded rectilinear grid. Cells are fine across the head
// and feet and coarse across the trunk, yet the result is one watertight mesh.

import { clamp, smooth } from '../core/math.js'
import { SLOT } from './sink.js'

const B = 8 // samples per block edge

/** Grid lines along one axis. Spacing shrinks inside focus intervals. */
function axis(lo, hi, h, focus, k) {
  const spacing = x => {
    let s = h
    for (const f of focus) {
      const d = Math.abs(x - f.at[k]) - f.radius
      s = Math.min(s, h * (1 / f.detail + (1 - 1 / f.detail) * smooth(d / (f.radius * 0.8 + h * 4))))
    }
    return s
  }
  const lines = [lo]
  let x = lo
  while (x < hi && lines.length < 1024) { x += spacing(x + spacing(x) * 0.5); lines.push(x) }
  while ((lines.length - 1) % B) { x += h; lines.push(x) }
  return new Float64Array(lines)
}

export function fleshArea(plan) {
  let area = 0
  for (const c of plan.chains) if (c.build === 'field') {
    for (let i = 0; i < 12; i++) {
      const a = c.point(i / 12), b = c.point((i + 1) / 12), t = (i + 0.5) / 12
      area += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 2 * Math.PI * c.radiusAt(t) * (c.widthAt(t) + c.heightAt(t)) / 2
    }
  }
  return area
}

/** Skin weights from where a point lies on its chain and the neighbouring chain. */
export function weigh(plan, loc, out = { joints: [], weights: [] }) {
  const J = out.joints, W = out.weights
  J.length = W.length = 0
  const push = (j, w) => { if (w < 1e-4 || j < 0) return; const i = J.indexOf(j); if (i < 0) { J.push(j); W.push(w) } else W[i] += w }
  const chain = (id, t, w) => {
    const c = plan.chains[id], n = c.joints.length - 1
    let j = 0
    while (j < n - 1 && t >= c.jt[j + 1]) j++
    const a = c.jt[j], b = c.jt[j + 1], f = (t - a) / (b - a), s = Math.max(0.02, c.soft * 0.5)
    const before = j > 0 ? 0.5 * (1 - smooth(f / s)) : 0, after = j < n - 1 ? 0.5 * (1 - smooth((1 - f) / s)) : 0
    push(c.joints[j], w * (1 - before - after)); push(c.joints[Math.max(0, j - 1)], w * before); push(c.joints[Math.min(n - 1, j + 1)], w * after)
  }
  const mixB = loc.mix
  chain(loc.a, loc.A.t, 1 - mixB)
  if (mixB > 0) chain(loc.b, loc.B.t, mixB)
  while (J.length > 4) { let k = 0; for (let i = 1; i < W.length; i++) if (W[i] < W[k]) k = i; J.splice(k, 1); W.splice(k, 1) }
  let s = 0
  for (const w of W) s += w
  for (let i = 0; i < W.length; i++) W[i] /= s
  return out
}

/** Share of the neighbouring chain at a located point, 0 to 0.5. Wider than the visible blend so shoulders roll. */
export function chainMix(plan, loc) {
  if (loc.b < 0) return 0
  const limb = plan.chains[loc.a].parent === loc.b ? loc.a : loc.b, c = plan.chains[limb]
  const t = limb === loc.a ? loc.A.t : loc.B.t
  const k = Math.max(c.blend, c.radiusAt(clamp(t)) * 0.8)
  return 0.5 * (1 - smooth((loc.db - loc.da) / k))
}

/**
 * Mesh every field chain of `plan` into `sink`.
 * triangles is the target for the flesh alone.
 */
export function meshField(plan, field, sink, { triangles = 12000, relax = 1 } = {}) {
  const flesh = plan.chains.filter(c => c.build === 'field')
  if (!flesh.length) return { h: 0 }
  // Focused regions take more than their share, so widen the base cell for them.
  const area = fleshArea(plan), extra = 1 + plan.focuses.length * 0.22
  const h = Math.sqrt(2 * area * extra / triangles)
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  const grow = (p, r) => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k] - r); hi[k] = Math.max(hi[k], p[k] + r) } }
  for (const c of flesh) for (let i = 0; i <= 24; i++) { const t = i / 24; grow(c.point(t), c.radiusAt(t) * Math.max(1, c.widthAt(t), c.heightAt(t))) }
  for (const m of plan.masses) { grow(m.c, Math.max(...m.r) * (m.shape === "box" ? 1.75 : 1)); if (m.to) grow(m.to, Math.max(...m.r)) }
  const pad = h * 2.5 + field.kmax * 0.25
  const L = [0, 1, 2].map(k => axis(lo[k] - pad, hi[k] + pad, h, plan.focuses, k))
  const [X, Y, Z] = L, nx = X.length, ny = Y.length, nz = Z.length
  if (nx * ny * nz > 2.4e7) throw new RangeError(`Grid too large: ${nx}x${ny}x${nz}`)
  const D = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i
  const bx = Math.ceil(nx / B), by = Math.ceil(ny / B), bz = Math.ceil(nz / B), live = [], works = new Map()

  const visit = (i0, j0, k0, size, parent) => {
    // Cull recursively: 4-block cubes first, then single blocks.
    const i1 = Math.min(nx - 1, i0 + size), j1 = Math.min(ny - 1, j0 + size), k1 = Math.min(nz - 1, k0 + size)
    const cx = (X[i0] + X[i1]) / 2, cy = (Y[j0] + Y[j1]) / 2, cz = (Z[k0] + Z[k1]) / 2
    const r = Math.hypot(X[i1] - X[i0], Y[j1] - Y[j0], Z[k1] - Z[k0]) / 2 * 1.35
    const d = parent.length ? field.eval(cx, cy, cz, parent) : 1e9
    if (Math.abs(d) > r + field.kmax * 0.3) {
      const v = d > 0 ? 1e3 : -1e3
      for (let k = k0; k < Math.min(nz, k0 + size); k++) for (let j = j0; j < Math.min(ny, j0 + size); j++) D.fill(v, at(i0, j, k), at(Math.min(nx - 1, i0 + size - 1), j, k) + 1)
      return
    }
    const work = field.near(cx, cy, cz, r + field.kmax + h)
    if (size > B) {
      const s = size / 2
      for (let k = k0; k < Math.min(nz, k0 + size); k += s) for (let j = j0; j < Math.min(ny, j0 + size); j += s) for (let i = i0; i < Math.min(nx, i0 + size); i += s) visit(i, j, k, s, work)
      return
    }
    for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) {
      let o = at(i0, j, k)
      for (let i = i0; i < Math.min(nx, i0 + B); i++) D[o++] = work.length ? field.eval(X[i], Y[j], Z[k], work) : 1e3
    }
    const id = (Math.floor(k0 / B) * by + Math.floor(j0 / B)) * bx + Math.floor(i0 / B)
    live.push([i0, j0, k0, id]); works.set(id, work)
  }
  const top = B * 4
  for (let k = 0; k < nz; k += top) for (let j = 0; j < ny; j += top) for (let i = 0; i < nx; i += top) visit(i, j, k, top, field.all)

  // One vertex per crossing cell, at the mean of its edge crossings.
  const V = new Map(), cells = [], P = []
  const off = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], d = new Float64Array(8)
  for (const [i0, j0, k0, id] of live) {
    for (let k = k0; k < Math.min(nz - 1, k0 + B); k++) for (let j = j0; j < Math.min(ny - 1, j0 + B); j++) for (let i = i0; i < Math.min(nx - 1, i0 + B); i++) {
      const o = at(i, j, k)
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
      V.set(o, cells.length)
      cells.push({ o, i, j, k, id })
      P.push(X[i] + (X[i + 1] - X[i]) * x / n, Y[j] + (Y[j + 1] - Y[j]) * y / n, Z[k] + (Z[k + 1] - Z[k]) * z / n)
    }
  }
  const quads = []
  for (const c of cells) {
    const { o, i, j, k } = c, s0 = D[o] < 0
    // For each axis, the four cells round the edge leaving this corner.
    if (j && k && (D[o + 1] < 0) !== s0) face(V.get(o - nx - nx * ny), V.get(o - nx * ny), V.get(o), V.get(o - nx), s0)
    if (i && k && (D[o + nx] < 0) !== s0) face(V.get(o - 1 - nx * ny), V.get(o - 1), V.get(o), V.get(o - nx * ny), s0)
    if (i && j && (D[o + nx * ny] < 0) !== s0) face(V.get(o - 1 - nx), V.get(o - nx), V.get(o), V.get(o - 1), s0)
  }
  function face(a, b, c, e, flip) {
    if (a === undefined || b === undefined || c === undefined || e === undefined) return
    if (flip) quads.push(a, b, c, e); else quads.push(a, e, c, b)
  }

  // Slide vertices towards their neighbours' centre, then back on to the surface.
  const n = cells.length, N = new Float64Array(n * 3), g = [0, 0, 0], eps = h * 0.3
  const project = (v, steps) => {
    const work = works.get(cells[v].id), o = v * 3
    for (let s = 0; s < steps; s++) {
      const e = field.eval(P[o], P[o + 1], P[o + 2], work)
      field.normal(P[o], P[o + 1], P[o + 2], eps, work, g)
      const m = clamp(e / Math.max(0.35, g.slope), -h, h)
      P[o] -= g[0] * m; P[o + 1] -= g[1] * m; P[o + 2] -= g[2] * m
    }
    N[o] = g[0]; N[o + 1] = g[1]; N[o + 2] = g[2]
  }
  for (let v = 0; v < n; v++) project(v, 1)
  for (let r = 0; r < relax; r++) {
    const S = new Float64Array(n * 3), K = new Uint8Array(n)
    for (let q = 0; q < quads.length; q += 4) for (let e = 0; e < 4; e++) {
      const a = quads[q + e], b = quads[q + (e + 1) % 4]
      for (let k = 0; k < 3; k++) { S[a * 3 + k] += P[b * 3 + k]; S[b * 3 + k] += P[a * 3 + k] }
      K[a]++; K[b]++
    }
    for (let v = 0; v < n; v++) if (K[v]) {
      const o = v * 3, dx = S[o] / K[v] - P[o], dy = S[o + 1] / K[v] - P[o + 1], dz = S[o + 2] / K[v] - P[o + 2]
      const u = dx * N[o] + dy * N[o + 1] + dz * N[o + 2]
      P[o] += (dx - N[o] * u) * 0.5; P[o + 1] += (dy - N[o + 1] * u) * 0.5; P[o + 2] += (dz - N[o + 2] * u) * 0.5
    }
    for (let v = 0; v < n; v++) project(v, r === relax - 1 ? 2 : 1)
  }

  // Occlusion, thickness and curvature come straight from the field.
  const base = sink.count, skin = { joints: [], weights: [] }, reach = Math.sqrt(area) * 0.035 + h
  for (let v = 0; v < n; v++) {
    const o = v * 3, x = P[o], y = P[o + 1], z = P[o + 2], a = N[o], b = N[o + 1], c = N[o + 2], work = works.get(cells[v].id)
    let occ = 0, w = 0.5
    for (let s = 1; s <= 4; s++) { const q = reach * s / 2; occ += w * Math.max(0, q - field.eval(x + a * q, y + b * q, z + c * q, work)) / q; w *= 0.62 }
    const inside = -field.eval(x - a * reach, y - b * reach, z - c * reach, work)
    const e = h * 1.2, bend = (field.eval(x + a * e, y + b * e, z + c * e, work) - e) / e
    const loc = field.locate(x, y, z, work)
    loc.mix = chainMix(plan, loc)
    let region = 0, rd = h * 0.75
    for (const g of work) for (const i of g.k) { const q = Math.abs(field.carveAt(i, x, y, z)); if (q < rd) { rd = q; region = plan.carves[i].region } }
    weigh(plan, loc, skin)
    sink.vert([x, y, z], [a, b, c], skin, {
      chainT: [loc.A.t, loc.A.theta, loc.B?.t ?? 0, loc.B?.theta ?? 0], info: [loc.a, Math.max(0, loc.b), loc.mix, region],
      field: [clamp(1 - occ), clamp(bend * 3, -1, 1), clamp(inside / reach), 0]
    })
  }
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, e] = [quads[q], quads[q + 1], quads[q + 2], quads[q + 3]]
    const q2 = (u, v) => (P[u * 3] - P[v * 3]) ** 2 + (P[u * 3 + 1] - P[v * 3 + 1]) ** 2 + (P[u * 3 + 2] - P[v * 3 + 2]) ** 2
    if (q2(a, c) <= q2(b, e)) { sink.tri(base + a, base + b, base + c, SLOT.flesh); sink.tri(base + a, base + c, base + e, SLOT.flesh) }
    else { sink.tri(base + a, base + b, base + e, SLOT.flesh); sink.tri(base + b, base + c, base + e, SLOT.flesh) }
  }
  return { h, grid: [nx, ny, nz], blocks: live.length, vertices: n }
}
