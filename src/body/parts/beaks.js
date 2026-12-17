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
  const line = curveLine(mad(base, dir, -back), dir, scale(up, -sign), L + back, { curve: hook, spiral: spec.spiral ?? 0.5, steps: rows })
  const P = [], M = [], cl = chainLen(chain)
  for (let i = 0; i <= rows; i++) {
    const s = i / rows, c = line.p[i], d = line.d[i], upv = perp(scale(line.b[i], -sign), d), lat = cross(d, upv)
    // a power cone like every pointed part: (distance from the tip)^power
    const taper = Math.max(0, 1 - s) ** (spec.power ?? (spec.blunt ? 0.42 : 0.68))
    let w = W * taper * (lower ? 0.93 : 1), h = D * (lower ? 0.55 : 1) * taper ** 0.8 * lerp(1, 0.75, s)
    // Where flesh is still inside, the sheath covers it: measured on the head's own straight axis (a hook
    // must not inflate it), only near the root, and never past a third over the beak's own size.
    const tt = t + (s * (L + back) - back) / cl, cover = 1 - smoothstep(0.22, 0.5, s)
    if (cover > 0 && tt > 0 && tt < 1) {
      let top = 0, half = 0
      for (const e of [-0.6, 0, 0.6]) {
        const q = clamp(tt + e * (L + back) / rows / cl), fq = chain.frame(q)
        top = Math.max(top, dot(sub(ctx.surf(chain, q, lower ? Math.PI : 0).pos, fq.pos), fq.up) * sign + D * (spec.edge ?? 0.25))
        half = Math.max(half, Math.abs(dot(sub(ctx.surf(chain, q, Math.PI / 2).pos, fq.pos), fq.side)))
      }
      // the lower half sits inside the upper; its sideways probe can leave through the cheek, so it keeps its own width
      const wMax = lower ? W * 0.95 : W * 1.33, hMax = lower ? D * 0.62 : D * 1.33
      w = Math.max(w, Math.min(half * 1.1, wMax) * cover); h = Math.max(h, Math.min(top * 1.06, hMax) * cover)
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
 * lattice: true (or a number of cells, default 9) opens it into bone: a solid band fused into the skull,
 * a heavy rim along its outline and a web of tapered struts between them, with real holes.
 */
export function casque(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const from = spec.from ?? 0.15, to = spec.to ?? 0.75, H = (spec.height ?? 0.1) * u, peak = spec.peak ?? 0.4, lean = spec.lean ?? 0.4
  const T = (spec.thickness ?? (spec.height ?? 0.1) * 0.34) * u, crest = spec.crest ?? 0.15, theta = spec.theta ?? 0
  const lattice = spec.lattice ? (spec.lattice === true ? 9 : spec.lattice) : 0, band = lattice ? (spec.band ?? 0.24) : 1
  const rows = ctx.lod(spec.rows ?? 12, 5, 40), cols = ctx.lod(spec.cols ?? 12, 6, 32)
  const heightAt = s => { const x = s < peak ? s / peak : (1 - s) / (1 - peak); return H * Math.sin(Math.PI / 2 * clamp(x)) ** 0.8 }
  // the crest's own plane: s along the head, y up its height (0 skin .. 1 top edge)
  const N0 = 24, frames = []
  for (let i = 0; i <= N0; i++) { const s = i / N0, t = lerp(from, to, s), g = ctx.surf(chain, t, theta), d = chain.dir(t); frames.push({ pos: g.pos, n: g.normal, d, side: norm(cross(g.normal, d)), h: heightAt(s), t, wmax: chain.radiusAt(t) * chain.widthAt(t) * 0.55 }) }
  const frame = s => { const x = clamp(s) * N0, i = Math.min(N0 - 1, Math.floor(x)), f = x - i, a = frames[i], b = frames[i + 1]; return { pos: mix3(a.pos, b.pos, f), n: norm(mix3(a.n, b.n, f)), d: norm(mix3(a.d, b.d, f)), side: norm(mix3(a.side, b.side, f)), h: lerp(a.h, b.h, f), t: lerp(a.t, b.t, f), wmax: lerp(a.wmax, b.wmax, f) } }
  const place = (s, y) => { const F = frame(s), yy = y * (F.h + T); return { p: mad(mad(F.pos, F.n, yy - T * 1.2), F.d, -lean * yy), F } }
  const slot = SLOT[spec.slot ?? 'hard']
  const P = [], M = [], S = []
  for (let i = 0; i <= rows; i++) {
    const s = i / rows, F = frame(s)
    S.push(ctx.skinAt(chain, F.t))
    for (let k = 0; k < cols; k++) {
      const ph = k / cols * TAU, y = (0.5 - 0.5 * Math.cos(ph)) * band, yy = y * (F.h + T)
      // it stands on the head: its foot is never wider than the skull under it
      const w = Math.min(T * lerp(1.5, 1, y) * (lattice ? lerp(1.25, 1, y / band) : 1), F.wmax) * Math.sqrt(Math.max(0, 1 - y ** 4)) * (1 - crest * y ** 6)
      P.push(mad(mad(mad(F.pos, F.n, yy - T * 1.2), F.side, Math.sin(ph) * w), F.d, -lean * yy))
      M.push({ s, y })
    }
  }
  const N = gridNormals(P, rows + 1, cols, true), mid = (rows >> 1) * cols + (cols >> 2)
  const flip = dot(N[mid], sub(P[mid], P[(rows >> 1) * cols + (3 * cols >> 2)])) < 0
  emitGrid(ctx.sink, P, rows + 1, cols, {
    wrap: true, normals: N, flip, slot, skinAt: i => S[i],
    meta: (i, k, j) => { const m = M[i * cols + k]; return { uv: [m.s, m.y], info: [chain.id, 0, 0, 0], chainT: [lerp(from, to, m.s), theta, 0, 0], field: [clamp(0.45 + m.y), 0, 0.6, m.y] } }
  })
  if (!lattice) return
  // the open web: a heavy rim along the top edge and struts from it to the band through a few nodes
  const r = ctx.rng('casque'), Lc = frames.reduce((acc, f, i) => i ? acc + Math.hypot(...sub(f.pos, frames[i - 1].pos)) : 0, 0)
  const metric = (s, y) => [s * Lc, y * (frame(s).h + T)]
  const rimS = Array.from({ length: Math.max(5, Math.round(lattice * 0.9)) }, (_, i) => 0.06 + 0.88 * i / (Math.max(5, Math.round(lattice * 0.9)) - 1))
  const anchors = [...rimS.map(s => ({ s, y: 1, fixed: true })), ...rimS.filter((_, i) => i % 2).map(s => ({ s, y: band * 0.85, fixed: true }))]
  // nodes on a jittered grid over the open part of the crest, where it stands tall enough
  const nodes = [], gc = Math.max(2, Math.round(Math.sqrt(lattice * Lc / Math.max(H, 1e-6) * 0.6))), gr = Math.max(1, Math.round(lattice / gc))
  for (let i = 0; i < gc; i++) for (let j = 0; j < gr; j++) {
    const s = 0.14 + 0.72 * (i + 0.5 + (r.next() - 0.5) * 0.6) / gc, y = band + 0.1 + (0.78 - band) * (j + 0.5 + (r.next() - 0.5) * 0.6) / gr
    if (frame(s).h > H * 0.45 * (0.6 + y)) nodes.push({ s, y })
  }
  const all = [...nodes, ...anchors], edges = new Set()
  nodes.forEach((q, i) => {
    const [x, z] = metric(q.s, q.y)
    all.map((o, j) => [j, Math.hypot(...sub3([...metric(o.s, o.y), 0], [x, z, 0]))]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, 3).forEach(([j]) => edges.add(i < j ? `${i},${j}` : `${j},${i}`))
  })
  const rS = (spec.strut ?? 0.22) * T, sides = ctx.lod(6, 4, 8)
  // a capped tube through points of the crest plane, radius rad(f) along it
  const tube = (ctrl, rad, steps) => {
    const pts = [], fs = [], ys = []
    for (let i = 0; i <= steps; i++) {
      const x = i / steps * (ctrl.length - 1), k = Math.min(ctrl.length - 2, Math.floor(x)), f = x - k
      pts.push(place(lerp(ctrl[k].s, ctrl[k + 1].s, f), lerp(ctrl[k].y, ctrl[k + 1].y, f)).p); fs.push(i / steps); ys.push(lerp(ctrl[k].y, ctrl[k + 1].y, f))
    }
    const Q = [], Ms = [], sMid = ctrl[ctrl.length >> 1].s, yAt = f => ys[Math.round(f * steps)]
    const ring = (c, d, rr, f) => { const b = perp(frame(sMid).side, d), l = cross(d, b); for (let k = 0; k < sides; k++) { const a = k / sides * TAU; Q.push(add(c, add(scale(b, rr * Math.cos(a)), scale(l, rr * Math.sin(a))))) } Ms.push(f) }
    const d0 = norm(sub(pts[1], pts[0])), d1 = norm(sub(pts[steps], pts[steps - 1]))
    ring(mad(pts[0], d0, -rad(0) * 0.8), d0, 0, 0)
    for (let i = 0; i <= steps; i++) ring(pts[i], norm(sub(pts[Math.min(steps, i + 1)], pts[Math.max(0, i - 1)])), rad(fs[i]), fs[i])
    ring(mad(pts[steps], d1, rad(1) * 0.8), d1, 0, 1)
    const NQ = gridNormals(Q, steps + 3, sides, true), m2 = (steps >> 1) + 1, c = pts[steps >> 1]
    const fl = dot(NQ[m2 * sides], sub(Q[m2 * sides], c)) < 0
    emitGrid(ctx.sink, Q, steps + 3, sides, { wrap: true, normals: NQ, flip: fl, slot, skin: S[Math.round(clamp(sMid) * rows)], meta: (i, k, j) => ({ uv: [j / sides, Ms[i]], info: [chain.id, 0, 0, 0], chainT: [lerp(from, to, sMid), theta, 0, 0], field: [0.6, 0.3, 0.4, yAt(Ms[i])] }) })
  }
  // the rim runs the whole top edge and down into the band at both ends, thickest over the peak
  const rim = [{ s: 0.02, y: band * 0.5 }, ...Array.from({ length: 11 }, (_, i) => ({ s: 0.05 + 0.9 * i / 10, y: 1 })), { s: 0.98, y: band * 0.5 }]
  tube(rim, f => rS * (1.25 + 0.6 * Math.sin(Math.PI * f)), ctx.lod(24, 10, 48))
  // trabeculae: thinner in the middle than where they meet, like bone
  for (const e of edges) { const [i, j] = e.split(',').map(Number), w = rS * (0.75 + r.next() * 0.45); tube([all[i], all[j]], f => w * (1 + 0.5 * (Math.abs(f - 0.5) * 2) ** 2), ctx.lod(4, 2, 8)) }
}
const mix3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

export const BEAKS = { beak, mandible, casque }
