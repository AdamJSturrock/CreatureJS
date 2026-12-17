// A feeding veil: a fringe of fine filaments hanging from a pouch under the jaw, drooping, waving and
// tapering to nothing, each with a lit bead that lures small prey into it. Distilled from the
// stiltweaver's beard. It hangs about as far as the animal stands tall, so it works at any size.

import { defineModule } from './index.js'
import { clamp, mad } from '../../core/math.js'

export default defineModule({
  id: 'tendril-veil',
  slot: 'organ',
  tags: ['glow', 'stilt', 'filter'],
  fits(d) {
    if (['radial', 'bell', 'segmented', 'octopod', 'swimmer', 'flier'].includes(d.plan) || d.domain === 'air' || d.head?.family === 'insect') return 0
    const stilt = (d.limbs ?? []).some(l => l.type === 'stilt')
    return clamp((stilt ? 0.6 : 0) + (['filter', 'insect'].includes(d.diet) ? 0.3 : 0) + (d.hero === 'glow' ? 0.3 : 0) + (d.life?.active === 'night' || d.life?.active === 'always' ? 0.1 : 0))
  },
  params: { length: [0.45, 1], count: { int: [20, 40] }, spread: [0.9, 1.6], glow: [0.6, 1.4] },
  why: 'a veil of glowing threads under its jaw lures small animals in the dark',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head?.points) return {}
    const { length, count, spread, glow } = ctx.params
    const hr = head.radiusAt(0.5) * Math.max(head.widthAt(0.5), head.heightAt(0.5))
    // as long as the animal is tall above its chin, but never so long it drags
    const f = head.frame(0.6), chin = f.pos[1] - hr * 0.6
    const hang = Math.max(hr * 2, Math.min(chin * 0.85, (parts.body?.L ?? 1) * 1.1)) * length
    b.mass({ on: head, at: mad(f.pos, f.up, -hr * 0.55), r: [hr * 0.45, hr * 0.4, hr * 0.6], blend: hr * 0.25 })
    b.part('tendril', { on: head, t: 0.62, theta: Math.PI, spread, count, length: [0.55, 1, 0.55].map(v => v * hang), radius: Math.max(hr * 0.02, 0.0016),
      droop: 1.4, curl: 0.35, lift: 0.6, flow: [0, -1, 0.3], vary: 0.6, glow: true, bead: 2.4, slot: 'gel', rows: 10 })
    return { skin: { gelTint: 0.85, gelGlow: 0.9 * glow } }
  }
})
