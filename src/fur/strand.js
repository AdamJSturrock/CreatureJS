// One strand, grown from nothing but its slot number and the coat field. This is the reference the
// GPU kernels follow step by step; it also feeds tests and the groom export.
//
// slot -> triangle (binary search in the prefix of root counts) -> point in the triangle (hash)
//      -> channels by barycentric weights -> guard or undercoat, clump, curl -> curve(s).

import { hash32, rnd, clumpOf } from './hash.js'

/** Which triangle holds strand slot `slot`: the last t with prefix[t] <= slot. */
export function triangleOf(prefix, slot) {
  let lo = 0, hi = prefix.length - 2
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (prefix[mid] <= slot) lo = mid; else hi = mid - 1
  }
  return lo
}

/** Barycentric weights of the k-th root in triangle t. */
export function rootBary(t, k, seed) {
  const h = hash32((hash32((t ^ seed) >>> 0) + k) >>> 0)
  let u = rnd(h), v = rnd(h + 1)
  if (u + v > 1) { u = 1 - u; v = 1 - v }
  return [1 - u - v, u, v, h]
}

/**
 * Everything about strand `slot` in bind pose.
 * Returns { slot, tri, bary, root, normal, dir, length, width, lift, color, ao, under, stiffness, curl, phase, clump, pull, seed, skin }
 * where clump is the offset in metres from the root to its clump's centre, in the skin's plane.
 */
export function strandAt(coat, slot) {
  const { spec, vertex: V, triangles, prefix } = coat
  const t = triangleOf(prefix, slot), k = slot - prefix[t]
  const [ba, bb, bc, h] = rootBary(t, k, spec.seed)
  const ia = triangles[t * 3] * 16, ib = triangles[t * 3 + 1] * 16, ic = triangles[t * 3 + 2] * 16
  const ch = i => ba * V[ia + i] + bb * V[ib + i] + bc * V[ic + i]
  const root = [ch(0), ch(1), ch(2)], normal = unit([ch(4), ch(5), ch(6)])
  let dir = unit([ch(8), ch(9), ch(10)])
  const under = rnd(h + 3) < spec.under
  const jitter = rnd(h + 4), lift0 = ch(11)
  let length = ch(3) * (under ? spec.underLength * (0.75 + 0.5 * jitter) : 0.82 + 0.36 * jitter)
  // clumps are cells of a jittered grid in bind space, so they stay put at every level of detail
  const cl = clumpOf(root, spec.clump * spec.bodyLength, spec.seed)
  const off = [cl.c[0] - root[0], cl.c[1] - root[1], cl.c[2] - root[2]], on = dot(off, normal)
  let clump = [off[0] - normal[0] * on, off[1] - normal[1] * on, off[2] - normal[2] * on]
  // a hair reaches at most part of its length towards its clump
  const cm = Math.hypot(clump[0], clump[1], clump[2]), cmax = 0.6 * length
  if (cm > cmax) clump = [clump[0] * cmax / cm, clump[1] * cmax / cm, clump[2] * cmax / cm]
  // each hair and each lock varies a little in tone
  const tone = (0.87 + 0.26 * rnd(h + 8)) * (0.94 + 0.12 * rnd(cl.id + 9))
  // a lock leans its own way a little
  dir = turn(dir, normal, (rnd(cl.id + 7) - 0.5) * 0.6 * (under ? 0.4 : 1))
  return {
    slot, tri: t, bary: [ba, bb, bc], root, normal, dir, length,
    width: ch(7) * (under ? 0.7 : 1.2),
    lift: lift0 + (under ? 0.3 : 0) + (rnd(h + 5) - 0.5) * 0.3,
    color: [ch(12) * tone, ch(13) * tone, ch(14) * tone], ao: ch(15), under,
    stiffness: spec.stiffness * (under ? 0.6 : 1), curl: spec.curl * (under ? 2.4 : 1), waves: spec.waves * (under ? 1.6 : 1),
    phase: rnd(h + 6) * Math.PI * 2, clump, pull: spec.pull * (under ? 0.3 : 1), clumpId: cl.id, seed: h,
    skin: { tri: [triangles[t * 3], triangles[t * 3 + 1], triangles[t * 3 + 2]], bary: [ba, bb, bc] }
  }
}

/**
 * A point on a strand at s (0 root to 1 tip), in the same space as its root, normal and dir.
 * env: { gravity: [x,y,z] (unit, default down), sway: [x,y,z] metres of tip push from wind and
 * the body's motion per metre of hair, wet 0..1 (wet hair clumps hard and hangs) }
 */
export function curvePoint(st, s, env = {}) {
  const d = shape(st, s, env), t = shape(st, 1, env), L = st.length, n = st.normal
  // bends, waves and the clump's pull must not make a hair longer than it is
  const reach = Math.hypot(t[0], t[1], t[2]), f = reach > L ? L / reach : 1
  const out = [st.root[0] + d[0] * f, st.root[1] + d[1] * f, st.root[2] + d[2] * f]
  // never dip into the skin: keep a floor that rises towards the tip
  const h = d[0] * f * n[0] + d[1] * f * n[1] + d[2] * f * n[2], floor = L * s * (st.under ? 0.16 : 0.1)
  if (h < floor) for (let i = 0; i < 3; i++) out[i] += n[i] * (floor - h)
  return out
}

/** The offset from the root to s along a strand, before the length and the skin floor are enforced. */
export function shape(st, s, env = {}) {
  const g = env.gravity ?? [0, -1, 0], sway = env.sway ?? [0, 0, 0], wet = env.wet ?? 0
  const n = st.normal, d = st.dir, L = st.length
  const lift = st.lift * (1 - 0.7 * wet), cl = Math.cos(lift), sl = Math.sin(lift)
  const v0 = [d[0] * cl + n[0] * sl, d[1] * cl + n[1] * sl, d[2] * cl + n[2] * sl]
  const side = unit(cross(n, d)), gd = dot(g, v0), gp = [g[0] - v0[0] * gd, g[1] - v0[1] * gd, g[2] - v0[2] * gd]
  const limp = 1 - st.stiffness * (1 - 0.6 * wet), droop = limp * 0.9 + wet * 0.6, curl = st.curl * (1 - 0.8 * wet)
  const ang = st.waves * Math.PI * 2 * s + st.phase, wave = Math.sin(ang) * curl * s, lean = Math.cos(ang) * curl * s * 0.5
  const s2 = s * s, pull = Math.min(1, st.pull + wet * 0.6) * s2
  const out = [0, 0, 0]
  for (let i = 0; i < 3; i++) out[i] = L * (v0[i] * s + gp[i] * droop * 0.5 * s2 + side[i] * wave + n[i] * lean + sway[i] * limp * s2) + st.clump[i] * pull
  return out
}

/** Width at s, before level of detail: hair tapers over its last part. */
export function widthAt(st, s, taper = 0.9) {
  const k = Math.min(1, Math.max(0, (s - 0.35) / 0.65))
  return st.width * (1 - taper * k * k * (3 - 2 * k))
}

/**
 * Colour along a hair (agouti): dark at the root, a pale band, a darker tip, scaled so that the
 * mean along the hair equals the skin colour under it. Undercoat is paler and greyer.
 */
export function colorAt(st, s, agouti) {
  const m = agoutiGain(s, agouti) / agoutiMean(agouti), c = st.color
  if (!st.under) return [c[0] * m, c[1] * m, c[2] * m]
  const y = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2]
  return [(c[0] * 0.6 + y * 0.4) * 1.15 * m, (c[1] * 0.6 + y * 0.4) * 1.15 * m, (c[2] * 0.6 + y * 0.4) * 1.15 * m]
}
export function agoutiGain(s, a) {
  const root = a.root + (1 - a.root) * smooth(0, 0.35, s)
  const band = 1 + (a.bandGain - 1) * Math.exp(-(((s - a.band) / a.bandWidth) ** 2))
  const tip = 1 - (1 - a.tip) * smooth(0.78, 1, s)
  return root * band * tip
}
/** Mean of agoutiGain over a hair, weighted towards the outer part that shows. */
export function agoutiMean(a) {
  let s = 0, w = 0
  for (let i = 0; i < 32; i++) { const x = (i + 0.5) / 32, k = 0.3 + x; s += agoutiGain(x, a) * k; w += k }
  return s / w
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0] }
const turn = (d, n, a) => { const s = cross(n, d), c = Math.cos(a), si = Math.sin(a); return unit([d[0] * c + s[0] * si, d[1] * c + s[1] * si, d[2] * c + s[2] * si]) }
