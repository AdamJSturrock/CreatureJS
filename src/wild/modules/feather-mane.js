// Feather mane: ragged clumps of proto-feathers down the back of the neck and behind the skull,
// longest at the nape. Distilled from the sicklecrest. It breaks the smooth outline of a neck
// with the one soft rhythm a lean runner can carry.
//
// Rules that make it work on any neck:
//  - aim it at the neck's real back: a rising neck's own frame points theta 0 forward, at the throat
//  - keep the patch narrow (spread about 1 radian): wider and the locks wrap round and hang as a sheet
//    in front of the throat
//  - set spacing from the neck's girth, not the lock width, or wide locks come out sparse

import { defineModule } from './index.js'
import { thetaToward, chainLength, norm } from './frames.js'

const LEGGED = ['quadruped', 'biped', 'centaur']

export default defineModule({
  id: 'feather-mane',
  slot: 'covering',
  tags: ['display', 'runner', 'feather'],
  fits(d) {
    if (!LEGGED.includes(d.plan) || d.domain === 'sea' || d.head?.family === 'insect') return 0
    if (d.size > 7 || d.skin?.covering === 'plate' || d.skin?.covering === 'chitin') return 0.03
    let f = 0.12
    if (d.plan === 'biped') f += 0.35
    if (d.skin?.covering === 'feather') f += 0.45
    if (d.skin?.covering === 'fur') f += 0.15
    if (d.pace === 'fleet' || d.pace === 'stride') f += 0.15
    if (d.diet === 'meat') f += 0.15
    if (d.life?.home === 'tundra' || d.life?.home === 'steppe') f += 0.2
    if (d.hero === 'crest' || d.hero === 'neck') f += 0.15
    return f
  },
  params: {
    length: [0.7, 1.4],   // nape locks, in neck girths
    spread: [0.7, 1.05],  // radians round the back of the neck
    density: [0.8, 1.3],
    lift: [0.35, 0.7]     // how far the locks stand off the skin
  },
  why: 'a mane of quills shows its mood and size',
  grow(b, parts, d, ctx) {
    const neck = parts.neck
    if (!neck?.frame) return {}
    const p = { length: 1, spread: 0.85, density: 1, lift: 0.55, ...ctx.params }, orn = ctx.allo?.ornament ?? 1
    const back = norm([0, 1, -0.45]), th = thetaToward(neck, 0.5, back)
    const r = neck.radiusAt(0.5) * Math.max(neck.widthAt(0.5), neck.heightAt(0.5)), NL = chainLength(neck)
    const len = r * 2.4 * p.length * orn
    if (len < r * 0.6) return {}
    b.part('tuft', { on: neck, from: 0.03, to: 1, theta: th, spread: p.spread, length: [len * 0.4, len * 0.75, len, len * 1.05], width: r * 0.26, spacing: Math.min(r * 0.16, NL * 0.035),
      lift: p.lift, droop: 0.12, curl: 0.3, clump: 0.6, jitter: 0.55, count: Math.round(130 * p.density) })
    const head = parts.head
    if (head) b.part('tuft', { on: head, from: 0, to: 0.35, theta: thetaToward(head, 0.2, back), spread: p.spread * 0.9, length: [len * 0.85, len * 0.5], width: r * 0.24, spacing: r * 0.16,
      lift: p.lift * 0.75, droop: 0.1, curl: 0.3, clump: 0.6, jitter: 0.5, count: Math.round(40 * p.density), flow: -1 })
    return {}
  }
})
