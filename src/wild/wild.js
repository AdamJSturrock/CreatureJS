// Grows an invented design. Registered like any other clade, so wild animals move, breed,
// export and speak with no special cases.

import { defineClade, gene } from '../genome/genome.js'
import * as kit from '../clades/kit/index.js'
import { head as growHead } from '../clades/kit/head.js'
import { invent } from './invent.js'

const designOf = ctx => ctx.genome.design ?? ctx.genome.skin?.design ?? invent(ctx.genome.seed, ctx.genome.skin?.wish)

export default defineClade({
  id: 'wild', name: 'Wild', medium: 'land', measure: 'length', size: { min: 0.03, max: 60, typical: 2 },
  genes: {
    'legs.length': gene(0.7, 1.4, 1), 'legs.thick': gene(0.75, 1.35, 1), 'body.bulk': gene(0.8, 1.3, 1), 'neck.length': gene(0.7, 1.5, 1),
    'head.size': gene(0.8, 1.3, 1), 'tail.length': gene(0.6, 1.6, 1), 'horns.size': gene(0.6, 1.5, 1)
  },
  grow(b, g, ctx) {
    const d = designOf(ctx), leg = g('legs.thick'), by = at => d.limbs.find(l => l.at === at)
    const opt = l => l && ({ type: l.type, thick: l.thick * leg, reach: l.reach, crouch: d.crouch })
    const torso = { ...d.torso }
    for (const k in torso) if (torso[k] === undefined) delete torso[k]
    const fore = by('fore'), mids = d.limbs.filter(l => typeof l.at === 'number')
    const body = fore
      ? kit.build(b, { torso, hind: opt(by('hind')), fore: opt(fore), legs: d.legLength * g('legs.length') }, ctx).body
      : (() => { const t = kit.torso(b, { ...torso, hip: d.legLength * g('legs.length') }, ctx); kit.pair(b, t, { at: 'hind', order: 2, ...opt(by('hind')) }, ctx); return t })()
    mids.forEach((l, i) => kit.pair(b, body, { ...opt(l), at: l.at, name: 'mid' + (i || ''), order: 1 }, ctx))
    const neck = kit.neck(b, body, { ...d.neck, length: d.neck.length * g('neck.length') }, ctx)
    const h = growHead(b, { on: neck.chain, family: d.head.family, length: body.L * d.head.length * g('head.size') * (ctx.allo.head ** 0.5), width: d.head.width, muzzle: d.head.muzzle, temper: d.head.temper, diet: d.head.diet, eyes: { pairs: d.head.pairs }, allo: ctx.allo, rng: ctx.rng('head') })
    if (d.tail) kit.tail(b, body, { ...d.tail, length: d.tail.length * g('tail.length'), ignoreSize: true }, ctx)
    const on = { head: h.head, spine: body.spine, neck: neck.chain }
    if (d.ornaments.length) kit.dress(b, d.ornaments.map((o, i) => ({ ...o, size: o.kind === 'horns' ? o.size * g('horns.size') : o.size, on: on[o.on], tier: i ? 'rhythm' : 'accent' })), ctx)
    b.info.design = d
  },
  skin: (g, ctx) => designOf(ctx).skin
})
