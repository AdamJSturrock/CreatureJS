// Stiltweaver: a small teardrop body carried impossibly high on four stilts, each
// broken twice by a round knob of a joint. The head hangs a downturned spear beak,
// and a veil of glowing silk threads hangs from the throat, dotted with lit droplets.
//
// Builder units: the body is about 1 long, the hips about 1.85 above the ground.

import { defineClade, gene, count } from '../genome/genome.js'
import { allometry } from '../genome/allometry.js'
import { qEuler, qLook, lerp, clamp, mix, mad, add, sub, scale, norm, cross, dot, len } from '../core/math.js'
import { fold, skinHit } from './kit/shape.js'
import { headFrame, region } from './kit/head.js'

const TYPICAL = 18
const REF = allometry(TYPICAL)

// A camera eye in a tight socket under the brow ridge, with lids that blink. A small head
// cannot carry the wide orbit mound of a big skull, so the socket hugs the ball.
function eyeOf(b, head, s, suffix, C, gaze, R, { cover = 0.3, lower = 0.85, tilt = 0, arch = 0.7, pupil = 'round' } = {}) {
  b.mass({ on: head, at: mad(C, gaze, -0.5 * R), r: [1.3 * R, 1.15 * R, 0.9 * R], rot: qLook(gaze), blend: 0.35 * R })
  b.carve({ on: head, at: mad(C, gaze, 0.1 * R), r: [1.0 * R, 0.94 * R, 1.0 * R], rot: qLook(gaze), region: 'socket', blend: 0.08 * R })
  b.focus(C, 2.2 * R, 2.5)
  const eye = b.chain({ name: 'eye' + suffix, role: 'eye', build: 'bones', on: head, at: 0.5, points: [C, mad(C, gaze, R)], limits: [{ max: 0.4 }] })
  const D = Math.PI / 180, iris = 0.66, top = iris * (1 - 2 * cover) * 90 * D, bottom = -iris * lower * 90 * D, meet = lerp(bottom, top, 0.3)
  const x = norm(cross(perpUp(gaze), gaze)), up = cross(gaze, x)
  region(b, 'lid')
  const U = b.chain({ name: 'lidU' + suffix, role: 'lid', build: 'bones', on: head, at: 0.5, points: [C, mad(C, up, R)], style: { blink: { axis: x, angle: top - meet }, eye: eye.id } })
  const Lo = b.chain({ name: 'lidD' + suffix, role: 'lid', build: 'bones', on: head, at: 0.5, points: [C, mad(C, up, -R)], style: { blink: { axis: x, angle: -(meet - bottom) }, eye: eye.id } })
  const lids = { upper: U.base, lower: Lo.base, top, bottom, tilt, arch, iris }
  b.part('eye', { on: head, at: C, dir: gaze, radius: R, joint: eye.base, side: s, form: 'camera', iris, pupil, lids })
  return { at: C, dir: gaze, radius: R, eye }
}
const perpUp = d => { const p = sub([0, 1, 0], scale(d, d[1])); return norm(p) }

// Hinge limits from the bind pose: each joint folds the way it is already bent.
function legLimits(points) {
  const out = [{ max: 0.6, twist: 0.25 }]
  for (let i = 1; i < points.length - 1; i++) {
    const a = norm(sub(points[i], points[i - 1])), c = norm(sub(points[i + 1], points[i]))
    let axis = cross(a, c), bent = len(axis)
    if (bent < 0.03) { axis = [1, 0, 0]; bent = 0 } else axis = scale(axis, 1 / bent)
    const angle = Math.atan2(bent, dot(a, c))
    out.push({ axis, min: -Math.min(angle + 0.15, 0.7), max: Math.max(0.6, 1.8 - angle) })
  }
  return out
}

// Radius along a stilt: a muscled root, thin shafts that flare into each joint like the end of a
// bone, and a round knob at every inner joint.
function stiltRadius(points, { root, shaft, knob, foot }) {
  const n = points.length - 1, per = 16, out = []
  const lens = points.slice(1).map((p, i) => len(sub(p, points[i])))
  for (let i = 0; i < n; i++) for (let j = 0; j < per; j++) {
    const u = j / per, L = lens[i], s = lerp(shaft[i], shaft[i + 1] ?? foot, u)
    let r = s
    if (i === 0) r = Math.max(r, root * (1 - Math.min(1, u / 0.5)) ** 1.6 + s * Math.min(1, u / 0.5))
    const dA = i ? u * L : Infinity, dB = i < n - 1 ? (1 - u) * L : Infinity, k = Math.min(dA, dB)
    // the condyle flare, then the knob itself
    r = Math.max(r, s + (knob * 0.62 - s) * Math.exp(-k / (knob * 1.6)))
    if (k < knob) r = Math.max(r, knob * Math.sqrt(Math.max(0, 1 - (k / knob) ** 2)))
    out.push(r)
  }
  out.push(foot)
  return out
}

export default defineClade({
  id: 'stiltweaver',
  name: 'Stiltweaver',
  medium: 'land',
  measure: 'height',
  size: { min: 6, max: 40, typical: TYPICAL },
  niche: 'filterer',
  temper: { bold: 0.35, calm: 0.8, curious: 0.6, social: 0.4 },
  genes: {
    'body.size': gene(0.8, 1.3, 1),
    'body.bulk': gene(0.82, 1.22, 1),
    'body.dome': gene(0.75, 1.35, 1),
    'legs.length': gene(0.8, 1.35, 1),
    'legs.thick': gene(0.75, 1.35, 1),
    'legs.splay': gene(0.7, 1.45, 1),
    'knobs.size': gene(0.7, 1.4, 1),
    'neck.length': gene(0.7, 1.6, 1),
    'neck.arch': gene(-0.5, 1, 0.2),
    'head.size': gene(0.85, 1.25, 1),
    'snout.length': gene(0.7, 1.5, 1),
    'beak.droop': gene(0.55, 1.15, 1),
    'eyes.size': gene(0.8, 1.3, 1),
    'beard.length': gene(0.45, 1.6, 1),
    'beard.count': count(5, 11, 9),
    'beard.glow': gene(0.3, 1, 0.75),
    'plumes.length': gene(0, 1.6, 1),
    'plumes.count': count(0, 5, 3),
    'toes.length': gene(0.75, 1.35, 1),
    'claws.size': gene(0.6, 1.5, 1),
    'beads.size': gene(0, 1.5, 1),
    'folds.depth': gene(0.4, 1.5, 1)
  },
  archetypes: [
    { name: 'veilstrider', size: 18, genes: {} },
    { name: 'saltmast', size: 30, axes: { robust: -0.6 },
      genes: { 'legs.length': 1.32, 'legs.thick': 0.8, 'body.size': 0.85, 'beard.length': 0.6, 'beard.count': 6, 'plumes.length': 0.4, 'knobs.size': 0.85, 'legs.splay': 1.25 } },
    { name: 'mirelamp', size: 11, axes: { robust: 0.5 },
      genes: { 'legs.length': 0.86, 'legs.thick': 1.12, 'body.bulk': 1.15, 'body.size': 1.18, 'knobs.size': 1.12, 'beard.length': 1.55, 'beard.count': 11, 'snout.length': 0.8, 'neck.length': 0.8, 'plumes.count': 1 } },
    { name: 'spirecomb', size: 26, axes: { ornate: 0.7 },
      genes: { 'legs.length': 1.25, 'legs.splay': 1.4, 'plumes.length': 1.6, 'plumes.count': 5, 'neck.length': 1.45, 'neck.arch': 0.8, 'beads.size': 1.4, 'snout.length': 1.35 } },
    { name: 'ashwader', size: 14, axes: { robust: 0.3 },
      genes: { 'knobs.size': 1.25, 'body.dome': 1.3, 'beard.glow': 1, 'folds.depth': 1.4, 'beak.droop': 0.7, 'plumes.length': 0.3, 'claws.size': 1.4 } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx
    const BS = g('body.size'), BK = g('body.bulk'), DM = g('body.dome'), FD = g('folds.depth') * (0.8 + allo.fold * 0.3)
    const LL = g('legs.length') * allo.limbLength, LT = g('legs.thick') * (allo.limb / REF.limb) ** 0.5, SP = g('legs.splay'), KN = g('knobs.size')
    const H = 1.85 * LL, rng = ctx.rng('body')
    const Z = v => v * BS * 1.2, Y = v => H + v * BS

    // ---- body: a teardrop, domed high behind the middle, narrow at the rump, tapering into the neck
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 4,
      points: [[0, Y(0.02), Z(-0.1)], [0, Y(0.12 * DM), Z(0.18)], [0, Y(0.13 * DM), Z(0.45)], [0, Y(0.08), Z(0.7)], [0, Y(0.07), Z(0.88)]],
      radius: [0.1, 0.2, 0.21, 0.16, 0.08].map(r => r * BS * BK), width: [0.92, 0.88, 0.84, 0.88, 0.95], height: [1.15, 1.32, 1.36, 1.2, 1.0]
    })
    // the dorsal dome and the keel of the chest
    b.mass({ on: spine, at: [0, Y(0.24 * DM), Z(0.32)], r: [0.15 * BS * BK, 0.16 * DM * BS, 0.3 * BS], rot: qEuler(0.15, 0, 0), blend: 0.1 * BS })
    b.mass({ on: spine, at: [0, Y(-0.06), Z(0.62)], r: [0.1 * BS * BK, 0.14 * BS, 0.16 * BS], rot: qEuler(0.4, 0, 0), blend: 0.07 * BS })
    // the belly hangs in a shallow hammock between the leg roots
    b.mass({ on: spine, at: [0, Y(-0.1), Z(0.32)], r: [0.12 * BS * BK, 0.1 * BS, 0.24 * BS], blend: 0.08 * BS })
    // a hard bony shelf over each hip
    b.pair(s => b.mass({ on: spine, shape: 'capsule', at: [s * 0.13 * BS * BK, Y(0.04), Z(-0.1)], to: [s * 0.2 * BS * BK, Y(-0.02), Z(0.06)], r: [0.03 * BS, 0.04 * BS], blend: 0.04 * BS }))

    // ---- legs: four stilts in a wide A-frame, each bent at two round knobs
    const legs = []
    b.pair((s, n) => {
      // z of the root and the foot, how far along that run each knob sits, and the root's offset from the midline
      for (const [where, zr, zf, f1, f2, xr] of [['fore', 0.72, 1.16, 0.22, 0.78, 0.2], ['hind', 0.02, -0.74, 0.43, 0.82, 0.17]]) {
        const reach = (zf - zr) * LL * lerp(0.85, 1.25, (SP - 0.7) / 0.75)
        const root = [s * xr * BS * BK, Y(-0.03), Z(zr)], fz = root[2] + reach
        const foot = [s * (0.58 + 0.25 * (SP - 1)) * LL, 0.035 * LT, fz]
        const k1 = [lerp(root[0], foot[0], 0.42) + s * 0.03, 0.73 * H, lerp(root[2], fz, f1)]
        const k2 = [lerp(root[0], foot[0], 0.86), 0.35 * H, lerp(root[2], fz, f2)]
        const pts = [root, k1, k2, foot]
        const knobR = 0.082 * KN * LT ** 0.5, shaft = [0.03, 0.026, 0.023].map(r => r * LT)
        const leg = b.chain({
          name: where + n, role: 'leg', on: spine, at: where === 'fore' ? 0.78 : 0.12, points: pts, build: 'sweep',
          radius: stiltRadius(pts, { root: 0.05 * LT, shaft, knob: knobR, foot: 0.026 * LT }), blend: 0.04,
          limits: legLimits(pts), order: where === 'fore' ? 0 : 1, style: { sides: 12 }
        })
        legs.push({ leg, pts, s, where, knobR })
        // the thigh: a long muscled cone that grows out of the body and thins into the stilt
        const d1 = norm(sub(k1, root)), l1 = len(sub(k1, root))
        b.mass({ on: spine, shape: 'capsule', at: mad(root, d1, -0.06 * BS), to: mad(root, d1, l1 * 0.42), r: [0.085 * LT * BS ** 0.5, 0.034 * LT], blend: 0.05 * BS })
        b.mass({ on: spine, shape: 'capsule', at: mad(mad(root, d1, l1 * 0.05), [s, 0, 0], 0.02), to: mad(root, d1, l1 * 0.3), r: [0.06 * LT * BS ** 0.5, 0.03 * LT], blend: 0.03 * BS })
        for (let i = 0; i < 2; i++) {
          const c = mad(root, d1, 0.02 + i * 0.05)
          fold(b, spine, [spine], [mad(c, [0, 0, 1], 0.07), mad(c, [0, -1, 0], 0.07), mad(c, [0, 0, -1], 0.07)], [s, -0.5, 0], { width: 0.016 * BS, depth: 0.008 * BS * FD })
        }
        footOf(b, leg, pts, s, LT, g('toes.length'), g('claws.size'), where)
      }
    })

    // ---- neck: thin, leaving the top of the chest and reaching forward
    const NL = g('neck.length') * allo.neck / REF.neck, ARC = g('neck.arch')
    const n0 = [0, Y(0.08), Z(0.86)], n2 = [0, Y(0.16 + 0.1 * ARC * NL), Z(0.86) + 0.36 * NL]
    const neck = b.chain({
      name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [n0, [0, lerp(n0[1], n2[1], 0.5) + 0.05 * (ARC + 0.3), lerp(n0[2], n2[2], 0.5)], n2],
      radius: [0.075 * BS, 0.042, 0.034], height: [1.2, 1.15, 1.1], blend: 0.06 * BS, limits: [{ max: 0.5, twist: 0.2 }]
    })

    // ---- head: a small skull with a hard brow, the spear beak turned down
    const HL = 0.26 * g('head.size') * Math.sqrt(allo.head / REF.head), BL = g('snout.length'), DR = g('beak.droop')
    const fr = headFrame(neck, { at: 1, length: HL, pitch: 0.25 })
    const P = fr.P, V = fr.V
    const head = b.chain({
      name: 'head', role: 'head', on: neck, at: 1, joints: 2, points: [P(0, 0.02, 0.05), P(0, 0.1, 0.42), P(0, 0.08, 0.72), P(0, 0.04, 0.98)],
      radius: [0.2 * HL, 0.29 * HL, 0.22 * HL, 0.13 * HL], width: [1.0, 1.05, 0.95, 0.8], height: [1.1, 1.0, 1.1, 1.2], square: 0.35, blend: 0.05 * HL, limits: [{ max: 0.5, twist: 0.3 }]
    })
    // occiput and the sharp brow ridge
    b.mass({ on: head, at: P(0, 0.2, 0.28), r: [0.22 * HL, 0.17 * HL, 0.26 * HL], blend: 0.05 * HL })
    // the bridge of the face runs on into the culmen of the beak
    b.mass({ on: head, shape: 'capsule', at: P(0, 0.3, 0.45), to: P(0, 0.2, 0.95), r: [0.1 * HL, 0.09 * HL], blend: 0.05 * HL })
    b.pair(s => b.mass({ on: head, shape: 'capsule', at: P(s * 0.14, 0.3, 0.7), to: P(s * 0.33, 0.24, 0.46), r: [0.07 * HL, 0.05 * HL], blend: 0.03 * HL }))
    const eyeR = 0.062 * g('eyes.size') * (allo.eye / REF.eye) ** 0.3 * HL
    const eyes = b.pair((s, n) => { const gz = V(s * 0.8, -0.1, 0.58); return eyeOf(b, head, s, n, mad(P(s * 0.27, 0.14, 0.56), gz, -0.25 * eyeR), gz, eyeR, { cover: 0.3, tilt: -0.04, arch: 0.6 }) })
    // the beak: a long spear hanging from the face, upper and lower halves
    const drop = 1.32 * DR, bd = norm(V(0, -Math.sin(drop), Math.cos(drop))), broot = P(0, 0.06, 1.0)
    // upper and lower halves of keratin, each dressed with a band of skin at the root
    b.part('horn', { on: head, at: broot, dir: bd, bend: V(0, 0, -1), length: 1.55 * HL * BL, radius: 0.105 * HL, flat: 0.62, keel: 0.35, curve: 0.08, thin: 0.15, base: 0.08, ridge: 0.03, ridges: 9,
      sides: 10, rings: 12, collar: false })
    b.mass({ on: head, at: mad(broot, bd, 0.04 * HL), r: [0.1 * HL, 0.12 * HL, 0.14 * HL], rot: qLook(bd), blend: 0.05 * HL })
    const jroot = mad(P(0, -0.06, 0.9), bd, 0.04 * HL), open = 0.08
    const jdir = norm(add(scale(bd, Math.cos(open)), scale(norm(cross([1, 0, 0], bd)), -Math.sin(open))))
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.7, build: 'bones', points: [jroot, mad(jroot, jdir, 1.3 * HL * BL)],
      style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.45 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.part('horn', { on: head, at: mad(jroot, jdir, -0.02 * HL), dir: jdir, bend: V(0, 0, -1), length: 1.32 * HL * BL, radius: 0.075 * HL, flat: 0.62, curve: 0.04, thin: 0.15, base: 0.05,
      sides: 8, rings: 10, joint: jaw.base, collar: false })

    // crown plumes: hair-fine filaments sweeping up and back
    const PL = g('plumes.length') * allo.ornament, PC = g('plumes.count')
    if (PL > 0.08) for (let i = 0; i < PC; i++) {
      const f = PC > 1 ? i / (PC - 1) - 0.5 : 0, root = P(f * 0.16, 0.36, 0.3 - Math.abs(f) * 0.1), L = 0.44 * PL * (1 - Math.abs(f) * 0.4)
      const up = V(f * 0.5, 1, -0.45), back = V(f * 0.7, 0.05, -1)
      const pts = [root, mad(root, up, L * 0.3), mad(mad(root, up, L * 0.45), back, L * 0.35), mad(mad(root, up, L * 0.42), back, L * 0.8)]
      b.chain({ name: `plume${i}`, role: 'antenna', on: head, at: 0.3, joints: 2, points: pts, radius: [0.0026, 0.002, 0.0015, 0.0007], build: 'sweep', blend: 0.01, style: { sides: 4, ignoreSize: true, slot: 'membrane' }, limits: [{ max: 0.5 }] })
    }

    // ---- the veil: glowing silk threads hanging from the throat, dotted with lit droplets
    const BRL = g('beard.length'), BC = g('beard.count'), beard = [], drops = []
    const top = mad(P(0, -0.26, 0.66), bd, 0.25 * HL)
    for (let i = 0; i < BC; i++) {
      const f = BC > 1 ? i / (BC - 1) - 0.5 : 0, r = rng.fork('thread' + i)
      const L = 1.1 * BRL * (0.65 + 0.35 * Math.cos(f * Math.PI)) * (0.85 + r.next() * 0.3)
      const root = add(top, [f * 0.07, r.range(-0.02, 0.02), r.range(-0.025, 0.025)])
      const pts = [root]
      for (let k = 1; k <= 4; k++) {
        const q = k / 4, wob = Math.sin(q * 6 + r.next() * 6) * 0.035 * q
        pts.push([root[0] + f * 0.3 * q ** 1.3 + wob, root[1] - L * q, root[2] + 0.05 * q + Math.cos(q * 5 + i * 1.7) * 0.03 * q])
      }
      const c = b.chain({ name: `thread${i}`, role: 'tentacle', on: head, at: 0.75, joints: 2, points: pts, radius: [0.004, 0.0032, 0.0028, 0.0024, 0.0015], build: 'sweep', blend: 0.01,
        style: { sides: 4, ignoreSize: true, slot: 'membrane', spring: { hz: 0.45, zeta: 0.35, sag: 0 } }, limits: [{ max: 0.6 }] })
      beard.push(c)
      // loose hairs that hang with this thread, and the lit droplets strung along it
      for (let k = 0; k < 3; k++) {
        const t = r.range(0.02, 0.45), p = c.point(t), l = L * r.range(0.35, 0.7)
        b.part('spine', { on: c, at: add(p, [r.range(-0.012, 0.012), 0, r.range(-0.012, 0.012)]), dir: norm([r.range(-0.12, 0.12), -1, r.range(-0.1, 0.1)]), bend: [r.range(-1, 1), 0, r.range(-1, 1)], length: l, radius: 0.0022,
          curve: r.range(0.1, 0.5), twist: r.range(-1, 1), flat: 1, keel: 0, thin: 0, base: 0, sides: 3, rings: 6, slot: 'membrane', collar: false })
      }
      const nd = 2 + r.int(0, 2)
      for (let k = 0; k < nd; k++) {
        const t = clamp(0.25 + (k + r.next() * 0.8) / nd * 0.72), p = c.point(t), R = r.range(0.007, 0.012)
        drops.push(b.part('horn', { on: c, at: mad(p, [0, 1, 0], R * 0.6), dir: [0, -1, 0], length: R * 2.2, radius: R, blunt: 0.6, thin: -0.4, base: 0, sides: 7, rings: 4, slot: 'gel', collar: false, droplet: true }))
      }
    }

    // ---- the dorsal bead row
    const BD = g('beads.size')
    if (BD > 0.1) for (let i = 0; i < 14; i++) {
      const z = Z(lerp(0.0, 0.78, i / 13)), y = skinHit(b, [spine], [0, Y(0), z], [0, 1, 0], 1)
      const r = 0.02 * BD * BS * (1 - Math.abs(i / 13 - 0.4) * 0.6)
      b.mass({ on: spine, at: mad(y, [0, 1, 0], r * 0.2), r: [r, r * 0.7, r * 1.2], blend: r * 0.5 })
    }
    // stretched skin: shallow ribs of folds on the flanks
    b.pair(s => {
      for (let i = 0; i < 4; i++) {
        const z = Z(0.1 + i * 0.15)
        fold(b, spine, [spine], [[0, Y(0.2), z], [0, Y(0.02), z + 0.02], [0, Y(-0.14), z + 0.05]], [s, 0, 0], { width: 0.025 * BS, depth: 0.01 * BS * FD })
      }
    })

    b.focus(P(0, 0, 0.6), 0.9 * HL, 3)
    b.focus([0, Y(0.08), Z(0.4)], 0.5 * BS, 1.4)
    b.socket('mouth', { on: head, at: mad(broot, bd, 1.3 * HL * BL), t: 1, dir: bd })
    b.socket('eyes', { on: head, at: mix(eyes[0].at, eyes[1].at, 0.5), dir: fr.F })
    b.socket('lure', { on: beard[Math.floor(beard.length / 2)], t: 0.8, dir: [0, -1, 0] })
    b.socket('saddle', { on: spine, at: skinHit(b, [spine], [0, Y(0), Z(0.35)], [0, 1, 0], 1), t: 0.5, dir: [0, 1, 0] })
    b.info.signature = { action: 'feed', glow: drops, socket: 'lure', threads: beard.map(c => c.id) }
    b.info.gait = { style: 'cursorial' }
    b.drive('pulse', { parts: drops, rate: 0.3, depth: 0.5 })
  },

  skin(g, ctx) {
    const S = SKINS[ctx.genome.archetype] ?? SKINS.veilstrider, k = g('beard.glow')
    const dim = (h, f) => '#' + [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => Math.round(v * f).toString(16).padStart(2, '0')).join('')
    return { covering: 'hide', pattern: S.pattern, palette: { ...S.palette, glow: dim(S.glow, 0.5 + 0.5 * k), accent: dim(S.glow, 0.5 + 0.5 * k) } }
  }
})

// Painted schemes per archetype. The veilstrider matches the reference painting.
const SKINS = {
  veilstrider: { glow: 0xd8561c, pattern: 'none',
    palette: { dorsal: '#2e251f', flank: '#45392f', ventral: '#5a4e44', limb: '#7a6b5c', extremity: '#4e4238', socket: '#3c3129', hard: '#4a3f37', hardTip: '#6a5c50', inner: '#8a4a3a', membrane: '#e8c48a', callus: '#8a7b6c', iris: '#b86a22', sclera: '#2a221c', dust: '#5e554c', mark: '#3a2f28', mark2: '#a08a70' } },
  saltmast: { glow: 0x2a9a8a, pattern: { kind: 'speckle', coverage: 0.3, size: 0.6, color: 'mark' },
    palette: { socket: '#8a8276', dorsal: '#a39a8e', flank: '#b4aca0', ventral: '#c8c0b4', limb: '#a8a094', extremity: '#7a7268', hard: '#5c544a', hardTip: '#8a8276', inner: '#9a6458', membrane: '#cfe0d8', callus: '#cac2b6', iris: '#3a7a76', sclera: '#4a443e', dust: '#8a8278', mark: '#827a70', mark2: '#c4bcb0' } },
  mirelamp: { glow: 0x6a9a1a, pattern: { kind: 'marbling', coverage: 0.35, size: 0.8, color: 'mark' },
    palette: { socket: '#2a2a22', dorsal: '#33342a', flank: '#434536', ventral: '#57594a', limb: '#4d4f40', extremity: '#2e3027', hard: '#2a2b22', hardTip: '#55574a', inner: '#7a4a36', membrane: '#c8d090', callus: '#666a56', iris: '#a88a2a', sclera: '#22241c', dust: '#45473a', mark: '#25271f', mark2: '#5c5e4c' } },
  spirecomb: { glow: 0x6a48b8, pattern: { kind: 'speckle', coverage: 0.35, size: 0.5, color: 'mark2' },
    palette: { socket: '#2e2a30', dorsal: '#37323a', flank: '#48424b', ventral: '#5c5660', limb: '#5a545c', extremity: '#35303a', hard: '#2c282e', hardTip: '#5c5660', inner: '#7a4452', membrane: '#c4b8d4', callus: '#746e78', iris: '#c89a3a', sclera: '#26222a', dust: '#4e4a52', mark: '#2c2830', mark2: '#7a7480' } },
  ashwader: { glow: 0xd8400c, pattern: { kind: 'reticulated', coverage: 0.3, size: 0.5, color: 'mark', invert: true },
    palette: { socket: '#221e1c', dorsal: '#2c2826', flank: '#3a3532', ventral: '#504a46', limb: '#3e3936', extremity: '#252120', hard: '#1e1a18', hardTip: '#4a423c', inner: '#7a3226', membrane: '#d8a070', callus: '#5a544e', iris: '#e0782a', sclera: '#1e1a18', dust: '#3e3a36', mark: '#6a3420', mark2: '#4a4440' } }
}

// A wide anchor of a foot: four long toes in a star, three forward and out, one turned back and in.
function footOf(b, leg, pts, s, LT, TL, CL, where) {
  const tip = pts[pts.length - 1], fwd = norm([tip[0] - pts[2][0], 0, tip[2] - pts[2][2]]), lat = norm(cross([0, 1, 0], fwd))
  const out = dot(lat, [s, 0, 0]) >= 0 ? lat : scale(lat, -1), r = 0.03 * LT, L = 0.24 * TL
  b.mass({ on: leg, at: [tip[0], r * 1.1, tip[2]], r: [r * 1.5, r * 1.2, r * 1.5], blend: r * 0.5 })
  const dirs = [[-0.55, L], [0.05, L * 1.08], [0.65, L * 0.95], [Math.PI * 0.92, L * 0.62]]
  for (const [a, l] of dirs) {
    const d = norm(add(scale(fwd, Math.cos(a)), scale(out, Math.sin(a) * (a > 2 ? -0.6 : 1))))
    const root = [tip[0], r * 0.9, tip[2]]
    b.part('horn', { on: leg, at: mad(root, d, r * 0.4), dir: norm(add(d, [0, -0.08, 0])), bend: [0, -1, 0], length: l, radius: r * 0.55, curve: 0.25, curl: 0.8, blunt: 0.3, base: 0.15, thin: -0.2,
      ridge: 0.25, ridges: 3, sides: 7, rings: 8, slot: 'flesh', joint: leg.tip, collar: false })
    const end = mad(mad(root, d, l * 0.98), [0, -1, 0], l * 0.06)
    b.part('claw', { on: leg, at: end, dir: norm(add(d, [0, -0.35, 0])), bend: [0, -1, 0], length: 0.065 * CL * (a > 2 ? 0.7 : 1), radius: r * 0.32, curve: 0.9, joint: leg.tip, collar: false, rings: 5, sides: 6 })
  }
  b.foot(leg, { radius: tip[1], kind: 'claw', toes: 4 })
  void where
}
