// Continuous pleated fin curtains: one along the back from the neck to the tail tip, and on a
// marsh animal two low skirts along the lower flanks. They follow any long body's chains, so a
// sea snake, an eel or a newt's tail all take them.

import { defineModule } from './index.js'
import { curtains } from './serpent-coil.js'

export default defineModule({
  id: 'fin-curtains',
  slot: 'crest',
  tags: ['fins', 'aquatic'],
  fits(d) {
    const wet = d.domain === 'sea' || d.domain === 'marsh'
    if (!wet) return 0
    if (d.plan === 'serpent' || (d.plan === 'swimmer' && d.body?.form === 'eel')) return 0.9
    return d.plan === 'quadruped' && d.domain === 'marsh' ? 0.3 : 0
  },
  params: { height: [0.7, 1.3], lower: [0, 1], pleats: [0.7, 1.4] },
  why: 'fins the length of its body let it swim by waves',
  grow(b, parts, d, ctx) {
    const spine = parts.body?.spine, tail = parts.tail, neck = d.plan === 'serpent' ? parts.neck : null
    if (!spine || b.parts.some(p => p.kind === 'fin' && p.chain === spine.id)) return {}
    const P = ctx.params, R = spine.radiusAt(0.5) * (spine.widthAt(0.5) + spine.heightAt(0.5)) / 2
    curtains(b, { neck, spine: d.plan === 'quadruped' ? null : spine, tail, height: P.height, lower: d.domain === 'marsh' && d.plan !== 'quadruped' ? P.lower : 0, pleats: P.pleats, R })
    return {}
  }
})
