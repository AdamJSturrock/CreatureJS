// A mountain of shoulder: the heavy grazer's back climbs from a low croup to a hump of muscle over
// the withers and runs on down into the head in one slope, with hollows behind the shoulder blades
// and before the hips. Distilled from the bellowsback; it lays itself on any kit torso.

import { defineModule } from './index.js'
import { qEuler, mad, clamp } from '../../core/math.js'
import { hollow, skinHit } from '../../clades/kit/shape.js'

export default defineModule({
  id: 'massif',
  slot: 'torso',
  tags: ['heavy', 'giant', 'grazer'],
  fits(d) {
    if (!['quadruped', 'hexapod', 'centaur'].includes(d.plan) || d.domain === 'sea' || d.domain === 'air') return 0
    if ((d.limbs ?? []).some(l => l.type === 'arched' || l.type === 'stilt' || l.type === 'sprawled')) return 0
    return clamp((d.pace === 'heavy' ? 0.7 : 0.15) + (d.size > 6 ? 0.3 : d.size > 3 ? 0.15 : 0))
  },
  params: { rise: [0.08, 0.2], reach: [0.5, 1], hollows: [0.6, 1.3] },
  why: 'a hump of muscle over the shoulders carries its heavy head',
  grow(b, parts, d, ctx) {
    const B = parts.body
    if (!B?.spine || !B.marks || !B.neck) return {}
    const { rise, reach, hollows } = ctx.params, L = B.L, W = B.breadth ?? 1, sp = B.spine
    const wz = B.marks.withers[2], top = skinHit(b, [sp], [0, B.marks.withers[1] - 0.25 * L, wz], [0, 1, 0], L)
    // the hump: highest just behind the withers, falling away over the loin
    b.mass({ on: sp, at: [0, top[1] - 0.05 * L + rise * 0.45 * L, wz - 0.06 * L], r: [0.15 * W * L, rise * L, 0.3 * L], rot: qEuler(-0.12, 0, 0), blend: 0.1 * L })
    // carried forward and down into the neck, so back and head make one line
    const n = B.neck.pos
    b.mass({ on: sp, shape: 'capsule', at: [0, top[1] + rise * 0.25 * L, wz + 0.02 * L], to: mad(n, B.neck.dir, 0.06 * L * reach), r: [0.12 * W * L, 0.08 * L], blend: 0.08 * L })
    // the croup drops away behind the hips
    b.mass({ on: sp, at: [0, B.marks.croup[1] - 0.06 * L, B.marks.croup[2] - 0.06 * L], r: [0.1 * W * L, 0.06 * L, 0.12 * L], rot: qEuler(-0.4, 0, 0), blend: 0.06 * L })
    // hollows behind each shoulder blade and in the flank before the hip
    b.pair(s => {
      hollow(b, sp, [sp], [s * 0.04 * L, top[1] - 0.16 * L, wz - 0.12 * L], [s, 0.25, -0.15], { r: [0.05 * L, 0.06 * L, 0.11 * L], depth: 0.02 * L * hollows, along: [0, -1, 0.3], lean: 0.4 })
      hollow(b, sp, [sp], [s * 0.03 * L, B.marks.loin[1] - 0.06 * L, B.marks.loin[2] - 0.03 * L], [s, 0.05, 0], { r: [0.05 * L, 0.06 * L, 0.08 * L], depth: 0.016 * L * hollows, along: [0, -1, 0] })
    })
    return {}
  }
})
