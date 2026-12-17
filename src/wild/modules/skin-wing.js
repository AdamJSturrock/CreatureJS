// Skin wings: a keeled flier with arms turned into wings, a membrane on long fingers back to the
// flank, legs that land on talons, the design's head and tail. Bats, pterosaurs and their kin.
import { defineModule } from './index.js'
import { membraneSkin, flierTrunk, landingLegs, flierHead, flierTail, skinWings } from './flight.js'
import { hasWingModule, WING_MODULES } from './wingkit.js'
import { clamp } from '../../core/math.js'

const flies = d => d.plan === 'flier' || (d.limbs ?? []).some(l => l.job === 'fly')

export default defineModule({
  id: 'skin-wing', slot: 'whole',
  // the body, legs, neck, head and tail; the limb slot stays open so a wing module can give it wings of its kind
  fills: ['torso', 'foot', 'neck', 'head', 'tail'], tags: ['flier', 'membrane', 'wing'],
  fits(d) {
    if (!flies(d)) return 0
    const form = d.body?.form
    if (form === 'membrane') return 0.92
    if (form === 'tandem' || form === 'glider') return 0.1
    return 0.88   // a walker whose arms are wings
  },
  params: { span: [1.25, 1.95], sweep: [0.15, 0.7], raise: [0.2, 0.6], fingers: { int: [1, 2] }, pitch: [0.18, 0.5], windows: { int: [0, 3] }, keel: [0.8, 1.25] },
  why: 'skin stretched between long fingers makes its wings',
  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g, size = d.size ?? 1
    // big fliers carry relatively shorter legs and broader wings
    const hip = clamp(0.32 + 0.22 * (d.legLength ?? 0.6), 0.36, 0.52) * (size > 4 ? 0.9 : 1)
    const body = flierTrunk(b, { length: 0.8, hip, pitch: p.pitch, bulk: g('body.bulk'), keel: p.keel })
    const legs = landingLegs(b, body, d, g, ctx, { thick: 0.8, talons: false })
    const rw = ctx.rng('skin-wing'), wins = []
    for (let i = 0; i < p.windows; i++) wins.push([0.55 + 0.12 * i + rw.range(-0.03, 0.03), 0.62 + rw.range(-0.08, 0.08), 0.03 + rw.range(0, 0.02), 0.018 + rw.range(0, 0.01)])
    // a wing module in the design grows the wings (bird, bat, pterosaur); otherwise this body grows skin wings itself
    const own = !hasWingModule(d), wings = own ? skinWings(b, body, d, ctx, { span: p.span * (size > 3 ? 1.1 : 1), sweep: p.sweep, raise: p.raise, fingers: p.fingers, windows: wins }).map(w => ({ ...w, dressed: true })) : []
    const { neck, head } = flierHead(b, body, d, g, ctx, { neck: 0.9 })
    const tail = flierTail(b, body, d, g, ctx, { length: 0.85 })
    if (own) b.drive('flap', { chains: wings.map(w => w.chain.name), up: 0.9, down: 0.7, power: 0.55, fold: 1, upfold: 1, soar: size > 2 ? 0.7 : 0.4 })
    b.socket('saddle', { on: body.spine, t: 0.6, dir: [0, 1, 0] })
    return { body, limbs: [...legs.map(l => ({ chain: l.chain, at: 'hind', job: 'leg' })), ...wings], neck, head, tail, end: { measure: spanned(d, true) ? 'span' : undefined }, skin: membraneSkin(d, ctx, 'skin') }
  }
})

// Fliers with arms for wings are sized by their span, as real ones are; a body sized by its length would
// carry giant wings on a trunk far too heavy for them. Insect blades are bones only, so those bodies keep length.
function spanned(d, own) {
  const w = (d.modules ?? []).find(m => WING_MODULES.includes(m.id))
  return w ? ['bird-wings', 'bat-wings', 'pterosaur-wings'].includes(w.id) : own
}
