// Hard and thin attachments. Each kind is a function (ctx, spec) that writes
// into ctx.sink. Register new kinds in their own file and list them here.

import { add, mad, scale, norm, cross, perp, dot, clamp, lerp, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { weigh } from '../mesher.js'
import { eye } from './eyes.js'

/** A tapered, curved, optionally ridged spike. The base of every horn, tooth, claw and spine. */
export function spike(ctx, spec) {
  const { sink, plan } = ctx, u = plan.unit, a = ctx.anchor(spec)
  const L = spec.length * u, R = spec.radius * u, curve = spec.curve ?? 0, flat = spec.flat ?? 1
  const rings = Math.max(3, Math.round((spec.rings ?? 8) * ctx.detail)), sides = Math.max(4, Math.round((spec.sides ?? 8) * ctx.detail))
  const ridge = spec.ridge ?? 0, ridges = spec.ridges ?? 6, sharp = spec.sharp ?? 1
  let dir = norm(spec.dir ?? mad(a.normal, a.along, spec.lean ?? 0)), p = mad(a.pos, dir, -(spec.sink ?? 0.15) * R)
  // `bend` is the direction the tip curls towards.
  const bend = perp(spec.bend ?? a.along, dir), start = sink.count, slot = SLOT[spec.slot ?? 'hard']
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, r = R * (1 - t ** sharp) * (1 - 0.0 * t) * (1 + ridge * Math.sin(t * ridges * TAU) * (1 - t)), up = perp(bend, dir), side = cross(dir, up)
    for (let k = 0; k <= sides; k++) {
      const th = k / sides * TAU, c = Math.cos(th), s = Math.sin(th)
      const q = mad(mad(p, up, c * r), side, s * r * flat), n = norm(mad(add(scale(up, c), scale(side, s / flat)), dir, R / L))
      sink.vert(q, n, a.skin, { uv: [k / sides, t], info: [spec.chain, 0, 0, 0], chainT: [a.t, a.theta, 0, 0], field: [clamp(0.35 + t * 4), 0, 0.2, t] })
    }
    if (i < rings) {
      dir = norm(mad(dir, bend, curve / rings))
      p = mad(p, dir, L / rings)
    }
  }
  const row = sides + 1
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) { const q = start + i * row + k; sink.quad(q, q + 1, q + row + 1, q + row, slot) }
}

export const PARTS = { spike, horn: spike, tooth: spike, claw: spike, spine: spike, eye }

/** Build all parts of a plan. Unknown kinds throw, so a typo never vanishes silently. */
export function buildParts(plan, field, sink, { detail = 1, kinds = PARTS } = {}) {
  const skin = { joints: [], weights: [] }
  const ctx = {
    plan, field, sink, detail,
    /** Resolve a part's placement to { pos, normal, along, side, skin, t, theta }. */
    anchor(spec) {
      const chain = plan.chains[spec.chain]
      const t = spec.t ?? field.along(chain.id, ...(spec.at ?? chain.point(1))).t, theta = spec.theta ?? 0
      weigh(plan, { a: chain.id, A: { t: clamp(t) }, mix: 0 }, skin)
      const own = { joints: skin.joints.slice(), weights: skin.weights.slice() }
      if (spec.joint !== undefined) { own.joints = [spec.joint]; own.weights = [1] }
      if (spec.at) {
        const f = chain.frame(clamp(t)), normal = spec.dir ? norm(spec.dir) : f.up
        const along = perp(f.dir, normal)
        return { pos: spec.at, normal, along, side: cross(normal, along), skin: own, t, theta }
      }
      if (chain.build !== 'field') {
        const f = chain.frame(t), c = Math.cos(theta), s = Math.sin(theta), normal = norm(add(scale(f.up, c), scale(f.side, s)))
        const along = perp(f.dir, normal)
        return { pos: chain.skin(t, theta), normal, along, side: cross(normal, along), skin: own, t, theta }
      }
      return { ...field.surface(chain, t, theta), skin: own, t, theta }
    }
  }
  plan.parts.forEach((spec, i) => {
    const build = kinds[spec.kind]
    if (!build) throw new Error(`Unknown part kind "${spec.kind}"`)
    sink.partId = i
    build(ctx, spec)
  })
  sink.partId = -1
}
export { lerp, dot }
