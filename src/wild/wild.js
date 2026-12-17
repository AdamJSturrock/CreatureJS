// Grows an invented design. Registered like any other clade, so wild animals move, breed,
// export and speak with no special cases.
//
// A wild genome carries its design in genome.skin.design (any JSON), or none at all: then the design
// is invented from the genome's seed, so { clade: 'wild', seed: 7 } is a whole animal.

import { defineClade, gene } from '../genome/genome.js'
import * as kit from '../clades/kit/index.js'
import { wild } from './judge.js'
import { GROWERS } from './plans.js'
import { MODULES } from './modules/index.js'

const designOf = ctx => ctx.genome.design ?? ctx.genome.skin?.design ?? wild(ctx.genome.seed, ctx.genome.skin?.wish)
const SKINS = new WeakMap()

// Slots a module may fill after the body is laid, in order.
const AFTER = ['torso', 'limb', 'foot', 'neck', 'head', 'tail', 'armour', 'crest', 'organ', 'covering']

export default defineClade({
  id: 'wild', name: 'Wild', primary: true, medium: 'land', measure: 'length', size: { min: 0.03, max: 60, typical: 2 },
  genes: {
    'legs.length': gene(0.7, 1.4, 1), 'legs.thick': gene(0.75, 1.35, 1), 'body.bulk': gene(0.8, 1.3, 1), 'neck.length': gene(0.7, 1.5, 1),
    'head.size': gene(0.8, 1.3, 1), 'tail.length': gene(0.6, 1.6, 1), 'horns.size': gene(0.6, 1.5, 1)
  },
  grow(b, g, ctx) {
    const d = designOf(ctx), uses = d.modules ?? [], skin = {}
    const run = (use, parts) => {
      const m = MODULES.get(use.id)
      if (!m) return null
      const got = m.grow(b, parts, d, { ...ctx, params: use.params ?? {}, g }) ?? {}
      if (got.skin) Object.assign(skin, got.skin)
      return got
    }
    // a whole module grows the body plan itself; otherwise the plan's grower does
    const whole = uses.find(u => u.slot === 'whole' && MODULES.has(u.id))
    let parts = whole ? run(whole, {}) : (GROWERS[d.plan] ?? GROWERS.quadruped)(b, d, g, ctx)
    const end = parts.end ?? {}, fills = new Set(whole ? parts.fills ?? MODULES.get(whole.id).fills ?? [] : [])
    const on = { head: parts.head, spine: parts.body?.spine, neck: parts.neck }
    if (d.ornaments?.length && on.spine && parts.ornaments !== 'own') {
      // ornaments are sized for a trunk about a fifth as deep as it is long; slim bodies shrink them to fit
      const slim = d.plan === 'serpent' ? Math.min(1, 2.2 / (d.body.length ?? 8)) : 1
      const items = d.ornaments.filter(o => on[o.on]).map((o, i) => {
        const it = { ...o, size: o.kind === 'horns' ? o.size * g('horns.size') : o.size, on: on[o.on], tier: i ? 'rhythm' : 'accent' }
        for (const k of ['height', 'length']) if (typeof it[k] === 'number' && o.on === 'spine') it[k] *= slim
        return it
      })
      if (items.length) kit.dress(b, items, ctx)
    }
    for (const slot of AFTER) if (!fills.has(slot)) for (const use of uses.filter(u => u.slot === slot)) {
      const got = run(use, parts)
      if (got) parts = { ...parts, ...got }
    }
    kit.forms?.(b, ctx)
    SKINS.set(ctx, skin)
    b.info.design = d
    return { ground: end.ground, measure: end.measure }
  },
  skin: (g, ctx) => ({ ...designOf(ctx).skin, ...SKINS.get(ctx) })
})
