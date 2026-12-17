// The plough horn: one keratin blade fused to the end of the snout, its two arms sweeping out past
// the cheeks and curling up to points, with a broad notched prow hanging from the middle. It is
// the horn of a heavy grazer that turns soil and shoves rivals, so it grows on wide, low-carried
// heads and never on a small or fleet animal.
//
// Distilled from the hexhorn: both arms start together at the midline so the crescent reads as one
// piece (two arms started apart read as tusks), the arms are flattened front to back and keeled on
// the upper edge, the saddle between them is a solid mass of horn, and the span is measured
// against the head so it always clears the cheeks. Forms: crescent, fork (each arm splits at its
// tip), scoop (shorter, broader, curled forward) and trident (a third blade up the nose).

import { defineModule } from './index.js'
import { clamp, mad } from '../../core/math.js'
import { faceFrame } from '../../clades/kit/head.js'
import { walks } from './body-tools.js'

export default defineModule({
  id: 'plough-horn',
  slot: 'crest',
  tags: ['horns', 'heavy', 'grazer'],
  fits(d) {
    if (!walks(d) || d.size < 0.6) return 0
    if (d.ornaments?.some(o => o.kind === 'horns')) return 0      // one horn family per animal
    if (['insect', 'turret', 'serpent', 'casque', 'predator', 'shovel'].includes(d.head?.family)) return 0
    // a plough needs a head carried clear of the ground on upright legs; on a sprawler it reads as tusks
    if (d.limbs?.some(l => ['sprawled', 'hopper', 'stilt'].includes(l.type))) return 0
    let f = 0.1
    if (d.diet === 'plant' && (d.pace === 'heavy' || d.pace === 'steady')) f = 0.7
    if (d.life?.defend === 'armour' || d.life?.defend === 'bluff') f += 0.25
    if (d.hero === 'horns') f = 1
    if (d.pace === 'fleet' || d.pace === 'leap') f *= 0.3
    return clamp(f)
  },
  params: {
    form: ['crescent', 'crescent', 'fork', 'scoop', 'trident'],
    span: [0.8, 1.3],
    curl: [0.6, 1.3],
    size: [0.8, 1.3],
    prow: [0, 1]
  },
  why: 'a plough horn turns the ground for roots and shoves rivals aside',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head) return {}
    const P = ctx.params, c = faceFrame(b, head), L = c.L, orn = ctx.allo?.ornament ?? 1, hs = P.size * orn
    // the root of the blade: at the end of the snout, low, where the lip would be
    const root = c.P(0, -0.1, 0.94), sq = Math.sqrt(hs)
    b.mass({ on: head, at: root, r: [0.14 * L * sq, 0.11 * L, 0.1 * L], blend: 0.04 * L })
    b.mass({ on: head, shape: 'wedge', at: c.P(0, 0.06, 0.7), to: c.P(0, -0.08, 0.95), r: [0.07 * L, 0.05 * L, 0.11 * L, 0.06 * L], up: c.V(0, 0.4, 1), round: 0.012 * L, blend: 0.03 * L })
    const len = 1.1 * L * hs * P.span, R = 0.2 * L * sq
    b.pair(s => {
      const base = mad(root, c.V(s, -0.2, 0), 0.02 * L)
      if (P.form === 'scoop') {
        b.part('horn', { on: head, at: base, dir: c.V(s, -0.35, 0.7), bend: c.V(0, 1, 0.5), length: len * 0.75, radius: R * 1.15, curve: 1.0 * P.curl, flat: 0.4, keel: 0.5, ridge: 0.03, ridges: 7, grooves: 3, base: 0.4, collar: false })
      } else {
        b.part('horn', { on: head, at: base, dir: c.V(s, -0.25, 0.25), bend: c.V(0, 1, 0.1), length: len, radius: R, curve: 2.3 * P.curl, curl: 0.2, flat: 0.42, keel: 0.55, ridge: 0.025, ridges: 9, grooves: 4, base: 0.45,
          fork: P.form === 'fork' ? 1 : 0, forkAt: 0.76, forkSpread: 0.4, collar: false })
      }
    })
    // the prow: a keeled blade hanging from the middle of the crescent, notched at its point
    if (P.prow > 0.3) b.part('horn', { on: head, at: mad(root, c.V(0, 1, 0), 0.02 * L), dir: c.V(0, -1, 0.7), bend: c.V(0, 0, 1), length: 0.3 * L * sq * P.prow, radius: 0.18 * L * sq,
      curve: 0.4, flat: 1.25, blunt: 0.35, keel: 0.3, grooves: 3, ridge: 0, fork: 1, forkAt: 0.8, forkSpread: 0.22, base: 0.3, collar: false })
    if (P.form === 'trident') b.part('horn', { on: head, at: c.P(0, 0.12, 0.85), dir: c.V(0, 0.7, 1), bend: c.V(0, 1, 0), length: 0.6 * L * hs, radius: 0.09 * L * sq, curve: 0.6, flat: 0.5, keel: 0.4, ridge: 0.05 })
    return {}
  }
})
