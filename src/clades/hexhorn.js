// Hexhorn: a six-legged plated charger. The back climbs in a steep wedge from a
// low rump to a towering shoulder hump, the legs thicken from the rear pair to
// the front pillars, and the head is carried low between the forelegs behind a
// wide crescent plough horn. Overlapping dorsal plates hook backwards and leak
// heat from the seams between them.
//
// Builder space follows the clade's measured proportions: about 0.86 units from
// the ground to the top of the hump, the hips at z 0 and the chest at z 0.86.

import { defineClade, gene, count, choice } from '../genome/genome.js'
import { qEuler, qAxis, qLook, add, sub, scale, mad, mix, norm, lerp, clamp } from '../core/math.js'
import { headFrame, cameraEye, TEMPERS } from './kit/head.js'

const D = Math.PI / 180
const bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2))

export default defineClade({
  id: 'hexhorn', name: 'Hexhorn', medium: 'land', measure: 'length',
  size: { min: 1.5, max: 14, typical: 5 },
  temper: { bold: 0.7, calm: 0.55, curious: 0.35, social: 0.6 },
  genes: {
    'body.bulk': gene(0.86, 1.2, 1),
    'body.length': gene(0.88, 1.16, 1),
    'back.slope': gene(0.0, 0.2, 0.1, 'Back slope', { axes: { robust: 0.3 } }),
    'hump.size': gene(0.5, 1.45, 1),
    'legs.length': gene(0.84, 1.22, 1),
    'legs.thick': gene(0.86, 1.25, 1),
    'legs.taper': gene(0.6, 0.96, 0.76, 'Hind legs to fore legs', { axes: { robust: 0.3 } }),
    'feet.size': gene(0.85, 1.25, 1),
    'neck.length': gene(0.7, 1.35, 1),
    'head.size': gene(0.86, 1.18, 1),
    'head.drop': gene(0.3, 1.0, 0.72, 'Head carriage', { axes: { robust: 0.2 } }),
    'snout.length': gene(0.82, 1.22, 1),
    'brow.size': gene(0.7, 1.35, 1),
    'eyes.size': gene(0.85, 1.2, 1),
    'horns.size': gene(0.55, 1.45, 1),
    'horns.span': gene(0.7, 1.3, 1),
    'horns.curl': gene(0.45, 1.45, 1),
    'horns.form': choice(['crescent', 'fork', 'scoop', 'trident'], 'Horn form'),
    'cheek.spikes': gene(0, 1.3, 0.15, 'Cheek spikes', { axes: { ornate: 0.8 } }),
    'plates.count': count(5, 8, 7, 'Back plates'),
    'plates.size': gene(0.75, 1.3, 1),
    'plates.keel': gene(0.2, 1.5, 1, 'Plate hooks', { axes: { ornate: 0.8 } }),
    'vents.glow': gene(0, 1, 0.6, 'Vent glow', { axes: { ornate: 0.5 } }),
    'tail.length': gene(0.6, 1.6, 1),
    'tail.club': gene(0, 1, 0.15, 'Tail club', { axes: { robust: 0.4, ornate: 0.4 } }),
    'skin.folds': gene(0.3, 1.3, 0.85, 'Skin folds', { axes: { robust: 0.4, mature: 0.5 } })
  },
  archetypes: [
    { name: 'ploughback', size: 5, genes: {} },
    { name: 'basaltbull', size: 8.5, axes: { robust: 0.6 }, genes: { 'body.bulk': 1.17, 'legs.length': 0.88, 'legs.thick': 1.2, 'legs.taper': 0.84, 'hump.size': 1.3, 'head.drop': 0.85, 'brow.size': 1.3, 'horns.form': 'scoop', 'horns.span': 1.2, 'horns.curl': 0.6, 'tail.club': 0.9, 'plates.keel': 0.55, 'vents.glow': 0.9, 'skin.folds': 1.2 } },
    { name: 'saltrunner', size: 2.6, axes: { robust: -0.6 }, genes: { 'body.bulk': 0.9, 'legs.length': 1.18, 'legs.thick': 0.9, 'legs.taper': 0.88, 'hump.size': 0.65, 'back.slope': 0.06, 'head.drop': 0.45, 'neck.length': 1.25, 'horns.form': 'fork', 'horns.curl': 1.35, 'horns.size': 1.2, 'plates.size': 0.85, 'plates.keel': 0.6, 'vents.glow': 0.2, 'tail.length': 1.3, 'tail.club': 0 } },
    { name: 'cinderhorn', size: 4, axes: { ornate: 0.7 }, genes: { 'plates.keel': 1.45, 'plates.count': 6, 'vents.glow': 1, 'horns.form': 'trident', 'horns.curl': 1.2, 'cheek.spikes': 1.25, 'brow.size': 1.2, 'back.slope': 0.16 } },
    { name: 'mossgrinder', size: 6.5, axes: { robust: 0.3 }, genes: { 'body.length': 1.12, 'hump.size': 0.8, 'back.slope': 0.05, 'head.drop': 0.95, 'horns.size': 0.75, 'horns.span': 1.25, 'horns.curl': 0.55, 'plates.keel': 0.35, 'vents.glow': 0.1, 'tail.length': 1.4 } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx
    const bulk = g('body.bulk') * Math.sqrt(allo.bulk ?? 1), BL = g('body.length'), slope = g('back.slope'), hump = g('hump.size')
    const legL = g('legs.length') * (allo.limbLength ?? 1), thick = g('legs.thick') * (allo.limb ?? 1), taper = g('legs.taper')
    const orn = allo.ornament ?? 1, folds = g('skin.folds') * (0.6 + 0.6 * (allo.fold ?? 0))
    const E = (on, at, r, rot = [0, 0, 0, 1], blend) => b.mass({ on, at, r, rot, blend: blend ?? Math.min(...r) * 0.6 })

    // ---- trunk: a wedge that climbs from the rump to the hump ----------------
    // Heights of the flesh, top and bottom, at six stations from the rump to the chest.
    const lift = (legL - 1) * 0.3 + 0.05
    const zs = [-0.16, 0.03, 0.27, 0.49, 0.7, 0.88].map(z => z * BL)
    const tilt = [-0.25, -0.2, 0, 0.3, 0.5, 0.45]
    const top = [0.5, 0.54, 0.62, 0.72, 0.83, 0.78].map((y, i) => y + lift + slope * tilt[i] + [0, 0, 0, 0.03, 0.09, 0.06][i] * hump)
    const bot = [0.3, 0.32, 0.31, 0.3, 0.33, 0.38].map((y, i) => y + lift + slope * Math.min(0, tilt[i]) * 0.8 - (bulk - 1) * [0.1, 0.15, 0.3, 0.3, 0.2, 0.15][i])
    const hw = [0.13, 0.16, 0.195, 0.22, 0.24, 0.2].map(w => w * bulk)
    const cy = top.map((t, i) => (t + bot[i]) / 2), hh = top.map((t, i) => (t - bot[i]) / 2)
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 6, points: zs.map((z, i) => [0, cy[i], z]),
      radius: hw, height: hh.map((h, i) => h / hw[i]), width: 1, square: 0.18, blend: 0.05, limits: [{ max: 0.16, twist: 0.08 }]
    })
    const at = (list, z) => { let i = 0; while (i < 4 && z > zs[i + 1]) i++; return lerp(list[i], list[i + 1], clamp((z - zs[i]) / (zs[i + 1] - zs[i]))) }
    const hipY = at(cy, 0) + 0.02, shY = at(cy, 0.86 * BL)

    // hump of muscle over the shoulders: the mass that carries the head and the horn
    E(spine, [0, at(top, 0.74 * BL) - 0.1, 0.74 * BL], [0.15 * bulk, 0.1, 0.22 * BL], qEuler(0.12, 0, 0), 0.08)
    E(spine, [0, at(top, 0.86 * BL) - 0.1 + 0.04 * hump, 0.86 * BL], [0.19 * bulk, 0.1 + 0.03 * hump, 0.13 * BL], qEuler(0.7, 0, 0), 0.07)
    // ribcage and the barrel between the front and middle legs
    E(spine, [0, at(cy, 0.6 * BL) - 0.02, 0.6 * BL], [0.245 * bulk, 0.19 * bulk, 0.32 * BL], qEuler(0.08, 0, 0), 0.08)
    // belly, slung low but with daylight under it
    E(spine, [0, at(bot, 0.3 * BL) + 0.12, 0.3 * BL], [0.2 * bulk, 0.12, 0.27 * BL], qEuler(-0.06, 0, 0), 0.1)
    // brisket and the point of the chest between the forelegs
    E(spine, [0, at(bot, 0.92 * BL) + 0.08, 0.92 * BL], [0.12 * bulk, 0.1, 0.1], qEuler(0.3, 0, 0), 0.06)
    // pelvis and croup, the hip points showing under the hide
    E(spine, [0, hipY + 0.03, -0.04 * BL], [0.16 * bulk, 0.12, 0.17 * BL], qEuler(-0.32, 0, 0), 0.06)
    b.pair(s => {
      E(spine, [s * 0.13 * bulk, at(top, 0.02) - 0.04, 0.03 * BL], [0.045, 0.04, 0.06], [0, 0, 0, 1], 0.03)
      // shoulder blades, sloping back from the point of the shoulder to under the hump
      b.mass({ on: spine, shape: 'capsule', at: [s * 0.2 * bulk, at(top, 0.68 * BL) - 0.08, 0.68 * BL], to: [s * 0.24 * bulk, shY - 0.04, 0.88 * BL], r: [0.07, 0.06], blend: 0.06 })
      // hollows: the flank in front of the hind leg, behind the shoulder, and under the spine of the scapula
      b.mass({ on: spine, shape: 'hollow', at: [s * at(hw, 0.14 * BL), at(cy, 0.14 * BL) + 0.04, 0.14 * BL], r: [0.06, 0.1, 0.09], depth: 0.03, dir: [0, 0, 1], lean: 0.4 })
      b.mass({ on: spine, shape: 'hollow', at: [s * at(hw, 0.66 * BL), at(cy, 0.66 * BL) - 0.02, 0.66 * BL], r: [0.05, 0.12, 0.06], depth: 0.025, dir: [0, 0, -1], lean: 0.5 })
      b.mass({ on: spine, shape: 'hollow', at: [s * 0.24 * bulk, at(top, 0.76 * BL) - 0.12, 0.78 * BL], r: [0.04, 0.06, 0.07], depth: 0.02 })
    })
    // skin folds: deep creases behind the forelegs, in front of the hind legs and across the belly
    b.pair(s => {
      for (let i = 0; i < 3; i++) {
        const z = (0.72 - i * 0.05) * BL
        b.mass({ on: spine, shape: 'crease', at: [s * at(hw, z) * 1.02, at(cy, z) + 0.05, z + 0.02], to: [s * at(hw, z) * 0.85, at(bot, z) + 0.05, z - 0.04], r: 0.025, depth: 0.011 * folds })
      }
      b.mass({ on: spine, shape: 'crease', at: [s * at(hw, 0.1) * 1.02, hipY + 0.02, 0.1 * BL], to: [s * at(hw, 0.12) * 0.85, at(bot, 0.12) + 0.04, 0.14 * BL], r: 0.03, depth: 0.013 * folds })
      for (let i = 0; i < 3; i++) {
        const z = (0.18 + i * 0.14) * BL
        b.mass({ on: spine, shape: 'crease', at: [s * at(hw, z) * 0.9, at(bot, z) + 0.08, z], to: [s * 0.06, at(bot, z) + 0.01, z + 0.03], r: 0.022, depth: 0.009 * folds })
      }
    })

    // ---- legs -----------------------------------------------------------------
    // Columns that step up in girth from the rear pair to the front pair.
    const K = { fore: 1, mid: lerp(taper, 1, 0.5), hind: taper }
    const LIM = {
      fore: [{ max: 0.7, twist: 0.2 }, { axis: [1, 0, 0], min: -1.35, max: 0.3 }, { axis: [1, 0, 0], min: -0.5, max: 1.1 }, { axis: [1, 0, 0], min: -0.7, max: 0.7 }],
      hind: [{ max: 0.7, twist: 0.2 }, { axis: [1, 0, 0], min: -0.3, max: 1.4 }, { axis: [1, 0, 0], min: -1.1, max: 0.45 }, { axis: [1, 0, 0], min: -0.7, max: 0.7 }]
    }
    const wide = Math.sqrt(bulk)
    const legSpec = {
      // shoulder or hip, elbow or knee, wrist or ankle, foot base, toe. y of the elbow/knee and wrist/ankle scale with leg length
      fore: { at: 0.9, pts: [[0.2, shY, 0.8], [0.29, 0.39, 0.75], [0.3, 0.15, 0.82], [0.295, 0.065, 0.84], [0.295, 0.035, 0.94]], rad: [0.105, 0.092, 0.078, 0.085, 0.08], order: 0, lim: LIM.fore },
      mid: { at: 0.53, pts: [[0.16, at(cy, 0.43) - 0.02, 0.43], [0.25, 0.34, 0.39], [0.255, 0.135, 0.45], [0.25, 0.055, 0.47], [0.25, 0.033, 0.56]], rad: [0.098, 0.086, 0.077, 0.08, 0.077], order: 1, lim: LIM.fore },
      hind: { at: 0.18, pts: [[0.12, hipY, 0.0], [0.195, 0.34, 0.08], [0.195, 0.15, -0.04], [0.19, 0.05, -0.01], [0.19, 0.032, 0.08]], rad: [0.095, 0.08, 0.074, 0.08, 0.076], order: 2, lim: LIM.hind }
    }
    const legs = []
    for (const [key, L] of Object.entries(legSpec)) b.pair((s, n) => {
      const k = K[key], fs = g('feet.size') * lerp(0.82, 1, k)
      const pts = L.pts.map(([x, y, z], i) => [s * x * wide, i === 0 ? y : i < 3 ? y * legL : y, z * BL])
      const rad = L.rad.map((r, i) => r * thick * lerp(0.6 + 0.08 * i, 1, k))
      pts[4][1] = rad[4] * 0.7; pts[3][1] = Math.max(pts[3][1], rad[3] * 0.85)
      pts[4][2] = pts[3][2] + 0.065 * fs * lerp(0.8, 1, k)
      const c = b.chain({ name: key + n, role: 'leg', order: L.order, on: spine, at: L.at, points: pts, radius: rad,
        width: [0.92, 0.95, 1, 1.08, 1.12], height: [1.15, 1.05, 1, 0.9, 0.8], blend: 0.06, soft: 0.4, limits: L.lim })
      b.foot(c, { radius: pts[4][1], kind: 'hoof' })
      legs.push({ key, s, c, pts, rad, k, fs })
      b.focus([pts[3][0], 0.05, pts[3][2] + 0.03], 0.12, 1.5)
    })

    for (const { key, s, c, pts, rad, k, fs } of legs) {
      const [p0, p1, p2, p3] = pts
      if (key === 'fore') {
        // the upper arm: a long muscle from under the shoulder blade to the elbow, triceps behind it
        E(c, add(mix(p0, p1, 0.45), [s * 0.004, 0, 0.01]), [rad[0] * 0.88, 0.12 * legL, rad[0] * 0.95], qEuler(0.15, 0, -s * 0.1), 0.035)
        E(c, add(mix(p0, p1, 0.66), [0, 0, -rad[0] * 0.5]), [rad[0] * 0.7, 0.085, rad[0] * 0.6], qEuler(0.4, 0, 0), 0.03)
        // forearm: flares out under the elbow and narrows to the wrist
        E(c, add(mix(p1, p2, 0.28), [s * 0.004, 0, 0.008]), [rad[1] * 1.04, 0.075 * legL, rad[1] * 1.06], [0, 0, 0, 1], 0.03)
      } else if (key === 'mid') {
        E(c, mix(p0, p1, 0.55), [rad[0] * 0.92, 0.1 * legL, rad[0] * 0.98], qEuler(0.1, 0, -s * 0.12), 0.035)
        E(c, mix(p1, p2, 0.28), [rad[1] * 1.0, 0.07 * legL, rad[1] * 1.02], [0, 0, 0, 1], 0.03)
      } else {
        // thigh: starts high on the croup and wraps the hip
        E(c, add(mix(p0, p1, 0.38), [0, 0.02, -0.012]), [rad[0] * 0.9, 0.12 * legL, rad[0] * 1.25], qEuler(-0.35, 0, -s * 0.08), 0.045)
        // the gaskin and the point of the hock
        E(c, mix(p1, p2, 0.32), [rad[1] * 0.9, 0.055, rad[1] * 1.06], qEuler(0.6, 0, 0), 0.025)
        E(c, add(p2, [0, 0.012, -rad[2] * 0.65]), [rad[2] * 0.45, rad[2] * 0.65, rad[2] * 0.45], [0, 0, 0, 1], 0.018)
      }
      // knee or elbow: a hard knob that breaks the column
      E(c, add(p1, [s * rad[1] * 0.1, 0, key === 'hind' ? rad[1] * 0.5 : -rad[1] * 0.5]), [rad[1] * 0.55, rad[1] * 0.62, rad[1] * 0.5], [0, 0, 0, 1], 0.02)
      // compression folds stacked over the front of each joint, and a few rings round the shaft
      // (a groove narrower than a mesh cell vanishes, so these are broad; the skin relief adds the fine ones)
      for (const [q, r, n] of [[p1, rad[1], 3], [p2, rad[2], 4]]) for (let i = 0; i < n; i++) {
        const y = (i - (n - 1) / 2) * 0.032, fr = key === 'hind' && q === p1 ? -1 : 1
        b.mass({ on: c, shape: 'crease', at: add(q, [s * r * 1.02, y, fr * r * 0.2]), to: add(q, [-s * r * 0.75, y - 0.006, fr * r * 0.85]), r: 0.022, depth: 0.012 * folds })
      }
      E(c, add(p2, [0, 0.01, 0.006]), [rad[2] * 1.12, 0.05, rad[2] * 1.1], [0, 0, 0, 1], 0.025)
      for (let i = 0; i < 2; i++) {
        const q = mix(p1, p2, 0.4 + i * 0.25), r = lerp(rad[1], rad[2], 0.4 + i * 0.25) * 1.04
        b.mass({ on: c, shape: 'crease', at: add(q, [s * r * 1.05, 0.012, -r * 0.3]), to: add(q, [-s * r * 0.5, -0.006, r * 0.95]), r: 0.024, depth: 0.01 * folds })
      }
      // the foot: a round pad, the ankle narrowing above it, three blunt hoof-toes across its front
      const fw = rad[3] * 1.12 * fs
      E(c, [p3[0], fw * 0.3, p3[2] + 0.01], [fw, fw * 0.3, fw * 0.95], [0, 0, 0, 1], 0.02)
      for (let i = -1; i <= 1; i++) {
        const a = i * 0.5, dir = [Math.sin(a) * s, 0, Math.cos(a)], root = add([p3[0], 0, p3[2] + 0.01], scale(dir, fw * 0.78))
        const tl = (i === 0 ? 0.62 : 0.55) * fw
        E(c, [root[0], tl * 0.55, root[2]], [tl * 0.55, tl * 0.55, tl * 0.5], qLook(dir), tl * 0.15)
        b.part('tusk', { on: c, at: [root[0] + dir[0] * tl * 0.1, tl * 0.75, root[2] + dir[2] * tl * 0.1], dir: norm([dir[0], -0.55, dir[2]]), bend: [0, -1, 0],
          length: tl * 0.95, radius: tl * 0.6, curve: 0.8, flat: 1.3, blunt: 0.95, sink: 0.3, sides: 7, rings: 4, ridge: 0, joint: c.tip, collar: { width: 0.4, height: 0.3, region: '' } })
      }
    }

    // ---- neck and head ----------------------------------------------------------
    // The head is a keeled armoured wedge carried nose-down under the front of the hump,
    // ending in an anchor-shaped blade horn. Eyes sit small and deep under jagged brows.
    const nl = g('neck.length'), drop = g('head.drop'), Hs = g('head.size') * (allo.head ?? 1)
    const n0 = [0, shY + 0.02, 0.8 * BL], n2 = [0, shY - 0.08 - 0.1 * drop, (0.9 + 0.15 * nl) * BL]
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2,
      points: [n0, mix(n0, n2, 0.5), n2], radius: [0.17 * bulk, 0.15 * bulk, 0.13 * Hs], width: [1.1, 1.05, 1], height: [1.15, 1.1, 1.05], blend: 0.08, limits: [{ max: 0.45, twist: 0.25 }] })
    E(neck, add(mix(n0, n2, 0.5), [0, 0.05, -0.02]), [0.15 * bulk, 0.1, 0.12], qEuler(0.3, 0, 0), 0.05)
    E(neck, add(mix(n0, n2, 0.7), [0, -0.09, 0.0]), [0.11 * bulk, 0.08, 0.09], [0, 0, 0, 1], 0.05)

    const L = 0.48 * Hs, pitch = (34 + 26 * drop) * D, S = g('snout.length')
    const fr = headFrame(neck, { length: L, pitch, origin: n2 })
    const P = (x, y, z) => fr.P(x, y, z > 0.5 ? 0.5 + (z - 0.5) * S : z), V = fr.V
    // world direction to head-local, for gazes given in world terms
    const local = w => [w[0], w[1] * Math.cos(pitch) + w[2] * Math.sin(pitch), -w[1] * Math.sin(pitch) + w[2] * Math.cos(pitch)]
    const head = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 1,
      points: [P(0, 0.0, -0.05), P(0, 0.04, 0.3), P(0, 0.02, 0.66), P(0, -0.04, 0.97)],
      radius: [0.24, 0.23, 0.19, 0.15].map(r => r * L), width: [1.0, 0.95, 0.9, 0.85], height: [0.95, 0.92, 0.92, 0.96], square: 0.5, blend: 0.1 * L,
      limits: [{ max: 0.5, twist: 0.3 }] })
    // the armoured roof of the skull: two facets meeting in a keel, like a ship's prow
    b.pair(s => b.mass({ on: head, shape: 'box', at: P(s * 0.1, 0.22, 0.46), r: [0.13 * L, 0.045 * L, 0.5 * L], rot: qLook(V(0, -0.1, 1), V(s * 0.5, 1, 0)), round: 0.03 * L, blend: 0.03 * L }))
    b.mass({ on: head, shape: 'wedge', at: P(0, 0.27, 0.0), to: P(0, 0.17, 0.95), r: [0.12 * L, 0.08 * L, 0.07 * L, 0.05 * L], up: V(0, 1, 0), round: 0.012 * L, blend: 0.02 * L })
    // the nasal shaft: the keel runs down the face into the middle of the horn
    b.mass({ on: head, shape: 'wedge', at: P(0, 0.06, 0.84), to: P(0, -0.19, 0.98), r: [0.1 * L, 0.08 * L, 0.12 * L, 0.07 * L], up: V(0, 0.4, 1), round: 0.015 * L, blend: 0.03 * L })
    // back of the skull, carried into the neck under the hump plate
    E(head, P(0, 0.16, 0.1), [0.26 * L, 0.16 * L, 0.22 * L], [0, 0, 0, 1], 0.07 * L)
    b.pair(s => {
      // jowls and chewing muscle behind the mouth
      E(head, P(s * 0.2, -0.15, 0.32), [0.13 * L, 0.17 * L, 0.2 * L], qLook(V(0, -0.3, 1), V(0, 1, 0)), 0.07 * L)
      // cheekbone ridge below the eye, with a hollow under it
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.25, -0.05, 0.4), to: P(s * 0.17, -0.08, 0.82), r: [0.05 * L, 0.038 * L], blend: 0.03 * L })
      b.carve({ on: head, at: P(s * 0.24, -0.13, 0.64), r: [0.04 * L, 0.05 * L, 0.11 * L], blend: 0.045 * L })
      // nostrils high on the face, either side of the nasal shaft
      b.carve({ on: head, at: P(s * 0.1, 0.02, 0.97), r: [0.028 * L, 0.04 * L, 0.035 * L], rot: qAxis([0, 1, 0], s * 0.4), region: 'nostril', blend: 0.01 * L })
      E(head, P(s * 0.12, 0.05, 0.93), [0.05 * L, 0.05 * L, 0.05 * L], [0, 0, 0, 1], 0.02 * L)
    })

    // brows: heavy shelves of armour over the eyes, broken into flakes at the outer edge
    const brow = g('brow.size'), temper = { ...TEMPERS.menacing, cover: 0.34, tilt: -0.1 }
    const ex = 0.25, ey = 0.06, ez = 0.5, er = 0.05 * g('eyes.size')
    b.pair(s => {
      b.mass({ on: head, shape: 'capsule', at: P(s * 0.1, ey + 0.15, ez + 0.08), to: P(s * (ex + 0.08), ey + 0.1, ez - 0.1), r: [0.065 * L * brow, 0.05 * L * brow], blend: 0.03 * L })
      b.mass({ on: head, shape: 'box', at: P(s * (ex - 0.01), ey + 0.11, ez - 0.02), r: [0.085 * L, 0.03 * L * brow, 0.12 * L], rot: qLook(V(0, 0, 1), V(s * 0.6, 1, 0)), round: 0.02 * L, blend: 0.02 * L })
      // temple hollow behind the eye, steep under the brow
      b.mass({ on: head, shape: 'hollow', at: P(s * (ex + 0.02), ey + 0.02, ez - 0.16), r: [0.06 * L, 0.08 * L, 0.1 * L], depth: 0.025 * L, dir: V(0, 1, 0), lean: 0.5 })
      // skin wrinkles in arcs behind and below the eye
      for (let i = 0; i < 3; i++) {
        const r = 0.09 + i * 0.045
        b.carve({ on: head, shape: 'crease', at: P(s * (ex + 0.01), ey + r * 0.35, ez - r), to: P(s * (ex - 0.02), ey - r, ez + r * 0.2), r: 0.014 * L, depth: 0.009 * L * folds })
      }
    })
    const c = { b, P, V, L, head, temper }
    b.pair((s, n) => cameraEye(c, s, n, [ex, ey, ez], local([0.6, -0.12, 0.8]).map((v, i) => i ? v : Math.abs(v)), er * Math.sqrt(allo.eye ?? 1), 'round'))
    b.pair(s => {
      for (let i = 0; i < 3; i++) {
        const f = i / 2
        b.part('spike', { on: head, at: P(s * (ex + 0.07 - f * 0.05), ey + 0.13 + f * 0.05, ez + 0.02 - f * 0.18), dir: V(s * 0.75, 0.35, -0.6), bend: V(0, 1, 0),
          length: (0.1 - f * 0.02) * L * brow * orn, radius: 0.034 * L * brow, curve: 0.3, flat: 0.45 })
      }
    })

    // mouth: tucked under the nasal bridge
    const open = 12 * D, hinge = [-0.16, 0.28]
    const sw = (x, y, z) => { const dy = y - hinge[0], dz = z - hinge[1], ca = Math.cos(open), sa = Math.sin(open); return P(x, hinge[0] + dy * ca - dz * sa, hinge[1] + dy * sa + dz * ca) }
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.35, joints: 1, points: [sw(0, -0.14, 0.28), sw(0, -0.19, 0.5), sw(0, -0.18, 0.68)],
      radius: [0.14 * L, 0.11 * L, 0.08 * L], width: [1.35, 1.25, 1.1], height: [0.75, 0.62, 0.6], square: 0.3, blend: 0.045 * L,
      style: { open, gape: 0.6 }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.7 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.pair(s => b.carve({ on: head, shape: 'crease', at: P(s * 0.17, -0.15, 0.46), to: P(s * 0.1, -0.16, 0.86), r: 0.02 * L, depth: 0.012 * L, region: 'lip' }))
    b.carve({ on: head, all: true, at: sw(0, -0.16, 0.5), r: [0.06 * L, 0.02 * L, 0.12 * L], blend: 0.012 * L })

    // the plough horn: an anchor-shaped blade fused to the bottom of the nasal shaft,
    // its arms sweeping out past the cheeks and up to sharp points
    const hs = g('horns.size') * orn, span = g('horns.span'), curl = g('horns.curl'), form = g('horns.form')
    const root = P(0, -0.22, 1.0)
    E(head, root, [0.13 * L * Math.sqrt(hs), 0.12 * L, 0.11 * L], qLook(V(0, 0, 1), V(0, 1, 0)), 0.04 * L)
    const hornLen = 1.5 * L * hs * span, hr = 0.25 * L * Math.sqrt(hs)
    b.pair(s => {
      const base = add(root, [s * 0.02 * L, -0.03 * L, 0])
      if (form === 'scoop') {
        b.part('horn', { on: head, at: base, dir: norm([s, -0.35, 0.6]), bend: [0, 1, 0.5], length: hornLen * 0.8, radius: hr * 1.15, curve: 1.0 * curl, flat: 0.4, keel: 0.5, ridge: 0.03, ridges: 7, base: 0.25, collar: false })
      } else {
        b.part('horn', { on: head, at: base, dir: norm([s, -0.3, 0.42]), bend: [0, 1, 0.1], length: hornLen, radius: hr, curve: 2.0 * curl, curl: 0.2, flat: 0.4, keel: 0.55, ridge: 0.025, ridges: 9, grooves: 4, base: 0.45,
          fork: form === 'fork' ? 1 : 0, forkAt: 0.72, forkSpread: 0.5, collar: false })
      }
      const ck = g('cheek.spikes') * orn
      if (ck > 0.3) b.part('spike', { on: head, at: P(s * 0.22, -0.2, 0.78), dir: norm([s * 0.3, -1, 0.15]), bend: [0, 0, 1], length: 0.2 * L * ck, radius: 0.05 * L, curve: 0.3, flat: 0.55 })
    })
    // the prow: a keeled blade hanging from the middle of the crescent, notched at its point
    b.part('horn', { on: head, at: add(root, [0, 0.02 * L, 0.0]), dir: norm([0, -1, 0.7]), bend: [0, 0, 1], length: 0.3 * L * Math.sqrt(hs), radius: 0.2 * L * Math.sqrt(hs),
      curve: 0.4, flat: 1.25, blunt: 0.35, keel: 0.3, grooves: 3, ridge: 0, fork: 1, forkAt: 0.8, forkSpread: 0.22, base: 0.3, collar: false })
    // the skull shield, and angular plates over and under each eye
    b.part('plate', { on: head, t: 0.36, theta: 0, length: 0.62 * L, width: 0.3 * L, thickness: 0.02 * L, dome: 0.1, keel: 2.4, tilt: 0.12, lift: 0, point: 0.45, square: 3, scallop: 0.22, scallops: 3, cells: 4 })
    if (form === 'trident') b.part('horn', { on: head, at: P(0, 0.1, 0.92), dir: norm([0, 0.7, 1]), bend: [0, 1, 0], length: 0.55 * L * hs, radius: 0.08 * L, curve: 0.6, flat: 0.5, keel: 0.4, ridge: 0.05 })

    // ---- tail -----------------------------------------------------------------
    const tl = g('tail.length'), club = g('tail.club')
    const t0 = [0, at(cy, zs[0]) - 0.01, zs[0] + 0.04]
    const TL = 2.2 * tl
    const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 5,
      // the tail swings a little to one side: a resting animal is never quite symmetrical
      points: [t0, [-0.01 * TL, t0[1] - 0.02, t0[2] - 0.12 * TL], [-0.04 * TL, t0[1] - 0.08 * TL, t0[2] - 0.22 * TL], [-0.08 * TL, t0[1] - 0.15 * TL, t0[2] - 0.29 * TL], [-0.12 * TL, t0[1] - Math.min(0.21 * TL, t0[1] - 0.06), t0[2] - 0.32 * TL]],
      radius: [0.17 * bulk, 0.14, 0.105, 0.068, 0.03 + 0.03 * club], width: 1.2, height: 1.0, blend: 0.07, limits: [{ max: 0.3, twist: 0.1 }] })
    if (club > 0.1) {
      const tip = tail.point(0.92)
      E(tail, tip, [0.06 * club + 0.02, 0.05 * club + 0.02, 0.07 * club + 0.02], [0, 0, 0, 1], 0.025)
      if (club > 0.3) b.pair(s => b.part('spike', { on: tail, at: add(tip, [s * (0.06 * club + 0.02) * 0.85, 0.01, 0]), dir: [s, 0.3, -0.3], length: 0.06 * club + 0.03, radius: 0.022 * club + 0.008, curve: 0.1 }))
    }

    // ---- dorsal armour ----------------------------------------------------------
    // One carapace of thick notched plates, shingled from the brow over the hump down to the
    // tail. Every plate lies low, its free edge lapping the plate behind it, and heat leaks
    // from the seam under every edge. The keel plates carry hooks, largest on the hump.
    const nP = g('plates.count'), psz = g('plates.size') * lerp(0.85, 1, orn), keel = g('plates.keel') * orn, glow = g('vents.glow')
    const spineLen = zs[5] - zs[0] + 0.02
    let sLen = 0
    for (let i = 1, p = spine.point(0); i <= 16; i++) { const q = spine.point(i / 16); sLen += Math.hypot(...sub(q, p)); p = q }
    // a glowing seam: short straight pieces laid tangent to the skin under a free edge
    const seam = (on, t, th, w, rad) => b.part('tusk', { on, t: clamp(t), theta: th, dir: [Math.cos(th), -Math.sin(th), 0], length: w, radius: rad,
      sink: w * 0.5 / rad - 0.6, curve: 0, flat: 0.6, blunt: 0.9, ridge: 0, slot: 'gel', collar: false, sides: 4, rings: 2 })
    const seamR = (0.009 + 0.013 * glow) * psz
    const plate = (on, t, theta, spec) => b.part('plate', { on, t: clamp(t), theta, dome: 0.25, tilt: 0.2, lift: 0.008, square: 2.4, lip: 0.6, scallop: 0.26, scallops: 3, ...spec })
    for (let i = 0; i < nP; i++) {
      const f = (i + 0.5) / nP, z = lerp(-0.08, 0.86, f) * BL, len = (0.94 * BL / nP) * lerp(1.45, 1.75, f) * psz
      const t = clamp((z - zs[0]) / spineLen), dt = len / 2 / sLen
      const T = lerp(0.022, 0.03, f) * psz, rs = at(hh, z) * 1.05 + 0.08 * hump * bell(z, 0.76 * BL, 0.2)
      // a keeled plate on the midline, then rows down each side, lower rows only over the shoulders
      const cols = [{ th: 0, half: 0.44, k: 1 }, { th: 0.8, half: 0.4, k: 0.9 }, { th: -0.8, half: 0.4, k: 0.9 }]
      if (f > 0.4) cols.push({ th: 1.45, half: 0.34, k: 0.78 }, { th: -1.45, half: 0.34, k: 0.78 })
      for (const C of cols) {
        const side = C.th !== 0, tc = t - (side ? dt * 0.2 : 0), L2 = len * C.k, w = C.half * 2.3 * rs
        // a little natural unevenness from plate to plate
        const j = Math.sin(i * 12.9898 + C.th * 78.233) * 0.06
        plate(spine, tc, C.th + (side ? j * 0.3 : 0), { length: L2 * (1 + j), width: w, thickness: T * (side ? 0.85 : 1), keel: side ? 0.6 : 1.6 + keel, point: side ? 0.15 : 0.3, cells: side ? 4 : 5 })
        if (glow > 0.05) for (const h of [-0.5, 0.5]) seam(spine, tc - dt * C.k * 0.95, C.th + h * C.half * 0.95, w * 0.42, seamR * (side ? 0.8 : 1.15))
      }
      const rise = T * (2 + 1.7 * 0.2), hr = 0.026 * psz
      if (keel > 0.05) b.part('horn', { on: spine, t: clamp(t - dt * 0.72), theta: 0, dir: norm([0, 1, -1.05]), bend: [0, -0.5, -1], length: (0.03 + 0.09 * f * f) * keel * psz + rise, radius: hr * (1 + 0.5 * f),
        sink: -rise * 0.8 / hr, curve: 1.05, flat: 0.3, keel: 0.5, base: 0.35, ridge: 0, sides: 6, rings: 5, collar: false })
    }
    // the carapace runs on over the neck to the skull shield
    for (const [t, k] of [[0.3, 1], [0.75, 0.85]]) {
      plate(neck, t, 0, { length: (0.13 + 0.04 * nl) * psz, width: 0.4 * bulk * k, thickness: 0.03 * psz, keel: 1.4 + keel * 0.5, point: 0.3, cells: 4 })
      if (glow > 0.05) seam(neck, t - 0.18, 0, 0.12 * bulk * k, seamR * 0.8)
    }
    b.pair(s => plate(neck, 0.45, s * 0.95, { length: 0.14 * psz, width: 0.2 * bulk, thickness: 0.024 * psz, keel: 0.5, point: 0.15, cells: 3 }))
    // the tail plates continue the carapace to a downturned point
    const nT = 4
    for (let i = 0; i < nT; i++) {
      const t = 0.1 + i * 0.22, r = tail.radiusAt(t), L2 = 0.16 * tl * psz * (1 - i * 0.12)
      plate(tail, t, 0, { length: L2, width: r * 2.6, thickness: 0.018 * psz, keel: 1.4 + keel, point: 0.35, cells: 3, scallops: 2 })
      if (keel > 0.05) b.part('spike', { on: tail, t: t + 0.08, theta: 0, dir: norm([0, 0.7, -1]), length: 0.03 * keel + 0.012, radius: 0.015, curve: 0.4, flat: 0.35, collar: false })
      if (glow > 0.05 && i < 2) seam(tail, t - 0.1, 0, r * 1.6, seamR * 0.6)
    }

    // ---- sockets, motion hints ------------------------------------------------
    b.socket('strike', { on: head, at: root, dir: V(0, 0, 1) })
    b.socket('mouth', { on: jaw, at: sw(0, -0.2, 0.7), dir: V(0, -0.5, 1) })
    b.socket('eyes', { on: head, at: P(0, ey, ez), dir: V(0, 0, 1) })
    b.socket('muzzle', { on: head, at: P(0, 0, 1.02), dir: V(0, 0, 1) })
    b.socket('saddle', { on: spine, at: [0, at(top, 0.5 * BL) + 0.05, 0.5 * BL], dir: [0, 1, 0] })
    b.socket('core', { on: spine, at: [0, shY - 0.05, 0.55 * BL], dir: [0, 0, 1] })
    b.focus(P(0, 0, 0.6), 0.7 * L, 2)
    b.focus([0, at(top, 0.4 * BL), 0.4 * BL], 0.5 * BL, 1.6)
    b.info.gait = { style: 'many' }
    b.info.signature = 'charge'
    void sub
  },

  skin(g, ctx) {
    const glow = g('vents.glow'), type = ctx.genome?.archetype
    const vents = { mode: 'pulse', speed: 0.22, strength: 0.8 + 1.8 * glow }
    // elephant hide split into bevelled islands, folds where the legs bend, worn growth rings on the hard parts
    const reliefs = [{ map: 'cracked', repeat: 7, depth: 0.8, mask: 0 }, { map: 'fold', repeat: 5, depth: 0.7, mask: 1 }, { map: 'pore', repeat: 14, depth: 0.4, mask: 2 }]
    // the painted look: dark basalt plates over grey-brown hide, a dusty belly, molten seams
    const look = SKINS[type] ?? SKINS.ploughback
    return { covering: 'hide', pattern: 'none', reliefs, hardRoughness: 0.8, ...look, glow: vents }
  }
})

// One look per sub-species: where it lives shows in its hide. Muted, with chroma kept for the glow.
const SKINS = {
  ploughback: { scheme: 'volcanic', palette: { dorsal: 0x564d45, flank: 0x60574e, ventral: 0x8c8274, limb: 0x5c534a, extremity: 0x463f38, accent: 0xff7b1c, hard: 0x3a3028, hardTip: 0x6a5a48, glow: 0xff8a24, iris: 0xd98a2a } },
  basaltbull: { scheme: 'volcanic', covering: 'stone', pattern: { kind: 'reticulated', coverage: 0.3, size: 1.3 }, palette: { dorsal: 0x2a2624, flank: 0x34302d, ventral: 0x5a544e, hard: 0x1c1816, hardTip: 0x3e3833, glow: 0xff5a12 } },
  saltrunner: { scheme: 'desert', pattern: { kind: 'saddle', coverage: 0.35 }, palette: { dorsal: 0x6b5843, flank: 0x7d6a52, ventral: 0xa89880, limb: 0x6a5845, extremity: 0x3e3226, hard: 0x3a3027, hardTip: 0x7a6a56, glow: 0xffb347 } },
  cinderhorn: { scheme: 'ash', pattern: { kind: 'speckle', coverage: 0.35 }, palette: { dorsal: 0x2e2b29, flank: 0x3b3735, ventral: 0x5e5955, hard: 0x1a1716, hardTip: 0x3e3832, glow: 0xff6a1a, accent: 0xff6a1a } },
  mossgrinder: { scheme: 'forest', palette: { dorsal: 0x34352a, flank: 0x414135, ventral: 0x6a6656, limb: 0x383829, extremity: 0x24241e, hard: 0x24231c, hardTip: 0x4a4838, glow: 0x9be37a } }
}
