// An eel-fish: a long, laterally flattened body in a slow S, a continuous ribbon of dorsal fin from
// the nape to the tail tip and an anal fin under the back half, small pectoral fans behind gill slits,
// and a deep head with a downturned toothed gape, small high eyes under a brow and tubular nostrils.
// Grows 'swimmer' designs of the eel form, from a reef eel to an oarfish.
//
// The fins follow the hydrofoil rule from the abyssarch: a thick root that thins to a scalloped,
// light-catching edge; the head is a face first: brow over the eye, a mouth line that falls at the back.

import { defineModule } from './index.js'
import { qLook, mad, add, sub, dot, norm, lerp, clamp } from '../../core/math.js'
import { headFrame, cameraEye } from '../../clades/kit/head.js'
import { skinHit } from '../../clades/kit/shape.js'
import { glowBead } from './deep.js'

export default defineModule({
  id: 'eelfish', slot: 'whole', tags: ['sea', 'swimmer', 'eel', 'fish'],
  fits: d => d.plan === 'swimmer' && d.body?.form === 'eel' ? 1 : 0,
  params: {
    wave: [0.4, 1],
    fin: [0.6, 1.4],
    snout: [0.8, 1.3],
    crest: { int: [0, 8] }
  },
  why: d => d.diet === 'filter' ? 'a ribbon of fin along its whole length lets it hang and drift through the water column' : 'a long flattened body slips into crevices and strikes from them',

  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g, Bd = d.body ?? {}, rng = ctx.rng('eelfish')
    const G = clamp(Bd.girth ?? 0.7, 0.5, 0.9) * g('body.bulk'), R = 0.06 * G, Y = 0.3, wv = p.wave * clamp(Bd.length ?? 1, 0.9, 1.3)
    const toothed = d.diet === 'meat' || d.diet === 'omni', dark = d.life?.home === 'abyss' || d.life?.home === 'cave'

    // ---- body: a slow S in the horizontal plane, deepest behind the head, flattened side to side
    const zs = [-0.42, -0.24, -0.06, 0.12, 0.28], xs = [0.04, -0.035, 0.035, -0.02, 0].map(x => x * wv)
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 6, points: zs.map((z, i) => [xs[i], Y, z]), radius: [0.86, 0.95, 1, 1, 0.95].map(k => k * R),
      width: 0.62, height: 1.35, square: 0.05, limits: [{ max: 0.3, twist: 0.05 }] })
    const TL = 0.62 * clamp(d.tail?.length ?? 0.8, 0.5, 1.2) * g('tail.length'), z0 = zs[0]
    const tp = [[xs[0], Y, z0], [-0.05 * wv, Y, z0 - TL * 0.3], [0.04 * wv, Y + 0.005, z0 - TL * 0.62], [0.01 * wv, Y + 0.01, z0 - TL]]
    const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: tp, radius: [0.86, 0.66, 0.42, 0.12].map(k => k * R), width: 0.55, height: 1.4, blend: R * 0.5, limits: [{ max: 0.45, twist: 0.1 }] })

    // ---- head: deep, with a brow, a falling gape and teeth for a hunter
    const HL = 0.17 * g('head.size') * p.snout, fr = headFrame(spine, { length: HL, pitch: 0.04, origin: spine.point(1) }), P = (x, y, z) => fr.P(x, y, z)
    const head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, joints: 1, points: [P(0, 0.02, 0), P(0, 0.04, 0.35), P(0, 0, 0.7), P(0, -0.05, 0.98)],
      radius: [1.02, 1.0, 0.78, 0.38].map(r => r * R), width: [0.68, 0.68, 0.7, 0.72], height: [1.35, 1.25, 1.1, 0.9], square: 0.12, blend: R * 0.6, style: { forms: false }, limits: [{ max: 0.3, twist: 0.05 }] })
    const open = 0.06, hinge = [-0.12, 0.25]
    const swing = (x, y, z) => { const dy = y - hinge[0], dz = z - hinge[1], c = Math.cos(open), s = Math.sin(open); return P(x, hinge[0] + dy * c - dz * s, hinge[1] + dy * s + dz * c) }
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.25, joints: 1, points: [swing(0, hinge[0], hinge[1]), swing(0, -0.17, 0.6), swing(0, -0.12, 0.96)],
      radius: [0.62, 0.46, 0.25].map(r => r * R), width: [1.05, 0.9, 0.8], height: [0.75, 0.62, 0.6], blend: 0.02 * HL, style: { open, forms: false }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.7 }] })
    b.rest(jaw.base, [-open, 0, 0])
    const k = R * 0.33
    b.pair(s => {
      // the gape falls towards the back, under a soft upper lip
      b.carve({ on: head, all: true, shape: 'crease', at: P(s * 0.15 * k / HL, -0.07, 0.96), to: P(s * 0.22 * k / HL, -0.13, 0.3), r: 0.012 * HL, depth: 0.025 * HL })
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.17 * k / HL, -0.06, 0.92), to: P(s * 0.23 * k / HL, -0.1, 0.35), r: [0.035 * HL, 0.04 * HL], blend: 0.03 * HL })
      // tubular nostrils at the snout, and gill slits behind the head
      b.part('horn', { on: head, at: P(s * 0.08 * k / HL, 0.02, 0.93), dir: fr.V(s * 0.3, 0.6, 1), length: 0.06 * HL, radius: 0.018 * HL, blunt: 0.8, curve: 0.2, ridge: 0, base: 0.2, sides: 6, rings: 3, sink: 0.4, slot: 'flesh', collar: false })
      for (let i = 0; i < 3; i++) b.carve({ on: spine, shape: 'crease', at: [s * R * 0.58, Y + R * (0.5 - i * 0.1), 0.25 - i * 0.012], to: [s * R * 0.6, Y - R * (0.4 + i * 0.1), 0.24 - i * 0.012], r: R * 0.06, depth: R * 0.05, region: 'gill' })
      if (toothed) for (let i = 0; i < 6; i++) {
        const z = lerp(0.9, 0.42, i / 5)
        b.part('tooth', { on: head, at: P(s * 0.14 * k / HL, -0.085 - 0.06 * (0.9 - z), z), dir: fr.V(s * 0.1, -1, 0.2), length: (i === 1 ? 0.09 : 0.05) * HL, radius: 0.016 * HL, sharp: 1.4, curve: 0.4, bend: fr.V(0, 0, -1), sink: 0.45, sides: 5, rings: 3 })
      }
    })
    // eyes: small and high, under a brow, looking forward and out
    const local = q => { const v = sub(q, fr.O); return [dot(v, fr.S) / HL, dot(v, fr.U) / HL, dot(v, fr.F) / HL] }
    const e = local(skinHit(b, [head], P(0.05, 0.08, 0.62), fr.V(1, 0.35, 0), HL))
    const ER = (dark ? 0.06 : 0.075) * clamp(((ctx.allo?.eye ?? 1) / 0.6) ** 0.35, 0.7, 1.4)
    const c = { b, P, V: fr.V, L: HL, head, temper: toothed ? 'menacing' : 'wary', recess: false, brow: 1.1, cheek: 0.6, size: ctx.size }
    b.pair((s, n) => {
      const ee = cameraEye(c, s, n, [Math.abs(e[0]) - ER * 0.4, e[1], e[2]], [0.75, 0.15, 0.6], ER, toothed ? 'round' : 'round', true)
      b.carve({ on: head, all: true, at: mad(ee.at, ee.dir, 0.3 * ee.radius), r: ee.radius * 1.05, rot: qLook(ee.dir), region: 'socket', blend: ee.radius * 0.25 })
    })

    // ---- fins: a continuous dorsal ribbon, an anal fin under the back half, pectoral fans
    const F = p.fin * clamp(Bd.fins ?? 1, 0.7, 1.3), crestHero = d.hero === 'crest' || d.hero === 'frill' || d.hero === 'sail'
    b.part('fin', { on: spine, from: crestHero ? 0.96 : 0.8, to: 0, theta: 0, height: [0.6, 0.9, 1, 1].map(h => h * R * 1.6 * F), lean: 0.25, rays: 26, scallop: 0.08, pleats: 0, thickness: 0.004, rows: 32 })
    b.part('fin', { on: tail, from: 0, to: 0.98, theta: 0, height: [1, 1, 0.9, 0.5].map(h => h * R * 1.6 * F), lean: 0.25, rays: 22, scallop: 0.08, pleats: 0, thickness: 0.004, rows: 28 })
    b.part('fin', { on: tail, from: 0, to: 0.98, theta: Math.PI, height: [0.9, 1, 0.9, 0.5].map(h => h * R * 1.3 * F), lean: 0.25, rays: 20, scallop: 0.08, pleats: 0, thickness: 0.004, rows: 26 })
    b.pair(s => b.part('fan', { on: spine, at: [s * R * 0.62, Y - R * 0.2, 0.22], dir: [s * 0.8, -0.15, -0.6], length: R * 1.6 * F, spread: 0.9, rays: 7, scallop: 0.12, cup: 0.15 }))
    if (crestHero) {
      // an oarfish crest: long red rays rising from the nape, each ending in a small flag
      const n = Math.max(4, p.crest)
      for (let i = 0; i < n; i++) b.part('spine', { on: head, t: 0.12 - i * 0.012, theta: 0, length: R * lerp(4.5, 2, i / n), radius: R * 0.06, lean: -0.55 - i * 0.05, curve: 0.3, flat: 0.5, sides: 4, rings: 6, slot: 'membrane', collar: false })
    }
    if (d.hero === 'spines') for (let i = 0; i < 12; i++) b.part('spine', { on: spine, t: 0.92 - i * 0.075, theta: 0, length: R * 1.4, radius: R * 0.09, lean: -0.7, curve: 0.2, flat: 0.5, sides: 4, rings: 4, collar: false })
    if (dark || d.hero === 'glow') glowBead(b, tail, tp[3], [0, 0, -1], R * 0.18)

    b.drive('undulate', { plane: 'side', from: 0.05, amplitude: 0.1 })
    b.socket('mouth', { on: jaw, t: 1, dir: fr.F })
    b.socket('eyes', { on: head, t: 0.6, dir: fr.F })
    b.socket('core', { on: spine, t: 0.5 })
    void add; void norm; void rng
    const glowy = d.skin?.scheme === 'abyss' || d.skin?.scheme === 'fungal', small = d.size < 1.2, asked = d.skin?.pattern
    const second = glowy ? { kind: 'marbling', coverage: 0.35, keep: true, strength: 0.45 }
      : ['spots', 'rosettes', 'reticulated', 'marbling', 'bands'].includes(asked) && (small || asked !== 'bands') ? { kind: asked, coverage: 0.4, size: 0.7, strength: small ? 0.7 : 0.45 }
      : { kind: 'speckle', coverage: 0.45, size: 0.5, strength: 0.45 }
    return {
      body: { spine, L: 1 }, head, jaw, tail, limbs: [], end: { ground: false }, ornaments: 'own',
      skin: { scheme: d.skin?.scheme === 'warning' && !small ? 'reef' : d.skin?.scheme, patterns: [{ kind: 'bellyLine', coverage: 0.4 }, second], gelGlow: 0.95, gelTint: 0.9 }
    }
  }
})
