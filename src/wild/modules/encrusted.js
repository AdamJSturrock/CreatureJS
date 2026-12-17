// Encrusted: colonies of barnacles on an old, slow giant of the sea or the shore, crowded on the
// snout and the ridge of the back and sparse at the edges of each patch, sized from small to large.
// Distilled from the abyssarch's crust. A covering of age, not armour: it never changes the outline.

import { defineModule } from './index.js'
import { clamp } from '../../core/math.js'
import { barnacles } from './deep.js'

export default defineModule({
  id: 'encrusted', slot: 'armour', tags: ['sea', 'old', 'giant'],
  fits: d => {
    if (['bell', 'flier', 'radial'].includes(d.plan)) return 0
    const big = clamp((d.size - 3) / 12), slow = ['heavy', 'swim', 'drift', 'lurk', 'crawl'].includes(d.pace) ? 1 : 0.4
    return d.domain === 'sea' ? 0.55 + 0.35 * big * slow : d.domain === 'marsh' ? 0.4 * big * slow : 0
  },
  params: { amount: [0.4, 1], scale: [0.8, 1.3] },
  why: 'it is so old and slow that barnacles have settled on it',
  grow(b, parts, d, ctx) {
    if (parts.crust) return {}
    const p = ctx.params, n = c => Math.round(c * (0.4 + p.amount)), k = p.scale
    if (parts.head) {
      barnacles(b, parts.head, { from: 0.5, to: 0.99, theta: 0, spread: 1.5, size: [0.01, 0.02, 0.016, 0.01].map(v => v * k), count: n(22) })
      b.pair(s => barnacles(b, parts.head, { from: 0.1, to: 0.35, theta: s * 1.9, spread: 0.7, size: [0.009, 0.018, 0.009].map(v => v * k), count: n(8) }))
    }
    const spine = parts.body?.spine
    if (spine) {
      barnacles(b, spine, { from: 0.55, to: 0.95, theta: 0, spread: 0.9, size: [0.008, 0.016, 0.01].map(v => v * k), count: n(14) })
      b.pair(s => barnacles(b, spine, { from: 0.7, to: 0.95, theta: s * 1.2, spread: 0.5, size: [0.008, 0.014, 0.008].map(v => v * k), count: n(6) }))
    }
    return { crust: true }
  }
})
