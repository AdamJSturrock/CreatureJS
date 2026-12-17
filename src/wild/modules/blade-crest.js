// Blade crest: a laterally flattened bone blade that grows out of the skull roof and sweeps back
// over the neck, with a keel running from its root down the face. Distilled from the sicklecrest.
//
// Rules that make it work on any head:
//  - aim it in world space, not head space: a head pitched nose-down would otherwise stand it upright
//  - seat its root a measured depth under the skull roof (found with skinHit), so the part's buried
//    stub never wanders through the head into the throat
//  - size it from the head, not the body: a blade about twice the skull long reads as a crest, not a horn

import { defineModule } from './index.js'
import { headFrame, seat, add, mad, norm, scale } from './frames.js'

const LEGGED = ['quadruped', 'biped', 'centaur']

export default defineModule({
  id: 'blade-crest',
  slot: 'crest',
  tags: ['display', 'predator', 'runner'],
  fits(d) {
    if (!LEGGED.includes(d.plan) || d.domain === 'sea' || d.domain === 'burrow' || d.head?.family === 'insect') return 0
    // one hard ornament family per animal: a horned or crested design keeps its own
    if (d.ornaments?.some(o => o.kind === 'horns' || o.kind === 'crest' || o.kind === 'sail')) return 0.04
    let f = 0.18
    if (d.hero === 'crest' || d.hero === 'head') f += 0.5
    if (d.life?.defend === 'bluff' || d.life?.social === 'pair') f += 0.25
    if (d.plan === 'biped') f += 0.25
    if (d.diet === 'meat' || d.diet === 'carrion') f += 0.15
    if (d.pace === 'fleet' || d.pace === 'stride') f += 0.1
    if (d.size < 0.4 || d.size > 8) f *= 0.4
    return f
  },
  params: {
    length: [1.4, 2.2],      // blade length in skull lengths
    sweep: [0.8, 1.3],       // how far it curls back
    rake: [-0.15, 0.3],      // tilt of the root, back is positive
    blade: [0.24, 0.34],     // thickness across, as a share of its depth
    ridges: { int: [8, 14] },
    keel: [0.5, 1]           // how sharp the keel down the face is
  },
  why: 'a bone blade on the head shows rivals its size and age',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head) return {}
    const p = { length: 1.8, sweep: 1, rake: 0, blade: 0.28, ridges: 11, keel: 0.8, ...ctx.params }, H = headFrame(head), orn = ctx.allo?.ornament ?? 1
    const a0 = 0.42 + p.rake, up = [0, 1, 0]
    const dir = norm(add(scale(up, Math.cos(a0)), scale(H.back, Math.sin(a0))))
    const bend = norm(add(scale(H.back, Math.cos(a0)), scale(up, -Math.sin(a0))))
    const length = H.L * p.length * orn, radius = H.L * 0.21 * Math.sqrt(p.length / 1.8) * Math.sqrt(orn)
    if (length < H.L * 0.3) return {}
    // the roof of the skull above the eyes, found from inside the head
    const inside = H.at(0.5, H.R * 0.1)
    const root = seat(b, [head], inside, dir, radius * 0.55, H.L * 2)
    b.part('horn', { module: 'blade-crest', on: head, at: root, dir, bend, length, radius, flat: p.blade, curve: 1.3 * p.sweep, curl: -0.05, thin: -0.5, base: 0.3,
      ridge: 0.045, ridges: p.ridges, keel: 0.3, sink: 0.3, sides: 12, rings: 22, collar: { width: 0.55, height: 0.15 } })
    // a keel down the middle of the face, from the blade's root to the snout, so the blade grows out of bone
    const snout = seat(b, [head], H.at(0.82, 0), H.U, H.R * 0.04, H.L)
    const lift = mad(root, dir, radius * 0.3)
    b.mass({ on: head, shape: 'wedge', at: lift, to: snout, r: [radius * 0.55, radius * 0.5 * p.keel, radius * 0.22, radius * 0.18 * p.keel], up: norm(add(H.U, scale(H.F, 0.15))),
      round: radius * 0.06, blend: radius * 0.25 })
    b.focus(mad(root, dir, length * 0.3), length * 0.45, 1.5)
    return { crest: { root, dir } }
  }
})
