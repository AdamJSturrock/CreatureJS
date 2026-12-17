// Shared anatomy for low bodies: amphibians, sprawlers and legless animals. Not a module itself;
// the modules in this folder that grow such bodies (sprawler, serpent-coil, gill-plumes, hood,
// fin-curtains) build from these. Every function works in builder units and scales from one
// length it is given, so it fits any body of the kind, at any size.
//
// The head builders improve on the kit's 'shovel' and 'serpent' families for these animals:
// the spade is two bevelled slabs with a lip roll and a dark mouth recess under the brim (the
// kit's shovel reads as a rubber disc), and the viper is an arrowhead of crown plates over flat
// cheek planes with a keeled rostrum (the kit's serpent reads as a gar or an eel).

import { add, sub, scale, mad, norm, cross, dot, len, mix, lerp, clamp, qEuler } from '../../core/math.js'
import { headFrame, cameraEye, TEMPERS } from '../../clades/kit/head.js'
import { fold } from '../../clades/kit/shape.js'

const D = Math.PI / 180

/**
 * Hinge limits from a bind pose: each joint folds the way it is already bent, so leg solvers
 * bend it in its own plane and never backwards.
 * @param {number[][]} points  chain control points
 * @param {object} [root]  limit for the first joint
 */
export function hinges(points, root = { max: 0.8, twist: 0.35 }) {
  const out = [root]
  for (let i = 1; i < points.length - 1; i++) {
    const a = norm(sub(points[i], points[i - 1])), c = norm(sub(points[i + 1], points[i]))
    let axis = cross(a, c), bent = len(axis)
    if (bent < 0.05) { axis = [1, 0, 0]; bent = 0 } else axis = scale(axis, 1 / bent)
    const angle = Math.atan2(bent, dot(a, c))
    out.push({ axis, min: -Math.min(angle + 0.2, 1.1), max: Math.max(0.6, Math.min(1.4, Math.PI - 0.5 - angle)) })
  }
  return out
}

/**
 * Eye colours that read at a glance: a warm saturated iris against a dark ball, by diet and light.
 * Merged into the skin palette by the body modules, so a pale scheme never gives bead eyes.
 */
export function eyePalette(design) {
  const dark = design.life?.active === 'always' || design.domain === 'sea' && design.size > 4
  const iris = dark ? '#8fa8a0' : { meat: '#c8862a', carrion: '#b8742c', insect: '#b06a2a', plant: '#9c9a3a', filter: '#7a9a8a' }[design.diet] ?? '#b08a34'
  return { iris, sclera: '#15120e', socket: '#141210' }
}

/** Eye look by diet: pupil shape and how heavy the lids sit. */
export function eyeLook(design) {
  const meat = design.diet === 'meat' || design.diet === 'carrion'
  return { pupil: meat ? 'slit' : design.diet === 'plant' ? 'bar' : 'round', temper: { ...TEMPERS[meat ? 'menacing' : 'wary'], cover: meat ? 0.34 : 0.26 } }
}

/**
 * A broad flat head for an amphibian: a spade of bevelled slabs, a lip roll over a dark mouth
 * recess, two mandible halves (split) or one wide jaw, eyes on low turrets under nodular brows,
 * nostrils on top. blade 0 gives a rounded salamander head, 1 the full spade.
 * @param {object} b  PlanBuilder
 * @param {object} neck  the chain the head grows from (its tip is the back of the skull)
 * @param {object} o  { length, width = 1, muzzle = 1, blade = 1, split = true, jaw = 1, eye = 1, brow = 1, pitch = 0, look, allo, rng }
 * @returns {object} { head, jaws, P, V, HL, frame }
 */
export function spadeHead(b, neck, o) {
  const HL = o.length, HW = o.width ?? 1, SL = o.muzzle ?? 1, bl = clamp(o.blade ?? 1), JD = o.jaw ?? 1, BR = o.brow ?? 1
  const r = o.rng, wob = k => 1 + (r.next() - 0.5) * k
  const fr = headFrame(neck, { origin: neck.point(1), length: HL, pitch: o.pitch ?? 0 })
  const zf = z => z <= 0.35 ? z : 0.35 + (z - 0.35) * SL
  const P = (x, y, z) => fr.P(x, y, zf(z)), V = fr.V
  const wide = lerp(0.72, 1, bl) * HW
  const head = b.chain({
    name: 'head', role: 'head', on: neck, at: 1, joints: 1,
    points: [P(0, 0, 0), P(0, 0, 0.25), P(0, -0.03, 0.45), P(0, -0.06, 0.6)],
    radius: [0.25, 0.23, 0.2, 0.17].map(v => v * HL), width: [1.45, 1.8, 2.1, 2.2].map(w => w * lerp(0.85, 1, bl) * HW), height: [0.72, 0.66, 0.66, 0.66],
    square: 0.35, blend: 0.1 * HL, limits: [{ max: 0.4, twist: 0.25 }]
  })
  // the spade: bevelled slabs flat above and below with a hard rounded rim, their front edges
  // swept back to the corners; a rounded head swaps them for one soft lens
  if (bl > 0.3) {
    b.pair(s => b.mass({ on: head, shape: 'box', at: P(s * 0.5 * wide, -0.075, 0.66), r: [0.6 * wide * HL, 0.058 * HL, 0.36 * HL * SL],
      rot: qEuler(0.08, s * 0.22, -s * 0.05), round: 0.05 * HL, blend: 0.07 * HL }))
    b.mass({ on: head, shape: 'box', at: P(0, -0.07, 0.68), r: [0.36 * wide * HL, 0.065 * HL, 0.36 * HL * SL], rot: qEuler(0.08, 0, 0), round: 0.055 * HL, blend: 0.08 * HL })
  } else b.mass({ on: head, at: P(0, -0.05, 0.56), r: [0.86 * wide * HL, 0.12 * HL, 0.4 * HL * SL], rot: qEuler(0.1, 0, 0), blend: 0.12 * HL })
  // lip roll under the rim of a spade, dropping in a soft point at the middle
  if (bl > 0.3) {
    b.pair(s => b.mass({ on: head, shape: 'capsule', at: P(s * 0.94 * wide, -0.12, 0.64), to: P(s * 0.18, -0.135, 0.99), r: [0.042 * HL, 0.05 * HL], blend: 0.03 * HL }))
    b.mass({ on: head, at: P(0, -0.15, 0.95), r: [0.16 * HL, 0.07 * HL, 0.08 * HL], blend: 0.05 * HL })
  }
  // crown thick down the middle so the top slopes up to the eyes; snout under the brim
  b.mass({ on: head, at: P(0, -0.02, 0.6), r: [0.56 * wide * HL, 0.1 * HL, 0.38 * HL * SL], rot: qEuler(0.2, 0, 0), blend: 0.1 * HL })
  b.mass({ on: head, at: P(0, -0.07, 0.78), r: [0.34 * wide * HL, 0.09 * HL, 0.22 * HL * SL], blend: 0.08 * HL })
  b.pair(s => b.mass({ on: head, at: P(s * 0.48 * wide, -0.02, 0.46), r: [0.36 * wide * HL, 0.1 * HL, 0.28 * HL], rot: qEuler(0.14, s * 0.3, -s * 0.14), blend: 0.1 * HL }))
  // cheek wings with a hard back edge, where gills take root
  b.pair(s => b.mass({ on: head, shape: 'box', at: P(s * 0.58 * wide, -0.09, 0.2), r: [0.22 * HL, 0.11 * HL, 0.16 * HL], rot: qEuler(0.1, s * 0.45, -s * 0.15), round: 0.07 * HL, blend: 0.08 * HL }))
  // hollows: a dish between the eyes, the temples, the cheek under the brim
  b.carve({ on: head, at: P(0, 0.14, 0.56), r: [0.12 * HL, 0.045 * HL, 0.17 * HL], blend: 0.05 * HL })
  b.pair(s => {
    b.carve({ on: head, at: P(s * 0.42, 0.07, 0.3), r: [0.1 * HL, 0.06 * HL, 0.12 * HL], blend: 0.05 * HL })
    b.carve({ on: head, at: P(s * 0.55 * wide, -0.19, 0.42), r: [0.16 * HL, 0.05 * HL, 0.2 * HL], blend: 0.05 * HL })
  })
  // a low ridge to the nostrils, which sit on top near the front
  b.mass({ on: head, shape: 'capsule', at: P(0, 0.06, 0.62), to: P(0, 0, 0.88), r: [0.045 * HL, 0.035 * HL], blend: 0.04 * HL })
  b.pair(s => {
    b.mass({ on: head, at: P(s * 0.1, 0, 0.88), r: [0.06 * HL, 0.035 * HL, 0.06 * HL], blend: 0.04 * HL })
    b.carve({ on: head, at: P(s * 0.1, 0.035, 0.9), r: [0.022 * HL, 0.02 * HL, 0.03 * HL], rot: qEuler(-0.3, s * 0.3, 0), region: 'nostril', blend: 0.015 * HL })
  })
  // the jaw: two mandible halves meeting in a cleft, or one broad jaw
  const open = 7 * D, jaws = []
  const jawHalf = (s, n) => {
    const x0 = o.split === false ? 0 : 1
    const pts = [P(s * 0.42 * x0, -0.2, 0.15), P(s * 0.36 * x0, -0.33 * JD, 0.56), P(s * 0.15 * x0, -0.35 * JD, 0.99)]
    const jaw = b.chain({ name: 'jaw' + n, role: 'jaw', on: head, at: 0.2, joints: 1, points: pts,
      radius: [0.19, 0.2, 0.15].map(v => v * HL), width: o.split === false ? [2.6, 2.4, 1.9].map(w => w * wide) : [1.08, 1.04, 0.98], height: [0.82, 0.88 * JD, 0.9 * JD],
      square: 0.35, blend: 0.05 * HL, style: { open, split: o.split === false ? 0 : s }, limits: [{ max: 0.85, twist: 0.3 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: jaw, shape: 'crease', at: P(s * 0.33, -0.43 * JD, 0.3), to: P(s * 0.13, -0.46 * JD, 0.86), r: 0.03 * HL, depth: 0.012 * HL })
    jaws.push(jaw)
    return jaw
  }
  if (o.split === false) jawHalf(0, '')
  else {
    b.pair((s, n) => {
      const jaw = jawHalf(s, n)
      b.mass({ on: jaw, shape: 'capsule', at: P(s * 0.46, -0.2, 0.3), to: P(s * 0.16, -0.21, 1.0), r: [0.034 * HL, 0.028 * HL], blend: 0.02 * HL })
      b.mass({ on: jaw, shape: 'capsule', at: P(s * 0.11, -0.36 * JD, 0.99), to: P(s * 0.08, -0.5 * JD, 1.02), r: [0.06 * HL, 0.016 * HL], blend: 0.035 * HL })
    })
    b.carve({ on: head, all: true, at: P(0, -0.3 * JD, 0.98), r: [0.03 * HL, 0.12 * HL * JD, 0.08 * HL], region: 'lip', blend: 0.01 * HL })
  }
  b.carve({ on: head, all: true, at: P(0, -0.165, 0.68), r: [0.88 * wide * HL, 0.018 * HL, 0.3 * HL], region: 'lip', blend: 0.008 * HL })
  // throat folds
  for (let i = 0; i < 3; i++) {
    const z = -0.06 - i * 0.12, y = -0.5 + i * 0.02
    fold(b, neck, [neck], [P(-0.3, y, z), P(0, y - 0.04, z - 0.02), P(0.3, y, z)], [0, -1, 0], { width: 0.022 * HL, depth: 0.009 * HL })
  }
  // eyes on low turrets under a nodular brow
  const look = o.look ?? { pupil: 'slit', temper: { ...TEMPERS.menacing, cover: 0.3 } }
  const c = { b, P, V, L: HL, head, temper: look.temper, brow: 0, recess: 0.3 }
  const ER = 0.068 * (o.eye ?? 1) * (o.allo?.eye ?? 1) ** 0.5
  b.pair(s => b.mass({ on: head, at: P(s * 0.3, 0.06, 0.52), r: [0.15 * HL, 0.1 * HL, 0.18 * HL].map(v => v * wob(0.08)), blend: 0.06 * HL }))
  const eyes = b.pair((s, n) => cameraEye(c, s, n, [0.3, 0.135, 0.53], [0.62, 0.28, 0.74], ER, look.pupil, true))
  b.pair(s => {
    b.mass({ on: head, shape: 'capsule', at: P(s * 0.18, 0.16, 0.62), to: P(s * 0.44, 0.215, 0.45), r: [0.042 * HL * BR, 0.05 * HL * BR], blend: 0.025 * HL })
    for (let i = 0; i < 4; i++) {
      const f = i / 3
      b.mass({ on: head, at: P(s * lerp(0.24, 0.44, f), 0.235 - f * 0.01, lerp(0.58, 0.38, f)), r: 0.03 * HL * BR * (1 - f * 0.25) * wob(0.3), blend: 0.012 * HL })
    }
  })
  b.socket('mouth', { on: jaws[0], at: P(0, -0.22, 0.98), dir: fr.F })
  b.socket('eyes', { on: head, at: P(0, 0.14, 0.53), dir: fr.F })
  b.socket('muzzle', { on: head, at: P(0, -0.1, 1.0), dir: fr.F })
  b.focus(P(0, 0, 0.6), 0.9 * HL, 2.2)
  return { head, jaws, eyes, P, V, HL, frame: fr, width: wide }
}

/**
 * A serpent's arrowhead skull: crown plates converging on a keeled rostrum, flat cheek planes,
 * wide jaw angles, sharp brow shelves over hollows, a gape line and a small slit eye.
 * @param {object} o  { length, width = 1, muzzle = 1, brow = 1, eye = 1, fangs = 1, pitch, look, allo, rng }
 * @returns {object} { head, jaw, P, V, HL, frame }
 */
export function viperHead(b, neck, o) {
  const HL = o.length, HW = o.width ?? 1, SL = o.muzzle ?? 1, BR = o.brow ?? 1, r = o.rng, wob = k => 1 + (r.next() - 0.5) * k
  const fr = headFrame(neck, { origin: neck.point(1), length: HL, pitch: o.pitch ?? 9 * D })
  const zf = z => z <= 0.45 ? z : 0.45 + (z - 0.45) * SL
  const P = (x, y, z) => fr.P(x * HW, y, zf(z)), V = fr.V
  const hd = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 1,
    points: [P(0, -0.01, 0), P(0, 0, 0.35), P(0, -0.025, 0.7), P(0, -0.055, 1)],
    radius: [0.18, 0.16, 0.11, 0.055].map(v => v * HL), width: [1.3, 1.15, 0.95, 0.75].map(w => w * HW), height: [0.78, 0.72, 0.7, 0.62],
    square: 0.5, blend: 0.1 * HL, limits: [{ max: 0.5, twist: 0.3 }] })
  b.pair(s => b.mass({ on: hd, shape: 'box', at: P(s * 0.1, 0.075, 0.5), r: [0.11 * HL * HW, 0.03 * HL, 0.5 * HL], rot: qEuler(0.13, -s * 0.2, s * 0.08), round: 0.022 * HL, blend: 0.035 * HL }))
  b.pair(s => b.mass({ on: hd, shape: 'box', at: P(s * 0.14, -0.04, 0.38), r: [0.035 * HL, 0.09 * HL, 0.36 * HL], rot: qEuler(0.1, -s * 0.24, -s * 0.22), round: 0.02 * HL, blend: 0.04 * HL }))
  b.pair(s => b.mass({ on: hd, at: P(s * 0.17, -0.05, 0.18), r: [0.08 * HL, 0.1 * HL, 0.15 * HL], blend: 0.05 * HL }))
  b.pair(s => b.carve({ on: hd, shape: 'crease', at: P(s * 0.15, 0.06, 0.78), to: P(s * 0.2, 0.08, 0.3), r: 0.02 * HL, depth: 0.012 * HL }))
  const open = 3 * D
  const swing = ([x, y, z]) => { const dy = y + 0.09, dz = z - 0.1, c = Math.cos(open), si = Math.sin(open); return [x, -0.09 + dy * c - dz * si, 0.1 + dy * si + dz * c] }
  const Q = (x, y, z) => P(...swing([x, y, z]))
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: hd, at: 0.2, joints: 1, points: [Q(0, -0.09, 0.1), Q(0, -0.12, 0.52), Q(0, -0.095, 0.84)],
    radius: [0.13, 0.09, 0.04].map(v => v * HL), width: [1.35, 1.12, 0.9].map(w => w * HW), height: [0.6, 0.56, 0.56], square: 0.35, blend: 0.05 * HL,
    style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 1.1 }] })
  b.rest(jaw.base, [-open, 0, 0])
  b.carve({ on: hd, all: true, at: P(0, -0.1, 0.3), r: [0.04 * HL, 0.015 * HL, 0.14 * HL], region: 'mouth', blend: 0.01 * HL })
  b.mass({ on: hd, shape: 'capsule', at: P(0, -0.02, 0.84), to: P(0, -0.075, 1.1), r: [0.05 * HL, 0.006 * HL], blend: 0.025 * HL })
  b.mass({ on: hd, shape: 'wedge', at: P(0, 0.06, 0.6), to: P(0, -0.035, 1.06), r: [0.05 * HL, 0.022 * HL, 0.012 * HL, 0.008 * HL], up: V(0, 1, 0.15), round: 0.004 * HL, blend: 0.012 * HL })
  b.pair(s => {
    b.mass({ on: hd, shape: 'wedge', at: P(s * 0.11, 0.1, 0.78), to: P(s * 0.17, 0.15, 0.12), r: [0.022 * HL * BR, 0.026 * HL * BR * wob(0.15), 0.03 * HL * BR, 0.038 * HL * BR], up: V(s * 0.55, 1, 0), round: 0.004 * HL, blend: 0.01 * HL })
    b.carve({ on: hd, shape: 'hollow', at: P(s * 0.17, 0, 0.42), r: [0.05 * HL, 0.04 * HL, 0.12 * HL], depth: 0.012 * HL, dir: V(0, 1, 0), lean: 0.6 })
    b.carve({ on: hd, shape: 'crease', at: P(s * 0.05, -0.08, 0.95), to: P(s * 0.15, -0.1, 0.24), r: 0.012 * HL, depth: 0.007 * HL, region: 'lip' })
    b.carve({ on: hd, shape: 'crease', at: P(s * 0.175, -0.08, 0.2), to: P(s * 0.2, -0.03, 0.04), r: 0.008 * HL, depth: 0.005 * HL, region: 'mouth' })
    b.carve({ on: hd, at: P(s * 0.035, -0.01, 0.96), r: [0.01 * HL, 0.008 * HL, 0.018 * HL], region: 'nostril', blend: 0.004 * HL })
    if ((o.fangs ?? 1) > 0.2) b.part('tooth', { on: hd, at: P(s * 0.05, -0.06, 0.8), dir: V(s * 0.05, -0.55, -1), length: 0.07 * HL * o.fangs, radius: 0.01 * HL, curve: 0.4, bend: V(0, -1, 0), sink: 0.4, joint: hd.base })
  })
  const look = o.look ?? { pupil: 'slit', temper: { ...TEMPERS.menacing, cover: 0.4 } }
  b.pair((s, n) => cameraEye({ b, P, V, L: HL, head: hd, temper: look.temper, brow: 0 }, s, n, [0.13, 0.06, 0.62], [0.74, 0.12, 0.66], 0.042 * (o.eye ?? 1) * (o.allo?.eye ?? 1) ** 0.5, look.pupil, true))
  b.socket('mouth', { on: jaw, at: P(0, -0.1, 0.95), dir: fr.F })
  b.socket('eyes', { on: hd, at: P(0, 0.06, 0.6), dir: fr.F })
  b.socket('muzzle', { on: hd, at: P(0, -0.04, 1.05), dir: fr.F })
  b.focus(P(0, 0, 0.5), 0.8 * HL, 2.2)
  return { head: hd, jaw, P, V, HL, frame: fr }
}

/**
 * A burrower's head: a blunt bullet of a skull with a shovel snout plate, a countersunk jaw, tiny
 * eyes under skin and a ring of sensory pits. For worms and caecilians.
 */
export function bluntHead(b, neck, o) {
  const HL = o.length, HW = o.width ?? 1
  const fr = headFrame(neck, { origin: neck.point(1), length: HL, pitch: o.pitch ?? 0.06 })
  const P = (x, y, z) => fr.P(x * HW, y, z), V = fr.V
  const R0 = neck.radiusAt(1) / HL
  const hd = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 1, points: [P(0, 0, 0), P(0, -0.01, 0.5), P(0, -0.04, 0.85)],
    radius: [R0, R0 * 0.92, R0 * 0.6].map(v => v * HL), width: [1.15, 1.12, 1.05], height: [0.86, 0.8, 0.7], square: 0.25, blend: 0.1 * HL, limits: [{ max: 0.4, twist: 0.2 }] })
  // the shovel: a hard keeled plate over the snout for pushing soil
  b.mass({ on: hd, shape: 'wedge', at: P(0, R0 * 0.55, 0.35), to: P(0, R0 * 0.2, 0.92), r: [R0 * 0.75 * HL, R0 * 0.2 * HL, R0 * 0.4 * HL, R0 * 0.08 * HL], up: V(0, 1, 0.3), round: 0.01 * HL, blend: 0.02 * HL })
  const open = 6 * D, Q = (x, y, z) => P(x, y * Math.cos(open) - (z - 0.2) * Math.sin(open), 0.2 + y * Math.sin(open) + (z - 0.2) * Math.cos(open))
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: hd, at: 0.2, joints: 1, points: [Q(0, -R0 * 0.45, 0.2), Q(0, -R0 * 0.5, 0.5), Q(0, -R0 * 0.38, 0.78)],
    radius: [R0 * 0.5, R0 * 0.42, R0 * 0.26].map(v => v * HL), width: [1.6, 1.5, 1.3], height: 0.55, blend: 0.03 * HL, style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.8 }] })
  b.rest(jaw.base, [-open, 0, 0])
  b.pair(s => {
    b.carve({ on: hd, shape: 'crease', at: P(s * R0 * 0.5, -R0 * 0.38, 0.85), to: P(s * R0 * 0.95, -R0 * 0.3, 0.25), r: 0.012 * HL, depth: 0.008 * HL, region: 'lip' })
    for (let i = 0; i < 3; i++) b.carve({ on: hd, at: P(s * R0 * (0.4 + i * 0.12), -R0 * 0.1, 0.78 - i * 0.07), r: 0.012 * HL, region: 'pit', blend: 0.004 * HL })
    b.carve({ on: hd, at: P(s * R0 * 0.22, R0 * 0.25, 0.9), r: [0.012 * HL, 0.01 * HL, 0.02 * HL], region: 'nostril', blend: 0.004 * HL })
  })
  const look = o.look ?? { pupil: 'round', temper: { ...TEMPERS.wary, cover: 0.42 } }
  b.pair((s, n) => cameraEye({ b, P, V, L: HL, head: hd, temper: look.temper, brow: 0.5 }, s, n, [R0 * 0.75, R0 * 0.35, 0.55], [0.7, 0.3, 0.6], 0.03 * (o.eye ?? 1), look.pupil, true))
  // annuli behind the head
  for (let i = 1; i <= 3; i++) b.carve({ on: neck, shape: 'crease', at: mad(neck.skin(1 - i * 0.12, Math.PI / 2), [0, 1, 0], 0), to: neck.skin(1 - i * 0.12, -Math.PI / 2), r: 0.012 * HL, depth: 0.008 * HL })
  b.socket('mouth', { on: jaw, at: P(0, -R0 * 0.4, 0.85), dir: fr.F })
  b.socket('eyes', { on: hd, at: P(0, R0 * 0.35, 0.55), dir: fr.F })
  b.socket('muzzle', { on: hd, at: P(0, 0, 0.92), dir: fr.F })
  b.focus(P(0, 0, 0.5), 0.8 * HL, 2)
  return { head: hd, jaw, P, V, HL, frame: fr }
}

/**
 * External gill plumes: on each side a fan of soft stalks rooted behind the cheek, swept back over
 * the shoulders and drooping at the tips, each lined with long curved filaments. Gill stalks are
 * named gill*, so the skin paints them with the blood colour.
 * @param {object} b  PlanBuilder
 * @param {object} head  head chain
 * @param {Function} root  (s, f) -> root point for side s at fan position f (0 lowest, 1 highest)
 * @param {object} o  { count, length, spread = 1, scale, back = 0.5, rng }
 */
export function plumes(b, head, root, o) {
  const n = o.count, Ls = o.length, k = o.scale, r = o.rng, wob = x => 1 + (r.next() - 0.5) * x
  b.pair((s, sfx) => {
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 0.5, el = lerp(-25, 85, f) * D * (o.spread ?? 1)
      const p0 = root(s, f), out = norm([s * Math.cos(el) * 0.85, Math.sin(el) * 0.95, -(o.back ?? 0.5)])
      const L = (0.32 + 0.1 * Math.sin(f * Math.PI) + 0.06 * f) * Ls * wob(0.14)
      const p1 = mad(p0, out, L * 0.36), p2 = mad(mad(p0, out, L * 0.68), [0, -1, -0.2], L * 0.06), tip = mad(mad(p0, out, L * 0.92), [0, -1, -0.3], L * 0.2)
      const stalk = b.chain({ name: `gill${i}${sfx}`, role: 'frill', on: head, at: 0.1, build: 'sweep', joints: 1, points: [p0, p1, p2, tip],
        radius: [0.02, 0.015, 0.01, 0.004].map(v => v * k), blend: 0.02 * k, limits: [{ max: 0.6 }], style: { slot: 'membrane', sides: 6 } })
      b.part('quills', { on: stalk, from: 0.05, to: 0.99, rows: 3, spread: Math.PI * 0.9, theta: Math.PI / 2, count: 30, slot: 'membrane',
        length: [0.1, 0.17, 0.18, 0.14, 0.07].map(v => v * k * (Ls / k) ** 0.5), radius: 0.0045 * k, lean: -0.75, curve: 1.1, bend: [0, -1, 0], jitter: 0.45, fan: 1, collar: false, sides: 4, rings: 4 })
    }
  })
}

/**
 * A broad foot on the end of a leg: a flat palm, toes fanned wide and turned out, a claw on each
 * and webbing part of the way along. Toes and webs are parts, so they survive any level of detail.
 * @param {object} o  { size, thick = 1, web = 0.8, toes = 4, spread = 115 degrees, claw = 1 }
 */
export function webFoot(b, leg, at, s, yaw, o) {
  const FS = o.size, LB = o.thick ?? 1, web = o.web ?? 0.8, n = o.toes ?? 4, spread = (o.spread ?? 115) * D
  const pr = 0.085 * FS
  b.mass({ on: leg, at: [at[0], 0.034 * FS, at[2] + 0.015 * FS], r: [pr, 0.036 * FS, pr * 1.1], rot: qEuler(0, s * yaw, 0), blend: 0.03 * FS })
  const lens = n === 5 ? [0.15, 0.2, 0.24, 0.22, 0.17] : n === 3 ? [0.2, 0.245, 0.2] : [0.18, 0.23, 0.245, 0.2], toes = []
  for (let i = 0; i < n; i++) {
    const a = s * yaw + lerp(-spread / 2, spread / 2, i / (n - 1)) * s, d = [Math.sin(a), 0, Math.cos(a)]
    const r0 = 0.033 * FS * Math.sqrt(LB), l = lens[i] * FS, base = mad([at[0], r0 * 1.05, at[2] + 0.015 * FS], d, pr * 0.45)
    b.part('tusk', { on: leg, at: base, dir: norm(add(d, [0, -0.12, 0])), bend: [0, -1, 0], length: l, radius: r0, curve: 0.2, blunt: 0.55, flat: 1.25,
      ridge: 0.06, ridges: 3, base: 0.15, thin: -0.25, slot: 'flesh', collar: false, joint: leg.tip, sides: 8, rings: 8 })
    const tip = mad(mad(base, d, l * 0.94), [0, -1, 0], l * 0.06)
    b.part('claw', { on: leg, at: mad(tip, [0, 1, 0], r0 * 0.2), dir: norm(add(d, [0, -0.45, 0])), bend: [0, -1, 0], length: 0.04 * FS * (o.claw ?? 1), radius: r0 * 0.42, curve: 0.7, joint: leg.tip, collar: false })
    toes.push({ base, d, l })
  }
  if (web > 0.05) for (let i = 0; i < n - 1; i++) {
    const A = toes[i], C = toes[i + 1], d = norm(add(A.d, C.d)), reach = (0.35 + 0.55 * web) * Math.min(A.l, C.l)
    const gap = Math.sin(spread / (n - 1) / 2) * reach
    b.part('spike', { on: leg, at: mad(mix(A.base, C.base, 0.5), [0, -1, 0], 0.008 * FS), dir: d, bend: [0, 1, 0], length: reach, radius: 0.007 * FS,
      flat: gap / (0.007 * FS) / 2.6, flare: 1.6, curve: -0.08, slot: 'flesh', collar: false, joint: leg.tip, sides: 10, rings: 6 })
  }
}
