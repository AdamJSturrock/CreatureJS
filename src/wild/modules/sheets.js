// Thin parts for wild animals, taken from the veilray and casquewing sculpts and made general:
//   wingsheet   a cambered membrane between a leading and a trailing edge: rounded spar, a wedge that
//               lets a fleshy root thin into the membrane, raised veins, real open windows, or a thick
//               domed blade with windows (a hollow casque)
//   ribbon      a leaf-shaped strap that twists along a chain, with a midrib and blade edges
//   featherfan  a fan of stiff feathers from the end of a chain, coloured root to rim
// Lengths are builder units. Sheets that are not laid along a chain carry `at` and a copy `o` of the
// same point, so the plan's scale and offset can be recovered when they build.

import { add, sub, scale, mad, mix, norm, cross, dot, perp, len, dist, lerp, clamp, smoothstep, sampleCurve, sampleList } from '../../core/math.js'
import { definePart } from '../../body/parts/index.js'
import { gridNormals, rot, prof } from '../../body/parts/kit.js'
import { SLOT } from '../../body/sink.js'

/**
 * Write a two-faced sheet round a grid of mid-surface points.
 * P, H: rows * cols points (metres) and half thicknesses. up(i, k): the side that is the front.
 * opts: skip(i, k) leaves a quad out, slot(i, k) per quad, skin(i, k), meta(i, k, back) -> { uv, chainT, info, field },
 *       wall(i, k, ni, nk) -> true to close the edge towards a missing neighbour (hole rims).
 */
export function emitSheet2(sink, P, H, rows, cols, opts) {
  let N = gridNormals(P, rows, cols)
  let s = 0
  for (let i = 0; i < N.length; i++) s += dot(N[i], opts.up(Math.floor(i / cols), i % cols))
  const flip = s < 0
  if (flip) N = N.map(n => scale(n, -1))
  const F = P.map((p, i) => mad(p, N[i], H[i])), B = P.map((p, i) => mad(p, N[i], -H[i]))
  const orient = (G, sign) => { const g = gridNormals(G, rows, cols); return g.map((n, i) => dot(n, N[i]) * sign < 0 ? scale(n, -1) : n) }
  const NF = orient(F, 1), NB = orient(B, -1)
  const f0 = sink.count
  for (let i = 0; i < P.length; i++) sink.vert(F[i], NF[i], opts.skin(Math.floor(i / cols), i % cols), opts.meta(Math.floor(i / cols), i % cols, false))
  const b0 = sink.count
  for (let i = 0; i < P.length; i++) sink.vert(B[i], NB[i], opts.skin(Math.floor(i / cols), i % cols), opts.meta(Math.floor(i / cols), i % cols, true))
  const kept = (i, k) => i >= 0 && k >= 0 && i < rows - 1 && k < cols - 1 && !(opts.skip?.(i, k))
  for (let i = 0; i < rows - 1; i++) for (let k = 0; k < cols - 1; k++) {
    if (!kept(i, k)) continue
    const a = i * cols + k, b = a + 1, c = b + cols, d = a + cols, slot = opts.slot(i, k)
    if (!flip) { sink.quad(f0 + a, f0 + b, f0 + c, f0 + d, slot); sink.quad(b0 + a, b0 + d, b0 + c, b0 + b, slot) }
    else { sink.quad(f0 + a, f0 + d, f0 + c, f0 + b, slot); sink.quad(b0 + a, b0 + b, b0 + c, b0 + d, slot) }
    if (!opts.wall) continue
    // Close the rim where a neighbour is missing, so holes have a real edge.
    const edges = [[0, -1, a, b], [1, 0, b, c], [0, 1, c, d], [-1, 0, d, a]]
    const centre = scale(add(add(P[a], P[b]), add(P[c], P[d])), 0.25)
    for (const [dk, di, e0, e1] of edges) {
      const ni = i + di, nk = k + dk
      if (kept(ni, nk) || !opts.wall(i, k, ni, nk)) continue
      if (H[e0] + H[e1] < 1e-7) continue
      const out = perp(sub(scale(add(P[e0], P[e1]), 0.5), centre), N[e0])
      const q = [F[e0], F[e1], B[e1], B[e0]], v = q.map((p, j) => sink.vert(p, out, opts.skin(Math.floor([e0, e1, e1, e0][j] / cols), [e0, e1, e1, e0][j] % cols), opts.meta(Math.floor([e0, e1, e1, e0][j] / cols), [e0, e1, e1, e0][j] % cols, j > 1)))
      const n = cross(sub(q[1], q[0]), sub(q[3], q[0]))
      if (dot(n, out) > 0) sink.quad(v[0], v[1], v[2], v[3], opts.slot(i, k)); else sink.quad(v[0], v[3], v[2], v[1], opts.slot(i, k))
    }
  }
}

/**
 * Part 'wingsheet': a cambered membrane between a leading and a trailing edge, with a rounded
 * spar along the leading edge and open windows near the trailing edge. Points are builder units.
 * spec: le, te (stations root to tip), t (wing chain t per station), spar (spar radius per station),
 *   skin (membrane thickness), camber (share of chord), windows [[s, v, a, b]] (s span 0..1, v chord 0..1,
 *   a, b semi-axes along span and chord), rim (raised rim height), body (chain id) with bodyT [front, back]
 *   and bodyMix (weight per station), sparSlot ('flesh' paints the spar like the body), ribs (count of raised veins),
 *   o (copy of `at` before scaling, to recover the plan's offset).
 *   ribs, cross (counts of raised veins along and across the sheet), ribEvery, crossEvery (veins on every nth grid column
 *   and row instead, crisp at any detail), ribH (their height), veinShade (how much darker they are),
 *   wedge, wedgeTo (per station): a thick wedge from the leading edge to wedgeTo of the chord, painted with the spar,
 *   so a fleshy wing root thins smoothly into the membrane.
 *   thickness: the light-through value for the whole sheet (0 clear .. 1 thick), instead of one from its own thickness.
 *   across { chain, t }: the trailing edge's own chain (t per station); skin weights move from the leading chain to it
 *   across the chord, so a panel between two fingers follows both.
 *   sag: the free outer edge bows in towards the root by this share of the chord (gliding skins).
 *   helm { edge, reach, dome }: a thick blade instead of a membrane, spar giving the half thickness at the base and edge at the rim
 *   (dome: an exponent for a rounded section instead of a linear fall),
 *   closed all round. slot (one slot for the whole sheet), along [base, rim] for the along channel (hard colour).
 */
function wingsheet(ctx, spec) {
  const { plan, sink } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const shift = sub(spec.at, scale(spec.o, u)), W = p => add(scale(p, u), shift)
  const LE = spec.le.map(W), TE = spec.te.map(W)
  const NS = ctx.lod(spec.rows ?? 44, 10, 160), NC = ctx.lod(spec.cols ?? 14, 6, 48), rows = NS + 1, cols = NC + 1
  const S = Array.from({ length: rows }, (_, i) => 1 - (1 - i / NS) ** 1.12)
  const V = Array.from({ length: cols }, (_, k) => 0.5 - 0.5 * Math.cos(Math.PI * k / NC))
  const arc = [0], AN = 160
  for (let j = 1; j <= AN; j++) arc.push(arc[j - 1] + dist(sampleCurve(LE, j / AN), sampleCurve(LE, (j - 1) / AN)))
  const arcAt = s => { const x = clamp(s) * AN, i = Math.min(AN - 1, Math.floor(x)); return lerp(arc[i], arc[i + 1], x - i) }
  const sOf = a => { let lo = 0, hi = AN; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arc[m] < a) lo = m; else hi = m } return clamp((lo + clamp((a - arc[lo]) / Math.max(1e-9, arc[hi] - arc[lo]))) / AN) }
  const station = s => {
    const le = sampleCurve(LE, s), te = sampleCurve(TE, s), c = sub(te, le), chord = len(c)
    const d = norm(sub(sampleCurve(LE, Math.min(1, s + 0.01)), sampleCurve(LE, Math.max(0, s - 0.01))))
    let up = norm(cross(d, chord > 1e-9 ? scale(c, 1 / chord) : [0, 0, -1]))
    if (up[1] < 0) up = scale(up, -1)
    return { le, te, chord, up, d }
  }
  const win = (spec.windows ?? []).map(([s, v, a, b]) => ({ s, v, a: a * u, b: b * u, arc: arcAt(s) }))
  const ell = (s, v, chord) => {
    let e = 1e9, w = -1
    const as = arcAt(s)
    for (let j = 0; j < win.length; j++) { const o = win[j], q = Math.hypot((as - o.arc) / o.a, (v - o.v) * chord / o.b); if (q < e) { e = q; w = j } }
    return { e, w }
  }
  const st = S.map(station)
  const sv = []
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) sv.push([S[i], V[k]])
  const skip = new Uint8Array(NS * NC)
  if (win.length) for (let i = 0; i < NS; i++) for (let k = 0; k < NC; k++) {
    const s = (S[i] + S[i + 1]) / 2, v = (V[k] + V[k + 1]) / 2
    if (ell(s, v, station(s).chord).e < 1) skip[i * NC + k] = 1
  }
  // Snap the vertices on a hole's border on to its ellipse.
  const quadState = (i, k) => i < 0 || k < 0 || i >= NS || k >= NC ? 0 : skip[i * NC + k] ? 2 : 1
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) {
    let a = 0, b = 0
    for (const [di, dk] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) { const q = quadState(i + di, k + dk); if (q === 1) a++; else if (q === 2) b++ }
    if (!a || !b) continue
    const [s, v] = sv[i * cols + k], { e, w } = ell(s, v, st[i].chord), o = win[w]
    if (e < 1e-6) continue
    const as = o.arc + (arcAt(s) - o.arc) / e, s2 = sOf(as), c2 = station(s2).chord
    sv[i * cols + k] = [s2, clamp(o.v + (v - o.v) * st[i].chord / e / Math.max(1e-9, c2))]
  }
  const camber = spec.camber ?? 0.03, mem = (spec.skin ?? 0.004) * u / 2, rimH = (spec.rim ?? 0.004) * u, taper = spec.taper ?? 3
  const ribs = spec.ribs ?? 0, crossN = spec.cross ?? 0, ribH = (spec.ribH ?? 0.003) * u, helm = spec.helm ?? null
  const P = [], H = [], info = []
  for (let n = 0; n < sv.length; n++) {
    const [s, v] = sv[n], k = n % cols, x = station(s), R = sampleList(spec.spar, s) * u
    let p = mad(mix(x.le, x.te, v), x.up, camber * 4 * v * (1 - v) * x.chord)
    if (spec.sag) p = mad(p, x.d, -spec.sag * x.chord * Math.sin(Math.PI * v) * s ** 3)
    const dle = v * x.chord
    let h = 0
    if (helm) h = helm.dome ? helm.edge * u + (R - helm.edge * u) * Math.sqrt(Math.max(0, 1 - v ** helm.dome)) : lerp(R, helm.edge * u, smoothstep(0, helm.reach ?? 0.65, v))
    else if (dle < R) h = R * Math.sqrt(Math.max(0, 1 - ((R - dle) / R) ** 2))
    else { const q = (dle - R) / (taper * R); h = q < 1 ? R * (1 - q * q) ** 1.5 : 0 }
    if (spec.wedge) { const wt = sampleList(spec.wedgeTo, s), w0 = sampleList(spec.wedge, s) * u; if (v < wt) h = Math.max(h, w0 * (1 - v / wt) ** 1.4) }
    const e = win.length ? ell(s, v, x.chord).e : 9
    let rim = e < 1.6 ? rimH * (1 - smoothstep(1, 1.55, e)) : 0, vein = 0
    if (ribs) { const f = (v * (ribs + 0.5) + 0.06 * Math.sin(s * 11 + v * 5)) % 1; vein = smoothstep(0.82, 1, 1 - Math.abs(f - 0.5) * 2) * smoothstep(0.02, 0.15, s) * (1 - smoothstep(0.92, 1, v)) }
    if (crossN) { const f = (s * crossN + 0.18 * Math.sin(v * 9 + s * 4)) % 1; vein = Math.max(vein, 0.8 * smoothstep(0.84, 1, 1 - Math.abs(f - 0.5) * 2) * smoothstep(0.05, 0.25, v)) }
    if (spec.ribEvery || spec.crossEvery) {
      const i = Math.floor(n / cols), onRib = spec.ribEvery && k > 0 && k < cols - 1 && k % spec.ribEvery === 0, onCross = spec.crossEvery && i > 0 && i % spec.crossEvery === 0 && v > 0.04
      vein = Math.max(vein, onRib ? 1 : 0, onCross ? 0.85 : 0)
    }
    rim = Math.max(rim, ribH * vein)
    h = Math.max(h, mem) + rim
    if (!helm && (k === cols - 1 || s >= 0.999)) h = Math.min(h, rim * 0.5)
    P.push(p); H.push(h); info.push({ s, v, R, spar: dle < R * 2.4 || (spec.wedge && v < sampleList(spec.wedgeTo, s) * 0.78), e, vein })
  }
  const R0 = (spec.spar[0] ?? 0.02) * u
  const skins = new Map(), bodyMix = spec.bodyMix ?? [0]
  const skinOf = (i, k) => {
    const key = i * cols + k
    let w = skins.get(key)
    if (w) return w
    const { s, v } = info[key], t = sampleList(spec.t, s), bm = clamp(sampleList(bodyMix, s) * lerp(0.75, 1.2, v))
    const own = ctx.skinAt(chain, t)
    w = bm > 0.01 && spec.body !== undefined ? ctx.mixSkin([[own, 1 - bm], [ctx.skinAt(spec.body, lerp(spec.bodyT[0], spec.bodyT[1], v)), bm]]) : own
    // a panel between two bones: the weight moves across the chord, so the panel closes with them like an umbrella
    if (spec.across) w = ctx.mixSkin([[w, 1 - v], [ctx.skinAt(spec.across.chain, sampleList(spec.across.t, s)), v]])
    skins.set(key, w)
    return w
  }
  const sparSlot = SLOT[spec.sparSlot ?? 'membrane'], all = spec.slot ? SLOT[spec.slot] : null, along = spec.along
  emitSheet2(sink, P, H, rows, cols, {
    up: i => st[i].up,
    skip: (i, k) => skip[i * NC + k] === 1,
    slot: (i, k) => all ?? (info[i * cols + k].spar && info[i * cols + k + 1].spar ? sparSlot : SLOT.membrane),
    skin: skinOf,
    meta: (i, k) => {
      const f = info[i * cols + k], ao = lerp(0.72, 1, smoothstep(0, 0.35, f.s)) * (1 - (spec.veinShade ?? 0.4) * f.vein)
      return { uv: [f.v, f.s], chainT: [sampleList(spec.t, f.s), 0, 0, 0], info: [chain.id, 0, 0, 0],
        field: [ao, f.vein * 0.5, spec.thickness ?? clamp(H[i * cols + k] / R0), along ? lerp(along[0], along[1], f.v) : f.s] }
    },
    wall: (i, k, ni, nk) => helm ? true : ni >= 0 && nk >= 0 && ni < NS && nk < NC
  })
}

/**
 * Part 'ribbon': a flat leaf-shaped strap along a chain that twists as it goes, with a raised midrib.
 * spec: width (half width profile, builder units), twist (radians over the length), phase, skin (thickness), rib.
 */
function ribbon(ctx, spec) {
  const { plan, sink } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const NS = ctx.lod(spec.rows ?? 48, 8, 160), NC = ctx.lod(spec.cols ?? 6, 3, 16), rows = NS + 1, cols = NC + 1
  const P = [], H = [], T = [], C = [], UP = []
  let side = chain.frame(0).side
  for (let i = 0; i < rows; i++) {
    const t = i / NS, p = chain.point(t), d = chain.dir(t)
    side = perp(side, d)
    const lat = rot(side, d, (spec.phase ?? 0) + (spec.twist ?? 0) * t), w = prof(spec.width, t) * u
    UP.push(cross(d, lat))
    for (let k = 0; k < cols; k++) {
      const c = -Math.cos(Math.PI * k / NC)
      P.push(mad(p, lat, c * w))
      H.push(((spec.skin ?? 0.003) * u / 2 + (spec.rib ?? 0.004) * u * (1 - Math.abs(c)) ** 2) * Math.sqrt(Math.max(0, 1 - c * c)) * smoothstep(0, 0.04, 1 - t))
      T.push(t); C.push(c)
    }
  }
  const skins = []
  for (let i = 0; i < rows; i++) skins.push(ctx.skinAt(chain, i / NS))
  emitSheet2(sink, P, H, rows, cols, {
    up: i => UP[i],
    slot: () => SLOT[spec.slot ?? 'membrane'],
    skin: i => skins[i],
    meta: (i, k) => ({ uv: [(C[i * cols + k] + 1) / 2, T[i * cols + k]], chainT: [T[i * cols + k], 0, 0, 0], info: [chain.id, 0, 0, 0], field: [1, 0, 0.05 + 0.4 * (1 - Math.abs(C[i * cols + k])) ** 3, T[i * cols + k]] })
  })
}

/**
 * Part 'featherfan': a fan of stiff feathers from the end of a chain, spread in the plane of `dir` and `plane`.
 * Each feather is a ray with a raised shaft; the rim is scalloped between them. along runs root to rim, so a
 * hard slot colours the rim with hardTip. spec: length*, spread, rays, scallop, dir, plane, thickness, slot.
 */
function featherfan(ctx, spec) {
  const { plan, sink } = ctx, u = plan.unit, chain = plan.chains[spec.chain], t = spec.t ?? 1
  const root = chain.point(t), d = norm(spec.dir ?? chain.dir(t)), w = perp(spec.plane ?? [0, 1, 0], d), nf = cross(d, w)
  const L = spec.length * u, spread = spec.spread ?? 1.5, rays = spec.rays ?? 13, scallop = spec.scallop ?? 0.16
  const rows = ctx.lod(spec.rows ?? 8, 4, 24), cols = ctx.lod(spec.cols ?? Math.max(26, rays * 3), 8, 96), th = (spec.thickness ?? 0.006) * u
  const P = [], H = [], M = []
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
    const v = k / cols, s = i / rows, a = (v - 0.5) * spread, ray = Math.abs(Math.cos(Math.PI * rays * v)) ** 6
    const reach = (1 - 0.22 * (2 * v - 1) ** 2) * (1 - scallop * (1 - Math.abs(Math.cos(Math.PI * rays * v)) ** 0.5) * s ** 3)
    const r = lerp(0.04, 1, s) * L * lerp(1, reach, s), dir = rot(d, nf, a)
    P.push(mad(mad(root, dir, r), nf, r * ((spec.cup ?? 0.08) * (2 * v - 1) ** 2 + 0.03 * Math.sin(Math.PI * rays * v))))
    H.push(th * (0.4 + 2.2 * ray * (1 - s * 0.7) + 2 * (1 - s) ** 4) * (i === rows ? 0.2 : 1))
    M.push({ s, v, ray })
  }
  const skin = ctx.skinAt(chain, t), W = cols + 1
  emitSheet2(sink, P, H, rows + 1, W, {
    up: () => nf, slot: () => SLOT[spec.slot ?? 'hard'], skin: () => skin,
    meta: (i, k) => { const m = M[i * W + k]; return { uv: [m.v, m.s], chainT: [t, 0, 0, 0], info: [chain.id, 0, 0, 0], field: [lerp(0.55, 1, m.s) * (1 - 0.25 * m.ray), m.ray * 0.5, 0.4, lerp(0.05, 1, smoothstep(0.3, 0.72, m.s))] } }
  })
}
definePart('wingsheet', wingsheet)
definePart('ribbon', ribbon)
definePart('featherfan', featherfan)
