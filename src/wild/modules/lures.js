// Lures: slender filaments that rise from the back and arch over it, each ending in a glowing bulb,
// for any animal of the dark (the deep, caves) that has a spine. Distilled from the abyssarch's
// lures: hair-thin stalks, a parabolic arc swept back, bulbs no bigger than a fingertip on the body's
// scale, longest at the front.

import { defineModule } from './index.js'
import { lerp, clamp } from '../../core/math.js'
import { skinHit } from '../../clades/kit/shape.js'
import { lureRow } from './deep.js'

const DARK = ['abyss', 'cave']

export default defineModule({
  id: 'lures', slot: 'organ', tags: ['glow', 'dark'],
  fits: d => !d.plan || ['bell', 'radial', 'segmented', 'octopod'].includes(d.plan) ? 0
    : d.hero === 'glow' ? 0.9 : DARK.includes(d.life?.home) ? (d.domain === 'sea' ? 0.85 : 0.6) : 0,
  params: { count: { int: [4, 9] }, length: [0.25, 0.45], from: [0.55, 0.9] },
  why: 'glowing lures on its back draw prey to it in the dark',
  grow(b, parts, d, ctx) {
    const spine = parts.body?.spine
    if (!spine || parts.lures) return {}
    const p = ctx.params, n = p.count, budget = 92 - b.joints.length
    if (budget < 6) return {}
    // the back line, read once: points on top of the spine from the shoulders back
    const tops = Array.from({ length: n }, (_, i) => {
      const t = lerp(p.from, 0.15, i / Math.max(1, n - 1)), q = spine.point(t), r = spine.radiusAt(t) * spine.heightAt(t)
      return { t, q: skinHit(b, [spine], q, [0, 1, 0], r * 4) }
    })
    const L = p.length * clamp((parts.body?.L ?? 1), 0.6, 1.4)
    lureRow(b, tops.map(x => x.q), { on: spine, tOf: q => tops.find(x => x.q === q)?.t ?? 0.5, length: L, budget })
    return { lures: true, skin: { gelGlow: 0.95, gelTint: 0.9 } }
  }
})
