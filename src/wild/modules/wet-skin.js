// Damp amphibian skin: warts over the back, soft folds at every joint, pores everywhere, a wet
// sheen that never turns to plastic. For marsh animals and soft-skinned swimmers.

import { defineModule } from './index.js'

export default defineModule({
  id: 'wet-skin',
  slot: 'covering',
  tags: ['amphibian', 'slick'],
  fits(d) {
    if (d.domain === 'marsh' && !['segmented', 'octopod'].includes(d.plan)) return d.skin?.covering === 'slick' ? 0.9 : 0.5
    return d.domain === 'sea' && d.skin?.covering === 'slick' && d.plan !== 'bell' ? 0.35 : 0
  },
  params: { warts: [0.5, 1], gloss: [0.4, 0.55] },
  why: 'damp skin breathes as well as its lungs do',
  grow(b, parts, d, ctx) {
    const P = ctx.params
    return { skin: { covering: { base: 'slick', roughness: P.gloss, clearcoat: 0.5, reliefs: [['wart', 0.02, 0.85 * P.warts, 'back'], ['fold', 0.025, 0.65, 'folds'], ['pore', 0.003, 0.5, 'all']] } } }
  }
})
