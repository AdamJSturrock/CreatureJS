// Abyssarch: a vaulted leviathan. Rorqual head over a deep pleated throat, four
// long hydrofoil flippers, a knuckled dorsal ridge, a horizontal fluke and a row
// of fine lure filaments with glowing tips. Old animals are crusted and scarred.
//
// Builder units: the trunk, from the pelvis (z 0) to the front of the throat, is
// about 1 long. y is up from the lowest flipper tip.

import { defineClade, gene, count } from '../genome/genome.js'
import { allometry } from '../genome/allometry.js'
import { qEuler, qLook, mad, sub, dot, norm, lerp, clamp } from '../core/math.js'
import { headFrame, cameraEye } from './kit/head.js'
import { skinHit, slab } from './kit/shape.js'

const D = Math.PI / 180
const TYPICAL = 30
const REF = allometry(TYPICAL, { medium: 'sea' })
const smooth01 = t => { t = clamp(t); return t * t * (3 - 2 * t) }

// Lids heavy and level: an old, patient animal, not a staring one.
const TEMPER = { cover: 0.38, lower: 0.78, tilt: -0.05, arch: 0.55, brow: 1.2 }

// Each archetype's skin: palette roles, pattern layers and roughness.
const LOOKS = {
  // Slate back breaking into pale dapples down the flanks, a cream pleated throat, cyan lures.
  sovereign: { scheme: 'slate', palette: {
    dorsal: '#2b2f34', flank: '#4b4f54', ventral: '#9a968c', limb: '#3a3d42', extremity: '#2a2d31', mark: '#30343a', mark2: '#5a5e62',
    glow: '#6ef0ff', hard: '#4a463f', hardTip: '#9b9384', iris: '#8a4a22', socket: '#232528', callus: '#a9a497', membrane: '#43474c', inner: '#3d2f31' },
  pattern: sc => [{ kind: 'speckle', coverage: 0.5 + 0.2 * sc, size: 0.4, color: 'mark2' }, { kind: 'marbling', coverage: 0.2, size: 0.7 }] },
  // Lightless water: near black with a wine-dark throat and a long fan of lures.
  lanternback: { scheme: 'abyss', rough: 0.5, palette: {
    dorsal: '#1c1a1c', flank: '#262123', ventral: '#45363a', limb: '#201c1e', extremity: '#171415', mark: '#141112', mark2: '#3e3436',
    glow: '#5ef2ff', hard: '#3a3230', hardTip: '#6d625a', iris: '#3a5560', socket: '#100d0e', callus: '#4a3f3f', membrane: '#2a2224', inner: '#3a1e22' },
  pattern: () => [{ kind: 'speckle', coverage: 0.35, size: 0.35, color: 'mark2' }] },
  // Open water: blue-grey back, a pale belly on a ragged line, few scars.
  shoalrunner: { scheme: 'pelagic', rough: 0.6, palette: {
    dorsal: '#2d3a48', flank: '#4a5a69', ventral: '#b3b8ba', limb: '#2b3846', extremity: '#25303c', mark: '#25303b', mark2: '#c2c6c6',
    glow: '#9af0ff', hard: '#5c6066', hardTip: '#b5b2a8', iris: '#5a3d22', socket: '#1d2329', callus: '#9aa3a8', membrane: '#33404e', inner: '#40343a' },
  pattern: () => [{ kind: 'bellyLine', coverage: 0.45 }, { kind: 'speckle', coverage: 0.3, size: 0.35 }] },
  // An old giant of the trench: charcoal, scar-raked and chalky with crust.
  gravekeel: { scheme: 'ash', rough: 0.82, palette: {
    dorsal: '#222324', flank: '#333435', ventral: '#77736c', limb: '#29292a', extremity: '#1d1e1f', mark: '#1a1b1c', mark2: '#6e6a63',
    glow: '#7df2e6', hard: '#7d7466', hardTip: '#c4baa8', iris: '#7a5a2a', socket: '#151617', callus: '#55565a', membrane: '#2b2c2d', inner: '#35292a' },
  pattern: sc => [{ kind: 'speckle', coverage: 0.22 + 0.1 * sc, size: 0.28, color: 'mark2' }, { kind: 'marbling', coverage: 0.22, size: 0.6 }] },
  // Under pack ice: pale blue-grey with darker spots, a white throat.
  icekeel: { scheme: 'glacier', rough: 0.62, palette: {
    dorsal: '#4f6072', flank: '#718293', ventral: '#c4ccd2', limb: '#475768', extremity: '#3b4858', mark: '#3c4b5e', mark2: '#a6b4c0',
    glow: '#bff6ff', hard: '#858b93', hardTip: '#dce3e8', iris: '#2e4a5e', socket: '#2b3540', callus: '#b3bec6', membrane: '#56667a', inner: '#4a3e46' },
  pattern: () => [{ kind: 'spots', coverage: 0.35, size: 0.7 }, { kind: 'speckle', coverage: 0.3, size: 0.35, color: 'mark2' }] }
}

export default defineClade({
  id: 'abyssarch', name: 'Abyssarch', medium: 'sea', measure: 'length',
  size: { min: 8, max: 80, typical: TYPICAL },
  temper: { boldness: 0.7, curiosity: 0.35, sociability: 0.3, aggression: 0.2 },
  genes: {
    'body.bulk': gene(0.85, 1.22, 1),
    'body.length': gene(0.86, 1.2, 1, { axes: { robust: -0.3 } }),
    'body.arch': gene(0, 0.1, 0.045),
    'throat.size': gene(0.75, 1.3, 1, { axes: { robust: 0.5 } }),
    'throat.pleats': count(12, 22, 18),
    'head.size': gene(0.86, 1.2, 1),
    'head.lift': gene(-0.06, 0.14, 0.03),
    'snout.length': gene(0.85, 1.25, 1),
    'jaw.bow': gene(0.55, 1.3, 1),
    'brow.size': gene(0.9, 2.1, 1.6),
    'eyes.size': gene(0.75, 1.35, 1),
    'eyes.pairs': count(1, 2, 2),
    'flippers.length': gene(0.75, 1.25, 1),
    'flippers.width': gene(0.8, 1.3, 1),
    'flippers.hind': gene(0.5, 1.2, 1),
    'tail.length': gene(0.8, 1.3, 1),
    'tail.lift': gene(0, 0.26, 0.15),
    'fluke.span': gene(0.75, 1.3, 1),
    'ridge.size': gene(0.25, 1.5, 1, { axes: { ornate: 0.6, mature: 0.3 } }),
    'ridge.count': count(8, 16, 13),
    'lures.count': count(0, 10, 7),
    'lures.length': gene(0.5, 1.5, 1),
    'crust.amount': gene(0, 1, 0.7, { axes: { mature: 0.8 } }),
    'scars.amount': gene(0, 1, 0.5, { axes: { mature: 0.6 } })
  },
  archetypes: [
    { name: 'sovereign', size: 30, genes: {} },
    { name: 'lanternback', size: 15, genes: { 'body.bulk': 0.9, 'lures.count': 10, 'lures.length': 1.3, 'crust.amount': 0.15, 'ridge.size': 0.55, 'scars.amount': 0.2, 'eyes.pairs': 2, 'eyes.size': 1.3, 'throat.size': 0.85 },
      skin: { scheme: 'abyss' } },
    { name: 'shoalrunner', size: 19, genes: { 'body.bulk': 0.87, 'body.length': 1.18, 'flippers.length': 0.8, 'flippers.width': 0.85, 'lures.count': 0, 'crust.amount': 0.1, 'ridge.size': 0.35, 'ridge.count': 8, 'eyes.pairs': 1, 'tail.lift': 0.02, 'jaw.bow': 0.7, 'head.lift': 0 },
      skin: { scheme: 'pelagic' } },
    { name: 'gravekeel', size: 62, genes: { 'body.bulk': 1.2, 'ridge.size': 1.5, 'ridge.count': 13, 'crust.amount': 1, 'scars.amount': 1, 'brow.size': 1.5, 'throat.size': 1.25, 'flippers.length': 1.1, 'eyes.size': 0.8, 'lures.count': 5 },
      skin: { scheme: 'ash' } },
    { name: 'icekeel', size: 22, genes: { 'flippers.length': 1.25, 'flippers.width': 0.85, 'flippers.hind': 1.15, 'tail.lift': 0.16, 'body.bulk': 0.92, 'crust.amount': 0.35, 'lures.count': 4 },
      skin: { scheme: 'glacier' } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx
    const k = {
      head: (allo.head / REF.head) * g('head.size'),
      eye: (allo.eye / REF.eye) ** 0.35 * g('eyes.size'),
      orn: allo.ornament,
      bulk: g('body.bulk') * allo.bulk / REF.bulk,
      fold: allo.fold
    }
    const S = 0.84 * g('body.length'), B = k.bulk, W = Math.sqrt(B)
    const Z = z => z * S

    // ---- trunk ------------------------------------------------------------
    // A spindle as deep as the head at the front, its back vaulted just behind the skull.
    const A = g('body.arch')
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 4,
      points: [[0, 0.465, Z(0)], [0, 0.5 + A * 0.4, Z(0.26)], [0, 0.535 + A * 0.8, Z(0.5)], [0, 0.55 + A * 0.6, Z(0.68)], [0, 0.56 + A * 0.3, Z(0.76)]],
      radius: [0.12, 0.19, 0.235, 0.24, 0.22].map(r => r * B), width: [1.0, 1.02, 1.0, 1.02, 1.04], height: [1.05, 1.12, 1.16, 1.15, 1.1],
      limits: [{ max: 0.12, twist: 0.05 }]
    })
    // Pleated throat: the dominant ventral mass, from the chin back to the navel.
    const T = g('throat.size')
    b.mass({ on: spine, at: [0, 0.37, Z(0.84)], r: [0.245 * B, 0.225 * T, 0.34], rot: qEuler(0.12, 0, 0), blend: 0.06 })
    b.mass({ on: spine, at: [0, 0.375, Z(0.56)], r: [0.22 * B, 0.185 * T, 0.28], blend: 0.08 })
    // Loin taper into the tail stock.
    b.mass({ on: spine, at: [0, 0.43, Z(0.2)], r: [0.12 * B, 0.1 * B, 0.2], blend: 0.07 })

    // ---- tail -------------------------------------------------------------
    // Keeled tail stock rising to the fluke.
    const TL = 1.0 * g('tail.length'), TU = g('tail.lift')
    const tz = z => Z(0) - z * TL
    const tailPts = [[0, 0.465, tz(0)], [0, 0.445, tz(0.2)], [0, 0.455 + TU * 0.4, tz(0.38)], [0, 0.49 + TU, tz(0.52)], [0, 0.54 + TU * 1.75, tz(0.62)]]
    const tail = b.chain({
      name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: tailPts,
      radius: [0.12 * B, 0.104 * B, 0.082, 0.058, 0.034], width: [1.0, 0.78, 0.6, 0.6, 1.05], height: [1.0, 1.32, 1.5, 1.35, 0.72],
      blend: 0.08, limits: [{ axis: [1, 0, 0], min: -0.3, max: 0.3 }]
    })

    // ---- head -------------------------------------------------------------
    // Head frame: x out, y up, z from the back of the skull (0) to the snout (1), in head lengths.
    const HL = 0.66 * k.head, lift = g('head.lift'), SN = g('snout.length')
    const fr = headFrame(spine, { length: HL, pitch: -lift, origin: spine.point(0.86) })
    const P = (x, y, z) => fr.P(x, y, z <= 0.4 ? z : 0.4 + (z - 0.4) * SN)
    const head = b.chain({
      name: 'head', role: 'head', on: spine, at: 0.86, joints: 2,
      points: [P(0, 0.02, 0), P(0, 0.0, 0.32), P(0, -0.04, 0.62), P(0, -0.09, 0.86), P(0, -0.12, 0.98)],
      radius: [0.42, 0.38, 0.33, 0.28, 0.21].map(r => r * HL * W), width: [1.3, 1.4, 1.44, 1.46, 1.42], height: [0.9, 0.8, 0.72, 0.62, 0.58],
      square: 0.08, blend: 0.07, limits: [{ max: 0.15, twist: 0.05 }]
    })
    // The lower jaw, bowed outward, modelled barely open and closed at rest.
    const open = 3 * D, bow = g('jaw.bow'), hinge = [-0.34 - 0.08 * bow, 0.26]
    const swing = (x, y, z) => {
      const dy = y - hinge[0], dz = z - hinge[1], c = Math.cos(open), s = Math.sin(open)
      return P(x, hinge[0] + dy * c - dz * s, hinge[1] + dy * s + dz * c)
    }
    const jaw = b.chain({
      name: 'jaw', role: 'jaw', on: head, at: 0.3, joints: 2,
      points: [swing(0, hinge[0], hinge[1]), swing(0, -0.36 - 0.06 * bow, 0.52), swing(0, -0.31 - 0.03 * bow, 0.78), swing(0, -0.25, 0.95)],
      radius: [0.3, 0.33, 0.31, 0.22].map(r => r * HL * W), width: [1.7, 1.88, 1.92, 1.75], height: [0.5, 0.48, 0.46, 0.5],
      square: 0.05, blend: 0.03, style: { open },
      limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.6 }]
    })
    b.rest(jaw.base, [-open, 0, 0])

    // ---- flippers and fluke -----------------------------------------------
    // Swept tubes flattened into blades: a fleshy arm, broadest a third of the way out, a curved tip.
    const FL = g('flippers.length'), FW = g('flippers.width'), HF = g('flippers.hind')
    const flipper = (s, n, name, at, pts, chord, thick, order) => b.chain({
      name: name + n, role: 'fin', order, on: spine, at, build: 'sweep', joints: 4,
      points: pts.map(([x, y, z]) => [s * x, y, z]), radius: chord, width: 1, height: thick, up: [0, 1, 0], style: { sides: 16 },
      limits: [{ max: 0.7, twist: 0.5 }, { axis: [0, 0, 1], min: -0.4, max: 0.4 }]
    })
    const along = (o, d, ts) => ts.map(([u, e]) => [o[0] + d[0] * u + e[0], o[1] + d[1] * u + e[1], o[2] + d[2] * u + e[2]])
    const fore = b.pair((s, n) => {
      const L = 0.82 * FL, d = norm([0.62, -0.55, -0.2])
      const pts = [[0.1 * B, 0.44, Z(0.68)], ...along([0.24 * B, 0.41, Z(0.66)], d, [[0, [0, 0, 0]], [0.22 * L, [0, 0, 0.02]], [0.45 * L, [0, 0, 0.015]], [0.68 * L, [0, 0.01, -0.03]], [0.86 * L, [-0.01, 0.03, -0.1]], [0.97 * L, [-0.02, 0.05, -0.16]]])]
      return flipper(s, n, 'fore', 0.82, pts, [0.07, 0.078, 0.078, 0.07, 0.056, 0.04, 0.016], [0.8, 0.58, 0.46, 0.42, 0.42, 0.45, 0.5], 0)
    })
    const hind = b.pair((s, n) => {
      const L = 0.52 * HF * FL, d = norm([0.55, -0.55, -0.55])
      const pts = [[0.06 * B, 0.42, Z(0.04)], ...along([0.13 * B, 0.4, Z(0.02)], d, [[0, [0, 0, 0]], [0.25 * L, [0, 0, 0.01]], [0.55 * L, [0, 0, 0]], [0.82 * L, [0, 0.01, -0.03]], [0.98 * L, [0, 0.02, -0.07]]])]
      return flipper(s, n, 'hind', 0.06, pts, [0.05, 0.055, 0.055, 0.045, 0.03, 0.012], [0.8, 0.56, 0.46, 0.44, 0.45, 0.5], 1)
    })
    // Each flipper's trailing half is a thin cambered blade on finger rays, scalloped at its edge.
    for (const f of fore) b.part('fin', { on: f, from: 0.12, to: 0.99, theta: -Math.PI / 2, height: [0.025, 0.1, 0.155, 0.155, 0.125, 0.075, 0.025].map(h => h * FW), lean: 0.08, rays: 6, scallop: 0.07, pleats: 0, cup: -0.18, thickness: 0.007, rows: 24 })
    for (const f of hind) b.part('fin', { on: f, from: 0.15, to: 0.99, theta: -Math.PI / 2, height: [0.025, 0.09, 0.11, 0.09, 0.05, 0.012].map(h => h * FW * HF), lean: 0.08, rays: 4, scallop: 0.07, pleats: 0, cup: -0.15, thickness: 0.006, rows: 18 })
    // Flukes: a crescent, the leading edge swept back to pointed tips.
    const FS = g('fluke.span'), tipP = tailPts[4]
    b.pair((s, n) => b.chain({
      name: 'fluke' + n, role: 'fin', on: tail, at: 1, build: 'sweep', joints: 2,
      points: [[-s * 0.012, tipP[1], tipP[2] + 0.022], [s * 0.11 * FS, tipP[1] + 0.008, tipP[2] - 0.02], [s * 0.25 * FS, tipP[1] + 0.022, tipP[2] - 0.075], [s * 0.37 * FS, tipP[1] + 0.04, tipP[2] - 0.165]],
      radius: [0.07, 0.108, 0.08, 0.02], width: 1, height: [0.15, 0.13, 0.13, 0.3], up: [0, 1, 0],
      limits: [{ axis: [0, 0, 1], min: -0.25, max: 0.25 }], style: { sides: 12 }
    }))

    // ---- survey -------------------------------------------------------------
    // Every surface point the detail needs, read from one field before the detail changes it.
    const ER = 0.026 * k.eye, BR = g('brow.size')
    const local = p => {
      const q = sub(p, fr.O), z = dot(q, fr.F) / HL
      return [dot(q, fr.S) / HL, dot(q, fr.U) / HL, z <= 0.4 ? z : 0.4 + (z - 0.4) / SN]
    }
    const eyeAt = (y, z, sink) => {
      const q = local(skinHit(b, [head, spine], P(0.1, y, z), fr.V(1, 0, 0.08), HL))
      return [Math.abs(q[0]) - sink, q[1], q[2]]
    }
    const e1 = eyeAt(-0.15, 0.4, ER * 0.45), e2 = eyeAt(-0.2, 0.24, ER * 0.3)
    const backTop = z => z > Z(0.05) ? skinHit(b, z > Z(0.7) ? [spine, head] : [spine], [0, 0.5, z], [0, 1, 0], 1) : skinHit(b, [tail], [0, tailPts[1][1], z], [0, 1, 0], 1)
    const NR = g('ridge.count'), RS = g('ridge.size') * k.orn
    const ridge = Array.from({ length: NR }, (_, i) => {
      const f = i / Math.max(1, NR - 1), z = lerp(Z(0.77), tz(0.12), f ** 0.9)
      return { f, z, p: backTop(z), on: z > Z(0.05) ? spine : tail }
    })
    const budget = Math.floor((96 - b.joints.length - (g('eyes.pairs') > 1 ? 16 : 12)) / 3)
    const NL = Math.min(g('lures.count'), budget, 10)
    const lureZ = Array.from({ length: NL }, (_, i) => lerp(Z(0.7), Z(0.14), i / Math.max(1, NL - 1)))
    const lureTop = lureZ.map(backTop)
    const NP = g('throat.pleats'), gap = 0.75 * B / NP
    const pleats = Array.from({ length: NP }, (_, i) => {
      const a = lerp(-1.6, 1.6, (i + 0.5) / NP), out = [Math.sin(a), -Math.cos(a), 0]
      return [Z(1.1), Z(1.0), Z(0.88), Z(0.74), Z(0.6), Z(0.47), Z(0.36) + Math.abs(a) * 0.1].map(z => skinHit(b, [spine], [0, 0.42, z], out, 1))
    })
    const crust = g('crust.amount')
    const lumps = crust > 0.3 ? [[0.06, 0.74, 0.07], [-0.1, 0.86, 0.06], [0.0, 0.98, 0.06]].map(([x, z, r]) => [skinHit(b, [head], P(x, 0, z), fr.V(0, 1, 0), HL), r]) : []
    const saddle = backTop(Z(0.55))

    // ---- face ---------------------------------------------------------------
    const hm = (at, r, blend, rot) => b.mass({ on: head, at, r: r.map(v => v * HL), blend: blend * HL, rot })
    const hc = (p, q, r, blend) => b.mass({ on: head, shape: 'capsule', at: p, to: q, r: r.map(v => v * HL), blend: blend * HL })
    // Upper lip: an overhanging roll that follows the gape, high at the prow and falling past the eye.
    const lipY = z => lerp(-0.4 - 0.08 * bow, -0.2, smooth01((z - 0.2) / 0.78) ** 0.8)
    const lipX = z => lerp(0.46, 0.27, clamp((z - 0.3) / 0.7)) * W
    b.pair(s => {
      for (let i = 0; i < 4; i++) {
        const z0 = 0.22 + i * 0.19, z1 = z0 + 0.2
        hc(P(s * lipX(z0), lipY(z0) + 0.01, z0), P(s * lipX(z1), lipY(z1) + 0.01, z1), [0.05, 0.045], 0.04)
      }
      // Lower lip: a roll along the jaw's upper edge that meets the upper lip, so the closed mouth is a seam.
      for (let i = 0; i < 4; i++) {
        const z0 = 0.2 + i * 0.19, z1 = z0 + 0.2
        b.mass({ on: jaw, shape: 'capsule', at: swing(s * lipX(z0) * 0.98, lipY(z0) - 0.06, z0), to: swing(s * lipX(z1) * 0.98, lipY(z1) - 0.06, z1), r: [0.055 * HL, 0.05 * HL], blend: 0.03 * HL })
      }
      // The gape: a dark undercut seam from the prow back past the eye, cut through head, jaw and throat.
      const gz = [0.99, 0.82, 0.62, 0.42, 0.22, 0.02], gx = z => z > 0.9 ? lipX(z) * lerp(0.95, 0.35, (z - 0.9) / 0.1) : lipX(z) * 1.02
      for (let i = 0; i < gz.length - 1; i++) {
        const z0 = gz[i], z1 = gz[i + 1]
        b.carve({ on: head, all: true, shape: 'crease', at: P(s * gx(z0), lipY(z0) - 0.045, z0), to: P(s * gx(z1), lipY(z1) - 0.045, z1), r: 0.012 * HL, depth: 0.022 * HL * (i ? 1 : 0.6) })
      }
    })
    // The prow: a small downward point of the upper lip on the midline.
    hm(P(0, -0.17, 0.97), [0.07, 0.07, 0.05], 0.04)
    // Rostral ridge down the midline of a flat-topped snout, and a blowhole with its splash guard.
    hc(P(0, 0.2, 0.32), P(0, 0.02, 0.96), [0.04, 0.03], 0.05)
    b.pair(s => {
      b.carve({ on: head, at: P(s * 0.035, 0.31, 0.16), r: [0.018 * HL, 0.012 * HL, 0.05 * HL], rot: qEuler(0, s * 0.3, 0), region: 'nostril', blend: 0.01 * HL })
      hm(P(s * 0.05, 0.3, 0.24), [0.05, 0.035, 0.05], 0.03)
    })
    // Eyes: small, low behind the gape under a heavy brow, a second smaller pair behind.
    // The head melts into the trunk, so each socket is also cut from the finished body.
    const c = { b, P, V: fr.V, L: HL, head, temper: TEMPER, recess: false, brow: 0, cheek: 0.8, size: ctx.size }
    const socket = (e, R) => b.carve({ on: head, all: true, at: mad(e.at, e.dir, 0.3 * R), r: [1.05 * R, 0.95 * R, 1.05 * R], rot: qLook(e.dir), region: 'socket', blend: 0.25 * R })
    b.pair((s, n) => {
      const e = cameraEye(c, s, n, e1, [0.9, 0.04, 0.4], ER, 'round', true)
      socket(e, e.radius)
      // brow: a shelf of bone longer than the eye, overhanging it
      hc(P(s * (e1[0] - 0.02), e1[1] + ER * 1.6, e1[2] + ER * 2.2), P(s * (e1[0] + 0.01), e1[1] + ER * 1.3, e1[2] - ER * 2.4), [ER * 1.1 * BR, ER * 0.9 * BR], ER * 0.8)
      // bony bosses along the brow, so its edge is knobbed rather than smooth
      for (let j = 0; j < 3; j++) hm(P(s * (e1[0] - 0.01), e1[1] + ER * (1.9 - j * 0.15), e1[2] + ER * (1.8 - j * 1.9)), [ER * 0.9 * BR, ER * 0.7 * BR, ER * 0.9 * BR], ER * 0.5)
      // cheek boss behind and below the eye, over the jaw joint
      hm(P(s * (e1[0] - 0.06), e1[1] - 0.07, e1[2] - 0.15), [0.06, 0.06, 0.1], 0.05)
    })
    if (g('eyes.pairs') > 1) b.pair((s, n) => {
      socket(cameraEye(c, s, n + '2', e2, [0.97, -0.05, 0.1], ER * 0.6, 'round', false), ER * 0.6 * HL)
      hc(P(s * (e2[0] - 0.02), e2[1] + ER * 1.1, e2[2] + ER * 1.4), P(s * e2[0], e2[1] + ER * 0.9, e2[2] - ER * 1.6), [ER * 0.75 * BR, ER * 0.6 * BR], ER * 0.6)
    })
    b.focus(P(0, -0.12, 0.45), 0.42 * HL, 1.8)
    b.socket('mouth', { on: jaw, at: P(0, -0.12, 0.96), dir: fr.F })
    b.socket('eyes', { on: head, at: P(0, -0.1, 0.42), dir: fr.F })
    b.socket('muzzle', { on: head, at: P(0, -0.07, 1), dir: fr.F })

    // ---- body detail --------------------------------------------------------
    // Flipper roots: the muscles swell out of the chest and hips.
    b.pair(s => {
      // deltoid and pelvic fillets: muscle sheets running out along each flipper's root
      slab(b, spine, [s * 0.12 * B, 0.48, Z(0.71)], [s * 0.3 * B, 0.39, Z(0.645)], { wide: 0.1, thick: 0.05, face: [s * 0.55, 0.85, 0], blend: 0.05, extra: 1.1 })
      b.mass({ on: spine, at: [s * 0.17 * B, 0.42, Z(0.62)], r: [0.06, 0.06, 0.11], rot: qEuler(0, 0, -s * 0.5), blend: 0.05 })
      slab(b, spine, [s * 0.06 * B, 0.44, Z(0.08)], [s * 0.19 * B, 0.37, Z(-0.01)], { wide: 0.07, thick: 0.04, face: [s * 0.5, 0.85, 0], blend: 0.04, extra: 1.1 })
    })
    // Throat pleats: grooves from the chin to the navel, fanning round the ventral pouch.
    b.focus([0, 0.26, Z(0.78)], 0.34, 2.4)
    for (const pts of pleats) for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1], d = sub(q, p)
      b.carve({ on: spine, shape: 'crease', at: mad(p, d, -1 / 6), to: mad(q, d, 1 / 6), r: gap * 0.34, depth: 0.024 + 0.005 * k.fold })
    }
    // Dorsal crest: curved, laterally flat fins of skin from behind the skull to the tail stock,
    // tallest at the front, each on a fleshy swelling of the back.
    const step = (Z(0.77) - tz(0.12)) / NR, lean = norm([0, 1, -0.8])
    for (const r of ridge) {
      const h = lerp(0.14, 0.045, r.f) * RS, w = lerp(0.062, 0.026, r.f) * Math.sqrt(RS)
      r.h = h
      b.mass({ on: r.on, at: mad(r.p, [0, 1, -0.2], -h * 0.05), r: [w * 1.1, h * 0.3, step * 0.52], rot: qEuler(-0.15, 0, 0), blend: 0.02 })
      b.part('spine', { on: r.on, at: mad(r.p, [0, 1, 0], h * 0.12), dir: lean, bend: [0, -0.3, -1], length: h, radius: w, flat: 0.38, curve: 0.55, thin: 0.35, base: 0.35, keel: 0, sides: 8, rings: 6, sink: 0.35, slot: 'flesh' })
    }
    // Lures: slender filaments rising and arching back over the crest, each ending in a glowing bulb.
    const LL = g('lures.length') * k.orn
    lureZ.forEach((z, i) => {
      const f = i / Math.max(1, NL - 1), s = i % 2 ? -1 : 1, L = lerp(0.44, 0.22, f) * LL * (1 + 0.08 * Math.sin(i * 2.3)), x = s * 0.03
      const o = [x, lureTop[i][1] - 0.012, z], sw = s * L * 0.05
      const pts = [o, [x + sw * 0.2, o[1] + L * 0.36, z - L * 0.1], [x + sw * 0.5, o[1] + L * 0.6, z - L * 0.36], [x + sw * 0.8, o[1] + L * 0.66, z - L * 0.66], [x + sw, o[1] + L * 0.58, z - L * 0.94]]
      const lure = b.chain({ name: 'lure' + i, role: 'antenna', on: spine, at: clamp(z / Z(0.76)), build: 'sweep', joints: 2, points: pts,
        radius: [0.0065, 0.0045, 0.0034, 0.0028, 0.0024], style: { sides: 5 }, limits: [{ max: 0.5 }] })
      const tip = pts[4], d = norm(sub(tip, pts[3]))
      b.part('horn', { on: lure, at: mad(tip, d, -0.004), dir: d, joint: lure.tip, length: 0.024, radius: 0.0095, blunt: 1, thin: -0.45, curve: 0, ridge: 0, base: 0, sides: 8, rings: 4, sink: 0.2, collar: false, slot: 'gel' })
    })

    // ---- encrustation ------------------------------------------------------
    // Barnacle colonies on the prow, cheeks, jaw, knuckles and flipper leading edges:
    // a crusted swelling of the hide with chalky shells packed on it.
    const rc = ctx.rng('crust')
    const shell = (on, where, r) => b.part('horn', { on, ...where, length: r * rc.range(1, 1.35), radius: r * 0.85, lean: rc.range(-0.3, 0.3), blunt: 0.8, curve: 0, ridge: 0, base: 0.3, thin: -0.25, sides: 6, rings: 3, sink: 0.5, collar: false })
    const colony = (on, t0, dt, th0, dth, n, size) => {
      for (let i = 0; i < n; i++) shell(on, { t: clamp(t0 + rc.range(-dt, dt), 0.02, 0.98), theta: th0 + rc.range(-dth, dth) }, size * rc.range(0.45, 1))
    }
    if (crust > 0.05) {
      const n = c0 => Math.round(c0 * (0.4 + crust))
      for (const [p, r] of lumps) b.mass({ on: head, at: p, r: [r * HL, r * 0.45 * HL, r * 1.2 * HL], blend: r * 0.6 * HL })
      // size-graded colonies: crowded and large on the prow and cheek bosses, sparse at their edges
      const colonyOf = (on, from, to, theta, spread, size, count) => b.part('growths', { on, type: 'barnacle', from, to, theta, spread, size, count: n(count), spacing: 2.1, edge: 0.75, jitter: 0.45 })
      colonyOf(head, 0.5, 0.99, 0, 1.6, [0.01, 0.022, 0.018, 0.011], 30)
      b.pair(s => {
        colonyOf(head, 0.08, 0.3, s * 1.95, 0.7, [0.01, 0.02, 0.01], 12)
        colonyOf(jaw, 0.04, 0.4, s * 1.65, 0.45, [0.009, 0.016, 0.009], 8)
        colonyOf(spine, 0.78, 0.96, s * 1.15, 0.5, [0.009, 0.016, 0.009], 7)
      })
      ridge.slice(0, 5).forEach((r, i) => { if (rc.chance(0.4 + crust * 0.5)) shell(r.on, { at: mad(r.p, [0, 1, -0.4], r.h * 0.4) }, 0.012 * (1 - i * 0.1)) })
      for (const f of [...fore, ...hind]) {
        const big = f.name.startsWith('fore')
        for (let i = 0, m = n(big ? 7 : 3); i < m; i++) shell(f, { t: rc.range(0.34, 0.9), theta: rc.range(1.15, 1.6) }, (big ? 0.012 : 0.009) * rc.range(0.5, 1))
      }
    }

    // ---- motion -------------------------------------------------------------
    b.drive('row', { chains: ['fore.L', 'fore.R', 'hind.L', 'hind.R'], phase: 0.5, glide: 0.6 })
    b.drive('undulate', { plane: 'vertical', from: 0.4, amplitude: 0.06 })
    b.socket('saddle', { on: spine, t: 0.6, at: saddle, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.6 })
    // Lunge feeding: sink, then rise with the jaw dropping and the throat ballooning, lures flaring.
    b.info.signature = {
      phases: [
        { name: 'sink', dur: 1.2, f: 0.5, z: 1, goal: { head: 0.12, arch: -0.04, tail: -0.12, glow: 0.5 } },
        { name: 'rise', dur: 1.5, f: 0.8, z: 0.75, goal: { head: -0.28, rear: 0.2, lunge: 0.12, jaw: 1, puff: 0.7, tail: 0.25, glow: 1, flash: 0.6 } },
        { name: 'engulf', dur: 1.4, f: 0.5, z: 0.9, goal: { head: -0.18, rear: 0.12, jaw: 0.85, puff: 1, glow: 0.8 } },
        { name: 'close', dur: 2.2, f: 0.4, z: 1, goal: { jaw: 0, puff: 0.25 } }
      ]
    }
    return { ground: false }
  },

  skin(g, { allo, genome }) {
    const look = LOOKS[genome?.archetype] ?? LOOKS.sovereign, scars = g('scars.amount')
    return {
      scheme: look.scheme, covering: { base: 'hide', roughness: look.rough ?? 0.72, depth: 0.7, reliefs: [['fold', 0.05, 0.55, 'back'], ['pleat', 0.028, 0.95, 'belly'], ['pore', 0.004, 0.4, 'all']] },
      palette: { ...look.palette, accent: look.palette.glow },
      pattern: look.pattern(scars),
      glow: 0.9 + 0.3 * (allo.glow ?? 0), gelGlow: 0.95, gelTint: 0.9
    }
  }
})
