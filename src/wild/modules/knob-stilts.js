// Stilts with real joints: thin shafts that flare into each joint like the end of a bone, two
// condyles at every inner joint (the end of the bone above and the head of the bone below), wider
// across than front to back, with the joint line pinched between them; a muscled thigh that grows
// out of the body as a cone, and a web of skin to it. Distilled from the stiltweaver. It rewrites
// the section of any stilt leg the body already has, whatever its length or number of bones.

import { defineModule } from './index.js'
import { sub, norm, mad, len, lerp, clamp } from '../../core/math.js'
import { slab } from '../../clades/kit/shape.js'

/**
 * Radius and width lists along a leg's control points: a shaft that runs from `shaft[i]`, a muscled
 * root of radius `root`, condyles of radius `knob` at every inner joint.
 */
export function stiltSection(points, { root, shaft, knob, foot, per = 18 }) {
  const n = points.length - 1, radius = [], width = []
  const lens = points.slice(1).map((p, i) => len(sub(p, points[i])))
  const lobe = (k, c, R) => R * Math.sqrt(Math.max(0, 1 - ((k - c) / (R * 1.15)) ** 2))
  for (let i = 0; i < n; i++) for (let j = 0; j < per; j++) {
    const u = j / per, L = lens[i], s = lerp(shaft[i], shaft[i + 1] ?? foot, u)
    let r = s, w = 0.88
    if (i === 0) r = Math.max(r, root * (1 - Math.min(1, u / 0.5)) ** 1.6 + s * Math.min(1, u / 0.5))
    // signed distance to the nearest inner joint: negative on the bone above it
    const kA = i ? u * L : Infinity, kB = i < n - 1 ? (u - 1) * L : -Infinity, k = Math.abs(kB) < kA ? kB : kA
    if (Number.isFinite(k)) {
      const flare = s + (knob * 0.5 - s) * Math.exp(-Math.abs(k) / (knob * 1.4))
      const c = Math.max(lobe(k, -0.55 * knob, 0.8 * knob), lobe(k, 0.5 * knob, 0.7 * knob))
      r = Math.max(r, flare, c)
      w = lerp(0.88, 1.22, clamp((r - s) / Math.max(1e-6, knob * 0.6 - s)))
    }
    radius.push(r); width.push(w)
  }
  radius.push(foot); width.push(1)
  return { radius, width }
}

export default defineModule({
  id: 'knob-stilts',
  slot: 'limb',
  tags: ['stilt', 'stride'],
  fits(d) {
    return (d.limbs ?? []).some(l => l.type === 'stilt') ? 1 : 0
  },
  params: { knobs: [1.9, 2.7], thigh: [0.8, 1.3], web: [0, 1] },
  why: 'great knobbed joints lock its stilts straight, so it stands for hours without effort',
  grow(b, parts, d, ctx) {
    const { knobs, thigh, web } = ctx.params, sp = parts.body?.spine
    for (const l of parts.limbs ?? []) {
      const c = l.chain ?? l
      if (!c?.points || c.style?.kit !== 'stilt' || c.points.length < 3) continue
      const P = c.points, n = P.length - 1
      // the shaft of each bone: the thinnest the kit gave it, so earlier knobs do not count
      // stilts stay spindly however big the animal: a giant's limb load must not turn them into columns
      const L = parts.body?.L ?? 1, shaft = []
      for (let i = 0; i < n; i++) shaft.push(Math.min(c.radiusAt((i + 0.5) / n), c.radiusAt((i + 0.35) / n), c.radiusAt((i + 0.65) / n), 0.028 * L * (1 - i * 0.12)) * 0.92)
      const foot = Math.min(c.radiusAt(1), shaft[n - 1] * 1.1), knob = Math.max(...shaft.slice(1)) * knobs
      Object.assign(c, stiltSection(P, { root: shaft[0] * 2.2 * thigh, shaft, knob, foot }))
      if (!sp || c.parent !== sp.id) continue
      // the thigh: a long muscled cone growing out of the body and thinning into the stilt
      const d1 = norm(sub(P[1], P[0])), l1 = len(sub(P[1], P[0]))
      b.mass({ on: sp, shape: 'capsule', at: mad(P[0], d1, -shaft[0] * 1.5), to: mad(P[0], d1, l1 * 0.4), r: [shaft[0] * 2.6 * thigh, shaft[0] * 1.15], blend: shaft[0] * 1.5 })
      // a web of skin from the side of the body down the back of the thigh
      if (web > 0.3) {
        const back = l.where === 'fore' ? -1 : 1, s = Math.sign(P[0][0]) || 1, f = sp.frame(c.at ?? 0.5)
        const topAt = mad(mad(f.pos, [0, 0, 1], back * shaft[0] * 4), [s, 0, 0], sp.radiusAt(c.at ?? 0.5) * 0.5)
        slab(b, sp, topAt, mad(P[0], d1, l1 * 0.3 * web), { wide: shaft[0] * 1.6, thick: Math.max(shaft[0] * 0.6, 0.012), face: [s, 0, 0], blend: shaft[0] * 0.6 })
      }
    }
    return {}
  }
})
