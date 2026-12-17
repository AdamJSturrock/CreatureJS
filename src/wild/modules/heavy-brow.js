// The face of an old giant: a heavy shelf of brow over each small eye, a bag beneath it, creases
// fanning back from the corner, and the cheek sagging into a jowl. Distilled from the bellowsback's
// visor. It finds the eyes the head already has, so it dresses any skull with camera eyes.

import { defineModule } from './index.js'
import { hollow } from '../../clades/kit/shape.js'
import { sub, norm, cross, scale, add, mad, perp, clamp, lerp, qLook, len } from '../../core/math.js'

export default defineModule({
  id: 'heavy-brow',
  slot: 'head',
  tags: ['giant', 'old'],
  fits(d) {
    if (['radial', 'bell', 'segmented', 'octopod', 'swimmer'].includes(d.plan) || d.head?.family === 'insect' || d.head?.family === 'turret') return 0
    return clamp((d.size > 6 ? 0.75 : d.size > 3 ? 0.35 : 0) + (d.pace === 'heavy' ? 0.25 : 0))
  },
  params: { brow: [0.8, 1.3], jowls: [0.4, 1.2], creases: { int: [2, 4] } },
  why: 'a heavy brow shades eyes that have seen many winters',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head?.points) return {}
    const { brow, jowls, creases } = ctx.params
    const hr = head.radiusAt(0.5) * Math.max(head.widthAt(0.5), head.heightAt(0.5))
    const eyes = b.chains.filter(c => c.role === 'eye' && c.parent === head.id)
    const sides = new Set()
    for (const e of eyes) {
      const C = b.joints[e.base].pos, gaze = norm(sub(e.points[1], e.points[0]))
      const part = b.parts.find(p => p.kind === 'eye' && p.joint === e.base), R = part?.radius ?? hr * 0.12
      const s = Math.sign(C[0]) || 1, up = perp([0, 1, 0], gaze), out = norm(scale(cross(up, gaze), -s))
      const out2 = out[0] * s > 0 ? out : scale(out, -1)
      // the ridge over each eye: thick enough to read at a distance whatever the eye's size
      const t = Math.max(R * 0.8, hr * 0.17) * brow
      const inner = mad(mad(mad(C, up, R + t * 0.7), gaze, R * 0.5), out2, -R * 0.9), outer = mad(mad(mad(C, up, R * 0.9 + t * 0.5), gaze, -R * 0.3), out2, R * 1.2)
      b.mass({ on: head, shape: 'capsule', at: inner, to: outer, r: [t, t * 0.8], blend: t * 0.6 })
      // a dark wrinkled socket round the small eye, so the eye is found at once from far away
      hollow(b, head, [head], C, gaze, { r: [R * 1.9, R * 1.3, R * 1.5], depth: R * 0.35, along: up, region: 'socket' })
      // a bag under the eye and creases fanning back from its corner
      b.mass({ on: head, shape: 'capsule', at: mad(mad(C, up, -R * 1.25), out2, -R * 0.5), to: mad(mad(C, up, -R * 1.15), out2, R * 0.9), r: Math.max(R * 0.4, hr * 0.06), blend: R * 0.4 })
      const w = Math.max(R * 0.22, 0.01)
      for (let i = 0; i < creases; i++) {
        const a = lerp(0.7, -0.9, creases > 1 ? i / (creases - 1) : 0.5)
        b.carve({ on: head, shape: 'crease', at: mad(mad(C, out2, R * 1.35), up, R * a), to: mad(mad(mad(C, out2, R * 1.3), up, R * a * 1.6), gaze, -R * (2.2 + i * 0.3)), r: w, depth: w * 0.7 })
      }
      if (!sides.has(s)) {
        sides.add(s)
        // the cheek sags into a jowl below and behind the eye
        const f = head.frame(0.45), at = mad(mad(f.pos, f.up, -hr * 0.6), f.side, s * hr * 0.7)
        b.mass({ on: head, at, r: [hr * 0.36 * jowls, hr * 0.5 * jowls, hr * 0.55], blend: hr * 0.25 })
      }
    }
    // one shelf of bone across the forehead joining the two ridges, so the eyes sit in its shadow
    if (eyes.length >= 2) {
      const [a, c] = eyes.slice(0, 2).map(e => b.joints[e.base].pos), mid = scale(add(a, c), 0.5), f = head.frame(0.6)
      const span = len(sub(a, c)) / 2, F = norm(f.dir)
      b.mass({ on: head, shape: 'box', at: mad(mad(mid, f.up, hr * 0.42), F, hr * 0.12), r: [span + hr * 0.3, hr * 0.13 * brow, hr * 0.38], rot: qLook(F, f.up), round: hr * 0.11, blend: hr * 0.12 })
      b.carve({ on: head, shape: 'crease', at: mad(mad(mad(mid, f.up, hr * 0.26), F, hr * 0.45), f.side, span + hr * 0.2), to: mad(mad(mad(mid, f.up, hr * 0.26), F, hr * 0.45), f.side, -span - hr * 0.2), r: hr * 0.06, depth: hr * 0.04 })
    }
    return {}
  }
})
