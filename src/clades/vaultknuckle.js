// Vaultknuckle: a hunched knuckle-walker. The back climbs at about 45 degrees from
// small tucked haunches to huge armoured shoulders; long bowed arms carry most of the
// weight on one great outer claw per hand, with three fine fingers beside it for
// handling things. Keratin shingles roof the crown, the back and the outer arms over
// shaggy fur; the face is broad and thoughtful, with four small amber eyes under a visor.
//
// Builder space: about 1.1 units from the ground to the top of the shoulder armour,
// the hips at z 0 and the front of the chest at z 0.82.

import { defineClade, gene, count } from '../genome/genome.js'
import { qEuler, qLook, add, sub, scale, mad, mix, norm, lerp, clamp } from '../core/math.js'
import { head as growHead } from './kit/head.js'

const D = Math.PI / 180

export default defineClade({
  id: 'vaultknuckle', name: 'Vaultknuckle', medium: 'land', measure: 'height',
  size: { min: 1.2, max: 4, typical: 2.3 },
  temper: { bold: 0.45, calm: 0.7, curious: 0.75, social: 0.6 },
  genes: {
    'body.bulk': gene(0.86, 1.2, 1),
    'body.length': gene(0.88, 1.14, 1),
    'back.slope': gene(0.7, 1.2, 1, 'Hunch', { axes: { robust: 0.2 } }),
    'hump.size': gene(0.6, 1.4, 1),
    'shoulders.breadth': gene(0.86, 1.2, 1),
    'arms.length': gene(0.86, 1.22, 1),
    'arms.thick': gene(0.85, 1.25, 1),
    'arms.bow': gene(0.5, 1.4, 1, 'Arm bow'),
    'legs.length': gene(0.82, 1.18, 1),
    'legs.thick': gene(0.85, 1.2, 1),
    'claws.size': gene(0.7, 1.4, 1),
    'fingers.length': gene(0.75, 1.3, 1),
    'neck.length': gene(0.6, 1.3, 1),
    'head.size': gene(0.86, 1.18, 1),
    'snout.length': gene(0.8, 1.2, 1),
    'brow.size': gene(0.75, 1.35, 1, 'Visor'),
    'eyes.size': gene(0.8, 1.2, 1),
    'eyes.pairs': count(1, 3, 2, 'Eye pairs', { axes: { ornate: 0.4 } }),
    'plates.size': gene(0.75, 1.3, 1),
    'plates.count': count(4, 7, 5, 'Back plate rows'),
    'plates.arms': count(3, 7, 5, 'Arm plates'),
    'fur.length': gene(0.5, 1.6, 1),
    'ruff.size': gene(0, 1.4, 1, 'Cheek ruff', { axes: { ornate: 0.6 } }),
    'stripe.size': gene(0, 1.3, 1, 'Brow stripe', { axes: { ornate: 0.6 } })
  },
  archetypes: [
    { name: 'vaultback', size: 2.3, genes: {} },
    { name: 'cragmauler', size: 3.3, axes: { robust: 0.7 }, genes: { 'body.bulk': 1.16, 'arms.thick': 1.22, 'arms.length': 0.92, 'legs.length': 0.86, 'hump.size': 1.35, 'plates.size': 1.25, 'brow.size': 1.3, 'fur.length': 0.65, 'ruff.size': 0.5, 'eyes.pairs': 1 } },
    { name: 'frostvault', size: 2.7, genes: { 'fur.length': 1.55, 'ruff.size': 1.35, 'plates.size': 0.82, 'plates.arms': 3, 'body.bulk': 1.08, 'arms.bow': 0.8, 'stripe.size': 0.4 } },
    { name: 'loftreacher', size: 1.6, axes: { robust: -0.7 }, genes: { 'body.bulk': 0.88, 'arms.length': 1.22, 'arms.thick': 0.88, 'fingers.length': 1.3, 'claws.size': 1.3, 'legs.length': 1.1, 'hump.size': 0.7, 'plates.size': 0.8, 'eyes.pairs': 3, 'eyes.size': 1.15, 'back.slope': 0.85 } },
    { name: 'emberbrow', size: 2.1, axes: { ornate: 0.6 }, genes: { 'stripe.size': 1.3, 'brow.size': 1.25, 'ruff.size': 1.2, 'plates.count': 6, 'plates.arms': 7 } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx
    const bulk = g('body.bulk') * Math.sqrt(allo.bulk ?? 1), BL = g('body.length'), hunch = g('back.slope'), hump = g('hump.size')
    const broad = g('shoulders.breadth'), armL = g('arms.length') * (allo.limbLength ?? 1), armT = g('arms.thick') * (allo.limb ?? 1), bow = g('arms.bow')
    const legL = g('legs.length') * (allo.limbLength ?? 1), legT = g('legs.thick') * (allo.limb ?? 1)
    const orn = allo.ornament ?? 1, fur = g('fur.length'), psz = g('plates.size') * lerp(0.85, 1, orn)
    const E = (on, at, r, rot = [0, 0, 0, 1], blend) => b.mass({ on, at, r, rot, blend: blend ?? Math.min(...r) * 0.6 })

    // ---- trunk: small haunches climbing steeply to the shoulders --------------------
    // The arms set the shoulder height: long arms lift the front, the hind legs set the hips.
    const hipY = 0.4 * lerp(0.85, 1.12, (legL - 0.82) / 0.36), shY = hipY + 0.44 * hunch * (0.9 + 0.1 * armL)
    const zs = [-0.08, 0.12, 0.34, 0.54, 0.72].map(z => z * BL)
    const ys = [0, 0.24, 0.55, 0.85, 1].map(f => lerp(hipY, shY, f))
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 5, points: zs.map((z, i) => [0, ys[i], z]),
      radius: [0.16, 0.18, 0.22, 0.28, 0.3].map((r, i) => r * bulk * (i > 2 ? broad : 1)), width: [1.05, 1.0, 1.0, 1.05, 1.08], height: [1.0, 1.0, 1.0, 0.95, 0.9],
      square: 0.1, blend: 0.05, limits: [{ max: 0.22, twist: 0.12 }]
    })
    // chest: a deep barrel under the shoulders, the pale shag hangs from it
    E(spine, [0, shY - 0.16, 0.66 * BL], [0.27 * bulk * broad, 0.24 * bulk, 0.2], qEuler(-0.35, 0, 0), 0.08)
    // belly and the small round haunches
    E(spine, [0, lerp(hipY, shY, 0.35) - 0.08, 0.3 * BL], [0.2 * bulk, 0.17 * bulk, 0.2], qEuler(-0.6, 0, 0), 0.1)
    E(spine, [0, hipY + 0.02, -0.04 * BL], [0.19 * bulk, 0.16, 0.15], qEuler(-0.4, 0, 0), 0.07)
    // the hump: trapezius and the muscle that carries the arms, roofed by the armour
    E(spine, [0, shY + 0.13 * hump, 0.6 * BL], [0.24 * bulk * broad, 0.13 * hump + 0.04, 0.24], qEuler(-0.55, 0, 0), 0.1)
    b.pair(s => {
      // pectorals and the deltoid cap that the arm hangs from
      E(spine, [s * 0.15 * broad, shY - 0.1, 0.8 * BL], [0.14 * broad, 0.13, 0.08], qEuler(-0.3, 0, 0), 0.05)
      E(spine, [s * 0.34 * broad * bulk, shY + 0.02, 0.72 * BL], [0.15 * armT, 0.16, 0.15], qEuler(0, 0, -s * 0.3), 0.06)
      // lats sweeping from the armpit down to the waist
      b.mass({ on: spine, shape: 'capsule', at: [s * 0.27 * broad * bulk, shY - 0.06, 0.62 * BL], to: [s * 0.15 * bulk, lerp(hipY, shY, 0.25), 0.16 * BL], r: [0.08, 0.05], blend: 0.06 })
    })

    // ---- arms: long bowed pillars landing on the outer vault-claw ---------------------
    const W = broad * bulk ** 0.5
    const arms = b.pair((s, n) => {
      const out = 0.12 * (bow - 1)
      const pts = [
        [s * 0.36 * W, shY + 0.01, 0.74 * BL],
        [s * (0.55 * W + out), lerp(0.2, shY, 0.48), 0.66 * BL],
        [s * (0.5 * W + out * 0.5), 0.2 * lerp(0.95, 1.05, armL), 0.78 * BL],
        [s * 0.49 * W, 0.12, 0.84 * BL],
        [s * 0.48 * W, 0.045, 0.94 * BL]
      ]
      // longer arms reach further forward rather than standing taller
      pts[2][2] += (armL - 1) * 0.08; pts[3][2] += (armL - 1) * 0.1; pts[4][2] += (armL - 1) * 0.1
      const rad = [0.15, 0.135, 0.1, 0.085, 0.06].map(r => r * armT)
      const c = b.chain({ name: 'arm' + n, role: 'arm', order: 0, on: spine, at: 0.95, points: pts, radius: rad,
        width: [1.0, 0.95, 1.05, 1.25, 1.2], height: [1.05, 1.05, 0.9, 0.7, 0.6], blend: 0.07, soft: 0.4,
        limits: [{ max: 0.9, twist: 0.35 }, { axis: [1, 0, 0], min: -1.5, max: 0.35 }, { axis: [1, 0, 0], min: -0.7, max: 0.9 }, { axis: [1, 0, 0], min: -0.6, max: 0.6 }] })
      b.foot(c, { radius: pts[4][1], kind: 'claw' })
      const [p0, p1, p2, p3] = pts
      // biceps and the long triceps head behind it; the forearm is heavier than the upper arm
      E(c, mix(p0, p1, 0.45), [0.12 * armT, 0.17 * armL, 0.12 * armT], qLook(norm(sub(p1, p0)), [0, 0, 1]), 0.05)
      E(c, add(mix(p0, p1, 0.6), [s * 0.02, 0, -0.06]), [0.09 * armT, 0.14, 0.08 * armT], qLook(norm(sub(p1, p0)), [0, 0, 1]), 0.04)
      E(c, add(mix(p1, p2, 0.32), [s * 0.02, 0, 0.01]), [0.13 * armT, 0.13 * armL, 0.125 * armT], qLook(norm(sub(p2, p1)), [0, 0, 1]), 0.05)
      // elbow point
      E(c, add(p1, [s * 0.03, 0.0, -0.06]), [0.06, 0.07, 0.06], [0, 0, 0, 1], 0.03)
      // the hand: a broad arched palm on its knuckles
      E(c, add(p3, [-s * 0.03, 0.0, 0.0]), [0.085 * armT, 0.05, 0.08], qEuler(0.5, 0, 0), 0.03)
      return { c, pts, s, n }
    })

    // the vault-claw on the outside of each hand, and three fine fingers on the inside
    const cl = g('claws.size') * orn, fl = g('fingers.length')
    for (const { c, pts, s, n } of arms) {
      const p3 = pts[3], p4 = pts[4]
      const root = add(p3, [s * 0.06 * armT, 0.02, 0.0])
      E(c, add(root, [0, -0.01, 0]), [0.05 * armT, 0.06, 0.06], [0, 0, 0, 1], 0.03)
      b.part('claw', { on: c, at: root, dir: norm([s * 0.15, -0.25, 1]), bend: [-s * 0.4, -1, 0], length: 0.26 * cl * armT, radius: 0.05 * cl * armT, curve: 1.15, flat: 0.55, keel: 0.6, joint: c.tip })
      for (let i = 0; i < 3; i++) {
        const x = -s * (0.035 + i * 0.04) * armT, base = add(p3, [x, 0.03, 0.05]), spread = (i - 1) * 0.18 - s * 0.12
        const dir = norm([Math.sin(spread), 0, Math.cos(spread)]), L = 0.18 * fl * (i === 1 ? 1 : 0.88)
        const mid = add(add(base, scale(dir, L * 0.5)), [0, 0.045, 0]), tip = add(base, add(scale(dir, L), [0, -base[1] + 0.012, 0]))
        const f = b.chain({ name: `finger${i}${n}`, role: 'digit', on: c, at: 0.95, points: [base, mid, tip], radius: [0.022, 0.017, 0.012].map(r => r * armT), build: 'sweep', blend: 0.02,
          limits: [{ axis: [1, 0, 0], min: -0.5, max: 1.3 }, { axis: [1, 0, 0], min: -0.2, max: 1.5 }] })
        b.part('nail', { on: f, t: 0.96, theta: 0, length: 0.03 * armT, radius: 0.012 * armT, curve: 0.5 })
      }
    }

    // ---- hind legs: short, tucked, plantigrade ----------------------------------------
    const legs = b.pair((s, n) => {
      const pts = [
        [s * 0.17 * bulk, hipY, 0.0],
        [s * 0.25 * bulk, 0.24 * legL, 0.17],
        [s * 0.23 * bulk, 0.1, 0.04],
        [s * 0.23 * bulk, 0.05, 0.07],
        [s * 0.23 * bulk, 0.035, 0.2 * lerp(0.9, 1.05, legL)]
      ]
      const rad = [0.12, 0.085, 0.07, 0.068, 0.058].map(r => r * legT)
      const c = b.chain({ name: 'leg' + n, role: 'leg', order: 1, on: spine, at: 0.05, points: pts, radius: rad,
        width: [1, 1, 1, 1.2, 1.35], height: [1.1, 1.05, 1, 0.8, 0.6], blend: 0.06, soft: 0.4,
        limits: [{ max: 0.8, twist: 0.25 }, { axis: [1, 0, 0], min: -0.3, max: 1.6 }, { axis: [1, 0, 0], min: -1.0, max: 0.5 }, { axis: [1, 0, 0], min: -0.5, max: 0.5 }] })
      b.foot(c, { radius: pts[4][1], kind: 'paw' })
      const [p0, p1, p2] = pts
      // the thigh wraps the small haunch; the calf bulges behind the shin
      E(c, add(mix(p0, p1, 0.4), [0, 0.02, -0.02]), [0.13 * legT, 0.15 * legL, 0.13 * legT], qEuler(-0.7, 0, 0), 0.05)
      E(c, add(mix(p1, p2, 0.35), [0, 0, -0.04]), [0.075 * legT, 0.08, 0.075 * legT], qEuler(0.6, 0, 0), 0.03)
      // four stocky toes with blunt claws
      for (let i = 0; i < 4; i++) {
        const a = (i - 1.5) * 0.2, dir = [Math.sin(a) * s, 0, Math.cos(a)], at = add([pts[4][0], 0.03, pts[4][2] - 0.02], scale(dir, 0.04))
        E(c, at, [0.028 * legT, 0.026 * legT, 0.04], qLook(dir), 0.015)
        b.part('claw', { on: c, at: add(at, scale(dir, 0.035)), dir: norm([dir[0], -0.35, dir[2]]), bend: [0, -1, 0], length: 0.045 * legT, radius: 0.016 * legT, curve: 0.9, joint: c.tip })
      }
      return { c, pts }
    })

    // ---- neck and head ----------------------------------------------------------------
    const nl = g('neck.length'), Hs = g('head.size') * (allo.head ?? 1)
    const n0 = [0, shY - 0.02, 0.8 * BL], n1 = [0, shY - 0.04 + 0.02 * nl, (0.88 + 0.06 * nl) * BL]
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [n0, mix(n0, n1, 0.5), n1],
      radius: [0.2 * bulk, 0.17, 0.15], width: [1.15, 1.1, 1.05], height: 1, blend: 0.08, limits: [{ max: 0.5, twist: 0.3 }] })
    E(neck, add(mix(n0, n1, 0.4), [0, 0.07, -0.03]), [0.2 * bulk, 0.1, 0.12], [0, 0, 0, 1], 0.06)
    const L = 0.3 * Hs, eyeSize = g('eyes.size') * 0.62
    const h = growHead(b, { on: neck, family: 'flat', length: L, pitch: 0.2, width: 1.08, muzzle: 0.62 * g('snout.length'), depth: 1.02, temper: 0.62, diet: 'plant', jaw: 'single',
      eyes: { pairs: g('eyes.pairs'), size: eyeSize, pupil: 'round' }, allo, rng: ctx.rng('head'), blend: 0.07 * L })
    const P = h.point, hd = h.head
    // a broad flat ape nose with flared nostrils
    E(hd, P(0, 0.02, 0.9), [0.1 * L, 0.06 * L, 0.06 * L], [0, 0, 0, 1], 0.03 * L)
    b.pair(s => E(hd, P(s * 0.07, -0.01, 0.92), [0.055 * L, 0.045 * L, 0.05 * L], [0, 0, 0, 1], 0.02 * L))
    // a heavy downturned frown: the lip corners fall and the chin juts
    b.pair(s => b.carve({ on: hd, shape: 'crease', at: P(s * 0.15, -0.11, 0.78), to: P(s * 0.2, -0.17, 0.66), r: 0.02 * L, depth: 0.012 * L }))
    // the visor: a shingle of armour overhanging the eyes, a crown of plates behind it
    const brow = g('brow.size')
    b.part('plate', { on: hd, t: 0.42, theta: 0, length: 0.62 * L * brow, width: 0.95 * L, thickness: 0.06 * L, dome: 0.4, keel: 1.4, tilt: 0.55, lift: 0.12, shed: 1, point: 0.35, scallop: 0.1, scallops: 2, square: 2.4, cells: 4 })
    b.part('plate', { on: hd, t: 0.12, theta: 0, length: 0.5 * L * psz, width: 0.85 * L, thickness: 0.05 * L, dome: 0.4, keel: 1.2, tilt: 0.4, lift: 0.05, shed: 1, point: 0.25, scallop: 0.12, scallops: 2, cells: 4 })
    // the painted stripe down the middle of the visor
    const stripe = g('stripe.size')
    if (stripe > 0.05) b.part('horn', { on: hd, t: 0.5, theta: 0, dir: norm(sub(P(0, 0.12, 0.66), P(0, 0.3, 0.2))), bend: norm(sub(P(0, -1, 0), P(0, 0, 0))), length: 0.42 * L, radius: 0.018 * L * stripe,
      flat: 2.2, curve: 0.5, sink: -2.2, ridge: 0, slot: 'membrane', collar: false, sides: 6, rings: 6 })

    // ---- armour: shingles over the crown, the back and the outer arms -------------------
    // Spade-shaped keratin plates in rows from the shoulders down the back; each free edge
    // sheds down and back over the one behind, and the fur shows under the edges.
    const rows = g('plates.count')
    for (let i = 0; i < rows; i++) {
      const f = i / Math.max(1, rows - 1), t = lerp(0.98, 0.3, f), len = lerp(0.3, 0.22, f) * psz * BL
      const cols = f < 0.75 ? [0, 0.62, -0.62, 1.2, -1.2] : [0, 0.6, -0.6]
      for (const th of cols) {
        const side = th !== 0, off = side ? 0.04 : 0
        b.part('plate', { on: spine, t: clamp(t - off), theta: th, length: len * (side ? 0.9 : 1), width: (side ? 0.22 : 0.26) * psz * bulk * broad, thickness: 0.028 * psz,
          dome: 0.6, keel: side ? 0.4 : 1.2, tilt: 0.5, lift: 0.06, point: 0.45, scallop: 0.08, scallops: 2, square: 1.8, cells: 3 })
      }
    }
    b.part('plate', { on: neck, t: 0.55, theta: 0, length: 0.2 * psz, width: 0.34 * bulk, thickness: 0.03 * psz, dome: 0.6, keel: 1.2, tilt: 0.5, lift: 0.06, point: 0.45, square: 1.8, cells: 3 })
    // pauldrons: shingles down the outside of each arm from shoulder to wrist
    const na = g('plates.arms')
    for (const { c, s } of arms) for (let i = 0; i < na; i++) {
      const f = i / Math.max(1, na - 1), t = lerp(0.06, 0.72, f)
      b.part('plate', { on: c, t, theta: s * lerp(2.0, 1.75, f), length: lerp(0.24, 0.17, f) * psz * armT, width: lerp(0.3, 0.2, f) * psz * armT, thickness: 0.026 * psz,
        dome: 0.7, keel: 0.6, tilt: 0.5, lift: 0.06, point: 0.35, scallop: 0.1, scallops: 2, square: 1.8, cells: 3 })
    }

    // ---- fur ----------------------------------------------------------------------------
    // Shaggy locks where the armour stops: under the plate edges, the pale chest shag,
    // cheek ruffs, the backs of the arms and the haunches.
    const lock = (on, spec) => b.part('tuft', { on, clump: 0.6, droop: 0.4, curl: 0.15, lift: 0.4, jitter: 0.5, rows: 3, ...spec })
    b.pair(s => lock(spine, { from: 0.25, to: 0.95, theta: s * 1.75, spread: 0.7, length: 0.09 * fur, width: 0.02, count: 34, flow: -1 }))
    lock(spine, { from: 0.55, to: 1, theta: Math.PI, spread: 1.6, length: 0.1 * fur, width: 0.022, count: 40, droop: 0.8, spray: 0.2 })
    for (const { c, s } of arms) lock(c, { from: 0.08, to: 0.6, theta: -s * 1.2, spread: 1.4, length: 0.08 * fur, width: 0.018, count: 26, droop: 0.6 })
    for (const { c } of legs) lock(c, { from: 0.05, to: 0.55, theta: Math.PI * 0.9, spread: 2.2, length: 0.07 * fur, width: 0.018, count: 22, droop: 0.5 })
    const ruff = g('ruff.size')
    if (ruff > 0.05) b.pair(s => lock(hd, { from: 0.18, to: 0.55, theta: s * 1.9, spread: 0.9, length: 0.32 * L * ruff * fur ** 0.5, width: 0.05 * L, count: 20, flow: [s * 0.5, -0.6, -0.6], droop: 0.5, lift: 0.5 }))

    // ---- sockets and motion hints ------------------------------------------------------
    for (const { c, s, pts } of arms) b.socket(s > 0 ? 'hand.L' : 'hand.R', { on: c, at: pts[3], dir: [0, 0, 1] })
    b.socket('strike', { on: arms[0].c, at: arms[0].pts[4], dir: [0, 0, 1] })
    b.socket('saddle', { on: spine, at: [0, shY + 0.2, 0.55 * BL], dir: [0, 1, 0] })
    b.socket('core', { on: spine, at: [0, shY - 0.15, 0.6 * BL], dir: [0, 0, 1] })
    b.focus(P(0, 0.05, 0.6), 0.8 * L, 2)
    for (const { pts } of arms) b.focus(pts[3], 0.14, 1.5)
    b.info.gait = { style: 'knuckle' }
    b.info.signature = 'rear'
  },

  skin(g, ctx) {
    const type = ctx.genome?.archetype
    return { covering: 'fur', pattern: 'none', ...(SKINS[type] ?? SKINS.vaultback) }
  }
})

// One look per sub-species. The stripe takes the membrane colour.
const SKINS = {
  vaultback: { scheme: 'forest', palette: { dorsal: 0x3a2f28, flank: 0x463a31, ventral: 0x8c8477, limb: 0x3c322b, extremity: 0x2a221d, hard: 0x3d3228, hardTip: 0x8a7a63, membrane: 0xc64b28, accent: 0xc64b28, iris: 0xd08a2a } },
  cragmauler: { scheme: 'ash', palette: { dorsal: 0x26221f, flank: 0x302b27, ventral: 0x6a645c, limb: 0x2a2521, extremity: 0x1a1715, hard: 0x2a2420, hardTip: 0x5a5048, membrane: 0x9a3a22, iris: 0xd89a3a } },
  frostvault: { scheme: 'tundra', palette: { dorsal: 0xb8b4ac, flank: 0xc8c4bc, ventral: 0xdedad2, limb: 0xa8a49c, extremity: 0x3a3632, hard: 0x3e3a36, hardTip: 0x8a847a, membrane: 0x2f5f8a, iris: 0xd8a040 } },
  loftreacher: { scheme: 'dusk', palette: { dorsal: 0x3a3040, flank: 0x463c4a, ventral: 0x8a8290, limb: 0x3a3240, extremity: 0x241e28, hard: 0x3a3236, hardTip: 0x7a6e70, membrane: 0xd8a83a, iris: 0xe0b040 } },
  emberbrow: { scheme: 'rust', palette: { dorsal: 0x3e2a22, flank: 0x4a3328, ventral: 0x8a7462, limb: 0x3e2b23, extremity: 0x24180f, hard: 0x382a22, hardTip: 0x7a6250, membrane: 0xe0501c, iris: 0xe08a2a } }
}
