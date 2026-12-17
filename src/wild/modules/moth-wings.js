// Moth and butterfly wings: two pairs of broad rounded blades, opaque and scaled, painted like the body and
// its pattern, beaten slowly and clapped together over the back.
import { defineModule } from './index.js'
import { flies, flapFor, mothWings } from './wingkit.js'

export default defineModule({
  id: 'moth-wings', slot: 'limb', tags: ['wing', 'flier', 'moth'],
  fits(d) {
    if (!flies(d)) return 0
    if (d.body?.form === 'tandem' && ['plant', 'omni'].includes(d.diet) && d.size < 1.2) return 0.88
    return 0.05
  },
  params: { span: [1.0, 1.4], chord: [0.85, 1.2], raise: [0.35, 0.9] },
  why: 'two pairs of broad scaled wings: slow, uneven beats that clap at the top',
  grow(b, parts, d, ctx) {
    // a body that grew its own wings (a living wing, a ray) keeps them
    if ((parts.limbs ?? []).some(l => l.job === 'fly' && l.dressed)) return {}
    const p = ctx.params
    const wings = mothWings(b, parts, p)
    flapFor(b, 'moth', wings, d.size)
    return { limbs: [...(parts.limbs ?? []), ...wings.map(w => ({ ...w, dressed: true }))] }
  }
})
