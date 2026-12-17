// Serpent scales: overlapping keeled scales over the back and flanks, wide transverse scutes
// down the belly and throat, folds where the body bends. For legless and long-bodied reptiles.

import { defineModule } from './index.js'

export default defineModule({
  id: 'serpent-scales',
  slot: 'covering',
  tags: ['scales', 'serpent'],
  fits(d) {
    if (d.plan !== 'serpent' || d.body?.form === 'worm') return 0
    return ['gel', 'slick', 'fur', 'feather'].includes(d.skin?.covering) && d.domain !== 'land' ? 0.3 : 0.9
  },
  params: { scale: [0.8, 1.3], sheen: [0, 0.35] },
  why: 'overlapping scales grip the ground as it slides',
  grow(b, parts, d, ctx) {
    const P = ctx.params
    return { skin: { covering: { base: 'scale', iridescence: P.sheen, reliefs: [['shingle', 0.012 * P.scale, 0.9, 'back'], ['scute', 0.03 * P.scale, 0.85, 'belly'], ['fold', 0.03, 0.4, 'folds']] } } }
  }
})
