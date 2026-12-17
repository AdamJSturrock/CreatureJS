// Fish: the commonest shapes in the sea, grown from one body with fins. A fish is a body that bends,
// a stalk that narrows hard to the tail fin, and rayed fins that are thick at the root and thin at the
// edge: a dorsal on the back, an anal fin under the rear, pectorals behind the gill cover, pelvics
// below. The head joins the body with no neck; a gill cover line runs down behind the eye.
//
// The build follows how it swims and feeds:
//   tuna      a spindle with a sickle tail on a thin keeled stalk: sustained speed
//   puffer    a round body sculled by small fins, a beak, spines that lie flat until it swells
//   boxfish   a boxed armour of plates, a small pursed mouth, horns over the eyes
//   sunfish   a tall disc with no tail stalk, rowed by a tall dorsal and anal fin
//   flatfish  a flat oval on its side on the floor, both eyes on the upper face, a fringe of fin all round
//   seahorse  upright, a curled grasping tail, a long tube of a snout on a bent neck
//   gulper    a huge mouth on a small body that tapers to a whip

import { defineModule } from '../modules/index.js'
import { defineRecipe } from './index.js'
import { mad, add, sub, dot, lerp, clamp, qLook } from '../../core/math.js'
import { headFrame, cameraEye } from '../../clades/kit/head.js'
import { skinHit } from '../../clades/kit/shape.js'
import { glowBead } from '../modules/deep.js'

const SHAPES = ['tuna', 'puffer', 'boxfish', 'sunfish', 'flatfish', 'seahorse', 'gulper']
const PI = Math.PI

// Body profiles in builder units, the animal about 1 long. zs from the rear of the trunk to the nape,
// rad the radius profile in R, w and h the width and height of the section.
const BODY = {
  tuna: { R: 0.12, zs: [-0.3, -0.16, 0, 0.14, 0.26], rad: [0.42, 0.8, 1, 0.94, 0.78], w: 0.82, h: 1.12, head: 0.2, stalk: 0.2, tail: 0.3 },
  puffer: { R: 0.24, zs: [-0.2, -0.08, 0.04, 0.14, 0.22], rad: [0.5, 0.9, 1, 0.96, 0.82], w: 0.98, h: 0.98, head: 0.18, stalk: 0.12, tail: 0.18 },
  boxfish: { R: 0.17, zs: [-0.22, -0.1, 0.02, 0.14, 0.24], rad: [0.72, 0.98, 1, 0.98, 0.86], w: 0.95, h: 1.08, head: 0.17, stalk: 0.12, tail: 0.18, square: 0.75 },
  sunfish: { R: 0.26, zs: [-0.2, -0.1, 0, 0.1, 0.18], rad: [0.86, 1, 1, 0.94, 0.78], w: 0.4, h: 1.55, head: 0.14, stalk: 0, tail: 0 },
  flatfish: { R: 0.2, zs: [-0.26, -0.13, 0, 0.13, 0.24], rad: [0.5, 0.88, 1, 0.94, 0.7], w: 2.1, h: 0.3, head: 0.12, stalk: 0.08, tail: 0.2 },
  seahorse: { R: 0.09, zs: [0, 0, 0, 0, 0], rad: [0.7, 1, 1.08, 0.95, 0.72], w: 0.85, h: 1.15, head: 0.26, stalk: 0, tail: 0 },
  gulper: { R: 0.07, zs: [-0.28, -0.14, -0.02, 0.06, 0.12], rad: [0.5, 0.75, 0.92, 1, 1], w: 0.8, h: 1.1, head: 0.36, stalk: 0, tail: 0.5 }
}

export const fish = defineModule({
  id: 'fish', slot: 'whole', tags: ['sea', 'swimmer', 'fish'],
  // a fish wears its own fins and lights: no land ears, manes, gill plumes or crests
  excludes: ['gill-plumes', 'lures', 'leaf-ears', 'feather-mane', 'drapes', 'blade-crest', 'hood', 'heavy-brow', 'broad-face', 'armoured-skull', 'giant-hide', 'seed-tail'],
  // grown only when a fish recipe asks for it
  fits: d => d.plan === 'swimmer' && FISH.has(d.recipe) ? 1 : 0,
  params: { shape: SHAPES, fin: [0.8, 1.3], girth: [0.9, 1.12], snout: [0.85, 1.2] },
  why: d => RECIPES_ABOUT[d.recipe] ?? 'fins and a bending body drive it through the water',
  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g, S = BODY[p.shape] ?? BODY.tuna, shape = p.shape
    const R = S.R * p.girth * g('body.bulk'), Y = 0.5, F = p.fin
    const toothed = d.diet === 'meat', dark = d.life?.home === 'abyss' || d.life?.home === 'cave'
    let spine, head, headAt, HL, fr, tail = null, tip = null

    if (shape === 'seahorse') {
      // the trunk stands up in a forward curve; the tail curls under it; the neck bends the head forward
      const pts = [[0, Y - 0.12, -0.02], [0, Y - 0.02, -0.035], [0, Y + 0.09, -0.02], [0, Y + 0.18, 0.01], [0, Y + 0.25, 0.04]]
      spine = b.chain({ name: 'spine', role: 'spine', joints: 5, points: pts, radius: S.rad.map(k => k * R), width: S.w, height: S.h, square: 0.35, up: [0, 0, 1], soft: 1, limits: [{ max: 0.25, twist: 0.05 }] })
      // a belly that swells forward of the spine
      b.mass({ on: spine, at: [0, Y + 0.02, 0.02], r: [R * 0.8, R * 1.3, R * 0.9], blend: R * 0.5 })
      const tp = [[0, Y - 0.12, -0.02], [0, Y - 0.24, -0.04], [0, Y - 0.34, 0], [0, Y - 0.38, 0.06], [0, Y - 0.34, 0.1], [0, Y - 0.29, 0.08]]
      tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: tp, radius: [0.66, 0.5, 0.36, 0.26, 0.18, 0.12].map(k => k * R), width: 0.9, height: 1.1, square: 0.4, blend: R * 0.4, soft: 1, limits: [{ max: 0.5, twist: 0.1 }] })
      const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [pts[4], [0, Y + 0.3, 0.07], [0, Y + 0.32, 0.11]], radius: [0.62, 0.55, 0.6].map(k => k * R), width: 0.85, height: 1.1, blend: R * 0.4, limits: [{ max: 0.4, twist: 0.1 }] })
      HL = S.head * p.snout * g('head.size')
      fr = headFrame(neck, { length: HL, pitch: 0.35, origin: neck.point(1) })
      // a deep skull behind the eye, then a long thin tube of a snout
      head = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 1, points: [fr.P(0, 0.05, -0.05), fr.P(0, 0.04, 0.22), fr.P(0, -0.02, 0.45), fr.P(0, -0.04, 0.75), fr.P(0, -0.05, 1)],
        radius: [0.3, 0.3, 0.14, 0.1, 0.11].map(r => r * HL), width: [0.85, 0.85, 0.9, 0.95, 1], height: [1.2, 1.15, 1, 1, 1], blend: 0.06 * HL, style: { forms: false }, limits: [{ max: 0.3, twist: 0.05 }] })
      headAt = { y: 0.1, z: 0.2 }
      // a coronet of short knobs on the crown, and a little fan of dorsal fin on the back
      for (let i = 0; i < 4; i++) b.part('spine', { on: head, at: fr.P((i - 1.5) * 0.05, 0.3, 0.02 + (i % 2) * 0.04), dir: fr.V((i - 1.5) * 0.4, 1, -0.3), length: 0.12 * HL, radius: 0.03 * HL, curve: 0.2, flat: 0.3, sides: 5, rings: 3, slot: 'flesh', collar: false })
      b.part('fan', { on: spine, at: [0, Y + 0.02, -0.035 - R * 0.9], dir: [0, 0.1, -1], width: [0, 1, 0], length: R * 1.4 * F, spread: 1.4, rays: 9, scallop: 0.1, cup: 0 })
      b.pair(s => b.part('fan', { on: neck, at: add(neck.point(0.2), [s * R * 0.55, 0, -R * 0.2]), dir: [s, 0.1, -0.4], length: R * 0.7 * F, spread: 0.9, rays: 6, scallop: 0.1 }))
      // rings of bony plates round the trunk and tail
      for (const [c, n] of [[spine, 4], [tail, 4]]) for (let i = 1; i <= n; i++) {
        const t = i / (n + 1), a = c.skin(t, PI / 2, 0.99), z = c.skin(t, -PI / 2, 0.99)
        b.carve({ on: c, shape: 'crease', at: a, to: c.skin(t, 0, 0.99), r: c.radiusAt(t) * 0.1, depth: c.radiusAt(t) * 0.06 })
        b.carve({ on: c, shape: 'crease', at: z, to: c.skin(t, 0, 0.99), r: c.radiusAt(t) * 0.1, depth: c.radiusAt(t) * 0.06 })
      }
    } else {
      // a fish trunk along z, from the rear (t 0) to the nape (t 1)
      spine = b.chain({ name: 'spine', role: 'spine', joints: 6, points: S.zs.map(z => [0, Y, z]), radius: S.rad.map(k => k * R), width: S.w, height: S.h, square: S.square ?? 0.05, soft: 1, limits: [{ max: 0.3, twist: 0.05 }] })
      // the stalk narrows hard to the tail fin
      if (S.tail > 0) {
        const z0 = S.zs[0], TL = S.tail * clamp(d.tail?.length ?? 0.8, 0.6, 1.3) * g('tail.length') ** 0.5
        const tp = [[0, Y, z0], [0, Y, z0 - TL * 0.4], [0, Y, z0 - TL * 0.75], [0, Y, z0 - TL]]
        const tr = shape === 'gulper' ? [0.5, 0.28, 0.14, 0.05] : shape === 'tuna' ? [0.42, 0.24, 0.13, 0.11] : [0.5, 0.34, 0.25, 0.22]
        tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: shape === 'gulper' ? 8 : 5, points: tp, radius: tr.map(k => k * R), width: shape === 'flatfish' ? 1.8 : shape === 'tuna' ? 1.15 : 0.7, height: shape === 'flatfish' ? 0.35 : shape === 'tuna' ? 0.75 : 1.2,
          blend: R * 0.4, soft: 1, limits: [{ max: 0.45, twist: 0.1 }] })
        tip = tp[3]
      }
      HL = S.head * p.snout * g('head.size') * (shape === 'gulper' ? 1 : 1)
      fr = headFrame(spine, { length: HL, pitch: shape === 'flatfish' ? 0 : 0.04, origin: spine.point(1) })
      const P = fr.P, hr = R * S.rad[4]
      // the head continues the body: deep and narrow on a fish, flat on a flatfish, a great scoop on a gulper
      const prof = shape === 'gulper' ? [[0, 1.05], [0.02, 1.35], [0, 1.45], [-0.06, 1.2], [-0.1, 0.6]]
        : shape === 'puffer' ? [[0, 1], [0.02, 0.92], [0, 0.72], [-0.03, 0.42], [-0.04, 0.22]]
        : shape === 'boxfish' ? [[0, 1], [0.02, 0.95], [0, 0.8], [-0.05, 0.5], [-0.08, 0.26]]
        : shape === 'sunfish' ? [[0, 1], [0.02, 0.85], [-0.02, 0.62], [-0.06, 0.36], [-0.08, 0.2]]
        : shape === 'flatfish' ? [[0, 1], [0, 0.85], [0, 0.62], [0, 0.4], [0, 0.22]]
        : [[0, 1], [0.01, 0.9], [-0.01, 0.68], [-0.04, 0.42], [-0.06, 0.16]]
      head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, joints: 1, points: prof.map(([y], i) => P(0, y * hr / HL, i / 4)),
        radius: prof.map(([, k]) => k * hr), width: S.w * (shape === 'gulper' ? 1.15 : 1), height: S.h, square: S.square ?? 0.05, blend: hr * 0.5, style: { forms: false }, limits: [{ max: 0.3, twist: 0.05 }] })
      headAt = shape === 'flatfish' ? { y: 0.9, z: 0.5 } : shape === 'gulper' ? { y: 0.6, z: 0.82 } : { y: 0.42, z: shape === 'tuna' ? 0.5 : 0.55 }
      // the gill cover: a curved line from behind the eye down to the throat
      if (shape !== 'flatfish' && !ctx.lean) b.pair(s => {
        const z0 = shape === 'gulper' ? 0.1 : 0.2
        b.carve({ on: head, all: true, shape: 'crease', at: head.skin(z0 + 0.06, s * 0.7, 0.99), to: head.skin(z0, s * 2.2, 0.99), r: hr * 0.05, depth: hr * 0.04, region: 'gill' })
      })
    }
    const P = fr.P

    // mouth: a jaw closed to a barely open line, set low on the snout tip
    const big = shape === 'gulper', open = big ? 0.12 : 0.05, hinge = big ? [-0.02, 0.1] : shape === 'seahorse' ? [-0.04, 0.9] : [-0.1 * (S.h), 0.6]
    const swing = (x, y, z) => { const dy = y - hinge[0], dz = z - hinge[1], c = Math.cos(open), s = Math.sin(open); return P(x, hinge[0] + dy * c - dz * s, hinge[1] + dy * s + dz * c) }
    const jr = shape === 'seahorse' ? 0.07 * HL : (big ? 0.55 : 0.22) * R * S.rad[4]
    const jawEnd = shape === 'seahorse' ? [-0.06, 1.0] : big ? [-0.12, 1.02] : [-0.12, 0.98]
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: shape === 'seahorse' ? 0.9 : big ? 0.1 : 0.6, joints: 1, points: [swing(0, hinge[0], hinge[1]), swing(0, lerp(hinge[0], jawEnd[0], 0.5) - (big ? 0.12 : 0.02), lerp(hinge[1], jawEnd[1], 0.5)), swing(0, jawEnd[0], jawEnd[1])],
      radius: [1, 0.8, 0.5].map(k => k * jr), width: shape === 'flatfish' ? 2.4 : big ? 1.25 : 1, height: big ? 0.55 : 0.7, blend: jr * 0.4, style: { open, forms: false }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: big ? 1.1 : 0.5 }] })
    b.rest(jaw.base, [-open, 0, 0])
    if (toothed && (big || shape === 'tuna')) b.pair(s => {
      for (let i = 0; i < (big ? 5 : 3); i++) {
        const z = lerp(0.95, big ? 0.3 : 0.7, i / 4)
        b.part('tooth', { on: head, at: P(s * 0.12 * (big ? 2.2 : 1) * R / HL, -0.06 * S.h * (big ? 3 : 1), z), dir: fr.V(s * 0.1, -1, 0.3), length: (big ? 0.1 : 0.04) * HL, radius: 0.015 * HL, sharp: 1.4, curve: 0.4, bend: fr.V(0, 0, -1), sink: 0.45, sides: 5, rings: 3 })
      }
    })

    // eyes: on the sides of most fish; both on the upper face of a flatfish; tiny at the tip of a gulper's snout
    const local = q => { const v = sub(q, fr.O); return [dot(v, fr.S) / HL, dot(v, fr.U) / HL, dot(v, fr.F) / HL] }
    const ER = (big ? 0.05 : shape === 'flatfish' ? 0.12 : shape === 'puffer' || shape === 'boxfish' ? 0.13 : shape === 'seahorse' ? 0.12 : 0.1) * (dark ? 0.8 : 1) * clamp(((ctx.allo?.eye ?? 1) / 0.6) ** 0.35, 0.7, 1.4)
    const c = { b, P, V: fr.V, L: HL, head, temper: toothed ? 'menacing' : 'calm', recess: false, brow: 0.6, cheek: 0.3, size: ctx.size }
    b.pair((s, n) => {
      const flat = shape === 'flatfish'
      const probe = flat ? P(s * 0.12, 0.2, headAt.z) : P(0.05, headAt.y * S.h * 0.25, headAt.z)
      const hit = local(skinHit(b, [head], probe, flat ? fr.V(s * 0.25, 1, 0) : fr.V(1, 0.25, 0), HL))
      const at = flat ? [Math.abs(hit[0]) - ER * 0.2, hit[1] - ER * 0.3, hit[2] + s * 0.05] : [Math.abs(hit[0]) - ER * 0.35, hit[1], hit[2]]
      const ee = cameraEye(c, s, n, at, flat ? [0.3, 1, 0.2] : [0.95, 0.1, 0.3], ER, 'round', !flat)
      b.carve({ on: head, all: true, at: mad(ee.at, ee.dir, 0.3 * ee.radius), r: ee.radius * 1.05, rot: qLook(ee.dir), region: 'socket', blend: ee.radius * 0.25 })
    })

    // fins
    const tall = shape === 'sunfish', fringe = shape === 'flatfish'
    if (fringe) {
      // a fringe of fin right round the disc, the tail a rounded fan lying flat
      for (const s of [1, -1]) b.part('fin', { on: spine, from: 0.95, to: 0.02, theta: s * PI / 2, height: [0.5, 0.9, 1, 0.8].map(h => h * R * 0.55 * F), lean: 0.15, rays: 30, scallop: 0.05, thickness: 0.003, rows: 30 })
      if (tail) b.part('fan', { on: tail, t: 1, at: tip, dir: [0, 0, -1], width: [1, 0, 0], length: R * 0.9 * F, spread: 1.2, rays: 12, scallop: 0.06, cup: 0, profile: [0.8, 1, 0.8] })
    } else if (shape !== 'seahorse') {
      const H = (k, at) => [0.3, 0.9, 1, 0.6].map(h => h * R * k * F)
      if (shape === 'tuna') {
        // a low spiny first dorsal, a tall sickle second dorsal and anal fin, finlets to the tail
        b.part('fin', { on: spine, from: 0.82, to: 0.55, theta: 0, height: H(0.55), lean: 0.6, rays: 9, scallop: 0.15, rows: 16 })
        b.part('fin', { on: spine, from: 0.42, to: 0.26, theta: 0, height: [0.6, 1, 0.5, 0.1].map(h => h * R * 1.1 * F), lean: 1.1, rays: 8, rows: 12 })
        b.part('fin', { on: spine, from: 0.36, to: 0.22, theta: PI, height: [0.6, 1, 0.5, 0.1].map(h => h * R * 0.95 * F), lean: 1.1, rays: 8, rows: 12 })
        for (const th of [0, PI]) b.part('fin', { on: tail, from: 0.05, to: 0.85, theta: th, height: [0.4, 0.4, 0.35, 0.3].map(h => h * R * F), lean: 0.5, rays: 6, scallop: 0.6, rows: 18 })
        // keels on the stalk
        b.pair(s => b.mass({ on: tail, at: add(tail.point(0.85), [s * R * 0.12, 0, 0]), r: [R * 0.1, R * 0.05, R * 0.2], blend: R * 0.06 }))
      } else if (tall) {
        b.part('fin', { on: spine, from: 0.32, to: 0.04, theta: 0, height: [0.6, 1, 1, 0.7].map(h => h * R * 1.7 * F), lean: 0.55, rays: 10, scallop: 0.08, rows: 16 })
        b.part('fin', { on: spine, from: 0.32, to: 0.04, theta: PI, height: [0.6, 1, 1, 0.7].map(h => h * R * 1.6 * F), lean: 0.55, rays: 10, scallop: 0.08, rows: 16 })
        // the clavus: a scalloped rudder where a tail would be
        b.part('fan', { on: spine, t: 0, at: [0, Y, S.zs[0] - R * 0.25], dir: [0, 0, -1], width: [0, 1, 0], length: R * 0.45, spread: 2.5, rays: 11, scallop: 0.3, cup: 0, profile: [0.5, 0.9, 1, 0.9, 0.5] })
      } else {
        const k = shape === 'gulper' ? 0.4 : shape === 'puffer' ? 0.55 : 0.6
        b.part('fin', { on: spine, from: shape === 'gulper' ? 0.5 : 0.36, to: 0.08, theta: 0, height: H(k), lean: 0.7, rays: 8, scallop: 0.1, rows: 12 })
        b.part('fin', { on: spine, from: shape === 'gulper' ? 0.45 : 0.3, to: 0.08, theta: PI, height: H(k * 0.9), lean: 0.7, rays: 7, scallop: 0.1, rows: 12 })
      }
      // the tail fin: a tall sickle on a tuna, a rounded fan on a slow sculler, a thread on a gulper
      if (tail && shape !== 'gulper') {
        const tuna = shape === 'tuna'
        b.part('fan', { on: tail, t: 1, at: tip, dir: [0, 0, -1], width: [0, 1, 0], length: R * (tuna ? 1.5 : 0.85) * F, spread: tuna ? 2.3 : 1.3, rays: tuna ? 14 : 10, scallop: tuna ? 0.02 : 0.08, cup: 0, profile: tuna ? [1, 0.55, 0.2, 0.55, 1] : [0.85, 1, 1, 0.85] })
      }
      if (shape === 'gulper') glowBead(b, tail, tip, [0, 0, -1], R * 0.12)
      // pectoral fins behind the gill cover, pelvics below
      const pz = S.zs[4] - R * 0.15, py = Y - R * S.h * 0.2
      b.pair(s => b.part('fan', { on: spine, t: 0.92, at: [s * R * S.w * S.rad[4] * 0.9, py, pz], dir: [s * 0.55, -0.15, -0.8], length: R * (shape === 'tuna' ? 1.3 : 0.7) * F, spread: shape === 'tuna' ? 0.5 : 1.1, rays: 8, scallop: 0.1, cup: 0.15 }))
      if (shape === 'tuna' || shape === 'boxfish') b.pair(s => b.part('fan', { on: spine, t: 0.7, at: [s * R * 0.35, Y - R * S.h * 0.85, S.zs[3]], dir: [s * 0.25, -0.6, -0.75], length: R * 0.45 * F, spread: 0.7, rays: 5, scallop: 0.1 }))
    }

    // armour and spines for the shapes that wear them
    if (shape === 'boxfish') b.pair(s => b.part('horn', { on: head, at: P(s * 0.22 * R / HL, 0.5 * R * S.h / HL, 0.35), dir: fr.V(s * 0.25, 0.3, 1), length: 0.35 * HL, radius: 0.06 * HL, curve: 0.1, ridge: 0, base: 0.3, sides: 6, rings: 4, sink: 0.4, slot: 'hard' }))
    if (shape === 'puffer' && (d.life?.defend === 'spines' || d.hero === 'spines' || d.life?.defend === 'warning')) {
      const n = 22
      for (let i = 0; i < n; i++) {
        const t = 0.15 + 0.75 * ((i * 7) % n) / n, th = (i * 2.39996) % (2 * PI) - PI
        if (Math.abs(Math.abs(th) - PI) < 0.5) continue
        b.part('spine', { on: spine, t, theta: th, length: R * 0.3, radius: R * 0.035, lean: -0.6, curve: 0.1, flat: 0.2, sides: 4, rings: 3, collar: false, slot: 'hard' })
      }
    }
    if (dark || d.hero === 'glow') glowBead(b, head, P(0, 0.4 * S.h * R / HL, 0.95), fr.V(0, 0.6, 1), R * 0.08)

    b.drive('undulate', shape === 'seahorse' ? { plane: 'side', from: 0.6, amplitude: 0.02 } : { plane: fringe ? 'vertical' : 'side', from: shape === 'tuna' ? 0.55 : 0.25, amplitude: shape === 'tuna' ? 0.06 : 0.09 })
    if (shape === 'seahorse' || shape === 'puffer' || shape === 'boxfish' || shape === 'sunfish') b.drive('drift', { bob: 0.03 })
    b.socket('mouth', { on: jaw, t: 1, dir: fr.F })
    b.socket('eyes', { on: head, t: 0.6, dir: fr.F })
    b.socket('core', { on: spine, t: 0.5 })
    const pattern = { tuna: [{ kind: 'bellyLine', coverage: 0.5 }, { kind: 'bands', coverage: 0.3, size: 0.6, strength: 0.4 }], flatfish: [{ kind: 'speckle', coverage: 0.5, size: 0.6 }, { kind: 'ocelli', coverage: 0.25, size: 0.5, strength: 0.5 }],
      boxfish: [{ kind: 'reticulated', coverage: 0.5, size: 0.7, keep: true }], puffer: [{ kind: 'bellyLine', coverage: 0.45 }, { kind: 'spots', coverage: 0.4, size: 0.6 }] }[shape]
    return { body: { spine, L: 1 }, head, jaw, tail, limbs: [], end: { ground: false, measure: shape === 'seahorse' ? 'height' : undefined }, ornaments: 'own', skin: pattern && !d.skin?.look ? { patterns: pattern } : {} }
  }
})

const RECIPES_ABOUT = {
  tuna: 'a spindle body on a sickle tail cruises without rest', puffer: 'a round slow sculler that swells into a ball of spines',
  boxfish: 'a box of bony plates that few mouths can bite', sunfish: 'a vast tall disc rowed by a dorsal and an anal fin',
  flatfish: 'it lies flat on the floor, both eyes on its upper side', seahorse: 'it hangs upright, holding on with a curled tail, and sips prey through a tube',
  gulper: 'a mouth bigger than its body, for the rare meal in the dark'
}
const FISH = new Set(Object.keys(RECIPES_ABOUT))
const between = (x, lo, hi, soft = 0.35) => x >= lo && x <= hi ? 1 : x < lo ? Math.max(0, 1 - Math.log(lo / x) / soft) : Math.max(0, 1 - Math.log(x / hi) / soft)
const FITS = {
  tuna: L => (L.diet === 'meat' ? 1.3 : 0.5) * (['ocean', 'reef'].includes(L.home) ? 1.4 : 0.6) * between(L.size, 0.4, 5),
  puffer: L => (['reef', 'ocean', 'marsh'].includes(L.home) ? 1.3 : 0.5) * between(L.size, 0.1, 1.2) * (L.defend === 'spines' || L.defend === 'warning' ? 1.6 : 0.8),
  boxfish: L => (L.home === 'reef' ? 1.6 : 0.5) * between(L.size, 0.1, 1) * (L.defend === 'armour' ? 1.5 : 0.8),
  sunfish: L => (L.home === 'ocean' ? 1.4 : 0.6) * between(L.size, 1, 5, 0.6) * (L.diet === 'meat' ? 0.6 : 1.1),
  flatfish: L => (L.hunt === 'ambush' ? 1.5 : 0.8) * between(L.size, 0.2, 2.5),
  seahorse: L => (['reef', 'marsh'].includes(L.home) ? 1.5 : 0.4) * between(L.size, 0.05, 0.6),
  gulper: L => (L.home === 'abyss' ? 2.5 : 0.15) * (L.diet === 'meat' || L.diet === 'filter' ? 1 : 0.5)
}
for (const id of FISH) defineRecipe({
  id, plans: ['swimmer'], about: RECIPES_ABOUT[id], fits: FITS[id], whole: 'fish',
  params: r => ({ shape: id, fin: r.range(0.9, 1.25), girth: r.range(0.92, 1.1), snout: r.range(0.9, 1.15) }),
  build(d, r, k) {
    // a fish body is its own shape; the swimmer fields stay for the judge's sketch
    k.body({ form: id === 'gulper' ? 'eel' : id === 'flatfish' ? 'ray' : 'fluke', length: id === 'gulper' ? 1.2 : 1, girth: id === 'sunfish' || id === 'puffer' ? 1.2 : 1 })
    k.neck({ length: 0.15, rise: 0.05 })
    if (id === 'seahorse' || id === 'sunfish') k.tail(null)
  }
})
