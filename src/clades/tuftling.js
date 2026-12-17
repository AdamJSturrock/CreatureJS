// Tuftling: a small round hopper. Plush pear-shaped body over coiled haunches,
// bony naked shins and long feet, a round head with large dark eyes in a pale
// mask, two pairs of veined leaf ears and a looping tail that ends in a glowing
// seed head. Built in hip-height units of the type specimen: the hip joint
// stands 0.63 above the ground and the nose reaches about 0.77 forward.

import { defineClade, gene, count } from '../genome/genome.js'
import { allometry } from '../genome/allometry.js'
import { add, sub, norm, mix, lerp, qLook, perp, cross, scale } from '../core/math.js'
import { headFrame, cameraEye } from './kit/head.js'
import { palette } from '../skin/palette.js'

const TYPICAL = 0.3
const REF = allometry(TYPICAL)
// Skin scheme of each archetype. 'emberwisp' is the grizzled agouti of the type specimen.
const SCHEMES = { emberwisp: 'emberwisp', frostmote: 'tundra', duskhopper: 'dusk', sandleaf: 'desert', mossling: 'lichen' }
// Glow of the seed head by archetype, as hex.
const GLOW = { emberwisp: 0xffc46a, frostmote: 0x9fe8ff, duskhopper: 0xff9ad0, sandleaf: 0xffd890, mossling: 0xc8ff8a }

function muscle(b, on, at, dir, front, r, blend) {
  const d = norm(dir)
  b.mass({ on, at, r, rot: qLook(d, perp(front, d)), blend: blend ?? Math.min(...r) * 0.7 })
}

// A leaf ear: two rim chains from one root that part and meet again at a pointed tip,
// with a veined membrane between them. The lead rim carries the ear's bone.
function leafEar(b, head, name, n, root, dir, out, { length: L, width: W, curl = 0.25, rim = 0.007, fur = 1 }) {
  const d = norm(dir), o = norm(perp(out, d)), up = norm(cross(d, o))
  const at = (s, w) => {
    // the midrib bows a little and the tip recurves
    const bow = Math.sin(Math.PI * s) * 0.06 * L, hook = s ** 3 * curl * L * 0.18
    return add(add(add(root, scale(d, s * L)), scale(up, bow - hook)), scale(o, w))
  }
  const half = s => W / 2 * Math.sin(Math.PI * Math.min(1, s ** 0.8)) ** 0.9
  const sl = [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1]
  const lead = b.chain({ name: name + n, role: 'ear', build: 'sweep', on: head, at: 0.3, joints: 1,
    points: sl.map(s => add(at(s, 0), scale(up, half(s)))), radius: [rim * 1.4, rim * 0.8, rim * 0.6, rim * 0.45, rim * 0.25], style: { sides: 5, ignoreSize: true },
    limits: [{ max: 0.6, twist: 0.3 }] })
  const trail = b.chain({ name: name + 'Rim' + n, role: 'earRim', build: 'sweep', on: lead, at: 0, joints: 1,
    points: sl.map(s => sub(at(s, 0), scale(up, half(s)))), radius: [rim * 1.4, rim * 0.8, rim * 0.6, rim * 0.45, rim * 0.25], style: { sides: 5, ignoreSize: true } })
  // a midrib down the middle, so the leaf folds a little along it and its veins run out to the rims
  const rib = b.chain({ name: name + 'Rib' + n, role: 'earRim', build: 'sweep', on: lead, at: 0, joints: 1,
    points: sl.map(s => add(at(s, 0), scale(o, 0.03 * W * Math.sin(Math.PI * s)))), radius: [rim * 2, rim * 1.3, rim, rim * 0.7, rim * 0.3], style: { sides: 5, ignoreSize: true } })
  b.part('membrane', { on: lead, edges: [{ chain: lead.id }, { chain: rib.id }, { chain: trail.id }], rows: 16, cols: 6, scallop: 0, billow: 0.1, veins: 4, vein: 2.8, thickness: 0.004 })
  // fur creeps up the back of the ear from the skull and fringes the rims near the root
  for (const c of [lead, trail]) b.part('tuft', { on: c, from: 0, to: 0.32, theta: 0, spread: 3.1, length: [0.05 * fur, 0.03 * fur], width: 0.009, lift: 0.25, droop: 0.1, clump: 0.5, count: 18, flow: 1 })
  return { lead, trail, rib }
}

export default defineClade({
  id: 'tuftling', name: 'Tuftling', medium: 'land', measure: 'length', niche: 'grazer',
  size: { min: 0.1, max: 0.8, typical: TYPICAL },
  temper: { bold: 0.2, calm: 0.35, curious: 0.8, social: 0.85 },
  genes: {
    'body.bulk': gene(0.86, 1.22, 1),
    'body.pitch': gene(-0.12, 0.15, 0, 'Uprightness'),
    'legs.length': gene(0.85, 1.2, 1),
    'thighs.size': gene(0.85, 1.2, 1, 'Haunch size'),
    'feet.size': gene(0.85, 1.25, 1),
    'arms.length': gene(0.8, 1.2, 1),
    'neck.length': gene(0.8, 1.2, 1),
    'head.size': gene(0.88, 1.15, 1),
    'snout.length': gene(0.8, 1.2, 1),
    'eyes.size': gene(0.86, 1.14, 1),
    'ears.size': gene(0.55, 1.25, 1, 'Ear length'),
    'ears.width': gene(0.75, 1.3, 1, 'Ear breadth'),
    'ears.lift': gene(-0.25, 0.35, 0, 'Ear carriage'),
    'ears.pairs': count(1, 2, 2, 'Ear pairs'),
    'tail.length': gene(0.7, 1.3, 1),
    'tail.curl': gene(0.3, 1.2, 1, 'Tail loop'),
    'tuft.size': gene(0.4, 1.5, 1, 'Seed head size'),
    'glow.strength': gene(0, 1, 0.7, 'Seed head glow'),
    'whiskers.length': gene(0.4, 1.3, 1),
    'fur.length': gene(0.5, 1.4, 1, 'Fur length'),
    'mask.cover': gene(0.2, 1, 0.6, 'Face mask'),
    'stripes.cover': gene(0, 0.8, 0.35, 'Tabby stripes')
  },
  archetypes: [
    { name: 'emberwisp', size: 0.3, genes: {} },
    { name: 'frostmote', size: 0.24, genes: { 'body.bulk': 1.2, 'legs.length': 0.88, 'thighs.size': 1.12, 'ears.size': 0.62, 'ears.width': 0.85, 'ears.lift': -0.15, 'tail.length': 0.75, 'tuft.size': 1.3, 'fur.length': 1.4, 'whiskers.length': 0.7, 'snout.length': 0.85, 'stripes.cover': 0.05 } },
    { name: 'duskhopper', size: 0.34, genes: { 'body.bulk': 0.92, 'eyes.size': 1.14, 'ears.size': 1.2, 'ears.width': 0.85, 'ears.lift': 0.25, 'legs.length': 1.12, 'tail.length': 1.2, 'tail.curl': 1.15, 'glow.strength': 1, 'mask.cover': 0.9, 'stripes.cover': 0.15 } },
    { name: 'sandleaf', size: 0.28, genes: { 'body.bulk': 0.9, 'ears.size': 1.25, 'ears.width': 1.3, 'ears.lift': 0.1, 'legs.length': 1.18, 'feet.size': 1.22, 'tail.length': 1.25, 'fur.length': 0.6, 'tuft.size': 0.8, 'stripes.cover': 0.5 } },
    { name: 'mossling', size: 0.4, genes: { 'body.bulk': 1.08, 'body.pitch': -0.08, 'ears.size': 0.8, 'ears.pairs': 1, 'ears.width': 1.2, 'legs.length': 0.95, 'tail.curl': 0.5, 'tuft.size': 0.7, 'glow.strength': 0.4, 'mask.cover': 0.35, 'stripes.cover': 0.7 } }
  ],

  grow(b, g, ctx) {
    const allo = ctx.allo, rng = ctx.rng('body')
    const young = allo.young ?? 0
    const LIMB = allo.limb / REF.limb, HEAD = (allo.head / REF.head) * g('head.size'), EYE = (allo.eye / REF.eye) ** 0.5 * g('eyes.size')
    const ORN = allo.ornament ?? 1, APP = allo.appendage ?? 1
    const bulk = g('body.bulk') * (allo.bulk ?? 1) ** 0.5, LL = g('legs.length') * (1 - young * 0.1), TH = g('thighs.size'), FUR = g('fur.length')
    const pitch = g('body.pitch')
    const hipY = 0.63 * LL

    // --- body: a tilted pear, heavy at the bottom over the haunches
    const tilt = (z, y) => { const c = Math.cos(pitch), s = Math.sin(pitch); z += 0.07; return [0, hipY + (y - 0.63) * c + z * s, z * c - (y - 0.63) * s] }
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 4,
      points: [tilt(-0.12, 0.68), tilt(0.03, 0.78), tilt(0.18, 0.92), tilt(0.32, 1.05)],
      radius: [0.22, 0.25, 0.23, 0.19].map(r => r * bulk), width: [1.0, 1.02, 0.98, 0.95], height: [0.98, 1.0, 1.0, 1.0], square: 0.05,
      limits: [{ max: 0.25, twist: 0.1 }]
    })
    // the low, round belly and the soft chest above it
    muscle(b, spine, tilt(0.2, 0.84), [0, 0.6, 1], [0, 1, 0], [0.23 * bulk, 0.21 * bulk, 0.24 * bulk], 0.1)
    muscle(b, spine, tilt(0.4, 0.96), [0, 0.8, 0.6], [0, 0, 1], [0.17 * bulk, 0.18 * bulk, 0.16 * bulk], 0.08)
    // rump
    muscle(b, spine, tilt(-0.1, 0.72), [0, 0.5, 1], [0, 1, 0], [0.19 * bulk, 0.17 * bulk, 0.14 * bulk], 0.08)
    // shoulders over the little arms
    b.pair(s => b.mass({ on: spine, at: add(tilt(0.3, 1.04), [s * 0.12 * bulk, 0, 0]), r: [0.07, 0.09, 0.08], blend: 0.06 }))

    // --- neck: short and thick, the head sits forward on it
    const NL = g('neck.length')
    const n0 = tilt(0.33, 1.07)
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [n0, add(n0, [0, 0.09 * NL, 0.05]), add(n0, [0, 0.15 * NL, 0.1])],
      radius: [0.17 * bulk, 0.15, 0.14], width: [1, 0.98, 0.98], height: [1, 1, 1], blend: 0.08, up: [0, 0.4, -1], limits: [{ max: 0.6, twist: 0.4 }] })

    // --- head: round skull, short muzzle, big eyes in a pale mask
    const HL = 0.35 * HEAD * (1 + young * 0.18), SN = g('snout.length')
    const fr = headFrame(neck, { length: HL, pitch: 0.18 })
    const zs = z => z <= 0.62 ? z : 0.62 + (z - 0.62) * SN
    const P = (x, y, z) => fr.P(x, y, zs(z)), V = fr.V
    const head = b.chain({
      name: 'head', role: 'head', on: neck, at: 1, joints: 1,
      points: [P(0, 0.06, 0), P(0, 0.12, 0.28), P(0, 0.07, 0.56), P(0, -0.04, 0.77), P(0, -0.08, 0.89)],
      radius: [0.3, 0.4, 0.35, 0.2, 0.085].map(r => r * HL), width: [0.95, 1.0, 1.0, 0.88, 0.8], height: [0.95, 0.96, 0.92, 0.84, 0.8], square: 0.04, blend: 0.1 * HL
    })
    // cheeks, the muzzle pad and nose
    b.pair(s => {
      b.mass({ on: head, at: P(s * 0.25, -0.1, 0.56), r: [0.14 * HL, 0.15 * HL, 0.17 * HL], blend: 0.08 * HL })
      b.mass({ on: head, at: P(s * 0.08, -0.09, 0.86), r: [0.09 * HL, 0.08 * HL, 0.09 * HL], blend: 0.05 * HL })
      // brow: just enough to shade the top of the eye
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.17, 0.28, 0.66), to: P(s * 0.3, 0.24, 0.48), r: [0.04 * HL, 0.035 * HL], blend: 0.05 * HL })
      b.carve({ on: head, at: P(s * 0.035, -0.035, 0.985), r: [0.018 * HL, 0.014 * HL, 0.02 * HL], region: 'nostril', blend: 0.008 * HL })
    })
    b.mass({ on: head, at: P(0, -0.03, 0.95), r: [0.06 * HL, 0.05 * HL, 0.045 * HL], blend: 0.03 * HL })
    // a small jaw under the muzzle, closed at rest
    const open = 0.12, hinge = [-0.14, 0.45]
    const sw = (x, y, z) => { const dy = y - hinge[0], dz = zs(z) - hinge[1], co = Math.cos(open), si = Math.sin(open); return fr.P(x, hinge[0] + dy * co - dz * si, hinge[1] + dy * si + dz * co) }
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.4, joints: 1, points: [sw(0, -0.14, 0.45), sw(0, -0.19, 0.7), sw(0, -0.16, 0.86)],
      radius: [0.12, 0.08, 0.045].map(r => r * HL), width: [1.3, 1.0, 0.8], height: [0.7, 0.65, 0.6], blend: 0.06 * HL,
      style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.5 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: head, all: true, at: sw(0, -0.15, 0.7), r: [0.05 * HL, 0.02 * HL, 0.12 * HL], region: 'mouth', blend: 0.01 * HL })
    b.pair(s => b.carve({ on: head, shape: 'crease', at: P(s * 0.12, -0.15, 0.72), to: P(s * 0.035, -0.12, 0.93), r: 0.012 * HL, depth: 0.008 * HL, region: 'lip' }))
    const c = { b, P, V, L: HL, head, temper: 'calm' }
    const eyes = b.pair((s, n) => cameraEye(c, s, n, [0.25, 0.1, 0.6], [0.68, 0.06, 0.73], 0.15 * EYE, 'round'))
    // a dark eye: the pupil fills most of the iris, so it reads wet and black, never staring
    for (const e of eyes) b.parts[e.part].pupilSize = 0.62
    b.focus(P(0, 0.05, 0.6), 0.6 * HL, 2.2)
    b.socket('mouth', { on: jaw, at: sw(0, -0.15, 0.86), dir: fr.F })
    b.socket('eyes', { on: head, at: P(0, 0.1, 0.6), dir: fr.F })
    b.socket('muzzle', { on: head, at: P(0, -0.05, 1), dir: fr.F })

    // whiskers: a drooping fan from each side of the muzzle
    const WL = g('whiskers.length') * ORN ** 0.5
    if (WL > 0.1) b.pair(s => {
      for (let i = 0; i < 7; i++) {
        const f = i / 6, at = P(s * 0.12, -0.04 - f * 0.07, 0.86 - f * 0.05)
        b.part('spine', { on: head, at, dir: V(s * (0.75 + f * 0.2), 0.1 - f * 0.45, 0.6 - f * 0.3), bend: V(0, -1, -0.3), length: (0.3 - f * 0.08) * WL * HL / 0.42, radius: 0.0022, flat: 1, curve: 0.5, thin: 0.6, sides: 3, rings: 5, collar: false })
      }
    })

    // --- ears: one or two pairs of leaf pinnae from the back of the crown
    const ES = g('ears.size') * APP * (1 - young * 0.15), EW = g('ears.width'), lift = g('ears.lift'), pairs = g('ears.pairs')
    b.pair((s, n) => {
      // the base of the ear: a soft furred cup on the skull
      b.mass({ on: head, at: P(s * 0.2, 0.32, 0.26), r: [0.09 * HL, 0.1 * HL, 0.12 * HL], blend: 0.06 * HL })
      const big = leafEar(b, head, 'earLow', n, P(s * 0.22, 0.3, 0.24), V(s * 0.36, -0.06 + lift, -1), [s, 0.25, 0], { length: 1.45 * ES, width: 0.34 * ES * EW, curl: 0.35, fur: FUR })
      void big
      if (pairs > 1) leafEar(b, head, 'earHigh', n, P(s * 0.12, 0.38, 0.3), V(s * 0.26, 0.2 + lift, -1), [s, 0.1, 0.2], { length: 1.05 * ES, width: 0.25 * ES * EW, curl: 0.5, fur: FUR })
    })

    // --- arms: tiny and tucked against the chest
    const AL = g('arms.length')
    b.pair((s, n) => {
      const sh = add(tilt(0.38, 0.95), [s * 0.13 * bulk, 0, 0]), el = [s * 0.15 * bulk, sh[1] - 0.08 * AL, sh[2] - 0.03 * AL]
      const wr = [s * 0.11 * bulk, el[1] - 0.01 * AL, el[2] + 0.1 * AL], tip = [s * 0.09 * bulk, wr[1] - 0.045 * AL, wr[2] + 0.03 * AL]
      const arm = b.chain({ name: 'arm' + n, role: 'arm', on: spine, at: 0.9, points: [sh, el, wr, tip], radius: [0.04, 0.03, 0.022, 0.02].map(r => r * LIMB), blend: 0.05,
        limits: [{ max: 1.1, twist: 0.4 }, { axis: [1, 0, 0], min: -1.2, max: 0.6 }, { axis: [1, 0, 0], min: -0.9, max: 0.9 }, { max: 0 }] })
      for (let k = 0; k < 4; k++) b.part('claw', { on: arm, at: add(tip, [s * (k - 1.5) * 0.008, -0.008, 0.006]), dir: [0, -1, 0.4], bend: [0, 0, -1], length: 0.018, radius: 0.0035, curve: 0.9, sides: 5, rings: 3, joint: arm.tip, collar: false })
    })

    // --- legs: haunches high on the body, then bare bony shins and long feet
    const FS = g('feet.size')
    b.pair((s, n) => {
      const x0 = 0.2 * bulk, hip = [s * x0, hipY, 0], knee = [s * (x0 + 0.03), hipY * 0.76, 0.16 * LL]
      const ankle = [s * (x0 - 0.01), hipY * 0.54, -0.14 * LL], ball = [s * (x0 - 0.02), 0.035, -0.04 * LL], toe = [s * (x0 - 0.02), 0.014, -0.04 * LL + 0.21 * FS]
      const leg = b.chain({ name: 'leg' + n, role: 'leg', on: spine, at: 0.15, points: [hip, knee, ankle, ball, toe],
        // knee knob, a slender bare shin, a knobbly ankle, a thin metatarsus and the ball of the foot, in the chain's own profile
        radius: [0.1, 0.075, 0.052, 0.04, 0.045, 0.036, 0.032, 0.03, 0.036, 0.029, 0.026, 0.025, 0.029, 0.024, 0.02, 0.018, 0.016].map(r => r * LIMB),
        width: [1, 0.95, 0.9, 0.85, 0.95, 0.85, 0.8, 0.85, 1.1, 0.95, 0.9, 0.95, 1.15, 1.1, 1.1, 1.1, 1.1], height: [1, 1.05, 1.1, 1.1, 1.05, 1.15, 1.15, 1.1, 1, 1.1, 1.15, 1.1, 0.8, 0.75, 0.7, 0.7, 0.7], blend: 0.05,
        limits: [{ max: 1.4, twist: 0.35 }, { axis: [1, 0, 0], min: -0.5, max: 1.6 }, { axis: [1, 0, 0], min: -1.6, max: 0.5 }, { axis: [1, 0, 0], min: -1.0, max: 1.2 }, { max: 0 }] })
      b.foot(leg, { radius: 0.014, kind: 'paw' })
      // the haunch: a big round thigh that starts high on the back
      muscle(b, leg, add(mix(hip, knee, 0.3), [s * 0.03, 0.04, -0.03]), sub(knee, hip), [0, 0, 1], [0.13 * TH * bulk ** 0.5, 0.2 * TH, 0.19 * TH], 0.09)
      // bony shin: a tendon behind and a knob at the heel
      b.mass({ on: leg, shape: 'capsule', at: add(mix(knee, ankle, 0.3), [0, 0, -0.012]), to: add(ankle, [0, 0.01, -0.016]), r: [0.012, 0.009], blend: 0.012 })
      b.mass({ on: leg, at: add(ankle, [0, 0.0, -0.012]), r: [0.022, 0.026, 0.022], blend: 0.012 })
      b.mass({ on: leg, at: add(ball, [0, 0.006, 0.004]), r: [0.03, 0.018, 0.03], blend: 0.012 })
      // four long splayed toes
      for (let k = 0; k < 4; k++) {
        const a = (k - 1.5) / 1.5 * 0.48, len = 0.2 * FS * (k === 0 || k === 3 ? 0.72 : 1)
        const base = add(ball, [s * (k - 1.5) * 0.012, -0.008, 0.01])
        const tipP = [base[0] + s * Math.sin(a) * len, 0.012, base[2] + Math.cos(a) * len], mid = [lerp(base[0], tipP[0], 0.5), 0.024, lerp(base[2], tipP[2], 0.5)]
        const t = b.chain({ name: `toe${k}${n}`, role: 'digit', build: 'sweep', on: leg, at: 0.8, joints: 1, points: [base, mid, tipP], radius: [0.013, 0.01, 0.007].map(r => r * LIMB), style: { sides: 6 },
          limits: [{ axis: [1, 0, 0], min: -0.6, max: 0.8 }] })
        b.part('claw', { on: t, at: tipP, dir: norm([s * Math.sin(a), -0.3, Math.cos(a)]), bend: [0, -1, 0], length: 0.026, radius: 0.005, curve: 1, sides: 5, rings: 3, joint: t.tip, collar: false })
      }
      // the fur stops in a cuff at the knee; below it the leg is bare
      b.part('tuft', { on: leg, from: 0.14, to: 0.3, theta: 0, spread: 3.1, length: 0.05 * FUR, width: 0.012, lift: 0.5, droop: 0.4, clump: 0.6, count: 30, flow: 1 })
    })

    // --- tail: thin and bare, dropping low behind and looping up to the seed head
    const TL = g('tail.length') * 0.88, TC = g('tail.curl')
    const t0 = tilt(-0.16, 0.66), tp = (z, y) => [0, y, z]
    const tail = b.chain({ name: 'tail', role: 'tail', build: 'sweep', on: spine, at: 0, joints: 8,
      points: [t0, tp(t0[2] - 0.22 * TL, 0.52), tp(t0[2] - 0.5 * TL, 0.44), tp(t0[2] - 0.76 * TL, 0.46 + 0.04 * TC), tp(t0[2] - 0.92 * TL, 0.52 + 0.18 * TC), tp(t0[2] - 0.92 * TL + 0.02, 0.6 + 0.34 * TC), tp(t0[2] - 0.88 * TL + 0.02, 0.62 + 0.42 * TC)],
      radius: [0.045, 0.024, 0.02, 0.017, 0.015, 0.013, 0.012], style: { sides: 8, ignoreSize: true },
      limits: [{ max: 0.45, twist: 0.1 }] })
    // the seed head: glowing filaments in a wide fan with a bright bead at each tip
    const TS = g('tuft.size') * ORN, glow = g('glow.strength'), tip = tail.point(1), td = tail.dir(1)
    const side = norm(cross(td, [1, 0, 0])), n = Math.round(56 + 40 * TS), slot = glow > 0.15 ? 'gel' : 'strand'
    for (let i = 0; i < n; i++) {
      const u = rng.next(), a = (u - 0.5) * 3.8, ring = rng.next() * 2 * Math.PI, k = 0.35 + 0.65 * rng.next()
      const d = norm(add(add(scale(td, Math.cos(a)), scale(side, Math.sin(a) * Math.cos(ring))), [Math.sin(a) * Math.sin(ring) * 0.8, 0, 0]))
      const len = 0.36 * TS * k
      b.part('spine', { on: tail, at: tip, dir: d, bend: [0, -1, 0], length: len, radius: 0.0055, flat: 1, curve: 0.25 * rng.next(), thin: 0.3, sides: 3, rings: 4, slot, collar: false, joint: tail.tip })
      if (i % 2 === 0) b.part('spine', { on: tail, at: add(tip, scale(d, len * 0.97)), dir: d, length: 0.016, radius: 0.0075, blunt: 0.9, flat: 1, sides: 5, rings: 3, slot, collar: false, joint: tail.tip })
    }
    b.mass({ on: tail, at: tip, r: 0.024 * Math.sqrt(TS), blend: 0.012 })
    // the soft core of the seed head: glowing locks that spray out of the tip
    b.part('tuft', { on: tail, from: 0.9, to: 1, theta: 0, spread: 3.1, length: [0.1 * TS, 0.2 * TS], width: 0.012, lift: 0.9, spray: 0.85, droop: 0.05, curl: 0.4, clump: 0.3, count: 60, slot })

    // --- fur: a soft bib on the chest and ruffs on the cheeks break the outline; the back and haunches are shaggy
    b.part('tuft', { on: spine, from: 0.05, to: 0.95, theta: 0, spread: 2.2, length: [0.035 * FUR, 0.05 * FUR, 0.04 * FUR], width: 0.014, lift: 0.3, droop: 0.25, clump: 0.65, jitter: 0.6, count: 90 })
    b.part('tuft', { on: spine, from: 0.7, to: 1, theta: Math.PI, spread: 1.6, length: 0.06 * FUR, width: 0.014, lift: 0.35, droop: 0.3, clump: 0.6, count: 60 })
    b.part('tuft', { on: head, from: 0.3, to: 0.62, theta: Math.PI * 0.68, spread: 0.5, length: 0.05 * FUR, width: 0.012, lift: 0.45, droop: 0.2, clump: 0.6, count: 26, flow: -1 })
    b.part('tuft', { on: head, from: 0.3, to: 0.62, theta: -Math.PI * 0.68, spread: 0.5, length: 0.05 * FUR, width: 0.012, lift: 0.45, droop: 0.2, clump: 0.6, count: 26, flow: -1 })

    b.socket('core', { on: spine, t: 0.5, at: tilt(0.12, 0.84), dir: [0, 0, 1] })
    b.socket('tuft', { on: tail, t: 1, dir: td })
    b.info.gait = { style: 'biped', hop: true }
    b.info.signature = 'alert'
    void eyes; void sub
  },

  skin(g, ctx) {
    const arch = ctx.genome.archetype, scheme = ctx.genome.skin?.scheme ?? SCHEMES[arch] ?? 'emberwisp'
    const glow = GLOW[arch] ?? GLOW.emberwisp, own = scheme === 'emberwisp' && !ctx.planet
    const roles = own
      ? { dorsal: 0x3f3731, flank: 0x5e5145, ventral: 0xa99c88, limb: 0x7a6259, extremity: 0x74574f, accent: 0xffb952, mark: 0x2f2a27, mark2: 0xd9ccb8, membrane: 0x7c5450, iris: 0x2a1910, sclera: 0x140d0b, hard: 0x55463f, hardTip: 0xd8cfc4, glow, dust: 0x6e6256 }
      : { membrane: 0x7c5450, iris: 0x2a1910, sclera: 0x140d0b, glow }
    const pal = palette({ scheme: scheme === 'emberwisp' ? 'desert' : scheme, seed: ctx.genome.seed, planet: ctx.planet, niche: 'grazer', roles })
    return {
      scheme: pal.scheme, palette: pal.roles, covering: 'fur',
      patterns: [{ kind: 'saddle', coverage: 0.3 + 0.5 * g('mask.cover'), color: 'mark' }, g('stripes.cover') > 0.45 ? { kind: 'stripes', coverage: (g('stripes.cover') - 0.4) * 0.8, size: 1.1, color: 'mark' } : { kind: 'speckle', coverage: 0.5, size: 0.8, color: 'mark' }],
      glow: { mode: 'pulse', speed: 0.3, strength: 1.2 + 1.6 * g('glow.strength') }
    }
  }
})
