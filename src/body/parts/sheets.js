// Soft sheets: membranes between bones, pleated fins along a chain, fan fins, frills and hoods
// round a neck, and ears. Each is two faces of one surface with a thickness that falls to the
// edge, so light comes through (field thickness) and the margin is a clean edge.

import { add, sub, scale, mad, dot, cross, norm, perp, len, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { emitSheet, prof, rot, bump, wobble, ruffle, edgeThin } from './kit.js'

const idOf = c => typeof c === 'number' ? c : c.id
const chainLen = c => { let s = 0, p = c.point(0); for (let i = 1; i <= 12; i++) { const q = c.point(i / 12); s += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q } return s }

/**
 * A membrane stretched between two or more chains (arm and fingers, leg and flank, rays of a fin).
 * edges: [{ chain, from = 0, to = 1, theta, lift }] in order across the sheet. With theta the edge runs
 * on that chain's skin instead of its centre line. The free edge sags between bones (scallop), the
 * sheet bellies (billow), veins branch twice on their way out and taper (veins, vein), and `windows`
 * oval holes per panel open near the margin, graded in size.
 */
export function membrane(ctx, spec) {
  const { plan } = ctx, u = plan.unit, edges = (spec.edges ?? []).map(e => ({ ...e, chain: plan.chains[idOf(e.chain)] }))
  if (edges.length < 2) throw new TypeError('membrane needs two edges')
  const windows = spec.windows ?? 0
  const rows = ctx.lod(Math.max(spec.rows ?? 10, windows ? 14 : 0), 4, 48), cols = ctx.lod(Math.max(spec.cols ?? 7, windows * 4), 3, 40), r = ctx.rng('membrane')
  const scallop = spec.scallop ?? 0.22, billow = spec.billow ?? 0.06, veins = spec.veins ?? 3, vein = spec.vein ?? 1.6
  const th = (spec.thickness ?? 0.0018) * u, wob = wobble(r, 6)
  // An edge on a chain's centre line attaches at the chain's skin on the side that faces its neighbour,
  // so a web between thick limbs grows from them instead of running through them.
  const edge = (e, s, toward) => {
    const t = lerp(e.from ?? 0, e.to ?? 1, s)
    if (e.theta !== undefined) return ctx.surf(e.chain, t, e.theta).pos
    const c = e.chain.point(t)
    if (!toward || e.chain.build === 'bones') return c
    const d = perp(sub(toward, c), e.chain.dir(t)), r = e.chain.radiusAt(t) * Math.min(e.chain.widthAt(t), e.chain.heightAt(t))
    return mad(c, d, r * (e.lift ?? 0.85))
  }
  // Veins wander and fork at their own places, thinning after each fork, so no two panels match
  // and nothing lines up like grain. Each branch: where it starts, its path across the panel, its width.
  const veinsOf = rr => {
    const out = []
    const grow = (s0, v0, w, depth, drift) => {
      const wob = wobble(rr, 5), amp = (0.18 + rr.next() * 0.2) / (veins + 1), ph = rr.next()
      const path = s => v0 + drift * (s - s0) + amp * wob(ph + s * 0.9) * Math.min(1, (s - s0) * 4)
      out.push({ s0, path, w })
      if (depth < 2) {
        const sf = s0 + 0.18 + rr.next() * 0.3
        if (sf < 0.85) for (const k of [-1, 1]) if (depth === 0 || rr.chance(0.6)) grow(sf, path(sf), w * 0.68, depth + 1, drift + k * (0.25 + rr.next() * 0.35) / (veins + 1))
      }
    }
    for (let j = 1; j <= veins; j++) grow(0, j / (veins + 1) + (rr.next() - 0.5) * 0.3 / (veins + 1), 0.55 / cols + 0.025, 0, (rr.next() - 0.5) * 0.15 / (veins + 1))
    return out
  }
  const veinOf = list => (v, s) => {
    let best = 0
    for (const b of list) if (s >= b.s0) best = Math.max(best, bump(v - b.path(s), b.w * (1 - 0.5 * s)) * (1 - 0.55 * s) * (b.w * cols * 1.6))
    return Math.min(1, Math.max(best, bump(v, 0.9 / cols), bump(v - 1, 0.9 / cols)))
  }
  for (let p = 0; p < edges.length - 1; p++) {
    const A = edges[p], B = edges[p + 1], P = [], S = [], F = [], veinAt = veinOf(veinsOf(ctx.rng('veins' + p)))
    const span = len(sub(edge(A, 1), edge(B, 1)))
    // the sheet's own normal, from the middle of the patch
    const n0 = norm(cross(sub(edge(B, 0.5), edge(A, 0.5)), sub(mix3(edge(A, 0.9), edge(B, 0.9), 0.5), mix3(edge(A, 0.1), edge(B, 0.1), 0.5))))
    const holes = Array.from({ length: windows }, (_, j) => {
      const g = 1 - 0.35 * Math.abs((j + 0.5) / windows - 0.5) * 2
      return { v: (j + 0.5) / windows + (r.next() - 0.5) * 0.15 / windows, s: 0.7 + (r.next() - 0.5) * 0.1, a: 0.3 / windows * g, b: 0.11 * g }
    })
    const sA = [], sB = []
    for (let i = 0; i <= rows; i++) { const s = i / rows; sA.push(ctx.skinAt(A.chain, lerp(A.from ?? 0, A.to ?? 1, s))); sB.push(ctx.skinAt(B.chain, lerp(B.from ?? 0, B.to ?? 1, s))) }
    const at = (v, sn) => {
      const sag = Math.sin(Math.PI * v) ** 1.2, reach = 1 - scallop * sag * (1 + 0.15 * wob(p * 0.37 + v)), s = sn * reach
      const ca = A.chain.point(lerp(A.from ?? 0, A.to ?? 1, s)), cb = B.chain.point(lerp(B.from ?? 0, B.to ?? 1, s))
      const q = mix3(edge(A, s, cb), edge(B, s, ca), v)
      return { pos: mad(q, n0, billow * span * sag * Math.sin(Math.PI * Math.min(1, s * 1.1)) ** 0.7), s }
    }
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
      let v = k / cols, sn = i / rows, hole = false, rim = 0
      // a vertex inside a window moves to its rim; quads wholly inside are left out
      for (const h of holes) {
        const dv = (v - h.v) / h.a, ds = (sn - h.s) / h.b, e = Math.hypot(dv, ds)
        if (e < 1) { hole = true; v = h.v + dv / Math.max(e, 1e-6) * h.a; sn = h.s + ds / Math.max(e, 1e-6) * h.b }
        rim = Math.max(rim, 1 - smoothstep(1, 1.6, Math.max(e, 1)))
      }
      const g = at(v, sn)
      P.push(g.pos)
      F.push({ s: g.s, v, vt: veinAt(v, g.s), hole, rim })
      S.push(ctx.mixSkin([[sA[i], 1 - v], [sB[i], v]]))
    }
    const W = cols + 1
    emitSheet(ctx.sink, P, rows + 1, W, {
      slot: SLOT.membrane, skinAt: (i, k) => S[i * W + k],
      skip: (i, k) => F[i * W + k].hole && F[i * W + k + 1].hole && F[(i + 1) * W + k].hole && F[(i + 1) * W + k + 1].hole,
      // veins stand proud of both faces in proportion to the panel, so they read at any thickness
      thick: (i, k) => { const f = F[i * W + k]; return (th * (0.6 + f.rim * 0.8) + f.vt * Math.max(th * vein, span * 0.005 * vein / 1.6)) * edgeThin(i / rows) },
      meta: (i, k) => { const f = F[i * W + k]; return { uv: [f.v, f.s], info: [A.chain.id, B.chain.id, f.v, 0], chainT: [lerp(A.from ?? 0, A.to ?? 1, f.s), 0, lerp(B.from ?? 0, B.to ?? 1, f.s), 0], field: [1, f.vt, clamp(0.08 + 0.6 * f.vt + 0.3 * f.rim), f.s] } }
    })
  }
}
const mix3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]

/**
 * A ribbon fin along a chain: root on the skin at theta (0 top, PI under, +-PI/2 the sides),
 * height a profile over the fin, swept back by lean, folded in pleats with a ray on every fold,
 * the edge scalloped between rays. cup bends the whole fin sideways.
 */
export function fin(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const from = spec.from ?? 0, to = spec.to ?? 1, theta = spec.theta ?? 0, L = chainLen(chain) * Math.abs(to - from)
  const pleats = spec.pleats ?? 0, rays = spec.rays ?? Math.max(pleats * 2, Math.round(L / ((spec.height ? prof(spec.height, 0.5) : 0.1) * u) * 3)), scallop = spec.scallop ?? 0.12
  const rows = ctx.lod(Math.max(spec.rows ?? 14, rays * 2.2, pleats * 5), 4, 160), cols = ctx.lod(spec.cols ?? 4, 2, 12)
  const th = (spec.thickness ?? 0.005) * u, lean = spec.lean ?? 0.6, cup = spec.cup ?? 0, pleat = spec.pleat ?? 0.12
  // the hem ruffles at several scales, from nothing at the root to its full swing at the edge
  const r = ctx.rng('fin'), hm = prof(spec.height, 0.5, 0.1) * u, waves = L / (hm * 1.4), swing = ruffle(r, waves, rows / 3), rag = ruffle(r, waves * 1.7, rows / 3), amp = spec.ruffle ?? 0.14
  const P = [], F = [], S = []
  for (let i = 0; i <= rows; i++) {
    const s = i / rows, t = lerp(from, to, s), g = ctx.surf(chain, t, theta), d = chain.dir(t), side = norm(cross(g.normal, d))
    const h = prof(spec.height, s, 0.1) * u * Math.min(1, s * 12, (1 - s) * 12 + (spec.blunt ?? 0)), ray = Math.abs(Math.cos(Math.PI * rays * s))
    const edgeDip = (1 - scallop * (1 - ray ** 0.5)) * (1 + amp * 0.6 * rag(s))
    S.push(ctx.skinAt(chain, t))
    for (let k = 0; k <= cols; k++) {
      const v = k / cols, hv = h * v * (k === cols ? edgeDip : lerp(1, edgeDip, v * v))
      let q = mad(mad(g.pos, g.normal, hv - th * 2), d, -lean * hv * (spec.flip ? -1 : 1))
      q = mad(q, side, (pleat * h * v ** 0.8 * Math.sin(TAU * pleats * s) + cup * h * v * v + amp * h * v * v * swing(s)))
      P.push(q); F.push({ s, v, ray: ray ** 6 })
    }
  }
  const W = cols + 1
  emitSheet(ctx.sink, P, rows + 1, W, {
    slot: SLOT.membrane, skinAt: i => S[i],
    thick: (i, k) => { const f = F[i * W + k]; return th * (1 + 5 * (1 - f.v) ** 4 + 1.5 * f.ray) * edgeThin(f.v) },
    meta: (i, k) => { const f = F[i * W + k]; return { uv: [f.s, f.v], info: [chain.id, 0, 0, 0], chainT: [lerp(from, to, f.s), theta, 0, 0], field: [lerp(0.5, 1, f.v), f.ray, clamp(0.2 + 0.6 * f.ray + 0.4 * (1 - f.v) ** 3), f.v] } }
  })
}

/**
 * A fan of rays from one root: pectoral fins, tail fans, crests. Rays spread `spread` radians in the
 * plane of dir and `width` (a direction, default along the chain). Pleated at the rays, scalloped between.
 */
export function fan(ctx, spec) {
  const { plan } = ctx, u = plan.unit, a = ctx.anchor(spec), sign = a.theta < 0 ? -1 : 1
  const L = spec.length * u, spread = spec.spread ?? 1.2, rays = spec.rays ?? 7, scallop = spec.scallop ?? 0.14, pleat = spec.pleat ?? 0.05, cup = spec.cup ?? 0.1
  const d = ctx.outward(a, spec.dir ? norm(spec.dir) : norm(mad(mad(a.normal, a.along, spec.lean ?? -0.8), a.side, (spec.splay ?? 0) * sign)), L, L * 0.3)
  const w = perp(spec.width ?? a.along, d), nf = cross(d, w)
  const rows = ctx.lod(spec.rows ?? 6, 3, 20), cols = ctx.lod(Math.max(spec.cols ?? 10, rays * 2), 4, 64), th = (spec.thickness ?? 0.004) * u
  const rg = ctx.rng('fan'), swing = ruffle(rg, rays * 0.6, cols / 3), amp = spec.ruffle ?? 0.1
  const P = [], F = []
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
    const v = k / cols, al = (v - 0.5) * spread, ray = Math.abs(Math.cos(Math.PI * rays * v)) ** 0.5
    const reach = prof(spec.profile, v, 1 - 0.3 * (2 * v - 1) ** 2) * (1 - scallop * (1 - ray))
    const r = lerp(0.12, 1, i / rows) * L * (i === rows ? reach : lerp(1, reach, (i / rows) ** 2)), dir = rot(d, nf, al)
    P.push(mad(mad(a.pos, dir, r - th * 3), nf, r * (pleat * Math.sin(Math.PI * rays * v) + cup * r / L + amp * (r / L) * swing(v))))
    F.push({ v, s: i / rows, ray: ray ** 12 })
  }
  const W = cols + 1
  emitSheet(ctx.sink, P, rows + 1, W, {
    slot: SLOT.membrane, skin: a.skin,
    thick: (i, k) => { const f = F[i * W + k]; return th * (1 + 4 * (1 - f.s) ** 3 + 1.5 * f.ray) * edgeThin(f.s) },
    meta: (i, k) => { const f = F[i * W + k]; return { uv: [f.v, f.s], info: [a.chain, 0, 0, 0], chainT: [a.t, a.theta, 0, 0], field: [lerp(0.6, 1, f.s), f.ray, clamp(0.2 + 0.6 * f.ray + 0.3 * (1 - f.s) ** 3), f.s] } }
  })
}

/**
 * A frill round a neck. A ruff: root ring at t across `span` radians centred on theta, standing out
 * `length` (a profile round the ring) and leaning `tilt` towards the head (+) or tail (-).
 * A hood: give from and to, and two ribbed sheets spread from the sides of the neck, cupped forward.
 */
export function frill(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  if (spec.from !== undefined) {
    for (const s of [1, -1]) fin(ctx, { ...spec, theta: s * (spec.theta ?? 1.85), height: spec.length ?? spec.height, lean: spec.lean ?? -0.15, cup: (spec.cup ?? 0.35) * s * -1, pleats: spec.pleats ?? 0, rays: spec.rays ?? 5, blunt: 0.5, flip: false })
    return
  }
  const t = spec.t ?? 0.8, span = spec.span ?? 4.4, th0 = spec.theta ?? 0, rays = spec.rays ?? 9, scallop = spec.scallop ?? 0.18, pleat = spec.pleat ?? 0.08
  const tilt = spec.tilt ?? 0.4, rows = ctx.lod(spec.rows ?? 5, 3, 16), cols = ctx.lod(Math.max(spec.cols ?? 18, rays * 3), 6, 96), th = (spec.thickness ?? 0.004) * u
  const d = chain.dir(t), skin = ctx.skinAt(chain, t), P = [], F = []
  const rg = ctx.rng('frill'), swing = ruffle(rg, rays * 0.7, cols / 3), rag = ruffle(rg, rays * 1.3, cols / 3), amp = spec.ruffle ?? 0.12
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
    const v = k / cols, theta = th0 + (v - 0.5) * span, g = ctx.surf(chain, t, theta), ray = Math.abs(Math.cos(Math.PI * rays * v)) ** 0.5
    const L = prof(spec.length, v, 0.15) * u * (1 - scallop * (1 - ray)) * (1 + amp * 0.5 * rag(v)) * Math.min(1, Math.sin(Math.PI * v) * 4 + (span >= TAU - 0.01 ? 1 : 0)), s = i / rows
    const out = norm(mad(g.normal, d, tilt)), r = s * L
    P.push(mad(mad(mad(g.pos, g.normal, -th * 2), out, r), d, r * (pleat * Math.sin(Math.PI * rays * v) + amp * s * swing(v))))
    F.push({ v, s, ray: ray ** 12, theta })
  }
  const W = cols + 1
  emitSheet(ctx.sink, P, rows + 1, W, {
    slot: SLOT.membrane, skin,
    thick: (i, k) => { const f = F[i * W + k]; return th * (1 + 5 * (1 - f.s) ** 3 + 1.5 * f.ray) * edgeThin(f.s) },
    meta: (i, k) => { const f = F[i * W + k]; return { uv: [f.v, f.s], info: [chain.id, 0, 0, 0], chainT: [t, f.theta, 0, 0], field: [lerp(0.55, 1, f.s), f.ray, clamp(0.2 + 0.6 * f.ray + 0.3 * (1 - f.s) ** 3), f.s] } }
  })
}

/**
 * An ear: thick at the root, cupped, thin at the margin, with an inner face (region 'earInner').
 * On a chain with role 'ear' it follows that chain and its bones; elsewhere it stands from its anchor.
 */
export function ear(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], own = chain.role === 'ear'
  const a = ctx.anchor(own ? { ...spec, t: spec.t ?? 0 } : spec), sign = a.theta < 0 ? -1 : 1
  const L = (spec.length ?? chainLen(chain) / u) * u, Wd = (spec.width ?? spec.length * 0.55) * u, T = (spec.thickness ?? spec.length * 0.08) * u
  const cup = spec.cup ?? 0.55, tip = spec.tip ?? 0.2, fold = spec.fold ?? 0, inner = ctx.region(spec.region ?? 'earInner')
  const rows = ctx.lod(spec.rows ?? 8, 4, 24), cols = ctx.lod(spec.cols ?? 7, 4, 20)
  let d = spec.dir ? norm(spec.dir) : norm(mad(mad(a.normal, a.along, spec.lean ?? -0.5), a.side, (spec.splay ?? 0.3) * sign))
  // the ear's face looks forward and out
  const face0 = perp(spec.face ?? mad(a.along, a.side, sign * 0.4), d)
  const P = [], F = [], S = []
  for (let i = 0; i <= rows; i++) {
    const s = i / rows
    let c, dir, fc
    if (own) { c = chain.point(s); dir = chain.dir(s); fc = perp(face0, dir) } else { dir = rot(d, norm(cross(d, face0)), -(spec.curve ?? 0.25) * s); c = mad(mad(a.pos, d, -T), dir, s * L); fc = perp(face0, dir) }
    if (fold && s > 0.6) { const f = smoothstep(0.6, 1, s); c = mad(c, fc, -fold * L * 0.25 * f * f) }
    const lat = cross(dir, fc), hw = Wd / 2 * (s < 0.3 ? lerp(0.6, 1, s / 0.3) : Math.max(0, 1 - ((s - 0.3) / 0.7) ** (1.6 + tip * 2)) ** (0.55 + tip * 0.3))
    S.push(own ? ctx.skinAt(chain, s) : a.skin)
    for (let k = 0; k <= cols; k++) {
      const w = k / cols * 2 - 1, cu = cup * (1 + 2.4 * (1 - s) ** 2)
      P.push(mad(mad(c, lat, w * hw), fc, -cu * hw * w * w * 0.8))
      F.push({ s, w })
    }
  }
  const W = cols + 1
  emitSheet(ctx.sink, P, rows + 1, W, {
    slot: SLOT.flesh, skinAt: i => S[i],
    thick: (i, k) => { const f = F[i * W + k]; return Math.max(T * 0.04, T * (1 - f.s) ** 1.4 * (1 - f.w * f.w) ** 0.6) },
    meta: (i, k, j, back) => { const f = F[i * W + k]; return { uv: [(f.w + 1) / 2, f.s], info: [a.chain, 0, 0, back ? 0 : inner], chainT: [a.t, a.theta, 0, 0], field: [back ? 1 : lerp(0.45, 0.9, f.s * (1 - f.w * f.w * 0.5)), 0, clamp(0.15 + (1 - f.s) * 0.5), f.s] } }
  })
}

export const SHEETS = { membrane, fin, fan, frill, ear }
