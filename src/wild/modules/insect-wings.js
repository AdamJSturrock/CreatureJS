// Insect wings: stiff veined blades on a single hinge, folding flat back over the body. Dragonflies hold two
// long pairs out flat, flies one broad pair with knobbed halteres, bees a small hind pair hooked to the fore,
// lacewings two equal veiny pairs.
import { defineModule } from './index.js'
import { membraneSkin } from './flight.js'
import { flies, flapFor, insectWings } from './wingkit.js'

export default defineModule({
  id: 'insect-wings', slot: 'limb', tags: ['wing', 'flier', 'insect'],
  fits(d) {
    if (!flies(d)) return 0
    if (d.body?.form === 'tandem') return 0.95
    return d.size < 0.5 && d.diet === 'insect' ? 0.5 : 0.05
  },
  params: { shape: ['dragonfly', 'fly', 'bee', 'lacewing'], span: [1.05, 1.55], chord: [0.85, 1.2], raise: [0.2, 0.8], hind: [0.6, 1] },
  why: 'stiff blades on one hinge beat in a figure of eight; it hovers and darts',
  grow(b, parts, d, ctx) {
    // a body that grew its own wings (a living wing, a ray) keeps them
    if ((parts.limbs ?? []).some(l => l.job === 'fly' && l.dressed)) return {}
    const p = ctx.params
    const wings = insectWings(b, parts, p)
    flapFor(b, 'insect', wings, d.size)
    return { limbs: [...(parts.limbs ?? []), ...wings.map(w => ({ ...w, dressed: true }))], skin: membraneSkin(d, ctx, 'glass') }
  }
})
