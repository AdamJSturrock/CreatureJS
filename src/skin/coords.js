// Body coordinates for the skin. Every flesh vertex gets a place on an unrolled
// tube round its chain: u runs along the chain in units of the local feature size,
// and the angle is measured from the back (dorsal) side. Axial chains (spine, neck,
// head, jaw, tail) share one continuous u, so stripes flow from nose to tail.
// The feature size follows the chain radius, so markings shrink on thin limbs,
// the snout and the tail tip. Everything comes from bind positions and chains,
// so it is the same at every level of detail.

import { add, sub, scale, dot, cross, norm, perp, clamp, lerp, smoothstep } from '../core/math.js'

const N = 48
const AXIAL = new Set(['spine', 'neck', 'head', 'jaw', 'tail', 'trunk', 'bell', 'shell'])
/** How far along the chain extremity grows, by role. Spine stays 0, the rest run towards 1. */
const REACH = { spine: 0, shell: 0, bell: 0, neck: 0.3, trunk: 1, head: 1, jaw: 1, tail: 1 }
/** How strongly feature size follows radius: 0 constant, 1 proportional. */
export const SHRINK = 0.4

const isAxial = c => AXIAL.has(c.role)

/** Per-chain tables, sampled at N points along t. */
export function chainTables(plan) {
  const chains = plan.chains, ref = refRadius(plan), out = []
  for (const c of chains) {
    const T = { axial: isAxial(c), pos: [], dir: [], D: [], S: [], r: new Float32Array(N), hw: new Float32Array(N), L: new Float32Array(N), U: new Float32Array(N), ext: new Float32Array(N), sign: 1, offset: 0 }
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), p = c.point(t), d = c.dir(t)
      const r = Math.max(1e-5, c.radiusAt(t) * (c.widthAt(t) + c.heightAt(t)) / 2)
      // Back of an axial chain is up (and backwards when it rises); for limbs it is the outer side.
      const D = perp(T.axial ? [0, 1, -0.5] : [c.side || 0, 1, 0], d)
      let S = cross(D, d)
      if (S[0] < 0 && T.axial) S = scale(S, -1)
      T.pos.push(p); T.dir.push(d); T.D.push(D); T.S.push(S)
      T.r[i] = r; T.hw[i] = c.heightAt(t) / Math.max(1e-3, c.widthAt(t)); T.L[i] = ref ** (1 - SHRINK) * r ** SHRINK
      if (i) { const ds = Math.hypot(...sub(p, T.pos[i - 1])); T.U[i] = T.U[i - 1] + ds * 2 / (T.L[i] + T.L[i - 1]) }
    }
    out.push(T)
  }
  // Chain order puts parents first.
  chains.forEach((c, k) => {
    const T = out[k], P = c.parent >= 0 ? out[c.parent] : null
    const reach = REACH[c.role] ?? 1
    if (!P) { for (let i = 0; i < N; i++) T.ext[i] = 0; return }
    const at = clamp(c.at), base = sampleT(P.ext, at)
    for (let i = 0; i < N; i++) T.ext[i] = base + (1 - base) * clamp(reach * i / (N - 1))
    if (T.axial && P.axial) {
      const pd = frameDir(P, at)
      T.sign = P.sign * (dot(T.dir[0], pd) < 0 ? -1 : 1)
      T.offset = P.offset + P.sign * sampleT(P.U, at)
    } else {
      T.sign = 1
      T.offset = 40 + 23.7 * k
    }
  })
  return out
}

/**
 * The unit patterns are sized in: 9% of body length when the plan knows it, so marks land at 2 to 6%
 * of body length on the trunk whatever the build; otherwise the trunk radius.
 */
export function refRadius(plan) {
  if (plan.bodyLength > 0) return 0.09 * plan.bodyLength
  return trunkRadius(plan)
}

/** Typical trunk radius. */
export function trunkRadius(plan) {
  let best = 0, any = 0
  for (const c of plan.chains) {
    if (c.build === 'bones') continue
    for (let i = 0; i <= 8; i++) {
      const r = c.radiusAt(i / 8) * (c.widthAt(i / 8) + c.heightAt(i / 8)) / 2
      if (c.role === 'spine' || c.role === 'bell' || c.role === 'shell') best = Math.max(best, r)
      any = Math.max(any, r)
    }
  }
  return best || any || 0.1
}

const sampleT = (arr, t) => { const x = clamp(t) * (N - 1), i = Math.min(N - 2, Math.floor(x)), f = x - i; return arr[i] + (arr[i + 1] - arr[i]) * f }
const frameDir = (T, t) => { const x = clamp(t) * (N - 1), i = Math.min(N - 2, Math.floor(x)), f = x - i; return norm(add(scale(T.dir[i], 1 - f), scale(T.dir[i + 1], f))) }

/**
 * Where a point lies on chain table T at parameter t.
 * Writes out: u (global, feature units), x, y, z (point on the unrolled tube), up (cosine from the back), side (sine,
 * + to the creature's left), rho (distance from the centre line / chain radius), ext (0 trunk .. 1 tips), L (feature size, m).
 */
export function locate(T, t, px, py, pz, out) {
  const x = clamp(t) * (N - 1), i = Math.min(N - 2, Math.floor(x)), f = x - i, g = 1 - f
  const P0 = T.pos[i], P1 = T.pos[i + 1], d0 = T.dir[i], d1 = T.dir[i + 1], D0 = T.D[i], D1 = T.D[i + 1], S0 = T.S[i], S1 = T.S[i + 1]
  const vx = px - (P0[0] * g + P1[0] * f), vy = py - (P0[1] * g + P1[1] * f), vz = pz - (P0[2] * g + P1[2] * f)
  const dx = d0[0] * g + d1[0] * f, dy = d0[1] * g + d1[1] * f, dz = d0[2] * g + d1[2] * f
  const e = vx * dx + vy * dy + vz * dz
  const wx = vx - dx * e, wy = vy - dy * e, wz = vz - dz * e
  const c = wx * (D0[0] * g + D1[0] * f) + wy * (D0[1] * g + D1[1] * f) + wz * (D0[2] * g + D1[2] * f)
  const s = wx * (S0[0] * g + S1[0] * f) + wy * (S0[1] * g + S1[1] * f) + wz * (S0[2] * g + S1[2] * f)
  const L = T.L[i] * g + T.L[i + 1] * f, r = T.r[i] * g + T.r[i + 1] * f, rho = Math.hypot(c, s) || 1e-9
  const ends = t > 0.9 ? (t - 0.9) * 10 : t < 0.1 ? (0.1 - t) * 10 : 0
  const u = T.offset + T.sign * (T.U[i] * g + T.U[i + 1] * f + e / L * ends)
  // Facing from the section's own shape: on a flat wing or a deep keel the surface faces up or sideways
  // even far from the centre line, so use the ellipse normal rather than the angle.
  const q = T.hw[i] * g + T.hw[i + 1] * f, ec = c / (q * q), en = Math.hypot(ec, s) || 1e-9
  out.u = u; out.up = ec / en; out.side = s / en; out.rho = rho / r; out.L = L
  out.x = u; out.y = c / L; out.z = s / L
  // Arc round the chain from the back, in feature units. Its seam lies on the belly midline.
  out.a = Math.atan2(s, c) * r / L
  out.ext = T.ext[i] * g + T.ext[i + 1] * f
  return out
}

/** Parameter t of the point on chain table T nearest to (x, y, z). */
export function nearestT(T, x, y, z) {
  let best = 1e18, k = 0
  for (let i = 0; i < N; i++) { const p = T.pos[i], d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (d < best) { best = d; k = i } }
  let t = k / (N - 1)
  for (const j of [k - 1, k]) {
    if (j < 0 || j >= N - 1) continue
    const a = T.pos[j], b = T.pos[j + 1], ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2]
    const f = clamp(((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / (ex * ex + ey * ey + ez * ez || 1))
    const qx = a[0] + ex * f - x, qy = a[1] + ey * f - y, qz = a[2] + ez * f - z, d = qx * qx + qy * qy + qz * qz
    if (d <= best) { best = d; t = (j + f) / (N - 1) }
  }
  return t
}

/** How far down a limb its own markings take over from the body's. */
export const LIMB_START = [0.1, 0.38]

/**
 * Coordinates for every vertex of a mesh, for the two chains its markings come from.
 * Returns { tables, A, B, chA, chB, tA, tB, w, up, side, ext, limb }:
 *   A, B   Float32Array(n*5) [u, y, z, a, L]: (u, y, z) a point on the unrolled tube, for seamless 3D noise;
 *          (u, a) the flat unrolled skin, for cells; L the feature size in metres
 *   w      weight of B. Between a body and a limb, B is the limb and w grows along the limb
 *          (LIMB_START), so thigh and shoulder muscles carry the body's markings
 * up, side, ext and limb are blended with the same weight.
 */
export function bodyCoords(plan, mesh) {
  const n = mesh.count, tables = chainTables(plan), chains = plan.chains, o = {}
  const A = new Float32Array(n * 5), B = new Float32Array(n * 5), chA = new Int16Array(n), chB = new Int16Array(n), tA = new Float32Array(n), tB = new Float32Array(n)
  const w = new Float32Array(n), up = new Float32Array(n), side = new Float32Array(n), ext = new Float32Array(n), limb = new Float32Array(n)
  const P = mesh.position, CT = mesh.chainT, I = mesh.info
  const put = (W, v, T, t, x, y, z) => {
    locate(T, t, x, y, z, o)
    const v5 = v * 5
    W[v5] = o.u; W[v5 + 1] = o.y; W[v5 + 2] = o.z; W[v5 + 3] = o.a; W[v5 + 4] = o.L
    return o
  }
  for (let v = 0; v < n; v++) {
    const v3 = v * 3, v4 = v * 4, x = P[v3], y = P[v3 + 1], z = P[v3 + 2], part = mesh.part[v] >= 0
    let a = I[v4] | 0, ta = CT[v4], b = -1, tb = 0, m = part ? 0 : I[v4 + 2]
    if (!tables[a]) a = 0
    if (m > 0.001 && tables[I[v4 + 1] | 0] && (I[v4 + 1] | 0) !== a) { b = I[v4 + 1] | 0; tb = CT[v4 + 2] }
    const TA = tables[a], ca = chains[a]
    let wb = m
    if (!part && !TA.axial && ca.parent >= 0 && (b < 0 || b === ca.parent)) {
      // A limb: the body's markings run on to its root. B becomes the limb, A the body.
      const share = b < 0 ? 1 : 1 - m, grow = smoothstep(LIMB_START[0], LIMB_START[1], ta)
      const body = ca.parent, tBody = b === body ? tb : grow < 1 ? nearestT(tables[body], x, y, z) : 0
      wb = grow * Math.min(1, 2 * share)
      if (wb < 0.999) { chA[v] = body; tA[v] = tBody; chB[v] = a; tB[v] = ta } else { chA[v] = a; tA[v] = ta; chB[v] = -1; wb = 0 }
    } else if (!part && b >= 0 && !tables[b].axial && chains[b].parent === a) {
      // The body, near a limb that may take over.
      wb = smoothstep(LIMB_START[0], LIMB_START[1], tb) * Math.min(1, 2 * m)
      chA[v] = a; tA[v] = ta; chB[v] = b; tB[v] = tb
    } else { chA[v] = a; tA[v] = ta; chB[v] = b; tB[v] = tb }
    if (wb < 0.001) chB[v] = -1
    const T1 = tables[chA[v]]
    put(A, v, T1, tA[v], x, y, z)
    let U = o.up, S = o.side, E = o.ext, Lm = T1.axial ? 0 : 1
    if (chB[v] >= 0) {
      const T2 = tables[chB[v]]
      put(B, v, T2, tB[v], x, y, z)
      U = lerp(U, o.up, wb); S = lerp(S, o.side, wb); E = lerp(E, o.ext, wb); Lm = lerp(Lm, T2.axial ? 0 : 1, wb)
    } else wb = 0
    w[v] = wb; up[v] = U; side[v] = S; ext[v] = E; limb[v] = Lm
  }
  return { tables, A, B, chA, chB, tA, tB, w, up, side, ext, limb }
}
export { sub, dot, cross, norm, perp }
