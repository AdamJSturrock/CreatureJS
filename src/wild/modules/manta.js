// A ray: a thick muscular disc that thins to broad wings, each wing a rounded leading edge on a
// swept spar with a blade trailing to the tail root; rolled head lobes beside a wide mouth for a
// filter feeder, a rounded snout with eyes on top for a hunter; gill slits underneath, a whip tail,
// a sting for one that defends itself. Grows 'swimmer' designs of the ray form, at any size.
//
// The wing follows the hydrofoil rule from the abyssarch flippers: thick where it carries load, a
// thin blade where it only shapes the flow, never a plank of even thickness.

import { defineModule } from './index.js'
import { qEuler, qLook, mad, add, sub, norm, lerp, clamp, dot } from '../../core/math.js'
import { headFrame, cameraEye } from '../../clades/kit/head.js'
import { skinHit } from '../../clades/kit/shape.js'
import { glowBead, tuneRoles } from './deep.js'

export default defineModule({
  id: 'manta', slot: 'whole', tags: ['sea', 'swimmer', 'ray', 'filter'],
  fits: d => d.plan === 'swimmer' && d.body?.form === 'ray' ? 1 : 0,
  params: {
    sweep: [0.15, 0.45],
    disc: [0.8, 1.2],
    lobes: [0.6, 1.3],
    tail: [0.8, 1.6]
  },
  why: d => d.diet === 'filter' ? 'it flies through the water on broad wings, its head lobes funnelling food into a wide mouth' : 'it lies flat on the floor and flies off on its wings when it must',

  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g, Bd = d.body ?? {}, rng = ctx.rng('manta')
    const filter = d.diet === 'filter' || d.diet === 'plant', span = clamp(Bd.span ?? 1.4, 1.1, 1.8), G = clamp((Bd.girth ?? 0.6) / 0.6, 0.8, 1.2) * g('body.bulk') * p.disc
    const Y = 0.25, sting = d.diet === 'meat' || d.life?.defend === 'spines'

    // ---- the disc: a broad, low trunk, highest over the spine, tapering to the tail root
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [[0, Y, -0.3], [0, Y + 0.012, -0.1], [0, Y + 0.018, 0.1], [0, Y + 0.008, 0.28]],
      radius: [0.05, 0.085, 0.09, 0.07].map(r => r * G), width: [1.4, 1.9, 2.1, 2], height: [0.75, 0.62, 0.58, 0.55], square: 0.12, limits: [{ max: 0.12, twist: 0.08 }] })
    b.mass({ on: spine, at: [0, Y, -0.02], r: [0.2 * G, 0.06 * G, 0.3], blend: 0.05 })
    // the shoulders where the wings' muscle sits, and a keel of spine down the middle
    b.pair(s => b.mass({ on: spine, at: [s * 0.13 * G, Y + 0.012, 0.06], r: [0.09, 0.04 * G, 0.2], rot: qEuler(0, s * 0.25, 0), blend: 0.04 }))
    b.mass({ on: spine, shape: 'capsule', at: [0, Y + 0.05 * G, 0.18], to: [0, Y + 0.045 * G, -0.26], r: [0.018, 0.012], blend: 0.03 })

    // ---- head: rolled lobes and a wide terminal mouth, or a rounded snout
    const HL = 0.22, fr = headFrame(spine, { length: HL, pitch: 0.02, origin: spine.point(1) }), P = (x, y, z) => fr.P(x, y, z)
    const head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, joints: 1, points: [P(0, 0, 0), P(0, -0.02, 0.5), P(0, -0.04, 0.85)],
      radius: [0.3, 0.26, 0.18].map(r => r * HL * G), width: [2.4, 2.6, filter ? 3.1 : 2.2], height: [0.7, 0.62, 0.5], square: 0.2, blend: 0.05, style: { forms: false }, limits: [{ max: 0.2, twist: 0.05 }] })
    if (filter) {
      // the mouth: a wide dark slot across the front, its lips a rim
      b.carve({ on: head, all: true, shape: 'crease', at: P(0.28 * G, -0.07, 0.82), to: P(-0.28 * G, -0.07, 0.82), r: 0.03 * HL, depth: 0.08 * HL, region: 'mouth' })
      // cephalic lobes: rolled forward horns on either side of the mouth
      b.pair((s, n) => {
        const base = P(s * 0.62 * G, -0.02, 0.62), tip = P(s * 0.55 * G, -0.12, 0.62 + 0.55 * p.lobes)
        b.chain({ name: 'lobe' + n, role: 'frill', on: head, at: 0.7, joints: 1, points: [base, mix3(base, tip, 0.5), tip], radius: [0.07 * HL, 0.06 * HL, 0.03 * HL], width: [0.7, 0.6, 0.6], height: [1.4, 1.5, 1.4], blend: 0.03, style: { forms: false }, limits: [{ max: 0.6 }] })
      })
    }
    // eyes: on the sides of the head in a flier, on top in a bottom-dweller
    const local = q => { const v = sub(q, fr.O); return [dot(v, fr.S) / HL, dot(v, fr.U) / HL, dot(v, fr.F) / HL] }
    const eyeDir = filter ? [1, 0.1, 0.25] : [0.45, 1, 0.25], hit = skinHit(b, [head, spine], P(0.2, 0, 0.5), fr.V(eyeDir[0], eyeDir[1], 0), HL), e = local(hit)
    const c = { b, P, V: fr.V, L: HL, head, temper: { cover: 0.28, lower: 0.85, tilt: 0, arch: 0.8, brow: 1 }, recess: false, brow: 0.7, cheek: 0.4, size: ctx.size }
    const ER = 0.07 * clamp(((ctx.allo?.eye ?? 1) / 0.6) ** 0.35, 0.7, 1.4)
    b.pair((s, n) => {
      const ee = cameraEye(c, s, n, [Math.abs(e[0]) - ER * 0.4, e[1] - (filter ? 0 : ER * 0.4), e[2]], [eyeDir[0], eyeDir[1], eyeDir[2]], ER, 'round', true)
      b.carve({ on: head, all: true, at: mad(ee.at, ee.dir, 0.3 * ee.radius), r: ee.radius * 1.05, rot: qLook(ee.dir), region: 'socket', blend: ee.radius * 0.25 })
      // a ridge over the eye, and the spiracle behind it in a bottom-dweller
      b.mass({ on: head, shape: 'capsule', at: mad(ee.at, fr.V(0, 1, 0.6), ee.radius * 1.2), to: mad(ee.at, fr.V(0, 1, -0.8), ee.radius * 1.2), r: [ee.radius * 0.6, ee.radius * 0.4], blend: ee.radius * 0.5 })
      if (!filter) b.carve({ on: head, at: mad(ee.at, fr.V(s * 0.2, 0.3, -1), ee.radius * 2.4), r: [ee.radius * 0.5, ee.radius * 0.3, ee.radius * 0.7], region: 'nostril', blend: ee.radius * 0.2 })
    })
    // gill slits underneath, five a side
    b.pair(s => { for (let i = 0; i < 5; i++) { const z = 0.16 - i * 0.04, x = s * (0.1 + i * 0.004) * G; b.carve({ on: spine, shape: 'crease', at: [x, Y - 0.03, z], to: [x + s * 0.05 * G, Y - 0.028, z - 0.012], r: 0.008, depth: 0.008, region: 'gill' }) } })

    // ---- wings: a thick leading edge swept back from the head, a blade trailing to the tail root
    const SW = p.sweep, wings = b.pair((s, n) => {
      const r0 = [s * 0.12 * G, Y + 0.01, 0.2], tip = [s * 0.62 * span, Y + 0.06, -0.12 - SW * 0.5]
      const pts = [r0, [s * 0.26 * span, Y + 0.012, 0.22 - SW * 0.05], [s * 0.42 * span, Y + 0.03, 0.12 - SW * 0.22], [s * 0.54 * span, Y + 0.05, -0.0 - SW * 0.38], tip]
      const wing = b.chain({ name: 'fore' + n, role: 'fin', on: spine, at: 0.75, build: 'sweep', joints: 4, points: pts,
        radius: [0.05, 0.04, 0.03, 0.018, 0.006].map(r => r * G), width: 1.6, height: 0.45, up: [0, 1, 0], style: { sides: 10 }, limits: [{ max: 0.9, twist: 0.4 }] })
      // the trailing edge: a bone from the tail root out to the tip, and the wing a sheet between the two,
      // so the planform is a true diamond on both sides
      const trail = b.chain({ name: 'trail' + n, role: 'fin', on: spine, at: 0.1, build: 'bones', joints: 2,
        points: [[s * 0.1 * G, Y, -0.26], [s * 0.36 * span, Y + 0.03, -0.24 - SW * 0.3], tip], limits: [{ max: 0.6 }] })
      b.part('membrane', { on: spine, edges: [{ chain: wing.id }, { chain: trail.id }], rows: 12, cols: 8, scallop: 0.02, billow: 0.04, veins: 6, vein: 1.2, thickness: 0.012 })
      return wing
    })

    // ---- tail: a long whip, a sting for a hunter or a defender
    const TL = 0.75 * p.tail * g('tail.length'), z0 = -0.3
    const tp = [[0, Y, z0], [0, Y + 0.004, z0 - TL * 0.3], [0.01, Y + 0.006, z0 - TL * 0.62], [0, Y + 0.01, z0 - TL]]
    const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, build: 'sweep', joints: 8, points: tp, radius: [0.03 * G, 0.012, 0.006, 0.0025], width: 1.2, height: 0.9, style: { sides: 6, ignoreSize: true }, limits: [{ max: 0.5, twist: 0.1 }] })
    if (sting) b.part('spine', { on: tail, t: 0.25, theta: 0, length: 0.07, radius: 0.008, lean: -1.3, curve: 0.1, flat: 0.4, sides: 5, rings: 4, collar: { width: 0.8, height: 0.3 } })
    else if (d.hero === 'glow' || d.life?.home === 'abyss') glowBead(b, tail, tp[3], [0, 0, -1], 0.008)
    // a thorny back for a ray that defends itself with spines
    if (d.hero === 'spines' || d.life?.defend === 'spines') for (let i = 0; i < 9; i++) b.part('spike', { on: spine, t: 0.9 - i * 0.1, theta: 0, length: 0.03 - i * 0.002, radius: 0.012, lean: -0.6, sides: 6, rings: 3 })
    // small pelvic fins either side of the tail root
    b.pair(s => b.part('fan', { on: spine, at: [s * 0.07 * G, Y - 0.01, -0.27], dir: [s * 0.5, -0.1, -1], length: 0.08, spread: 0.7, rays: 5, scallop: 0.1, cup: 0.05 }))

    b.drive('ray', { chains: wings.map(w => w.name) })
    b.socket('mouth', { on: head, t: 1, dir: fr.F })
    b.socket('eyes', { on: head, t: 0.5, dir: fr.F })
    b.socket('core', { on: spine, t: 0.5 })
    if (sting) b.socket('sting', { on: tail, t: 0.25, dir: [0, 0, -1] })
    void lerp; void add; void norm; void rng
    const glowy = d.skin?.scheme === 'abyss' || d.skin?.scheme === 'fungal'
    return {
      body: { spine, L: 1 }, head, tail, limbs: wings.map(chain => ({ chain, job: 'swim' })), end: { ground: false }, ornaments: 'own',
      skin: { patterns: [{ kind: 'bellyLine', coverage: 0.55 }, glowy ? { kind: 'marbling', coverage: 0.3, keep: true, strength: 0.4 } : { kind: d.skin?.pattern === 'spots' || d.skin?.pattern === 'rosettes' ? 'spots' : 'speckle', coverage: 0.4, size: 0.6, strength: 0.5 }], gelGlow: 0.95, gelTint: 0.9,
        // the wings are the body's own skin, a shade lighter so the light through them reads
        palette: tuneRoles(d, ctx.genome?.seed ?? 1, { membrane: ['dorsal', 0.04], inner: ['dorsal', -0.06] }) }
    }
  }
})

const mix3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
