// The vault hand of a knuckle-walker: the weight goes down through a single great claw on the outer
// edge of each hand, curved down and in like a pick, with a horny pad on the knuckles beside it, so
// the fingers stay free and clean for handling food. Its silhouette is the clade's signature: a
// hook at the foot of each arm.
//
// Distilled from the vaultknuckle. The claw is rooted on the outside of the hand and bound to the
// last bone, sized from the hand's own girth, and keeled and flattened so it reads as horn.

import { defineModule } from './index.js'
import { add, scale, norm, sub, clamp } from '../../core/math.js'
import { walks, limbsBy } from './body-tools.js'

export default defineModule({
  id: 'vault-hand',
  slot: 'foot',
  tags: ['hands', 'claws'],
  fits(d) {
    // a centaur's arms hold things; they do not carry weight
    if (!walks(d) || d.plan === 'centaur') return 0
    return d.limbs?.some(l => l.type === 'knuckle') ? 1 : 0
  },
  params: {
    size: [0.85, 1.35],
    curve: [0.9, 1.4],
    pad: [0.5, 1]
  },
  why: 'it walks on one great claw at the edge of each hand and keeps its fingers free',
  grow(b, parts, d, ctx) {
    const P = ctx.params, { fore } = limbsBy(parts), orn = ctx.allo?.ornament ?? 1
    for (const l of fore) {
      if (l.type !== 'knuckle' || !l.points || l.points.length < 3) continue
      const c = l.chain, s = l.s ?? c.side, n = l.points.length, wrist = l.points[n - 3], hand = l.points[n - 2], tip = l.points[n - 1]
      const fwd = norm([tip[0] - wrist[0], 0, tip[2] - wrist[2]]), out = [s, 0, 0], r = c.radiusAt(0.92) * c.widthAt(0.92)
      // a horny pad on the knuckles beside the claw
      b.mass({ on: c, at: add(tip, [s * r * 0.3, r * 0.15, 0]), r: [r * 0.55, r * 0.35 * P.pad, r * 0.5], blend: r * 0.3 })
      const root = add(add(hand, scale(out, r * 0.85)), [0, -r * 0.2, 0])
      const len = clamp(r * 3.2 * P.size * orn, 0.02, 0.4)
      b.part('claw', { on: c, at: root, dir: norm(add(fwd, [s * 0.15, -0.35, 0])), bend: norm(sub([0, -1, 0], scale(out, 0.4))), length: len, radius: r * 0.55 * P.size,
        curve: 1.1 * P.curve, flat: 0.55, keel: 0.6, joint: c.tip })
    }
    return {}
  }
})
