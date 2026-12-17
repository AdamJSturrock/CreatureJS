// Sicklecrest: a lean horizontal biped hunter. A bone blade sweeps back from the
// brow and balances the stiff rudder tail; grappling arms ride folded under the
// chest. Built in hip-height units: the hip joint stands 1 unit above the ground,
// the beak reaches about 1.25 forward and the tail 1.05 back.

import { defineClade, gene, count } from '../genome/genome.js'
import { allometry } from '../genome/allometry.js'
import { add, sub, norm, mix, lerp, qLook, qAxis, perp } from '../core/math.js'
import { headFrame, cameraEye } from './kit/head.js'
import { fold } from './kit/shape.js'
import { palette } from '../skin/palette.js'

const TYPICAL = 2.6
// Skin scheme of each archetype. 'redscythe' is the rust and charcoal of the type specimen.
const SCHEMES = { redscythe: 'redscythe', dunecutter: 'desert', ironcrest: 'ash', nightreaver: 'oilslick', fenstalker: 'forest' }
const REF = allometry(TYPICAL)

// A muscle along a bone: ellipsoid with z along dir and y towards front.
function muscle(b, on, at, dir, front, r, blend) {
  const d = norm(dir)
  b.mass({ on, at, r, rot: qLook(d, perp(front, d)), blend: blend ?? Math.min(...r) * 0.7 })
}


// The skull: a long wedge with a heavy brow shelf, cheekbone and jaw muscle, a hooked keratin
// beak and a sagittal casque that the crest blade grows from. Local frame in head lengths:
// x to the left, y up, z forward from the back of the skull.
function sickleHead(b, neck, { length: L, pitch, snout = 1, hook = 0.7, eye = 1 }) {
  const fr = headFrame(neck, { length: L, pitch })
  const zs = z => z <= 0.55 ? z : 0.55 + (z - 0.55) * snout
  const P = (x, y, z) => fr.P(x, y, zs(z)), V = fr.V
  const head = b.chain({
    name: 'head', role: 'head', on: neck, at: 1, joints: 1,
    points: [P(0, 0.07, 0), P(0, 0.13, 0.25), P(0, 0.115, 0.52), P(0, 0.055, 0.74), P(0, -0.01, 0.9), P(0, -0.1 - 0.05 * hook, 0.99)],
    radius: [0.15, 0.18, 0.155, 0.115, 0.075, 0.02].map(r => r * L), width: [0.95, 0.9, 0.74, 0.56, 0.48, 0.55], height: [1.0, 1.05, 1.15, 1.25, 1.3, 1.1], square: 0.35, blend: 0.08 * L
  })
  const c = { b, P, V, L, head, temper: 'menacing' }
  b.pair(s => {
    // brow shelf: overhangs the eye and runs back into the crest root
    b.mass({ on: head, shape: 'capsule', at: P(s * 0.07, 0.255, 0.74), to: P(s * 0.125, 0.25, 0.44), r: [0.038 * L, 0.045 * L], blend: 0.04 * L })
    b.mass({ on: head, shape: 'capsule', at: P(s * 0.125, 0.25, 0.44), to: P(s * 0.1, 0.24, 0.2), r: [0.04 * L, 0.03 * L], blend: 0.04 * L })
    // ridge along the top of the beak root
    b.mass({ on: head, shape: 'capsule', at: P(s * 0.05, 0.2, 0.76), to: P(s * 0.03, 0.12, 0.88), r: [0.026 * L, 0.016 * L], blend: 0.025 * L })
    // cheekbone from under the eye back to the jaw joint
    b.mass({ on: head, shape: 'capsule', at: P(s * 0.098, 0.02, 0.68), to: P(s * 0.135, 0.0, 0.3), r: [0.024 * L, 0.034 * L], blend: 0.03 * L })
    // jaw muscle behind the eye, temporal hollow above it
    b.mass({ on: head, at: P(s * 0.1, 0.02, 0.2), r: [0.065 * L, 0.1 * L, 0.11 * L], blend: 0.045 * L })
    // groove that sets the cheek off from the beak
    b.carve({ on: head, shape: 'crease', at: P(s * 0.09, 0.06, 0.74), to: P(s * 0.06, 0.02, 0.88), r: 0.016 * L, depth: 0.007 * L })
    // nostril: an open slit near the front of the beak root
    b.carve({ on: head, at: P(s * 0.05, 0.08, 0.86), r: [0.01 * L, 0.012 * L, 0.026 * L], rot: qAxis([0, 1, 0], s * 0.3), region: 'nostril', blend: 0.005 * L })
  })
  // casque: the skull roof rising to the crest root, and the occiput behind
  b.mass({ on: head, shape: 'capsule', at: P(0, 0.22, 0.74), to: P(0, 0.29, 0.5), r: [0.04 * L, 0.07 * L], blend: 0.04 * L })
  b.mass({ on: head, shape: 'capsule', at: P(0, 0.29, 0.5), to: P(0, 0.2, 0.08), r: [0.07 * L, 0.04 * L], blend: 0.05 * L })
  b.mass({ on: head, at: P(0, 0.1, 0.03), r: [0.11 * L, 0.09 * L, 0.06 * L], blend: 0.04 * L })

  // lower jaw, modelled a little open and closed at rest
  const open = 0.1, hinge = [-0.04, 0.22], swing = (x, y, z) => {
    const dy = y - hinge[0], dz = zs(z) - hinge[1], co = Math.cos(open), si = Math.sin(open)
    return fr.P(x, hinge[0] + dy * co - dz * si, hinge[1] + dy * si + dz * co)
  }
  const jaw = b.chain({
    name: 'jaw', role: 'jaw', on: head, at: 0.2, joints: 1,
    points: [swing(0, -0.05, 0.22), swing(0, -0.125, 0.56), swing(0, -0.11, 0.84)],
    radius: [0.1, 0.07, 0.038].map(r => r * L), width: [1.25, 0.95, 0.75], height: [0.95, 0.72, 0.68], square: 0.3, blend: 0.06 * L,
    style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.8 }]
  })
  b.rest(jaw.base, [-open, 0, 0])
  b.pair(s => {
    // the angle of the jaw, and a mouth line that falls a little towards the back
    b.mass({ on: jaw, at: swing(s * 0.09, -0.1, 0.27), r: [0.04 * L, 0.06 * L, 0.08 * L], blend: 0.035 * L })
    b.carve({ on: head, shape: 'crease', at: P(s * 0.11, -0.04, 0.34), to: P(s * 0.07, -0.03, 0.82), r: 0.014 * L, depth: 0.008 * L, region: 'lip' })
  })
  b.carve({ on: head, all: true, at: swing(0, -0.05, 0.44), r: [0.045 * L, 0.025 * L, 0.15 * L], region: 'mouth', blend: 0.012 * L })
  // the beak: a deep keratin sheath over the front of the snout that ends in a hook
  b.part('claw', { on: head, at: P(0, -0.05 - 0.04 * hook, 0.96), dir: V(0, -1, 0.35), bend: V(0, 0, -1), length: (0.07 + 0.05 * hook) * L, radius: 0.03 * L, flat: 0.55, curve: 0.5, thin: 0, keel: 0.5, sink: 0.45, sides: 10, rings: 6, cuticle: 0, collar: false })
  b.part('claw', { on: jaw, at: swing(0, -0.09, 0.7), dir: V(0, 0.15, 1), bend: V(0, 1, 0), length: 0.16 * L * snout, radius: 0.055 * L, flat: 0.7, curve: 0.35, thin: -0.3, base: 0, keel: 0.3, cuticle: 0, sink: 0.5, sides: 10, rings: 6, collar: false })

  const eyes = b.pair((s, n) => cameraEye(c, s, n, [0.104, 0.135, 0.56], [0.36, 0.0, 0.93], 0.05 * eye, 'slit'))
  b.focus(P(0, 0.1, 0.55), 0.6 * L, 2.2)
  b.socket('mouth', { on: jaw, at: swing(0, -0.06, 0.8), dir: fr.F })
  b.socket('eyes', { on: head, at: P(0, 0.135, 0.56), dir: fr.F })
  b.socket('muzzle', { on: head, at: P(0, -0.05, 1), dir: fr.F })
  return { head, jaw, eyes, point: P, dir: V, frame: fr }
}

export default defineClade({
  id: 'sicklecrest', name: 'Sicklecrest', medium: 'land', measure: 'length', niche: 'hunter',
  size: { min: 1.4, max: 4.6, typical: TYPICAL },
  temper: { bold: 0.8, calm: 0.35, curious: 0.6, social: 0.3 },
  genes: {
    'body.bulk': gene(0.82, 1.3, 1),
    'body.length': gene(0.86, 1.18, 1),
    'body.pitch': gene(-0.06, 0.16, 0.03, 'Body tilt'),
    'legs.length': gene(0.86, 1.2, 1),
    'thighs.size': gene(0.85, 1.25, 1, 'Thigh muscle'),
    'feet.size': gene(0.85, 1.2, 1),
    'neck.length': gene(0.78, 1.28, 1),
    'neck.curve': gene(0.2, 1, 0.65, 'Neck S-curve'),
    'head.size': gene(0.86, 1.18, 1),
    'snout.length': gene(0.82, 1.22, 1),
    'beak.hook': gene(0.2, 1.2, 0.7, 'Beak hook'),
    'eyes.size': gene(0.82, 1.2, 1),
    'horns.size': gene(0.5, 1.3, 1, 'Crest size'),
    'crest.sweep': gene(0.7, 1.35, 1, 'Crest sweep'),
    'crest.rake': gene(-0.25, 0.3, 0, 'Crest rake'),
    'tail.length': gene(0.8, 1.25, 1),
    'tail.depth': gene(0.8, 1.35, 1, 'Rudder depth'),
    'arms.length': gene(0.8, 1.22, 1),
    'claws.size': gene(0.7, 1.4, 1),
    'mane.length': gene(0, 1.5, 1),
    'quills.count': count(0, 9, 7, 'Forearm quills'),
    'spines.size': gene(0, 1.5, 1, 'Dorsal serration'),
    'stripes.cover': gene(0, 1, 0.6, 'Stripe cover')
  },
  archetypes: [
    { name: 'redscythe', size: 2.6, genes: {} },
    { name: 'dunecutter', size: 2.1, genes: { 'body.bulk': 0.88, 'legs.length': 1.14, 'thighs.size': 0.92, 'neck.length': 1.12, 'horns.size': 0.78, 'crest.sweep': 1.22, 'mane.length': 0.45, 'tail.length': 1.15, 'tail.depth': 0.9, 'eyes.size': 0.92, 'stripes.cover': 0.3 } },
    { name: 'ironcrest', size: 3.8, genes: { 'body.bulk': 1.24, 'legs.length': 0.9, 'thighs.size': 1.2, 'neck.length': 0.86, 'neck.curve': 0.5, 'head.size': 1.12, 'snout.length': 0.9, 'beak.hook': 1.1, 'horns.size': 1.15, 'crest.sweep': 0.78, 'crest.rake': -0.15, 'claws.size': 1.3, 'tail.depth': 1.25, 'mane.length': 0.6, 'spines.size': 1.4, 'stripes.cover': 0.2 } },
    { name: 'nightreaver', size: 2.3, genes: { 'body.bulk': 0.92, 'neck.length': 1.15, 'neck.curve': 0.85, 'eyes.size': 1.16, 'horns.size': 1.28, 'crest.sweep': 1.3, 'crest.rake': 0.15, 'mane.length': 1.45, 'arms.length': 1.15, 'claws.size': 1.25, 'stripes.cover': 0.45 } },
    { name: 'fenstalker', size: 2.4, genes: { 'body.bulk': 0.95, 'body.pitch': -0.03, 'legs.length': 1.08, 'neck.length': 1.25, 'neck.curve': 0.35, 'snout.length': 1.18, 'beak.hook': 0.4, 'horns.size': 0.62, 'crest.sweep': 0.85, 'mane.length': 0.25, 'tail.length': 1.1, 'stripes.cover': 0.7 } }
  ],

  grow(b, g, ctx) {
    const allo = ctx.allo, rng = ctx.rng('body')
    const young = allo.young ?? 0
    const LIMB = allo.limb / REF.limb, HEAD = (allo.head / REF.head) * g('head.size'), EYE = (allo.eye / REF.eye) ** 0.5 * g('eyes.size')
    const ORN = allo.ornament ?? 1
    const bulk = g('body.bulk') * (0.92 + 0.08 * (allo.bulk ?? 1)), BL = g('body.length'), LL = g('legs.length') * (1 - young * 0.06)
    const pitch = g('body.pitch'), TH = g('thighs.size')

    // --- spine: tail root to the root of the neck, level, rising a touch to the shoulders
    const hipY = LL
    const sp = (y, z) => [0, hipY + y + z * BL * Math.sin(pitch), z * BL]
    const at = (z, dy = 0) => sp(dy, z)
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 4,
      points: [sp(0.04, -0.2), sp(0.025, 0.05), sp(0.015, 0.3), sp(0.04, 0.55), sp(0.08, 0.76)],
      radius: [0.095, 0.105, 0.115, 0.11, 0.095].map(r => r * bulk), width: [0.95, 0.9, 0.85, 0.85, 0.9], height: [1.35, 1.45, 1.6, 1.55, 1.45], square: 0.12,
      limits: [{ max: 0.18, twist: 0.08 }]
    })

    // rib cage: deep, narrow, highest over the shoulders
    muscle(b, spine, at(0.46, 0.06), [0, -0.1, 1], [0, 1, 0], [0.125 * bulk, 0.175 * bulk, 0.27 * BL], 0.08)
    // keel and prow of the chest
    b.mass({ on: spine, shape: 'capsule', at: at(0.34, -0.12 - 0.05 * bulk), to: at(0.66, -0.08 - 0.04 * bulk), r: [0.025 * bulk, 0.04 * bulk], blend: 0.04 })
    // belly: tucked up behind the ribs
    muscle(b, spine, at(0.16, -0.06), [0, 0.2, 1], [0, 1, 0], [0.105 * bulk, 0.12 * bulk, 0.17 * BL], 0.09)
    // pelvis and the bony hip crest
    muscle(b, spine, at(-0.04, 0.06), [0, 0.15, 1], [0, 1, 0], [0.095 * bulk, 0.1, 0.19], 0.06)
    b.pair(s => b.mass({ on: spine, at: add(at(0.02, 0.12), [s * 0.075 * bulk, 0, 0]), r: [0.03, 0.025, 0.07], blend: 0.035 }))
    // shoulder blades lying along the ribs
    b.pair(s => b.mass({ on: spine, shape: 'capsule', at: add(at(0.38, 0.17), [s * 0.06 * bulk, 0, 0]), to: add(at(0.56, 0.02), [s * 0.115 * bulk, 0, 0]), r: [0.03, 0.04], blend: 0.045 }))
    // epaxial muscle along the back
    b.mass({ on: spine, shape: 'capsule', at: at(-0.15, 0.12), to: at(0.5, 0.16), r: [0.05 * bulk, 0.055 * bulk], blend: 0.06 })
    // the groove behind the ribs and the flank hollow in front of the thigh
    b.pair(s => b.mass({ on: spine, shape: 'crease', at: add(at(0.26, 0.1), [s * 0.115 * bulk, 0, 0]), to: add(at(0.2, -0.12), [s * 0.1 * bulk, 0, 0]), r: 0.03, depth: 0.008 }))

    // --- tail: a stiff rudder, deep and narrow, straight to a fine point
    const TL = g('tail.length'), TD = g('tail.depth')
    const tz = k => -0.2 * BL - k * 0.86 * TL, ty = k => hipY + 0.06 - 0.06 * k - 0.01 * Math.sin(k * Math.PI)
    const tail = b.chain({
      name: 'tail', role: 'tail', on: spine, at: 0, joints: 7,
      points: [0, 0.25, 0.5, 0.75, 1].map(k => [0, ty(k), tz(k)]),
      radius: [0.08 * bulk, 0.052, 0.034, 0.02, 0.005], width: [0.95, 0.8, 0.72, 0.7, 0.7], height: [1.45, 1.5 * TD, 1.45 * TD, 1.35 * TD, 1], blend: 0.09,
      limits: [{ max: 0.2, twist: 0.05 }]
    })
    // tail root muscle, high and deep
    muscle(b, tail, [0, ty(0.12) + 0.01, tz(0.12)], [0, 0.03, -1], [0, 1, 0], [0.075 * bulk, 0.11 * bulk, 0.2 * TL], 0.07)

    // --- legs: a long thigh hung from a high hip, Z-folded shin and a long metatarsus
    const feet = g('feet.size')
    const legs = b.pair((s, n) => {
      const x0 = 0.115 * bulk, hip = [s * x0, hipY, 0.02]
      const knee = [s * (x0 + 0.035), hipY * 0.71, 0.16 * LL], ankle = [s * (x0 + 0.02), hipY * 0.47, -0.09 * LL]
      const ball = [s * x0, 0.045, 0.02 * LL], toe = [s * x0, 0.022, 0.02 * LL + 0.19 * feet]
      const leg = b.chain({
        name: 'leg' + n, role: 'leg', on: spine, at: 0.2, points: [hip, knee, ankle, ball, toe],
        radius: [0.085, 0.062, 0.043, 0.036, 0.026].map(r => r * LIMB), width: [0.9, 0.78, 0.9, 1.15, 1.2], height: [1, 1.1, 1.15, 0.85, 0.75], blend: 0.06,
        limits: [{ max: 1.3, twist: 0.35 }, { axis: [1, 0, 0], min: -0.6, max: 1.35 }, { axis: [1, 0, 0], min: -1.45, max: 0.55 }, { axis: [1, 0, 0], min: -0.9, max: 1.1 }, { max: 0 }]
      })
      b.foot(leg, { radius: 0.022, kind: 'claw' })
      const lat = [s, 0, 0]
      // thigh: the mass starts at the back line and fills down to the knee
      muscle(b, leg, add(mix(hip, knee, 0.42), [s * 0.022, 0, -0.01]), sub(knee, hip), [0, 0, 1], [0.095 * TH * bulk ** 0.5, 0.12 * TH, 0.22], 0.07)
      muscle(b, leg, add(hip, [s * 0.015, 0.06, -0.04]), [0, -0.25, 1], [0, 1, 0], [0.085 * TH, 0.1, 0.16 * TH], 0.07)
      // the groove in front of the thigh that sets it off from the belly
      b.mass({ on: leg, shape: 'crease', at: add(hip, [s * 0.07, 0.07, 0.12]), to: add(knee, [s * 0.02, 0.05, 0.0]), r: 0.022, depth: 0.012 })
      // drumstick: calf high on the back of the shin, a tendon down to the heel
      muscle(b, leg, add(mix(knee, ankle, 0.28), [0, 0.005, -0.014]), sub(ankle, knee), [0, 0, -1], [0.055 * TH, 0.062 * TH, 0.13], 0.04)
      b.mass({ on: leg, shape: 'capsule', at: add(mix(knee, ankle, 0.5), [0, 0, -0.03]), to: add(ankle, [0, 0.015, -0.03]), r: [0.018, 0.014], blend: 0.02 })
      // the shin tendon on the front of the metatarsus, and the knobbly joints
      b.mass({ on: leg, shape: 'capsule', at: add(mix(ankle, ball, 0.1), [0, 0, 0.022]), to: add(mix(ankle, ball, 0.85), [0, 0, 0.02]), r: [0.012, 0.01], blend: 0.012 })
      b.mass({ on: leg, at: add(knee, [0, 0, 0.03]), r: [0.035, 0.032, 0.028], blend: 0.025 })
      b.mass({ on: leg, at: add(ankle, [0, 0.005, -0.028]), r: [0.03, 0.036, 0.03], blend: 0.02 })
      b.mass({ on: leg, at: add(ball, [0, 0.008, 0.005]), r: [0.038, 0.025, 0.04], blend: 0.02 })
      void lat
      return { leg, hip, knee, ankle, ball, toe, s }
    })

    // --- neck: leaves the chest steeply, an S that carries the head forward
    const NL = g('neck.length') * allo.neck / REF.neck, NC = g('neck.curve')
    const n0 = at(0.68, 0.08)
    const neckPts = [n0, add(n0, [0, 0.15 * NL, 0.06 + 0.04 * NC]), add(n0, [0, 0.27 * NL, 0.1 + 0.02 * NC]), add(n0, [0, 0.35 * NL, 0.15 - 0.01 * NC])]
    const neck = b.chain({
      name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: neckPts, up: [0, 0.3, -1],
      radius: [0.1 * bulk, 0.072, 0.064, 0.062], width: [0.95, 0.9, 0.9, 0.95], height: [1.35, 1.35, 1.25, 1.15], blend: 0.08,
      limits: [{ max: 0.55, twist: 0.3 }]
    })
    // throat: deep and pale under the jaw, the muscle that holds the neck up behind
    muscle(b, neck, add(mix(neckPts[0], neckPts[2], 0.5), [0, -0.02, 0.05]), sub(neckPts[2], neckPts[0]), [0, 0, 1], [0.06, 0.065, 0.15], 0.06)
    muscle(b, neck, add(mix(neckPts[0], neckPts[2], 0.4), [0, 0, -0.06]), sub(neckPts[2], neckPts[0]), [0, 0, -1], [0.065 * bulk, 0.05, 0.16], 0.06)
    // a cord each side from behind the jaw down to the point of the chest
    b.pair(s => b.mass({ on: neck, shape: 'capsule', at: add(neckPts[3], [s * 0.05, -0.03, 0.0]), to: add(at(0.7, -0.04), [s * 0.075 * bulk, 0, 0]), r: [0.02, 0.032], blend: 0.03 }))

    // --- head
    const HL = 0.37 * HEAD * (1 + young * 0.25), headPitch = 0.42 - 0.1 * NC
    const h = sickleHead(b, neck, { length: HL, pitch: headPitch, snout: g('snout.length'), hook: g('beak.hook'), eye: EYE })
    const P = h.point

    // --- the sickle crest: a laterally flattened bone blade from the brow, sweeping back over the neck
    const CS = g('horns.size') * ORN * (1 - young * 0.55), sweep = g('crest.sweep'), rake = g('crest.rake')
    const root = P(0, 0.3, 0.56), a0 = 0.3 + rake, up0 = norm([0, Math.cos(a0), -Math.sin(a0)])
    b.part('horn', { on: h.head, at: root, dir: up0, bend: [0, -Math.sin(a0), -Math.cos(a0)], length: 0.64 * CS * HEAD, radius: 0.08 * Math.sqrt(CS) * HEAD, flat: 0.32,
      curve: 1.4 * sweep, curl: -0.1, thin: -0.35, base: 0.35, ridge: 0.04, ridges: 11, keel: 0.25, sink: 0.45, sides: 12, rings: 22, collar: { width: 0.75, height: 0.4 } })
    const crest = { root, dir: up0 }

    // loose skin folds across the throat
    for (let i = 0; i < 6; i++) {
      const f = neck.frame(0.12 + i * 0.14), dirAt = th => norm(add(sub([0, 0, 0], f.up).map(v => v * -Math.cos(th)), f.side.map(v => v * Math.sin(th))))
      const tilt = [0, 0.012 * (i % 2 ? 1 : -1), 0]
      fold(b, neck, [neck], [f.pos, add(f.pos, tilt), f.pos], [dirAt(2.1), dirAt(Math.PI), dirAt(-2.1)], { width: 0.018, depth: 0.009 })
    }

    // --- mane: stiff quills down the back of the neck, longest behind the skull
    const ML = g('mane.length') * ORN
    if (ML > 0.05) {
      b.part('quills', { on: neck, from: 0.04, to: 1, rows: 4, count: 22, spread: 1.25, theta: 0, length: [0.12 * ML, 0.19 * ML, 0.25 * ML, 0.27 * ML], radius: 0.008, lean: 0.1, fan: 0.8, curve: 0.35, jitter: 0.45, sides: 4, rings: 4 })
      for (let i = 0; i < 9; i++) b.part('spine', { on: h.head, at: P((i - 4) * 0.04, 0.2 + 0.03 * (i % 2), 0.08 + (i % 3) * 0.08), dir: h.dir((i - 4) * 0.3, 0.6, -1), length: (0.22 + 0.03 * (i % 3)) * ML, radius: 0.0065, flat: 0.6, curve: 0.25, bend: [0, -1, 0], sides: 4, rings: 4 })
    }

    // --- dorsal serration from the shoulders to the tail tip
    const SS = g('spines.size') * ORN
    // low triangular scutes; the radius never exceeds 40% of the length, so each stays a clean blade
    const scute = (on, t, len) => { if (len > 0.01) b.part('spine', { on, t, theta: 0, lean: -1.35, length: len, radius: Math.min(0.011, len * 0.4), flat: 0.3, sides: 4, rings: 3, collar: false }) }
    if (SS > 0.05) {
      for (let i = 0; i < 11; i++) scute(spine, 0.92 - i * 0.085, 0.032 * SS)
      for (let i = 0; i < 18; i++) { const t = 0.03 + i * 0.053; scute(tail, t, 0.032 * SS * (1 - t * 0.6)) }
    }

    // --- arms: folded and raptorial. Upper arm back along the ribs, forearm forward, hand hanging
    const AL = g('arms.length'), CL = g('claws.size')
    const arms = b.pair((s, n) => {
      const sh = add(at(0.56, -0.04), [s * 0.115 * bulk, 0, 0])
      const el = [s * 0.155 * bulk, sh[1] - 0.07 * AL, sh[2] - 0.21 * AL]
      const wr = [s * 0.15 * bulk, el[1] - 0.04 * AL, el[2] + 0.31 * AL]
      const kn = [s * 0.14 * bulk, wr[1] - 0.13 * AL, wr[2] - 0.03 * AL]
      const arm = b.chain({
        name: 'arm' + n, role: 'arm', on: spine, at: 0.8, points: [sh, el, wr, kn],
        radius: [0.045, 0.04, 0.027, 0.022].map(r => r * LIMB), width: [0.9, 0.8, 0.85, 1.25], height: [1.1, 1.2, 1.15, 0.8], blend: 0.045,
        limits: [{ max: 1.2, twist: 0.4 }, { axis: [1, 0, 0], min: -1.3, max: 0.5 }, { axis: [1, 0, 0], min: -1.0, max: 0.8 }, { max: 0 }]
      })
      // biceps, and the forearm flexor that swells below the elbow
      muscle(b, arm, mix(sh, el, 0.45), sub(el, sh), [0, -1, 0], [0.04, 0.045, 0.11], 0.035)
      muscle(b, arm, add(mix(el, wr, 0.28), [0, -0.01, 0]), sub(wr, el), [0, -1, 0], [0.034, 0.04, 0.12], 0.03)
      b.mass({ on: arm, at: add(el, [0, 0, -0.015]), r: [0.026, 0.028, 0.026], blend: 0.02 })
      // three fingers; claws are long sickles that hang and hook back
      for (let k = 0; k < 3; k++) {
        const spread = (k - 1), fl = (k === 1 ? 0.075 : 0.06) * AL
        const base = add(kn, [s * spread * 0.014, 0.008, 0.012])
        const mid = add(base, [s * spread * 0.006, -fl * 0.6, -fl * 0.05]), tip = add(base, [s * spread * 0.01, -fl, -fl * 0.25])
        const f = b.chain({ name: `finger${k}${n}`, role: 'digit', build: 'sweep', on: arm, at: 1, joints: 1, points: [base, mid, tip], radius: [0.012, 0.0095, 0.0075], style: { sides: 6 },
          limits: [{ axis: [1, 0, 0], min: -0.5, max: 1.2 }] })
        b.part('claw', { on: f, at: tip, dir: norm([0, -1, 0.15]), bend: [0, 0, -1], length: (k === 1 ? 0.12 : 0.085) * CL, radius: (k === 1 ? 0.011 : 0.009) * CL, flat: 0.6, curve: 2.2, sharp: 1.25, sides: 6, rings: 8, joint: f.tip, sink: 0.3 })
      }
      // quills hanging from the back of the forearm
      const nq = g('quills.count')
      for (let i = 0; i < nq; i++) {
        const t = lerp(0.36, 0.62, i / Math.max(1, nq - 1))
        b.part('spine', { on: arm, t, theta: Math.PI, dir: norm([s * 0.12, -1, -0.5]), length: 0.09 * ORN * (0.75 + 0.35 * Math.abs(Math.sin(i * 1.7))), radius: 0.0045, flat: 0.6, curve: 0.2, bend: [0, 0, -1], sides: 4, rings: 3 })
      }
      return { arm, sh, el, wr, kn }
    })

    // --- feet: three long forward toes on knuckle pads, and a hooked hallux behind
    for (const L of legs) {
      const { leg, ball, toe, s } = L, fl = 0.19 * feet
      for (const k of [-1, 1]) {
        const len = fl * 0.8, a = 0.48
        const base = add(ball, [-s * k * 0.02, -0.01, 0.005])
        const tip = [base[0] - s * k * Math.sin(a) * len, 0.02, base[2] + Math.cos(a) * len]
        const mid = [lerp(base[0], tip[0], 0.5), 0.036, lerp(base[2], tip[2], 0.5)]
        const tc = b.chain({ name: `toe${k > 0 ? 'In' : 'Out'}${s > 0 ? '.L' : '.R'}`, role: 'digit', build: 'sweep', on: leg, at: 0.8, joints: 1, points: [base, mid, tip], radius: [0.022, 0.017, 0.012].map(r => r * LIMB), style: { sides: 7 },
          limits: [{ axis: [1, 0, 0], min: -0.6, max: 0.8 }] })
        b.part('claw', { on: tc, at: add(tip, [0, 0.004, 0]), dir: norm([-s * k * 0.4, -0.15, 1]), bend: [0, -1, 0], length: 0.055 * CL ** 0.5, radius: 0.012, curve: 1.4, sharp: 1.2, sides: 6, rings: 5, joint: tc.tip, sink: 0.3 })
      }
      b.part('claw', { on: leg, at: add(toe, [0, 0.004, 0]), dir: norm(sub(toe, ball)), bend: [0, -1, 0], length: 0.065 * CL ** 0.5, radius: 0.014, curve: 1.4, sharp: 1.2, sides: 6, rings: 5, sink: 0.3, joint: leg.tip })
      // hallux: a hooked claw behind the ball of the foot
      const hx = add(ball, [-s * 0.015, 0.03, -0.035])
      b.part('claw', { on: leg, at: hx, dir: norm([-s * 0.25, -0.35, -1]), bend: [0, -1, 0], length: 0.06 * CL ** 0.5, radius: 0.012, curve: 1.5, sharp: 1.2, sides: 6, rings: 5, sink: 0.3, joint: leg.joints[3] })
    }

    b.socket('saddle', { on: spine, t: 0.45, at: at(0.3, 0.2), dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.6, at: at(0.42, 0.02), dir: [0, 0, 1] })
    b.socket('strike', { on: arms[0].arm, t: 1, dir: [0, 0, 1] })
    b.info.gait = { style: 'biped' }
    b.info.signature = 'slash'
    b.info.crest = { at: crest.root, dir: crest.dir }
  },

  skin(g, ctx) {
    const scheme = ctx.genome.skin?.scheme ?? SCHEMES[ctx.genome.archetype] ?? 'redscythe'
    // The type specimen's own colours, unless a planet's light should repaint it.
    const own = scheme === 'redscythe' && !ctx.planet
    const roles = own
      ? { dorsal: 0x222529, flank: 0x3a3835, ventral: 0x8f8676, limb: 0x3b312b, extremity: 0x221c19, accent: 0x9e4a2e, mark: 0x6a3226, mark2: 0x5a2a1e, hard: 0x4f463e, hardTip: 0xd6c9b0, iris: 0xc8c03a, sclera: 0x1a1512, tooth: 0xd8cdb8, dust: 0x4f463e, callus: 0x5a524a }
      : ctx.planet ? { sclera: 0x1a1512 } : { sclera: 0x1a1512, dust: 0x4d443c }
    const pal = palette({ scheme: scheme === 'redscythe' ? 'rust' : scheme, seed: ctx.genome.seed, planet: ctx.planet, niche: 'hunter', roles })
    return {
      scheme: pal.scheme, palette: pal.roles, covering: 'scale',
      patterns: [{ kind: 'stripes', coverage: 0.3 + 0.5 * g('stripes.cover'), size: 1.2, color: 'mark' }]
    }
  }
})
