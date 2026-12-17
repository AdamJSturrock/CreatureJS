// A knuckle-walker: a back that climbs steeply from small tucked haunches to huge shoulders, long
// heavy arms bowed out to the sides and landing on the knuckles, short plantigrade hind legs, no
// tail to speak of, and the head carried low and forward between the shoulders on a short thick
// neck, looking ahead. The whole body plan, so the inventor's generic neck and torso (which gave
// knuckle-walkers a giraffe's neck) never get a say.
//
// Distilled from the vaultknuckle. The numbers that made it read: the shoulders about 1.6 times the
// height of the hips, the arms 1.3 to 1.6 times the length of the legs and thicker, the elbows bowed
// out past the hands, the head no higher than the top of the shoulders, and a short broad face.

import { defineModule } from './index.js'
import * as kit from '../../clades/kit/index.js'
import { face } from '../plans.js'
import { clamp, mix, sub, norm } from '../../core/math.js'

export default defineModule({
  id: 'knuckle-walker',
  slot: 'whole',
  tags: ['ape', 'heavy', 'forager'],
  fits(d) {
    if (d?.plan !== 'quadruped' || d.domain === 'sea' || d.domain === 'air') return 0
    return d.limbs?.some(l => l.type === 'knuckle' && (l.at === 'fore' || l.job === 'leg')) ? 1 : 0
  },
  params: {
    hunch: [0.85, 1.2],
    arms: [0.95, 1.25],
    shoulders: [0.95, 1.3],
    bow: [0.3, 1],
    face: [0.85, 1.15]
  },
  why: 'it walks on its knuckles and rears up to handle food with its hands',
  grow(b, parts, d, ctx) {
    const P = ctx.params, g = ctx.g ?? (() => 1)
    const hind = d.limbs.find(l => l.at === 'hind'), fore = d.limbs.find(l => l.at === 'fore')
    const out = kit.build(b, {
      torso: { type: 'hunched', slope: clamp(0.26 * P.hunch, 0.2, 0.35), hump: 0.5, chest: clamp(1.12 * P.shoulders, 0.8, 1.35), hips: 0.72, tuck: 0.55, belly: 0.2, ridge: 0.3, ribs: 0.3 },
      fore: { type: 'knuckle', thick: clamp((fore?.thick ?? 1) * 1.2 * P.shoulders * g('legs.thick'), 0.9, 1.6), splay: 0.25 + 0.4 * P.bow, crouch: 0.3, segments: [1.05 * P.arms, 1.05 * P.arms] },
      hind: { type: 'plantigrade', thick: clamp((hind?.thick ?? 1) * 0.95 * g('legs.thick'), 0.75, 1.3), crouch: 0.45 },
      legs: 0.55 * g('legs.length')
    }, ctx)
    const body = out.body, limbs = [...out.hind, ...out.fore], L = body.L
    // the arms carry the weight: a heavy forearm as thick as the upper arm, and a biceps over it
    for (const l of out.fore) {
      const [p0, p1, p2] = l.points, c = l.chain, r = c.radiusAt(0.2)
      kit.belly(b, c, mix(p0, p1, 0.5), sub(p1, p0), [0, 0, 1], [r * 1.05, r * 1.05, Math.hypot(...sub(p1, p0)) * 0.45], r * 0.5)
      kit.belly(b, c, mix(p1, p2, 0.35), sub(p2, p1), [0, 0, 1], [r * 0.95, r * 0.9, Math.hypot(...sub(p2, p1)) * 0.4], r * 0.45)
    }
    // a short thick neck carrying the head forward, not up
    const neck = kit.neck(b, body, { length: 0.16 * g('neck.length'), rise: 0.22, thick: 1.3, curve: 0.2, droop: 0.2 }, ctx)
    // a short broad face, whatever skull the inventor asked for
    const family = ['flat', 'round', 'dome'].includes(d.head?.family) ? d.head.family : 'flat'
    const dd = { ...d, head: { ...d.head, family, muzzle: Math.min(d.head?.muzzle ?? 1, 0.9) * P.face, width: Math.max(d.head?.width ?? 1, 1.05) } }
    const h = face(b, dd, g, ctx, neck.chain, { length: 0.3 * L * g('head.size') * (ctx.allo?.head ?? 1) ** 0.5, pitch: 0.1 })
    b.info.gait = { style: 'knuckle' }
    b.info.signature = b.info.signature ?? 'rear'
    return { body, limbs, neck: neck.chain, head: h.head, tail: null, end: {} }
  }
})
