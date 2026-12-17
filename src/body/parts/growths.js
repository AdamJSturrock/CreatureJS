// Growths packed over the skin by Poisson spacing (beads, trumpets, pods, barnacles, papillae,
// lichen plates, glowing lures) and suckers along one side of a tentacle. Each is a small revolved
// profile; sizes follow a profile over the patch and shrink towards its edge.

import { add, sub, scale, mad, dot, cross, norm, perp, clamp, lerp, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { gridNormals, emitGrid, scatter, prof, rot } from './kit.js'

// Revolved profiles: [radius, height, along] in multiples of the growth's size. The first row sits
// under the skin, the last is a pole. lobes ruffles a row's radius, ribs flute the whole growth.
const SHAPES = {
  bead: { slot: 'flesh', rows: [[0.82, -0.25], [1, 0.12], [0.92, 0.42], [0.62, 0.7], [0, 0.82]] },
  papilla: { slot: 'flesh', rows: [[0.55, -0.15], [0.42, 0.35], [0.3, 0.9], [0.16, 1.3], [0, 1.42]], bend: 0.35 },
  trumpet: { slot: 'flesh', lip: 0.18, lobes: 5, rows: [[0.42, -0.15], [0.26, 0.45], [0.36, 0.95], [0.78, 1.32], [1, 1.45], [0.9, 1.52], [0.66, 1.36], [0.32, 1.05], [0, 0.95]], inner: 6, bend: 0.25 },
  pod: { slot: 'flesh', ribs: 6, rows: [[0.3, -0.1], [0.2, 0.3], [0.42, 0.62], [0.6, 1.05], [0.5, 1.5], [0.22, 1.85], [0, 1.98]], bend: 0.5 },
  barnacle: { slot: 'hard', ribs: 6, rows: [[1, -0.12], [0.98, 0.12], [0.72, 0.6], [0.52, 0.78], [0.42, 0.7], [0.3, 0.42], [0, 0.38]], inner: 4 },
  lichen: { slot: 'flesh', lobes: 5, lobeAll: true, rows: [[0.86, -0.08], [1, 0.03], [0.94, 0.1], [0.6, 0.13], [0, 0.14]] },
  lure: { slot: 'flesh', rows: [[0.22, -0.1], [0.12, 0.8], [0.1, 2], [0.1, 2.6]], bend: 0.7, bulb: [[0.1, 2.6], [0.38, 2.72], [0.46, 3.0], [0.3, 3.3], [0, 3.38]] }
}

/** Revolve one growth at p, normal n. s is its size in metres. Also used for molars. */
export function revolve(ctx, shape, p, n, s, { skin, info, chainT, slot, sides, ruffle, seed = 0, lean }) {
  const e1 = perp(lean ?? [0.3, 0.7, 0.2], n), e2 = cross(n, e1), bend = (shape.bend ?? 0) * (0.6 + seed * 0.8)
  const build = (rows, slotId, along0 = 0) => {
    const P = [], R = rows.length, top = rows[R - 1][1]
    for (let i = 0; i < R; i++) {
      const [r, h] = rows[i], f = clamp(h / Math.max(1e-6, top))
      // the axis curls towards e1 as it rises
      const a = bend * f * f, axis = norm(add(scale(n, Math.cos(a)), scale(e1, Math.sin(a)))), c = mad(p, axis, h * s), u = perp(e1, axis), v = cross(axis, u)
      for (let k = 0; k < sides; k++) {
        const ph = k / sides * TAU + seed * 7
        let rr = r * s
        if (shape.ribs) rr *= 1 + 0.09 * Math.cos(shape.ribs * ph) * (i > 0 && i < R - 1 ? 1 : 0)
        if (shape.lobes && (shape.lobeAll || (i >= 3 && i <= 5))) rr *= 1 + (shape.lip ?? 0.22) * ruffle * Math.sin(shape.lobes * ph + seed * 11)
        const lift = shape.lobes && !shape.lobeAll && i >= 3 && i <= 5 ? (shape.lip ?? 0.2) * ruffle * s * 0.4 * Math.cos(shape.lobes * ph + seed * 11) : 0
        P.push(add(mad(c, axis, lift), add(scale(u, rr * Math.cos(ph)), scale(v, rr * Math.sin(ph)))))
      }
    }
    const N = gridNormals(P, R, sides, true), probe = sides + (sides >> 2), out = sub(P[probe], mad(p, n, rows[1][1] * s))
    const flip = dot(N[probe], out) < 0
    emitGrid(ctx.sink, P, R, sides, {
      wrap: true, normals: N, flip, slot: slotId, skin,
      meta: (i, k, j) => {
        const inside = shape.inner !== undefined && i >= shape.inner
        return { uv: [j / sides, i / (R - 1)], info, chainT, field: [inside ? 0.25 : clamp(0.45 + i / (R - 1)), inside ? -0.5 : 0, clamp(1 - rows[i][0] * 0.8), along0 + (1 - along0) * clamp(rows[i][1] / top)] }
      }
    })
  }
  build(shape.rows, slot)
  if (shape.bulb) build(shape.bulb, SLOT.gel, 0.75)
}

/**
 * Growths packed over part of a chain. type: bead, trumpet, pod, barnacle, papilla, lichen, lure.
 * size is a profile over the patch (from -> to), spacing a multiple of the local size, edge how much
 * they shrink towards the rim of the patch, jitter how much each varies.
 */
export function growths(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain], r = ctx.rng('growths')
  const shape = SHAPES[spec.type ?? 'bead']
  if (!shape) throw new Error(`Unknown growth type "${spec.type}"`)
  const edge = spec.edge ?? 0.65, gap = spec.spacing ?? (spec.type === 'lichen' ? 1.7 : 2.3), jitter = spec.jitter ?? 0.3
  const sizeAt = (f, e) => prof(spec.size, f, 0.02) * u * (1 - edge * e * e)
  const sides = ctx.lod(spec.sides ?? (spec.type === 'trumpet' || spec.type === 'barnacle' ? 7 : spec.type === 'papilla' ? 5 : 6), 4, 16)
  const slot = SLOT[spec.slot ?? shape.slot], region = ctx.region(spec.region)
  // a triangle budget per patch keeps a crowded patch from swamping the creature
  const each = 2 * sides * (shape.rows.length - 1 + (shape.bulb ? shape.bulb.length - 1 : 0)), budget = (spec.budget ?? 1800) * ctx.detail * ctx.detail
  const max = Math.max(1, Math.min(ctx.lod(spec.count ?? 40, 1, 2000), Math.floor(budget / each)))
  const cluster = spec.cluster ?? spec.type === 'barnacle', ridge = spec.ridge ?? (spec.type === 'barnacle' ? 3 : 0)
  const where = { chain: chain.id, from: spec.from ?? 0, to: spec.to ?? 1, theta: spec.theta ?? 0, spread: spec.spread ?? 1.4, rng: r, round: spec.round ?? true, ridge }
  if (cluster) {
    // colonies: one big founder with a ring of smaller ones crowding round it, sizes falling away
    const centres = scatter(ctx, { ...where, spacing: (f, e) => sizeAt(f, e) * gap * 2.6, max: Math.max(1, Math.round(max / 5)) })
    let made = 0
    for (const q of centres) {
      const s0 = sizeAt(q.f, q.edge) * (1.15 + r.next() * 0.45)
      if (s0 <= 0) continue
      const lie = { chain: chain.id, R: chain.radiusAt(clamp(q.t)), work: ctx.workAt(chain, clamp(q.t)), tubes: ctx.tubesNear(q.pos, s0 * 6), ground: true }
      const e1 = perp(chain.dir(clamp(q.t)), q.normal), e2 = cross(q.normal, e1), m = 3 + Math.floor(r.next() * 5)
      const placed = [[q.pos, s0]]
      revolve(ctx, shape, q.pos, q.normal, s0, { skin: q.skin, info: [chain.id, 0, 0, region], chainT: [q.t, q.theta, 0, 0], slot, sides, ruffle: spec.ruffle ?? 1, seed: r.next(), lean: e1 })
      for (let j = 0; j < m && made < max; j++) {
        const sj = s0 * 0.72 ** (1 + j * 0.45) * (0.85 + r.next() * 0.3), a = r.next() * TAU
        // the first free spot round the colony, touching what is there
        for (let k = 0; k < 6; k++) {
          const ang = a + k * 1.05, dist = s0 * (0.95 + j * 0.22) + sj, p = mad(mad(q.pos, e1, Math.cos(ang) * dist), e2, Math.sin(ang) * dist)
          if (placed.some(([o, so]) => Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < (so + sj) * 0.85)) continue
          const g = ctx.ground(p, q.normal, lie)
          revolve(ctx, shape, g.pos, g.normal, sj, { skin: q.skin, info: [chain.id, 0, 0, region], chainT: [q.t, q.theta, 0, 0], slot, sides: Math.max(4, sides - 1), ruffle: spec.ruffle ?? 1, seed: r.next(), lean: e1 })
          placed.push([g.pos, sj]); made++
          break
        }
      }
      made++
    }
    return
  }
  const pts = scatter(ctx, { ...where, spacing: (f, e) => sizeAt(f, e) * gap, max })
  for (const q of pts) {
    const s = sizeAt(q.f, q.edge) * (1 + (r.next() - 0.5) * 2 * jitter)
    if (s <= 0) continue
    revolve(ctx, shape, q.pos, q.normal, s, { skin: q.skin, info: [chain.id, 0, 0, region], chainT: [q.t, q.theta, 0, 0], slot, sides, ruffle: spec.ruffle ?? 1, seed: r.next(), lean: r.chance() ? chain.dir(clamp(q.t)) : [r.next() - 0.5, r.next() - 0.5, r.next() - 0.5] })
  }
}

/**
 * Suckers in one or two staggered rows along one side of a chain (usually a tentacle).
 * size is a profile from -> to in builder units; by default 0.55 of the chain's radius, so they
 * shrink with it. cup is how deep the cup is.
 */
export function suckers(ctx, spec) {
  const { plan } = ctx, u = plan.unit, chain = plan.chains[spec.chain]
  const from = spec.from ?? 0.08, to = spec.to ?? 0.95, rows = spec.rows ?? 2, theta = spec.theta ?? Math.PI
  let cl = 0, p0 = chain.point(from)
  for (let k = 1; k <= 16; k++) { const q = chain.point(lerp(from, to, k / 16)); cl += Math.hypot(q[0] - p0[0], q[1] - p0[1], q[2] - p0[2]); p0 = q }
  // by default they sit rim to rim along the chain, spaced by the local radius, right out to the tip
  const sides = ctx.lod(spec.sides ?? 6, 4, 16), cup = spec.cup ?? 1, region = ctx.region(spec.region)
  const S = ctx.detail >= 1.2 ? [[1, -0.2], [1.05, 0.24], [0.96, 0.5], [0.72, 0.5], [0.48, 0.42 - 0.3 * cup], [0, 0.36 - 0.3 * cup]] : [[1, -0.2], [1.04, 0.36], [0.7, 0.48], [0.4, 0.4 - 0.3 * cup], [0, 0.34 - 0.3 * cup]]
  const shape = { rows: S, inner: 3 }, each = 2 * sides * (S.length - 1), budget = (spec.budget ?? 2200) * ctx.detail * ctx.detail
  const sizeAt = (t, f) => spec.size !== undefined ? prof(spec.size, f) * u : chain.radiusAt(t) * 0.5 * (rows > 1 ? 0.85 : 1)
  const walk = k => {
    const out = []
    let t = from
    for (let i = 0; t <= to && out.length < 400; i++) {
      const f = (t - from) / Math.max(1e-6, to - from), sz = sizeAt(t, f)
      out.push({ t, f, sz })
      const step = sz * 2 * (rows > 1 ? 0.62 : 1.05) * k / Math.max(1e-6, cl / Math.max(1e-6, to - from))
      t += Math.max(step, 1e-4)
    }
    return out
  }
  let list = walk(1)
  if (spec.count !== undefined) list = Array.from({ length: spec.count }, (_, i) => { const f = (i + 0.5) / spec.count, t = lerp(from, to, f); return { t, f, sz: sizeAt(t, f) } })
  else if (list.length * each > budget) list = walk(list.length * each / budget)
  list.forEach((q, i) => {
    const row = rows > 1 ? i % 2 : 0, off = rows > 1 ? (row ? 1 : -1) * (spec.spread ?? 0.42) : 0, g = ctx.surf(chain, q.t, theta + off)
    revolve(ctx, shape, mad(g.pos, g.normal, -q.sz * 0.05), g.normal, q.sz, { skin: ctx.skinAt(chain, q.t), info: [chain.id, 0, 0, region], chainT: [q.t, theta + off, 0, 0], slot: SLOT[spec.slot ?? 'flesh'], sides, ruffle: 0, seed: 0, lean: chain.dir(q.t) })
  })
}

export const GROWTHS = { growths, suckers }
