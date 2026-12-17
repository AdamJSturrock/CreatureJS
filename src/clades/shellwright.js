// Shellwright: a jewelled carapace slung low between high arched legs, one claw far bigger
// than the other, a cluster of glossy eyes under the head shield and wing cases parted over
// veined wings. Built in units of carapace length (1 = head shield tip to the end of the cases).
import { defineClade, gene, count, choice } from '../genome/genome.js'
import { add, sub, scale, mad, norm, cross, dot, len, mix, lerp, clamp, perp, qLook, qEuler } from '../core/math.js'

const D = Math.PI / 180

// Hinge limits from the bind pose: each joint folds the way it is already bent.
function hinges(points, root = { max: 0.55, twist: 0.25 }) {
  const out = [root]
  for (let i = 1; i < points.length - 1; i++) {
    const a = norm(sub(points[i], points[i - 1])), c = norm(sub(points[i + 1], points[i]))
    let axis = cross(a, c), bent = len(axis)
    if (bent < 0.05) { axis = [1, 0, 0]; bent = 0 } else axis = scale(axis, 1 / bent)
    const angle = Math.atan2(bent, dot(a, c))
    out.push({ axis, min: -Math.min(angle + 0.2, 1.1), max: Math.max(0.5, Math.min(1.4, Math.PI - 0.5 - angle)) })
  }
  return out
}

// A list of radii, `per` samples per span, from a function of (span, f along it).
function profile(spans, per, fn) {
  const out = []
  for (let i = 0; i < spans; i++) for (let k = 0; k < per; k++) out.push(fn(i, k / per))
  out.push(fn(spans - 1, 1))
  return out
}

// Skins per archetype. The jewelback matches the reference painting: olive and bronze chitin
// that the material turns iridescent, amber wings, glossy black eyes.
const LOOKS = {
  jewelback: { scheme: 'oilslick', patterns: 'none',
    palette: { dorsal: 0x34401e, flank: 0x4a3c22, ventral: 0x8a7c66, limb: 0x30241a, extremity: 0x160d08, mark: 0x222a12, mark2: 0x8a6a3a,
      accent: 0xc2452a, hard: 0x2c2016, hardTip: 0x140c08, membrane: 0xa8622a } },
  saltstilt: { scheme: 'bone', patterns: [{ kind: 'speckle', coverage: 0.3 }],
    palette: { dorsal: 0xb4aa94, flank: 0x9c907a, ventral: 0xd2c8b4, limb: 0x6a5e4c, extremity: 0x2a221a, hard: 0x5a4e3e, hardTip: 0x1e1812, membrane: 0xc89858 } },
  cindercrab: { scheme: 'volcanic', patterns: [{ kind: 'reticulated', size: 0.7, coverage: 0.4 }], palette: { hard: 0x1a1410, hardTip: 0x0c0806 } },
  stingwright: { scheme: 'warning', patterns: [{ kind: 'saddle', coverage: 0.5 }], palette: { hard: 0x161420, hardTip: 0xc89a2a } },
  plumehorn: { scheme: 'dusk', patterns: [{ kind: 'marbling', coverage: 0.4 }], palette: { hard: 0x2a2030, hardTip: 0x100c12, membrane: 0x8a4a6a } }
}

export default defineClade({
  id: 'shellwright', name: 'Shellwright', medium: 'land', measure: 'span',
  size: { min: 0.03, max: 2.5, typical: 0.9 },
  genes: {
    'body.bulk': gene(0.82, 1.25, 1),
    'body.length': gene(0.85, 1.2, 1),
    'body.height': gene(0.75, 1.2, 1, { label: 'Body height', axes: { robust: -0.3 } }),
    'shell.dome': gene(0.7, 1.35, 1, { axes: { robust: 0.4 } }),
    'shell.facets': gene(0, 1, 0.6, { axes: { ornate: 0.7 } }),
    'shell.rim': gene(0.6, 1.4, 1, { axes: { robust: 0.3 } }),
    'legs.count': count(3, 4, 4, 'Leg pairs'),
    'legs.length': gene(0.78, 1.35, 1),
    'legs.arch': gene(0.6, 1.45, 1, { label: 'Knee height', axes: { robust: -0.4 } }),
    'legs.thick': gene(0.75, 1.35, 1, { axes: { robust: 0.8 } }),
    'legs.splay': gene(0.75, 1.3, 1),
    'spines.count': count(0, 7, 4),
    'spines.length': gene(0.5, 1.6, 1),
    'claw.size': gene(0.55, 1.55, 1, { axes: { robust: 0.5, ornate: 0.3 } }),
    'claw.minor': gene(0.25, 0.65, 0.4, { label: 'Small claw' }),
    'claw.side': choice(['left', 'right'], 'Big claw side'),
    'claw.gape': gene(0.05, 0.6, 0.25),
    'head.size': gene(0.8, 1.25, 1),
    'eyes.size': gene(0.7, 1.45, 1),
    'eyes.count': count(4, 8, 6),
    'fangs.length': gene(0.5, 1.6, 1),
    'palps.length': gene(0.4, 1.5, 1),
    'wings.size': gene(0.6, 1.45, 1),
    'cases.gap': gene(0, 1, 0.55, { label: 'Wing case parting', axes: { ornate: 0.4 } }),
    'horns.size': gene(0, 1, 0.1, { label: 'Shield horn' }),
    'sting.length': gene(0, 1, 0, { label: 'Sting' }),
    'antennae.length': gene(0, 1, 0)
  },
  archetypes: [
    { name: 'jewelback', size: 0.9, genes: {} },
    { name: 'saltstilt', size: 1.1, genes: { 'legs.length': 1.3, 'legs.arch': 1.35, 'legs.thick': 0.8, 'body.bulk': 0.86, 'shell.dome': 0.8, 'claw.size': 0.7, 'body.height': 1.18, 'spines.count': 2, 'cases.gap': 0.2, 'wings.size': 1.2 } },
    { name: 'cindercrab', size: 1.6, genes: { 'legs.count': 3, 'legs.length': 0.82, 'legs.arch': 0.7, 'legs.thick': 1.3, 'body.bulk': 1.22, 'shell.dome': 1.3, 'shell.rim': 1.35, 'claw.size': 1.5, 'body.height': 0.8, 'spines.count': 6, 'spines.length': 1.4, 'cases.gap': 0.05, 'wings.size': 0.65, 'eyes.size': 0.75 } },
    { name: 'stingwright', size: 0.4, genes: { 'legs.count': 3, 'sting.length': 0.9, 'claw.size': 0.85, 'claw.minor': 0.55, 'shell.facets': 0.9, 'cases.gap': 0.85, 'eyes.size': 1.3 } },
    { name: 'plumehorn', size: 0.6, genes: { 'horns.size': 0.9, 'antennae.length': 0.85, 'claw.size': 1.0, 'legs.arch': 1.15, 'shell.facets': 0.3, 'cases.gap': 0.7, 'wings.size': 1.3 } }
  ],
  temper: { bold: 0.55, calm: 0.45, curious: 0.5, social: 0.3 },

  grow(b, g, ctx) {
    const { allo } = ctx
    const Lc = g('body.length'), W = 1.12 * g('body.bulk') * Math.sqrt(allo.bulk ?? 1), dome = g('shell.dome'), rim = g('shell.rim')
    const legL = g('legs.length') * (allo.limbLength ?? 1) * (1 - (allo.young ?? 0) * 0.15), arch = g('legs.arch')
    const thick = g('legs.thick') * (allo.limb ?? 1)
    const y0 = 0.62 * g('body.height') * (0.8 + 0.2 * legL)
    const big = g('claw.side') === 'left' ? 1 : -1
    const Z = z => z * Lc

    // ---- trunk: soft underbody on the spine, prosoma in front, abdomen behind
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 4,
      points: [[0, y0 + 0.02, Z(-0.42)], [0, y0 + 0.04, Z(-0.15)], [0, y0 + 0.03, Z(0.12)], [0, y0, Z(0.34)]],
      radius: [0.12, 0.16, 0.16, 0.13].map(r => r * W), width: [1.6, 1.7, 1.6, 1.45], height: [0.95, 0.9, 0.85, 0.85], square: 0.2, blend: 0.05
    })
    // abdomen: a heavy soft sac under the cases, and the sternum where the legs meet
    const abY = y0 - 0.03, abR = [0.33 * W, 0.17 * Math.sqrt(W * dome), Z(0.34)]
    b.mass({ on: spine, at: [0, abY, Z(-0.2)], r: abR, rot: qEuler(-0.1, 0, 0), blend: 0.06 })
    b.mass({ on: spine, at: [0, y0 - 0.07, Z(0.14)], r: [0.25 * W, 0.1, Z(0.2)], blend: 0.05 })
    // folds across the belly between soft segments
    for (let i = 0; i < 5; i++) {
      const z = Z(-0.02 - i * 0.085), f = (z - Z(-0.2)) / abR[2], yb = abY - abR[1] * Math.sqrt(Math.max(0, 1 - f * f))
      b.mass({ on: spine, shape: 'crease', at: [0.3 * W, yb + abR[1] * 0.55, z], to: [0, yb - 0.004, z - 0.01], r: 0.02, depth: 0.012 })
      b.mass({ on: spine, shape: 'crease', at: [-0.3 * W, yb + abR[1] * 0.55, z], to: [0, yb - 0.004, z - 0.01], r: 0.02, depth: 0.012 })
    }

    // ---- head: a short block under the shield, carries eyes and fangs
    const H = g('head.size') * (allo.head ?? 1) ** 0.5
    const face = Z(0.44) + 0.08 * H
    const head = b.chain({
      name: 'head', role: 'head', on: spine, at: 1,
      points: [[0, y0 + 0.01, Z(0.28)], [0, y0 - 0.03, face - 0.09 * H]],
      radius: [0.14 * W, 0.1 * H], width: [1.45, 1.4], height: [0.8, 0.85], square: 0.35, blend: 0.05,
      limits: [{ max: 0.12, twist: 0.08 }, { max: 0.12 }]
    })

    // ---- carapace: head shield and two wing cases, each its own plate with a crisp seam
    const sh = 0.19 * dome
    const shield = b.chain({
      name: 'shield', role: 'shell', on: head, at: 0,
      points: [[0, y0 + 0.08 + sh, Z(-0.02)], [0, y0 + 0.05 + sh * 0.85, Z(0.22)], [0, y0 + 0.01 + sh * 0.3, face + 0.04]],
      joints: 1, radius: [0.3 * W, 0.3 * W, 0.1], width: [1.15 * rim, 1.15 * rim, 1.1], height: [0.3, 0.33, 0.45], square: 0.55, blend: 0.012,
      up: [0, 1, 0.2], limits: [{ max: 0.05 }]
    })
    // keel ridge, pointed brow and the shelf that shades the eyes
    b.mass({ on: shield, shape: 'capsule', at: [0, y0 + 0.08 + sh * 1.05 + 0.07, Z(0.0)], to: [0, y0 + 0.02 + sh * 0.45 + 0.04, face + 0.02], r: [0.03, 0.022], blend: 0.03 })
    b.mass({ on: shield, shape: 'capsule', at: [0, y0 + 0.03 + sh * 0.45, face - 0.02], to: [0, y0 - 0.02 + sh * 0.2, face + 0.08], r: [0.04, 0.012], blend: 0.025 })
    b.pair(s => b.mass({ on: shield, shape: 'capsule', at: [s * 0.05, y0 + 0.01 + sh * 0.3, face + 0.01], to: [s * 0.24 * W, y0 + 0.02 + sh * 0.45, face - 0.13], r: [0.035, 0.03], blend: 0.03 }))

    const gap = g('cases.gap')
    const cases = b.pair((s, n) => {
      const x0 = 0.03 + 0.06 * gap, x1 = 0.06 + 0.14 * gap
      const pts = [[s * (x0 + 0.17 * W), y0 + 0.11 + sh * 1.08, Z(0.02)], [s * (x0 + 0.21 * W), y0 + 0.12 + sh * 1.12, Z(-0.26)], [s * (x1 + 0.13 * W), y0 + 0.06 + sh * 0.75, Z(-0.56)]]
      return b.chain({
        name: 'case' + n, role: 'shell', on: spine, at: 0.75, joints: 1, points: pts,
        radius: [0.18 * W, 0.21 * W, 0.12 * W], width: [1.12 * rim, 1.18 * rim, 1.1], height: [0.32, 0.32, 0.38], square: 0.5, blend: 0.01,
        up: [s * (0.3 + gap * 0.25), 1, 0], limits: [{ axis: [0, 0, 1], min: s > 0 ? -0.05 : -1.2, max: s > 0 ? 1.2 : 0.05 }]
      })
    })
    cases.forEach((c, i) => {
      const s = i ? -1 : 1
      // raised seam along the inner edge, and a shoulder boss at the front corner
      b.mass({ on: c, shape: 'capsule', at: c.skin(0.04, -s * 1.2), to: c.skin(0.95, -s * 1.1), r: [0.016, 0.01], blend: 0.012 })
      b.mass({ on: c, at: c.skin(0.12, s * 0.5), r: [0.06 * W, 0.035, 0.07], blend: 0.03 })
    })

    // keels: raised ribs along each case and across the shield, so the plates read as hard sculpted chitin
    const nk = Math.round(1 + g('shell.facets') * 1.6)
    cases.forEach((c, i) => {
      const s = i ? -1 : 1
      for (let k = 0; k < nk; k++) {
        const th = s * lerp(0.15, 0.95, nk > 1 ? k / (nk - 1) : 0)
        b.mass({ on: c, shape: 'capsule', at: c.skin(0.06 + k * 0.05, th, 0.92), to: c.skin(0.88 - k * 0.08, th * 0.9, 0.92), r: [0.03 - k * 0.006, 0.016], blend: 0.02 })
      }
    })
    b.pair(s => b.mass({ on: shield, shape: 'capsule', at: shield.skin(0.1, s * 0.55, 0.92), to: shield.skin(0.82, s * 0.95, 0.9), r: [0.028, 0.016], blend: 0.02 }))

    // ---- legs: high arched sweeps with swollen joints and spined convex edges
    const pairs = g('legs.count'), splay = g('legs.splay')
    const yaws = pairs === 4 ? [1.0, 0.38, -0.3, -0.98] : [0.82, 0, -0.8]
    const zRoot = pairs === 4 ? [0.27, 0.13, -0.01, -0.15] : [0.25, 0.08, -0.1]
    const nSp = g('spines.count'), spL = g('spines.length') * (allo.ornament ?? 1)
    const rf = 0.048 * thick
    for (let p = 0; p < pairs; p++) b.pair((s, n) => {
      const yaw = yaws[p], out = [s * Math.cos(yaw), 0, Math.sin(yaw)]
      const reach = legL * (p === 0 ? 1.05 : p === pairs - 1 ? 1.08 : 1)
      const root = [s * 0.24 * W, y0 - 0.04, Z(zRoot[p])]
      const at = (r, y) => [root[0] + out[0] * r, y, root[2] + out[2] * r]
      const r1 = 0.12 * W, r2 = r1 + 0.22 * legL * splay, r3 = r2 + 0.3 * reach * splay, r4 = r3 + 0.1 * reach
      const kneeY = y0 + 0.56 * arch * legL, lowY = 0.3 * legL + 0.02
      const joints = [root, at(r1, y0 + 0.03), at(r2, kneeY), at(r3, lowY), at(r4, 0.012)]
      // mid points bow the femur up and out, the shin out, and hook the tarsus in
      const pts = [joints[0], at(r1 * 0.55, y0 + 0.005), joints[1], at(lerp(r1, r2, 0.5) - 0.03, lerp(y0 + 0.03, kneeY, 0.55) + 0.025), joints[2],
        at(lerp(r2, r3, 0.4) + 0.085 * legL, lerp(kneeY, lowY, 0.42)), joints[3], at(lerp(r3, r4, 0.5) + 0.005, lerp(lowY, 0.012, 0.5)), joints[4]]
      const radius = profile(4, 3, (i, f) => [
        lerp(rf * 1.4, rf * 1.12, f),
        lerp(rf * 0.78, rf * 1.35, f ** 1.6),
        f < 0.1 ? rf * 1.7 : lerp(rf * 1.1, rf * 0.74, f),
        lerp(rf * 0.66, rf * 0.1, f ** 0.85)
      ][i])
      const leg = b.chain({
        name: 'leg' + (p + 1) + n, role: 'leg', order: p, on: spine, at: clamp(0.5 + zRoot[p] * 0.6), points: pts,
        joints: 4, radius, width: 0.8, height: 1.35, build: 'sweep', blend: 0.02, limits: hinges(joints), style: { sides: 7, kit: 'arched' }
      })
      b.foot(leg, { radius: 0.012, kind: 'point' })
      // coxa: a fleshy socket where the leg leaves the body
      b.mass({ on: spine, at: mix(root, joints[1], 0.5), r: [0.08 * thick, 0.065 * thick, 0.08 * thick], rot: qLook(norm(sub(joints[1], root))), blend: 0.04 })
      // thorn on the crown of the knee, spines down the convex edge of the shin
      b.part('spike', { on: leg, t: 0.51, theta: 0, length: 0.1 * spL, radius: 0.024 * thick, lean: 0.35, curve: 0.35, sides: 7 })
      for (let k = 0; k < nSp; k++) {
        const t = 0.55 + (k + 0.5) / nSp * 0.25
        b.part('spike', { on: leg, t, theta: k % 2 ? 0.45 : -0.45, length: 0.065 * spL * (1 - k / nSp * 0.45), radius: 0.011 * thick, lean: 1, curve: 0.35, sides: 5 })
      }
      for (let k = 0; k < Math.ceil(nSp / 2); k++) b.part('spike', { on: leg, t: 0.34 + k / Math.max(1, nSp / 2) * 0.13, theta: 0, length: 0.032 * spL, radius: 0.008 * thick, lean: 0.9, curve: 0.2, sides: 5 })
    })

    // ---- claws: one crusher, one slender picker
    const chela = (s, n, k) => {
      const R = 0.135 * k * Math.sqrt(W)
      const root = [s * 0.18 * W, y0 - 0.07, Z(0.3)]
      const elbow = [s * (0.28 + 0.28 * k), y0 + 0.03 + 0.04 * k, Z(0.32) + 0.06 * k]
      const wrist = [s * (0.32 + 0.34 * k), y0 - 0.08 - 0.06 * k, face - 0.02 + 0.06 * k]
      const hand = [s * (0.22 + 0.22 * k), Math.max(0.17 * k + 0.05, y0 - 0.2 - 0.22 * k), face + 0.06 + 0.26 * k]
      const pts = [root, elbow, wrist, hand]
      const arm = b.chain({
        name: 'claw' + n, role: 'arm', order: 9, on: spine, at: 0.95, points: pts,
        radius: [0.34 * R, 0.42 * R, 0.55 * R, 0.85 * R], width: [1, 0.9, 0.95, 0.72], height: [1.1, 1.2, 1.25, 1.45], square: 0.3, blend: 0.03,
        limits: hinges(pts, { max: 0.6, twist: 0.3 })
      })
      // the palm: deep and flattened, swelling towards the fingers
      const palmDir = norm(sub(hand, wrist)), palmUp = perp([0, 1, 0], palmDir), palmIn = norm(cross(palmDir, palmUp))
      const pl = len(sub(hand, wrist))
      b.mass({ on: arm, shape: 'box', at: mix(wrist, hand, 0.6), r: [0.72 * R, 1.45 * R, pl * 0.66], round: 0.6 * R, rot: qLook(palmDir, palmUp), blend: 0.05 * k })
      b.mass({ on: arm, shape: 'capsule', at: mad(mix(wrist, hand, 0.2), palmUp, 1.05 * R), to: mad(hand, palmUp, 1.2 * R), r: [0.16 * R, 0.22 * R], blend: 0.035 * k })
      b.mass({ on: arm, shape: 'capsule', at: mad(mad(mix(wrist, hand, 0.15), palmUp, 0.2 * R), palmIn, -s * 0.6 * R), to: mad(mad(hand, palmUp, 0.3 * R), palmIn, -s * 0.62 * R), r: [0.1 * R, 0.14 * R], blend: 0.03 * k })
      // fingers: the fixed one from the bottom of the palm, the movable dactyl above it
      const gape = g('claw.gape') * 0.55, fl = 1.15 * pl
      const fixBase = mad(mad(hand, palmUp, -0.65 * R), palmDir, 0.02), inward = scale(palmIn, s)
      const fd = norm(add(add(palmDir, scale(palmUp, -0.12)), scale(inward, 0.3)))
      const fixed = b.chain({
        name: 'finger' + n, role: 'digit', on: arm, at: 1, joints: 1,
        points: [fixBase, mad(mad(fixBase, fd, fl * 0.55), palmUp, -0.02 * k), mad(mad(fixBase, fd, fl), add(palmUp, scale(inward, 0.6)), 0.06 * k)],
        radius: [0.5 * R, 0.33 * R, 0.08 * R], width: 0.7, height: 1.25, square: 0.25, blend: 0.035 * k, limits: [{ max: 0.02 }]
      })
      const dBase = mad(mad(hand, palmUp, 0.5 * R), palmDir, -0.01)
      const dDir = norm(add(add(scale(palmDir, Math.cos(gape)), scale(palmUp, Math.sin(gape))), scale(inward, 0.32)))
      const dactyl = b.chain({
        name: 'pincer' + n, role: 'digit', on: arm, at: 1, joints: 2,
        points: [dBase, mad(dBase, dDir, fl * 0.55), mad(mad(dBase, dDir, fl * 1.02), sub(scale(inward, 0.5), palmUp), 0.08 * k)],
        radius: [0.44 * R, 0.3 * R, 0.07 * R], width: 0.7, height: 1.25, square: 0.25, blend: 0.02 * k,
        limits: [{ axis: palmIn, min: -0.1, max: 0.8 }, { max: 0.02 }], style: { open: gape }
      })
      // serrated cutting edges facing each other, and hooked dark tips
      const teeth = Math.round(4 + 3 * k)
      for (let i = 0; i < teeth; i++) {
        const t = 0.2 + i / teeth * 0.62
        b.part('tooth', { on: fixed, t, theta: 0, length: 0.32 * R * (1 - i / teeth * 0.4), radius: 0.1 * R, sides: 5, rings: 3, collar: false })
        b.part('tooth', { on: dactyl, t: t + 0.03, theta: Math.PI, length: 0.28 * R, radius: 0.09 * R, sides: 5, rings: 3, collar: false })
      }
      b.part('claw', { on: fixed, at: fixed.point(0.86), dir: norm(sub(fixed.point(1), fixed.point(0.75))), bend: palmUp, length: 0.12 * k, radius: 0.16 * R, curve: 0.6 })
      b.part('claw', { on: dactyl, at: dactyl.point(0.86), dir: norm(sub(dactyl.point(1), dactyl.point(0.75))), bend: scale(palmUp, -1), length: 0.12 * k, radius: 0.15 * R, curve: 0.6 })
      // knuckles at the dactyl hinge and the wrist
      b.mass({ on: arm, at: mad(hand, palmUp, 0.5 * R), r: 0.36 * R, blend: 0.03 * k })
      b.mass({ on: arm, at: wrist, r: 0.45 * R, blend: 0.03 * k })
      return { arm, fixed, dactyl, tip: mix(fixed.point(1), dactyl.point(1), 0.5) }
    }
    const kBig = g('claw.size') * (1 - (allo.young ?? 0) * 0.3), kSmall = kBig * g('claw.minor')
    const major = chela(big, big > 0 ? '.L' : '.R', kBig)
    chela(-big, big > 0 ? '.R' : '.L', kSmall)

    // ---- face: eye cluster under the brow, fangs and palps below
    const nEye = g('eyes.count'), per = nEye / 2, eR = 0.034 * g('eyes.size') * (allo.eye ?? 1) ** 0.5 * H
    for (let i = 0; i < nEye; i++) {
      const s = i < per ? 1 : -1, j = i % per, a = (j + 0.5) / per
      const r = eR * (j === 0 ? 1.2 : lerp(1, 0.75, a))
      const p = [s * lerp(0.035, 0.2 * W, a), y0 - 0.005 - 0.05 * a * a, face - 0.015 - 0.12 * a * a]
      const dir = norm([s * (0.15 + a * 1.3), 0.06, 1 - a * 0.45])
      b.carve({ on: head, at: mad(p, dir, 0.3 * r), r: r * 1.2, region: 'socket', blend: 0.3 * r })
      b.part('eye', { on: head, at: mad(p, dir, -0.2 * r), dir, radius: r, side: s, form: 'camera', iris: 0.9, pupil: 'round', pupilSize: 0.6 })
    }
    const fangL = g('fangs.length')
    b.pair((s, n) => {
      const base = [s * 0.055, y0 - 0.08, face - 0.06], tip = [s * 0.045, y0 - 0.17 - 0.03 * fangL, face - 0.0]
      const ch = b.chain({ name: 'chelicera' + n, role: 'jaw', on: head, at: 1, points: [base, tip], radius: [0.034, 0.024], width: 0.9, height: 1.1, blend: 0.025, limits: [{ axis: [1, 0, 0], min: -0.2, max: 0.5 }] })
      b.part('claw', { on: ch, at: mix(base, tip, 0.85), dir: norm([-s * 0.2, -1, 0.3]), bend: [s * 0.4, 0, -1], length: 0.12 * fangL, radius: 0.016, curve: 1.2 })
    })
    const palpL = g('palps.length')
    b.pair((s, n) => {
      const base = [s * 0.11, y0 - 0.08, face - 0.08]
      const pts = [base, [s * 0.17, y0 - 0.13, face + 0.0], [s * 0.15, y0 - 0.2 * palpL - 0.02, face + 0.04 + 0.03 * palpL]]
      b.chain({ name: 'palp' + n, role: 'antenna', on: head, at: 1, joints: 1, points: pts, radius: [0.022, 0.018, 0.01], build: 'sweep', blend: 0.01, limits: [{ max: 0.4 }], style: { sides: 7 } })
    })

    // ---- wings under the cases: flat veined blades that fan out past the case edges
    const wingK = g('wings.size') * (allo.wing ?? 1) ** 0.5
    b.pair((s, n) => {
      const root = [s * 0.14 * W, y0 + 0.08 + sh * 0.85, Z(0.0)]
      const pts = [root, [s * (0.26 * W + 0.03 * wingK), y0 + 0.08 + sh * 0.8, Z(-0.24)], [s * (0.22 * W + 0.07 * wingK), y0 + 0.04 + sh * 0.6, Z(-0.5) - 0.07 * wingK]]
      b.chain({
        name: 'wing' + n, role: 'wing', on: spine, at: 0.8, joints: 1, points: pts, radius: [0.04, 0.17 * wingK, 0.08 * wingK], height: [0.05, 0.02, 0.035],
        build: 'sweep', up: [s * 0.55, 1, 0], blend: 0.01, limits: [{ max: 1.3, twist: 0.5 }], style: { slot: 'membrane', sides: 8, folded: true }
      })
    })

    // ---- ornaments by archetype
    const hornK = g('horns.size') * (allo.ornament ?? 1)
    if (hornK > 0.4) b.part('horn', { on: shield, at: [0, y0 + 0.06 + sh, Z(0.18)], dir: [0, 0.6, 1], bend: [0, 1, 0], length: 0.32 * hornK, radius: 0.04, curve: 0.9, ridge: 0.05, ridges: 6 })
    const antL = g('antennae.length')
    if (antL > 0.45) b.pair((s, n) => {
      const base = [s * 0.07, y0 + 0.04, face - 0.03], d = norm([s * 0.5, 0.8, 0.6]), L2 = 0.9 * antL
      const pts = [base, mad(base, d, L2 * 0.4), mad(mad(base, d, L2 * 0.75), [0, 0, -1], 0.1 * antL), mad(mad(base, d, L2), [0, -1, -1], 0.12 * antL)]
      const ant = b.chain({ name: 'antenna' + n, role: 'antenna', on: head, at: 1, joints: 2, points: pts, radius: [0.022, 0.017, 0.012, 0.006], build: 'sweep', limits: [{ max: 0.5 }], style: { sides: 6 } })
      // plumes: a comb of fine barbs down the outer half
      for (let i = 0; i < 7; i++) b.part('spine', { on: ant, t: 0.4 + i * 0.08, theta: s * 1.6, length: 0.07 * antL * (1 - i * 0.09), radius: 0.006, lean: 0.6, curve: 0.4, sides: 4, rings: 3, collar: false })
    })
    const sting = g('sting.length')
    let tail = null
    if (sting > 0.45) {
      const z0 = Z(-0.5), L2 = 0.9 * sting
      const pts = [[0, y0 + 0.02, z0], [0, y0 + 0.1, z0 - L2 * 0.35], [0, y0 + 0.36 * sting, z0 - L2 * 0.55], [0, y0 + 0.6 * sting, z0 - L2 * 0.4], [0, y0 + 0.68 * sting, z0 - L2 * 0.15]]
      tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 5, points: pts, radius: [0.09, 0.07, 0.06, 0.05, 0.045], square: 0.2, blend: 0.03, limits: [{ max: 0.35 }] })
      for (let i = 1; i < 6; i++) b.mass({ on: tail, shape: 'crease', at: tail.skin(i / 6, 1.3), to: tail.skin(i / 6, -1.3), r: 0.012, depth: 0.008 })
      b.part('claw', { on: tail, at: tail.point(0.97), dir: norm(sub(tail.point(1), tail.point(0.9))), bend: [0, -1, 0], length: 0.16 * sting, radius: 0.035, curve: 1.2 })
    }

    // ---- motion data
    b.socket('mouth', { on: head, at: [0, y0 - 0.12, face], dir: [0, -0.3, 1] })
    b.socket('eyes', { on: head, at: [0, y0, face - 0.02], dir: [0, 0, 1] })
    b.socket('strike', { on: major.arm, at: major.tip, dir: [0, 0, 1] })
    b.socket('saddle', { on: spine, at: [0, y0 + 0.14 + sh * 1.1, Z(-0.1)], dir: [0, 1, 0] })
    b.socket('core', { on: spine, at: [0, y0, Z(0)], dir: [0, 0, 1] })
    if (tail) b.socket('sting', { on: tail, t: 1, dir: [0, 0, 1] })
    b.focus([0, y0, face], 0.3 * H, 2)
    b.focus([0, y0 + 0.15, Z(-0.12)], 0.55, 1.6)
    b.info.gait = { style: 'many' }
    b.info.signature = { name: 'display', about: 'Wing cases lift and part, the wings fan out and the big claw rises', open: ['case.L', 'case.R'], spread: ['wing.L', 'wing.R'], raise: major.arm.name }
    return { ground: true }
  },

  skin(g, ctx) {
    const look = LOOKS[ctx.genome.archetype] ?? LOOKS.jewelback
    return { covering: 'chitin', ...look, palette: { iris: 0x0c0706, sclera: 0x0a0605, ...look.palette } }
  }
})
