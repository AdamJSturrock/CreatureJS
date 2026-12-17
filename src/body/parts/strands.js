// Strands: tufts of hair or quills (manes, ruffs, beards, tail tufts), feathers and gill plumes.
// Hair is built as locks, not single hairs: tapered three-sided ribbons that lie along the body's
// flow, lift at the tip and gather into clumps, so the silhouette breaks into points like fur.

import { add, sub, scale, mad, dot, cross, norm, perp, len, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { gridNormals, emitGrid, emitSheet, curveLine, scatter, prof, rot } from './kit.js'

/** Which way hair runs on a chain: away from the head. Chains that point forward flow backwards. */
function flowOf(chain, t, spec) {
  if (Array.isArray(spec.flow)) return norm(spec.flow)
  const d = chain.dir(clamp(t)), s = spec.flow ?? (d[2] > 0.35 ? -1 : 1)
  return scale(d, s)
}

/** One lock: a three-sided tapered ribbon along a path. Returns nothing; writes to the sink. */
function lock(ctx, root, n, dir, { length, width, lift, droop, curl, rows, skin, chain, t, theta, slot = SLOT.strand, flat = 0.35, target, pull = 0 }) {
  const P = [], M = []
  let p = mad(root, n, -width * 0.6), d = norm(mad(perp(dir, n), n, Math.tan(lift)))
  const ds = length / rows
  for (let i = 0; i <= rows; i++) {
    const s = i / rows, up = perp(n, d), lat = cross(d, up), w = width * Math.max(0, 1 - s) ** 0.75 * (i === rows ? 0 : 1)
    P.push(mad(p, lat, w), mad(p, up, w * flat), mad(p, lat, -w))
    M.push(s)
    // gravity, the lift at the tip and the pull towards the clump's tip
    let nd = mad(d, [0, -1, 0], droop * ds / length * 2)
    nd = mad(nd, n, curl * s * s * ds / length * 3)
    if (target && pull) nd = mad(nd, norm(sub(target, p)), pull * s * ds / length * 3)
    d = norm(nd)
    p = mad(p, d, ds)
  }
  const N = gridNormals(P, rows + 1, 3, true)
  // the ribbon's winding follows the side it was built from
  const flip = dot(N[4], sub(P[4], mad(P[3], sub(P[5], P[3]), 0.5))) < 0
  emitGrid(ctx.sink, P, rows + 1, 3, {
    wrap: true, normals: N, flip, slot, skin,
    meta: (i, k, j) => ({ uv: [j / 3, M[i]], info: [chain, 0, 0, 0], chainT: [t, theta, 0, 0], field: [lerp(0.35, 1, Math.min(1, M[i] * 2.5)), 0, 0.4, M[i]] })
  })
}

/**
 * A tuft of locks packed over part of a chain: manes, ruffs, beards, tail tufts.
 * length (profile over the patch, from -> to), width, lift (radians off the skin), droop, curl (tip lifts),
 * clump (0..1 how strongly locks gather), spray (0 along the flow, 1 straight out), jitter.
 */
export function tuft(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], r = ctx.rng('tuft')
  const from = spec.from ?? 0, to = spec.to ?? 1, L0 = prof(spec.length, 0.5, 0.1) * u
  const W = (spec.width ?? prof(spec.length, 0.5, 0.1) * 0.2) * u, spacing = (spec.spacing ?? W / u * 0.6) * u
  const max = ctx.lod(spec.count ?? 80, 4, 600), rows = ctx.lod(spec.rows ?? 4, 2, 10)
  const roots = scatter(ctx, { chain: chain.id, from, to, theta: spec.theta ?? 0, spread: spec.spread ?? 1.6, spacing: spacing / Math.sqrt(Math.max(0.3, ctx.detail)), max, rng: r })
  const clumps = [], clump = spec.clump ?? 0.5, spray = spec.spray ?? 0
  // every few locks start a clump; the rest lean their tips towards its tip
  for (const q of roots) {
    const f = q.f, len0 = prof(spec.length, f, 0.1) * u * (1 + (r.next() - 0.5) * (spec.jitter ?? 0.5)) * (1 - 0.55 * q.edge ** 2)
    const flow = flowOf(chain, q.t, spec), dir = norm(lerp3(perp(flow, q.normal), q.normal, spray))
    q.len = len0; q.dir = dir
    let c = clumps.find(c => len(sub(c.pos, q.pos)) < spacing * 2.6)
    if (!c) { c = { pos: q.pos, tip: mad(mad(q.pos, dir, len0 * 0.9), q.normal, len0 * Math.tan(spec.lift ?? 0.3) * 0.6) }; clumps.push(c) }
    q.clump = c
  }
  for (const q of roots) {
    if (q.len <= 0) continue
    lock(ctx, q.pos, q.normal, q.dir, {
      length: q.len, width: W * (0.7 + r.next() * 0.6) * (q.len / L0) ** 0.3, lift: (spec.lift ?? 0.55) * (0.6 + r.next() * 0.8) + spray * 0.8,
      droop: (spec.droop ?? 0.15) * q.len / L0, curl: (spec.curl ?? 0.25) * (0.6 + r.next() * 0.8), rows, skin: q.skin,
      chain: chain.id, t: q.t, theta: q.theta, slot: SLOT[spec.slot ?? 'strand'], flat: spec.flat ?? 0.5, target: q.clump.tip, pull: clump
    })
  }
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/**
 * Feathers. Contour feathers are packed over a patch, lying flat and overlapping like shingles.
 * flight: true lays a row along the chain's trailing edge (theta) instead: long, asymmetric, swept back.
 */
export function feather(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], r = ctx.rng('feather')
  const from = spec.from ?? 0, to = spec.to ?? 1, rows = ctx.lod(spec.rows ?? 5, 3, 12)
  const vane = (root, n, dir, L, W, skin, t, theta, asym = 0, lift = 0.12) => {
    // a diamond section: two vanes either side of a raised rachis
    const P = [], M = []
    let d = norm(mad(perp(dir, n), n, Math.tan(lift))), p = mad(root, n, -W * 0.15)
    for (let i = 0; i <= rows; i++) {
      const s = i / rows, up = perp(n, d), lat = cross(d, up)
      // nearly parallel vanes from a narrow quill to a rounded tip
      const w = W * lerp(0.35, 1, smoothstep(0, 0.25, s)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (s - 0.6) / 0.4) ** 2)) * (i === rows ? 0.05 : 1)
      P.push(mad(mad(p, lat, w * (1 - asym)), up, -w * 0.08), mad(p, up, w * 0.12 + W * 0.04), mad(mad(p, lat, -w * (1 + asym * 0.4)), up, -w * 0.08), mad(p, up, -w * 0.1))
      M.push(s)
      d = norm(mad(d, n, -0.08 / rows)); p = mad(p, d, L / rows)
    }
    const N = gridNormals(P, rows + 1, 4, true), flip = dot(N[5], n) < 0
    emitGrid(ctx.sink, P, rows + 1, 4, { wrap: true, normals: N, flip, slot: SLOT[spec.slot ?? 'strand'], skin, meta: (i, k, j) => ({ uv: [j / 4, M[i]], info: [chain.id, 0, 0, 0], chainT: [t, theta, 0, 0], field: [lerp(0.5, 1, M[i]), 0, 0.3, M[i]] }) })
  }
  if (spec.flight) {
    const n = ctx.lod(spec.count ?? 10, 3, 40), theta = spec.theta ?? Math.PI / 2
    // neighbours overlap by half, whatever the count
    let cl = 0, p0 = chain.point(from)
    for (let k = 1; k <= 12; k++) { const q = chain.point(lerp(from, to, k / 12)); cl += len(sub(q, p0)); p0 = q }
    const gap = cl / Math.max(1, n - 1)
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 0.5, t = lerp(from, to, f), g = ctx.surf(chain, t, theta), d = chain.dir(t)
      const out = norm(mad(g.normal, d, spec.sweep ?? -0.5)), L = prof(spec.length, f, 0.2) * u, W = spec.width !== undefined ? spec.width * u : Math.max(prof(spec.length, f, 0.2) * u * 0.14, gap * 0.85)
      vane(g.pos, perp(cross(d, out), out), out, L, W, ctx.skinAt(chain, t), t, theta, 0.4, 0.05)
    }
    return
  }
  const W0 = (spec.width ?? prof(spec.length, 0.5, 0.05) * 0.42) * u
  const roots = scatter(ctx, { chain: chain.id, from, to, theta: spec.theta ?? 0, spread: spec.spread ?? TAU, spacing: (spec.spacing ?? W0 / u * 1.05) * u, max: ctx.lod(spec.count ?? 80, 4, 400), rng: r })
  for (const q of roots) {
    const L = prof(spec.length, q.f, 0.05) * u * (1 + (r.next() - 0.5) * 0.25) * (1 - 0.4 * q.edge ** 2)
    vane(q.pos, q.normal, flowOf(chain, q.t, spec), L, W0 * (L / (prof(spec.length, 0.5, 0.05) * u)) ** 0.5, q.skin, q.t, q.theta, 0, spec.lift ?? 0.12)
  }
}

/**
 * A gill plume: a curved stalk with feathery barbs down both sides. count > 1 sets a ring of them at t,
 * spread over `spread` radians round theta. Slot membrane, so they glow when lit from behind.
 */
export function gill(ctx, spec) {
  const n = spec.count ?? 1
  if (n > 1) {
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), theta = (spec.theta ?? 0) + (f - 0.5) * (spec.spread ?? 1.6)
      plume(ctx, { ...spec, count: 1, theta, length: prof(spec.length, f, 0.15) }, ctx.anchor({ chain: spec.chain, t: spec.t ?? 0.5, theta, joint: spec.joint }), i)
    }
    return
  }
  plume(ctx, spec, ctx.anchor(spec), 0)
}

function plume(ctx, spec, a, index) {
  const u = ctx.plan.unit, L = (spec.length ?? 0.15) * u, R = (spec.radius ?? (spec.length ?? 0.15) * 0.05) * u, sign = a.theta < 0 ? -1 : 1
  const barbs = ctx.lod(spec.barbs ?? 9, 4, 24), B = (spec.barb ?? 0.28) * L, rows = ctx.lod(6, 3, 12), sides = ctx.lod(5, 3, 8)
  const dir = spec.dir ? norm(spec.dir) : norm(mad(mad(a.normal, a.along, spec.lean ?? -0.9), a.side, (spec.splay ?? 0) * sign))
  const line = curveLine(mad(a.pos, dir, -R * 2), dir, spec.bend ?? [0, -1, 0], L, { curve: spec.curve ?? 0.9, curl: 0.5, steps: rows })
  // the stalk
  const P = []
  for (let i = 0; i <= rows; i++) {
    const c = line.p[i], d = line.d[i], b = line.b[i], lat = cross(d, b), r = R * (1 - i / rows * 0.8)
    for (let k = 0; k < sides; k++) { const ph = k / sides * TAU; P.push(add(c, add(scale(b, r * Math.cos(ph)), scale(lat, r * Math.sin(ph))))) }
  }
  const N = gridNormals(P, rows + 1, sides, true), flip = dot(N[sides], sub(P[sides], line.p[1])) < 0
  const slot = SLOT[spec.slot ?? 'membrane']
  emitGrid(ctx.sink, P, rows + 1, sides, { wrap: true, normals: N, flip, slot, skin: a.skin, meta: (i, k, j) => ({ uv: [j / sides, i / rows], info: [a.chain, 0, 0, 0], chainT: [a.t, a.theta, 0, 0], field: [0.6 + 0.4 * i / rows, 0, 0.8, i / rows] }) })
  // two combs of barbs: a zigzag edge, each tooth one barb, angled towards the tip
  const steps = barbs * 2
  for (const side of [1, -1]) {
    const Q = [], F = []
    for (let i = 0; i <= steps; i++) {
      const s = 0.08 + 0.92 * i / steps, x = s * rows, j = Math.min(rows - 1, Math.floor(x)), f = x - j
      const c = lerp3(line.p[j], line.p[j + 1], f), d = norm(lerp3(line.d[j], line.d[j + 1], f)), b = perp(lerp3(line.b[j], line.b[j + 1], f), d), lat = cross(d, b)
      const reach = B * Math.sin(Math.PI * Math.min(1, s * 1.15)) ** 0.6 * (i % 2 ? 0.45 : 1)
      const out = norm(mad(mad(scale(lat, side), d, 0.55), b, 0.35))
      Q.push(c, mad(c, out, reach))
      F.push(s, s)
    }
    emitSheet(ctx.sink, Q, steps + 1, 2, {
      slot, skin: a.skin, thick: (i, k) => R * (k ? 0.15 : 0.6),
      meta: (i, k) => ({ uv: [k, F[i * 2]], info: [a.chain, 0, 0, 0], chainT: [a.t, a.theta, 0, 0], field: [k ? 1 : 0.7, i % 2 ? 0 : 0.5, k ? 0.1 : 0.4, F[i * 2]] })
    })
  }
}

export const STRANDS = { tuft, feather, gill }
