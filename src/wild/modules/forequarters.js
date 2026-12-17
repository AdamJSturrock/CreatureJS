// Forequarters: the heavy front end of a charger or a knuckle-walker. A hump of muscle over the
// withers that carries the head and the arms, shoulder blades standing under the skin, deltoid caps
// where the forelimbs hang, a deep brisket, and the hollows that make all of it read: behind the
// shoulder, in front of the hip, under the spine of the blade. A six-legged animal gets a second
// shoulder over its middle pair, so the middle legs hang from muscle and not from a smooth tube.
//
// Distilled from the hexhorn (the wedge that climbs to the hump, the carved flank) and the
// vaultknuckle (the trapezius dome, the deltoid caps, the lats sweeping to a narrow waist). Every
// size is a share of the kit body's own depth and length, so it fits any trunk the kit makes.

import { defineModule } from './index.js'
import { clamp, lerp, mad, add, qEuler } from '../../core/math.js'
import { walks, limbsBy } from './body-tools.js'
import { skinHit } from '../../clades/kit/shape.js'

export default defineModule({
  id: 'forequarters',
  slot: 'torso',
  tags: ['heavy', 'shoulders'],
  fits(d) {
    if (!walks(d)) return 0
    const knuckle = d.limbs?.some(l => l.type === 'knuckle')
    let f = 0.15
    if (d.pace === 'heavy') f = 0.75
    if (knuckle || d.torso?.type === 'hunched') f = Math.max(f, 0.9)
    if (d.plan === 'hexapod') f = Math.max(f, 0.8)
    if (d.hero === 'horns' || d.life?.defend === 'armour') f += 0.15
    if (d.pace === 'fleet' || d.pace === 'leap') f *= 0.35
    return clamp(f)
  },
  params: {
    hump: [0.35, 1.1],
    blades: [0.5, 1.2],
    hollows: [0.6, 1.3],
    brisket: [0.4, 1]
  },
  why: d => d.limbs?.some(l => l.type === 'knuckle') ? 'huge shoulders carry its weight on its arms' : 'a hump of muscle over the shoulders drives its charge',
  grow(b, parts, d, ctx) {
    const body = parts.body, spine = body?.spine
    if (!spine || !body.marks || !body.shoulder) return {}
    const P = ctx.params, L = body.L ?? 1, D = body.depth ?? 0.5 * L, W = body.breadth ?? 1
    const { withers, croup, keel, loin } = body.marks, sh = s => body.shoulder(s).pos, hp = s => body.hip(s).pos
    const E = (at, r, rot = [0, 0, 0, 1], blend) => b.mass({ on: spine, at, r, rot, blend: blend ?? Math.min(...r) * 0.7 })
    // the hump: rises over the withers and falls steeply to the neck
    const hx = 0.14 * W * L
    E(add(withers, [0, -0.04 * L * (1 - P.hump), -0.02 * L]), [hx * (0.9 + 0.3 * P.hump), (0.05 + 0.07 * P.hump) * L, 0.18 * L], qEuler(0.2, 0, 0), 0.07 * L)
    // a low ridge climbing from the loin to the hump, so the back reads as a wedge
    b.mass({ on: spine, shape: 'capsule', at: add(loin, [0, 0.02 * L, 0]), to: add(withers, [0, -0.02 * L, -0.06 * L]), r: [0.03 * L, (0.04 + 0.03 * P.hump) * L], blend: 0.06 * L })
    b.pair(s => {
      // shoulder blade: a flat slab from the withers down to the point of the shoulder, its spine a ridge
      const top = add(withers, [s * 0.07 * W * L, -0.03 * L, -0.06 * L]), foot = add(sh(s), [0, 0.05 * L, 0.01 * L])
      b.mass({ on: spine, shape: 'capsule', at: top, to: foot, r: [0.05 * L * P.blades, 0.06 * L * P.blades], blend: 0.05 * L })
      b.mass({ on: spine, shape: 'wedge', at: mad(top, [0, -1, 0], 0.02 * L), to: mad(foot, [0, 1, 0], 0.04 * L), r: [0.025 * L, 0.02 * L * P.blades], up: [s, 0.5, -0.2], round: 0.008 * L, blend: 0.02 * L })
      // deltoid cap over the point of the shoulder
      E(add(sh(s), [s * 0.02 * L, 0.03 * L, 0.02 * L]), [0.07 * L, 0.08 * L, 0.075 * L], [0, 0, 0, 1], 0.04 * L)
      // hollows: behind the shoulder, in front of the hip, under the blade
      // a hollow is pressed into the skin, so each centre is found on the flesh by walking out from inside
      const dent = (from, r, depth, dir, lean = 0.4) => b.mass({ on: spine, shape: 'hollow', at: skinHit(b, [spine], from, [s, 0.25, 0], L), r, depth: depth * P.hollows, dir, lean })
      dent(add(sh(s), [-s * 0.04 * L, 0.08 * L, -0.14 * L]), [0.05 * L, 0.1 * L, 0.06 * L], 0.022 * L, [0, 0, -1])
      dent(add(hp(s), [-s * 0.04 * L, 0.06 * L, 0.14 * L]), [0.05 * L, 0.09 * L, 0.08 * L], 0.025 * L, [0, 0, 1])
      dent(lerp3(top, foot, 0.45, [-s * 0.03 * L, 0, -0.04 * L]), [0.03 * L, 0.06 * L, 0.04 * L], 0.015 * L, [0, 0, -1], 0.6)
    })
    // brisket: the deep point of the chest between the forelegs
    E(add(keel, [0, 0.03 * L, 0.18 * L]), [0.08 * W * L, D * 0.18 * P.brisket + 0.02 * L, 0.08 * L], qEuler(0.3, 0, 0), 0.05 * L)
    // a second shoulder over each middle leg of a six-legged animal
    for (const m of limbsBy(parts).mid) {
      const s = m.s ?? m.chain.side, at = m.root?.pos ?? m.points?.[0]
      if (!at) continue
      E(add(at, [s * 0.02 * L, 0.05 * L, 0]), [0.065 * L, 0.075 * L, 0.07 * L], [0, 0, 0, 1], 0.04 * L)
      b.mass({ on: spine, shape: 'hollow', at: skinHit(b, [spine], add(at, [-s * 0.04 * L, 0.08 * L, -0.11 * L]), [s, 0.25, 0], L), r: [0.04 * L, 0.08 * L, 0.05 * L], depth: 0.018 * L * P.hollows, dir: [0, 0, -1], lean: 0.4 })
    }
    void croup
    return {}
  }
})

const lerp3 = (a, b, t, off = [0, 0, 0]) => [lerp(a[0], b[0], t) + off[0], lerp(a[1], b[1], t) + off[1], lerp(a[2], b[2], t) + off[2]]
