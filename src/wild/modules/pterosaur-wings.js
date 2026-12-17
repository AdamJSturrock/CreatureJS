// Pterosaur wings: the arm and one giant wing finger carry the skin back to the flank; three small clawed
// fingers stay at the wrist to walk on when the wing is folded.
import { defineModule } from './index.js'
import { membraneSkin } from './flight.js'
import { flies, flapFor, pterosaurWing, wingRoot } from './wingkit.js'

export default defineModule({
  id: 'pterosaur-wings', slot: 'limb', tags: ['wing', 'flier', 'pterosaur'],
  fits(d) {
    if (!flies(d) || d.body?.form === 'tandem') return 0
    if (d.skin?.covering === 'feather') return 0.25
    return d.size > 1.2 ? 0.9 : 0.4
  },
  params: { span: [1.5, 2.2], sweep: [0.1, 0.55], droop: [0.2, 0.8], raise: [0.15, 0.5], at: [0.82, 0.9] },
  why: 'one giant finger carries the skin: it soars, and walks on its folded wings',
  grow(b, parts, d, ctx) {
    // a body that grew its own wings (a living wing, a ray) keeps them
    if ((parts.limbs ?? []).some(l => l.job === 'fly' && l.dressed)) return {}
    const p = ctx.params
    const wings = b.pair((sd, n) => pterosaurWing(b, wingRoot(b, parts, p.at, sd), sd, n, parts, p))
    flapFor(b, 'pterosaur', wings, d.size)
    return { limbs: [...(parts.limbs ?? []), ...wings.map(w => ({ ...w, dressed: true }))], skin: membraneSkin(d, ctx, 'skin') }
  }
})
