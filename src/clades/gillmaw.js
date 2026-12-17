// Gillmaw: a low amphibious ambusher. A wide flat spade of a head over a lower jaw split
// down the middle, crimson gill plumes fanned behind the cheeks, a belly slung between
// sprawled webbed legs and a tall paddle tail that sweeps up behind.
//
// Builder space: +Z forward, +Y up, +X the creature's left. The pelvis sits at z = 0, the
// snout near z = 1.35, the tail tip near z = -0.95. Hip height is about 0.28.

import { defineClade, gene, count } from '../genome/genome.js'
import { qEuler, qLook, add, sub, scale, mad, norm, cross, mix, lerp, clamp } from '../core/math.js'
import { headFrame, cameraEye, TEMPERS } from './kit/head.js'
import { belly, skinHit, fold } from './kit/shape.js'

const D = Math.PI / 180

// A broad webbed foot: a flat palm, four long toes fanned wide and turned out, a short claw on
// each and webbing part of the way along. `yaw` turns the fan out from straight ahead. Toes and
// webs are parts, because they are thinner than the flesh grid at game detail.
function foot(b, leg, at, s, yaw, { FS, LB, web }) {
  const pr = 0.085 * FS
  b.mass({ on: leg, at: [at[0], 0.034 * FS, at[2] + 0.015], r: [pr, 0.036 * FS, pr * 1.1], rot: qEuler(0, s * yaw, 0), blend: 0.03 })
  const lens = [0.18, 0.23, 0.245, 0.2], spread = 115 * D, toes = []
  for (let i = 0; i < 4; i++) {
    const a = s * yaw + lerp(-spread / 2, spread / 2, i / 3) * s, d = [Math.sin(a), 0, Math.cos(a)]
    const r0 = 0.033 * FS * Math.sqrt(LB), l = lens[i] * FS, base = mad([at[0], r0 * 1.05, at[2] + 0.015], d, pr * 0.45)
    b.part('tusk', { on: leg, at: base, dir: norm(add(d, [0, -0.12, 0])), bend: [0, -1, 0], length: l, radius: r0, curve: 0.2, blunt: 0.55, flat: 1.25,
      ridge: 0.06, ridges: 3, base: 0.15, thin: -0.25, slot: 'flesh', collar: false, joint: leg.tip, sides: 8, rings: 8 })
    const tip = mad(mad(base, d, l * 0.94), [0, -1, 0], l * 0.06)
    b.part('claw', { on: leg, at: mad(tip, [0, 1, 0], r0 * 0.2), dir: norm(add(d, [0, -0.45, 0])), bend: [0, -1, 0], length: 0.04 * FS, radius: r0 * 0.42, curve: 0.7, joint: leg.tip, collar: false })
    toes.push({ base, d, l })
  }
  // webbing: a fan between each pair of toes that widens to a soft edge two thirds of the way out
  if (web > 0.05) for (let i = 0; i < 3; i++) {
    const A = toes[i], C = toes[i + 1], d = norm(add(A.d, C.d)), reach = (0.35 + 0.55 * web) * Math.min(A.l, C.l)
    const gap = Math.sin(spread / 6) * reach
    b.part('spike', { on: leg, at: mad(mix(A.base, C.base, 0.5), [0, -1, 0], 0.008 * FS), dir: d, bend: [0, 1, 0], length: reach, radius: 0.007 * FS,
      flat: gap / (0.007 * FS) / 2.6, flare: 1.6, curve: -0.08, slot: 'flesh', collar: false, joint: leg.tip, sides: 10, rings: 6 })
  }
}

export default defineClade({
  id: 'gillmaw', name: 'Gillmaw', medium: 'amphibious', measure: 'length',
  size: { min: 1.5, max: 10, typical: 3.4 },
  temper: { bold: 0.6, calm: 0.7, curious: 0.35, social: 0.25 },
  genes: {
    'body.bulk': gene(0.82, 1.3, 1),
    'body.length': gene(0.85, 1.22, 1),
    'body.sag': gene(0.4, 1.4, 1, 'Belly sag'),
    'neck.length': gene(0.7, 1.4, 1),
    'legs.length': gene(0.8, 1.25, 1),
    'legs.bulk': gene(0.8, 1.3, 1),
    'legs.splay': gene(0.8, 1.2, 1),
    'feet.size': gene(0.8, 1.35, 1),
    'feet.web': gene(0.25, 1, 0.8, 'Foot webbing'),
    'head.size': gene(0.85, 1.3, 1),
    'head.width': gene(0.78, 1.35, 1, 'Spade width'),
    'snout.length': gene(0.82, 1.25, 1),
    'jaw.depth': gene(0.7, 1.35, 1, 'Chin lobes'),
    'eyes.size': gene(0.75, 1.3, 1),
    'brow.size': gene(0.4, 1.5, 1, 'Brow nodules'),
    'gills.count': count(3, 7, 5),
    'gills.length': gene(0.55, 1.6, 1),
    'gills.spread': gene(0.6, 1.3, 1),
    'tail.length': gene(0.75, 1.3, 1),
    'tail.height': gene(0.6, 1.45, 1, 'Paddle depth'),
    'tail.lift': gene(0.85, 1.3, 1, 'Tail sweep'),
    'warts.size': gene(0, 1.6, 1, 'Dorsal warts'),
    'horns.size': gene(0, 1, 0, 'Nasal keel')
  },
  archetypes: [
    { name: 'mire', genes: {}, skin: { scheme: 'marsh' } },
    { name: 'ventcrown', size: 2.6, axes: { ornate: 0.6 },
      genes: { 'gills.length': 1.5, 'gills.count': 7, 'gills.spread': 1.2, 'eyes.size': 0.8, 'tail.height': 0.8, 'warts.size': 1.5, 'body.bulk': 0.92, 'feet.web': 0.45 },
      skin: { scheme: 'volcanic', palette: { membrane: '#b81f2e', gill: '#b3161f', ventral: '#5d554d' } } },
    { name: 'spadehead', size: 5.5, axes: { robust: 0.6 },
      genes: { 'head.width': 1.32, 'head.size': 1.22, 'body.bulk': 1.25, 'legs.bulk': 1.25, 'jaw.depth': 1.3, 'tail.length': 0.82, 'gills.length': 0.7, 'horns.size': 0.8, 'body.sag': 1.3 },
      skin: { scheme: 'rust', palette: { membrane: '#a3322a', gill: '#9b2a1e', ventral: '#8a7462' } } },
    { name: 'reedlash', size: 2.2, axes: { robust: -0.6 },
      genes: { 'body.length': 1.2, 'body.bulk': 0.85, 'legs.length': 1.18, 'legs.bulk': 0.85, 'head.width': 0.82, 'snout.length': 1.2, 'tail.length': 1.28, 'tail.height': 0.75, 'gills.count': 4, 'body.sag': 0.5 },
      skin: { scheme: 'jungle', palette: { membrane: '#931f3a', gill: '#8e1638', ventral: '#8f8f74' } } },
    { name: 'rafter', size: 4, genes: { 'tail.height': 1.42, 'tail.lift': 1.2, 'feet.web': 1, 'feet.size': 1.3, 'gills.count': 4, 'gills.length': 0.8, 'warts.size': 0.4 },
      skin: { scheme: 'slate', palette: { membrane: '#c23a3a', gill: '#b4262c', ventral: '#74766f' } } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx, rng = ctx.rng('gillmaw')
    const B = g('body.bulk'), BL = g('body.length'), LL = g('legs.length') * (allo.limbLength ?? 1), LB = g('legs.bulk') * allo.limb
    const SP = g('legs.splay'), Y0 = 0.34 * LL, sag = g('body.sag')

    // --- trunk: rump to chest, a low wide barrel with a slight rise over the loins
    const zs = [-0.17, 0, 0.35, 0.63, 0.76].map(z => z * BL), ys = [0.01, 0.04, 0.1, 0.125, 0.11].map(y => Y0 + y)
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 6, points: zs.map((z, i) => [0, ys[i], z]),
      radius: [0.17, 0.21, 0.26, 0.27, 0.245].map(r => r * B), width: [1.1, 1.14, 1.14, 1.15, 1.12], height: [0.9, 0.9, 0.9, 0.92, 0.95],
      square: 0.2, soft: 1
    })
    // belly slung between the legs, deepest just behind the shoulders
    b.mass({ on: spine, at: [0, Y0 - 0.11 * sag, 0.33 * BL], r: [0.22 * B, 0.125 * B * (0.7 + 0.3 * sag), 0.32 * BL], blend: 0.1 })
    // brisket: broad pale chest under the throat
    b.mass({ on: spine, at: [0, Y0 - 0.06, 0.66 * BL], r: [0.23 * B, 0.18 * B, 0.18], rot: qEuler(0.15, 0, 0), blend: 0.08 })
    // loins and the low dome of the pelvis
    b.mass({ on: spine, at: [0, Y0 + 0.08, 0.06 * BL], r: [0.15 * B, 0.08, 0.2], blend: 0.08 })
    // shoulders: a rounded mass over each forelimb
    b.pair(s => b.mass({ on: spine, at: [s * 0.19 * B, Y0 + 0.04, 0.64 * BL], r: [0.11 * B, 0.13, 0.14], blend: 0.07 }))

    // --- tail: round where it leaves the hips, a tall thin paddle that sweeps up
    const TL = g('tail.length'), TH = g('tail.height') * 1.2, lift = g('tail.lift'), seg = 0.245 * TL
    const arc = [], ang = [0, 6, 17, 32, 48].map(a => a * D * lift)
    let q = [0, Y0 + 0.03, zs[0] + 0.02]
    arc.push(q)
    for (let i = 1; i < 5; i++) { const a = (ang[i - 1] + ang[i]) / 2; q = [0, q[1] + Math.sin(a) * seg, q[2] - Math.cos(a) * seg]; arc.push(q) }
    const tail = b.chain({
      name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: arc,
      radius: [0.14 * B, 0.13, 0.2 * TH, 0.26 * TH, 0.25 * TH], width: [1.0, 0.6, 0.23 / TH, 0.17 / TH, 0.15 / TH], height: [0.88, 1.08, 1.18, 1.24, 1.2],
      blend: 0.12, soft: 1, limits: [{ max: 0.5, twist: 0.1 }]
    })
    // the root of the tail swells into the hips
    b.mass({ on: tail, at: mad(arc[0], [0, 0, -1], 0.08), r: [0.13 * B, 0.12, 0.16], blend: 0.08 })
    // the blade rises from the root of the tail as a keel before the paddle takes over
    for (let i = 0; i < 3; i++) {
      const t = 0.12 + i * 0.1, f = tail.frame(t)
      b.mass({ on: tail, shape: 'capsule', at: f.pos, to: mad(f.pos, f.up, (0.15 + 0.03 * i) * TH), r: [0.05, 0.035], blend: 0.05 })
    }
    // a fine ribbed crest along the top edge of the paddle
    b.part('quills', { on: tail, from: 0.3, to: 0.97, rows: 1, theta: 0, count: Math.round(17 * TL), slot: 'flesh', length: [0.025, 0.04, 0.045, 0.035].map(l => l * TH),
      radius: 0.016, lean: -0.5, curve: 0.1, jitter: 0.1, flat: 0.45, collar: false, sides: 5, rings: 3 })

    // --- neck and head
    const NL = g('neck.length'), nz = zs[4]
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2,
      points: [[0, Y0 + 0.09, nz - 0.02], [0, Y0 + 0.12, nz + 0.07 * NL], [0, Y0 + 0.14, nz + 0.13 * NL]],
      radius: [0.21 * B, 0.2 * B, 0.19 * B], width: 1.32, height: 0.82, blend: 0.1, limits: [{ max: 0.35, twist: 0.2 }] })
    // throat: the pale gular pouch between the jaw and the chest
    b.mass({ on: neck, at: [0, Y0 - 0.04, nz + 0.08 * NL], r: [0.18 * B, 0.12, 0.16], blend: 0.08 })

    const HS = g('head.size') * allo.head, HL = 0.4 * HS, HW = g('head.width'), SL = g('snout.length')
    const origin = neck.point(1)
    const fr = headFrame(neck, { origin, length: HL, pitch: 0 })
    const zf = z => z <= 0.35 ? z : 0.35 + (z - 0.35) * SL
    const P = (x, y, z) => fr.P(x, y, zf(z)), V = fr.V
    const head = b.chain({
      name: 'head', role: 'head', on: neck, at: 1, joints: 1,
      points: [P(0, 0.0, 0), P(0, 0.0, 0.25), P(0, -0.03, 0.45), P(0, -0.06, 0.6)],
      radius: [0.25, 0.23, 0.2, 0.17].map(r => r * HL), width: [1.45, 1.8, 2.1, 2.3].map(w => w * HW), height: [0.72, 0.66, 0.66, 0.66],
      square: 0.35, blend: 0.1 * HL, limits: [{ max: 0.4, twist: 0.25 }]
    })
    const asym = ctx.rng('asym'), wob = k => 1 + (asym.next() - 0.5) * k
    // the spade: two bevelled slabs meeting at the midline, their front edges swept back to the
    // corners, flat above and below with a hard rounded rim
    b.pair(s => b.mass({ on: head, shape: 'box', at: P(s * 0.5 * HW, -0.075, 0.66), r: [0.6 * HW * HL, 0.058 * HL, 0.36 * HL * SL],
      rot: qEuler(0.08, s * 0.22, -s * 0.05), round: 0.05 * HL, blend: 0.07 * HL }))
    b.mass({ on: head, shape: 'box', at: P(0, -0.07, 0.68), r: [0.36 * HW * HL, 0.065 * HL, 0.36 * HL * SL], rot: qEuler(0.08, 0, 0), round: 0.055 * HL, blend: 0.08 * HL })
    // the lip: a thick roll under the rim, dropping in a soft point over the cleft of the chin
    b.pair(s => b.mass({ on: head, shape: 'capsule', at: P(s * 0.96 * HW, -0.12, 0.64), to: P(s * 0.18, -0.135, 0.99), r: [0.042 * HL, 0.05 * HL], blend: 0.03 * HL }))
    b.mass({ on: head, at: P(0, -0.15, 0.95), r: [0.16 * HL, 0.07 * HL, 0.08 * HL], blend: 0.05 * HL })
    // the crown of the spade: thick down the middle, falling to thin edges, so the top slopes up to the eyes
    b.mass({ on: head, at: P(0, -0.02, 0.6), r: [0.56 * HW * HL, 0.1 * HL, 0.38 * HL * SL], rot: qEuler(0.2, 0, 0), blend: 0.1 * HL })
    // the snout in front of the skull bones, under the spade
    b.mass({ on: head, at: P(0, -0.07, 0.78), r: [0.34 * HW * HL, 0.09 * HL, 0.22 * HL * SL], blend: 0.08 * HL })
    // wedges that carry the top of the skull straight down to the lip, so the spade is one piece with the head
    b.pair(s => b.mass({ on: head, at: P(s * 0.48 * HW, -0.02, 0.46), r: [0.36 * HW * HL, 0.1 * HL, 0.28 * HL], rot: qEuler(0.14, s * 0.3, -s * 0.14), blend: 0.1 * HL }))
    // cheek wings behind the spade, where the gills take root, with a hard back edge
    b.pair(s => b.mass({ on: head, shape: 'box', at: P(s * 0.6 * HW, -0.09, 0.2), r: [0.22 * HL, 0.11 * HL, 0.16 * HL], rot: qEuler(0.1, s * 0.45, -s * 0.15), round: 0.07 * HL, blend: 0.08 * HL }))
    // hollows: a dish between the eye turrets, the temples behind them, the cheek under the brim
    b.carve({ on: head, at: P(0, 0.14, 0.56), r: [0.12 * HL, 0.045 * HL, 0.17 * HL], blend: 0.05 * HL })
    b.pair(s => {
      b.carve({ on: head, at: P(s * 0.42, 0.07, 0.3), r: [0.1 * HL, 0.06 * HL, 0.12 * HL], blend: 0.05 * HL })
      b.carve({ on: head, at: P(s * 0.55 * HW, -0.19, 0.42), r: [0.16 * HL, 0.05 * HL, 0.2 * HL], blend: 0.05 * HL })
    })
    // a low midline ridge from between the eyes down to the nostrils, which sit on top near the front
    b.mass({ on: head, shape: 'capsule', at: P(0, 0.06, 0.62), to: P(0, 0.0, 0.88), r: [0.045 * HL, 0.035 * HL], blend: 0.04 * HL })
    b.pair(s => {
      b.mass({ on: head, at: P(s * 0.1, 0.0, 0.88), r: [0.06 * HL, 0.035 * HL, 0.06 * HL], blend: 0.04 * HL })
      b.carve({ on: head, at: P(s * 0.1, 0.035, 0.9), r: [0.022 * HL, 0.02 * HL, 0.03 * HL], rot: qEuler(-0.3, s * 0.3, 0), region: 'nostril', blend: 0.015 * HL })
    })
    // horny keel down the snout (archetype ornament)
    const HK = g('horns.size') * allo.ornament
    if (HK > 0.05) b.mass({ on: head, shape: 'capsule', at: P(0, 0.12 + 0.05 * HK, 0.42), to: P(0, 0.06 + 0.04 * HK, 0.84), r: [0.045 * HL * (0.6 + HK), 0.025 * HL], blend: 0.03 * HL })

    // lower jaw: two mandible halves with a rolled lip along the top, meeting in a deep cleft at the chin
    const JD = g('jaw.depth'), open = 12 * D
    const jaws = b.pair((s, n) => {
      const pts = [P(s * 0.42, -0.2, 0.15), P(s * 0.36, -0.35 * JD, 0.56), P(s * 0.15, -0.37 * JD, 0.99)]
      const jaw = b.chain({ name: 'jaw' + n, role: 'jaw', on: head, at: 0.2, joints: 1, points: pts,
        radius: [0.2, 0.23, 0.175].map(r => r * HL), width: [1.08, 1.04, 0.98], height: [0.95, 1.1 * JD, 1.15 * JD], square: 0.35, blend: 0.05 * HL,
        style: { open, split: s }, limits: [{ max: 0.85, twist: 0.3 }] })
      b.rest(jaw.base, [-open, 0, 0])
      b.mass({ on: jaw, shape: 'capsule', at: P(s * 0.46, -0.2, 0.3), to: P(s * 0.16, -0.21, 1.0), r: [0.034 * HL, 0.028 * HL], blend: 0.02 * HL })
      // the chin point hangs at the front of each half
      b.mass({ on: jaw, shape: 'capsule', at: P(s * 0.11, -0.37 * JD, 0.99), to: P(s * 0.08, -0.53 * JD, 1.02), r: [0.06 * HL, 0.016 * HL], blend: 0.035 * HL })
      // the underside line of the mandible and a fold across each half
      b.carve({ on: jaw, shape: 'crease', at: P(s * 0.33, -0.43 * JD, 0.3), to: P(s * 0.13, -0.47 * JD, 0.86), r: 0.03 * HL, depth: 0.012 * HL })
      b.carve({ on: jaw, shape: 'crease', at: P(s * 0.34, -0.26, 0.62), to: P(s * 0.2, -0.42 * JD, 0.68), r: 0.022 * HL, depth: 0.01 * HL })
      return jaw
    })
    b.carve({ on: head, all: true, at: P(0, -0.3 * JD, 0.98), r: [0.03 * HL, 0.12 * HL * JD, 0.08 * HL], region: 'lip', blend: 0.01 * HL })
    // the mouth line: a dark recess under the brim all the way round to the corners
    b.carve({ on: head, all: true, at: P(0, -0.165, 0.68), r: [0.9 * HW * HL, 0.018 * HL, 0.3 * HL], region: 'lip', blend: 0.008 * HL })
    // throat folds
    for (let i = 0; i < 3; i++) {
      const z = -0.06 - i * 0.12, y = -0.5 + i * 0.02
      fold(b, neck, [neck], [P(-0.3, y, z), P(0, y - 0.04, z - 0.02), P(0.3, y, z)], [0, -1, 0], { width: 0.022 * HL, depth: 0.009 * HL })
    }

    // eyes: on low turrets high on the skull, under an angry nodular brow
    const temper = { ...TEMPERS.menacing, cover: 0.3 }
    const c = { b, P, V, L: HL, head, temper, brow: 0, recess: 0.3 }
    const ER = 0.068 * g('eyes.size') * allo.eye ** 0.5, BR = g('brow.size')
    b.pair(s => b.mass({ on: head, at: P(s * 0.3, 0.06, 0.52), r: [0.15 * HL, 0.1 * HL, 0.18 * HL].map(r => r * wob(0.08)), blend: 0.06 * HL }))
    const eyes = b.pair((s, n) => cameraEye(c, s, n, [0.3, 0.135, 0.53], [0.62, 0.28, 0.74], ER, 'slit', true))
    b.pair(s => {
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.18, 0.16, 0.62), to: P(s * 0.44, 0.215, 0.45), r: [0.042 * HL * BR, 0.05 * HL * BR], blend: 0.025 * HL })
      for (let i = 0; i < 4; i++) {
        const f = i / 3
        b.mass({ on: head, at: P(s * lerp(0.24, 0.44, f), 0.235 - f * 0.01, lerp(0.58, 0.38, f)), r: 0.03 * HL * BR * (1 - f * 0.25) * wob(0.3), blend: 0.012 * HL })
      }
    })

    // --- gills: on each side a fan of plumes rooted behind the cheek, swept back over the shoulders
    // and drooping at the tips, each a soft stalk lined with long curved filaments
    const GN = g('gills.count'), GLn = g('gills.length') * allo.appendage, GS = g('gills.spread')
    b.pair((s, n) => {
      for (let i = 0; i < GN; i++) {
        const f = GN > 1 ? i / (GN - 1) : 0.5, el = lerp(-25, 85, f) * D * GS
        const root = P(s * (0.72 * HW - 0.1 * f), lerp(-0.2, 0.18, f), lerp(0.14, 0.0, f))
        const out = norm([s * Math.cos(el) * 0.85, Math.sin(el) * 0.95, -0.5])
        const Lg = (0.32 + 0.1 * Math.sin(f * Math.PI) + 0.06 * f) * GLn * HS * wob(0.14)
        const p1 = mad(root, out, Lg * 0.36), p2 = mad(mad(root, out, Lg * 0.68), [0, -1, -0.2], Lg * 0.06), tip = mad(mad(root, out, Lg * 0.92), [0, -1, -0.3], Lg * 0.2)
        const stalk = b.chain({ name: `gill${i}${n}`, role: 'frill', on: head, at: 0.1, build: 'sweep', joints: 1, points: [root, p1, p2, tip],
          radius: [0.02, 0.015, 0.01, 0.004].map(r => r * HS), blend: 0.02, limits: [{ max: 0.6 }], style: { slot: 'membrane', sides: 6 } })
        b.part('quills', { on: stalk, from: 0.05, to: 0.99, rows: 3, spread: Math.PI * 0.9, theta: Math.PI / 2, count: Math.round(26 + 10 * GLn), slot: 'membrane',
          length: [0.1, 0.17, 0.18, 0.14, 0.07].map(l => l * HS * GLn ** 0.5), radius: 0.0045 * HS, lean: -0.75, curve: 1.1, bend: [0, -1, 0], jitter: 0.45, fan: 1, collar: false, sides: 4, rings: 4 })
      }
    })

    // --- legs: sprawled, elbows and knees out, big webbed feet
    const FS = g('feet.size'), fr0 = 0.028 * FS, web = g('feet.web')
    b.pair((s, n) => {
      const fp = [[s * 0.16 * B, Y0 - 0.06, 0.62 * BL], [s * 0.38 * SP * B, Y0 - 0.13, 0.55 * BL], [s * 0.43 * SP * B, 0.1, 0.71 * BL], [s * 0.47 * SP * B, fr0, 0.85 * BL]]
      const fore = b.chain({ name: 'fore' + n, role: 'leg', order: 0, on: spine, at: 0.85, points: fp,
        radius: [0.12, 0.105, 0.085, 0.055].map(r => r * LB), blend: 0.08,
        limits: [{ max: 1.0, twist: 0.4 }, { axis: [0, 0, 1], min: -1.1, max: 1.1 }, { axis: [1, 0, 0], min: -0.9, max: 0.9 }] })
      const hp = [[s * 0.15 * B, Y0 - 0.04, 0.02], [s * 0.38 * SP * B, Y0 - 0.12, 0.14 * BL], [s * 0.42 * SP * B, 0.1, 0.03 * BL], [s * 0.46 * SP * B, fr0, 0.13 * BL]]
      const hind = b.chain({ name: 'hind' + n, role: 'leg', order: 1, on: spine, at: 0.14, points: hp,
        radius: [0.13, 0.1, 0.075, 0.055].map(r => r * LB), blend: 0.09,
        limits: [{ max: 1.0, twist: 0.4 }, { axis: [0, 0, 1], min: -1.1, max: 1.1 }, { axis: [1, 0, 0], min: -0.9, max: 0.9 }] })
      // forelimb: a heavy upper arm, a knobbed elbow, the forearm muscle high on the bone
      belly(b, fore, mad(mix(fp[0], fp[1], 0.55), [0, 1, 0], 0.025), sub(fp[1], fp[0]), [0, 1, 0], [0.1 * LB, 0.095 * LB, 0.17], 0.05)
      b.mass({ on: fore, at: mad(fp[1], [0, 0, -1], 0.02), r: 0.075 * LB, blend: 0.03 })
      belly(b, fore, mix(fp[1], fp[2], 0.3), sub(fp[2], fp[1]), [0, 0, 1], [0.1 * LB, 0.095 * LB, 0.11], 0.04)
      // hindlimb: the thigh starts high on the hip and runs out to a forward knee, the calf behind the shin
      belly(b, hind, mad(mix(hp[0], hp[1], 0.45), [0, 1, 0], 0.04), sub(hp[1], hp[0]), [0, 1, 0], [0.12 * LB, 0.11 * LB, 0.19], 0.06)
      b.mass({ on: hind, at: mad(hp[1], [0, 0, 1], 0.015), r: 0.075 * LB, blend: 0.03 })
      belly(b, hind, mad(mix(hp[1], hp[2], 0.35), [0, 0, -1], 0.025), sub(hp[2], hp[1]), [0, 0, -1], [0.08 * LB, 0.085 * LB, 0.1], 0.04)
      for (const [leg, pts, yaw] of [[fore, fp, 28], [hind, hp, 36]]) {
        foot(b, leg, pts[3], s, yaw * D, { FS, LB, web })
        b.foot(leg, { radius: fr0, kind: 'flipper', toes: 4 })
      }
    })

    // flanks: a fleshy lateral fold from shoulder to hip, and costal grooves between the legs
    b.pair(s => {
      b.mass({ on: spine, shape: 'capsule', at: [s * 0.27 * B, Y0 - 0.03, 0.54 * BL], to: [s * 0.26 * B, Y0 - 0.05, 0.12 * BL], r: [0.03, 0.026], blend: 0.03 })
      for (let i = 0; i < 7; i++) {
        const z = lerp(0.5, 0.14, i / 6) * BL
        fold(b, spine, [spine], [[s * 0.12, Y0 + 0.1, z], [s * 0.2, Y0 - 0.02, z - 0.01], [s * 0.14, Y0 - 0.14, z - 0.02]], [s, -0.15, 0], { width: 0.016, depth: 0.007 })
      }
    })
    // --- dorsal warts: paired rows down the back, a single row on to the tail
    const WS = g('warts.size')
    if (WS > 0.05) {
      for (let i = 0; i < 9; i++) {
        const t = lerp(0.95, 0.05, i / 8), c0 = spine.point(t), j = rng.range(-0.01, 0.01)
        for (const s of [-1, 1]) {
          const top = skinHit(b, [spine], [s * (0.05 + j), c0[1], c0[2]], [s * 0.35, 1, 0], 0.6)
          b.mass({ on: spine, at: mad(top, [0, 1, 0], -0.008), r: [0.034, 0.028 * WS, 0.04].map(r => r * B * (0.8 + 0.4 * Math.sin(i * 1.7) ** 2)), blend: 0.014 })
        }
      }
      for (let i = 0; i < 6; i++) {
        const t = 0.05 + i * 0.1, c0 = tail.point(t), f = tail.frame(t)
        const top = skinHit(b, [tail], c0, f.up, 0.6)
        b.mass({ on: tail, at: mad(top, f.up, -0.006), r: [0.016, 0.022 * WS, 0.026].map(r => r * (1 - i * 0.08)), blend: 0.01 })
      }
    }

    // fine warts over the back, the crown and the tops of the limbs; they survive any level of detail
    if (WS > 0.05) {
      b.part('growths', { on: spine, from: 0.04, to: 0.97, theta: 0, spread: 1.9, type: 'bead', size: [0.011, 0.014, 0.013].map(v => v * WS), spacing: 2.6, jitter: 0.55, count: 110 })
      b.part('growths', { on: tail, from: 0.02, to: 0.5, theta: 0, spread: 1.3, type: 'bead', size: [0.011, 0.006].map(v => v * WS), spacing: 2.6, jitter: 0.5, count: 30 })
      b.part('growths', { on: head, from: 0.05, to: 0.9, theta: 0, spread: 1.4, type: 'bead', size: 0.008 * WS, spacing: 2.8, jitter: 0.5, count: 30 })
    }
    b.focus(P(0, 0, 0.6), 0.9 * HL, 2.2)
    b.socket('mouth', { on: head, at: P(0, -0.22, 0.98), dir: fr.F })
    b.socket('eyes', { on: head, at: P(0, 0.14, 0.52), dir: fr.F })
    b.socket('muzzle', { on: head, at: P(0, -0.1, 1.0), dir: fr.F })
    b.socket('saddle', { on: spine, t: 0.55, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.5 })
    b.drive('undulate', { chains: ['spine', 'tail'], amplitude: 0.18, wavelength: 1.4, sprawl: 1 })
    b.drive('row', { chain: 'tail', stroke: 'side', amplitude: 0.35, medium: 'water' })
    b.info.gait = { style: 'sprawl' }
    // the display: head up, gills flared, the split jaw gaping wide while the throat swells
    b.info.signature = { phases: [
      { name: 'rise', dur: 0.6, f: 1.2, z: 1, goal: { rear: 0.12, neck: -0.2, head: -0.15, frill: 0.6, puff: 0.4, alert: 1 } },
      { name: 'gape', dur: 1.2, f: 2.2, z: 0.6, goal: { rear: 0.12, neck: -0.25, head: -0.25, jaw: 1, frill: 1, puff: 1, flush: 0.6 }, wobble: { frill: [0.15, 3] }, emit: 'voice' },
      { name: 'settle', dur: 0.9, f: 1, z: 1, goal: { frill: 0.3, puff: 0.2 } }
    ] }
    void eyes; void cross; void add; void scale; void qLook; void count
  },

  skin(g, ctx) {
    // The archetype's own scheme wins; the painted look is the mire's.
    // damp, warty amphibian skin: warts over the back, soft folds at the joints, pores everywhere
    const wet = { base: 'slick', roughness: 0.44, clearcoat: 0.5, reliefs: [['wart', 0.02, 0.85, 'back'], ['fold', 0.025, 0.65, 'folds'], ['pore', 0.003, 0.5, 'all']] }
    if (ctx.genome.archetype !== 'mire') return { covering: wet, patterns: [{ kind: 'marbling', size: 0.8, coverage: 0.42 }, { kind: 'speckle', size: 0.7, coverage: 0.3 }] }
    return {
      scheme: 'marsh', covering: wet,
      palette: {
        dorsal: '#2c2d27', flank: '#36382e', ventral: '#7c7a70', limb: '#32342b', extremity: '#262722', mark: '#4a4c34', mark2: '#5f6046',
        accent: '#b3262e', membrane: '#9c0e20', gill: '#a3121f', inner: '#5e161c', hard: '#594a3e', hardTip: '#9a8a74', iris: '#c98a24', socket: '#1d1e17'
      },
      patterns: [{ kind: 'marbling', size: 0.45, coverage: 0.3 }, { kind: 'speckle', size: 0.7, coverage: 0.25, color: 'mark' }]
    }
  }
})
