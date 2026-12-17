// Sickle claws: the raptorial hand. Three hooked claws that hang from the folded wrist and curl
// back, a fringe of stiff feathers trailing from the forearm, and on hunters a raised sickle claw on
// the inner toe of each hind foot. Distilled from the sicklecrest.
//
// Rules that make it work on any arm:
//  - the claws hang from the end of the arm chain and curl towards the tail, whatever way the arm
//    itself points, so a folded arm and a reaching arm both read as hooks
//  - size claws from the arm's own thickness and the body length together, so a small arm on a big
//    body still carries claws you can see
//  - soft fringes, never spikes: feathers are tufts that droop

import { defineModule } from './index.js'
import { add, scale, norm, sub, len } from './frames.js'

export default defineModule({
  id: 'sickle-claws',
  slot: 'limb',
  tags: ['predator', 'grasp', 'runner'],
  fits(d) {
    const strike = d.limbs?.some(l => l.type === 'raptorial')
    if (!strike && !(d.plan === 'biped' && d.diet === 'meat')) return 0
    let f = strike ? 0.6 : 0.25
    if (d.diet === 'meat' || d.diet === 'insect') f += 0.25
    if (d.plan === 'biped') f += 0.15
    return f
  },
  params: {
    size: [0.8, 1.5],          // claw length against the arm
    fringe: [0, 1],            // forearm feathers, 0 none
    toe: ['sickle', 'none']    // a raised killing claw on each hind foot
  },
  why: 'hooked claws pin struggling prey',
  grow(b, parts, d, ctx) {
    const p = { size: 1.1, fringe: 0.6, toe: 'sickle', ...ctx.params }, limbs = parts.limbs ?? []
    const back = [0, 0, -1], down = [0, -1, 0]
    for (const l of limbs) {
      const c = l.chain
      if (!c) continue
      // the chain's own girth near its end, and its length: a limb result's R is a thickness factor, not a radius
      const R = c.radiusAt(0.85) * Math.max(c.widthAt(0.85), c.heightAt(0.85)), reach = len(sub(c.point(1), c.point(0)))
      if (l.type === 'raptorial') {
        const tip = c.point(1), s = l.s ?? c.side ?? 1, cl = Math.min(reach * 0.45, Math.max(R * 3.2, reach * 0.22)) * p.size
        for (let k = -1; k <= 1; k++) {
          const at = add(tip, [s * k * R * 0.35, 0, 0]), dir = norm(add(add(scale(down, 1), scale(c.dir(1), 0.35)), [s * k * 0.15, 0, 0]))
          b.part('claw', { on: c, at, dir, bend: back, length: cl * (k === 0 ? 1 : 0.75), radius: cl * 0.11, flat: 0.6, curve: 2, sharp: 1.25, sides: 6, rings: 8, joint: c.tip, sink: 0.35 })
        }
        if (p.fringe > 0.15) b.part('tuft', { on: c, from: 0.4, to: 0.78, theta: Math.PI, spread: 1, length: [R * 2.2 * p.fringe, R * 3.2 * p.fringe, R * 2 * p.fringe], width: R * 0.45, lift: 0.25, droop: 0.7, curl: 0.1, clump: 0.65, count: 26 })
      } else if (p.toe === 'sickle' && l.grounded !== false && (l.where === 'hind' || l.type === 'digitigrade') && (d.diet === 'meat' || d.diet === 'insect')) {
        // the raised killing claw: on the inside of the foot, held up off the ground
        const s = l.s ?? c.side ?? 1, ball = c.point(0.93), up = [0, 1, 0], inward = [-s, 0, 0], cl = Math.max(R * 2.5, reach * 0.09) * p.size
        b.part('claw', { on: c, at: add(add(ball, scale(inward, R * 0.6)), scale(up, R * 0.4)), dir: norm([-s * 0.15, 0.75, 0.6]), bend: norm([0, -0.3, 1]), length: cl, radius: cl * 0.16, flat: 0.55,
          curve: 2.1, sharp: 1.3, sides: 6, rings: 8, joint: c.tip, sink: 0.35 })
      }
    }
    return {}
  }
})
