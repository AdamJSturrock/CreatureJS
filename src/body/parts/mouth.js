// Mouth parts that are not flesh: baleen combs. Teeth are 'tooth' parts from the registry; lips,
// gums, tongue and throat are flesh and carves written by src/clades/kit/head.js.
//
// | kind    | spec fields                                                                              |
// | ------- | ---------------------------------------------------------------------------------------- |
// | baleen  | at, dir (hang), row (direction of the root line), span*, count, length*, width, fringe   |
//
// uv on baleen: x across a plate, y along it (root 0, tip 1). field[3] is the same as y.

import { add, scale, mad, norm, cross, lerp, clamp } from '../../core/math.js'
import { SLOT } from '../sink.js'

/**
 * A comb of thin keratin plates hanging from the palate, fraying into a fringe at the tips.
 * spec: at (root of the first plate), row (direction of the root line), span (its length),
 * count, length, width (plate depth along the line, as a share of the spacing), dir (hang), fringe 0..1, joint.
 */
export function baleen(ctx, spec) {
  const { sink, plan } = ctx, u = plan.unit, a = ctx.anchor(spec)
  const span = (spec.span ?? 0.2) * u, from = a.pos, along = norm(spec.row ?? [0, 0, -1]), to = mad(from, along, span)
  const n = Math.max(3, Math.round((spec.count ?? 24) * Math.min(1, 0.4 + ctx.detail * 0.6)))
  const hang = norm(spec.dir ?? [0, -1, 0]), across = norm(cross(hang, along)), step = span / n, depth = step * (spec.width ?? 0.8), L = (spec.length ?? 0.1) * u, fringe = spec.fringe ?? 0.35
  const rows = Math.max(3, Math.round(5 * ctx.detail)), skin = spec.joint !== undefined ? { joints: [spec.joint], weights: [1] } : a.skin
  const info = [spec.chain, 0, 0, ctx.region ? ctx.region('beak') : 0]
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, root = mix3(from, to, f), len = L * (0.55 + 0.45 * Math.sin(Math.PI * clamp(f * 1.1))), start = sink.count
    const lean = mad(hang, along, -0.25), dir = norm(add(lean, scale(across, 0.05 * Math.sin(i * 2.3))))
    // A plate is a thin wedge: thick at the root, splitting into hairs at the fringe.
    for (let r = 0; r <= rows; r++) {
      const t = r / rows, w = depth * (1 - t * 0.6), thick = step * 0.12 * (1 - t * 0.7), c = mad(root, dir, len * t)
      for (const [s, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = mad(mad(c, along, s * w * 0.5), across, k * thick), nn = norm(add(scale(across, k), scale(along, s * 0.3)))
        sink.vert(p, nn, skin, { uv: [s * 0.5 + 0.5, t], info, chainT: [a.t ?? 0, a.theta ?? 0, 0, 0], field: [lerp(0.5, 0.9, t), 0, 0.15, t > 1 - fringe ? t : t * 0.8] })
      }
    }
    for (let r = 0; r < rows; r++) for (let k = 0; k < 4; k++) {
      const q = start + r * 4 + k, q1 = start + r * 4 + (k + 1) % 4
      sink.quad(q, q1, q1 + 4, q + 4, SLOT.hard)
    }
  }
}

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

export const MOUTH = { baleen }
