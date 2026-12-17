// Veilray: a living wing. A flat diamond disc with crescent wings whose outer
// margins are translucent, veined and pierced by open windows. Twin ribbon
// streamers trail from a notch at the rear, and two hooked feeding lobes curl
// under a prow-shaped head. Seen from below against the sun, the veins glow.
//
// Builder units: one disc length, from the rear notch (z 0) to the prow.
// The wings and streamers are thin sheets built by two part kinds defined here,
// 'veilwing' and 'veilribbon', so their holes and edges stay real at any size.

import { defineClade, gene, count } from '../genome/genome.js'
import { add, sub, scale, mad, mix, norm, cross, dot, perp, len, dist, lerp, clamp, smoothstep, sampleCurve, sampleList, qEuler, qLook } from '../core/math.js'
import { definePart } from '../body/parts/index.js'
import { gridNormals, rot, prof } from '../body/parts/kit.js'
import { SLOT } from '../body/sink.js'
import { cameraEye, TEMPERS } from './kit/head.js'
import { fold, skinHit } from './kit/shape.js'

// --- sheets ------------------------------------------------------------------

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
 * Part 'veilwing': a cambered membrane between a leading and a trailing edge, with a rounded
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
 *   helm { edge, reach, dome }: a thick blade instead of a membrane, spar giving the half thickness at the base and edge at the rim
 *   (dome: an exponent for a rounded section instead of a linear fall),
 *   closed all round. slot (one slot for the whole sheet), along [base, rim] for the along channel (hard colour).
 */
function veilwing(ctx, spec) {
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
    return { le, te, chord, up }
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
    const p = mad(mix(x.le, x.te, v), x.up, camber * 4 * v * (1 - v) * x.chord)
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
        field: [ao, f.vein * 0.5, clamp(H[i * cols + k] / R0), along ? lerp(along[0], along[1], f.v) : f.s] }
    },
    wall: (i, k, ni, nk) => helm ? true : ni >= 0 && nk >= 0 && ni < NS && nk < NC
  })
}

/**
 * Part 'veilribbon': a flat leaf-shaped strap along a chain that twists as it goes, with a raised midrib.
 * spec: width (half width profile, builder units), twist (radians over the length), phase, skin (thickness), rib.
 */
function veilribbon(ctx, spec) {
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

definePart('veilwing', veilwing)
definePart('veilribbon', veilribbon)

// --- the clade -----------------------------------------------------------------

const D = Math.PI / 180

export default defineClade({
  id: 'veilray', name: 'Veilray', medium: 'air', measure: 'span', size: { min: 2, max: 45, typical: 6 },
  about: 'A living wing: slate disc, windowed parchment margins, twin ribbon streamers and hooked feeding lobes',
  genes: {
    'body.bulk': gene(0.75, 1.35, 1),
    'body.width': gene(0.8, 1.25, 1),
    'wings.span': gene(0.8, 1.3, 1),
    'wings.sweep': gene(0, 1, 0.55, { axes: { robust: -0.3 } }),
    'wings.chord': gene(0.8, 1.25, 1),
    'wings.dihedral': gene(-0.1, 0.16, 0.04),
    'wings.camber': gene(0, 0.07, 0.035),
    'membrane.extent': gene(0.25, 0.7, 0.45, { axes: { robust: -0.4 } }),
    'windows.count': count(0, 11, 7, { axes: { ornate: 0.8, mature: 0.4 } }),
    'windows.size': gene(0.6, 1.5, 1, { axes: { ornate: 0.5 } }),
    'tail.length': gene(0.6, 1.9, 1.15),
    'tail.width': gene(0.6, 1.6, 1),
    'tail.wave': gene(0, 1, 0.55),
    'tail.twist': gene(0.5, 3.5, 2),
    'tail.spread': gene(0.6, 1.6, 1),
    'head.size': gene(0.82, 1.25, 1),
    'snout.length': gene(0.7, 1.45, 1),
    'eyes.size': gene(0.8, 1.3, 1),
    'lobes.length': gene(0.5, 1.6, 1, { axes: { ornate: 0.6 } }),
    'lobes.curl': gene(0.6, 1.4, 1),
    'gills.count': count(5, 11, 8),
    'keel.size': gene(0.5, 1.6, 1),
    'belly.size': gene(0.6, 1.5, 1),
    'fin.size': gene(0, 1.5, 0.3),
    'shoulders.size': gene(0.3, 1.2, 0.6)
  },
  archetypes: [
    { name: 'sunveil', size: 6, genes: {},
      skin: { scheme: 'slate', pattern: [{ kind: 'marbling', coverage: 0.22, size: 1.1, color: 'mark' }, { kind: 'bellyLine', coverage: 0.14, color: 'mark2' }],
        palette: { dorsal: '#1f2531', flank: '#262d3a', ventral: '#a9a196', limb: '#222936', extremity: '#2a303a', membrane: '#88909a', accent: '#B54B3A', inner: '#8e2f28', hard: '#6a2f2a', hardTip: '#c06552', mark: '#343e4c', mark2: '#aaa296', iris: '#a8782c', sclera: '#2c2a28' } } },
    { name: 'stormkite', size: 9, genes: { 'wings.span': 1.28, 'wings.sweep': 0.95, 'wings.chord': 0.84, 'windows.count': 9, 'windows.size': 1.3, 'tail.length': 1.8, 'tail.width': 0.75, 'tail.twist': 3.2, 'lobes.length': 0.7, 'body.bulk': 0.82, 'membrane.extent': 0.55, 'fin.size': 0.3 },
      skin: { scheme: 'oilslick', pattern: [{ kind: 'marbling', coverage: 0.4 }, { kind: 'bellyLine', coverage: 0.2, color: 'mark2' }], palette: { membrane: '#8f969e', sclera: '#24262a', extremity: '#7d848c' } } },
    { name: 'abyssbarge', size: 30, genes: { 'body.bulk': 1.3, 'body.width': 1.2, 'wings.span': 0.86, 'wings.sweep': 0.2, 'wings.chord': 1.22, 'windows.count': 2, 'windows.size': 0.75, 'tail.length': 0.75, 'tail.width': 1.45, 'tail.twist': 1, 'lobes.length': 1.45, 'gills.count': 11, 'belly.size': 1.45, 'keel.size': 1.45, 'membrane.extent': 0.3, 'eyes.size': 0.85 },
      skin: { scheme: 'abyss', pattern: [{ kind: 'speckle', coverage: 0.35 }], palette: { membrane: '#4f3634', sclera: '#1d1a1a', extremity: '#7a5650' } } },
    { name: 'lacewing', size: 2.6, genes: { 'body.bulk': 0.8, 'wings.span': 1.15, 'windows.count': 9, 'windows.size': 1.5, 'membrane.extent': 0.66, 'tail.length': 1.6, 'tail.width': 1.3, 'lobes.length': 1.25, 'lobes.curl': 1.3, 'eyes.size': 1.25, 'keel.size': 0.7 },
      skin: { scheme: 'dusk', pattern: [{ kind: 'speckle', coverage: 0.5 }, { kind: 'bellyLine', coverage: 0.2, color: 'mark2' }], palette: { membrane: '#c4bcc2', sclera: '#2a2630', extremity: '#b3aab3' } } },
    { name: 'emberwing', size: 5, genes: { 'wings.sweep': 0.75, 'windows.count': 4, 'tail.wave': 0.95, 'tail.spread': 1.5, 'snout.length': 1.35, 'fin.size': 1.4 },
      skin: { scheme: 'volcanic', pattern: [{ kind: 'reticulated', coverage: 0.3, size: 1.4 }], palette: { membrane: '#8c7568', sclera: '#221e1c', extremity: '#9a8c82' } } }
  ],
  temper: { bold: 0.45, calm: 0.7 },

  grow(b, g, ctx) {
    const { allo } = ctx, rng = ctx.rng('veilray')
    const bulk = g('body.bulk') * (allo.bulk ?? 1) ** 0.5, wide = g('body.width')
    const young = allo.young ?? 0, elder = allo.elder ?? 0, orn = allo.ornament ?? 1
    const span = 1.58 * g('wings.span') * (1 - young * 0.12), sweep = g('wings.sweep'), chordK = g('wings.chord')
    const dih = g('wings.dihedral'), extent = g('membrane.extent')

    // Spine: a flattened diamond from the rear notch to the shoulders, arched a little.
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 5,
      points: [[0, -0.005, 0], [0, 0.035, 0.24], [0, 0.05, 0.48], [0, 0.035, 0.72]],
      radius: [0.028, 0.052, 0.064, 0.064].map(r => r * bulk), width: [4.2, 4.0, 3.6, 3.2].map(w => w * wide / Math.sqrt(bulk)),
      height: [1, 1, 1, 1], square: 0.12 })
    // Two tapered roots behind the disc, one per streamer, with an arched bay between them.
    const roots = b.pair((sd, n) => b.chain({ name: 'tailroot' + n, role: 'tail', on: spine, at: 0, points: [[sd * 0.045, -0.004, 0.05], [sd * 0.065, -0.004, -0.03], [sd * 0.08, -0.003, -0.09]],
      radius: [0.026 * bulk, 0.019, 0.013], width: [1.9, 1.8, 1.7], height: [0.65, 0.6, 0.55], blend: 0.05, style: { spring: { hz: 2.4, zeta: 0.6, sag: 0.02 } },
      limits: [{ max: 0.35 }] }))
    b.carve({ on: spine, at: [0, 0.0, -0.035], r: [0.042, 0.08, 0.07], blend: 0.02 })
    const stock = roots[0]

    // Head: the front of the disc, a flat prow that slopes down over the mouth.
    const HS = g('head.size') * (allo.head ?? 1) ** 0.5, SN = g('snout.length')
    const hz0 = 0.68, prow = hz0 + (0.4 + 0.08 * (SN - 1)) * HS
    const head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, joints: 2,
      points: [[0, 0.035, hz0], [0, 0.018, hz0 + 0.15 * HS], [0, -0.008, hz0 + 0.28 * HS], [0, -0.045, prow]],
      radius: [0.088 * bulk, 0.064 * HS, 0.046 * HS, 0.016 * HS], width: [2.8, 2.45, 2.2, 2.6].map(w => w * wide), height: [1, 1, 1, 0.75], square: 0.25, blend: 0.08, limits: [{ max: 0.3, twist: 0.25 }] })
    const hp = t => head.point(t)
    const tipZ = prow

    // Wings: a crescent. Stations from root (s 0) to the needle tip (s 1).
    const ST = [0, 0.22, 0.45, 0.68, 0.86, 1]
    const xs = ST.map(s => 0.1 + s * (span - 0.1))
    const back = 0.06 + sweep * 0.14
    const leZ = [0.8, 0.745, 0.6, 0.37, 0.12, -0.06].map((z, i) => z * lerp(1.05, 0.95, sweep) - back * ST[i] ** 2.2)
    const teZ = [0.04, 0.07, 0.13, 0.13, 0.03, -0.06].map((z, i) => lerp(leZ[i], z - back * ST[i] ** 2.2, chordK))
    teZ[ST.length - 1] = leZ[ST.length - 1]
    const chord = ST.map((_, i) => leZ[i] - teZ[i])
    const ys = ST.map(s => 0.025 + dih * s * span * 0.5 + 0.16 * Math.sin(Math.PI * s * 0.85) - 0.2 * s ** 2.4 + 0.1 * s ** 6)
    const LEp = (sd, i) => [sd * xs[i], ys[i], leZ[i]], TEp = (sd, i) => [sd * xs[i], ys[i] + 0.004, teZ[i]]
    // How much of the chord is flesh: most of it at the root, a thin spar at the tip.
    const fleshK = ST.map((s, i) => chord[i] * lerp(0.55, 0.12, s ** 0.8))
    const halfT = ST.map(s => lerp(0.058, 0.004, s ** 0.7) * bulk)
    const spar = ST.map(s => lerp(0.022, 0.003, s ** 0.9) * Math.sqrt(bulk))
    const wings = b.pair((sd, n) => {
      const pts = ST.map((s, i) => { const l = LEp(sd, i); return [l[0], l[1], l[2] - Math.max(fleshK[i], 0.012) * 0.5] })
      const wing = b.chain({ name: 'wing' + n, role: 'wing', on: spine, at: 0.62, joints: 4, points: pts,
        radius: halfT, width: ST.map((s, i) => Math.max(1.2, fleshK[i] * 0.5 / halfT[i])), height: 1, blend: 0.16, soft: 0.8,
        limits: [{ max: 0.9, twist: 0.35 }, { max: 0.6, twist: 0.3 }, { max: 0.55, twist: 0.3 }, { max: 0.5, twist: 0.3 }] })
      // Pectoral muscle where the wing roots, so the shoulder reads under the skin.
      const sh = g('shoulders.size')
      void sh
      // Leading edge: a firm brow that runs from the prow, over the eye and out along the wing.
      b.mass({ on: wing, shape: 'capsule', at: [sd * 0.13, 0.03, 0.82], to: LEp(sd, 2).map((v, k) => k === 2 ? v - 0.014 : v), r: [0.02 * bulk, 0.012], blend: 0.06 })
      const win = []
      const nWin = Math.round(g('windows.count') * (1 - young * 0.6)), wsz = g('windows.size') * (1 + elder * 0.15)
      // Windows in a chain along the trailing margin, largest at two thirds of the span, never touching.
      let arc = 0
      for (let i = 1; i <= 24; i++) arc += len(sub(LEp(sd, 0).map((_, k) => sampleCurve(ST.map((_, j) => LEp(sd, j)), i / 24)[k]), sampleCurve(ST.map((_, j) => LEp(sd, j)), (i - 1) / 24)))
      const gap = arc * 0.41 / Math.max(1, nWin)
      for (let j = 0; j < nWin; j++) {
        const f = nWin > 1 ? j / (nWin - 1) : 0.5, s = lerp(0.52, 0.93, f) + rng.range(-0.006, 0.006)
        const cl = Math.max(0.03, chordAt(ST, chord, s))
        const a = Math.min((0.03 + 0.036 * Math.sin(Math.PI * lerp(0.2, 0.95, f))) * wsz, gap * 0.45), bb = Math.min(cl * 0.24, a * 0.62)
        win.push([s, lerp(0.64, 0.7, f) + rng.range(-0.02, 0.02), a, bb])
        if (wsz > 1.15 && j % 2 === 1 && s < 0.85) win.push([s + rng.range(-0.004, 0.004), 0.42, a * 0.5, bb * 0.55])
      }
      const o = LEp(sd, 0)
      b.part('veilwing', { on: wing, at: o, o, le: ST.map((_, i) => LEp(sd, i)), te: ST.map((_, i) => TEp(sd, i)), t: ST,
        spar, skin: 0.004, camber: g('wings.camber'), windows: win, rim: 0.005, wedge: ST.map(s => lerp(0.06, 0.003, s ** 0.7) * bulk), wedgeTo: ST.map(s => lerp(1 - extent * 0.3, 0.28, s ** 0.8)), ribs: 0, crossEvery: 4, ribH: 0.0015, veinShade: 0.14, taper: 3.2,
        body: spine.id, bodyT: [0.9, 0.05], bodyMix: [0.85, 0.25, 0, 0, 0, 0], sparSlot: 'flesh', rows: 56, cols: 22 })
      return wing
    })

    // Belly: the pale pleated gill keel under the chest.
    const BS = g('belly.size')
    b.mass({ on: spine, at: [0, -0.07 * bulk, 0.6], r: [0.17 * wide, 0.07 * bulk * BS, 0.25], blend: 0.1 })
    b.mass({ on: spine, at: [0, -0.04 * bulk, 0.3], r: [0.2 * wide, 0.05 * bulk, 0.22], blend: 0.1 })
    const gills = g('gills.count')
    b.pair(sd => {
      // Throat pleats: parallel folds stacked down the side of the keel, projected on to the skin.
      for (let i = 0; i < gills; i++) {
        const f = (i + 0.5) / gills, phi = lerp(-0.2, -1.2, f), o = [sd * Math.cos(phi), Math.sin(phi), 0]
        const zs = [0.9 - f * 0.1, 0.76, 0.62, 0.48 + f * 0.06]
        fold(b, spine, [spine, head], zs.map(z => [sd * 0.03, -0.03 * bulk, z]), o, { width: 0.012, depth: 0.008 })
      }
      // Gill slits on the underside behind the mouth, in a gentle arc.
      for (let i = 0; i < 5; i++) {
        const z = 0.74 - i * 0.045, x = (0.1 + i * 0.012) * wide, p = skinHit(b, [spine], [sd * x, -0.03, z], [sd * 0.25, -1, 0])
        b.carve({ on: spine, shape: 'capsule', at: mad(p, [sd, 0, 0], -0.022), to: mad(p, [sd, 0.3, 0.1], 0.024), r: [0.0045, 0.0035], region: 'gill', blend: 0.004 })
      }
    })

    // Dorsal relief: a faint spine line and a small fin at the tail root.
    const K = g('keel.size')
    b.mass({ on: spine, shape: 'capsule', at: [0, 0.03, 0.06], to: [0, 0.135 * bulk, 0.52], r: [0.01, 0.014 * K], blend: 0.04 })
    const fin = g('fin.size') * orn
    if (fin > 0.05) b.mass({ on: spine, shape: 'capsule', at: [0, 0.03, 0.12], to: [0, 0.035 + 0.05 * fin, 0.03], r: [0.018, 0.004], blend: 0.03 })

    // Rostral keel down the middle of the prow, and a brow ridge from the prow over each eye into the wing.
    b.mass({ on: head, shape: 'capsule', at: [0, 0.03 + 0.05 * bulk, 0.76], to: [0, -0.042, tipZ + 0.012], r: [0.014 * K, 0.0035], blend: 0.022 })
    const L = 0.4 * HS, P = (x, y, z) => [x * L, 0.03 + y * L, hz0 + z * L], V = (x, y, z) => norm([x, y, z])
    const er = 0.066 * g('eyes.size') * (allo.eye ?? 1) ** 0.5
    const eyeAt = [0.26 * wide, -0.085, 0.55], gaze = [0.88, -0.12, 0.46]
    b.pair(sd => {
      const over = P(sd * (eyeAt[0] - 0.01), eyeAt[1] + er * 1.25, eyeAt[2])
      b.mass({ on: head, shape: 'capsule', at: [sd * 0.035, -0.022, tipZ - 0.035], to: over, r: [0.008, 0.016 * K], blend: 0.025 })
      b.mass({ on: head, shape: 'capsule', at: mad(over, [0, 0, 1], 0.02), to: [sd * 0.15 * wide, 0.024, 0.8], r: [0.012 * K, 0.016], blend: 0.016 })
    })
    const c = { b, P, V, L, head, temper: { ...TEMPERS.menacing, cover: 0.4, lower: 0.74, tilt: -0.12, arch: 0.5 } }
    const eyes = b.pair((sd, n) => cameraEye(c, sd, n, eyeAt, gaze, er, 'round', true))

    // Face: a pale fleshy muzzle under the hood, folded in pleats, with a wide mouth at the front.
    b.mass({ on: head, at: [0, -0.05 * bulk, 0.9 * HS + hz0 * (1 - HS) + 0.02], r: [0.085 * wide, 0.042 * bulk, 0.12 * HS], blend: 0.05 })
    b.pair(sd => { for (let i = 0; i < 4; i++) {
      const y = -0.03 - i * 0.014, x = (0.088 - i * 0.008) * wide
      b.mass({ on: head, shape: 'crease', at: [sd * x, y * bulk, 0.8], to: [sd * (x - 0.02), (y - 0.012) * bulk, tipZ - 0.1 + i * 0.008], r: 0.008, depth: 0.004 })
    } })
    const open = 14 * D, hinge = [0, -0.072 * bulk, hz0 + 0.16 * HS], chin = [0, -0.088 * bulk, tipZ - 0.04]
    const sw = (p, a) => { const dy = p[1] - hinge[1], dz = p[2] - hinge[2], co = Math.cos(a), si = Math.sin(a); return [p[0], hinge[1] + dy * co - dz * si, hinge[2] + dy * si + dz * co] }
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.4, points: [hinge, sw(mix(hinge, chin, 0.55), open), sw(chin, open)],
      radius: [0.03, 0.026, 0.02].map(r => r * bulk), width: [3.6, 3.6, 3.4].map(w => w * wide), height: 0.65, blend: 0.03, style: { open },
      limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.7 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: head, all: true, at: [0, -0.07 * bulk, tipZ - 0.05], r: [0.085 * wide, 0.026, 0.07], region: 'mouth', blend: 0.01 })

    // Feeding lobes: stout hooked C-curves at the corners of the mouth, combed red inside.
    const LL = g('lobes.length') * orn ** 0.5 * (1 - young * 0.3), curl0 = g('lobes.curl')
    const lobes = b.pair((sd, n) => {
      const x0 = 0.08 * wide, base = [sd * x0, -0.075 * bulk, tipZ - 0.07], curl = curl0 * (1 + rng.range(-0.06, 0.06))
      const loc = [[0, 0, 0], [0.024, -0.05, 0.015], [0.038, -0.095, 0.055], [0.034, -0.105 - 0.012 * curl, 0.105], [0.012, -0.08 - 0.015 * curl, 0.14 + 0.01 * curl], [-0.012, -0.045 * curl, 0.125 + 0.025 * curl]]
      const pts = loc.map(([x, y, z]) => [base[0] + sd * x * LL, base[1] + y * LL, base[2] + z * LL])
      const lobe = b.chain({ name: 'lobe' + n, role: 'tentacle', on: head, at: 0.9, joints: 4, points: pts,
        radius: [0.034, 0.029, 0.024, 0.019, 0.015, 0.01].map(r => r * Math.sqrt(LL)), width: 0.78, blend: 0.035,
        style: { spring: { hz: 2.6, zeta: 0.55, sag: 0.04 } }, limits: [{ max: 0.6 }, { max: 0.45 }] })
      // The comb: a shallow groove along the inside of the curl, lined red.
      for (let i = 0; i < 6; i++) {
        const t0 = 0.12 + i * 0.13, t1 = t0 + 0.15, p0 = lobe.point(t0), p1 = lobe.point(Math.min(0.97, t1))
        const mid = lobe.point((t0 + t1) / 2), q = scale(add(lobe.point(Math.max(0, t0 - 0.06)), lobe.point(Math.min(1, t1 + 0.06))), 0.5)
        const inward = norm(sub(q, mid)), r = lobe.radiusAt((t0 + t1) / 2)
        b.mass({ on: lobe, shape: 'crease', at: mad(p0, inward, r * 0.9), to: mad(p1, inward, r * 0.9), r: r * 0.55, depth: r * 0.22, region: 'gill' })
      }
      // Comb ridges along the inside of the curl: soft hard plates, dark at the root and coral at the edge.
      for (let i = 0; i < 9; i++) {
        const t = 0.14 + i * 0.09, p = lobe.point(t), q = scale(add(lobe.point(Math.max(0, t - 0.06)), lobe.point(Math.min(1, t + 0.06))), 0.5)
        const inward = norm(sub(q, p)), r = lobe.radiusAt(t)
        b.part('spine', { on: lobe, at: mad(p, inward, r * 0.55), dir: inward, length: r * 0.9, radius: r * 0.42, flat: 0.25, curve: 0.2, bend: lobe.dir(t), slot: 'hard', joint: lobe.boneAt(t), collar: false, sides: 5, rings: 3 })
      }
      b.part('claw', { on: lobe, at: pts[5], dir: norm(sub(pts[5], pts[4])), bend: [0, -1, -0.3], length: 0.03 * LL, radius: 0.0095 * Math.sqrt(LL), curve: 1, joint: lobe.tip })
      return lobe
    })

    // Streamers: two ribbons from the notch, rising in slow waves.
    const TL = g('tail.length') * (1 - young * 0.35) * (1 + elder * 0.1), TW = g('tail.width'), wave = g('tail.wave'), spread = g('tail.spread')
    b.pair((sd, n) => {
      const root = [sd * 0.08, -0.003, -0.09]
      const pts = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((f, i) => [
        root[0] + sd * (0.1 * spread * Math.sin(Math.PI * f * 0.9) + 0.03 * wave * Math.sin(f * 9 + sd)),
        root[1] + TL * (0.34 * f ** 0.8 + 0.1 * wave * Math.sin(f * 7.5 + 0.4 + (sd > 0 ? 0 : 0.9))),
        root[2] - TL * 1.45 * f])
      const st = b.chain({ name: 'streamer' + n, role: 'tail', build: 'bones', on: roots[sd > 0 ? 0 : 1], at: 1, joints: 8, points: pts, radius: 0.012,
        style: { ignoreSize: true, spring: { hz: 1.1, zeta: 0.25, sag: 0.03, fall: 0.6 } }, limits: [{ max: 0.5 }] })
      b.part('veilribbon', { on: st, width: [0.006, 0.024, 0.044, 0.054, 0.05, 0.036, 0.018, 0.007, 0.0025, 0].map(w => w * TW * (1 + 0.2 * (TL - 1))),
        twist: g('tail.twist') * Math.PI * (sd > 0 ? 1 : -1), phase: sd > 0 ? 0.4 : -0.9, skin: 0.003, rib: 0.004, rows: 52, cols: 6 })
    })

    // Fine mesh round the face and lobes.
    b.focus([0, -0.09, tipZ - 0.02], 0.2 * Math.max(1, LL), 2.4)
    b.socket('mouth', { on: jaw, at: [0, -0.07 * bulk, tipZ - 0.06], dir: [0, -0.3, 1] })
    b.socket('eyes', { on: head, at: scale(add(eyes[0].at, eyes[1].at), 0.5), dir: [0, 0, 1] })
    b.socket('core', { on: spine, t: 0.55, dir: [0, 1, 0] })
    b.socket('saddle', { on: spine, at: [0, 0.2 * bulk, 0.45], t: 0.55, dir: [0, 1, 0] })
    b.drive('ray', { chains: wings.map(w => w.name), amplitude: 0.5, wavelength: 1.3, glide: 0.7 })
    b.info.signature = { phases: [
      { name: 'gather', dur: 0.8, f: 1.2, z: 1, goal: { roll: -0.25, head: 0.15, frill: 0.2 } },
      { name: 'bank', dur: 1.6, f: 1, z: 0.7, goal: { roll: 1.1, head: -0.1, tail: 0.3, glow: 0.4 } },
      { name: 'level', dur: 1.4, f: 0.8, z: 1, goal: {} }
    ] }
    void lobes
  },

  skin(g, ctx) {
    const glow = ctx.allo?.glow ?? 0
    return { covering: { base: 'slick', roughness: 0.42, clearcoat: 0.3 }, medium: 'air', glowAmount: glow }
  }
})

function chordAt(ST, chord, s) {
  for (let i = 0; i < ST.length - 1; i++) if (s <= ST[i + 1]) return lerp(chord[i], chord[i + 1], (s - ST[i]) / (ST[i + 1] - ST[i]))
  return chord[chord.length - 1]
}
