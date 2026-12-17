// Arthropod armour: rigid limb segments with socket cuffs and soft joints, and crushing molars.

import { add, sub, scale, mad, dot, cross, norm, perp, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { gridNormals, emitGrid, prof, bump } from './kit.js'
import { hornGeom } from './horns.js'
import { revolve } from './growths.js'

/**
 * An exoskeleton over a jointed chain (usually built as 'bones'): one rigid shell per bone, narrow
 * where it leaves the joint, swelling, then flaring into a socket cuff that the next segment sits in.
 * A short dark membrane fills each joint, a keel runs along the top (theta) and a row of spines stands
 * on it. Each shell is bound to its own bone, so knees bend without bending armour.
 * radius (profile over the chain, builder units), cuff, keel, spines (per segment), spine (length share),
 * theta (where the keel and spines run), flat (sideways squash), tip (the last segment ends in a point).
 */
export function exo(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], J = chain.joints, nb = J.length - 1
  const cuff = spec.cuff ?? 0.42, keel = spec.keel ?? 0.22, flat = spec.flat ?? 0.82, theta = spec.theta ?? 0
  const rows = ctx.lod(spec.rows ?? 7, 4, 16), sides = ctx.lod(spec.sides ?? 8, 5, 16), joint = ctx.region(spec.region ?? 'joint')
  const r = ctx.rng('exo')
  for (let j = 0; j < nb; j++) {
    const A = plan.joints[J[j]].pos, B = plan.joints[J[j + 1]].pos, d = norm(sub(B, A)), len = Math.hypot(...sub(B, A))
    if (len < 1e-6) continue
    const tm = (chain.jt[j] + chain.jt[j + 1]) / 2, f = nb > 1 ? j / (nb - 1) : 0.5
    const R = (spec.radius !== undefined ? prof(spec.radius, f) * u : chain.radiusAt(tm) * Math.max(chain.widthAt(tm), chain.heightAt(tm)))
    const fr = chain.frame(tm), c = Math.cos(theta), s = Math.sin(theta)
    const up = perp(add(scale(fr.up, c), scale(fr.side, s)), d), lat = cross(d, up)
    const skin = { joints: [J[j]], weights: [1] }, last = j === nb - 1 && spec.tip !== false
    // the segment starts a little inside the previous cuff and ends a little past its own joint;
    // the first one reaches back into the body, wherever the chain's root joint sits
    let a0 = j ? -0.08 : -0.02
    const a1 = last ? 1 : 1.04
    if (!j) {
      const lie = { chain: chain.id, R, work: ctx.field.near(A[0], A[1], A[2], len * 2 + R * 4 + ctx.field.kmax), tubes: ctx.tubesNear(A, len * 2), ground: true }
      let g = 0, dd = ctx.sdf(A, lie)
      while (dd > -0.3 * R && dd < 1e8 && g < len * 2) { g += R * 0.25; dd = ctx.sdf(mad(A, d, -g), lie) }
      if (dd <= -0.3 * R) a0 = Math.min(a0, -g / len)
    }
    const P = [], M = []
    for (let i = 0; i <= rows; i++) {
      const x = i / rows, at = lerp(a0, a1, x), cpos = mad(A, d, at * len)
      let rr = R * (0.68 + 0.32 * Math.sin(Math.PI * clamp(x * 0.9)) ** 0.7)
      if (!last) rr *= 1 + cuff * smoothstep(0.8, 1, x) ** 1.5
      else rr *= Math.max(0.12, 1 - smoothstep(0.55, 1, x) * 0.88)
      rr *= x < 0.14 ? lerp(0.74, 1, x / 0.14) : 1
      for (let k = 0; k < sides; k++) {
        const ph = k / sides * TAU, cp = Math.cos(ph), sp = Math.sin(ph)
        const ridge = 1 + keel * bump(Math.atan2(sp, cp), 0.55) * (0.4 + 0.6 * Math.sin(Math.PI * x))
        P.push(add(cpos, add(scale(up, rr * cp * ridge), scale(lat, rr * sp * flat))))
      }
      M.push(x)
    }
    const N = gridNormals(P, rows + 1, sides, true), probe = (rows >> 1) * sides, mid = mad(A, d, len * lerp(a0, a1, 0.5))
    const flip = dot(N[probe], sub(P[probe], mid)) < 0
    emitGrid(ctx.sink, P, rows + 1, sides, {
      wrap: true, normals: N, flip, slot: SLOT[spec.slot ?? 'hard'], skin,
      // the cuff's rim and the keel wear pale; the neck inside the previous cuff stays dark
      meta: (i, k, jj) => ({ uv: [jj / sides, M[i] * len / (TAU * R)], info: [chain.id, 0, 0, 0], chainT: [lerp(chain.jt[j], chain.jt[j + 1], M[i]), theta, 0, 0], field: [M[i] < 0.12 ? 0.35 : 0.8, smoothstep(0.85, 1, M[i]) * 0.8 + 0.4 * bump(k / sides * TAU - (k > sides / 2 ? TAU : 0), 0.6), 1, (j + M[i]) / nb] })
    })
    // the soft joint: a dark rounded knuckle of skin that both segments sit in, at any angle between them
    if (!last && ctx.detail >= 0.35) {
      const Q = [], m = ctx.lod(4, 3, 8), Rj = R * 0.88, w = sides
      for (let i = 0; i <= m; i++) {
        const a = i / m * Math.PI, rr = Math.sin(a) * Rj, h = -Math.cos(a) * Rj
        for (let k = 0; k < w; k++) { const ph = k / w * TAU; Q.push(add(mad(B, d, h), add(scale(up, rr * Math.cos(ph)), scale(lat, rr * Math.sin(ph) * flat)))) }
      }
      const NQ = gridNormals(Q, m + 1, w, true), fl = dot(NQ[(m >> 1) * w], sub(Q[(m >> 1) * w], B)) < 0
      emitGrid(ctx.sink, Q, m + 1, w, { wrap: true, normals: NQ, flip: fl, slot: SLOT.flesh, skin: ctx.mixSkin([[skin, 0.5], [{ joints: [J[j + 1]], weights: [1] }, 0.5]]), meta: () => ({ info: [chain.id, 0, 0, joint], chainT: [chain.jt[j + 1], theta, 0, 0], field: [0.3, -0.5, 0.4, (j + 1) / nb] }) })
    }
    // a row of spines along the keel, leaning towards the tip
    const n = Math.round(prof(spec.spines, f, 0)), sl = (spec.spine ?? 0.9) * R / u
    for (let k = 0; k < n; k++) {
      const x = (k + 0.5 + (r.next() - 0.5) * 0.3) / n * 0.75 + 0.12, cpos = mad(A, d, x * len), rr = R * (0.8 + 0.2 * Math.sin(Math.PI * x)) * (1 + keel)
      const at = mad(cpos, up, rr * 0.9), side = (k % 2 ? 1 : -1) * (spec.splay ?? 0.25)
      hornGeom(ctx, { length: sl * (0.7 + r.next() * 0.6), radius: R / u * 0.17, curve: 0.35, thin: 0.4, base: 0.3, sides: 5, rings: 3, sink: 0.6, collar: false, dir: norm(add(add(up, scale(d, 0.9)), scale(lat, side))), bend: d },
        { pos: at, normal: up, along: d, side: lat, skin, t: tm, theta, chain: chain.id, R, work: null, ground: false }, { dressed: false })
    }
  }
}

/**
 * Crushing molars along the biting edge of a claw finger: rounded, uneven, some doubled, packed
 * shoulder to shoulder and set into the edge. from, to, theta (the biting side), count, size (profile).
 */
export function molars(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], r = ctx.rng('molars')
  const from = spec.from ?? 0.15, to = spec.to ?? 0.85, n = ctx.lod(spec.count ?? 6, 2, 30), theta = spec.theta ?? Math.PI
  const sides = ctx.lod(spec.sides ?? 7, 5, 12)
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, t = lerp(from, to, f + (r.next() - 0.5) * 0.25 / n), g = ctx.surf(chain, t, theta + (r.next() - 0.5) * 0.3)
    const base = spec.size !== undefined ? prof(spec.size, f) * u : chain.radiusAt(t) * 0.45, s = base * (0.65 + r.next() * 0.7)
    const lump = 0.12 + r.next() * 0.14, cusps = 2 + Math.floor(r.next() * 3)
    const shape = { rows: [[0.95, -0.35], [1, 0.05], [0.92, 0.32], [0.68, 0.52], [0.32, 0.6], [0, 0.58]], lobes: cusps, lobeAll: true, lip: lump }
    const opts = { skin: ctx.skinAt(chain, t), info: [chain.id, 0, 0, 0], chainT: [t, theta, 0, 0], slot: SLOT[spec.slot ?? 'hard'], sides, ruffle: 1, seed: r.next(), lean: chain.dir(t) }
    revolve(ctx, shape, mad(g.pos, g.normal, -s * 0.15), g.normal, s, opts)
    // now and then a second, smaller cusp fused to the side of the first
    if (r.chance(0.35)) revolve(ctx, shape, mad(mad(g.pos, chain.dir(t), s * 0.6), g.normal, -s * 0.2), g.normal, s * 0.6, { ...opts, seed: r.next() })
  }
}

export const LIMBS = { exo, molars }
