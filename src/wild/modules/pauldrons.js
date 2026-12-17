// Pauldrons: shingles of keratin down the outer side of the forelimbs, from a big cap over the
// shoulder to the wrist, each lapping the one below like roof tiles. The arms of a knuckle-walker
// and the front pillars of an armoured charger take the blows, so they wear the armour.
//
// Distilled from the vaultknuckle's arms: plates on the outer-back face of the limb (not the front,
// where they would block the stride), the shoulder cap largest, sizes falling towards the wrist,
// and the elbow left free where the arm bends.

import { defineModule } from './index.js'
import { clamp, lerp } from '../../core/math.js'
import { chainLength, girth, walks, limbsBy, plateTone } from './body-tools.js'

export default defineModule({
  id: 'pauldrons',
  slot: 'limb',
  tags: ['armour', 'shoulders'],
  fits(d) {
    // a centaur's arms hold things; they do not carry weight
    if (!walks(d) || d.plan === 'centaur') return 0
    const knuckle = d.limbs?.some(l => l.type === 'knuckle')
    // on a knuckle-walker's arms; on columns they stand off like flaps, so pillars go without
    if (!knuckle) return 0
    let f = 0.75
    if (d.life?.defend === 'armour' || d.hero === 'plates') f = 1
    if (d.pace === 'fleet' || d.pace === 'leap') f *= 0.4
    return clamp(f)
  },
  params: {
    count: { int: [3, 6] },
    size: [0.85, 1.2],
    reach: [0.55, 0.8],    // how far down the limb the shingles run
    back: [0.2, 0.6]       // how far the row turns from the outside to the back of the limb
  },
  why: 'shields of horn on its forelimbs take the blows',
  grow(b, parts, d, ctx) {
    const P = ctx.params, { fore, mid } = limbsBy(parts)
    const arms = fore.length ? fore : mid
    if (!arms.length) return {}
    for (const l of arms) {
      const c = l.chain, s = l.s ?? c.side, len = chainLength(c)
      if (c.build === 'sweep' || len <= 0) continue
      const n = P.count, theta = s * (Math.PI / 2 + P.back)
      for (let i = 0; i < n; i++) {
        const f = n > 1 ? i / (n - 1) : 0, t = lerp(0.03, P.reach, f), r = girth(c, t)
        // the elbow bends: leave it bare
        if (Math.abs(t - 0.45) < 0.05) continue
        const k = lerp(1.25, 0.8, f)
        b.part('plate', { on: c, t, theta, length: len / n * 1.45 * P.size * k, width: r * 2.4 * k, thickness: clamp(r * 0.12, 0.005, 0.025),
          dome: 0.3, keel: 0.5, tilt: 0.2, lift: 0, point: 0.35, scallop: 0.12, scallops: 2, square: 2, cells: 3, wear: 0.45 })
      }
    }
    return { skin: plateTone(d) }
  }
})
