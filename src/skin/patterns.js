// Markings as smooth signed fields per vertex: below 0 is inside a mark.
// Each pattern reads the unrolled-tube coordinates from coords.js, so marks follow
// the body, shrink on thin parts and are the same at every level of detail.
// Where two chains meet, the two chains' fields cross-fade, so nothing tears.

import { clamp, smoothstep, lerp, TAU } from '../core/math.js'
import { noise3, fbm3, cells2 } from './noise.js'

const C = {}, C2 = {}
/** Soft limit so far-away values never blow up a shader's edge width. */
const lim = x => x > 1 ? 1 : x < -1 ? -1 : x

/**
 * Pattern kinds. Each has:
 *   size     spacing of the marks in feature units (about one local radius)
 *   color    palette role the marks take
 *   body     'dorsal' fades out on the belly, 'all' wraps round
 *   field(x, y, z, a, k)  signed value at tube point (x, y, z) and flat skin point (x, a); k holds the
 *                      vertex context (up, side, ext, role, seed, ...)
 *                      and may set k.inner (0..1) for a second, soft level inside the mark.
 */
export const PATTERNS = {
  bands: { size: 1.15, color: 'mark', body: 'all', about: 'Broad rings round the body',
    field(x, y, z, a, k) {
      const p = x / this.size + fbm3(x * 0.22, y * 0.22, z * 0.22, k.seed, 2) * 0.3
      return (lerp(0.55, -0.15, k.coverage) - Math.cos(p * TAU) + noise3(x * 0.7, y * 0.7, z * 0.7, k.seed + 3) * 0.25) * 0.2 * this.size
    } },
  stripes: { size: 0.6, color: 'mark', body: 'dorsal', about: 'Tiger stripes: narrow, slanted, with forks and breaks',
    field(x, y, z, a, k) {
      const s = 1 / this.size, w = fbm3(x * 0.22, y * 0.22, z * 0.22, k.seed, 2) * 0.6
      const p = (x + (k.axial ? (1 - k.up) * 0.35 : 0)) * s + w
      const c = Math.cos(p * TAU)
      // A fork: where this noise rises, a stripe splits into two thinner ones.
      const fk = smoothstep(0.2, 0.5, noise3(x * 0.35 + 9, y * 0.35, z * 0.35, k.seed + 7))
      const f = c + fk * 0.9 * (Math.cos(p * TAU * 2) - c) * smoothstep(0.2, 0.9, c)
      const thr = lerp(0.7, 0.25, k.coverage) + Math.max(0, noise3(x * 0.5 - 4, y * 0.5, z * 0.5, k.seed + 11)) * 0.55
      return (thr - f) * 0.12 * this.size
    } },
  saddle: { size: 1, color: 'mark', body: 'dorsal', about: 'One dark patch over the back',
    field(x, y, z, a, k) {
      const edge = 0.3 + fbm3(x * 0.6, y * 0.6, z * 0.6, k.seed, 3) * 0.2 - k.coverage * 0.25
      const along = k.trunk ? Math.abs(x - k.trunk[0]) / Math.max(0.5, k.trunk[1]) - 0.85 : 1
      return Math.max((edge - k.up) * 0.8, along * 0.6, (k.ext - 0.3) * 2, k.limb > 0.5 ? (0.25 - k.ext) * 2 + (edge - k.up) * 0.8 : -1)
    } },
  spots: { size: 0.48, color: 'mark', body: 'dorsal', about: 'Irregular round spots of mixed size',
    field(x, y, z, a, k) {
      const s = 1 / this.size, wx = noise3(x * 0.8, y * 0.8, z * 0.8, k.seed) * 0.35
      const c = cells2(x * s + wx, a * s - wx, k.seed + 3, 0.85, C)
      if (c.id < 0.14) return 0.5
      const r = lerp(0.17, 0.34, c.id) * lerp(0.8, 1.2, k.coverage)
      return (c.f1 + noise3(x * 5, y * 5, z * 5, k.seed + 5) * 0.05 - r) * this.size
    } },
  rosettes: { size: 0.9, color: 'mark', body: 'dorsal', about: 'Broken rings of dark blotches round a darker centre, small dots between',
    field(x, y, z, a, k) {
      const s = 1 / this.size, wx = noise3(x * 0.6, y * 0.6, z * 0.6, k.seed) * 0.22
      const c = cells2(x * s * 1.05 + wx, a * s - wx, k.seed + 13, 0.75, C)
      const R0 = lerp(0.25, 0.32, c.id), n = 3 + Math.floor(c.id * 1.99)
      const wob = noise3(x * 3, y * 3, z * 3, k.seed + 17) * 0.025, d = c.f1 + wob
      // Crescents round the ring with narrow breaks between them.
      const ang = Math.atan2(c.dy, c.dx) + noise3(x * 1.5, y * 1.5, z * 1.5, k.seed + 18) * 0.5
      const blob = Math.cos(ang * n + c.id * 40) * 0.5 + 0.5
      const ring = Math.abs(d - R0) - (0.04 + 0.055 * blob) * lerp(0.85, 1.15, k.coverage) + smoothstep(0.16, 0.06, blob) * 0.09
      k.inner = smoothstep(R0 - 0.02, R0 - 0.12, d)
      const dt = cells2(x * s * 2.8 + 5, a * s * 2.8, k.seed + 19, 0.9, C2)
      const dot = d < R0 + 0.14 || dt.id < 0.5 ? 1 : (dt.f1 - 0.13) / 2.8
      return Math.min(ring, dot) * this.size
    } },
  marbling: { size: 0.55, color: 'mark', body: 'dorsal', about: 'Marbled: flowing dark bands of uneven width, swelling into blotches and thinning to threads',
    field(x, y, z, a, k) {
      const s = 1 / this.size, wx = fbm3(x * s * 0.3, y * s * 0.45, z * s * 0.45, k.seed + 23, 2) * 1.1, wa = fbm3(x * s * 0.3 + 7, y * s * 0.45, z * s * 0.45, k.seed + 27, 2) * 0.9
      const c = cells2(x * s * 0.55 + wx, a * s * 1.1 + wa, k.seed + 29, 1, C)
      const width = lerp(0.025, 0.14, smoothstep(-0.35, 0.45, noise3(x * s * 0.5, y * s * 0.5, z * s * 0.5, k.seed + 31))) * lerp(0.7, 1.4, k.coverage)
      return ((c.f2 - c.f1) - width) * this.size * 0.9
    } },
  reticulated: { size: 0.5, color: 'mark', body: 'dorsal', about: 'Polygon patches split by pale lines; glowing cracks when inverted',
    field(x, y, z, a, k) {
      const s = 1 / this.size, w = fbm3(x * 0.5, y * 0.5, z * 0.5, k.seed + 31, 2) * 0.3
      const c = cells2(x * s * 0.85 + w, a * s - w, k.seed + 37, 0.95, C)
      const wob = 1 + noise3(x * 2, y * 2, z * 2, k.seed + 41) * 0.45, e = c.f2 - c.f1
      if (k.invert) return (e - lerp(0.02, 0.055, k.coverage) * wob) * this.size
      return (lerp(0.2, 0.09, k.coverage) * wob - e) * this.size
    } },
  ocelli: { size: 2.1, color: 'mark', body: 'flank', about: 'A few large eyespots with a bright ring',
    field(x, y, z, a, k) {
      const s = 1 / this.size, c = cells2(x * s, a * s, k.seed + 43, 0.6, C)
      if (c.id > lerp(0.3, 0.65, k.coverage) || k.up > 0.9 || k.up < -0.45) return 0.6
      const d = c.f1 / lerp(0.8, 1.1, c.id), r1 = 0.1, r2 = 0.2, r3 = 0.26
      k.inner = smoothstep(r2 + 0.01, r2 - 0.03, d) * smoothstep(r1 - 0.03, r1 + 0.01, d)
      const f = d < (r1 + r2) / 2 ? d - r1 : d < (r2 + r3) / 2 ? r2 - d : d - r3
      return f * this.size
    } },
  speckle: { size: 0.2, color: 'mark', body: 'dorsal', about: 'Fine flecks',
    field(x, y, z, a, k) {
      const s = 1 / this.size, c = cells2(x * s, a * s, k.seed + 47, 1, C)
      if (c.id < lerp(0.6, 0.2, k.coverage)) return 0.4
      return (c.f1 - lerp(0.1, 0.22, c.id)) * this.size
    } },
  flankStripe: { size: 1, color: 'mark', body: 'all', about: 'A dark band along the side, between back and belly',
    field(x, y, z, a, k) {
      if (!k.axial || k.ext > 0.55) return 0.6
      const level = -0.08 + noise3(x * 0.3, 0, 0, k.seed + 53) * 0.08
      return (Math.abs(k.up - level) - lerp(0.07, 0.15, k.coverage)) * 1.4 + smoothstep(0.25, 0.5, k.ext) * 0.6
    } },
  veins: { size: 0.7, color: 'mark', body: 'all', about: 'Veins that wander and fork: a warped cell network, thick trunks and thin branches',
    field(x, y, z, a, k) {
      const s = 1 / this.size, wx = fbm3(x * s * 0.35, y * s * 0.35, z * s * 0.35, k.seed + 59, 2) * 0.7, wa = noise3(x * s * 0.5 + 3, y * s * 0.5, z * s * 0.5, k.seed + 60) * 0.6
      const big = cells2(x * s * 0.6 + wx, a * s * 0.6 + wa, k.seed + 61, 1, C), small = cells2(x * s * 1.7 + wx * 2, a * s * 1.7 + wa * 2, k.seed + 62, 1, C2)
      const trunk = (big.f2 - big.f1) - lerp(0.05, 0.09, k.coverage), branch = (small.f2 - small.f1) - lerp(0.03, 0.05, k.coverage) + (small.id > 0.55 ? 0.2 : 0)
      return Math.min(trunk * 0.9, branch * 0.5)
    } },
  bellyLine: { size: 1, color: 'mark2', body: 'all', about: 'A sharp, wavy line between dark back and pale belly',
    field(x, y, z, a, k) {
      if (!k.axial) return 0.6
      const level = lerp(-0.15, 0.2, k.coverage) + noise3(x * 0.45, 0, k.side * 0.3, k.seed + 67) * 0.16
      return (k.up - level) * 0.9
    } },
  mask: { size: 1, color: 'mark', body: 'all', about: 'A dark mask through the eyes',
    field(x, y, z, a, k) {
      if (!k.eyes.length || k.ext < 0.2) return 0.6
      let best = 9
      for (const e of k.eyes) {
        const dx = (k.p[0] - e.p[0]) / e.r, dy = (k.p[1] - e.p[1]) / e.r, dz = (k.p[2] - e.p[2]) / e.r
        best = Math.min(best, Math.hypot(dx * 0.9, dy * 1.3, dz * (dz < 0 ? 0.45 : 1.1)))
      }
      return (best / lerp(2.8, 4, k.coverage) - 1 + noise3(x * 2, y * 2, z * 2, k.seed + 71) * 0.12) * 0.5
    } },
  socks: { size: 1, color: 'mark', body: 'all', about: 'Dark lower legs',
    field(x, y, z, a, k) {
      if (k.limb < 0.5) return 0.6
      const edge = lerp(0.72, 0.5, k.coverage) + noise3(x * 1.2, y * 1.2, z * 1.2, k.seed + 73) * 0.06
      return (edge - k.ext) * 2
    } },
  tailRings: { size: 0.8, color: 'mark', body: 'all', about: 'Rings round the tail',
    field(x, y, z, a, k) {
      if (k.role !== 'tail') return 0.6
      const p = x / this.size + noise3(x * 0.4, y * 0.4, z * 0.4, k.seed + 79) * 0.15
      return (lerp(0.15, -0.3, k.coverage) - Math.cos(p * TAU)) * 0.2 + smoothstep(0.15, 0, k.t) * 0.8
    } }
}

/** Kinds that read as markings on the trunk, for seeded picks. */
export const PRIMARY = ['stripes', 'spots', 'rosettes', 'marbling', 'reticulated', 'bands', 'saddle', 'speckle', 'flankStripe', 'ocelli', 'veins', 'bellyLine']
/** Large shapes with long smooth edges. With a second layer, paint bakes these softly into the ground colour. */
export const REGIONS = ['bellyLine', 'saddle', 'socks', 'mask', 'flankStripe']
/** Kinds that sit well on top of another pattern. */
export const SECONDARY = ['mask', 'socks', 'tailRings', 'bellyLine', 'speckle', 'flankStripe']

/** Circumference of a chain at t, in feature units. */
function girth(T, t) {
  const N = T.r.length, x = Math.min(1, Math.max(0, t)) * (N - 1), i = Math.min(N - 2, Math.floor(x)), f = x - i
  return 6.2832 * (T.r[i] * (1 - f) + T.r[i + 1] * f) / (T.L[i] * (1 - f) + T.L[i + 1] * f)
}

/**
 * A layer spec: { kind, size (multiplies the kind's spacing), coverage 0..1, color (palette role), invert, seed,
 *   strength (0..1, how far marks go from the ground to their colour; default 0.55, 1 for bold schemes and glow),
 *   keep (true keeps large marks on colossal animals) }.
 * Strings are accepted for kind alone.
 */
export function layerSpec(spec, seed = 1, i = 0) {
  const s = typeof spec === 'string' ? { kind: spec } : { ...spec }
  if (!PATTERNS[s.kind]) throw new RangeError(`Unknown pattern "${s.kind}". Known: ${Object.keys(PATTERNS).join(', ')}`)
  return { kind: s.kind, size: s.size ?? 1, coverage: clamp(s.coverage ?? 0.5), color: s.color ?? PATTERNS[s.kind].color, invert: !!s.invert, glow: s.glow ?? 0, strength: s.strength, keep: !!s.keep, seed: (s.seed ?? seed) * 7919 + i * 104729 | 0 }
}

/**
 * Evaluate up to two layers on every listed vertex.
 * coords from bodyCoords; layers from layerSpec; ctx: { eyes: [{ p, r }], trunk: [uMid, halfLength] }.
 * Returns { field (signed, -1..1), layer (which layer owns the mark, 0 or 1), inner (0..1 soft second level), mask (0..1 opacity) }.
 */
export function evalPatterns(plan, mesh, coords, layers, ctx = {}, only = null) {
  const n = mesh.count, field = new Float32Array(n).fill(1), layer = new Uint8Array(n), inner = new Float32Array(n), mask = new Float32Array(n)
  if (!layers.length) return { field, layer, inner, mask }
  const k = { seed: 0, up: 0, side: 0, ext: 0, limb: 0, axial: 1, role: '', t: 0, circ: 99, narrow: 0, p: [0, 0, 0], eyes: ctx.eyes ?? [], trunk: ctx.trunk, coverage: 0.5, invert: false, inner: 0 }
  const { A, B, up, side, ext, limb, w, chA, chB, tA, tB, tables } = coords, P = mesh.position
  const kinds = layers.map(l => Object.assign(Object.create(PATTERNS[l.kind]), { size: PATTERNS[l.kind].size * l.size }))
  for (let v = 0; v < n; v++) {
    if (only && !only[v]) continue
    const v5 = v * 5, m = w[v]
    k.up = up[v]; k.side = side[v]; k.ext = ext[v]; k.limb = limb[v]; k.p[0] = P[v * 3]; k.p[1] = P[v * 3 + 1]; k.p[2] = P[v * 3 + 2]
    let best = 1, who = 0, inn = 0, op = 0
    for (let l = 0; l < layers.length; l++) {
      const L = layers[l], pat = kinds[l]
      k.seed = L.seed; k.coverage = L.coverage; k.invert = L.invert
      const at = (W, chain, t) => {
        const T = tables[chain]
        k.axial = T?.axial ? 1 : 0; k.role = plan.chains[chain]?.role ?? ''; k.t = t; k.inner = 0
        k.circ = T ? girth(T, t) : 99
        // Spots turn into bands as a part narrows (never the reverse): squeeze the around-coordinate.
        k.narrow = smoothstep(8, 4, k.circ / pat.size)
        const a = W[v5 + 3] * (1 - k.narrow) ** 2
        return pat.field(W[v5], W[v5 + 1], W[v5 + 2], a, k)
      }
      let f = at(A, chA[v], tA[v]), ki = k.inner, nar = k.narrow
      if (m > 0.001) { const g = at(B, chB[v], tB[v]); f = lerp(f, g, m); ki = lerp(ki, k.inner, m); nar = lerp(nar, k.narrow, m) }
      // Marks shrink away on the belly and at the tips rather than fading like a decal.
      // Fields are signed distances in feature units, so these shifts are too.
      const body = PATTERNS[L.kind].body
      // Where a part is narrow enough for marks to become rings, let the rings close round it.
      let shrink = smoothstep(0.62, 1, k.ext) * 0.25 * (1 - nar * 0.85)
      if (body === 'dorsal') shrink += smoothstep(-0.25, -0.95, k.up) * 0.28 * (1 - nar)
      if (body === 'flank') shrink += smoothstep(-0.3, -0.7, k.up) * 0.4
      f = lim(f + shrink)
      if (f < best) { best = f; who = l }
      inn = Math.max(inn, ki * (f < 0.2 ? 1 : 0))
      op = Math.max(op, 1 - smoothstep(0.75, 1, k.ext) * 0.6)
    }
    field[v] = best; layer[v] = who; inner[v] = inn; mask[v] = op
  }
  return { field, layer, inner, mask }
}
