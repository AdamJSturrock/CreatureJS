// Seed-head tail: a spray of fine threads from the tip of the tail, around a core of soft locks,
// glowing where it is dark. Distilled from the tuftling. It suits small animals that signal to
// their own kind with the tail, and leapers that steer with it.
//
// Rules that make it work on any tail:
//  - root the threads a little short of the tip (t 0.95), where the tail still has skin to sit on
//  - size the plume from the body, not the tail, so a short tail still carries a readable head
//  - threads, not spikes: tendrils droop, wave and taper to nothing

import { defineModule } from './index.js'
import { bodyLength } from './frames.js'

export default defineModule({
  id: 'seed-tail',
  slot: 'tail',
  tags: ['signal', 'small', 'glow'],
  fits(d) {
    if (!d.tail || ['swimmer', 'serpent', 'radial', 'bell', 'segmented'].includes(d.plan) || d.domain === 'sea') return 0
    if (['club', 'fluke', 'paddle', 'stinger'].includes(d.tail.type)) return 0.03
    let f = 0.1
    if (d.tail.type === 'plume' || d.tail.type === 'whip') f += 0.35
    if (d.pace === 'leap') f += 0.4
    if (d.hero === 'tail' || d.hero === 'glow') f += 0.35
    if (d.life?.social === 'herd' || d.life?.social === 'pair' || d.life?.social === 'swarm') f += 0.15
    if (d.size < 0.8) f += 0.2
    if (d.size > 3) f *= 0.2
    return f
  },
  params: {
    size: [0.6, 1.3],     // plume length, against the body
    spread: [3.2, 6.2],   // how wide the threads fan, radians round the tip
    density: [0.7, 1.3],
    glow: [0, 1]          // 0 pale and soft, 1 lit threads
  },
  why: d => d.life && ['cave', 'abyss'].includes(d.life.home) ? 'a glowing plume calls its kind in the dark' : 'a plume on the tail signals to its kind',
  grow(b, parts, d, ctx) {
    const tail = parts.tail
    if (!tail) return {}
    const p = { size: 1, spread: 5, density: 1, glow: 0.5, ...ctx.params }, L = bodyLength(parts), orn = ctx.allo?.ornament ?? 1
    const dark = ['cave', 'abyss'].includes(d.life?.home) || d.hero === 'glow'
    // a lit plume is a signal in the dark; in daylight it is a pale soft brush
    const lit = dark || (p.glow > 0.85 && d.life?.active !== 'day'), slot = lit ? 'gel' : 'strand', S = 0.3 * L * p.size * orn
    b.part('tendril', { on: tail, t: 0.95, theta: 0, spread: p.spread, count: Math.round((40 + 40 * p.size) * p.density), length: [S * 0.6, S, S * 0.6], radius: S * 0.016,
      droop: 0.12, curl: 0.6, lift: 1.3, vary: 0.65, glow: false, slot })
    b.part('tuft', { on: tail, from: 0.88, to: 1, theta: 0, spread: 3.1, length: [S * 0.3, S * 0.55], width: S * 0.035, lift: 0.9, spray: 0.85, droop: 0.05, curl: 0.4, clump: 0.3, count: Math.round(36 * p.density), slot })
    if (lit) b.socket('tuft', { on: tail, t: 1, dir: tail.dir(1) })
    return { skin: lit ? { glow: { mode: 'pulse', speed: 0.3, strength: 1.4 + p.glow } } : undefined }
  }
})
