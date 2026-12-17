// Bird wings: an arm whose hand carries rows of flight feathers, the forearm the secondaries, coverts over their
// roots. The flight layer folds the arm in a Z and the feathers, each bound to its bone, lie flat along the flank.
// On any body with a trunk; skipped when the body already grew its own wings.
import { defineModule } from './index.js'
import { flies, flapFor, birdWing, wingRoot } from './wingkit.js'

export default defineModule({
  id: 'bird-wings', slot: 'limb', tags: ['wing', 'flier', 'bird'],
  fits(d) {
    if (!flies(d)) return 0
    if (d.skin?.covering === 'feather') return 0.95
    return d.body?.form === 'tandem' ? 0.05 : 0.2
  },
  params: { span: [1.3, 1.9], primaries: { int: [8, 11] }, slots: [0, 1], raise: [0.2, 0.7], sweep: [0.15, 0.6], at: [0.8, 0.9] },
  why: 'feathers in rows on an arm: they spread to fly and fold flat to the flank',
  grow(b, parts, d, ctx) {
    // a body that grew its own wings (a living wing, a ray) keeps them
    if ((parts.limbs ?? []).some(l => l.job === 'fly' && l.dressed)) return {}
    const p = ctx.params
    const wings = b.pair((sd, n) => birdWing(b, wingRoot(b, parts, p.at, sd), sd, n, parts, p))
    flapFor(b, 'bird', wings, d.size)
    return { limbs: [...(parts.limbs ?? []), ...wings.map(w => ({ ...w, dressed: true }))] }
  }
})
