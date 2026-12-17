// An armoured skull: the carapace carried on to the head. A narrow keeled shield down the crown, a
// sharp keel from the brow to the nose, an angular plate over each eye whose free edge overhangs it,
// a plate under each eye along the cheekbone, and hollow temples behind them. The eye sits deep in
// a ring of plates, which is what makes an armoured face read as alert rather than blank.
//
// Distilled from the hexhorn's head. Two things learned there: a wide domed shield reads as a helmet
// strapped on, so the shield is narrow and nearly flat with a strong keel; and the plates round the
// eye must shed forward (free edge over the eye), the opposite of the back's shingles.

import { defineModule } from './index.js'
import { clamp, lerp } from '../../core/math.js'
import { faceFrame } from '../../clades/kit/head.js'
import { skinHit } from '../../clades/kit/shape.js'
import { walks, plateTone } from './body-tools.js'

export default defineModule({
  id: 'armoured-skull',
  slot: 'head',
  tags: ['armour', 'face'],
  fits(d) {
    if (!walks(d) && d?.plan !== 'biped') return 0
    if (['insect', 'turret', 'round', 'casque'].includes(d.head?.family)) return 0
    let f = 0.12
    if (d.life?.defend === 'armour' || d.hero === 'plates') f = 0.95
    if (d.pace === 'heavy' && d.diet === 'plant') f = Math.max(f, 0.5)
    if (d.skin?.covering === 'fur') f *= 0.5
    return clamp(f)
  },
  params: {
    shield: [0.8, 1.2],
    brow: [0.7, 1.3],
    cheek: [0, 1],
    wear: [0.25, 0.7]
  },
  why: 'plates guard its skull and ring its eyes',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head) return {}
    const P = ctx.params, c = faceFrame(b, head), L = c.L
    const eye = b.parts.find(p => p.kind === 'eye' && p.chain === head.id && p.at && p.side > 0)
    const [ex, ey, ez] = eye ? c.local(eye.at) : [0.22, 0.08, 0.55], er = eye ? eye.radius / L : 0.05
    const plate = (t, theta, o) => b.part('plate', { on: head, t: clamp(t, 0.05, 0.95), theta, dome: 0.15, tilt: 0.18, lift: 0.005, square: 3, scallop: 0.2, scallops: 3, wear: P.wear, ...o })
    // the crown shield, narrow and keeled, and the keel itself running on to the nose
    plate(lerp(0.15, ez, 0.5), 0, { length: 0.5 * L * P.shield, width: Math.max(0.25, ex * 1.3) * L, thickness: 0.022 * L, keel: 2.2, point: 0.45, cells: 4 })
    const top = z => skinHit(b, [head], c.P(0, 0, z), c.V(0, 1, 0), L)
    b.mass({ on: head, shape: 'wedge', at: top(Math.max(0.1, ez - 0.25)), to: top(0.88), r: [0.06 * L, 0.035 * L, 0.04 * L, 0.025 * L], up: c.V(0, 1, 0.1), round: 0.008 * L, blend: 0.02 * L })
    b.pair(s => {
      // the brow plate sheds forward, over the eye
      plate(ez - 0.04, s * 0.75, { length: (0.16 + er) * L * P.brow, width: 0.22 * L * P.brow, thickness: 0.026 * L, keel: 0.8, point: 0.45, shed: 1, tilt: 0.35, lift: 0.025, cells: 3 })
      if (P.cheek > 0.3) plate(ez + 0.04, s * 1.75, { length: 0.26 * L * P.cheek, width: 0.16 * L, thickness: 0.02 * L, keel: 0.5, point: 0.3, cells: 3 })
      // the temple behind the eye sinks, steep under the brow
      b.mass({ on: head, shape: 'hollow', at: skinHit(b, [head], c.P(s * ex * 0.5, ey, ez - 0.16), c.V(s, 0.2, 0), L), r: [0.05 * L, 0.07 * L, 0.09 * L], depth: 0.02 * L, dir: c.V(0, 1, 0), lean: 0.5 })
    })
    return { skin: plateTone(d) }
  }
})
