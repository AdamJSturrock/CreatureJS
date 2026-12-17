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
import { headFrame, cameraEye, TEMPERS } from './kit/head.js'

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
    'plates.count': count(5, 8, 6, 'Back plate rows'),
    'plates.arms': count(4, 8, 6, 'Arm plates'),
    'fur.length': gene(0.5, 1.6, 1),
    'ruff.size': gene(0, 1.4, 1, 'Cheek ruff', { axes: { ornate: 0.6 } }),
    'stripe.size': gene(0, 1.3, 1, 'Brow stripe', { axes: { ornate: 0.6 } })
  },
  archetypes: [
    { name: 'vaultback', size: 2.3, genes: {} },
    { name: 'cragmauler', size: 3.3, axes: { robust: 0.7 }, genes: { 'body.bulk': 1.16, 'arms.thick': 1.22, 'arms.length': 0.92, 'legs.length': 0.86, 'hump.size': 1.35, 'plates.size': 1.25, 'brow.size': 1.3, 'fur.length': 0.65, 'ruff.size': 0.5, 'eyes.pairs': 1 } },
    { name: 'frostvault', size: 2.7, genes: { 'fur.length': 1.55, 'ruff.size': 1.35, 'plates.size': 0.82, 'plates.arms': 4, 'body.bulk': 1.08, 'arms.bow': 0.8, 'stripe.size': 0.4 } },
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
    const zs = [-0.06, 0.12, 0.34, 0.54, 0.72, 0.84].map(z => z * BL)
    const ys = [0, 0.24, 0.55, 0.85, 1.02, 0.98].map(f => lerp(hipY, shY, f))
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 5, points: zs.map((z, i) => [0, ys[i], z]),
      radius: [0.17, 0.18, 0.22, 0.28, 0.3, 0.26].map((r, i) => r * bulk * (i > 2 ? broad : 1)), width: [1.05, 1.0, 1.0, 1.05, 1.08, 1.1], height: [1.0, 1.0, 1.0, 0.95, 0.9, 0.85],
      square: 0.1, blend: 0.05, limits: [{ max: 0.22, twist: 0.12 }]
    })
    // chest: a deep barrel under the shoulders, the pale shag hangs from it
    E(spine, [0, shY - 0.16, 0.66 * BL], [0.27 * bulk * broad, 0.24 * bulk, 0.2], qEuler(-0.35, 0, 0), 0.08)
    // belly and the small round haunches
    E(spine, [0, lerp(hipY, shY, 0.35) - 0.08, 0.3 * BL], [0.2 * bulk, 0.17 * bulk, 0.2], qEuler(-0.6, 0, 0), 0.1)
    E(spine, [0, hipY + 0.02, -0.02 * BL], [0.15 * bulk, 0.13, 0.12], qEuler(-0.4, 0, 0), 0.06)
    // the hump: trapezius and the muscle that carries the arms, roofed by the armour
    E(spine, [0, shY + 0.16 * hump, 0.6 * BL], [0.24 * bulk * broad, 0.15 * hump + 0.04, 0.26], qEuler(-0.5, 0, 0), 0.1)
    b.pair(s => {
      // pectorals and the deltoid cap that the arm hangs from
      E(spine, [s * 0.15 * broad, shY - 0.1, 0.8 * BL], [0.14 * broad, 0.13, 0.08], qEuler(-0.3, 0, 0), 0.05)
      E(spine, [s * 0.34 * broad * bulk, shY + 0.02, 0.72 * BL], [0.15 * armT, 0.16, 0.15], qEuler(0, 0, -s * 0.3), 0.06)
      // hollows: the tucked flank under the ribs and the groove between deltoid and chest
      b.mass({ on: spine, shape: 'hollow', at: [s * 0.2 * bulk, lerp(hipY, shY, 0.32), 0.24 * BL], r: [0.06, 0.1, 0.1], depth: 0.03, dir: [0, 1, 0], lean: 0.4 })
      b.mass({ on: spine, shape: 'hollow', at: [s * 0.27 * broad * bulk, shY - 0.08, 0.8 * BL], r: [0.04, 0.08, 0.05], depth: 0.02 })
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
      const rad = [0.125, 0.11, 0.085, 0.078, 0.058].map(r => r * armT)
      const c = b.chain({ name: 'arm' + n, role: 'arm', order: 0, on: spine, at: 0.85, points: pts, radius: rad,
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
        const x = -s * (0.03 + i * 0.045) * armT, base = add(p3, [x, 0.035, 0.04]), spread = (i - 1) * 0.2 - s * 0.1
        const dir = norm([Math.sin(spread), 0, Math.cos(spread)]), L = 0.2 * fl * (i === 1 ? 1 : 0.86)
        // an arched finger: up over the first knuckle, then down to a blunt nail on the ground
        const k1 = add(add(base, scale(dir, L * 0.36)), [0, 0.05, 0]), k2 = add(add(base, scale(dir, L * 0.72)), [0, 0.02, 0]), tip = add(base, add(scale(dir, L), [0, -base[1] + 0.016, 0]))
        const f = b.chain({ name: `finger${i}${n}`, role: 'digit', on: c, at: 0.95, points: [base, k1, k2, tip], radius: [0.03, 0.026, 0.022, 0.017].map(r => r * armT), build: 'sweep', blend: 0.02,
          limits: [{ axis: [1, 0, 0], min: -0.5, max: 1.3 }, { axis: [1, 0, 0], min: -0.2, max: 1.5 }, { axis: [1, 0, 0], min: -0.2, max: 1.5 }] })
        b.part('nail', { on: f, t: 0.96, theta: 0, length: 0.035 * armT, radius: 0.016 * armT, curve: 0.5 })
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
      E(c, add(mix(p0, p1, 0.45), [0, 0.01, -0.01]), [0.1 * legT, 0.13 * legL, 0.1 * legT], qEuler(-0.7, 0, 0), 0.045)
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
    const n0 = [0, shY - 0.03, 0.8 * BL], n1 = [0, shY + 0.02 + 0.02 * nl, (0.79 + 0.04 * nl) * BL]
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [n0, mix(n0, n1, 0.5), n1],
      radius: [0.2 * bulk, 0.17, 0.15], width: [1.15, 1.1, 1.05], height: 1, blend: 0.08, limits: [{ max: 0.5, twist: 0.3 }] })
    E(neck, add(mix(n0, n1, 0.4), [0, 0.07, -0.03]), [0.2 * bulk, 0.1, 0.12], [0, 0, 0, 1], 0.06)
    // The face is sculpted here rather than taken from a skull family: a broad flat ape
    // face, a heavy brow under the visor, four small eyes, a wide nose and a stern frown.
    const L = 0.4 * Hs, pitch = 0.02, S = g('snout.length')
    const fr = headFrame(neck, { length: L, pitch, origin: n1 })
    const P = (x, y, z) => fr.P(x, y, z > 0.6 ? 0.6 + (z - 0.6) * S : z), V = fr.V
    const hd = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 1,
      points: [P(0, 0.02, -0.02), P(0, 0.06, 0.3), P(0, 0.0, 0.6), P(0, -0.06, 0.76)],
      radius: [0.3, 0.33, 0.3, 0.24].map(r => r * L), width: [1.05, 1.1, 1.1, 1.1], height: [1.0, 0.98, 0.95, 0.95], square: 0.45, blend: 0.09 * L,
      limits: [{ max: 0.55, twist: 0.3 }] })
    // cranium behind the brow, high and rounded, carried into the armoured crown
    E(hd, P(0, 0.12, 0.3), [0.3 * L, 0.24 * L, 0.3 * L], [0, 0, 0, 1], 0.08 * L)
    // the muzzle: a broad soft snout with a jutting lower face, the nose flat on its front
    E(hd, P(0, -0.13, 0.74), [0.21 * L, 0.14 * L, 0.12 * L], [0, 0, 0, 1], 0.06 * L)
    E(hd, P(0, -0.03, 0.83), [0.1 * L, 0.07 * L, 0.04 * L], qEuler(-0.3, 0, 0), 0.03 * L)
    b.pair(s => {
      E(hd, P(s * 0.065, -0.06, 0.85), [0.05 * L, 0.04 * L, 0.035 * L], [0, 0, 0, 1], 0.02 * L)
      b.carve({ on: hd, at: P(s * 0.05, -0.075, 0.875), r: [0.026 * L, 0.018 * L, 0.022 * L], region: 'nostril', blend: 0.006 * L })
      // cheekbones, and the hollow under them
      b.mass({ on: hd, shape: 'capsule', at: P(s * 0.25, 0.0, 0.5), to: P(s * 0.17, -0.03, 0.72), r: [0.06 * L, 0.045 * L], blend: 0.04 * L })
      b.carve({ on: hd, at: P(s * 0.24, -0.12, 0.64), r: [0.05 * L, 0.06 * L, 0.09 * L], blend: 0.05 * L })
      // the frown: lip corners pulled down, a fold from the nose to the corner of the mouth
      b.carve({ on: hd, shape: 'crease', at: P(s * 0.01, -0.17, 0.85), to: P(s * 0.17, -0.22, 0.74), r: 0.012 * L, depth: 0.01 * L })
      b.carve({ on: hd, shape: 'crease', at: P(s * 0.09, -0.04, 0.83), to: P(s * 0.19, -0.17, 0.73), r: 0.02 * L, depth: 0.01 * L })
      // the brow ridge: a heavy bar over the eyes
      b.mass({ on: hd, shape: 'wedge', at: P(s * 0.0, 0.13, 0.8), to: P(s * 0.27, 0.12, 0.69), r: [0.07 * L, 0.06 * L, 0.05 * L, 0.045 * L], up: V(0, 0.6, 1), round: 0.012 * L, blend: 0.025 * L })
      // temple and the hollow under the cheekbone
      b.mass({ on: hd, shape: 'hollow', at: P(s * 0.27, 0.06, 0.55), r: [0.05 * L, 0.08 * L, 0.1 * L], depth: 0.03 * L, dir: V(0, 1, 0), lean: 0.4 })
    })
    // the chin and the lower jaw
    const open = 6 * D, hinge = [-0.08, 0.42]
    const sw = (x, y, z) => { const dy = y - hinge[0], dz = z - hinge[1], ca = Math.cos(open), sa = Math.sin(open); return P(x, hinge[0] + dy * ca - dz * sa, hinge[1] + dy * sa + dz * ca) }
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: hd, at: 0.4, joints: 1, points: [sw(0, -0.08, 0.42), sw(0, -0.2, 0.66), sw(0, -0.24, 0.84)],
      radius: [0.18 * L, 0.15 * L, 0.1 * L], width: [1.4, 1.25, 1.2], height: [0.8, 0.7, 0.75], square: 0.3, blend: 0.05 * L,
      style: { open, gape: 0.55 }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.6 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: hd, all: true, at: sw(0, -0.15, 0.5), r: [0.05 * L, 0.01 * L, 0.08 * L], blend: 0.006 * L })
    // four (or two, or six) small amber eyes deep under the brow: the upper pair larger
    const eyeSize = g('eyes.size') * Math.sqrt(allo.eye ?? 1), pairs = g('eyes.pairs')
    const temper = { ...TEMPERS.wary, cover: 0.3, tilt: -0.04 }, c = { b, P, V, L, head: hd, temper }
    const plan = [[0.12, 0.07, 0.8, 0.046], [0.065, 0.005, 0.83, 0.03], [0.19, 0.01, 0.74, 0.026]].slice(0, pairs)
    plan.forEach(([x, y, z, r], k) => b.pair((s, n) => cameraEye(c, s, n + (k ? String(k) : ''), [x, y, z], [0.22 + k * 0.1, -0.06, 0.97], r * eyeSize, 'round', k === 0)))
    b.socket('mouth', { on: jaw, at: sw(0, -0.18, 0.8), dir: V(0, 0, 1) })
    b.socket('eyes', { on: hd, at: P(0, 0.05, 0.78), dir: V(0, 0, 1) })
    b.socket('muzzle', { on: hd, at: P(0, -0.04, 0.92), dir: V(0, 0, 1) })
    // the visor: a shingle of armour overhanging the eyes, a crown of plates behind it
    const brow = g('brow.size')
    b.part('plate', { on: hd, t: 0.62, theta: 0, length: 0.3 * L * brow, width: 0.7 * L, thickness: 0.035 * L, dome: 0.3, keel: 1.4, tilt: 0.45, lift: 0.06, shed: 1, point: 0.4, scallop: 0.12, scallops: 3, square: 2.6, cells: 4 })
    b.part('plate', { on: hd, t: 0.3, theta: 0, length: 0.36 * L * psz, width: 0.75 * L, thickness: 0.035 * L, dome: 0.4, keel: 1.2, tilt: 0.4, lift: 0.04, shed: 1, point: 0.3, scallop: 0.12, scallops: 2, cells: 4 })
    // the painted stripe down the middle of the visor
    const stripe = g('stripe.size')
    if (stripe > 0.05) b.part('horn', { on: hd, at: P(0, 0.41, 0.76), dir: norm(sub(P(0, 0.47, 0.42), P(0, 0.41, 0.76))), bend: norm(sub(P(0, -1, 0), P(0, 0, 0))), length: 0.3 * L, radius: 0.017 * L * stripe,
      flat: 2.4, curve: 0.5, sink: 0, blunt: 0.6, ridge: 0, slot: 'membrane', collar: false, sides: 6, rings: 6 })
    const h = { head: hd }

    // ---- armour: shingles over the crown, the back and the outer arms -------------------
    // Spade-shaped keratin plates in rows from the shoulders down the back; each free edge
    // sheds down and back over the one behind, and the fur shows under the edges.
    const rows = g('plates.count')
    for (let i = 0; i < rows; i++) {
      const f = i / Math.max(1, rows - 1), t = lerp(0.98, 0.28, f), len = lerp(0.26, 0.19, f) * psz * BL
      const cols = f < 0.75 ? [0, 0.5, -0.5, 1.0, -1.0, 1.45, -1.45] : [0, 0.5, -0.5, 1.0, -1.0]
      for (const th of cols) {
        const side = th !== 0, off = side ? 0.04 : 0
        b.part('plate', { on: spine, t: clamp(t - off), theta: th, length: len * (side ? 0.9 : 1), width: (side ? 0.18 : 0.2) * psz * bulk * broad, thickness: 0.026 * psz,
          dome: 0.6, keel: side ? 0.4 : 1.2, tilt: 0.5, lift: 0.06, point: 0.45, scallop: 0.08, scallops: 2, square: 1.8, cells: 3 })
      }
    }
    for (const [t, th, w] of [[0.3, 0, 0.36], [0.35, 0.75, 0.26], [0.35, -0.75, 0.26], [0.75, 0, 0.3]]) b.part('plate', { on: neck, t, theta: th, length: 0.2 * psz, width: w * bulk, thickness: 0.03 * psz, dome: 0.6, keel: th ? 0.4 : 1.2, tilt: 0.5, lift: 0.05, point: 0.45, square: 1.8, cells: 3 })
    // pauldrons: shingles down the outside of each arm from shoulder to wrist
    const na = g('plates.arms')
    for (const { c, s } of arms) for (let i = 0; i < na; i++) {
      const f = i / Math.max(1, na - 1), t = lerp(0.05, 0.74, f)
      b.part('plate', { on: c, t, theta: s * lerp(2.0, 1.75, f), length: lerp(0.24, 0.17, f) * psz * armT, width: lerp(0.3, 0.2, f) * psz * armT, thickness: 0.026 * psz,
        dome: 0.7, keel: 0.6, tilt: 0.5, lift: 0.06, point: 0.35, scallop: 0.1, scallops: 2, square: 1.8, cells: 3 })
    }

    // ---- fur ----------------------------------------------------------------------------
    // Shaggy locks where the armour stops: under the plate edges, the pale chest shag,
    // cheek ruffs, the backs of the arms and the haunches.
    const lock = (on, spec) => b.part('tuft', { on, clump: 0.75, droop: 0.6, curl: 0.1, lift: 0.35, jitter: 0.5, rows: 4, flat: 0.45, ...spec })
    b.pair(s => lock(spine, { from: 0.55, to: 0.95, theta: s * 1.95, spread: 0.5, length: 0.13 * fur, width: 0.05, count: 14, flow: -1, droop: 1.2 }))
    lock(spine, { from: 0.45, to: 1, theta: Math.PI, spread: 1.9, length: 0.15 * fur, width: 0.05, count: 40, droop: 1.1, spray: 0.1 })
    for (const { c, s } of arms) lock(c, { from: 0.06, to: 0.6, theta: -s * 1.1, spread: 1.5, length: 0.13 * fur, width: 0.045, count: 24, droop: 1 })
    for (const { c } of legs) lock(c, { from: 0.05, to: 0.6, theta: Math.PI * 0.9, spread: 2.6, length: 0.12 * fur, width: 0.045, count: 22, droop: 1 })
    const ruff = g('ruff.size')
    if (ruff > 0.05) b.pair(s => lock(hd, { from: 0.35, to: 0.75, theta: s * 1.75, spread: 1.0, length: 0.42 * L * ruff * fur ** 0.5, width: 0.07 * L, count: 26, flow: [s * 0.6, -0.5, -0.5], droop: 0.7, lift: 0.45, clump: 0.8 }))

    // ---- sockets and motion hints ------------------------------------------------------
    for (const { c, s, pts } of arms) b.socket(s > 0 ? 'hand.L' : 'hand.R', { on: c, at: pts[3], dir: [0, 0, 1] })
    b.socket('strike', { on: arms[0].c, at: arms[0].pts[4], dir: [0, 0, 1] })
    b.socket('saddle', { on: spine, at: [0, shY + 0.2, 0.55 * BL], dir: [0, 1, 0] })
    b.socket('core', { on: spine, at: [0, shY - 0.15, 0.6 * BL], dir: [0, 0, 1] })
    b.focus(P(0, 0.0, 0.7), 0.7 * L, 2.2)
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
  vaultback: { scheme: 'forest', palette: { dorsal: 0x383432, flank: 0x423e3b, ventral: 0x8c8884, limb: 0x3c3836, extremity: 0x4a4744, hard: 0x2e251e, hardTip: 0x4e4236, membrane: 0xc64b28, accent: 0xc64b28, iris: 0xd08a2a } },
  cragmauler: { scheme: 'ash', palette: { dorsal: 0x26221f, flank: 0x302b27, ventral: 0x6a645c, limb: 0x2a2521, extremity: 0x3a3632, hard: 0x221e1b, hardTip: 0x443c35, membrane: 0x9a3a22, iris: 0xd89a3a } },
  frostvault: { scheme: 'tundra', palette: { dorsal: 0xa29e96, flank: 0xb2aea6, ventral: 0xc8c4bb, limb: 0x948f88, extremity: 0x3a3632, hard: 0x2e2a27, hardTip: 0x56504a, membrane: 0x2f5f8a, iris: 0xd8a040 } },
  loftreacher: { scheme: 'slate', palette: { dorsal: 0x2e2a26, flank: 0x38332e, ventral: 0x6e665c, limb: 0x2e2925, extremity: 0x3a3632, hard: 0x2a2520, hardTip: 0x4a423a, membrane: 0xd8a83a, iris: 0xe0b040 } },
  emberbrow: { scheme: 'rust', palette: { dorsal: 0x33241d, flank: 0x3e2c23, ventral: 0x7a6656, limb: 0x33251e, extremity: 0x3e342e, hard: 0x2a201a, hardTip: 0x4e4036, membrane: 0xe0501c, iris: 0xe08a2a } }
}
