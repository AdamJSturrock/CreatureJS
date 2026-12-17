// Gliders: a flattened body on four limbs spread wide, a sheet of skin between fore and hind limb on
// each side, a long steering tail. Shown in the glide, so it does not stand in its bind pose.
import { defineModule } from './index.js'
import { membraneSkin, flierTrunk, flierHead, flierTail, gliderSkin } from './flight.js'
import { add, lerp } from '../../core/math.js'

export default defineModule({
  id: 'glider', slot: 'whole', tags: ['flier', 'glider'],
  fits: d => d.body?.form === 'glider' ? 1 : d.plan === 'flier' && d.size < 1 ? 0.2 : 0,
  params: { spread: [1.35, 1.85], sag: [0.1, 0.28], flat: [0.65, 0.9], tail: [0.8, 1.3] },
  why: 'skin between its legs lets it glide from height',
  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g
    const body = flierTrunk(b, { length: 0.9, hip: 0.5, pitch: 0.04, bulk: g('body.bulk') * 0.78, keel: 0, flat: p.flat })
    const T = body.T, X = p.spread, limbs = []
    const limb = (at, sd, n, name, out) => {
      const r = at === 'fore' ? body.girdle(0.85, sd, 0.15) : body.girdle(0.12, sd, 0.15), z = at === 'fore' ? 1 : -1
      const pts = [r.pos, add(r.pos, [sd * 0.24 * X * T, -0.01, z * 0.06 * T]), add(r.pos, [sd * 0.46 * X * T, -0.02, z * 0.1 * T]), add(r.pos, [sd * 0.55 * X * T, -0.025, z * 0.16 * T])]
      const c = b.chain({ name: name + n, role: 'arm', on: body.spine, at: at === 'fore' ? 0.85 : 0.12, points: pts, radius: [0.05, 0.03, 0.02, 0.014].map(v => v * T), blend: 0.04 * T,
        limits: [{ max: 0.9, twist: 0.4 }, { max: 0.7 }, { max: 0.6 }] })
      for (const k of [-1, 0, 1]) b.part('claw', { on: c, at: add(pts[3], [sd * 0.012 * T, 0, z * (0.012 + 0.006 * (1 - Math.abs(k))) * T + k * 0.012 * T]), dir: [sd * 0.4, -0.5, z * 0.8], bend: [0, -1, 0], length: 0.025 * T, radius: 0.006 * T, curve: 1.1, joint: c.tip })
      limbs.push({ chain: c, at, job: 'glide' })
      return { chain: c }
    }
    const fore = b.pair((sd, n) => limb('fore', sd, n, 'fore')), hind = b.pair((sd, n) => limb('hind', sd, n, 'hind'))
    gliderSkin(b, body, fore, hind, { sag: p.sag })
    const { neck, head } = flierHead(b, body, d, g, ctx, { neck: 0.5, head: 0.85 })
    const tail = flierTail(b, body, d, g, ctx, { length: p.tail * 1.2, droop: 0.1, lift: 0.15, plane: [1, 0, 0] })
    b.drive('drift', { bob: 0.02, sway: 0.04 })
    return { body, limbs, neck, head, tail, end: { ground: false }, skin: membraneSkin(d, ctx, 'skin') }
  }
})
