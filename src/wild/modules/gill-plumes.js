// External gills: a fan of crimson plumes behind each cheek of an aquatic or marsh animal,
// swept back over the shoulders and drooping at the tips. Fits any head on a body that lives in
// water; the plumes scale from the head they grow on.

import { defineModule } from './index.js'
import { mad, lerp } from '../../core/math.js'
import { plumes } from './lowkit.js'

export default defineModule({
  id: 'gill-plumes',
  slot: 'organ',
  tags: ['gills', 'amphibian', 'aquatic'],
  fits(d) {
    const wet = d.domain === 'marsh' || (d.domain === 'sea' && d.size < 3)
    if (!wet || d.size > 6) return 0
    return d.plan === 'quadruped' || d.plan === 'hexapod' ? 0.85 : d.plan === 'serpent' || (d.plan === 'swimmer' && d.body?.form !== 'ray') ? 0.6 : 0
  },
  params: { count: { int: [3, 6] }, length: [0.75, 1.45], spread: [0.75, 1.15], back: [0.35, 0.8] },
  why: 'feathery gills breathe in still, warm water',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head || b.chains.some(c => /^gill\d/.test(c.name))) return {}
    const P = ctx.params, f0 = head.frame(0.15), r = head.radiusAt(0.15), w = head.widthAt(0.15), h = head.heightAt(0.15)
    const L = Math.max(r * Math.max(w, 1) * 2.2, 0.06)
    plumes(b, head, (s, f) => mad(mad(f0.pos, f0.side, s * r * w * 0.9), f0.up, lerp(-0.45, 0.55, f) * r * h), { count: P.count, length: L * P.length, scale: L, spread: P.spread, back: P.back, rng: ctx.rng('gill-plumes') })
    return {}
  }
})
