// Bellowsback: a colossal grazer built as a mountain of shoulder. The spine climbs
// from a low rump to a shoulder massif crowned by fluted resonance domes, the head
// hangs low in front under a craggy visor, and curtains of folded skin hang
// from the cheeks and throat. Pillar legs end in round feet with short worn nails.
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
    const { allo } = ctx, rng = ctx.rng('body'), jit = (k = 1) => (rng.next() - 0.5) * 2 * k
    const B = g('body.bulk') * allo.bulk / REF.bulk, SL = g('body.length') * 1.35, rise = g('shoulder.height') - 1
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
      // shoulder blade: a broad slab from the hump down to the point of the shoulder, its spine a ridge
      slab(b, spine, [s * 0.15 * B, Y(0.9 + rise * 0.14), 0.46 * SL], [s * 0.32 * B, Y(0.56), 0.72 * SL], { wide: 0.1, thick: 0.045, face: [s, 0.3, -0.1], blend: 0.06 })
      slab(b, spine, [s * 0.17 * B, Y(0.86 + rise * 0.13), 0.49 * SL], [s * 0.31 * B, Y(0.62), 0.7 * SL], { wide: 0.022, thick: 0.03, face: [s, 0.3, -0.1], blend: 0.03 })
      // hollows: behind the blade, the flank before the hip, the armpit
      b.carve({ on: spine, at: [s * 0.31 * B, Y(0.66 + rise * 0.05), 0.42 * SL], r: [0.07, 0.15, 0.07], rot: qEuler(0.2, 0, 0), blend: 0.06 })
      b.carve({ on: spine, at: [s * 0.27 * B, Y(0.58), 0.1 * SL], r: [0.06, 0.1, 0.08], blend: 0.05 })
      b.carve({ on: spine, at: [s * 0.25 * B, Y(0.36), 0.6 * SL], r: [0.06, 0.07, 0.08], blend: 0.04 })
    })
    // the belly tucks up in front of the hind legs
    b.carve({ on: spine, at: sp(0.04, 0.29), r: [0.19 * B, 0.07, 0.1 * SL], blend: 0.06 })

    // ---- neck: short, deep, sloping down from the withers
    const NL = g('neck.length') * allo.neck / REF.neck, drop = g('head.drop')
    const n0 = [0, ys[5], zs[5]], sk = [0, Y(0.62 - (drop - 1) * 0.16), zs[5] + 0.2 * NL]
    const neck = b.chain({
      name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [n0, [0, lerp(n0[1], sk[1], 0.45) + 0.02, lerp(n0[2], sk[2], 0.5)], sk],
      radius: [0.25 * B, 0.22 * B, 0.2 * B], width: [1.05, 1.05, 1.05], height: [1.1, 1.08, 1.02], blend: 0.12,
      limits: [{ max: 0.35, twist: 0.15 }]
    })
    // the nuchal hump carries the shoulder line forward over the head
    const hump = [0, n0[1] + 0.15 + rise * 0.06, n0[2] + 0.03]
    b.mass({ on: neck, at: hump, r: [0.19 * B, 0.13, 0.2 * NL], rot: qEuler(0.35, 0, 0), blend: 0.1 })

    // ---- head: a craggy visor sloping back into the hump, over a deep face of hanging folds
    const HL = 0.36 * g('head.size') * Math.sqrt(allo.head / REF.head)
    const fr = headFrame(neck, { at: 1, length: HL, pitch: 0.24 + (drop - 1) * 0.2 })
    const P = fr.P, V = fr.V
    const head = b.chain({
      name: 'head', role: 'head', on: neck, at: 1, joints: 2, points: [P(0, 0.08, 0), P(0, 0.08, 0.4), P(0, -0.02, 0.7)],
      radius: [0.44 * HL, 0.43 * HL, 0.34 * HL], width: [1.08, 1.06, 1.0], height: [1.12, 1.1, 1.05], square: 0.3, blend: 0.16 * HL,
      limits: [{ max: 0.4, twist: 0.2 }]
    })
    const BR = g('brow.size'), VW = 0.5 * (0.88 + BR * 0.12)
    // the visor: a thick lid of bone and callus, tipped down at the front and running back up into the hump
    b.mass({ on: head, at: P(0, 0.36, 0.48), r: [VW * HL, 0.15 * HL, 0.46 * HL * (0.92 + BR * 0.1)], rot: qEuler(0.2, 0, 0), blend: 0.14 * HL })
    b.mass({ on: neck, shape: 'capsule', at: P(0, 0.38, 0.3), to: mad(hump, [0, 0, 1], 0.04), r: [0.34 * HL, 0.15 * B], blend: 0.1 })
    // crags along the rim, worn and uneven
    for (let i = 0; i < 7; i++) {
      const a = i / 6 * 2 - 1, r = (0.075 + 0.03 * Math.abs(jit())) * HL
      b.mass({ on: head, at: P(a * VW * 0.92 + jit(0.03), 0.33 + jit(0.03), 0.9 - a * a * 0.42 + jit(0.03)), r: [r * 1.3, r * 0.8, r], blend: 0.04 * HL })
    }
    for (let i = 0; i < 4; i++) b.carve({ on: head, shape: 'crease', at: P(VW * 0.75, 0.48 - i * 0.015, 0.75 - i * 0.14 + jit(0.03)), to: P(-VW * 0.7, 0.48 - i * 0.015, 0.73 - i * 0.14 + jit(0.03)), r: 0.035 * HL, depth: 0.022 * HL * FD })
    // shadow line under the rim
    b.carve({ on: head, shape: 'crease', at: P(VW * 0.85, 0.18, 0.84), to: P(-VW * 0.85, 0.18, 0.84), r: 0.07 * HL, depth: 0.05 * HL })
    // the face under the visor: a deep block, folded vertically, hollow at the temples
    b.mass({ on: head, shape: 'box', at: P(0, 0.0, 0.5), r: [0.4 * HL, 0.3 * HL, 0.32 * HL], round: 0.24 * HL, blend: 0.14 * HL })
    b.mass({ on: head, at: P(0, -0.06, 0.7), r: [0.32 * HL, 0.34 * HL, 0.2 * HL], blend: 0.12 * HL })
    for (const x of [-0.2, -0.08, 0.08, 0.2]) b.carve({ on: head, shape: 'crease', at: P(x, 0.14, 0.86), to: P(x * 1.15, -0.32, 0.84), r: 0.035 * HL, depth: 0.024 * HL * FD })
    b.pair(s => b.carve({ on: head, at: P(s * 0.46, 0.1, 0.34), r: [0.08 * HL, 0.12 * HL, 0.14 * HL], blend: 0.06 * HL }))

    // small old eyes buried under folded lids
    const eyeR = 0.05 * g('eyes.size') * (allo.eye / REF.eye) ** 0.3
    const hc = { b, P, V, L: HL, head, temper: { cover: 0.42, lower: 0.84, tilt: 0.04, arch: 0.75, brow: 1.3 } }
    const eyes = b.pair((s, n) => cameraEye(hc, s, n, [0.42, 0.12, 0.74], [0.84, -0.12, 0.52], eyeR, 'bar', true))
    b.pair(s => {
      // the heavy fold over each eye, a bag under it and the creases that ring the orbit
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.34, 0.25, 0.6), to: P(s * 0.46, 0.2, 0.86), r: [0.07 * HL, 0.06 * HL], blend: 0.04 * HL })
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.4, 0.0, 0.62), to: P(s * 0.42, 0.01, 0.86), r: 0.065 * HL, blend: 0.05 * HL })
      for (const [y, d] of [[-0.06, 0.02], [-0.12, 0.016], [0.3, 0.016]]) b.carve({ on: head, shape: 'crease', at: P(s * 0.44, y, 0.54), to: P(s * 0.43, y - 0.01, 0.88), r: 0.03 * HL, depth: d * HL * FD })
    })

    // ---- the curtains: broad overlapping sheets of skin draped from the cheeks, across the throat and down the chest
    const JW = g('jowls.size'), DW = g('dewlap.size')
    const drape = (on, top, low, face, wide, thick) => {
      const d = norm(sub(low, top)), f = norm(face), side = norm(cross(f, d))
      slab(b, on, top, low, { wide, thick, face: f, blend: thick * 0.7 })
      // the shadowed edge where this sheet lies over the next one
      b.carve({ on, shape: 'crease', at: mad(mad(top, side, wide * 0.8), f, thick * 0.4), to: mad(mad(low, side, wide * 0.6), f, thick * 0.4), r: Math.max(thick * 0.5, 0.018), depth: thick * 0.35 * FD })
    }
    b.pair(s => {
      for (let i = 0; i < 4; i++) {
        const z = 0.64 - i * 0.2, x = 0.38 + i * 0.04, k = (1 + jit(0.08)) * JW
        drape(head, P(s * x, -0.02, z + 0.02), P(s * (x - 0.03), -0.55 - 0.3 * k * Math.sin((0.3 + i * 0.2) * Math.PI), z + 0.06), V(s * 0.9, 0, 0.45 - i * 0.25), (0.14 + i * 0.015) * HL, 0.1 * HL)
      }
    })
    const throatTop = sk[1] - 0.08, throatLow = Y(0.3 - DW * 0.12)
    b.mass({ on: neck, at: [0, lerp(throatTop, throatLow, 0.45), sk[2] - 0.08], r: [0.16 * B, (throatTop - throatLow) * 0.55, 0.12], blend: 0.1 })
    for (let i = 0; i < 5; i++) {
      const f = i / 4 - 0.5, x = f * 0.32 * B, z = sk[2] + 0.02 - Math.abs(f) * 0.14 + (i % 2) * 0.02
      drape(neck, [x * 0.7, throatTop, z - 0.06], [x, throatLow + f * f * 0.25 + jit(0.02), z], [f * 1.6, 0.1, 1], 0.065 * B, 0.045)
    }
    // the bellows down each side of the neck and chest
    b.pair(s => {
      for (let i = 0; i < 3; i++) {
        const f = i / 2, z = sk[2] - 0.22 + f * 0.13
        drape(neck, [s * 0.2 * B, sk[1] + 0.12 - f * 0.06, z], [s * 0.25 * B, Y(0.32 + f * 0.04) - DW * 0.05 + jit(0.02), z + 0.03], [s, 0, 0.25], 0.07 * Math.sqrt(DW), 0.045)
      }
    })

    // jaw: small and hidden behind the curtains, modelled barely open
    const open = 0.2
    const jp = [[-0.2, 0.18], [-0.34, 0.45], [-0.36, 0.7]].map(([y, z]) => {
      const dy = y + 0.2, dz = z - 0.18, c = Math.cos(open), si = Math.sin(open)
      return P(0, -0.2 + dy * c - dz * si, 0.18 + dy * si + dz * c)
    })
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.2, joints: 1, points: jp, radius: [0.24 * HL, 0.2 * HL, 0.14 * HL], width: 1.3, height: 0.7, blend: 0.08 * HL,
      style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.55 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: head, all: true, at: P(0, -0.27, 0.6), r: [0.12 * HL, 0.04 * HL, 0.16 * HL], region: 'mouth', blend: 0.02 * HL })

    // trunk: thick, tightly ringed, flaring into a trumpet with a wet rim
    const TL = g('snout.length'), FL = g('snout.flare')
    const tp = [[0, -0.12, 0.74], [0, -0.24 - 0.06 * TL, 0.86 + 0.06 * TL], [0, -0.34 - 0.08 * TL, 0.92 + 0.12 * TL], [0, -0.34 - 0.1 * TL, 0.95 + 0.17 * TL]].map(q => P(...q))
    const trunk = b.chain({ name: 'trunk', role: 'trunk', on: head, at: 1, joints: 5, points: tp, up: [0, 1, 0], radius: [0.17 * HL, 0.125 * HL, 0.11 * HL, 0.105 * HL], width: 1.05, height: 0.95, blend: 0.16 * HL,
      limits: [{ max: 0.45 }], style: { ignoreSize: true } })
    const tipDir = norm(sub(tp[3], tp[2])), tipAt = mad(tp[3], tipDir, 0.02 * HL)
    b.mass({ on: trunk, at: tipAt, r: [0.21 * HL * FL, 0.2 * HL * FL, 0.08 * HL], rot: qLook(tipDir), blend: 0.1 * HL })
    b.carve({ on: trunk, at: mad(tipAt, tipDir, 0.08 * HL), r: [0.15 * HL * FL, 0.14 * HL * FL, 0.09 * HL], rot: qLook(tipDir), region: 'mouth', blend: 0.04 * HL })
    b.carve({ on: trunk, at: tipAt, r: [0.07 * HL, 0.07 * HL, 0.14 * HL], rot: qLook(tipDir), region: 'nostril', blend: 0.02 * HL })
    for (let i = 0; i < 13; i++) {
      const t = 0.06 + i * 0.065, c = trunk.frame(t), r = trunk.radiusAt(t) * 1.02
      for (const a of [-1, 1]) b.mass({ on: trunk, shape: 'crease', at: mad(mad(c.pos, c.up, r), c.side, a * r * 0.05), to: mad(mad(c.pos, c.up, -r * 0.3), c.side, a * r * 0.98), r: 0.03 * HL, depth: 0.022 * HL * FD })
    }

    // tusks: a low plough fork from under the visor corners, the left a little longer
    const TU = g('tusks.size')
    if (TU > 0.08) b.pair(s => {
      const at = P(s * 0.34, -0.16, 0.86)
      b.mass({ on: head, at, r: 0.12 * HL * (0.6 + TU * 0.4), blend: 0.06 * HL })
      b.part('tusk', { on: head, at: mad(at, V(s * 0.3, -0.5, 0.8), -0.06 * HL), dir: V(s * 0.35, -0.5, 0.8), bend: V(0, 1, 0.2), length: (0.4 + TU * 0.7) * HL * (s > 0 ? 1.04 : 0.97), radius: (0.07 + TU * 0.05) * HL, curve: 0.9,
        fork: TU > 0.55, forkAt: 0.7, forkSpread: 0.45, sink: 0.5 })
    })

    // ---- legs: columns under the mass, elbows and stifles out, round feet with short worn nails
    const thick = TK, foreZ = 0.72 * SL, hindZ = 0.0
    b.pair((s, n) => {
      const fw = 0.36 * B, hw = 0.28 * B
      const fore = [[s * 0.3 * B, Y(0.56), foreZ], [s * fw * 1.02, 0.42 * LL, foreZ - 0.05], [s * fw * 1.02, 0.17 * LL, foreZ + 0.01], [s * fw * 1.03, 0.11 * thick, foreZ + 0.02]]
      const hind = [[s * 0.23 * B, Y(0.46), hindZ], [s * hw * 1.04, 0.35 * LL, hindZ + 0.07], [s * hw * 1.02, 0.16 * LL, hindZ - 0.05], [s * hw * 1.03, 0.1 * thick, hindZ - 0.04]]
      const fl = b.chain({ name: 'fore' + n, role: 'leg', on: spine, at: 0.86, points: fore, radius: [0.18, 0.15, 0.128, 0.11].map(r => r * thick), height: [1.05, 1.05, 1.0, 1], blend: 0.1, limits: legLimits(fore), order: 0 })
      const hl = b.chain({ name: 'hind' + n, role: 'leg', on: spine, at: 0.2, points: hind, radius: [0.16, 0.13, 0.11, 0.1].map(r => r * thick), height: [1.05, 1.05, 1.0, 1], blend: 0.1, limits: legLimits(hind), order: 1 })
      // upper arm: the deltoid cap and the triceps filling the angle back to the elbow
      belly(b, fl, [s * 0.32 * B, Y(0.56), foreZ + 0.03], [s * 0.15, -1, 0.1], [0, 0, 1], [0.07 * thick, 0.08 * thick, 0.13], 0.07)
      slab(b, fl, [s * 0.26 * B, Y(0.66), foreZ - 0.15], [s * fw, 0.46 * LL, foreZ - 0.1], { wide: 0.11 * thick, thick: 0.09 * thick, face: [s, 0, -0.5], blend: 0.06 })
      b.mass({ on: fl, at: [s * fw * 1.03, 0.43 * LL, foreZ - 0.15 * thick], r: [0.07, 0.08, 0.07].map(r => r * thick), blend: 0.03 })
      // the groove between triceps and forearm, and the flat front plane of the forearm
      b.carve({ on: fl, shape: 'crease', at: [s * fw * 1.18, 0.52 * LL, foreZ - 0.04], to: [s * fw * 1.16, 0.4 * LL, foreZ - 0.13], r: 0.025, depth: 0.014 * FD })
      b.mass({ on: fl, shape: 'box', at: [s * fw, 0.3 * LL, foreZ - 0.01], r: [0.11 * thick, 0.12 * LL, 0.1 * thick], round: 0.07 * thick, blend: 0.05 })
      // thigh: a deep slab from the hip crest to the stifle, and the hamstrings behind
      slab(b, hl, [s * 0.19 * B, Y(0.66), -0.02], [s * 0.28 * B, 0.37 * LL, 0.08], { wide: 0.16 * thick, thick: 0.11 * thick, face: [s, 0.05, 0], blend: 0.08, extra: 1.05 })
      slab(b, hl, [s * 0.11 * B, Y(0.55), -0.2 * SL], [s * 0.24 * B, 0.37 * LL, -0.05], { wide: 0.11 * thick, thick: 0.09 * thick, face: [s * 0.4, 0, -1], blend: 0.07 })
      b.carve({ on: hl, shape: 'crease', at: [s * hw * 1.2, Y(0.5), -0.06], to: [s * hw * 1.16, 0.38 * LL, -0.02], r: 0.03, depth: 0.016 * FD })
      b.mass({ on: hl, at: [s * hw * 1.1, 0.35 * LL, hindZ + 0.12], r: [0.06, 0.065, 0.055].map(r => r * thick), blend: 0.035 })
      b.mass({ on: hl, at: [s * hw, 0.26 * LL, hindZ - 0.08], r: [0.1 * thick, 0.09 * LL, 0.08 * thick], blend: 0.045 })
      footOf(b, fl, fore, s, thick, g('nails.size'), FD, rng)
      footOf(b, hl, hind, s, thick * 0.92, g('nails.size'), FD, rng)
      // compression rings: a stack at each wrist and ankle, a pair behind each elbow and knee
      for (const [c, pts, rings] of [[fl, fore, 4], [hl, hind, 3]]) {
        const w = pts[2]
        for (let i = 0; i < rings; i++) ring(b, c, [w[0], w[1] + (i - 0.6) * 0.038 * LL + jit(0.006), w[2]], c.radiusAt(0.66) * 0.5, { width: 0.018, depth: 0.011 * FD })
        const k = pts[1]
        for (let i = 0; i < 2; i++) ring(b, c, [k[0], k[1] - 0.03 - i * 0.04, k[2]], c.radiusAt(0.33) * 0.5, { width: 0.02, depth: 0.012 * FD, arc: [Math.PI * 0.6, Math.PI * 1.4] })
      }
    })

    // ---- folds on the trunk: behind the shoulder, sagging across the flank, before the thigh, under the belly
    b.pair(s => {
      const out = [s, 0.1, 0]
      fold(b, spine, [spine], [[0, Y(0.92 + rise * 0.12), 0.44 * SL], [0, Y(0.66), 0.45 * SL], [0, Y(0.46), 0.5 * SL], [0, Y(0.34), 0.58 * SL]], out, { width: 0.055, depth: 0.03 * FD })
      fold(b, spine, [spine], [[0, Y(0.76), 0.33 * SL], [0, Y(0.55), 0.34 * SL], [0, Y(0.38), 0.4 * SL]], out, { width: 0.04, depth: 0.018 * FD })
      for (let i = 0; i < 3; i++) {
        const z = (0.08 + i * 0.12 + jit(0.02)) * SL, y = 0.44 + i * 0.03
        fold(b, spine, [spine], [[0, Y(y + 0.1), z - 0.06], [0, Y(y), z + 0.04], [0, Y(y - 0.08), z + 0.14]], [[s, 0.2, 0], [s, 0, 0], [s, -0.5, 0]], { width: 0.04, depth: 0.02 * FD })
      }
      fold(b, spine, [spine], [[0, Y(0.7), 0.1 * SL], [0, Y(0.52), 0.12 * SL], [0, Y(0.36), 0.17 * SL]], [s, 0, 0.15], { width: 0.05, depth: 0.025 * FD })
      for (let i = 0; i < 3; i++) {
        const z = (0.16 + i * 0.13) * SL
        fold(b, spine, [spine], [[0, Y(0.4), z], [0, Y(0.32), z + 0.02], [0, Y(0.26), z + 0.03]], [[s, 0, 0], [s, -0.6, 0], [s * 0.3, -1, 0]], { width: 0.035, depth: 0.018 * FD })
      }
    })

    // ---- tail: heavy and tapering, about a third of the body long, clubbed in some lines
    const TLen = g('tail.length'), CL = g('tail.club')
    const t0 = [0, Y(0.5), -0.2 * SL]
    const tailPts = [t0, [0, Y(0.43), -0.2 * SL - 0.13 * TLen], [0, Y(0.33) - 0.05 * TLen, -0.2 * SL - 0.28 * TLen], [0, Y(0.25) - 0.1 * TLen, -0.2 * SL - 0.41 * TLen]]
    const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 4, points: tailPts, radius: [0.15 * B, 0.11, 0.075, 0.04 + CL * 0.03], width: [1.1, 1, 0.95, 1], height: [1.1, 1, 1, 1], blend: 0.1,
      limits: [{ max: 0.35, twist: 0.1 }], style: { ignoreSize: true } })
    for (let i = 0; i < 5; i++) {
      const t = 0.12 + i * 0.15, c = tail.frame(t), r = tail.radiusAt(t)
      for (const a of [-1, 1]) b.mass({ on: tail, shape: 'crease', at: mad(c.pos, c.up, r), to: mad(mad(c.pos, c.up, -r * 0.2), c.side, a * r), r: 0.02, depth: 0.01 * FD })
    }
    if (CL > 0.25) {
      const e = tailPts[3], d = norm(sub(tailPts[3], tailPts[2]))
      b.mass({ on: tail, at: mad(e, d, 0.01), r: [0.08 * CL + 0.03, 0.07 * CL + 0.03, 0.1 * CL + 0.04], rot: qLook(d), blend: 0.04 })
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2, out = norm([Math.cos(a), Math.sin(a) * 0.9 + 0.2, 0])
        b.part('horn', { on: tail, at: add(mad(e, d, 0.02), scale(out, 0.05 * CL + 0.015)), dir: norm(add(out, scale(d, 0.3))), length: 0.05 * CL + 0.02, radius: 0.025 * CL + 0.01, blunt: 0.6, curve: 0.1, sink: 0.5 })
      }
    }

    // ---- the domes: graduated ribbed bladders seated in craters of hide, tallest over the shoulder
    const DC = g('domes.count'), DS = g('domes.size') * allo.appendage ** 0.5 * allo.ornament ** 0.5
    const prof = [0.46, 0.64, 1, 0.56], domes = []
    for (let i = 0; i < DC; i++) {
      const f = DC > 1 ? i / (DC - 1) : 0.66, z = lerp(0.3, 0.86, f) * SL
      const k = DC > 1 ? sampleList(prof, f) : 1, h = 0.23 * k * DS * (DC > 4 ? 4 / DC : 1) ** 0.5, r = h * 0.6
      const inside = [0, Y(0.5), z], top = skinHit(b, [spine, neck], inside, [0, 1, 0], 1)
      const dir = norm([jit(0.05), 1, 0.12 - f * 0.12])
      // the crater: a raised rim of hide round a shallow dish the bladder rises from
      b.mass({ on: spine, at: mad(top, [0, 1, 0], -r * 0.15), r: [r * 1.2, r * 0.32, r * 1.2], blend: r * 0.35 })
      const x0 = norm(cross(dir, [0, 0, 1])), y0 = cross(x0, dir)
      // the bladder is skin stretched over a lit chamber: a dome of flesh rising out of the hide,
      // fluted by grooves where the skin is thin enough for the light to come through
      const up = qLook(norm(cross(x0, dir)), dir)
      b.mass({ on: spine, at: mad(top, dir, h * 0.36), r: [r * 0.95, h * 0.66, r * 0.95], rot: up, blend: r * 0.18 })
      b.mass({ on: spine, at: mad(top, dir, h * 0.12), r: [r * 1.0, h * 0.3, r * 1.0], rot: up, blend: r * 0.2 })
      for (let k2 = 0; k2 < 6; k2++) {
        const a = k2 / 6 * Math.PI * 2, out = add(scale(x0, Math.cos(a)), scale(y0, Math.sin(a)))
        b.carve({ on: spine, shape: 'crease', at: mad(mad(top, dir, h * 0.5), out, r * 0.7), to: mad(mad(top, dir, h * 0.85), out, r * 0.4), r: r * 0.08, depth: r * 0.01, region: 'glow' })
      }
      // ribs of hide over the lit skin, from the crater up to the crown
      const ribs = 16
      for (let k2 = 0; k2 < ribs; k2++) {
        const a = (k2 + 0.25) / ribs * Math.PI * 2 + jit(0.04), out = add(scale(x0, Math.cos(a)), scale(y0, Math.sin(a)))
        b.part('horn', { on: spine, at: mad(mad(top, out, r * 0.98), dir, h * 0.04), dir: norm(mad(dir, out, 0.06)), bend: scale(out, -1), length: h * 1.12, radius: r * 0.07, blunt: 0.85, base: 0.4, curve: 1.35, curl: 1.15,
          sides: 5, rings: 10, flat: 0.8, sink: 0.4, slot: 'flesh', collar: false, dome: i })
      }
      // the crater rim: a smooth roll of hide round the foot of the dome
      for (let k2 = 0; k2 < 16; k2++) {
        const a = k2 / 16 * Math.PI * 2, out = add(scale(x0, Math.cos(a)), scale(y0, Math.sin(a)))
        b.mass({ on: spine, at: mad(mad(top, out, r * 1.02), dir, h * 0.06), r: [r * 0.24, r * 0.16, r * 0.24], rot: qLook(cross(out, dir), dir), blend: r * 0.14 })
      }
      b.focus(mad(top, dir, h * 0.5), Math.max(r, h) * 1.2, 2)
      domes.push(spine.id * 100 + i)
      if (i === Math.round((DC - 1) * 0.66)) b.socket('core', { on: spine, at: mad(top, dir, h * 0.4), t: 0.8, dir })
    }

    // ---- vertebral bosses along the ridge behind the domes
    const RG = g('ridges.size')
    if (RG > 0.1) for (let i = 0; i < 10; i++) {
      const z = lerp(-0.15, 0.25, i / 9) * SL, top = skinHit(b, [spine], [0, Y(0.45), z], [0, 1, 0], 1)
      b.mass({ on: spine, at: mad(top, [0, 1, 0], -0.01), r: [0.03 * RG, 0.025 * RG, 0.035 * RG].map(v => v * (1 + jit(0.15))), blend: 0.02 })
    }

    b.focus(P(0, 0, 0.6), 1.2 * HL, 2)
    b.focus(tp[3], 0.3 * HL, 2)
    b.socket('mouth', { on: jaw, at: P(0, -0.3, 0.72), dir: V(0, -0.3, 1) })
    b.socket('muzzle', { on: trunk, at: tipAt, t: 1, dir: tipDir })
    b.socket('eyes', { on: head, at: mix(eyes[0].at, eyes[1].at, 0.5), dir: fr.F })
    b.socket('saddle', { on: spine, at: skinHit(b, [spine], [0, Y(0.5), 0.12 * SL], [0, 1, 0], 1), t: 0.4, dir: [0, 1, 0] })
    b.info.signature = { action: 'call', glow: 'glow', socket: 'core', voice: 'muzzle' }
    b.info.gait = { style: 'cursorial', gaits: ['walk', 'amble'] }
    b.drive('pulse', { region: 'glow', rate: 0.12, depth: 0.6 })
  },

  skin(g, ctx) {
    const glow = g('domes.glow'), type = ctx.genome.archetype
    const glowHex = (h, k) => {
      const c = [(h >> 16 & 255), (h >> 8 & 255), h & 255].map(v => Math.round(v * (0.55 + 0.45 * k)))
      return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')
    }
    const S = SKINS[type] ?? SKINS.stonebellow
    return {
      covering: { base: 'hide', roughness: 0.86 }, pattern: S.pattern, gelGlow: 0.35 + 0.5 * glow,
      reliefs: [{ map: 'cracked', repeat: 6, depth: 0.9, mask: 0 }, { map: 'fold', repeat: 8, depth: 0.8, mask: 1 }, { map: 'pore', repeat: 16, depth: 0.4, mask: 2 }],
      palette: { ...S.palette, glow: glowHex(S.glow, glow), accent: glowHex(S.glow, glow) }
    }
  }
})

// Painted schemes, one per archetype. The stonebellow matches the reference painting.
const SKINS = {
  stonebellow: { glow: 0x96441a, pattern: 'none',
    palette: { dorsal: '#37312c', flank: '#4b443d', ventral: '#9c8a7e', limb: '#433c36', extremity: '#36302b', hard: '#3e3630', hardTip: '#6a5e50', inner: '#8e5a4e', socket: '#3a322c', mark: '#3e3732', mark2: '#5a5148', callus: '#655c53', iris: '#8a6030', sclera: '#2e2622', membrane: '#b0581a', dust: '#5c554d' } },
  emberback: { glow: 0xa8340c, pattern: 'none',
    palette: { dorsal: '#252120', flank: '#312c29', ventral: '#5a514a', limb: '#28231f', extremity: '#1d1917', hard: '#2e2824', hardTip: '#5a4e44', inner: '#8a3a2c', mark: '#6a3018', mark2: '#3e3833', callus: '#55504a', iris: '#d0802a', sclera: '#221a16', membrane: '#b8401a', dust: '#3a3430' } },
  saltstrider: { glow: 0x2c8a80, pattern: { kind: 'speckle', coverage: 0.3, size: 0.6, color: 'mark' },
    palette: { dorsal: '#5a534a', flank: '#6a6257', ventral: '#857c70', limb: '#5a5249', extremity: '#423c35', hard: '#4a4238', hardTip: '#786c5c', inner: '#9a6458', mark: '#5a534a', mark2: '#9c9488', callus: '#a0978a', iris: '#4a7a76', sclera: '#3e3832', membrane: '#2a8a80', dust: '#7a7266' } },
  mirewallow: { glow: 0x5a7a18, pattern: { kind: 'speckle', coverage: 0.35, size: 0.35, color: 'mark' },
    palette: { dorsal: '#2d2e25', flank: '#3a3b30', ventral: '#5e5c4a', limb: '#33342b', extremity: '#25281e', hard: '#3e3a2e', hardTip: '#6c6450', inner: '#94564a', mark: '#2a2b22', mark2: '#4a4a3c', callus: '#5e5f4c', iris: '#a8842a', sclera: '#26241c', membrane: '#7a8a22', dust: '#45473a' } },
  tuskwarden: { glow: 0x2c3466, pattern: { kind: 'marbling', coverage: 0.35, size: 0.5, color: 'mark' },
    palette: { dorsal: '#2f3134', flank: '#3f4145', ventral: '#75736f', limb: '#36383c', extremity: '#28292c', hard: '#5a5042', hardTip: '#9a8c72', inner: '#94544e', mark: '#2a2b2e', mark2: '#4e5054', callus: '#6e6e6a', iris: '#7a8fc0', sclera: '#262629', membrane: '#3a4a9a', dust: '#4e4e4c' } }
}

// A fold of skin laid round a limb at a height: a ring of crease, or part of one with `arc` [from, to]
// (radians, 0 in front, increasing to the outside).
function ring(b, chain, c, r, { width, depth, arc = [0, Math.PI * 2] }) {
  const n = 9, path = [], out = []
  for (let i = 0; i < n; i++) {
    const a = lerp(arc[0], arc[1], i / (n - 1)), d = [Math.sin(a), 0, Math.cos(a)]
    path.push(mad(c, d, r)); out.push(d)
  }
  fold(b, chain, [chain], path, out, { width, depth })
}

// An elephantine foot: a column that barely flares, a flat sole, and short dark nails tucked
// under a lip of skin round the front of the rim.
function footOf(b, chain, pts, s, k, nails, FD, rng) {
  const tip = pts[pts.length - 1], R = 0.135 * k, c = [tip[0], 0, tip[2] + R * 0.04]
  b.mass({ on: chain, shape: 'box', at: [c[0], R * 0.3, c[2]], r: [R * 1.02, R * 0.3, R * 1.04], round: R * 0.22, blend: R * 0.3 })
  const n = 4, spread = 1.25
  for (let i = 0; i < n; i++) {
    const a = lerp(-spread / 2, spread / 2, i / (n - 1)) + s * 0.1, d = [Math.sin(a) * s, 0, Math.cos(a)]
    const at = add([c[0], R * 0.2, c[2]], scale(d, R * 1.02)), nl = R * 0.36 * nails * (1 - Math.abs(i - 1.5) * 0.1) * (1 + (rng.next() - 0.5) * 0.2)
    // the nail sits low in the rim, worn short, under an overhanging lip of skin
    b.part('nail', { on: chain, at, dir: norm(add(d, [0, -0.2, 0])), bend: [0, -1, 0], length: nl, radius: nl * 0.4, curve: 0.25, blunt: 0.95, sink: 0.5, joint: chain.tip, rings: 4, sides: 9, collar: false })
    const lat = [d[2], 0, -d[0]]
    b.mass({ on: chain, shape: 'capsule', at: add(mad(at, lat, -R * 0.2), [0, R * 0.2, 0]), to: add(mad(at, lat, R * 0.2), [0, R * 0.2, 0]), r: R * 0.1, blend: R * 0.08 })
    if (i) {
      const m = (a + lerp(-spread / 2, spread / 2, (i - 1) / (n - 1)) + s * 0.1) / 2, dm = [Math.sin(m) * s, 0, Math.cos(m)]
      b.carve({ on: chain, shape: 'crease', at: add([c[0], R * 0.7, c[2]], scale(dm, R * 0.9)), to: add([c[0], R * 0.02, c[2]], scale(dm, R * 1.06)), r: R * 0.07, depth: R * 0.06 })
    }
  }
  b.foot(chain, { radius: tip[1], kind: 'pillar', toes: n })
  void FD
}
