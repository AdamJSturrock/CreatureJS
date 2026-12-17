// Legs that carry great weight: rolls of loose skin stacked round each ankle and wrist where the
// column meets the foot, and folds across the front of each knee and elbow. Distilled from the
// bellowsback; it dresses whatever load-bearing legs the body already has.

import { defineModule } from './index.js'
import { sub, norm, cross, scale, add, mad, lerp, clamp, len, perp } from '../../core/math.js'
import { ruck } from '../../clades/kit/shape.js'

// points round a leg's axis at one place: [path, outward directions], arc from a to b radians, 0 towards ref
function round(at, axis, r, a, b, n = 9, ref = [0, 0, 1]) {
  const z = perp(ref, axis), x = norm(cross(axis, z))
  const path = [], out = []
  for (let i = 0; i < n; i++) {
    const t = lerp(a, b, i / (n - 1)), d = add(scale(z, Math.cos(t)), scale(x, Math.sin(t)))
    path.push(mad(at, d, r * 0.4)); out.push(d)
  }
  return [path, out]
}

export default defineModule({
  id: 'pillar-feet',
  slot: 'foot',
  tags: ['heavy', 'giant'],
  fits(d) {
    if (d.domain === 'sea' || d.domain === 'air') return 0
    const types = (d.limbs ?? []).map(l => l.type)
    if (types.includes('pillar')) return 1
    if (types.some(t => ['arched', 'stilt', 'hopper'].includes(t))) return 0
    return d.size > 4 && d.legs >= 4 ? 0.6 : d.pace === 'heavy' ? 0.5 : 0
  },
  params: { rings: { int: [3, 5] }, roll: [0.8, 1.3], knees: { int: [1, 3] } },
  why: 'loose rolls of skin let its pillar legs bend under the weight',
  grow(b, parts, d, ctx) {
    const { rings, roll, knees } = ctx.params
    for (const l of parts.limbs ?? []) {
      const c = l.chain ?? l
      if (!c?.points || c.role !== 'leg' || c.build !== 'field' || c.points.length < 3) continue
      const P = c.points, n = P.length - 1, ankle = P[n - 1]
      // the column just above the foot: rolls stacked from the ankle upward
      const axis = norm(sub(P[Math.max(0, n - 2)], ankle))
      const tA = (n - 1) / n, rA = c.radiusAt(tA) * Math.max(c.widthAt(tA), c.heightAt(tA))
      const r = Math.max(0.22 * rA * roll, 0.016), step = Math.max(r * 2.2, 0.034)
      for (let i = 0; i < rings; i++) {
        const at = mad(ankle, axis, step * (i - 0.3)), rr = rA * (1 - i * 0.04)
        const [path, out] = round(at, axis, rr, -2.4 + i * 0.1, 2.4 - i * 0.1)
        ruck(b, c, [c], path, out, { r: r * (1 - i * 0.12), hang: scale(axis, -1), depth: 0.8 })
      }
      // folds across the front of the knee or elbow, the inside of the bend
      // the inside of the bend is where up and down meet; a straight column folds at the front
      const knee = P[1], up = norm(sub(P[0], knee)), down = norm(sub(P[2], knee)), inside = add(up, down)
      const front = len(inside) > 0.15 ? norm(inside) : [0, 0, 1]
      const tK = 1 / n, rK = c.radiusAt(tK) * Math.max(c.widthAt(tK), c.heightAt(tK))
      for (let i = 0; i < knees; i++) {
        const at = mad(knee, down, (i - (knees - 1) / 2) * Math.max(rK * 0.35, 0.025))
        const [path, out] = round(at, down, rK, -1.1, 1.1, 5, front)
        ruck(b, c, [c], path, out, { r: clamp(0.16 * rK, 0.014, 0.045), hang: down, depth: 0.8 })
      }
    }
    return {}
  }
})
