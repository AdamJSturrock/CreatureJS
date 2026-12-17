// Bat wings: an arm with four long fingers from the wrist and a thumb claw; the skin between each pair of
// fingers moves with both, so they close it like an umbrella when the flight layer folds the hand.
import { defineModule } from './index.js'
import { membraneSkin } from './flight.js'
import { flies, flapFor, batWing, wingRoot } from './wingkit.js'

export default defineModule({
  id: 'bat-wings', slot: 'limb', tags: ['wing', 'flier', 'bat'],
  fits(d) {
    if (!flies(d) || d.body?.form === 'tandem') return 0
    const furry = ['fur', 'hide', 'slick'].includes(d.skin?.covering)
    return d.size <= 2 ? (furry ? 0.9 : 0.6) : 0.3
  },
  params: { span: [1.2, 1.7], fingers: [0.9, 1.15], cup: [0.2, 0.9], raise: [0.2, 0.6], sweep: [0.1, 0.5], at: [0.82, 0.9] },
  why: 'skin stretched across long fingers: it cups the air and closes like an umbrella',
  grow(b, parts, d, ctx) {
    // a body that grew its own wings (a living wing, a ray) keeps them
    if ((parts.limbs ?? []).some(l => l.job === 'fly' && l.dressed)) return {}
    const p = ctx.params
    const wings = b.pair((sd, n) => batWing(b, wingRoot(b, parts, p.at, sd), sd, n, parts, p))
    flapFor(b, 'bat', wings, d.size)
    return { limbs: [...(parts.limbs ?? []), ...wings.map(w => ({ ...w, dressed: true }))], skin: membraneSkin(d, ctx, 'skin') }
  }
})
