// Sucker rows on every tentacle arm of a body that was not built as a cephalopod: a centaur or a
// biped whose free arms are tentacles. Without them those arms read as trunks. Distilled from the
// lashwalker: staggered double rows, packed rim to rim, sized from the arm's own radius so they
// shrink to the tip, on the underside where the arm would grip.

import { defineModule } from './index.js'

export default defineModule({
  id: 'sucker-arms',
  slot: 'limb',
  tags: ['tentacled'],
  fits(d) {
    if (d.plan === 'radial' || d.plan === 'bell') return 0
    return (d.limbs ?? []).some(l => l.type === 'tentacle') ? 0.85 : 0
  },
  params: { size: [0.85, 1.2], from: [0.18, 0.32] },
  why: 'its arms are lined with suckers to grip what it handles',
  grow(b, parts, d, ctx) {
    const P = ctx.params
    for (const c of b.chains) {
      if (c.role !== 'tentacle' || c.style?.kit !== 'tentacle') continue
      // the underside, cut in three stretches so the rows stay on it as the arm turns
      for (let i = 0; i < 3; i++) {
        const t0 = P.from + (0.97 - P.from) * i / 3, t1 = P.from + (0.97 - P.from) * (i + 1) / 3
        b.part('suckers', { on: c, from: t0, to: t1, theta: Math.PI, rows: 2, spread: 0.42, cup: 1, sides: 8, region: 'sucker', budget: 300, size: [c.radiusAt(t0) * 0.42 * P.size, c.radiusAt(t1) * 0.42 * P.size] })
      }
    }
    return {}
  }
})
