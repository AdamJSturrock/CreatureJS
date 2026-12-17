// Four blade wings: a plumed hovering body under two pairs of stiff veined wings, the fore pair raised,
// dangling legs that land on talons, and the design's head and tail. Distilled from the casquewing.
import { defineModule } from './index.js'
import { membraneSkin, flierTrunk, landingLegs, flierHead, flierTail, bladeWings } from './flight.js'
import { hasWingModule, WING_MODULES } from './wingkit.js'
import { clamp } from '../../core/math.js'

export default defineModule({
  id: 'four-wing', slot: 'whole',
  // the body, legs, neck, head and tail; the limb slot stays open so a wing module can give it wings of its kind
  fills: ['torso', 'foot', 'neck', 'head', 'tail'], tags: ['flier', 'tandem', 'insect', 'hover'],
  fits(d) {
    const fly = d.plan === 'flier' || (d.limbs ?? []).some(l => l.job === 'fly')
    if (!fly) return 0
    const form = d.body?.form
    if (form === 'tandem') return 0.95
    if (form === 'membrane') return d.size < 0.8 ? 0.45 : 0.15
    return d.diet === 'insect' ? 0.5 : 0.2
  },
  params: { span: [1.1, 1.6], chord: [0.85, 1.25], pairs: { int: [2, 2] }, raise: [0.2, 0.9], hind: [0.65, 1], pitch: [0.45, 0.85] },
  why: 'two pairs of wings let it hover and turn on the spot',
  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g, size = d.size ?? 1
    const hip = clamp(0.5 + 0.25 * (d.legLength ?? 0.6), 0.55, 0.72)
    const body = flierTrunk(b, { length: 0.8, hip, pitch: p.pitch, bulk: g('body.bulk') * 1.05, keel: 1.1 })
    const legs = landingLegs(b, body, d, g, ctx, { thick: 0.7, talons: d.size > 0.6 })
    const own = !hasWingModule(d), wings = own ? bladeWings(b, body, d, ctx, { span: p.span * (size < 0.5 ? 1.1 : 1), chord: p.chord, pairs: p.pairs, raise: p.raise, hind: p.hind }).map(w => ({ ...w, dressed: true })) : []
    const { neck, head } = flierHead(b, body, d, g, ctx, { neck: 0.7, head: 1.15 })
    const tail = flierTail(b, body, d, g, ctx, { length: 1.1, fan: 1.2 })
    if (own) b.drive('flap', { chains: wings.map(w => w.chain.name), up: 0.85, down: 0.7, power: 0.5, fold: 0.25, upfold: 0, hover: 0.55, soar: 0.15, tandem: 0.25 })
    b.socket('saddle', { on: body.spine, t: 0.6, dir: [0, 1, 0] })
    return { body, limbs: [...legs.map(l => ({ chain: l.chain, at: 'hind', job: 'leg' })), ...wings], neck, head, tail, end: { measure: spanned(d, false) ? 'span' : undefined }, skin: membraneSkin(d, ctx, 'glass') }
  }
})

// Fliers with arms for wings are sized by their span, as real ones are; a body sized by its length would
// carry giant wings on a trunk far too heavy for them. Insect blades are bones only, so those bodies keep length.
function spanned(d, own) {
  const w = (d.modules ?? []).find(m => WING_MODULES.includes(m.id))
  return w ? ['bird-wings', 'bat-wings', 'pterosaur-wings'].includes(w.id) : own
}
