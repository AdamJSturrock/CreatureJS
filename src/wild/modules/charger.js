// A charger: a heavy armoured grazer whose back climbs in a wedge from a low rump to a hump over
// the shoulders, on columns that thicken from the rear pair to the front, with the head carried
// low on a short neck so its forehead and horn meet whatever it runs at. On six legs the middle
// pair is a size between the others, so the legs step up in girth from back to front. The whole
// body plan, for heavy six-legged walkers and for armoured four-legged ones.
//
// Distilled from the hexhorn: shoulders 1.4 to 1.6 times the height of the rump, front legs the
// thickest, the head below the withers and pitched nose-down, a tail that sweeps low behind.

import { defineModule } from './index.js'
import * as kit from '../../clades/kit/index.js'
import { face } from '../plans.js'
import { clamp } from '../../core/math.js'
import { MODULES } from './index.js'

export default defineModule({
  id: 'charger',
  slot: 'whole',
  tags: ['heavy', 'armour', 'grazer'],
  fits(d) {
    if (!['quadruped', 'hexapod'].includes(d?.plan) || d.domain === 'sea' || d.domain === 'air') return 0
    if (d.limbs?.some(l => ['arched', 'stilt', 'sprawled', 'hopper', 'knuckle', 'raptorial'].includes(l.type))) return 0
    if (d.size < 0.8) return 0
    let f = 0
    if (d.plan === 'hexapod') f = 0.9
    else if (d.pace === 'heavy' && (d.life?.defend === 'armour' || d.hero === 'plates' || d.hero === 'horns')) f = 0.8
    else if (d.pace === 'heavy') f = 0.3
    if (d.diet === 'meat') f *= 0.5
    return clamp(f)
  },
  params: {
    wedge: [0.12, 0.26],
    step: [0.65, 0.9],       // hind leg girth against the front pair
    drop: [0.3, 1],          // how low the head is carried
    legs: [0.74, 0.95],
    tail: ['club', 'rudder', 'whip']
  },
  why: d => d.plan === 'hexapod' ? 'six columns carry a body built to charge' : 'it lowers its head and charges',
  grow(b, parts, d, ctx) {
    const P = ctx.params, g = ctx.g ?? (() => 1), six = d.plan === 'hexapod'
    const thick = g('legs.thick')
    const out = kit.build(b, {
      torso: { type: 'heavy', slope: P.wedge, hump: 0.85, depth: 0.43, breadth: 1.0, belly: 0.2, tuck: 0.35, folds: 0.8, chest: 1.15, hips: 0.85, ridge: 0.35 },
      fore: { type: 'pillar', thick: clamp(1.25 * thick, 0.9, 1.6) },
      hind: { type: 'pillar', thick: clamp(1.25 * P.step * thick, 0.7, 1.4) },
      mid: six ? { type: 'pillar', thick: clamp(1.25 * (1 + P.step) / 2 * thick, 0.8, 1.5) } : null,
      legs: P.legs * g('legs.length')
    }, ctx)
    const body = out.body, limbs = [...out.hind, ...(out.mid ?? []), ...out.fore], L = body.L
    // a short neck that carries the head forward and down, below the line of the back
    const neck = kit.neck(b, body, { length: 0.24 * g('neck.length'), rise: 0.15 + 0.2 * (1 - P.drop), thick: 1.25, curve: 0.3, droop: 0.3 + 0.4 * P.drop }, ctx)
    const family = ['grazer', 'dome', 'flat'].includes(d.head?.family) ? d.head.family : 'grazer'
    const h = face(b, { ...d, head: { ...d.head, family, temper: Math.max(d.head?.temper ?? 0.5, 0.55) } }, g, ctx, neck.chain,
      { length: 0.42 * L * g('head.size') * (ctx.allo?.head ?? 1) ** 0.5, pitch: 0.2 + 0.3 * P.drop })
    const tail = kit.tail(b, body, { type: P.tail, length: (d.tail?.length ?? 0.8) * 0.75 * g('tail.length'), droop: 0.45, ignoreSize: true }, ctx).chain
    // an armoured charger always wears its carapace, even when the inventor chose no armour for it
    const armoured = d.life?.defend === 'armour' || d.hero === 'plates'
    if (armoured && !d.modules?.some(u => u.slot === 'armour')) {
      const sh = MODULES.get('shingle-armour')
      if (sh) sh.grow(b, { body, neck: neck.chain, tail }, d, { ...ctx, params: { rows: 7, cols: 2, size: 1.05, lift: 0.2, hooks: d.plan === 'hexapod' ? 0.8 : 0.4, wear: 0.45, seams: 'glow' } })
    }
    b.info.gait = { style: six ? 'many' : 'cursorial' }
    b.info.signature = b.info.signature ?? 'charge'
    return { body, limbs, neck: neck.chain, head: h.head, tail, end: {} }
  }
})
