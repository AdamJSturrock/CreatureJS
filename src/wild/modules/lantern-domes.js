// Lantern domes: a row of bladders of thin skin along the back, lit from inside and ribbed with
// hide, each rising out of a crater, the tallest over the shoulders. They sound and glow when the
// animal calls. Distilled from the bellowsback. The light is painted from a 'glow' region carved
// into the dome's own skin, so it never looks stuck on, and works on any spine.

import { defineModule } from './index.js'
import { add, scale, mad, norm, cross, lerp, clamp, qLook, sampleList } from '../../core/math.js'
import { skinHit } from '../../clades/kit/shape.js'

export default defineModule({
  id: 'lantern-domes',
  slot: 'crest',
  tags: ['glow', 'giant', 'call'],
  fits(d) {
    if (['radial', 'bell', 'segmented', 'octopod', 'serpent', 'flier', 'swimmer'].includes(d.plan) || d.domain === 'sea') return 0
    if ((d.limbs ?? []).some(l => l.type === 'arched')) return 0
    const big = d.size > 6 ? 0.35 : d.size > 2.5 ? 0.1 : 0
    return clamp(big + (d.hero === 'glow' ? 0.6 : d.hero === 'crest' ? 0.35 : 0) + (d.life?.active === 'night' || d.life?.active === 'always' ? 0.15 : 0))
  },
  params: { count: { int: [2, 6] }, size: [0.75, 1.3], ribs: { int: [10, 16] }, lean: [-0.1, 0.15] },
  why: 'domes of thin skin along its back light up and boom when it calls',
  grow(b, parts, d, ctx) {
    const sp = parts.body?.spine
    if (!sp?.points) return {}
    const { count, size, ribs, lean } = ctx.params, L = parts.body.L ?? 1, rng = ctx.rng('domes')
    const prof = [0.5, 0.68, 1, 0.6], kRow = (count > 4 ? 4 / count : 1) ** 0.5
    for (let i = 0; i < count; i++) {
      const f = count > 1 ? i / (count - 1) : 0.66, t = lerp(0.4, 0.88, f), c = sp.frame(t)
      const h = 0.13 * L * size * kRow * (count > 1 ? sampleList(prof, f) : 1), r = h * 0.55
      const top = skinHit(b, [sp], mad(c.pos, c.up, -sp.radiusAt(t) * 0.3), [0, 1, 0], L)
      const dir = norm([(rng.next() - 0.5) * 0.08, 1, lean - f * 0.12])
      const x0 = norm(cross(dir, [0, 0, 1])), y0 = cross(x0, dir), up = qLook(norm(cross(x0, dir)), dir)
      // the crater: a mound of hide with a smooth rim round the foot of the dome
      b.mass({ on: sp, at: mad(top, [0, 1, 0], -r * 0.15), r: [r * 1.2, r * 0.32, r * 1.2], blend: r * 0.35 })
      for (let k = 0; k < 14; k++) {
        const a = k / 14 * Math.PI * 2, out = add(scale(x0, Math.cos(a)), scale(y0, Math.sin(a)))
        b.mass({ on: sp, at: mad(mad(top, out, r * 1.02), dir, h * 0.06), r: [r * 0.24, r * 0.16, r * 0.24], rot: qLook(cross(out, dir), dir), blend: r * 0.14 })
      }
      // the bladder: flesh rising out of the crater, tagged 'glow' by shallow grooves in its skin
      b.mass({ on: sp, at: mad(top, dir, h * 0.36), r: [r * 0.95, h * 0.66, r * 0.95], rot: up, blend: r * 0.18 })
      b.mass({ on: sp, at: mad(top, dir, h * 0.12), r: [r, h * 0.3, r], rot: up, blend: r * 0.2 })
      // the grooves are wide and shallow so the tag survives coarse meshes
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2, out = add(scale(x0, Math.cos(a)), scale(y0, Math.sin(a)))
        b.carve({ on: sp, shape: 'crease', at: mad(mad(top, dir, h * 0.35), out, r * 0.82), to: mad(mad(top, dir, h * 0.9), out, r * 0.35), r: r * 0.16, depth: r * 0.012, region: 'glow' })
      }
      // ribs of hide from the crater to the crown; the light shows between them
      for (let k = 0; k < ribs; k++) {
        const a = (k + 0.25) / ribs * Math.PI * 2 + (rng.next() - 0.5) * 0.08, out = add(scale(x0, Math.cos(a)), scale(y0, Math.sin(a)))
        b.part('horn', { on: sp, at: mad(mad(top, out, r * 0.98), dir, h * 0.04), dir: norm(mad(dir, out, 0.06)), bend: scale(out, -1), length: h * 1.12, radius: r * 0.07, blunt: 0.85, base: 0.4,
          curve: 1.35, curl: 1.15, sides: 5, rings: 10, flat: 0.8, sink: 0.4, slot: 'flesh', collar: false, dome: i })
      }
      b.focus(mad(top, dir, h * 0.5), Math.max(r, h) * 1.2, 2)
      if (i === Math.round((count - 1) * 0.66)) b.socket('core', { on: sp, at: mad(top, dir, h * 0.4), t, dir })
    }
    b.drive('pulse', { region: 'glow', rate: 0.12, depth: 0.6 })
    return {}
  }
})
