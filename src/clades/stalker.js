// Placeholder vertical slice: a six-limbed hunter. Proves the contract end to end.
import { defineClade, gene, count } from '../genome/genome.js'
import { qEuler, mix, mad } from '../core/math.js'

export default defineClade({
  id: 'stalker', name: 'Stalker', medium: 'land', measure: 'length', size: { min: 0.2, max: 12, typical: 2.6 },
  genes: {
    'body.bulk': gene(0.75, 1.35, 1), 'body.arch': gene(-0.05, 0.14, 0.04), 'neck.length': gene(0.5, 1.6, 0.9), 'legs.length': gene(0.75, 1.35, 1),
    'head.size': gene(0.8, 1.3, 1), 'snout.length': gene(0.7, 1.5, 1), 'tail.length': gene(0.6, 1.7, 1.1), 'horns.count': count(0, 4, 3), 'spines.count': count(0, 14, 9)
  },
  archetypes: [{ name: 'courser', genes: {} }, { name: 'bruiser', genes: { 'body.bulk': 1.25, 'neck.length': 0.6, 'legs.length': 0.85 } }],
  grow(b, g, { allo }) {
    const B = g('body.bulk'), A = g('body.arch'), leg = g('legs.length'), hy = 0.62 * leg
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 5, points: [[0, hy, -0.42], [0, hy + A, -0.16], [0, hy + A * 0.9, 0.12], [0, hy + 0.05, 0.4]], radius: [0.125, 0.112, 0.16, 0.165].map(r => r * B), width: [0.9, 0.82, 0.86, 0.8], height: [1.05, 0.95, 1.2, 1.28] })
    b.mass({ on: spine, at: [0, hy - 0.03, 0.24], r: [0.13 * B, 0.2 * B, 0.24], blend: 0.1 })
    const nl = 0.3 * g('neck.length')
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [[0, hy + 0.09, 0.4], [0, hy + 0.2 * g('neck.length') + 0.05, 0.4 + nl * 0.55], [0, hy + 0.3 * g('neck.length') + 0.06, 0.4 + nl]], radius: [0.13 * B, 0.085, 0.075], height: 1.15, blend: 0.14 })
    const H = g('head.size') * allo.head * 0.95, hp = neck.point(1), S = g('snout.length')
    const at = (x, y, z) => [hp[0] + x * H, hp[1] + y * H, hp[2] + z * H]
    const head = b.chain({ name: 'head', role: 'head', on: neck, at: 1, points: [at(0, 0.01, 0), at(0, 0.02, 0.14), at(0, -0.015, 0.14 + 0.19 * S)], radius: [0.085 * H, 0.075 * H, 0.036 * H], width: [1, 0.95, 0.8], height: [1, 0.85, 0.7], square: 0.3, blend: 0.05 })
    b.mass({ on: head, at: at(0, 0.05, 0.08), r: [0.07 * H, 0.05 * H, 0.1 * H] })
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.2, points: [at(0, -0.045, 0.06), at(0, -0.105, 0.17), at(0, -0.155, 0.13 + 0.16 * S)], radius: [0.05 * H, 0.04 * H, 0.022 * H], width: [1.3, 1.2, 1], height: 0.6, blend: 0.018 })
    b.rest(jaw.base, [-0.34, 0, 0])
    b.pair((s, n) => {
      const e = at(s * 0.052, 0.045, 0.135), gaze = [s * 0.8, 0.18, 0.55]
      b.mass({ on: head, at: at(s * 0.052, 0.078, 0.13), r: [0.026 * H, 0.016 * H, 0.05 * H], rot: qEuler(0.2, 0, -s * 0.3), blend: 0.02 * H })
      b.carve({ on: head, at: e, r: 0.03 * H, region: 'socket' })
      b.part('eye', { on: head, at: mad(e, gaze, -0.004 * H), dir: gaze, radius: 0.026 * H * allo.eye ** 0.5 })
      for (let i = 0; i < g('horns.count'); i++) b.part('horn', { on: head, t: 0.06 + i * 0.13, theta: s * 0.62, length: (0.26 - i * 0.06) * H * allo.ornament, radius: (0.026 - i * 0.004) * H, lean: -1.4, curve: 0.9, ridge: 0.1, ridges: 7, rings: 12 })
      for (let i = 0; i < 7; i++) { const t = 0.42 + i * 0.085; b.part('tooth', { on: head, t, theta: s * 2.35, dir: [s * 0.1, -1, 0.1], length: (i === 4 ? 0.055 : 0.026) * H, radius: 0.0075 * H, sides: 5, rings: 3 }); b.part('tooth', { on: jaw, t: 0.3 + i * 0.1, theta: s * 0.9, dir: [s * 0.15, 1, 0.2], length: 0.024 * H, radius: 0.007 * H, sides: 5, rings: 3 }) }
      const limb = (name, t, x, spread, pts, rad, order) => {
        const o = spine.point(t), points = pts.map(([y, z], i) => [s * (x + spread * i), o[1] + y * leg, o[2] + z])
        points[points.length - 1][1] = 0.03; points[points.length - 2][1] = 0.085
        const c = b.chain({ name: name + n, role: 'leg', order, on: spine, at: t, points, radius: rad.map(r => r * allo.limb), width: [0.75, 0.85, 1, 1, 1.3], height: [1.5, 1.15, 1, 1, 0.8], blend: 0.1 })
        b.foot(c, { radius: 0.03, kind: 'paw' })
        for (const k of [-1, 0, 1]) { const tip = points[points.length - 1]; b.mass({ on: c, at: [tip[0] + k * 0.03, 0.028, tip[2] + 0.018 - Math.abs(k) * 0.012], r: [0.018, 0.02, 0.04], blend: 0.014 }); b.part('claw', { on: c, at: [tip[0] + k * 0.032, 0.034, tip[2] + 0.052 - Math.abs(k) * 0.012], dir: [k * 0.2, -0.1, 1], bend: [0, -1, 0], length: 0.05, radius: 0.011, curve: 1.1, joint: c.tip }) }
        return { c, points }
      }
      const hind = limb('hind', 0.04, 0.075, 0.008, [[0.02, 0], [-0.24, 0.13], [-0.4, -0.1], [-0.55, -0.02], [-0.6, 0.05]], [0.12, 0.07, 0.034, 0.028, 0.03], 2)
      b.mass({ on: hind.c, at: mix(hind.points[0], hind.points[1], 0.45), r: [0.065, 0.15 * leg, 0.11], rot: qEuler(-0.5, 0, 0), blend: 0.08 })
      const mid = limb('mid', 0.55, 0.08, 0.01, [[-0.02, 0], [-0.24, -0.08], [-0.42, 0.06], [-0.57, 0.02], [-0.62, 0.08]], [0.085, 0.052, 0.032, 0.026, 0.028], 1)
      const fore = limb('fore', 0.9, 0.085, 0.008, [[0, 0], [-0.22, -0.1], [-0.42, 0.03], [-0.59, 0.0], [-0.65, 0.07]], [0.11, 0.06, 0.035, 0.028, 0.03], 0)
      b.mass({ on: fore.c, at: mix(fore.points[0], fore.points[1], 0.35), r: [0.05, 0.13 * leg, 0.085], rot: qEuler(0.4, 0, 0), blend: 0.07 })
      void mid
    })
    const tl = 0.75 * g('tail.length'), tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: [[0, hy + 0.02, -0.42], [0, hy + 0.05, -0.42 - tl * 0.35], [0, hy - 0.06, -0.42 - tl * 0.7], [0, hy + 0.02, -0.42 - tl]], radius: [0.085 * B, 0.045, 0.026, 0.008], blend: 0.1, style: { ignoreSize: true } })
    const n = g('spines.count')
    for (let i = 0; i < n; i++) { const f = i / Math.max(1, n - 1); b.part('spine', { on: spine, t: 1 - f * 0.95, theta: 0, length: 0.11 * Math.sin((f * 0.75 + 0.2) * Math.PI) * allo.ornament, radius: 0.016, lean: -1.1, curve: 0.5, flat: 0.45 }) }
    b.focus(at(0, 0, 0.16), 0.2 * H, 2.4)
    b.socket('mouth', { on: head, t: 1 }); b.socket('eyes', { on: head, t: 0.5 }); b.socket('saddle', { on: spine, t: 0.5, dir: [0, 1, 0] })
    void tail
  }
})
