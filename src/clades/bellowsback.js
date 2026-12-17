// Bellowsback: a colossal grazer built as a mountain of shoulder. The spine climbs
// from a low rump to a shoulder massif crowned by fluted resonance domes, the head
// hangs low in front under a flat brow shelf, and curtains of pleated skin hang
// from the cheeks and throat. Pillar legs end in broad pads with domed nails.
//
// Builder units: the trunk from rump to chest is about 1 long, +Z forward, +Y up.

import { defineClade, gene, count } from '../genome/genome.js'
import { allometry } from '../genome/allometry.js'
import { qEuler, qLook, lerp, clamp, mix, mad, add, sub, scale, norm, cross, dot, len, sampleList } from '../core/math.js'
import { slab, belly, fold, skinHit } from './kit/shape.js'
import { headFrame, cameraEye } from './kit/head.js'

const TYPICAL = 28
const REF = allometry(TYPICAL)

// Hinge limits from the bind pose: each joint folds the way it is already bent.
function legLimits(points) {
  const out = [{ max: 0.55, twist: 0.2 }]
  for (let i = 1; i < points.length - 1; i++) {
    const a = norm(sub(points[i], points[i - 1])), c = norm(sub(points[i + 1], points[i]))
    let axis = cross(a, c), bent = len(axis)
    if (bent < 0.03) { axis = [1, 0, 0]; bent = 0 } else axis = scale(axis, 1 / bent)
    const angle = Math.atan2(bent, dot(a, c))
    out.push({ axis, min: -Math.min(angle + 0.1, 0.6), max: Math.max(0.5, 1.6 - angle) })
  }
  return out
}

export default defineClade({
  id: 'bellowsback',
  name: 'Bellowsback',
  medium: 'land',
  measure: 'length',
  size: { min: 12, max: 80, typical: TYPICAL },
  niche: 'grazer',
  temper: { bold: 0.7, calm: 0.85, curious: 0.35, social: 0.7 },
  genes: {
    'body.bulk': gene(0.86, 1.22, 1),
    'body.length': gene(0.88, 1.16, 1),
    'shoulder.height': gene(0.7, 1.4, 1),
    'belly.sag': gene(0.6, 1.45, 1),
    'legs.length': gene(0.8, 1.32, 1),
    'legs.thick': gene(0.86, 1.2, 1),
    'neck.length': gene(0.7, 1.45, 1),
    'head.size': gene(0.86, 1.18, 1),
    'head.drop': gene(0.55, 1.45, 1),
    'brow.size': gene(0.7, 1.4, 1),
    'eyes.size': gene(0.8, 1.25, 1),
    'snout.length': gene(0.55, 1.8, 1),
    'snout.flare': gene(0.6, 1.5, 1),
    'domes.count': count(2, 6, 4, { axes: { ornate: 0.35, mature: 0.1 } }),
    'domes.size': gene(0.6, 1.45, 1),
    'domes.glow': gene(0.35, 1, 0.75),
    'dewlap.size': gene(0.5, 1.5, 1),
    'jowls.size': gene(0.6, 1.4, 1),
    'folds.depth': gene(0.5, 1.5, 1),
    'tail.length': gene(0.55, 1.6, 1),
    'tail.club': gene(0, 1, 0),
    'tusks.size': gene(0, 1, 0),
    'nails.size': gene(0.75, 1.3, 1),
    'ridges.size': gene(0, 1, 0.3)
  },
  archetypes: [
    { name: 'stonebellow', size: 28, genes: {} },
    { name: 'emberback', size: 18, axes: { robust: 0.6 },
      genes: { 'legs.length': 0.84, 'legs.thick': 1.16, 'body.bulk': 1.15, 'shoulder.height': 0.82, 'domes.count': 6, 'domes.size': 0.75, 'domes.glow': 1, 'snout.length': 0.7, 'ridges.size': 0.85, 'tail.club': 0.8, 'folds.depth': 0.8 } },
    { name: 'saltstrider', size: 36, axes: { robust: -0.5 },
      genes: { 'legs.length': 1.28, 'legs.thick': 0.9, 'body.bulk': 0.9, 'body.length': 1.1, 'shoulder.height': 1.3, 'domes.count': 3, 'domes.size': 1.35, 'snout.length': 1.6, 'snout.flare': 1.35, 'dewlap.size': 0.7, 'tail.length': 1.3, 'head.drop': 0.8 } },
    { name: 'mirewallow', size: 22,
      genes: { 'legs.length': 0.9, 'belly.sag': 1.4, 'dewlap.size': 1.45, 'jowls.size': 1.35, 'domes.count': 5, 'domes.size': 0.8, 'tusks.size': 0.7, 'head.drop': 1.35, 'tail.length': 1.4, 'snout.length': 1.2 } },
    { name: 'tuskwarden', size: 52, axes: { robust: 0.4, ornate: 0.5 },
      genes: { 'tusks.size': 1, 'brow.size': 1.38, 'shoulder.height': 1.35, 'domes.count': 4, 'domes.size': 1.2, 'neck.length': 0.8, 'eyes.size': 0.85, 'folds.depth': 1.45, 'nails.size': 1.25, 'tail.club': 0.5 } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx, rng = ctx.rng('body')
    const B = g('body.bulk') * allo.bulk / REF.bulk, SL = g('body.length'), rise = g('shoulder.height') - 1
    const LL = g('legs.length') * allo.limbLength, TK = g('legs.thick') * (allo.limb / REF.limb) ** 0.6
    const sag = g('belly.sag'), FD = g('folds.depth') * (0.7 + allo.fold * 0.4)
    const lift = (LL - 1) * 0.4 + 0.05, Y = y => y + lift

    // ---- trunk: a low rump climbing to the shoulder massif
    const zs = [-0.2, 0, 0.22, 0.44, 0.64, 0.82].map(z => z * SL)
    const ys = [0.4, 0.46, 0.56 + rise * 0.04, 0.65 + rise * 0.08, 0.69 + rise * 0.11, 0.69 + rise * 0.11].map(Y)
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 6, points: zs.map((z, i) => [0, ys[i], z]),
      radius: [0.15, 0.19, 0.22, 0.25, 0.27, 0.24].map(r => r * B), width: [1.05, 1.12, 1.15, 1.12, 1.08, 1], height: [1, 1.02, 1.05, 1.08, 1.1, 1.1], square: 0.08
    })
    const sp = (z, y) => [0, Y(y), z * SL]
    // shoulder massif and the hump over it
    b.mass({ on: spine, at: sp(0.6, 0.63 + rise * 0.1), r: [0.33 * B, 0.33 + rise * 0.05, 0.3 * SL], rot: qEuler(0.12, 0, 0), blend: 0.1 })
    b.mass({ on: spine, at: sp(0.5, 0.8 + rise * 0.15), r: [0.21 * B, 0.16 + rise * 0.05, 0.3 * SL], rot: qEuler(-0.12, 0, 0), blend: 0.12 })
    // barrel, widest high on the ribs, a narrower belly hanging below; rump and chest
    b.mass({ on: spine, at: sp(0.32, 0.6), r: [0.28 * B, 0.2, 0.32 * SL], rot: qEuler(-0.18, 0, 0), blend: 0.12 })
    b.mass({ on: spine, at: sp(0.3, 0.45 - (sag - 1) * 0.06), r: [0.22 * B, 0.15 + (sag - 1) * 0.05, 0.3 * SL], blend: 0.12 })
    b.mass({ on: spine, at: sp(-0.03, 0.5), r: [0.21 * B, 0.18, 0.19 * SL], rot: qEuler(-0.25, 0, 0), blend: 0.1 })
    b.mass({ on: spine, at: sp(0.8, 0.46), r: [0.15 * B, 0.2, 0.13], blend: 0.08 })
    b.pair(s => {
      b.mass({ on: spine, at: [s * 0.18 * B, Y(0.64), 0.02 * SL], r: [0.05, 0.045, 0.06], blend: 0.05 })
      b.mass({ on: spine, at: [s * 0.1 * B, Y(0.55), -0.2 * SL], r: 0.05, blend: 0.05 })
      // shoulder blade: a broad slab from the hump down to the point of the shoulder
      slab(b, spine, [s * 0.15 * B, Y(0.9 + rise * 0.14), 0.46 * SL], [s * 0.32 * B, Y(0.56), 0.72 * SL], { wide: 0.1, thick: 0.045, face: [s, 0.3, -0.1], blend: 0.06 })
    })

    // ---- neck: short, deep, sloping down from the withers
    const NL = g('neck.length') * allo.neck / REF.neck, drop = g('head.drop')
    const n0 = [0, ys[5], zs[5]], sk = [0, Y(0.62 - (drop - 1) * 0.16), zs[5] + 0.2 * NL]
    const neck = b.chain({
      name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [n0, [0, lerp(n0[1], sk[1], 0.45) + 0.02, lerp(n0[2], sk[2], 0.5)], sk],
      radius: [0.25 * B, 0.22 * B, 0.2 * B], width: [1.05, 1.05, 1.05], height: [1.1, 1.08, 1.02], blend: 0.12,
      limits: [{ max: 0.35, twist: 0.15 }]
    })
    // the nuchal hump carries the shoulder line forward over the head
    b.mass({ on: neck, at: [0, n0[1] + 0.15 + rise * 0.06, n0[2] + 0.03], r: [0.19 * B, 0.13, 0.2 * NL], rot: qEuler(0.35, 0, 0), blend: 0.1 })

    // ---- head: a flat brow shelf over a deep face of hanging folds
    const HL = 0.36 * g('head.size') * Math.sqrt(allo.head / REF.head)
    const fr = headFrame(neck, { at: 1, length: HL, pitch: 0.24 + (drop - 1) * 0.2 })
    const P = fr.P, V = fr.V
    const head = b.chain({
      name: 'head', role: 'head', on: neck, at: 1, joints: 2, points: [P(0, 0.06, 0), P(0, 0.06, 0.42), P(0, -0.02, 0.82)],
      radius: [0.44 * HL, 0.43 * HL, 0.36 * HL], width: [1.08, 1.06, 1.04], height: [1.12, 1.1, 1.05], square: 0.55, blend: 0.16 * HL,
      limits: [{ max: 0.4, twist: 0.2 }]
    })
    const BR = g('brow.size')
    // the brow shelf: one flat calloused slab whose thick rounded rim overhangs the eyes and the root of the trunk
    const shelfZ = 0.5 + BR * 0.06, shelfW = 0.53 * (0.88 + BR * 0.12), shelfL = 0.48 * (0.92 + BR * 0.1)
    b.mass({ on: head, shape: 'box', at: P(0, 0.38, shelfZ), r: [shelfW * HL, 0.17 * HL, shelfL * HL], rot: qEuler(0.06, 0, 0), round: 0.14 * HL, blend: 0.14 * HL })
    // the cheeks fill straight down from the shelf, so the head is a deep block
    b.mass({ on: head, shape: 'box', at: P(0, 0.0, 0.56), r: [0.44 * HL, 0.3 * HL, 0.36 * HL], round: 0.2 * HL, blend: 0.12 * HL })
    // a shadow line under the rim, so the shelf reads as a shelf
    b.carve({ on: head, shape: 'crease', at: P(shelfW * 0.85, 0.2, shelfZ + shelfL * 0.9), to: P(-shelfW * 0.85, 0.2, shelfZ + shelfL * 0.9), r: 0.07 * HL, depth: 0.05 * HL })
    b.pair(s => b.carve({ on: head, shape: 'crease', at: P(s * shelfW * 1.0, 0.22, 0.3), to: P(s * shelfW * 0.98, 0.2, shelfZ + shelfL * 0.8), r: 0.06 * HL, depth: 0.04 * HL }))
    // calloused plates worn into the top of the shelf
    for (const [x, z, r] of [[0.2, 0.62, 0.16], [-0.25, 0.5, 0.14], [0.05, 0.8, 0.12], [-0.12, 0.3, 0.13]]) b.mass({ on: head, at: P(x * BR, 0.55, z), r: [r * HL, 0.03 * HL, r * HL * 0.8], blend: 0.03 * HL })
    // face below the shelf, dropping to the trunk, folded vertically
    b.mass({ on: head, at: P(0, -0.06, 0.8), r: [0.36 * HL, 0.36 * HL, 0.26 * HL], blend: 0.12 * HL })
    for (const x of [-0.2, -0.08, 0.08, 0.2]) b.carve({ on: head, shape: 'crease', at: P(x, 0.16, 1.0), to: P(x * 1.15, -0.32, 0.98), r: 0.035 * HL, depth: 0.022 * HL * FD })

    const temper = { cover: 0.42, lower: 0.86, tilt: 0.12, arch: 0.7, brow: 1 }
    const hc = { b, P, V, L: HL, head, temper }
    const eyeR = 0.062 * g('eyes.size') * (allo.eye / REF.eye) ** 0.3
    const eyes = b.pair((s, n) => cameraEye(hc, s, n, [0.44, 0.13, 0.74], [0.84, -0.1, 0.54], eyeR, 'bar', true))
    // heavy bags under the eyes and a crease below each
    b.pair(s => {
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.42, 0.01, 0.62), to: P(s * 0.42, 0.02, 0.86), r: 0.07 * HL, blend: 0.05 * HL })
      b.carve({ on: head, shape: 'crease', at: P(s * 0.44, -0.05, 0.54), to: P(s * 0.42, -0.06, 0.86), r: 0.03 * HL, depth: 0.02 * HL })
    })

    // jowls: separate hanging pleats in an accordion, each one a heavy roll of skin
    const JW = g('jowls.size')
    b.pair(s => {
      const n = 5
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1), z = lerp(0.12, 0.86, f), x = (lerp(0.54, 0.42, f) + (i % 2 ? -0.05 : 0.03)) * (0.92 + JW * 0.08)
        const low = -0.48 - JW * 0.62 * Math.sin((0.18 + f * 0.6) * Math.PI) + (i % 2 ? 0.08 : 0)
        b.mass({ on: head, shape: 'capsule', at: P(s * x, -0.04, z - 0.04), to: P(s * x * 0.94, low, z + 0.07), r: [0.075 * HL, 0.1 * HL], blend: 0.03 * HL })
        if (i) b.carve({ on: head, shape: 'crease', at: P(s * (x + 0.1), -0.02, z - 0.13), to: P(s * (x + 0.06), low + 0.12, z - 0.05), r: 0.05 * HL, depth: 0.05 * HL * FD })
      }
      b.mass({ on: head, at: P(s * 0.3, -0.34 - JW * 0.16, 0.48), r: [0.18 * HL, 0.36 * HL * JW, 0.32 * HL], blend: 0.08 * HL })
    })

    // jaw: small and hidden behind the jowls, modelled barely open
    const open = 0.2
    const jp = [[-0.2, 0.18], [-0.34, 0.45], [-0.36, 0.7]].map(([y, z]) => {
      const dy = y + 0.2, dz = z - 0.18, c = Math.cos(open), si = Math.sin(open)
      return P(0, -0.2 + dy * c - dz * si, 0.18 + dy * si + dz * c)
    })
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.2, joints: 1, points: jp, radius: [0.24 * HL, 0.2 * HL, 0.14 * HL], width: 1.3, height: 0.7, blend: 0.08 * HL,
      style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.55 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: head, all: true, at: P(0, -0.27, 0.6), r: [0.12 * HL, 0.04 * HL, 0.16 * HL], region: 'mouth', blend: 0.02 * HL })

    // trunk: short, thick and ringed, flaring into a trumpet
    const TL = g('snout.length'), FL = g('snout.flare')
    const tp = [[0, -0.14, 0.88], [0, -0.22 - 0.05 * TL, 1.06 + 0.2 * TL], [0, -0.38 - 0.16 * TL, 1.14 + 0.38 * TL], [0, -0.44 - 0.24 * TL, 1.24 + 0.56 * TL]].map(q => P(...q))
    const trunk = b.chain({ name: 'trunk', role: 'trunk', on: head, at: 1, joints: 5, points: tp, radius: [0.22 * HL, 0.17 * HL, 0.145 * HL, 0.135 * HL], width: 1.05, height: 0.95, blend: 0.12 * HL,
      limits: [{ max: 0.45 }], style: { ignoreSize: true } })
    const tipDir = norm(sub(tp[3], tp[2])), tipAt = mad(tp[3], tipDir, 0.02 * HL)
    b.mass({ on: trunk, at: tipAt, r: [0.27 * HL * FL, 0.26 * HL * FL, 0.1 * HL], rot: qLook(tipDir), blend: 0.1 * HL })
    b.carve({ on: trunk, at: mad(tipAt, tipDir, 0.1 * HL), r: [0.2 * HL * FL, 0.19 * HL * FL, 0.11 * HL], rot: qLook(tipDir), region: 'mouth', blend: 0.04 * HL })
    b.carve({ on: trunk, at: tipAt, r: [0.07 * HL, 0.07 * HL, 0.14 * HL], rot: qLook(tipDir), region: 'nostril', blend: 0.02 * HL })
    for (let i = 1; i < 10; i++) {
      const t = 0.08 + i * 0.075, c = trunk.frame(t), r = trunk.radiusAt(t) * 1.02
      for (const a of [-1, 1]) b.mass({ on: trunk, shape: 'crease', at: mad(mad(c.pos, c.up, r), c.side, a * r * 0.05), to: mad(mad(c.pos, c.up, -r * 0.2), c.side, a * r * 0.98), r: 0.045 * HL, depth: 0.028 * HL * FD })
    }

    // tusks: a low plough fork from under the shelf corners
    const TU = g('tusks.size')
    if (TU > 0.08) b.pair(s => {
      const at = P(s * 0.34, -0.16, 0.88)
      b.mass({ on: head, at, r: 0.11 * HL * (0.6 + TU * 0.4), blend: 0.06 * HL })
      b.part('tusk', { on: head, at, dir: V(s * 0.35, -0.5, 0.8), bend: V(0, 1, 0.2), length: (0.4 + TU * 0.7) * HL, radius: (0.07 + TU * 0.05) * HL, curve: 0.9, fork: TU > 0.55, forkAt: 0.7, forkSpread: 0.45 })
    })

    // ---- throat: a curtain of pleats hanging between the head and the chest, down between the forelegs
    const DW = g('dewlap.size'), throatTop = sk[1] - 0.08, throatLow = Y(0.3 - DW * 0.12)
    b.mass({ on: neck, at: [0, lerp(throatTop, throatLow, 0.45), sk[2] - 0.08], r: [0.17 * B, (throatTop - throatLow) * 0.55, 0.12], blend: 0.1 })
    {
      const n = 8
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1) - 0.5, x = f * 0.36 * B, z = sk[2] + 0.04 - f * f * 0.5 + (i % 2 ? -0.025 : 0)
        const low = throatLow + f * f * 0.3 + (i % 2 ? 0.05 : 0) + (rng.next() - 0.5) * 0.03
        b.mass({ on: neck, shape: 'capsule', at: [x * 0.85, throatTop, z - 0.05], to: [x, low, z], r: [0.035, 0.045], blend: 0.02 })
        if (i) b.carve({ on: neck, shape: 'crease', at: [x - 0.026 * B, throatTop, z - 0.01], to: [x - 0.026 * B, low + 0.05, z + 0.04], r: 0.022, depth: 0.02 * FD })
      }
    }

    // drapes down the sides of the neck and chest, the bellows that give the animal its name
    b.pair(s => {
      const n = 4
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1), z = sk[2] - 0.2 + f * 0.16, x = s * (0.21 + f * 0.02) * B
        const top = sk[1] + 0.12 - f * 0.08, low = Y(0.3 + f * 0.06) - DW * 0.05
        b.mass({ on: neck, shape: 'capsule', at: [x, top, z], to: [x * 1.12, low, z + 0.03], r: [0.035, 0.05 * Math.sqrt(DW)], blend: 0.03 })
        b.carve({ on: neck, shape: 'crease', at: [x * 1.05, top, z - 0.045], to: [x * 1.2, low + 0.04, z - 0.02], r: 0.022, depth: 0.018 * FD })
      }
    })

    // ---- legs: columns under the mass, elbows and stifles out, pads with nails
    const thick = TK, foreZ = 0.72 * SL, hindZ = 0.0
    b.pair((s, n) => {
      const fw = 0.36 * B, hw = 0.28 * B
      const fore = [[s * 0.3 * B, Y(0.56), foreZ], [s * fw * 1.02, 0.42 * LL, foreZ - 0.05], [s * fw * 1.02, 0.17 * LL, foreZ + 0.01], [s * fw * 1.04, 0.105 * thick, foreZ + 0.03]]
      const hind = [[s * 0.23 * B, Y(0.46), hindZ], [s * hw * 1.04, 0.35 * LL, hindZ + 0.07], [s * hw * 1.02, 0.16 * LL, hindZ - 0.05], [s * hw * 1.04, 0.095 * thick, hindZ - 0.03]]
      const fl = b.chain({ name: 'fore' + n, role: 'leg', on: spine, at: 0.86, points: fore, radius: [0.18, 0.15, 0.13, 0.105].map(r => r * thick), height: [1.05, 1.05, 1.0, 1], blend: 0.1, limits: legLimits(fore), order: 0 })
      const hl = b.chain({ name: 'hind' + n, role: 'leg', on: spine, at: 0.2, points: hind, radius: [0.16, 0.13, 0.112, 0.095].map(r => r * thick), height: [1.05, 1.05, 1.0, 1], blend: 0.1, limits: legLimits(hind), order: 1 })
      // upper arm: the deltoid cap and the triceps filling the angle back to the elbow
      belly(b, fl, [s * 0.32 * B, Y(0.56), foreZ + 0.03], [s * 0.15, -1, 0.1], [0, 0, 1], [0.07 * thick, 0.08 * thick, 0.13], 0.07)
      slab(b, fl, [s * 0.26 * B, Y(0.66), foreZ - 0.15], [s * fw, 0.46 * LL, foreZ - 0.1], { wide: 0.11 * thick, thick: 0.09 * thick, face: [s, 0, -0.5], blend: 0.06 })
      b.mass({ on: fl, at: [s * fw * 1.03, 0.43 * LL, foreZ - 0.15 * thick], r: [0.07, 0.08, 0.07].map(r => r * thick), blend: 0.03 })
      // forearm: flat in front, the flexors swelling behind, a wrist that narrows before the pad
      b.mass({ on: fl, at: [s * fw, 0.32 * LL, foreZ - 0.06 * thick], r: [0.115 * thick, 0.1 * LL, 0.09 * thick], blend: 0.05 })
      // thigh: a deep slab from the hip crest to the stifle, and the hamstrings behind
      slab(b, hl, [s * 0.19 * B, Y(0.66), -0.02], [s * 0.28 * B, 0.37 * LL, 0.08], { wide: 0.16 * thick, thick: 0.11 * thick, face: [s, 0.05, 0], blend: 0.08, extra: 1.05 })
      slab(b, hl, [s * 0.11 * B, Y(0.55), -0.2 * SL], [s * 0.24 * B, 0.37 * LL, -0.05], { wide: 0.11 * thick, thick: 0.09 * thick, face: [s * 0.4, 0, -1], blend: 0.07 })
      b.mass({ on: hl, at: [s * hw * 1.1, 0.35 * LL, hindZ + 0.12], r: [0.06, 0.065, 0.055].map(r => r * thick), blend: 0.035 })
      b.mass({ on: hl, at: [s * hw, 0.26 * LL, hindZ - 0.08], r: [0.1 * thick, 0.09 * LL, 0.08 * thick], blend: 0.045 })
      footOf(b, fl, fore, s, thick, g('nails.size'), FD)
      footOf(b, hl, hind, s, thick * 0.88, g('nails.size'), FD)
      // elephantine rings of skin round the lower legs
      for (const [c, pts] of [[fl, fore], [hl, hind]]) {
        const w = pts[2], r = c.radiusAt(0.67) * 1.05
        for (let i = 0; i < 3; i++) {
          const y = w[1] + (i - 0.4) * 0.05 * LL
          fold(b, c, [c], [[w[0] - s * r * 0.3, y, w[2]], [w[0], y + 0.01, w[2] + r * 0.3], [w[0] + s * r * 0.3, y, w[2]]], [[-s, 0, 0.3], [0, 0, 1], [s, 0, 0.3]], { width: 0.026, depth: 0.012 * FD })
        }
      }
    })

    // ---- folds on the trunk: behind the shoulder, sagging across the flank, before the thigh, under the belly
    b.pair(s => {
      const out = [s, 0.1, 0]
      fold(b, spine, [spine], [[0, Y(0.92 + rise * 0.12), 0.44 * SL], [0, Y(0.66), 0.45 * SL], [0, Y(0.46), 0.5 * SL], [0, Y(0.34), 0.58 * SL]], out, { width: 0.055, depth: 0.03 * FD })
      fold(b, spine, [spine], [[0, Y(0.76), 0.33 * SL], [0, Y(0.55), 0.34 * SL], [0, Y(0.38), 0.4 * SL]], out, { width: 0.04, depth: 0.018 * FD })
      for (let i = 0; i < 3; i++) {
        const z = (0.08 + i * 0.12) * SL, y = 0.44 + i * 0.03
        fold(b, spine, [spine], [[0, Y(y + 0.1), z - 0.06], [0, Y(y), z + 0.04], [0, Y(y - 0.08), z + 0.14]], [[s, 0.2, 0], [s, 0, 0], [s, -0.5, 0]], { width: 0.04, depth: 0.02 * FD })
      }
      fold(b, spine, [spine], [[0, Y(0.7), 0.1 * SL], [0, Y(0.52), 0.12 * SL], [0, Y(0.36), 0.17 * SL]], [s, 0, 0.15], { width: 0.05, depth: 0.025 * FD })
      for (let i = 0; i < 3; i++) {
        const z = (0.16 + i * 0.13) * SL
        fold(b, spine, [spine], [[0, Y(0.4), z], [0, Y(0.32), z + 0.02], [0, Y(0.26), z + 0.03]], [[s, 0, 0], [s, -0.6, 0], [s * 0.3, -1, 0]], { width: 0.035, depth: 0.018 * FD })
      }
    })

    // ---- tail: short and heavy, clubbed in some lines
    const TLen = g('tail.length'), CL = g('tail.club')
    const t0 = [0, Y(0.5), -0.2 * SL]
    const tailPts = [t0, [0, Y(0.44), -0.32 * SL], [0, Y(0.33 - TLen * 0.06), -0.2 * SL - 0.2 * TLen], [0, Y(0.22 - TLen * 0.1), -0.2 * SL - 0.27 * TLen]]
    const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 4, points: tailPts, radius: [0.15 * B, 0.115, 0.08, 0.05 + CL * 0.03], width: [1.1, 1, 0.95, 1], height: [1.1, 1, 1, 1], blend: 0.1,
      limits: [{ max: 0.35, twist: 0.1 }], style: { ignoreSize: true } })
    if (CL > 0.08) {
      const e = tailPts[3], d = norm(sub(tailPts[3], tailPts[2]))
      b.mass({ on: tail, at: mad(e, d, 0.01), r: [0.08 * CL + 0.03, 0.07 * CL + 0.03, 0.1 * CL + 0.04], rot: qLook(d), blend: 0.04 })
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2, out = norm([Math.cos(a), Math.sin(a) * 0.9 + 0.2, 0])
        b.part('horn', { on: tail, at: add(mad(e, d, 0.02), scale(out, 0.06 * CL + 0.02)), dir: norm(add(out, scale(d, 0.3))), length: 0.05 * CL + 0.02, radius: 0.025 * CL + 0.01, blunt: 0.6, curve: 0.1 })
      }
    }

    // ---- the domes: graduated fluted bladders along the back, tallest over the shoulder
    const DC = g('domes.count'), DS = g('domes.size') * allo.appendage ** 0.5 * allo.ornament ** 0.5
    const prof = [0.46, 0.64, 1, 0.56], domes = []
    for (let i = 0; i < DC; i++) {
      const f = DC > 1 ? i / (DC - 1) : 0.66, z = lerp(0.3, 0.86, f) * SL
      const k = DC > 1 ? sampleList(prof, f) : 1, h = 0.3 * k * DS * (DC > 4 ? 4 / DC : 1) ** 0.5, r = h * 0.56
      const inside = [0, Y(0.5), z], top = skinHit(b, [spine, neck], inside, [0, 1, 0], 1)
      const dir = norm([0, 1, 0.12 - f * 0.12])
      b.mass({ on: spine, at: mad(top, [0, 1, 0], -r * 0.12), r: [r * 1.12, r * 0.34, r * 1.12], blend: r * 0.35 })
      const base = mad(top, dir, r * 0.05)
      // a glowing core under a lantern of pale membrane ribs; the light shows in the seams
      domes.push(b.part('horn', { on: spine, at: base, dir, length: h * 0.97, radius: r * 0.84, blunt: 0.4, thin: -0.35, base: 0.2, curve: 0, sides: 16, rings: 8, flat: 1, slot: 'gel',
        collar: { width: 0.6, height: 0.32 }, dome: i }))
      const lobes = 11, x0 = norm(cross(dir, [0, 0, 1])), y0 = cross(x0, dir)
      for (let k = 0; k < lobes; k++) {
        const a = (k + 0.5) / lobes * Math.PI * 2, out = add(scale(x0, Math.cos(a)), scale(y0, Math.sin(a)))
        b.part('horn', { on: spine, at: mad(mad(base, out, r * 0.8), dir, -r * 0.12), dir: norm(mad(dir, out, 0.08)), bend: scale(out, -1), length: h * 1.02, radius: r * 0.17, blunt: 0.85, base: 0, curve: 1.25, curl: 1.1,
          sides: 6, rings: 10, flat: 0.7, sink: 0.6, slot: 'membrane', collar: false, dome: i })
      }
      if (i === Math.round((DC - 1) * 0.66)) b.socket('core', { on: spine, at: mad(top, dir, h * 0.4), t: 0.8, dir })
    }

    // ---- vertebral bosses along the ridge between the domes
    const RG = g('ridges.size')
    if (RG > 0.1) for (let i = 0; i < 10; i++) {
      const z = lerp(-0.15, 0.25, i / 9) * SL, top = skinHit(b, [spine], [0, Y(0.45), z], [0, 1, 0], 1)
      b.mass({ on: spine, at: mad(top, [0, 1, 0], -0.01), r: [0.03 * RG, 0.025 * RG, 0.035 * RG], blend: 0.02 })
    }

    b.focus(P(0, 0, 0.6), 1.2 * HL, 2)
    b.focus(tp[3], 0.3 * HL, 2)
    b.socket('mouth', { on: jaw, at: P(0, -0.3, 0.72), dir: V(0, -0.3, 1) })
    b.socket('muzzle', { on: trunk, at: tipAt, t: 1, dir: tipDir })
    b.socket('eyes', { on: head, at: mix(eyes[0].at, eyes[1].at, 0.5), dir: fr.F })
    b.socket('saddle', { on: spine, at: skinHit(b, [spine], [0, Y(0.5), 0.12 * SL], [0, 1, 0], 1), t: 0.4, dir: [0, 1, 0] })
    b.info.signature = { action: 'call', glow: domes, socket: 'core', voice: 'muzzle' }
    b.info.gait = { style: 'cursorial', gaits: ['walk', 'amble'] }
    b.drive('pulse', { parts: domes, rate: 0.12, depth: 0.6 })
  },

  skin(g, ctx) {
    const glow = g('domes.glow'), type = ctx.genome.archetype
    const glowHex = (h, k) => {
      const c = [(h >> 16 & 255), (h >> 8 & 255), h & 255].map(v => Math.round(v * (0.55 + 0.45 * k)))
      return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')
    }
    const S = SKINS[type] ?? SKINS.stonebellow
    return { covering: 'hide', pattern: S.pattern, palette: { ...S.palette, glow: glowHex(S.glow, glow), accent: glowHex(S.glow, glow) } }
  }
})

// Painted schemes, one per archetype. The stonebellow matches the reference painting.
const SKINS = {
  stonebellow: { glow: 0xa85418, pattern: { kind: 'reticulated', coverage: 0.25, size: 0.55, color: 'mark2', invert: true },
    palette: { dorsal: '#37312c', flank: '#4b443d', ventral: '#9c8a7e', limb: '#433c36', extremity: '#36302b', hard: '#5e5244', hardTip: '#8f7d62', inner: '#a85a4c', mark: '#2c2723', mark2: '#7b7166', callus: '#776d62', iris: '#b8702a', sclera: '#2e2622', membrane: '#b88a52', dust: '#5c554d' } },
  emberback: { glow: 0xb8380c, pattern: { kind: 'reticulated', coverage: 0.3, size: 0.5, color: 'mark', invert: true },
    palette: { dorsal: '#252120', flank: '#312c29', ventral: '#5a514a', limb: '#28231f', extremity: '#1d1917', hard: '#3a322c', hardTip: '#7a6a5a', inner: '#8a3a2c', mark: '#6a3018', mark2: '#3e3833', callus: '#55504a', iris: '#d0802a', sclera: '#221a16', membrane: '#9a5a36', dust: '#3a3430' } },
  saltstrider: { glow: 0x2c8a80, pattern: { kind: 'speckle', coverage: 0.3, size: 0.6, color: 'mark' },
    palette: { dorsal: '#6f675d', flank: '#81786c', ventral: '#9a9184', limb: '#6a6258', extremity: '#4e4740', hard: '#5a5045', hardTip: '#a09276', inner: '#9a6458', mark: '#5a534a', mark2: '#9c9488', callus: '#a0978a', iris: '#4a7a76', sclera: '#3e3832', membrane: '#9cbab2', dust: '#7a7266' } },
  mirewallow: { glow: 0x6a8a1c, pattern: { kind: 'marbling', coverage: 0.35, size: 0.9, color: 'mark' },
    palette: { dorsal: '#2c3024', flank: '#3a3e2f', ventral: '#666650', limb: '#33372a', extremity: '#25281e', hard: '#4e4838', hardTip: '#8a8064', inner: '#94564a', mark: '#22251c', mark2: '#52543f', callus: '#5e5f4c', iris: '#a8842a', sclera: '#26241c', membrane: '#a2aa6c', dust: '#45473a' } },
  tuskwarden: { glow: 0x4a62a8, pattern: { kind: 'reticulated', coverage: 0.3, size: 0.5, color: 'mark2', invert: true },
    palette: { dorsal: '#2f3134', flank: '#3f4145', ventral: '#75736f', limb: '#36383c', extremity: '#28292c', hard: '#6e624f', hardTip: '#ad9e82', inner: '#94544e', mark: '#26272a', mark2: '#66686c', callus: '#6e6e6a', iris: '#7a8fc0', sclera: '#262629', membrane: '#8e9cc4', dust: '#4e4e4c' } }
}

// An elephantine foot: a broad flat cushion, toes round the front of the rim, a domed nail on each.
function footOf(b, chain, pts, s, k, nails, FD) {
  const tip = pts[pts.length - 1], R = 0.165 * k, c = [tip[0], 0, tip[2] + R * 0.06]
  const fwd = [0, 0, 1], lat = [s, 0, 0]
  b.mass({ on: chain, shape: 'box', at: [c[0], R * 0.3, c[2]], r: [R * 0.96, R * 0.34, R * 0.98], round: R * 0.3, blend: R * 0.3 })
  const n = 4, spread = 1.45
  for (let i = 0; i < n; i++) {
    const a = lerp(-spread / 2, spread / 2, i / (n - 1)) + s * 0.1, d = norm(add(scale(fwd, Math.cos(a)), scale(lat, Math.sin(a))))
    const at = add([c[0], R * 0.3, c[2]], scale(d, R * 0.86))
    b.mass({ on: chain, at, r: [R * 0.27, R * 0.3, R * 0.26], rot: qLook(d), blend: R * 0.1 })
    const nl = R * 0.5 * nails * (1 - Math.abs(i - 1.5) * 0.1)
    b.part('nail', { on: chain, at: mad(mad(at, d, R * 0.14), [0, 1, 0], -R * 0.05), dir: norm(add(d, [0, -0.3, 0])), bend: [0, -1, 0], length: nl, radius: nl * 0.34, curve: 0.35, blunt: 0.9, sink: 0.45, joint: chain.tip, rings: 5, sides: 10 })
    if (i) {
      const m = norm(add(scale(fwd, Math.cos(a - spread / (n - 1) / 2)), scale(lat, Math.sin(a - spread / (n - 1) / 2))))
      b.carve({ on: chain, shape: 'crease', at: add([c[0], R * 0.62, c[2]], scale(m, R * 0.86)), to: add([c[0], R * 0.08, c[2]], scale(m, R * 1.04)), r: R * 0.08, depth: R * 0.07 })
    }
  }
  b.foot(chain, { radius: tip[1], kind: 'pillar', toes: n })
}
