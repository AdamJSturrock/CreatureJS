// Curtains of loose skin: broad overlapping sheets hanging from the cheeks, across the throat and
// down the sides of the neck, each lying a little over the next with a shadowed edge. Heavy grazers
// grow them with age. Distilled from the bellowsback's jowls and dewlap; sized from the head and
// neck they hang on, so they fit any skull.

import { defineModule } from './index.js'
import { sub, norm, cross, scale, add, mad, clamp } from '../../core/math.js'
import { slab } from '../../clades/kit/shape.js'

// one sheet from top to low, its flat face looking along face; its leading edge shadowed by a crease
function drape(b, on, top, low, face, wide, thick, k) {
  const d = norm(sub(low, top)), f = norm(face), side = norm(cross(f, d))
  slab(b, on, top, low, { wide, thick, face: f, blend: thick * 0.7 })
  b.carve({ on, shape: 'crease', at: mad(mad(top, side, wide * 0.8), f, thick * 0.4), to: mad(mad(low, side, wide * 0.6), f, thick * 0.4), r: Math.max(thick * 0.5, 0.01), depth: thick * 0.35 * k })
}

export default defineModule({
  id: 'drapes',
  slot: 'organ',
  tags: ['giant', 'grazer', 'old'],
  fits(d) {
    if (!['quadruped', 'hexapod', 'centaur', 'biped'].includes(d.plan) || d.domain === 'sea' || d.domain === 'air') return 0
    if (d.head?.family === 'insect' || d.head?.family === 'turret') return 0
    const grazer = ['plant', 'filter', 'omni'].includes(d.diet)
    return clamp((d.size > 6 ? 0.6 : d.size > 3 ? 0.3 : 0) + (d.pace === 'heavy' ? 0.25 : 0) + (grazer ? 0.15 : 0))
  },
  params: { cheeks: { int: [2, 4] }, throat: { int: [0, 5] }, length: [0.7, 1.4], depth: [0.7, 1.3] },
  why: 'loose curtains of skin on its cheeks and throat shed heat and show its age',
  grow(b, parts, d, ctx) {
    const head = parts.head, neck = parts.neck
    if (!head?.points) return {}
    const { cheeks, throat, length, depth } = ctx.params, rng = ctx.rng('drapes')
    const hr = head.radiusAt(0.4) * Math.max(head.widthAt(0.4), head.heightAt(0.4))
    // cheeks: sheets from under the eye back along the jaw, the front one shortest
    b.pair(s => {
      for (let i = 0; i < cheeks; i++) {
        const t = clamp(0.62 - i * 0.16), f = head.frame(t), r = head.radiusAt(t)
        const top = mad(mad(f.pos, f.side, s * r * head.widthAt(t) * 0.8), f.up, -r * 0.15)
        const hang = hr * (0.9 + i * 0.25) * length * (1 + (rng.next() - 0.5) * 0.16)
        const low = mad(add(top, [0, -hang, 0]), f.dir, hr * 0.1)
        drape(b, head, top, low, add(scale(f.side, s), scale(f.dir, 0.4 - i * 0.25)), hr * (0.32 + i * 0.04), Math.max(hr * 0.12, 0.016), depth)
      }
    })
    // the throat: a curtain of narrower sheets across the underside of the neck
    if (neck?.points && throat > 0) {
      const nr = neck.radiusAt(0.7) * Math.max(neck.widthAt(0.7), neck.heightAt(0.7))
      for (let i = 0; i < throat; i++) {
        const u = throat > 1 ? i / (throat - 1) - 0.5 : 0, t = clamp(0.75 - Math.abs(u) * 0.3), f = neck.frame(t)
        const top = mad(mad(f.pos, f.up, -nr * 0.55), f.side, u * nr * 1.2)
        const hang = nr * (0.9 + (0.5 - Math.abs(u)) * 0.8) * length * (1 + (rng.next() - 0.5) * 0.2)
        drape(b, neck, top, add(top, [u * nr * 0.3, -hang, nr * 0.1]), add(scale(f.side, u * 1.6), [0, 0.1, 1]), nr * 0.2, Math.max(nr * 0.09, 0.016), depth)
      }
    }
    return {}
  }
})
