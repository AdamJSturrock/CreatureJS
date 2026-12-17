// Armour: plates, overlapping rows of plates, carapace shells and paired wing cases.
// All are one "dome" laid over the finished flesh: a bevelled top, a rolled lip, an underside
// that tucks back into the skin, and a welt of skin where it is rooted.

import { add, sub, mad, dot, norm, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { gridNormals, emitGrid, collar, prof, bump, wobble } from './kit.js'

// Profile from the edge of the top grid out to the rim and back under it, as
// [radius share, height in thicknesses, share of the lift, kind]. A plate is thickest at its root and
// thins outwards in growth bands (each band a small step down, a growth line) to a thin worn lip.
// The underside slopes from the raised rim back into the skin, a dark recess where dirt collects.
const TOP_R = 0.6
const RIM_HERO = [[0.6, 1, 1, 'top'], [0.69, 0.95, 1, 'top'], [0.715, 0.87, 1, 'step'], [0.8, 0.82, 1, 'top'], [0.825, 0.74, 1, 'step'], [0.91, 0.66, 1, 'top'],
  [0.97, 0.4, 1, 'lip'], [1, 0.14, 1, 'edge'], [0.96, 0, 0.9, 'under'], [0.85, -0.22, 0.35, 'under'], [0.68, -0.75, 0, 'under']]
const RIM_GAME = [[0.6, 1, 1, 'top'], [0.76, 0.9, 1, 'top'], [0.79, 0.8, 1, 'step'], [0.91, 0.66, 1, 'top'], [0.975, 0.36, 1, 'lip'], [1, 0.12, 1, 'edge'],
  [0.93, -0.04, 0.75, 'under'], [0.64, -0.8, 0, 'under']]
const RIM_LOW = [[0.6, 1, 1, 'top'], [0.9, 0.7, 1, 'top'], [1, 0.18, 1, 'edge'], [0.9, -0.12, 0.6, 'under'], [0.62, -0.8, 0, 'under']]
// A square grid pressed into a disc keeps rows straight across the middle, so grooves and keels stay crisp.
const disc = (u, v) => [u * Math.sqrt(1 - v * v / 2), v * Math.sqrt(1 - u * u / 2)]

/**
 * Lay a plate over the body.
 * place(x, y)   body point and normal under plate coordinates x (towards the free edge) and y (across), each -1..1
 * T             thickness in metres. lift(x, y) raises the whole section (tilted shingles, vaults)
 * top(x, y, r)  extra height of the upper face in multiples of T (keels, ridges, grooves)
 * outline(phi)  radius share of the rim at angle phi (0 points at the free edge)
 * n             grid cells across the top
 */
function dome(ctx, a, { place, T, lift = () => 0, top = () => 0, outline = () => 1, n = 4, skin, slot = SLOT.hard, dress = true, lip = 0, glow = false }) {
  const cache = new Map()
  const point = (dx, dy, h, isTop, share = 1) => {
    const key = Math.round(dx * 1e5) * 1e6 + Math.round(dy * 1e5)
    let g = cache.get(key)
    if (!g) {
      const r = Math.hypot(dx, dy), o = outline(Math.atan2(dy, dx)), x = dx * o, y = dy * o
      cache.set(key, g = { ...place(x, y), x, y, r })
    }
    return { p: mad(g.pos, g.normal, T * (h + (isTop ? top(g.x, g.y, g.r) : 0)) + lift(g.x, g.y) * share), g }
  }
  // wear (field curvature): lips and growth lines worn pale, the underside a dark recess for dirt
  const WEAR = { top: 0.05, step: 0.45, lip: 0.75, edge: 0.9, under: -0.6 }
  const meta = (r, kind, uv) => ({ uv, info: [a.chain, 0, 0, 0], chainT: [a.t, a.theta, 0, 0], field: [kind === 'under' ? 0.22 : clamp(0.78 + r * 0.22), WEAR[kind] ?? 0.05 * r, kind === 'under' ? 1 : clamp(1.15 - r), r] })
  // the top
  const P = [], G = [], m = n + 1
  for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) {
    const [dx, dy] = disc(-1 + 2 * k / n, -1 + 2 * i / n), q = point(dx * TOP_R, dy * TOP_R, 1, true)
    P.push(q.p); G.push(q.g)
  }
  const NT = gridNormals(P, m, m), c = (n >> 1) * m + (n >> 1), flipT = dot(NT[c], G[c].normal) < 0
  emitGrid(ctx.sink, P, m, m, { normals: NT, flip: flipT, slot, skin, meta: (i, k) => meta(G[i * m + k].r, 'top', [k / n, i / n]) })
  // the rim walks round the edge of the square grid
  const loop = []
  for (let k = 0; k < n; k++) loop.push([k, 0])
  for (let i = 0; i < n; i++) loop.push([n, i])
  for (let k = n; k > 0; k--) loop.push([k, n])
  for (let i = n; i > 0; i--) loop.push([0, i])
  const table = ctx.detail < 0.8 ? RIM_LOW : ctx.detail > 1.2 ? RIM_HERO : RIM_GAME
  const cols = loop.length, rim = table.map(([r, h, l, kind], i) => [i ? r * (r === 1 ? 1 + lip * 0.06 : 1) : r, h, l, kind])
  const Q = [], RG = []
  for (const [r, h, l, kind] of rim) for (const [k, i] of loop) {
    const [dx, dy] = disc(-1 + 2 * k / n, -1 + 2 * i / n), q = point(dx * r, dy * r, h, kind === 'top' || kind === 'step', l)
    Q.push(q.p); RG.push(q.g)
  }
  const R = rim.length, NR = gridNormals(Q, R, cols, true)
  // the first rim row is the top's edge: share its normals so the surface runs on without a seam
  loop.forEach(([k, i], j) => { NR[j] = flipT ? NT[i * m + k].map(v => -v) : NT[i * m + k] })
  const e = rim.findIndex(x => x[3] === 'edge') * cols, out = sub(Q[e], RG[e].pos), flipR = dot(NR[e], out) < 0
  if (flipR) for (let j = 0; j < cols; j++) NR[j] = NR[j].map(v => -v)
  emitGrid(ctx.sink, Q, R, cols, { wrap: true, normals: NR, flip: flipR, slot, skin, meta: (i, k, j) => meta(rim[i][0], rim[i][3], [j / cols, i / (R - 1)]) })
  if (dress && ctx.detail >= 0.45) {
    // the welt grows from the underside: the last three rim rows, deepest first
    const W = []
    for (let i = R - 1; i >= R - 3; i--) for (let k = 0; k < cols; k++) W.push(Q[i * cols + k])
    // a glowing seam is the same welt, recessed under the rim, in the glow slot
    collar(ctx, { ...a, normal: G[c].normal }, W, 3, cols, { width: T * (glow ? 1.1 : 1.6), height: T * (glow ? 0.2 : 0.35), steps: ctx.detail > 1.2 ? 4 : 3, slot: glow ? SLOT.gel : SLOT.flesh })
  }
  return { P, Q }
}

const outlineOf = (spec, r, n) => {
  const e = spec.square ?? 2.4, sc = spec.scallop ?? 0, k = spec.scallops ?? 3, point = spec.point ?? 0, wear = spec.wear ?? 0.5
  // worn plates: a slightly uneven rim and a few chipped notches in the free edge
  const wob = r ? wobble(r, 7) : () => 0, notches = r && wear ? Array.from({ length: 1 + Math.floor(r.next() * 2.5) }, () => [(r.next() - 0.5) * 2.2, (0.08 + r.next() * 0.1) * wear]) : []
  const w = Math.max(0.28, 2.4 / Math.max(1, n))
  return ph => {
    const c = Math.cos(ph), s = Math.sin(ph)
    let q = 1 / (Math.abs(c) ** e + Math.abs(s) ** e) ** (1 / e)
    if (point) q *= 1 + point * Math.max(0, c) ** 6
    if (sc && c > 0) { const f = ((ph + Math.PI / 2) / Math.PI * k) % 1; q *= 1 - sc * (1 - (2 * f - 1) ** 2) * Math.min(1, c * 3) }
    q *= 1 + 0.05 * wear * wob(ph / TAU)
    for (const [at, depth] of notches) q *= 1 - depth * bump(Math.atan2(Math.sin(ph - at), Math.cos(ph - at)), w) * Math.max(0, c)
    return q
  }
}

/** Plate coordinates on a chain: x runs along t towards the free edge, y round theta. */
function chainPlace(ctx, chain, t0, th0, dt, dth, shed) {
  return (x, y) => ctx.surf(chain, t0 + x * dt * shed, th0 + y * dth)
}

const chainLen = c => { let s = 0, p = c.point(0); for (let i = 1; i <= 16; i++) { const q = c.point(i / 16); s += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q } return s }

/** Which way along the chain the free edge points: back and down, like shingles shedding rain. */
const shedOf = (chain, t, spec) => spec.shed ?? (dot(chain.dir(clamp(t)), [0, -0.4, -1]) >= 0 ? 1 : -1)

function plateAt(ctx, spec, a, { t, length, width, T, shed, skin }) {
  const chain = ctx.plan.chains[spec.chain], u = ctx.plan.unit
  const n = Math.max(ctx.lod(spec.cells ?? 3, 2, 12), spec.scallop ? Math.ceil((spec.scallops ?? 3) * 1.5) : 0)
  const keel = spec.keel ?? 0, crown = spec.dome ?? 0.35, tilt = spec.tilt ?? 0.45, rest = spec.lift ?? 0
  let place
  if (spec.at) place = (x, y) => ctx.ground(add(add(a.pos, mad([0, 0, 0], a.along, x * length / 2)), mad([0, 0, 0], a.side, y * width / 2)), a.normal, a)
  else {
    const rs = Math.max(1e-4, Math.hypot(...sub(a.pos, chain.point(clamp(t)))))
    place = chainPlace(ctx, chain, t, a.theta, length / 2 / chainLen(chain), width / 2 / rs, shed)
  }
  return dome(ctx, a, {
    place, T, skin, n, lip: spec.lip ?? 0.5, glow: !!spec.glow,
    outline: outlineOf(spec, ctx.rng(`plate:${t.toFixed(4)}:${a.theta.toFixed(3)}`), n),
    // the free edge rides up by at least a thickness, so it rests on the plate below instead of sinking
    // into it; the rooted edge tucks under the one before
    lift: x => T * (Math.max(tilt * 1.8, spec.sit === false ? 0 : 1) * (x + 1) / 2 + rest * (x + 1) * 2 - 0.25 * Math.max(0, -x)),
    // a low crown (no cushions) and a sharp keel that runs out towards the free edge
    top: (x, y, r) => crown * 0.5 * (1 - r * r) + keel * Math.max(0, 1 - Math.abs(y) / 0.2) ** 1.6 * (0.55 + 0.45 * x) * (1 - r * 0.5)
  })
}

/** One thick bevelled plate curved to the body, with lip, underside and optional keel and scalloped free edge. */
export function plate(ctx, spec) {
  const a = ctx.anchor(spec), u = ctx.plan.unit, chain = ctx.plan.chains[spec.chain]
  const length = spec.length * u, width = (spec.width ?? spec.length) * u, T = (spec.thickness ?? spec.length * 0.12) * u
  plateAt(ctx, spec, a, { t: a.t, length, width, T, shed: shedOf(chain, a.t, spec), skin: a.skin })
}

/**
 * Plates overlapping along a chain like shingles. length, width and thickness may be profiles over the row.
 * Lengths follow the profile and are scaled so the row fills from..to with each plate covering `overlap`
 * (default 0.3) of the next.
 */
export function plateRow(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], n = spec.count ?? 6
  const from = spec.from ?? 0.1, to = spec.to ?? 0.9, cl = chainLen(chain), L = cl * Math.abs(to - from), overlap = clamp(spec.overlap ?? 0.3, 0, 0.6)
  const raw = Array.from({ length: n }, (_, i) => spec.length !== undefined ? prof(spec.length, n > 1 ? i / (n - 1) : 0.5) : 1)
  // the run covered by the row: each plate adds its length less the part hidden under the next
  const run = raw.reduce((s, l, i) => s + l * (i < n - 1 ? 1 - overlap : 1), 0), k = L / Math.max(1e-9, run)
  let x = 0
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) : 0.5, length = raw[i] * k, t = lerp(from, to, (x + length / 2) / L)
    x += length * (1 - overlap)
    const a = ctx.anchor({ chain: spec.chain, t, theta: spec.theta ?? 0, joint: spec.joint })
    const width = prof(spec.width, f, length / u) * u, T = prof(spec.thickness, f, length / u * 0.13) * u
    plateAt(ctx, spec, a, { t, length, width, T, shed: shedOf(chain, t, spec), skin: a.skin })
  }
}

/**
 * A carapace over part of a chain: a vaulted dome with a bevelled, lipped rim, longitudinal ridges,
 * segment grooves, a serrated margin and a notch where the head comes out.
 * from, to (t), theta (centre), span (radians each side), lift, thickness, dome (vault in thicknesses)
 */
export function shell(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const from = spec.from ?? 0.1, to = spec.to ?? 0.9, tc = (from + to) / 2, th = spec.theta ?? 0, span = spec.span ?? 1.6
  const a = ctx.anchor({ chain: spec.chain, t: tc, theta: th, joint: spec.joint })
  const T = (spec.thickness ?? 0.02) * u, liftM = (spec.lift ?? 0.6) * T, vault = spec.dome ?? 3
  const ridges = spec.ridges ?? 0, ridge = spec.ridge ?? 1.6, segs = spec.segments ?? 0, groove = spec.groove ?? 1.6
  const serrate = spec.serrate ?? 0, notch = spec.notch ?? 0, sq = spec.square ?? 2.2
  const n = ctx.lod(Math.max(spec.cells ?? 14, Math.ceil(serrate * 1.6), segs * 3), 4, 48)
  const outline = ph => {
    const c = Math.cos(ph), s = Math.sin(ph)
    let r = 1 / (Math.abs(c) ** sq + Math.abs(s) ** sq) ** (1 / sq)
    if (notch) r *= 1 - notch * bump(Math.atan2(s, c), 0.6) * 0.35
    if (serrate) { const f = (Math.abs(ph / TAU * serrate * 2) % 1); r *= 1 + 0.06 * (spec.teeth ?? 1) * (f < 0.7 ? f / 0.7 : (1 - f) / 0.3) * smoothstep(0.2, 0.6, Math.abs(s)) }
    return r
  }
  dome(ctx, a, {
    place: (x, y) => ctx.surf(chain, tc + x * (to - from) / 2, th + y * span), T, n, skin: a.skin, lip: spec.rim ?? 0.8, outline,
    lift: (x, y) => liftM + T * vault * 0.6 * (1 - x * x) * (1 - y * y) + T * (spec.flare ?? 1.5) * Math.max(Math.abs(x), Math.abs(y)) ** 4,
    top: (x, y, r) => {
      let h = vault * (1 - r * r) * 0.4
      const w = Math.max(0.1, 2.6 / n), rim = smoothstep(1, 0.75, r)
      for (let k = 0; k < ridges; k++) { const yk = ridges > 1 ? (k / (ridges - 1) * 2 - 1) * 0.62 : 0; h += ridge * bump(y - yk, w) * rim }
      // segments overlap like bands: each rises towards its back edge, then steps down to the next
      if (segs > 1) { const f = (x + 1) / 2 * segs, q = f - Math.floor(f); h += groove * (smoothstep(0, 0.85, q) - smoothstep(0.85, 1, q) - 0.5) * rim }
      return h
    }
  })
}

/** Paired wing cases meeting at the midline over a chain. joints: [left, right] lets motion open them. */
export function wingCase(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const from = spec.from ?? 0.1, to = spec.to ?? 0.9, tc = (from + to) / 2, span = spec.span ?? 1.5, gap = spec.gap ?? 0.02
  const T = (spec.thickness ?? 0.015) * u, vault = spec.dome ?? 2.5, ridges = spec.ridges ?? 4
  const n = ctx.lod(Math.max(spec.cells ?? 8, (spec.ridges ?? 4) * 2.5), 4, 32)
  for (const s of [1, -1]) {
    const lo = gap, hi = span, mid = s * (lo + hi) / 2, half = (hi - lo) / 2
    const a = ctx.anchor({ chain: spec.chain, t: tc, theta: mid })
    if (spec.joints) { a.skin = { joints: [spec.joints[s > 0 ? 0 : 1]], weights: [1] } }
    dome(ctx, a, {
      place: (x, y) => ctx.surf(chain, tc + x * (to - from) / 2, mid + y * half), T, n, skin: a.skin, lip: 0.6,
      // straight along the suture, rounded at the shoulder, drawn to a blunt point at the tip
      outline: ph => { const c = Math.cos(ph), sn = Math.sin(ph), e = sn * s < 0 ? 6 : 2.2; return 1 / (Math.abs(c) ** e + Math.abs(sn) ** e) ** (1 / e) * (1 + 0.12 * Math.max(0, -c) ** 4) },
      lift: (x, y) => T * (0.6 + vault * 0.5 * (1 - x * x) * (1 - y * y)),
      top: (x, y, r) => { let h = vault * 0.3 * (1 - r * r); for (let k = 0; k < ridges; k++) h += 0.5 * bump(y - (k + 0.5) / ridges * 2 + 1, Math.max(0.08, 2.4 / n)) * smoothstep(1, 0.7, r); return h }
    })
  }
}

export const PLATES = { plate, plateRow, shell, wingCase }
