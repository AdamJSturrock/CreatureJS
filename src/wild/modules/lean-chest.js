// Lean chest: the runner's trunk. A deep narrow rib cage with a sharp brisket keel, the waist
// tucked up hard behind it, the flank sunk in front of the hip and rib troughs along the side.
// Distilled from the sicklecrest. It carves hollows into whatever trunk the torso kit laid; it adds
// only the keel.
//
// Rules that make it work on any trunk:
//  - negative space, not more mass: every runner looked bloated until hollows were cut
//  - press dents with the plan's 'hollow' shape, found on the skin with skinHit, so they follow the
//    trunk the kit actually made and never leave a lip the mesher cannot hold
//  - scale every depth from the trunk's own depth, so a 20 cm hopper and a 4 m strider read alike

import { defineModule } from './index.js'
import { hollow, fold } from '../../clades/kit/shape.js'

const TRUNKS = ['cursorial', 'hunched']

export default defineModule({
  id: 'lean-chest',
  slot: 'torso',
  tags: ['runner', 'lean'],
  fits(d) {
    if (!['quadruped', 'biped', 'centaur'].includes(d.plan) || !TRUNKS.includes(d.torso?.type)) return 0
    let f = 0.15
    if (d.pace === 'fleet' || d.pace === 'leap' || d.pace === 'stride') f += 0.55
    if (d.plan === 'biped') f += 0.2
    if (d.diet === 'meat') f += 0.15
    if (d.pace === 'heavy' || d.size > 8) f *= 0.15
    return f
  },
  params: {
    tuck: [0.5, 1],    // how hard the waist tucks up behind the ribs
    ribs: [0.3, 1],    // rib troughs
    keel: [0.3, 1]     // the brisket
  },
  why: 'a deep chest and a tucked waist carry big lungs on a light frame',
  grow(b, parts, d, ctx) {
    const body = parts.body
    // the runner frame carves its own trunk; everything else gets the hollows
    if (!body?.marks || !body.spine || body.type === 'runner') return {}
    const p = { tuck: 0.8, ribs: 0.6, keel: 0.6, ...ctx.params }, sp = body.spine, L = body.L, D = body.depth ?? 0.4 * L, W = body.breadth ?? 1
    const keel = body.marks.keel, loin = body.marks.loin, chestY = body.chestBottom ?? keel[1]
    // the waist: a long dent under the loin, deepest just in front of the hip, steep on the side of the ribs
    hollow(b, sp, [sp], [0, loin[1] - D * 0.25, -0.12 * L], [0, -1, 0], { r: [0.16 * W * L, D * 0.35, 0.24 * L], depth: D * 0.2 * p.tuck, along: [0, 0, 1], toward: [0, 0, 1], lean: 0.5 })
    b.pair(s => {
      // the hollow of the flank in front of the hip
      hollow(b, sp, [sp], [0, loin[1] - D * 0.05, -0.2 * L], [s, -0.15, 0], { r: [D * 0.28, 0.05 * L, 0.14 * L], depth: D * 0.06 * p.tuck, along: [0, 0.3, 1] })
      // rib troughs: shallow grooves slanting back and down the side of the cage
      if (p.ribs > 0.1) for (let i = 0; i < 4; i++) {
        const z = (0.32 - i * 0.09) * L, y = chestY + D * 0.55
        fold(b, sp, [sp], [[0, y + D * 0.22, z], [0, y, z - 0.025 * L], [0, y - D * 0.25, z - 0.05 * L]], [s, 0.1, 0], { width: 0.022 * L, depth: 0.006 * L * p.ribs })
      }
    })
    // a sharp brisket keel under the rib cage
    if (p.keel > 0.1) b.mass({ on: sp, shape: 'wedge', at: [0, chestY + D * 0.12, 0.1 * L], to: [0, chestY + D * 0.1, 0.5 * L], r: [0.03 * L, 0.025 * L * p.keel, 0.025 * L, 0.04 * L * p.keel], up: [0, -1, 0.1], round: 0.006 * L, blend: 0.03 * L })
    return {}
  }
})
