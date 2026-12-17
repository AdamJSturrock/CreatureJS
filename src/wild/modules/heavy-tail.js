// A giant's tail: thick at the root where it carries the weight of the hindquarters, tapering
// steadily to a blunt end, never a whip or a stick with a ball on it. Distilled from the bellowsback.
// It reshapes the tail the body already has, whatever its type or length.

import { defineModule } from './index.js'
import { clamp } from '../../core/math.js'

export default defineModule({
  id: 'heavy-tail',
  slot: 'tail',
  tags: ['giant', 'heavy'],
  fits(d) {
    if (!d.tail || d.domain === 'sea' || d.domain === 'air' || !['quadruped', 'hexapod', 'centaur', 'biped'].includes(d.plan)) return 0
    return clamp((d.size > 6 ? 0.8 : d.size > 4 ? 0.4 : 0) + (d.pace === 'heavy' ? 0.2 : 0))
  },
  params: { root: [0.85, 1.15], taper: [0.55, 0.8], end: [0.2, 0.35] },
  why: 'a heavy tail balances the weight of its hindquarters',
  grow(b, parts, d, ctx) {
    const tail = parts.tail, body = parts.body
    if (!tail?.points || !body?.tail) return {}
    const { root, taper, end } = ctx.params, r0 = body.tail.r * 1.1 * root, n = 7, radius = []
    // a steady taper with a little more flesh carried through the first third
    for (let i = 0; i < n; i++) { const u = i / (n - 1); radius.push(r0 * (1 - (1 - end) * u ** (1 / (taper + 0.6)))) }
    tail.radius = radius
    tail.width = 1.1; tail.height = 1.05
    if (tail.build === 'sweep' && r0 > 0.03 * (body.L ?? 1)) tail.build = 'field'
    return {}
  }
})
