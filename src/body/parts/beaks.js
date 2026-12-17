// Mouthparts and head crests: beaks (upper and lower halves), insect mandibles and casques.

import { add, sub, scale, mad, dot, cross, norm, perp, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { curveLine, gridNormals, emitGrid, collar, prof, bump } from './kit.js'
import { hornGeom } from './horns.js'

const chainLen = c => { let s = 0, p = c.point(0); for (let i = 1; i <= 12; i++) { const q = c.point(i / 12); s += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q } return s }
const saw = x => { const f = x - Math.floor(x); return f < 0.7 ? f / 0.7 : (1 - f) / 0.3 }

/**
 * One half of a beak, sheathing the end of a head (or jaw) chain from t onwards.
 * The upper half arches over a culmen and hooks down at the tip; its cutting edge (tomium) is the
 * lowest line, with optional serrations. lower: true builds the lower half, which sits inside the upper.
 * width and depth default to the chain's own section where the beak starts.
 */
export function beak(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], t = spec.t ?? 0.7, lower = !!spec.lower
  const f = chain.frame(t), R = chain.radiusAt(t), L = spec.length !== undefined ? spec.length * u : chainLen(chain) * (1 - t) * 1.7
  const W = (spec.width ?? R * chain.widthAt(t) / u * 1.06) * u, D = (spec.depth ?? R * chain.heightAt(t) / u * 1.08) * u
  const hook = spec.hook ?? (lower ? 0.15 : 0.9), serrate = spec.serrate ?? 0, sign = lower ? -1 : 1
  const rows = ctx.lod(spec.rows ?? 10, 4, 32), cols = ctx.lod(spec.cols ?? 12, 6, 40)
  const dir = spec.dir ? norm(spec.dir) : f.dir, up = perp(f.up, dir)
  // the tomium runs a little below the chain's centre line, so the upper half holds most of the head
  const base = mad(f.pos, up, -sign * D * (spec.edge ?? 0.25)), back = R * 0.5
  const line = curveLine(mad(base, dir, -back), dir, scale(up, -sign), L + back, { curve: hook, curl: 0.8, steps: rows })
  const P = [], M = [], cl = chainLen(chain)
  for (let i = 0; i <= rows; i++) {
    const s = i / rows, c = line.p[i], d = line.d[i], upv = perp(scale(line.b[i], -sign), d), lat = cross(d, upv)
    const taper = Math.max(0, 1 - s ** (spec.blunt ? 2.5 : 1.25)) ** 0.75
    let w = W * taper * (lower ? 0.93 : 1), h = D * (lower ? 0.55 : 1) * taper ** 0.8 * lerp(1, 0.75, s)
    // where flesh is still inside, the sheath must cover it
    const tt = t + (s * (L + back) - back) / cl, cap = chain.radiusAt(1) / cl
    if (tt > 0 && tt < 1 + cap) {
      let top = 0, half = 0
      for (const e of [-0.6, 0, 0.6]) {
        const q = clamp(tt + e * (L + back) / rows / cl), over = Math.max(0, tt - 1) / cap, k = Math.sqrt(Math.max(0, 1 - over * over))
        const fc = chain.point(q)
        top = Math.max(top, dot(sub(ctx.surf(chain, q, lower ? Math.PI : 0).pos, c), upv) * sign * k)
        half = Math.max(half, Math.abs(dot(sub(ctx.surf(chain, q, Math.PI / 2).pos, fc), lat)) * k)
      }
      w = Math.max(w, half * 1.12); h = Math.max(h, top * 1.1)
    }
    // the sheath starts just inside the face and swells out of it, so there is no step at the seam
    const seat = lerp(0.9, 1, smoothstep(0, 0.16, s)); w *= seat; h *= seat
    const pal = h * 0.32
    for (let k = 0; k < cols; k++) {
      const ph = k / cols * TAU, cp = Math.cos(ph), sp = Math.sin(ph)
      let x, y
      if (sp >= 0) {
        // the outer face: a rounded arch with a ridge along the top (culmen or gonys)
        x = w * cp * (1 - 0.12 * sp); y = h * sp ** 0.75 * (1 + (spec.ridge ?? 0.12) * bump(cp, 0.35))
        // serrations on the cutting edge
        if (serrate && sp < 0.3 && s > 0.12 && s < 0.9) y -= D * 0.09 * saw(s * serrate) * (1 - sp / 0.3)
      } else { x = w * cp * 0.86; y = -pal * sp * 0.9 + h * 0.08 } // the palate, set back up inside the edge
      P.push(add(c, add(scale(lat, x), scale(upv, sign * y))))
      M.push({ s, out: sp >= 0 })
    }
  }
  const N = gridNormals(P, rows + 1, cols, true), probe = Math.floor(rows / 2) * cols + Math.floor(cols / 4)
  const flip = dot(N[probe], sub(P[probe], line.p[Math.floor(rows / 2)])) < 0
  const a = ctx.anchor({ chain: spec.chain, t, theta: lower ? Math.PI : 0, joint: spec.joint })
  emitGrid(ctx.sink, P, rows + 1, cols, {
    wrap: true, normals: N, flip, slot: SLOT[spec.slot ?? 'hard'], skin: a.skin,
    meta: (i, k, j) => { const m = M[i * cols + k]; return { uv: [j / cols, m.s], info: [chain.id, 0, 0, 0], chainT: [t, 0, 0, 0], field: [m.out ? clamp(0.5 + m.s * 1.5) : 0.25, 0, 1, m.s] } }
  })
  if (spec.cere !== false && ctx.detail >= 0.45) {
    // a waxy band of skin where the sheath meets the face
    collar(ctx, { ...a, normal: dir }, P, rows + 1, cols, { width: (spec.cere?.width ?? 0.35) * D, height: (spec.cere?.height ?? 0.12) * D, region: ctx.region(spec.cere?.region) })
  }
}

/** An insect mandible: flat top to bottom, curving in, with teeth along the inner edge. Bind to its joint to open and close. */
export function mandible(ctx, spec) {
  const a = ctx.anchor(spec)
  hornGeom(ctx, { curve: 1.3, flat: 0.45, keel: 0.2, thin: 0.1, base: 0.2, teeth: 4, toothSize: 0.4, sides: 9, rings: 10, collar: { width: 0.5, height: 0.25 }, ...spec }, a)
}

/**
 * A casque: a tall keratin helm rising from the top of a head chain between from and to,
 * flattened sideways, peaking at `peak` and swept back by lean.
 */
export function casque(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const from = spec.from ?? 0.15, to = spec.to ?? 0.75, H = (spec.height ?? 0.1) * u, peak = spec.peak ?? 0.4, lean = spec.lean ?? 0.4
  const T = (spec.thickness ?? (spec.height ?? 0.1) * 0.34) * u, crest = spec.crest ?? 0.15, theta = spec.theta ?? 0
  const rows = ctx.lod(spec.rows ?? 12, 5, 40), cols = ctx.lod(spec.cols ?? 12, 6, 32)
  const P = [], M = [], S = []
  for (let i = 0; i <= rows; i++) {
    const s = i / rows, t = lerp(from, to, s), g = ctx.surf(chain, t, theta), d = chain.dir(t), side = norm(cross(g.normal, d))
    const x = s < peak ? s / peak : (1 - s) / (1 - peak), h = H * Math.sin(Math.PI / 2 * clamp(x)) ** 0.8
    S.push(ctx.skinAt(chain, t))
    for (let k = 0; k < cols; k++) {
      const ph = k / cols * TAU, y = (0.5 - 0.5 * Math.cos(ph)), yy = y * (h + T)
      const w = T * Math.sqrt(Math.max(0, 1 - y ** 4)) * lerp(1.5, 1, y) * (1 - crest * y ** 6)
      P.push(mad(mad(mad(g.pos, g.normal, yy - T * 1.2), side, Math.sin(ph) * w), d, -lean * yy))
      M.push({ s, y })
    }
  }
  const N = gridNormals(P, rows + 1, cols, true), mid = (rows >> 1) * cols + (cols >> 2)
  const flip = dot(N[mid], sub(P[mid], P[(rows >> 1) * cols + (3 * cols >> 2)])) < 0
  emitGrid(ctx.sink, P, rows + 1, cols, {
    wrap: true, normals: N, flip, slot: SLOT[spec.slot ?? 'hard'], skinAt: i => S[i],
    meta: (i, k, j) => { const m = M[i * cols + k]; return { uv: [m.s, m.y], info: [chain.id, 0, 0, 0], chainT: [lerp(from, to, m.s), theta, 0, 0], field: [clamp(0.45 + m.y), 0, 0.6, m.y] } }
  })
}

export const BEAKS = { beak, mandible, casque }
