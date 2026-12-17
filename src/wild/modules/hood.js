// A cobra's hood: a pleated fan of skin round the nape, cupped forward round the head, that a
// rearing animal flares to look bigger. Fits serpents that rear and bluff, and frilled necks.

import { defineModule } from './index.js'
import { hoodOn } from './serpent-coil.js'

export default defineModule({
  id: 'hood',
  slot: 'crest',
  tags: ['hood', 'frill', 'bluff'],
  fits(d) {
    const bluff = d.hero === 'frill' || d.hero === 'crest' || d.life?.defend === 'bluff'
    // only a rearing body can spread a hood: never a burrower or a serpent lying flat
    if (d.plan === 'serpent') return bluff && d.body?.form !== 'worm' && (d.body?.raise ?? 0) > 0.1 ? 0.95 : 0
    return d.hero === 'frill' && ['quadruped', 'biped'].includes(d.plan) && d.size < 4 ? 0.35 : 0
  },
  params: { size: [0.8, 1.35], span: [0.85, 1.15], cup: [0.3, 0.8], rays: { int: [16, 28] } },
  why: 'a hood flares to make it look far bigger than it is',
  grow(b, parts, d, ctx) {
    const neck = parts.neck
    if (!neck || b.parts.some(p => p.kind === 'frill' && p.chain === neck.id)) return {}
    // the hood is sized from the head it frames
    const P = ctx.params, head = parts.head, HL = head ? Math.hypot(...head.point(1).map((v, i) => v - head.point(0)[i])) * 1.1 : neck.radiusAt(0.8) * 3.6
    hoodOn(b, neck, { size: P.size * HL / 0.3 * 0.72, span: P.span, cup: P.cup, rays: P.rays, t: d.plan === 'serpent' ? 0.78 : 0.85 })
    return {}
  }
})
