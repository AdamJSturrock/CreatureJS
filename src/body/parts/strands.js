// Strands: tufts of hair or quills (manes, ruffs, beards, tail tufts), feathers and gill plumes.
// Hair is built as locks, not single hairs: tapered three-sided ribbons that lie along the body's
// flow, lift at the tip and gather into clumps, so the silhouette breaks into points like fur.

import { add, sub, scale, mad, dot, cross, norm, perp, len, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { gridNormals, emitGrid, emitSheet, curveLine, scatter, prof, rot } from './kit.js'

const chainLen = c => { let s = 0, p = c.point(0); for (let i = 1; i <= 12; i++) { const q = c.point(i / 12); s += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q } return s }

/** Which way hair runs on a chain: away from the head. Chains that point forward flow backwards. */
function flowOf(chain, t, spec) {
  if (Array.isArray(spec.flow)) return norm(spec.flow)
  const d = chain.dir(clamp(t)), s = spec.flow ?? (d[2] > 0.35 ? -1 : 1)
  return scale(d, s)
}

/** One lock: a three-sided tapered ribbon along a path. Returns nothing; writes to the sink. */
function lock(ctx, root, n, dir, { length, width, lift, droop, curl, rows, skin, chain, t, theta, slot = SLOT.strand, flat = 0.35, target, pull = 0, lie = null, soft = true }) {
  const P = [], M = []
  let p = mad(root, n, -width * 0.6), d = norm(mad(perp(dir, n), n, Math.tan(lift))), prev = p
  const ds = length / rows
  for (let i = 0; i <= rows; i++) {
    // with `lie`, a lock never dips back into a curving body: it keeps a floor that rises to the tip
    if (lie && i) {
      const floor = width * 0.45 + length * Math.tan(lift) * 0.3 * (i / rows) ** 1.5, h = ctx.sdf(p, lie)
      if (h < floor && h > -length) { const g = ctx.grad(p, lie); p = mad(p, g, floor - h); d = norm(sub(p, prev)) }
    }
    prev = p
    // a soft brush: full width most of the way, then a rounded end instead of a needle point
    const s = i / rows, up = perp(n, d), lat = cross(d, up), w = width * (soft ? Math.max(0, 1 - s ** 2.4) ** 0.5 : Math.max(0, 1 - s) ** 0.75) * (i === rows ? 0 : 1)
    P.push(mad(p, lat, w), mad(p, up, w * flat), mad(p, lat, -w), mad(p, up, -w * flat * 0.3))
    M.push(s)
    // gravity, the lift at the tip and the pull towards the clump's tip
    let nd = mad(d, [0, -1, 0], droop * ds / length * 2)
    nd = mad(nd, n, curl * s * s * ds / length * 3)
    if (target && pull) nd = mad(nd, norm(sub(target, p)), pull * s * ds / length * 3)
    d = norm(nd)
    p = mad(p, d, ds)
  }
  const N = gridNormals(P, rows + 1, 4, true)
  // the lock's winding follows the side it was built from: the top normal must point up off the skin
  const flip = dot(N[5], sub(P[5], mad(P[4], sub(P[6], P[4]), 0.5))) < 0
  emitGrid(ctx.sink, P, rows + 1, 4, {
    wrap: true, normals: N, flip, slot, skin,
    meta: (i, k, j) => ({ uv: [j / 4, M[i]], info: [chain, 0, 0, 0], chainT: [t, theta, 0, 0], field: [lerp(0.35, 1, Math.min(1, M[i] * 2.5)), 0, 0.4, M[i]] })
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
  // soft (the default): shorter, broader clumps with rounded ends that lie close; soft: false for quills
  const soft = spec.soft ?? true, short = soft ? 0.72 : 1
  const W = (spec.width ?? prof(spec.length, 0.5, 0.1) * 0.2) * u * (soft ? 1.35 : 1), spacing = (spec.spacing ?? W / u * 0.6) * u
  const max = ctx.lod(spec.count ?? 80, 4, 600), rows = ctx.lod(spec.rows ?? 3.2, 2, 10)
  const roots = scatter(ctx, { chain: chain.id, from, to, theta: spec.theta ?? 0, spread: spec.spread ?? 1.6, spacing: spacing / Math.sqrt(Math.max(0.3, ctx.detail)), max, rng: r })
  const clumps = [], clump = spec.clump ?? 0.5, spray = spec.spray ?? 0
  // every few locks start a clump; the rest lean their tips towards its tip
  for (const q of roots) {
    const f = q.f, len0 = prof(spec.length, f, 0.1) * u * short * (1 + (r.next() - 0.5) * (spec.jitter ?? 0.5)) * (1 - 0.55 * q.edge ** 2)
    const flow = flowOf(chain, q.t, spec), dir = norm(lerp3(perp(flow, q.normal), q.normal, spray))
    q.len = len0; q.dir = dir
    let c = clumps.find(c => len(sub(c.pos, q.pos)) < spacing * 2.6)
    if (!c) { c = { pos: q.pos, tip: mad(mad(q.pos, dir, len0 * 0.9), q.normal, len0 * Math.tan(spec.lift ?? 0.3) * 0.6) }; clumps.push(c) }
    q.clump = c
  }
  for (const q of roots) {
    if (q.len <= 0) continue
    lock(ctx, q.pos, q.normal, q.dir, {
      length: q.len, width: W * (0.7 + r.next() * 0.6) * (q.len / L0 / short) ** 0.3, lift: (spec.lift ?? 0.55) * (soft ? 0.65 : 1) * (0.6 + r.next() * 0.8) + spray * 0.8, soft,
      droop: (spec.droop ?? 0.15) * q.len / L0, curl: (spec.curl ?? 0.25) * (0.6 + r.next() * 0.8), rows, skin: q.skin,
      chain: chain.id, t: q.t, theta: q.theta, slot: SLOT[spec.slot ?? 'strand'], flat: spec.flat ?? 0.5, target: q.clump.tip, pull: clump,
      lie: { chain: chain.id, R: chain.radiusAt(clamp(q.t)), work: ctx.workAt(chain, clamp(q.t)), tubes: ctx.tubesNear(q.pos, q.len * 1.5), ground: true }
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
  const vane = (root, n, dir, L, W, skin, t, theta, asym = 0, lift = 0.12, lie = null) => {
    // a diamond section: two vanes either side of a raised rachis. With `lie` (an anchor) the feather
    // lies on the body: each row is set back on the skin, lifted a little more towards the tip, and the
    // vane bends across the body's curve.
    const P = [], M = []
    let d = norm(mad(perp(dir, n), n, Math.tan(lift))), p = mad(root, n, -W * 0.15)
    const bend = lie ? 1 / Math.max(1e-4, lie.R) : 0
    for (let i = 0; i <= rows; i++) {
      const s = i / rows
      if (lie && i) { const g = ctx.ground(p, n, lie); n = g.normal; p = mad(g.pos, n, W * 0.04 + L * Math.tan(lift) * s * s); d = perp(d, n) }
      const up = perp(n, d), lat = cross(d, up)
      // nearly parallel vanes from a narrow quill to a rounded tip
      const w = W * lerp(0.35, 1, smoothstep(0, 0.25, s)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (s - 0.6) / 0.4) ** 2)) * (i === rows ? 0.05 : 1)
      const sag = w * w * bend * 0.5
      P.push(mad(mad(p, lat, w * (1 - asym)), up, -w * 0.06 - sag), mad(p, up, w * 0.05 + W * 0.02), mad(mad(p, lat, -w * (1 + asym * 0.4)), up, -w * 0.06 - sag), mad(p, up, -w * 0.04))
      M.push(s)
      d = norm(mad(d, n, -(spec.hug ?? 0.2) / rows)); p = mad(p, d, L / rows)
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
  // Contour feathers sit on a staggered lattice in chain coordinates, so they lie in rows like shingles:
  // each row overlaps the next by about half, rows are offset by half a feather, lengths follow the
  // profile and shrink towards the edge of the patch, and a small jitter keeps it from looking printed.
  const theta0 = spec.theta ?? 0, spread = Math.min(spec.spread ?? TAU, TAU), cl = chainLen(chain), budget = (spec.budget ?? 2400) * ctx.detail
  const full = spread >= TAU - 1e-3
  const each = 2 * 4 * rows, max = Math.min(ctx.lod(spec.count ?? 400, 4, 2000), Math.floor(budget / each))
  // how many the patch needs at the asked size; if that is over budget, every feather grows to cover it
  let need = 0
  for (let x = 0; x <= 1;) {
    const t = lerp(from, to, x), Lh = prof(spec.length, x, 0.05) * u, R = Math.max(1e-4, chain.radiusAt(t) * (chain.widthAt(t) + chain.heightAt(t)) / 2)
    need += Math.max(1, Math.round(spread / Math.min(spread, Lh * (spec.across ?? 0.42) / R)))
    x += Math.max(1e-3, Lh * (spec.along ?? 0.45) / (cl * Math.max(1e-6, Math.abs(to - from))))
  }
  const grow = Math.sqrt(Math.max(1, need / max))
  const pts = []
  for (let x = 0, row = 0; x <= 1 && pts.length < max; row++) {
    const t = lerp(from, to, x), Lh = prof(spec.length, x, 0.05) * u * grow, R = Math.max(1e-4, chain.radiusAt(t) * (chain.widthAt(t) + chain.heightAt(t)) / 2)
    const dth = Math.min(spread, (Lh * (spec.across ?? 0.42)) / R), m = Math.max(1, Math.round(spread / dth))
    for (let j = 0; j < m; j++) {
      const f = (j + (row % 2) * 0.5) / m, theta = theta0 + (full ? f * TAU : (f - 0.5) * spread) + (r.next() - 0.5) * dth * 0.3
      const edge = full ? Math.abs(x - 0.5) * 2 : Math.max(Math.abs(x - 0.5) * 2, Math.abs(f - 0.5) * 2)
      pts.push({ t: clamp(t + (r.next() - 0.5) * 0.15 * Lh / cl), theta, x, edge })
    }
    x += Math.max(1e-3, Lh * (spec.along ?? 0.45) / (cl * Math.max(1e-6, Math.abs(to - from))))
  }
  // root first, so later rows lie over earlier ones in the same way on every machine
  for (const q of pts.slice(0, max)) {
    const g = ctx.surf(chain, q.t, q.theta), L = prof(spec.length, q.x, 0.05) * u * grow * (1 + (r.next() - 0.5) * 0.2) * (1 - 0.35 * q.edge ** 3)
    const W = (spec.width !== undefined ? spec.width * u : L * 0.55) * (1 + (r.next() - 0.5) * 0.15)
    const lie = { chain: chain.id, t: q.t, theta: q.theta, R: chain.radiusAt(q.t) * (chain.widthAt(q.t) + chain.heightAt(q.t)) / 2, work: ctx.workAt(chain, q.t), tubes: ctx.tubesNear(g.pos, L * 1.5), ground: true }
    vane(g.pos, g.normal, flowOf(chain, q.t, spec), L, W, ctx.skinAt(chain, q.t), q.t, q.theta, 0, (spec.lift ?? 0.07) + q.edge * 0.12, lie)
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
  const dir = ctx.outward(a, spec.dir ? norm(spec.dir) : norm(mad(mad(a.normal, a.along, spec.lean ?? -0.9), a.side, (spec.splay ?? 0) * sign)), L, L * 0.3)
  const line = curveLine(mad(a.pos, dir, -R * 2), dir, spec.bend ?? [0, -1, 0], L, { curve: spec.curve ?? 0.9, curl: 0.5, steps: rows })
  // the stalk
  const P = []
  for (let i = 0; i <= rows; i++) {
    const c = line.p[i], d = line.d[i], b = line.b[i], lat = cross(d, b), r = R * Math.max(0.03, 1 - i / rows) ** 0.8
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
      // barbs lean towards the tip and hang under their own weight
      const out = norm(mad(mad(mad(scale(lat, side), d, 0.5), b, 0.2), [0, -1, 0], (spec.droop ?? 0.6) * (0.4 + s)))
      Q.push(c, mad(c, out, reach))
      F.push(s, s)
    }
    emitSheet(ctx.sink, Q, steps + 1, 2, {
      slot, skin: a.skin, thick: (i, k) => R * (k ? 0.15 : 0.6),
      meta: (i, k) => ({ uv: [k, F[i * 2]], info: [a.chain, 0, 0, 0], chainT: [a.t, a.theta, 0, 0], field: [k ? 1 : 0.7, i % 2 ? 0 : 0.5, k ? 0.1 : 0.4, F[i * 2]] })
    })
  }
}

/**
 * Tendrils: beards, whiskers, chin filaments, trailing threads. Thin tubes that leave the skin, hang
 * under gravity (droop), wave a little (curl) and taper to nothing, optionally with a glowing bead at
 * the tip (glow). Packed over a patch (from, to, theta, spread) or, with t, in a fringe round the chain.
 * length and radius may be profiles over the patch.
 */
export function tendril(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], r = ctx.rng('tendril')
  const n = ctx.lod(spec.count ?? 24, 2, 400), rows = ctx.lod(spec.rows ?? 8, 4, 16), sides = ctx.lod(spec.sides ?? 4, 3, 6)
  let roots
  if (spec.t !== undefined) {
    roots = Array.from({ length: n }, (_, i) => {
      const f = n > 1 ? i / (n - 1) : 0.5, theta = (spec.theta ?? Math.PI) + (f - 0.5) * (spec.spread ?? 1.5) + (r.next() - 0.5) * 0.1
      const g = ctx.surf(chain, spec.t + (r.next() - 0.5) * (spec.jitter ?? 0.04), theta)
      return { pos: g.pos, normal: g.normal, t: spec.t, theta, skin: ctx.skinAt(chain, spec.t), f, edge: Math.abs(f - 0.5) * 2 }
    })
  } else {
    const L0 = prof(spec.length, 0.5, 0.2) * u
    roots = scatter(ctx, { chain: chain.id, from: spec.from ?? 0.6, to: spec.to ?? 1, theta: spec.theta ?? Math.PI, spread: spec.spread ?? 1.5, spacing: (spec.spacing ?? 0.04) * L0 / 0.2 * 0.2, max: n, rng: r })
  }
  const slot = SLOT[spec.slot ?? 'flesh'], droop = spec.droop ?? 1, lift = spec.lift ?? 0.5
  for (const q of roots) {
    const L = prof(spec.length, q.f, 0.2) * u * (1 + (r.next() - 0.5) * (spec.vary ?? 0.5)) * (1 - 0.35 * q.edge ** 2), R = prof(spec.radius, q.f, 0.006) * u
    if (L <= 0) continue
    const flow = flowOf(chain, q.t, spec), side = norm(cross(q.normal, flow)), wave = (r.next() - 0.5) * 2 * (spec.curl ?? 0.4), ph = r.next() * TAU
    let p = mad(q.pos, q.normal, -R * 1.5), d = norm(mad(perp(flow, q.normal), q.normal, Math.tan(lift))), tip = null
    const P = [], M = []
    for (let i = 0; i <= rows; i++) {
      const s = i / rows, b = perp(side, d), lat = cross(d, b), rr = R * Math.max(0, 1 - s) ** 1.3 * (i === rows ? 0 : 1)
      for (let k = 0; k < sides; k++) { const a = k / sides * TAU; P.push(add(p, add(scale(b, rr * Math.cos(a)), scale(lat, rr * Math.sin(a))))) }
      M.push(s)
      if (i === rows) tip = { p, d }
      // gravity takes over along the length; a slow lateral wave keeps them from hanging like wires
      d = norm(add(mad(d, [0, -1, 0], droop * (0.25 + s) * 2 / rows), scale(side, wave * Math.sin(ph + s * 5) * 1.5 / rows)))
      p = mad(p, d, L / rows)
    }
    const N = gridNormals(P, rows + 1, sides, true), mid = P.slice(sides, 2 * sides).reduce((m, x) => add(m, scale(x, 1 / sides)), [0, 0, 0]), flip = dot(N[sides], sub(P[sides], mid)) < 0
    emitGrid(ctx.sink, P, rows + 1, sides, { wrap: true, normals: N, flip, slot, skin: q.skin, meta: (i, k, j) => ({ uv: [j / sides, M[i]], info: [chain.id, 0, 0, 0], chainT: [q.t, q.theta, 0, 0], field: [lerp(0.5, 1, M[i]), 0, clamp(0.4 - M[i] * 0.35), M[i]] }) })
    if (spec.glow) {
      // a bead at the tip in the glow slot
      // the bead sits on the tendril's own tip, swallowing its last fine rings
      const B = R * (spec.bead ?? 1.6), c = mad(tip.p, tip.d, B * 0.2), Q = [], rowsB = 3
      for (let i = 0; i <= rowsB; i++) { const a = i / rowsB * Math.PI, rr = Math.sin(a) * B, h = -Math.cos(a) * B; for (let k = 0; k < sides + 1; k++) { const ph2 = k / (sides + 1) * TAU, bb = perp(side, tip.d), ll = cross(tip.d, bb); Q.push(add(mad(c, tip.d, h), add(scale(bb, rr * Math.cos(ph2)), scale(ll, rr * Math.sin(ph2))))) } }
      const NB = gridNormals(Q, rowsB + 1, sides + 1, true), fl = dot(NB[sides + 1], sub(Q[sides + 1], c)) < 0
      emitGrid(ctx.sink, Q, rowsB + 1, sides + 1, { wrap: true, normals: NB, flip: fl, slot: SLOT.gel, skin: q.skin, meta: () => ({ info: [chain.id, 0, 0, 0], chainT: [q.t, q.theta, 0, 0], field: [1, 0, 0.3, 1] }) })
    }
  }
}

export const STRANDS = { tuft, feather, gill, tendril }
