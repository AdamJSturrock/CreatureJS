// Shared geometry for parts: grids that take their normals from their own
// shape, two-faced sheets, curved centre lines, profiles and skin collars.

import { add, sub, scale, mad, dot, cross, norm, perp, len, clamp, lerp, sampleList, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'

/** Read a profile: a number, a list spread evenly over 0..1, or a function of t. */
export function prof(p, t, fallback = 1) {
  if (p === undefined || p === null) return fallback
  if (typeof p === 'number') return p
  if (typeof p === 'function') return p(t)
  return sampleList(p, t)
}

/** Rotate v about unit axis k by angle a. */
export function rot(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v)
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]
}

/** Smooth bump of half width w round 0. */
export const bump = (x, w) => { const q = x / w; return q * q >= 1 ? 0 : (1 - q * q) ** 2 }

/** Seeded value noise in 1D, for wobbly edges. r is an Rng. */
export function wobble(r, n = 8) {
  const v = Array.from({ length: n + 1 }, () => r.next() * 2 - 1)
  v[n] = v[0]
  return x => { const f = ((x % 1) + 1) % 1 * n, i = Math.floor(f), u = f - i, s = u * u * (3 - 2 * u); return lerp(v[i], v[i + 1], s) }
}

/**
 * A centre line that starts at p heading `dir`, curls towards `bend` by `curve` radians over length L
 * while the curl direction turns `twist` radians about the line. curl > 0 puts more of the curve at the tip.
 * Returns arrays p, d (direction), b (towards the inside of the curl), one entry per step.
 */
export function curveLine(p, dir, bend, L, { curve = 0, twist = 0, curl = 0, steps = 8 } = {}) {
  let d = norm(dir), b = perp(bend, d)
  const P = [p], D = [d], Bv = [b], ds = L / steps
  let wsum = 0
  const w = i => Math.max(0.05, 1 + curl * ((i + 0.5) / steps * 2 - 1))
  for (let i = 0; i < steps; i++) wsum += w(i)
  for (let i = 0; i < steps; i++) {
    const a = curve * w(i) / wsum
    b = rot(b, d, twist / steps)
    const axis = norm(cross(d, b)), nd = norm(rot(d, axis, a))
    b = perp(rot(b, axis, a), nd)
    p = add(p, scale(add(d, nd), ds / 2))
    d = nd
    P.push(p); D.push(d); Bv.push(b)
  }
  return { p: P, d: D, b: Bv }
}

/** Sample a curveLine at fractional step x. */
export function lineAt(line, x) {
  const n = line.p.length - 1, i = Math.min(n - 1, Math.max(0, Math.floor(x))), f = clamp(x - i)
  const m = (a, b) => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)]
  const d = norm(m(line.d[i], line.d[i + 1]))
  return { p: m(line.p[i], line.p[i + 1]), d, b: perp(m(line.b[i], line.b[i + 1]), d) }
}

/**
 * Normals of a rows x cols grid of points (row-major). wrap closes each row into a loop.
 * Degenerate points (poles, tips) borrow from the next row, so cones end in a clean point.
 * The normal is cross(d/dcol, d/drow): emit quads (i,k),(i,k+1),(i+1,k+1),(i+1,k) to face it.
 */
export function gridNormals(P, rows, cols, wrap = false) {
  const N = new Array(rows * cols)
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) {
    const k0 = wrap ? (k - 1 + cols) % cols : Math.max(0, k - 1), k1 = wrap ? (k + 1) % cols : Math.min(cols - 1, k + 1)
    const i0 = Math.max(0, i - 1), i1 = Math.min(rows - 1, i + 1)
    const du = sub(P[i * cols + k1], P[i * cols + k0]), dv = sub(P[i1 * cols + k], P[i0 * cols + k]), n = cross(du, dv), l = len(n)
    N[i * cols + k] = l > 1e-9 * (dot(du, du) + dot(dv, dv)) && l > 1e-20 ? scale(n, 1 / l) : null
  }
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < rows; i++) {
    const bad = []
    for (let k = 0; k < cols; k++) if (!N[i * cols + k]) bad.push(k)
    if (!bad.length) continue
    for (const j of [i + 1, i - 1]) {
      if (j < 0 || j >= rows) continue
      if (bad.length === cols) {
        let s = [0, 0, 0], ok = 0
        for (let k = 0; k < cols; k++) if (N[j * cols + k]) { s = add(s, N[j * cols + k]); ok++ }
        if (!ok) continue
        const n = norm(s)
        for (let k = 0; k < cols; k++) N[i * cols + k] = n
      } else for (const k of bad) if (!N[i * cols + k]) N[i * cols + k] = N[j * cols + k] ?? N[i * cols + (k + 1) % cols] ?? null
      break
    }
    for (let k = 0; k < cols; k++) if (!N[i * cols + k]) N[i * cols + k] = [0, 1, 0]
  }
  return N
}

/**
 * Write a grid of points to the sink as quads.
 * opts: slot, wrap, flip, normals, skin (shared) or skinAt(i, k), meta(i, k, j, back) -> { uv, field, chainT, info },
 *       push(i, k) -> distance to move along the normal (two-faced sheets), skip(i, k) -> true to leave a quad out
 */
export function emitGrid(sink, P, rows, cols, opts = {}) {
  const wrap = !!opts.wrap, flip = !!opts.flip, N = opts.normals ?? gridNormals(P, rows, cols, wrap)
  const slot = opts.slot ?? SLOT.hard, out = wrap ? cols + 1 : cols, start = sink.count, s = flip ? -1 : 1
  for (let i = 0; i < rows; i++) for (let j = 0; j < out; j++) {
    const k = j % cols, n = N[i * cols + k], m = opts.meta ? opts.meta(i, k, j, !!opts.back) : {}
    if (!m.uv) m.uv = [j / Math.max(1, out - 1), i / Math.max(1, rows - 1)]
    const off = opts.push ? opts.push(i, k) : 0, p = off ? mad(P[i * cols + k], n, off) : P[i * cols + k]
    sink.vert(p, s > 0 ? n : scale(n, -1), opts.skinAt ? opts.skinAt(i, k) : opts.skin, m)
  }
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < out - 1; j++) {
    if (opts.skip && opts.skip(i, j % cols)) continue
    const a = start + i * out + j, b = a + 1, c = b + out, d = a + out
    if (flip) sink.quad(a, d, c, b, slot); else sink.quad(a, b, c, d, slot)
  }
  return start
}

/**
 * A sheet with two faces, so it reads from both sides. thick(i, k) is the full thickness in metres;
 * where it reaches zero the two faces meet in a clean edge.
 */
export function emitSheet(sink, P, rows, cols, opts = {}) {
  const N = gridNormals(P, rows, cols, !!opts.wrap), th = opts.thick ?? (() => 0)
  const front = emitGrid(sink, P, rows, cols, { ...opts, normals: N, flip: !!opts.flip, push: (i, k) => th(i, k) / 2 * (opts.flip ? -1 : 1) })
  emitGrid(sink, P, rows, cols, { ...opts, normals: N, flip: !opts.flip, push: (i, k) => -th(i, k) / 2 * (opts.flip ? -1 : 1), back: true })
  return front
}

/** A ring of points round a centre line point: section(phi) -> [x along b, y along lateral]. */
export function ring(c, d, b, cols, section, out = []) {
  const lat = cross(d, b)
  for (let k = 0; k < cols; k++) {
    const ph = k / cols * TAU, [x, y] = section(ph)
    out.push([c[0] + b[0] * x + lat[0] * y, c[1] + b[1] * x + lat[1] * y, c[2] + b[2] * x + lat[2] * y])
  }
  return out
}

/**
 * A raised ring of skin where a hard part leaves the body: a fillet that climbs from the skin on to the part.
 * P holds the part's rings (rows x cols, base first, each row a loop round the part). The collar meets
 * the part where it stands `height` clear of the skin, so it hugs leaning and flattened parts alike.
 * With a single row, P is the loop itself. width and height in metres. Vertices take the body's
 * chain coordinates, so the skin paints them like the body round them.
 */
export function collar(ctx, a, P, rows, cols, { width, height = 0, region = 0, cuticle = 0, toward, slot = SLOT.flesh, along = 0, steps } = {}) {
  if (!a.ground || ctx.detail < 0.45) return
  const loop = [], axis = []
  for (let k = 0; k < cols; k++) {
    let q = P[k], c = null
    for (let i = 1; i < rows; i++) {
      const lo = P[(i - 1) * cols + k], hi = P[i * cols + k], d0 = ctx.sdf(lo, a), d1 = ctx.sdf(hi, a)
      if (d1 >= height) { const f = clamp((height - d0) / Math.max(1e-9, d1 - d0)); q = mix3(lo, hi, f); c = i; break }
      q = hi
    }
    loop.push(q)
    // the part's axis at that height: the mean of the row
    const r = c ?? 0, m = [0, 0, 0]
    for (let j = 0; j < cols; j++) { const p = P[r * cols + j]; m[0] += p[0] / cols; m[1] += p[1] / cols; m[2] += p[2] / cols }
    axis.push(m)
  }
  const n = a.normal
  let turn = 0
  for (let k = 0; k < cols; k++) turn += dot(cross(sub(loop[k], axis[k]), sub(loop[(k + 1) % cols], axis[k])), n)
  const order = [...Array(cols).keys()]
  if (turn > 0) order.reverse()
  const S = steps ?? (ctx.detail > 1.2 ? 5 : 4)
  const prof = S >= 5 ? [[0, 1], [0.12, 0.82], [0.32, 0.5], [0.62, 0.17], [1, -0.04]] : S === 4 ? [[0, 1], [0.2, 0.68], [0.55, 0.2], [1, -0.04]] : [[0, 1], [0.35, 0.4], [1, -0.04]]
  const Q = [], G = []
  for (let r = 0; r < prof.length; r++) {
    const [s, h] = prof[r]
    for (const k of order) {
      if (r === 0) { Q.push(loop[k]); G.push(null); continue }
      const foot = ctx.ground(loop[k], n, a), out = perp(sub(foot.pos, axis[k]), foot.normal)
      const w = width * (1 + (toward ? cuticle * Math.max(0, dot(out, toward)) * 1.6 : 0))
      const g = s ? ctx.ground(mad(foot.pos, out, w * s), foot.normal, a) : foot
      Q.push(mad(g.pos, g.normal, height * h)); G.push(g.normal)
    }
  }
  const N = gridNormals(Q, prof.length, cols, true), last = prof.length - 1
  // the outer edge takes the body's own normal so the seam disappears
  for (let k = 0; k < cols; k++) N[last * cols + k] = G[last * cols + k]
  const ao = [0.4, 0.62, 0.82, 0.95, 1]
  emitGrid(ctx.sink, Q, prof.length, cols, {
    wrap: true, normals: N, slot, skin: a.skin,
    meta: i => ({ info: [a.chain, 0, 0, region], chainT: [a.t, a.theta, 0, 0], field: [ao[i] ?? 1, i === 1 ? 0.6 : 0, 0.5, along] })
  })
}
const mix3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
