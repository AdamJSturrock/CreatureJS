// Sicklecrest: a lean horizontal biped hunter. A bone blade sweeps back from the
// brow and balances the stiff rudder tail; grappling arms ride folded under the
// chest. Built in hip-height units: the hip joint stands 1 unit above the ground,
// the beak reaches about 1.25 forward and the tail 1.05 back.

import { defineClade, gene, count } from '../genome/genome.js'
import { allometry } from '../genome/allometry.js'
import { add, sub, norm, mix, lerp, qLook, qAxis, perp } from '../core/math.js'
import { headFrame, cameraEye } from './kit/head.js'
import { fold, skinHit } from './kit/shape.js'
import { palette } from '../skin/palette.js'

const TYPICAL = 2.6
// Skin scheme of each archetype. 'redscythe' is the rust and charcoal of the type specimen.
// Colours of each archetype, read from where it lives: slate and rust (the type), dune sand, ash grey,
// a near-black twilight hunter and a fen olive. Bodies stay low in chroma; one accent carries the colour.
const LOOKS = {
  redscythe: { scheme: 'rust',
    roles: { dorsal: 0x26282c, flank: 0x46423d, ventral: 0xaa9e8a, limb: 0x463b33, extremity: 0x2a221e, accent: 0x9e4a2e, mark: 0x6e3c2c, mark2: 0x4e3a30, hard: 0x3c352f, hardTip: 0xd2c4aa, iris: 0xb07a26, sclera: 0x1a1512, tooth: 0xd8cdb8, dust: 0x4f463e, callus: 0x5a524a },
    patterns: c => [{ kind: 'stripes', coverage: 0.3 + 0.5 * c, size: 1.5, color: 'mark' }, { kind: 'speckle', coverage: 0.45, size: 1, color: 'mark2' }] },
  dunecutter: { scheme: 'desert',
    roles: { dorsal: 0x7a6a54, flank: 0x8c7c64, ventral: 0xbcae94, limb: 0x6c5c48, extremity: 0x4a3e32, accent: 0x9a5a2a, mark: 0x5c4a38, mark2: 0x6e5e4a, hard: 0x5a4c3e, hardTip: 0xdcd0b6, iris: 0xc89a3a, sclera: 0x1a1512, dust: 0x8a7a64, callus: 0x9a8a74 },
    patterns: c => [{ kind: 'saddle', coverage: 0.45, color: 'mark' }, { kind: 'stripes', coverage: 0.15 + 0.4 * c, size: 1.1, color: 'mark2' }] },
  ironcrest: { scheme: 'ash',
    roles: { dorsal: 0x363636, flank: 0x46443f, ventral: 0x77726a, limb: 0x34302c, extremity: 0x221f1c, accent: 0x8a3a24, mark: 0x26221f, mark2: 0x5a5650, hard: 0x2c2825, hardTip: 0xbdb5a6, iris: 0xc4762a, sclera: 0x1a1512, dust: 0x4a443c, callus: 0x5e5a54 },
    patterns: c => [{ kind: 'bands', coverage: 0.2 + 0.3 * c, size: 1.2, color: 'mark' }, { kind: 'speckle', coverage: 0.5, size: 0.8, color: 'mark2' }] },
  nightreaver: { scheme: 'oilslick',
    roles: { dorsal: 0x1d1e22, flank: 0x2a2a30, ventral: 0x56525a, limb: 0x24232a, extremity: 0x161519, accent: 0x5a3e7a, mark: 0x3a3048, mark2: 0x2e2c36, hard: 0x26252b, hardTip: 0x8c8a94, iris: 0xd0b43a, sclera: 0x141216, dust: 0x3a3834, callus: 0x4a4850 },
    patterns: c => [{ kind: 'marbling', coverage: 0.3 + 0.3 * c, size: 1.2, color: 'mark' }, { kind: 'speckle', coverage: 0.4, size: 0.8, color: 'mark2' }] },
  fenstalker: { scheme: 'forest',
    roles: { dorsal: 0x3a3c2e, flank: 0x4c4c3a, ventral: 0x878064, limb: 0x3c382c, extremity: 0x26241c, accent: 0x8a4a24, mark: 0x26281e, mark2: 0x5c5a44, hard: 0x423c30, hardTip: 0xcabf9e, iris: 0xb89c34, sclera: 0x1a1512, dust: 0x4a4436, callus: 0x5e5a48 },
    patterns: c => [{ kind: 'stripes', coverage: 0.25 + 0.5 * c, size: 1.3, color: 'mark' }, { kind: 'speckle', coverage: 0.5, size: 0.9, color: 'mark2' }] }
}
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
    radius: [0.16, 0.19, 0.165, 0.12, 0.078, 0.02].map(r => r * L), width: [0.95, 0.9, 0.8, 0.58, 0.48, 0.55], height: [1.05, 1.1, 1.2, 1.28, 1.3, 1.1], square: 0.35, blend: 0.08 * L
  })
  const c = { b, P, V, L, head, temper: 'menacing', recess: 0.5, brow: 0.6 }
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
    // the hollow in front of and below the eye, so the brow and cheekbone stand over it
    b.carve({ on: head, at: P(s * 0.11, 0.09, 0.69), r: [0.028 * L, 0.035 * L, 0.06 * L], blend: 0.02 * L })
    // groove that sets the cheek off from the beak
    b.carve({ on: head, shape: 'crease', at: P(s * 0.09, 0.06, 0.74), to: P(s * 0.06, 0.02, 0.88), r: 0.016 * L, depth: 0.007 * L })
    // nostril: an open slit near the front of the beak root
    b.carve({ on: head, at: P(s * 0.05, 0.08, 0.86), r: [0.012 * L, 0.014 * L, 0.028 * L], rot: qAxis([0, 1, 0], s * 0.3), region: 'nostril', blend: 0.008 * L })
  })
  // casque: the skull roof rising to the crest root, and the occiput behind
  b.mass({ on: head, shape: 'capsule', at: P(0, 0.21, 0.76), to: P(0, 0.29, 0.5), r: [0.035 * L, 0.075 * L], blend: 0.06 * L })
  b.mass({ on: head, shape: 'capsule', at: P(0, 0.29, 0.5), to: P(0, 0.2, 0.08), r: [0.07 * L, 0.04 * L], blend: 0.05 * L })
  b.mass({ on: head, at: P(0, 0.1, 0.03), r: [0.11 * L, 0.09 * L, 0.06 * L], blend: 0.04 * L })
  // a crisp keel down the middle of the face, from the crest root to the beak, so the blade grows out of the skull
  b.mass({ on: head, shape: 'wedge', at: P(0, 0.215, 0.5), to: P(0, 0.1, 0.86), r: [0.07 * L, 0.08 * L, 0.03 * L, 0.035 * L], up: V(0, 1, 0.15), round: 0.008 * L, blend: 0.03 * L })

  // lower jaw, modelled a little open and closed at rest
  const open = 0.04, hinge = [-0.04, 0.22], swing = (x, y, z) => {
    const dy = y - hinge[0], dz = zs(z) - hinge[1], co = Math.cos(open), si = Math.sin(open)
    return fr.P(x, hinge[0] + dy * co - dz * si, hinge[1] + dy * si + dz * co)
  }
  const jaw = b.chain({
    name: 'jaw', role: 'jaw', on: head, at: 0.2, joints: 1,
    points: [swing(0, -0.05, 0.22), swing(0, -0.115, 0.52), swing(0, -0.1, 0.74)],
    radius: [0.1, 0.075, 0.045].map(r => r * L), width: [1.25, 0.95, 0.8], height: [0.95, 0.8, 0.75], square: 0.3, blend: 0.06 * L,
    style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.8 }]
  })
  b.rest(jaw.base, [-open, 0, 0])
  b.pair(s => {
    // the angle of the jaw, and a mouth line that falls a little towards the back
    b.mass({ on: jaw, at: swing(s * 0.09, -0.1, 0.27), r: [0.04 * L, 0.06 * L, 0.08 * L], blend: 0.035 * L })
    b.carve({ on: head, shape: 'crease', at: P(s * 0.11, -0.04, 0.34), to: P(s * 0.07, -0.03, 0.82), r: 0.014 * L, depth: 0.008 * L, region: 'lip' })
  })
  // the beak: a deep keratin sheath over the front of the snout that ends in a hook
  b.part('claw', { on: head, at: P(0, -0.05 - 0.04 * hook, 0.96), dir: V(0, -1, 0.35), bend: V(0, 0, -1), length: (0.07 + 0.05 * hook) * L, radius: 0.03 * L, flat: 0.55, curve: 0.5, thin: 0, keel: 0.5, sink: 0.45, sides: 10, rings: 6, cuticle: 0, collar: false })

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
    'quills.count': count(0, 9, 7, 'Forearm feathers'),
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
      // thick enough on its own to stay flesh at herd detail, where small masses are dropped
      radius: [0.1, 0.112, 0.12, 0.118, 0.1].map(r => r * Math.max(bulk, 0.95)), width: [0.86, 0.78, 0.72, 0.76, 0.86], height: [1.35, 1.45, 1.55, 1.5, 1.4], square: 0.12,
      limits: [{ max: 0.18, twist: 0.08 }]
    })

    // rib cage: deep, narrow, highest over the shoulders
    muscle(b, spine, at(0.46, 0.04), [0, -0.12, 1], [0, 1, 0], [0.1 * bulk, 0.185 * bulk, 0.26 * BL], 0.07)
    // keel and prow of the chest
    b.mass({ on: spine, shape: 'wedge', at: at(0.3, -0.1 - 0.05 * bulk), to: at(0.68, -0.06 - 0.04 * bulk), r: [0.035 * bulk, 0.03, 0.03 * bulk, 0.045], up: [0, -1, 0.15], round: 0.006, blend: 0.04 })
    // belly: tucked up behind the ribs
    muscle(b, spine, at(0.15, -0.02), [0, 0.25, 1], [0, 1, 0], [0.078 * bulk, 0.095 * bulk, 0.15 * BL], 0.07)
    // pelvis and the bony hip crest
    muscle(b, spine, at(-0.04, 0.06), [0, 0.15, 1], [0, 1, 0], [0.095 * bulk, 0.1, 0.19], 0.06)
    b.pair(s => b.mass({ on: spine, at: add(at(0.02, 0.12), [s * 0.075 * bulk, 0, 0]), r: [0.03, 0.025, 0.07], blend: 0.035 }))
    // shoulder blades lying along the ribs
    b.pair(s => b.mass({ on: spine, shape: 'capsule', at: add(at(0.38, 0.17), [s * 0.06 * bulk, 0, 0]), to: add(at(0.56, 0.02), [s * 0.115 * bulk, 0, 0]), r: [0.03, 0.04], blend: 0.045 }))
    // epaxial muscle along the back
    b.mass({ on: spine, shape: 'capsule', at: at(-0.15, 0.12), to: at(0.5, 0.16), r: [0.05 * bulk, 0.055 * bulk], blend: 0.06 })
    // the groove behind the ribs and the flank hollow in front of the thigh
    b.pair(s => b.mass({ on: spine, shape: 'crease', at: add(at(0.26, 0.1), [s * 0.1 * bulk, 0, 0]), to: add(at(0.2, -0.12), [s * 0.085 * bulk, 0, 0]), r: 0.03, depth: 0.01 }))
    // hollows: the waist tucks up behind the ribs, the flank sinks in front of the hip, rib troughs show
    b.carve({ on: spine, at: at(0.08, -0.23), r: [0.14, 0.075, 0.16], blend: 0.05 })
    b.pair(s => {
      b.carve({ on: spine, at: add(at(0.1, 0.0), [s * 0.1 * bulk, 0, 0]), r: [0.03, 0.07, 0.085], blend: 0.035 })
      for (let i = 0; i < 4; i++) {
        const z = 0.36 + i * 0.085
        b.carve({ on: spine, shape: 'crease', at: add(at(z, 0.08), [s * 0.085 * bulk, 0, 0]), to: add(at(z - 0.05, -0.09), [s * 0.088 * bulk, 0, 0]), r: 0.016, depth: 0.006 })
      }
      // the hollow behind the shoulder blade
      b.carve({ on: spine, at: add(at(0.32, 0.08), [s * 0.1 * bulk, 0, 0]), r: [0.025, 0.05, 0.05], blend: 0.03 })
    })

    // --- tail: a stiff rudder, deep and narrow, straight to a fine point
    const TL = g('tail.length'), TD = g('tail.depth')
    const bow = rng.bell() * 0.02, tz = k => -0.18 * BL - k * 1.02 * TL, ty = k => hipY + 0.06 - 0.06 * k - 0.012 * Math.sin(k * Math.PI)
    const tail = b.chain({
      name: 'tail', role: 'tail', on: spine, at: 0, joints: 7,
      points: [0, 0.25, 0.5, 0.75, 1].map(k => [bow * Math.sin(k * Math.PI), ty(k), tz(k)]),
      radius: [0.07 * bulk, 0.044, 0.028, 0.016, 0.0045], width: [0.92, 0.78, 0.7, 0.68, 0.7], height: [1.5, 1.55 * TD, 1.5 * TD, 1.35 * TD, 1], blend: 0.08,
      limits: [{ max: 0.2, twist: 0.05 }]
    })
    // tail root muscle, high and deep
    muscle(b, tail, [0, ty(0.1) + 0.012, tz(0.1)], [0, 0.03, -1], [0, 1, 0], [0.06 * bulk, 0.095 * bulk, 0.18 * TL], 0.06)

    // --- legs: a long thigh hung from a high hip, Z-folded shin and a long metatarsus
    const feet = g('feet.size')
    const legs = b.pair((s, n) => {
      const x0 = 0.115 * bulk, hip = [s * x0, hipY, 0.02]
      const knee = [s * (x0 + 0.035), hipY * 0.71, 0.16 * LL], ankle = [s * (x0 + 0.02), hipY * 0.47, -0.09 * LL]
      const ball = [s * x0, 0.05, 0.02 * LL], toe = [s * x0, 0.026, 0.02 * LL + 0.25 * feet]
      const leg = b.chain({
        name: 'leg' + n, role: 'leg', on: spine, at: 0.2, points: [hip, knee, ankle, ball, toe],
        // the muscle bellies live in the chain's own profile, so they survive when a far or thin leg is drawn as a tube:
        // thigh, knee, calf, lean shin, broad ankle, slender metatarsus, ball of the foot, toe
        radius: [0.088, 0.105 * TH, 0.1 * TH, 0.084 * TH, 0.066, 0.076 * TH, 0.07, 0.058, 0.054, 0.046, 0.042, 0.042, 0.046, 0.038, 0.033, 0.029, 0.026].map(r => r * LIMB),
        width: [0.95, 0.9, 0.85, 0.8, 0.85, 0.82, 0.86, 0.9, 1.05, 0.92, 0.88, 0.95, 1.15, 1.1, 1.05, 1, 1],
        height: [1, 1.15, 1.25, 1.2, 1.05, 1.3, 1.25, 1.1, 1, 1.1, 1.2, 1.15, 0.85, 0.8, 0.75, 0.75, 0.75], blend: 0.06,
        limits: [{ max: 1.3, twist: 0.35 }, { axis: [1, 0, 0], min: -0.6, max: 1.35 }, { axis: [1, 0, 0], min: -1.45, max: 0.55 }, { axis: [1, 0, 0], min: -0.9, max: 1.1 }, { max: 0 }]
      })
      b.foot(leg, { radius: 0.026, kind: 'claw' })
      // thigh: the mass starts at the back line and fills down to the knee
      muscle(b, leg, add(mix(hip, knee, 0.42), [s * 0.022, 0, -0.01]), sub(knee, hip), [0, 0, 1], [0.095 * TH * bulk ** 0.5, 0.12 * TH, 0.22], 0.07)
      muscle(b, leg, add(hip, [s * 0.015, 0.06, -0.04]), [0, -0.25, 1], [0, 1, 0], [0.085 * TH, 0.1, 0.16 * TH], 0.07)
      // the hollow between thigh and ribs: the waist pinches in above the knee
      b.carve({ on: spine, shape: 'hollow', at: add(hip, [s * 0.02, -0.04, 0.2]), r: [0.07, 0.12, 0.09], depth: 0.03, dir: [0, 0, -1], lean: 0.5 })
      // the groove in front of the thigh that sets it off from the belly
      b.mass({ on: leg, shape: 'crease', at: add(hip, [s * 0.07, 0.07, 0.12]), to: add(knee, [s * 0.02, 0.05, 0.0]), r: 0.022, depth: 0.012 })
      // drumstick: calf high on the back of the shin, a tendon down to the heel
      muscle(b, leg, add(mix(knee, ankle, 0.24), [0, 0.008, -0.022]), sub(ankle, knee), [0, 0, -1], [0.058 * TH, 0.07 * TH, 0.135], 0.035)
      b.mass({ on: leg, shape: 'capsule', at: add(mix(knee, ankle, 0.4), [0, 0, -0.026]), to: add(ankle, [0, 0.014, -0.028]), r: [0.02, 0.016], blend: 0.03 })
      // kneecap and the pad under the ball of the foot
      b.mass({ on: leg, at: add(knee, [0, 0, 0.03]), r: [0.035, 0.032, 0.028], blend: 0.025 })
      b.mass({ on: leg, at: add(ball, [0, 0.008, 0.005]), r: [0.038, 0.025, 0.04], blend: 0.02 })
      return { leg, hip, knee, ankle, ball, toe, s }
    })

    // --- neck: leaves the chest steeply, an S that carries the head forward
    const NL = g('neck.length') * allo.neck / REF.neck, NC = g('neck.curve')
    const n0 = at(0.68, 0.08)
    const neckPts = [n0, add(n0, [0, 0.15 * NL, 0.06 + 0.04 * NC]), add(n0, [0, 0.27 * NL, 0.1 + 0.02 * NC]), add(n0, [0, 0.35 * NL, 0.15 - 0.01 * NC])]
    const neck = b.chain({
      name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: neckPts, up: [0, 0.3, -1],
      radius: [0.108 * bulk, 0.08, 0.072, 0.068], width: [0.95, 0.9, 0.9, 0.95], height: [1.4, 1.4, 1.3, 1.2], blend: 0.08,
      limits: [{ max: 0.55, twist: 0.3 }]
    })
    // throat: deep and pale under the jaw, the muscle that holds the neck up behind
    muscle(b, neck, add(mix(neckPts[0], neckPts[2], 0.5), [0, -0.02, 0.05]), sub(neckPts[2], neckPts[0]), [0, 0, 1], [0.06, 0.065, 0.15], 0.06)
    muscle(b, neck, add(mix(neckPts[0], neckPts[2], 0.4), [0, 0, -0.06]), sub(neckPts[2], neckPts[0]), [0, 0, -1], [0.065 * bulk, 0.05, 0.16], 0.06)
    // a cord each side from behind the jaw down to the point of the chest
    b.pair(s => b.mass({ on: neck, shape: 'capsule', at: add(neckPts[3], [s * 0.05, -0.03, 0.0]), to: add(at(0.7, -0.04), [s * 0.075 * bulk, 0, 0]), r: [0.02, 0.032], blend: 0.03 }))

    // --- head
    const HL = 0.4 * HEAD * (1 + young * 0.25), headPitch = 0.42 - 0.1 * NC
    const h = sickleHead(b, neck, { length: HL, pitch: headPitch, snout: g('snout.length'), hook: g('beak.hook'), eye: EYE })
    const P = h.point

    // --- the sickle crest: a laterally flattened bone blade from the brow, sweeping back over the neck
    const CS = g('horns.size') * ORN * (1 - young * 0.55), sweep = g('crest.sweep'), rake = g('crest.rake')
    const a0 = 0.42 + rake, up0 = norm([rng.bell() * 0.015, Math.cos(a0), -Math.sin(a0)]), CR = 0.098 * Math.sqrt(CS) * HEAD
    // seat the root a measured depth under the skull roof, so the blade grows out of bone, not out of the air
    const roof = skinHit(b, [h.head], P(0, 0.08, 0.53), up0, 0.6), root = add(roof, up0.map(v => -v * CR * 0.55))
    b.part('horn', { on: h.head, at: root, dir: up0, bend: [0, -Math.sin(a0), -Math.cos(a0)], length: 0.8 * CS * HEAD, radius: CR, flat: 0.27,
      curve: 1.3 * sweep, curl: -0.05, thin: -0.5, base: 0.3, ridge: 0.045, ridges: 13, keel: 0.3, sink: 0.3, sides: 12, rings: 24, collar: { width: 0.55, height: 0.15 } })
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
      // ragged proto-feather plumes in clumps, longest at the nape, sweeping back down the neck
      b.part('tuft', { on: neck, from: 0.02, to: 1, theta: 0, spread: 1.0, length: [0.14 * ML, 0.26 * ML, 0.34 * ML, 0.36 * ML], width: 0.026, spacing: 0.011, lift: 0.7, droop: 0.1, curl: 0.3, clump: 0.55, jitter: 0.6, count: 220 })
      b.part('tuft', { on: h.head, from: 0.0, to: 0.4, theta: 0, spread: 0.9, length: [0.3 * ML, 0.18 * ML], width: 0.024, spacing: 0.011, lift: 0.4, droop: 0.1, curl: 0.3, clump: 0.7, jitter: 0.5, count: 40, flow: -1 })
    }

    // --- dorsal serration from the shoulders to the tail tip
    const SS = g('spines.size') * ORN
    // low triangular scutes; the radius never exceeds 40% of the length, so each stays a clean blade
    const scute = (on, t, len) => { if (len > 0.01) b.part('spine', { on, t, theta: 0, lean: -0.95, length: len, radius: Math.min(0.012, len * 0.35), flat: 0.3, sides: 4, rings: 3, collar: false }) }
    if (SS > 0.05) {
      for (let i = 0; i < 11; i++) scute(spine, 0.92 - i * 0.085, 0.042 * SS)
      for (let i = 0; i < 18; i++) { const t = 0.03 + i * 0.053; scute(tail, t, 0.04 * SS * (1 - t * 0.6)) }
    }

    // --- arms: folded and raptorial. Upper arm back along the ribs, forearm forward, hand hanging
    const AL = g('arms.length'), CL = g('claws.size')
    const arms = b.pair((s, n) => {
      const sh = add(at(0.56, -0.04), [s * 0.1 * bulk, 0, 0]), lean = rng.bell() * 0.02
      const el = [s * 0.14 * bulk, sh[1] - 0.07 * AL + lean, sh[2] - 0.21 * AL]
      const wr = [s * 0.135 * bulk, el[1] - 0.04 * AL - lean, el[2] + 0.31 * AL]
      const kn = [s * 0.128 * bulk, wr[1] - 0.13 * AL, wr[2] - 0.03 * AL]
      const arm = b.chain({
        name: 'arm' + n, role: 'arm', on: spine, at: 0.8, points: [sh, el, wr, kn],
        // biceps and forearm bellies in the profile: the arm is often drawn as a tube
        radius: [0.048, 0.055, 0.05, 0.042, 0.04, 0.048, 0.045, 0.036, 0.028, 0.026, 0.026, 0.024, 0.022].map(r => r * LIMB),
        width: [0.9, 0.9, 0.9, 0.85, 0.85, 0.9, 0.85, 0.85, 0.9, 1, 1.15, 1.25, 1.25], height: [1.1, 1.2, 1.2, 1.15, 1.1, 1.25, 1.2, 1.1, 1.1, 1, 0.9, 0.85, 0.8], blend: 0.045,
        limits: [{ max: 1.2, twist: 0.4 }, { axis: [1, 0, 0], min: -1.3, max: 0.5 }, { axis: [1, 0, 0], min: -1.0, max: 0.8 }, { max: 0 }]
      })
      // biceps, and the forearm flexor that swells below the elbow
      muscle(b, arm, mix(sh, el, 0.45), sub(el, sh), [0, -1, 0], [0.04, 0.045, 0.11], 0.035)
      muscle(b, arm, add(mix(el, wr, 0.28), [0, -0.012, 0]), sub(wr, el), [0, -1, 0], [0.04, 0.048, 0.13], 0.03)
      b.mass({ on: arm, at: add(el, [0, 0, -0.015]), r: [0.026, 0.028, 0.026], blend: 0.02 })
      // three fingers; claws are long sickles that hang and hook back
      for (let k = 0; k < 3; k++) {
        const spread = (k - 1), fl = (k === 1 ? 0.075 : 0.06) * AL
        const base = add(kn, [s * spread * 0.014, 0.008, 0.012])
        const mid = add(base, [s * spread * 0.006, -fl * 0.6, -fl * 0.05]), tip = add(base, [s * spread * 0.01, -fl, -fl * 0.25])
        const f = b.chain({ name: `finger${k}${n}`, role: 'digit', build: 'sweep', on: arm, at: 1, joints: 1, points: [base, mid, tip], radius: [0.012, 0.0095, 0.0075], style: { sides: 6 },
          limits: [{ axis: [1, 0, 0], min: -0.5, max: 1.2 }] })
        b.part('claw', { on: f, at: tip, dir: norm([0, -1, 0.15]), bend: [0, 0, -1], length: (k === 1 ? 0.14 : 0.1) * CL, radius: (k === 1 ? 0.013 : 0.011) * CL, flat: 0.6, curve: 2.2, sharp: 1.25, sides: 6, rings: 8, joint: f.tip, sink: 0.3 })
      }
      // a fringe of stiff feathers trailing from the underside of the forearm
      const nq = g('quills.count')
      if (nq > 0) b.part('tuft', { on: arm, from: 0.36, to: 0.64, theta: Math.PI, spread: 0.9, length: [0.06 * ORN, 0.1 * ORN, 0.07 * ORN], width: 0.011, lift: 0.25, droop: 0.7, curl: 0.1, clump: 0.65, count: 6 + nq * 3 })
      return { arm, sh, el, wr, kn }
    })

    // --- feet: three long forward toes on knuckle pads, and a hooked hallux behind
    for (const L of legs) {
      const { leg, ball, toe, s } = L, fl = 0.25 * feet
      for (const k of [-1, 1]) {
        const len = fl * 0.78, a = 0.5
        const base = add(ball, [-s * k * 0.02, -0.01, 0.005])
        const tip = [base[0] - s * k * Math.sin(a) * len, 0.02, base[2] + Math.cos(a) * len]
        const mid = [lerp(base[0], tip[0], 0.5), 0.036, lerp(base[2], tip[2], 0.5)]
        const tc = b.chain({ name: `toe${k > 0 ? 'In' : 'Out'}${s > 0 ? '.L' : '.R'}`, role: 'digit', build: 'sweep', on: leg, at: 0.8, joints: 1, points: [base, mid, tip], radius: [0.029, 0.022, 0.015].map(r => r * LIMB), style: { sides: 7 },
          limits: [{ axis: [1, 0, 0], min: -0.6, max: 0.8 }] })
        b.part('claw', { on: tc, at: add(tip, [0, 0.004, 0]), dir: norm([-s * k * 0.4, -0.15, 1]), bend: [0, -1, 0], length: 0.08 * CL ** 0.5, radius: 0.017, curve: 1.4, sharp: 1.2, sides: 6, rings: 5, joint: tc.tip, sink: 0.3 })
      }
      b.part('claw', { on: leg, at: add(toe, [0, 0.004, 0]), dir: norm(sub(toe, ball)), bend: [0, -1, 0], length: 0.095 * CL ** 0.5, radius: 0.019, curve: 1.4, sharp: 1.2, sides: 6, rings: 5, sink: 0.3, joint: leg.tip })
      // hallux: a hooked claw behind the ball of the foot
      const hx = add(ball, [-s * 0.018, 0.035, -0.04])
      b.part('claw', { on: leg, at: hx, dir: norm([-s * 0.25, -0.35, -1]), bend: [0, -1, 0], length: 0.075 * CL ** 0.5, radius: 0.015, curve: 1.5, sharp: 1.2, sides: 6, rings: 5, sink: 0.3, joint: leg.joints[3] })
    }

    b.socket('saddle', { on: spine, t: 0.45, at: at(0.3, 0.2), dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.6, at: at(0.42, 0.02), dir: [0, 0, 1] })
    b.socket('strike', { on: arms[0].arm, t: 1, dir: [0, 0, 1] })
    b.info.gait = { style: 'biped' }
    b.info.signature = 'slash'
    b.info.crest = { at: crest.root, dir: crest.dir }
  },

  skin(g, ctx) {
    const arch = ctx.genome.archetype, asked = ctx.genome.skin?.scheme
    const look = LOOKS[arch] ?? LOOKS.redscythe
    // Each archetype has its own muted, measured colours, unless the genome names a scheme or a planet's light repaints it.
    const own = !asked && !ctx.planet
    const pal = palette({ scheme: asked ?? look.scheme, seed: ctx.genome.seed, planet: ctx.planet, niche: 'hunter', roles: own ? look.roles : { sclera: 0x1a1512 } })
    const cover = g('stripes.cover')
    return {
      scheme: pal.scheme, palette: pal.roles, covering: look.covering ?? 'scale',
      patterns: look.patterns(cover)
    }
  }
})
