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
 * while the curl direction turns `twist` radians about the line. curl > 0 puts more of the curve at the tip;
 * spiral k makes curvature grow as (distance from the tip)^-k, so the line winds into a log spiral.
 * Returns arrays p, d (direction), b (towards the inside of the curl), one entry per step.
 */
export function curveLine(p, dir, bend, L, { curve = 0, twist = 0, curl = 0, spiral = 0, steps = 8 } = {}) {
  let d = norm(dir), b = perp(bend, d)
  const P = [p], D = [d], Bv = [b], ds = L / steps
  let wsum = 0
  // spiral k: curvature grows as (distance from the tip)^-k, the log spiral of a horn grown at its base
  const w = i => { const x = (i + 0.5) / steps; return Math.max(0.05, 1 + curl * (x * 2 - 1)) * (spiral ? (1.04 - x) ** -spiral : 1) }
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
export function collar(ctx, a, P, rows, cols, { width, height = 0, region = 0, cuticle = 0, toward, slot = SLOT.flesh, along = 0, steps, climb } = {}) {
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
      // climb: the skin runs that way from the part (up a leg from a hoof), else straight out from it
      const foot = ctx.ground(loop[k], climb ? perp(sub(loop[k], axis[k]), climb) : n, a), out = perp(climb ?? sub(foot.pos, axis[k]), foot.normal)
      const w = width * (1 + (toward ? cuticle * Math.max(0, dot(out, toward)) * 1.6 : 0))
      const g = s ? ctx.ground(mad(foot.pos, out, w * s), foot.normal, a) : foot
      Q.push(mad(g.pos, g.normal, height * h)); G.push(g.normal)
    }
  }
  const N = gridNormals(Q, prof.length, cols, true), last = prof.length - 1
  // the outer edge takes the body's own normal so the seam disappears
  for (let k = 0; k < cols; k++) N[last * cols + k] = G[last * cols + k]
  const ao = [0.4, 0.62, 0.82, 0.95, 1], co = ctx.coords ? Q.map(q => ctx.coords(a.chain, q)) : null
  emitGrid(ctx.sink, Q, prof.length, cols, {
    wrap: true, normals: N, slot, skin: a.skin,
    // a gum or socket region fades to plain skin at the outer edge; skin coordinates match the body's
    meta: (i, k) => {
      const c = co?.[i * cols + k]
      return { info: [a.chain, 0, 0, i < last ? region : 0], chainT: [c?.t ?? a.t, c?.theta ?? a.theta, 0, 0], chart: c?.chart, flow: c?.flow, field: [ao[i] ?? 1, i === 1 ? 0.6 : 0, 0.5, along] }
    }
  })
}
const mix3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]

/**
 * Points packed over the body's own surface by Poisson spacing, on one chain between t = from..to and
 * within `spread` radians of theta. Returns [{ pos, normal, t, theta, skin, edge }] where edge runs
 * from 0 at the middle of the patch to 1 at its rim. spacing(t, edge) may vary with place.
 * ridge > 0 weights the draw towards convex skin.
 */
export function scatter(ctx, { chain, from = 0, to = 1, theta = 0, spread = TAU, spacing, max = 400, rng, round = true, ridge = 0 }) {
  const { sink } = ctx, I = sink.tris[SLOT.flesh], end = ctx.flesh.tris[SLOT.flesh], full = spread >= TAU - 1e-3
  const tc = (from + to) / 2, ht = Math.max(1e-6, Math.abs(to - from) / 2), hs = spread / 2
  const where = v => {
    if (sink.info[v * 4] !== chain || sink.info[v * 4 + 2] > 0.5) return -1
    const t = sink.chainT[v * 4], dth = Math.atan2(Math.sin(sink.chainT[v * 4 + 1] - theta), Math.cos(sink.chainT[v * 4 + 1] - theta))
    const a = Math.abs(t - tc) / ht, b = full ? 0 : Math.abs(dth) / hs
    if (a > 1 || b > 1 || sink.info[v * 4 + 3] > 0) return -1
    return round ? Math.hypot(a, b) : Math.max(a, b)
  }
  const tris = [], areas = []
  let total = 0
  for (let i = 0; i < end; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2]
    if (where(a) < 0 || where(b) < 0 || where(c) < 0 || where(a) > 1 || where(b) > 1 || where(c) > 1) continue
    const P = k => [sink.position[k * 3], sink.position[k * 3 + 1], sink.position[k * 3 + 2]]
    let ar = len(cross(sub(P(b), P(a)), sub(P(c), P(a)))) / 2
    if (ar <= 0) continue
    // ridge > 0 favours convex skin (field curvature), where encrusting things gather
    if (ridge) { const k = Math.max(0, (sink.field[a * 4 + 1] + sink.field[b * 4 + 1] + sink.field[c * 4 + 1]) / 3); ar *= (0.15 + k * 4) ** ridge }
    total += ar; tris.push(i); areas.push(total)
  }
  if (!tris.length) return []
  const sp0 = typeof spacing === 'function' ? spacing(0.5, 0) : spacing
  const n = Math.min(max * 8, Math.ceil(total / (sp0 * sp0) * 3) + 8), out = [], cell = sp0 * 0.75, grid = new Map()
  const key = p => `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)},${Math.floor(p[2] / cell)}`
  for (let j = 0; j < n && out.length < max; j++) {
    const x = rng.next() * total
    let lo = 0, hi = areas.length - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (areas[m] < x) lo = m + 1; else hi = m }
    const i = tris[lo], A = I[i], B = I[i + 1], C = I[i + 2]
    let u = rng.next(), v = rng.next()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    const w = 1 - u - v, g = (arr, s, k) => arr[A * s + k] * w + arr[B * s + k] * u + arr[C * s + k] * v
    const pos = [g(sink.position, 3, 0), g(sink.position, 3, 1), g(sink.position, 3, 2)]
    const t = g(sink.chainT, 4, 0), edge = clamp(where(A) * w + where(B) * u + where(C) * v)
    const sp = typeof spacing === 'function' ? spacing(clamp((t - Math.min(from, to)) / (2 * ht)), edge) : spacing
    if (!(sp > 0)) continue
    // reject if a neighbour is too close
    let ok = true
    const r = Math.ceil(sp / cell)
    const [cx, cy, cz] = [0, 1, 2].map(k => Math.floor(pos[k] / cell))
    for (let dz = -r; dz <= r && ok; dz++) for (let dy = -r; dy <= r && ok; dy++) for (let dx = -r; dx <= r && ok; dx++) {
      const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`)
      if (list) for (const q of list) if (dist3(q.pos, pos) < Math.min(sp, q.sp)) { ok = false; break }
    }
    if (!ok) continue
    const near = w >= u && w >= v ? A : u >= v ? B : C, normal = norm([g(sink.normal, 3, 0), g(sink.normal, 3, 1), g(sink.normal, 3, 2)])
    const skin = { joints: [], weights: [] }
    for (let k = 0; k < 4; k++) if (sink.skinWeight[near * 4 + k] > 0) { skin.joints.push(sink.skinIndex[near * 4 + k]); skin.weights.push(sink.skinWeight[near * 4 + k]) }
    const q = { pos, normal, t, theta: sink.chainT[near * 4 + 1], skin, edge, sp, f: clamp((t - Math.min(from, to)) / (2 * ht)) }
    out.push(q)
    const k = key(pos)
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(q)
  }
  return out
}
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * Seeded multi-scale waves for ruffled hems: about `waves` long waves over x in 0..1, with finer,
 * irregular waves on top. Octaves finer than `limit` waves are left out so they never alias.
 * Returns f(x) in about -1..1.
 */
export function ruffle(r, waves, limit = Infinity) {
  const oct = [[1, 1], [2.3 + r.next() * 0.6, 0.45], [5.1 + r.next() * 1.4, 0.22]].filter(([f]) => f * waves <= limit)
  const ph = oct.map(() => r.next() * TAU), fr = oct.map(([f]) => f * waves * (0.85 + r.next() * 0.3))
  const norm1 = oct.reduce((s, [, a]) => s + a, 0) || 1
  return x => { let s = 0; for (let i = 0; i < oct.length; i++) s += oct[i][1] * Math.sin(fr[i] * TAU * x + ph[i]); return s / norm1 }
}

/** Thickness share across a sheet: full near the root, thinning to a blade at the free edge (v = 1). */
export const edgeThin = v => 0.04 + 0.96 * (1 - smoothstepK(0.45, 1, v))
const smoothstepK = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
