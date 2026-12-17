// Ribbonfang: a legless hunter. The forebody rises in an S under a wedge skull and a pleated
// hood; translucent fin curtains run the length of the body above and below, and the tail
// thins to a whip.
//
// Builder space: +Z forward, +Y up, +X the creature's left. The raised neck stands on the
// ground at the origin; the trunk lies behind it in a slow S and the tail runs on back to z
// about -2.4. Body radius is about 0.055.

import { defineClade, gene } from '../genome/genome.js'
import { add, sub, scale, mad, norm, mix, lerp, clamp, qEuler } from '../core/math.js'
import { headFrame, cameraEye, TEMPERS } from './kit/head.js'

const D = Math.PI / 180

// A smooth path through `pts` with `n` samples, for laying out bodies before they become chains.
const path = (pts, n) => {
  const out = []
  for (let i = 0; i <= n; i++) {
    const x = i / n * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(x)), f = x - k
    const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)]
    const c = j => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * f + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * f * f + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * f * f * f)
    out.push([c(0), c(1), c(2)])
  }
  return out
}

export default defineClade({
  id: 'ribbonfang', name: 'Ribbonfang', medium: 'land', measure: 'length',
  size: { min: 0.5, max: 15, typical: 5 },
  temper: { bold: 0.65, calm: 0.45, curious: 0.5, social: 0.15 },
  genes: {
    'body.length': gene(0.8, 1.3, 1),
    'body.bulk': gene(0.75, 1.3, 1),
    'body.curve': gene(0.3, 1.5, 1, 'Coil'),
    'neck.length': gene(0.75, 1.3, 1, 'Raised forebody'),
    'neck.rise': gene(0.6, 1.2, 1, 'Rearing height'),
    'head.size': gene(0.85, 1.25, 1),
    'head.width': gene(0.8, 1.2, 1),
    'snout.length': gene(0.85, 1.3, 1),
    'eyes.size': gene(0.75, 1.3, 1),
    'brow.size': gene(0.4, 1.5, 1, 'Brow crest'),
    'fangs.size': gene(0.6, 1.6, 1),
    'hood.size': gene(0.4, 1.5, 1),
    'hood.span': gene(0.7, 1.25, 1),
    'hood.cup': gene(0.2, 0.9, 0.5),
    'fins.height': gene(0.3, 1.6, 1, 'Dorsal curtain'),
    'fins.lower': gene(0, 1.5, 1, 'Belly curtains'),
    'fins.pleats': gene(0.6, 1.5, 1),
    'tail.length': gene(0.8, 1.4, 1),
    'tail.whip': gene(0.5, 1.6, 1),
    'horns.size': gene(0, 1, 0, 'Brow horns')
  },
  archetypes: [
    { name: 'veil', genes: {} },
    { name: 'dunecaller', size: 3.2, axes: { ornate: -0.5 },
      genes: { 'hood.size': 0.55, 'fins.height': 0.45, 'fins.lower': 0.3, 'body.curve': 1.45, 'neck.rise': 0.7, 'snout.length': 1.25, 'horns.size': 0.8, 'body.bulk': 1.1 },
      skin: { scheme: 'desert', covering: 'scale' } },
    { name: 'reefribbon', size: 2.4, axes: { ornate: 0.5 },
      genes: { 'fins.height': 1.55, 'fins.lower': 1.45, 'fins.pleats': 1.4, 'hood.size': 0.8, 'body.bulk': 0.8, 'tail.whip': 1.5, 'neck.rise': 0.85 },
      skin: { scheme: 'reef', covering: { base: 'scale', iridescence: 0.4 } } },
    { name: 'hadalwhip', size: 9, axes: { robust: -0.3 },
      genes: { 'body.length': 1.28, 'tail.length': 1.4, 'tail.whip': 1.6, 'eyes.size': 0.78, 'fins.height': 1.3, 'hood.size': 1.2, 'fangs.size': 1.55, 'neck.rise': 0.8 },
      skin: { scheme: 'abyss', covering: { base: 'gel', translucency: 0.6 } } },
    { name: 'kingcrest', size: 7, axes: { robust: 0.6, ornate: 0.7 },
      genes: { 'hood.size': 1.5, 'hood.span': 1.22, 'body.bulk': 1.28, 'head.size': 1.2, 'brow.size': 1.45, 'horns.size': 1, 'neck.rise': 1.15, 'fins.lower': 0.5 },
      skin: { scheme: 'ash', covering: 'scale' } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx
    const BL = g('body.length'), BB = g('body.bulk'), CV = g('body.curve'), NL = g('neck.length'), NR = g('neck.rise')
    const R = 0.082 * BB, lie = R * 0.85

    // --- trunk on the ground in a deep S: rump at t 0, the base of the raised neck at t 1
    const tz = [-0.86, -0.68, -0.48, -0.28, -0.12, 0].map(z => z * BL), tx = [0.1, 0.34, 0.3, -0.06, -0.16, 0].map(x => x * CV)
    const TR = [0.9, 1, 1, 0.98, 0.94, 0.9]
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 12, points: tz.map((z, i) => [tx[i], TR[i] * lie, z]),
      radius: TR.map(r => r * R), width: 1.18, height: 0.85, square: 0.15, soft: 1
    })

    // --- raised forebody: an S that leaves the ground forward, swings back, then carries the head forward
    const H = 0.86 * NR * NL, n = [[0, lie, 0], [0, lie + 0.012 * H, 0.14], [0, 0.3 * H, 0.21], [0, 0.6 * H, 0.08], [0, 0.8 * H, -0.03], [0, 0.94 * H, 0.02], [0, H, 0.1]]
    const neck = b.chain({
      name: 'neck', role: 'neck', on: spine, at: 1, joints: 10, points: n.map(p => [p[0], p[1], p[2] * NL]),
      radius: [0.95, 0.92, 0.88, 0.85, 0.84, 0.8, 0.64].map(r => r * R), width: [1.18, 1.25, 1.35, 1.42, 1.52, 1.55, 1.3], height: 0.8,
      up: [0, 0.42, -0.906], blend: 0.05, soft: 1, limits: [{ max: 0.6, twist: 0.3 }]
    })

    // --- tail: on back in a long curve, thinning to a whip that lifts off the ground at the tip
    const TL = g('tail.length'), W = g('tail.whip'), z0 = tz[0]
    const tp = [[tx[0], TR[0] * lie, z0], [-0.16 * CV, lie * 0.92, z0 - 0.3 * TL], [-0.3 * CV, lie * 0.8, z0 - 0.62 * TL], [-0.12 * CV, lie * 0.62, z0 - 0.9 * TL], [0.16 * CV, 0.045, z0 - (1.08 + 0.1 * W) * TL], [0.28 * CV, 0.1 + 0.05 * W, z0 - (1.2 + 0.2 * W) * TL]]
    const tail = b.chain({
      name: 'tail', role: 'tail', on: spine, at: 0, joints: 12, points: tp,
      radius: [0.92 * R, 0.8 * R, 0.62 * R, 0.44 * R, 0.24 * R, 0.07 * R], width: [1.18, 1.14, 1.06, 1, 1, 1], height: [0.85, 0.85, 0.9, 0.95, 1, 1],
      blend: 0.04, soft: 1, limits: [{ max: 0.5, twist: 0.15 }]
    })

    // --- head: a short wedge, deep at the jaw angles, flat on top, brow overhanging a slanted eye
    const asym = ctx.rng('asym'), wob = k => 1 + (asym.next() - 0.5) * k
    const HS = g('head.size') * allo.head, HL = 0.3 * HS, BR = g('brow.size'), HW = g('head.width'), SL = g('snout.length')
    const fr = headFrame(neck, { origin: neck.point(1), length: HL, pitch: 9 * D })
    const zf = z => z <= 0.45 ? z : 0.45 + (z - 0.45) * SL
    const P = (x, y, z) => fr.P(x * HW, y, zf(z)), V = fr.V
    const hd = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 1,
      points: [P(0, -0.01, 0), P(0, 0.0, 0.35), P(0, -0.025, 0.7), P(0, -0.055, 1.0)],
      radius: [0.18, 0.16, 0.11, 0.055].map(r => r * HL), width: [1.3, 1.15, 0.95, 0.75].map(w => w * HW), height: [0.78, 0.72, 0.7, 0.62],
      square: 0.5, blend: 0.1 * HL, limits: [{ max: 0.5, twist: 0.3 }] })
    // crown plates: two bevelled slabs whose outer edges converge on the snout, so the skull is an arrowhead from above
    b.pair(s => b.mass({ on: hd, shape: 'box', at: P(s * 0.1, 0.075, 0.5), r: [0.11 * HL * HW, 0.03 * HL, 0.5 * HL], rot: qEuler(0.13, -s * 0.2, s * 0.08), round: 0.022 * HL, blend: 0.035 * HL }))
    // flat cheek planes falling outward from the brow to the jaw line
    b.pair(s => b.mass({ on: hd, shape: 'box', at: P(s * 0.14, -0.04, 0.38), r: [0.035 * HL, 0.09 * HL, 0.36 * HL], rot: qEuler(0.1, -s * 0.24, -s * 0.22), round: 0.02 * HL, blend: 0.04 * HL }))
    // jaw angles and venom glands: the wedge is widest at the back
    b.pair(s => b.mass({ on: hd, at: P(s * 0.17, -0.05, 0.18), r: [0.08 * HL, 0.1 * HL, 0.15 * HL], blend: 0.05 * HL }))
    // the groove under each brow, so the eye sits in shadow
    b.pair(s => b.carve({ on: hd, shape: 'crease', at: P(s * 0.15, 0.06, 0.78), to: P(s * 0.2, 0.08, 0.3), r: 0.02 * HL, depth: 0.012 * HL }))
    const open = 3 * D
    const swing = ([x, y, z]) => { const dy = y + 0.09, dz = z - 0.1, c = Math.cos(open), si = Math.sin(open); return [x, -0.09 + dy * c - dz * si, 0.1 + dy * si + dz * c] }
    const Q = (x, y, z) => P(...swing([x, y, z]))
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: hd, at: 0.2, joints: 1, points: [Q(0, -0.09, 0.1), Q(0, -0.12, 0.52), Q(0, -0.095, 0.84)],
      radius: [0.13, 0.09, 0.04].map(r => r * HL), width: [1.35, 1.12, 0.9].map(w => w * HW), height: [0.6, 0.56, 0.56], square: 0.35, blend: 0.05 * HL,
      style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 1.1 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: hd, all: true, at: P(0, -0.1, 0.3), r: [0.04 * HL, 0.015 * HL, 0.14 * HL], region: 'mouth', blend: 0.01 * HL })
    // the rostrum: a hard point that overhangs the lower jaw
    b.mass({ on: hd, shape: 'capsule', at: P(0, -0.02, 0.84), to: P(0, -0.075, 1.1), r: [0.05 * HL, 0.006 * HL], blend: 0.025 * HL })
    // a keel down the top of the rostrum gives the snout a hard ridge
    b.mass({ on: hd, shape: 'wedge', at: P(0, 0.06, 0.6), to: P(0, -0.035, 1.06), r: [0.05 * HL, 0.022 * HL, 0.012 * HL, 0.008 * HL], up: V(0, 1, 0.15), round: 0.004 * HL, blend: 0.012 * HL })
    b.pair(s => {
      // a sharp brow ridge over the eye, running back into a crest that meets the hood
      b.mass({ on: hd, shape: 'wedge', at: P(s * 0.11, 0.1, 0.78), to: P(s * 0.17, 0.15, 0.12), r: [0.022 * HL * BR, 0.026 * HL * BR * wob(0.15), 0.03 * HL * BR, 0.038 * HL * BR], up: V(s * 0.55, 1, 0), round: 0.004 * HL, blend: 0.01 * HL })
      b.carve({ on: hd, shape: 'hollow', at: P(s * 0.17, 0.0, 0.42), r: [0.05 * HL, 0.04 * HL, 0.12 * HL], depth: 0.012 * HL, dir: V(0, 1, 0), lean: 0.6 })
      // the gape: a red line from the snout back past the corner of the mouth and up under the hood
      b.carve({ on: hd, shape: 'crease', at: P(s * 0.05, -0.08, 0.95), to: P(s * 0.15, -0.1, 0.24), r: 0.012 * HL, depth: 0.007 * HL, region: 'lip' })
      b.carve({ on: hd, shape: 'crease', at: P(s * 0.175, -0.08, 0.2), to: P(s * 0.2, -0.03, 0.04), r: 0.008 * HL, depth: 0.005 * HL, region: 'mouth' })
      b.carve({ on: hd, at: P(s * 0.035, -0.01, 0.96), r: [0.01 * HL, 0.008 * HL, 0.018 * HL], region: 'nostril', blend: 0.004 * HL })
      // fangs folded back along the palate, hidden behind the lip until the mouth opens
      b.part('tooth', { on: hd, at: P(s * 0.05, -0.06, 0.8), dir: V(s * 0.05, -0.55, -1), length: 0.07 * HL * g('fangs.size'), radius: 0.01 * HL, curve: 0.4, bend: V(0, -1, 0), sink: 0.4, joint: hd.base })
    })
    const temper = { ...TEMPERS.menacing, cover: 0.4 }
    const eyes = b.pair((s, n) => cameraEye({ b, P, V, L: HL, head: hd, temper }, s, n, [0.13, 0.06, 0.62], [0.74, 0.12, 0.66], 0.038 * g('eyes.size') * allo.eye ** 0.5, 'slit', true))
    const HN = g('horns.size') * allo.ornament
    if (HN > 0.05) b.pair(s => b.part('horn', { on: hd, at: P(s * 0.15, 0.19, 0.14), dir: V(s * 0.35, 0.45, -1), length: 0.22 * HL * HN, radius: 0.03 * HL, curve: 0.4, bend: V(0, 1, 0) }))
    b.socket('mouth', { on: jaw, at: P(0, -0.1, 0.95), dir: fr.F })
    b.socket('eyes', { on: hd, at: P(0, 0.06, 0.6), dir: fr.F })
    b.socket('muzzle', { on: hd, at: P(0, -0.04, 1.05), dir: fr.F })
    const h = { head: hd, frame: fr, dir: V }
    void eyes

    // --- soft parts
    const FH = g('fins.height'), FL = g('fins.lower'), PL = g('fins.pleats'), HO = g('hood.size') * allo.appendage, SPAN = g('hood.span')
    // the hood: a pleated fan round the nape, cupped forward round the head
    b.part('frill', { on: neck, t: 0.78, theta: (asym.next() - 0.5) * 0.12, span: 4.8 * SPAN, length: [0.36, 0.44, 0.46, 0.4, 0.34, 0.4, 0.46, 0.44, 0.36].map(l => l * HO), tilt: 0.05 + g('hood.cup') * 0.5,
      rays: Math.round(24 * PL), scallop: 0.1, pleat: 0.03 })
    // curtains: one along the back from the hood to the whip, one under the neck, two skirts along the trunk's lower flanks
    b.part('fin', { on: neck, from: 0.05, to: 0.84, theta: 0, height: [0.15, 0.17, 0.19, 0.2].map(v => v * FH), lean: 0.25, pleats: Math.round(14 * PL), pleat: 0.035, scallop: 0.06 })
    b.part('fin', { on: spine, from: 0, to: 1, theta: 0, height: [0.16, 0.2, 0.19, 0.15].map(v => v * FH), lean: 0.3, pleats: Math.round(22 * PL), pleat: 0.035, scallop: 0.06 })
    b.part('fin', { on: tail, from: 0, to: 0.82, theta: 0, height: [0.15, 0.12, 0.07, 0.02].map(v => v * FH), lean: 0.4, pleats: Math.round(16 * PL), pleat: 0.03, scallop: 0.05 })
    if (FL > 0.05) {
      b.part('fin', { on: neck, from: 0.3, to: 0.78, theta: Math.PI, height: [0.15, 0.19, 0.16, 0.06].map(v => v * FL), lean: 0.2, pleats: Math.round(12 * PL), pleat: 0.035, scallop: 0.06 })
      for (const s of [1, -1]) {
        b.part('fin', { on: spine, from: 0, to: 0.96, theta: s * 1.58, height: [0.13, 0.17, 0.15, 0.1].map(v => v * FL), lean: 0.35, pleats: Math.round(20 * PL), pleat: 0.035, scallop: 0.06 })
        b.part('fin', { on: tail, from: 0, to: 0.5, theta: s * 1.75, height: [0.08, 0.05, 0.015].map(v => v * FL), lean: 0.4, pleats: Math.round(9 * PL), pleat: 0.03, scallop: 0.05 })
      }
    }

    b.focus(P(0, 0, 0.5), 0.8 * HL, 2.2)
    b.socket('strike', { on: h.head, at: P(0, -0.05, 1.0), dir: h.frame.F })
    b.socket('saddle', { on: spine, t: 0.6, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.5 })
    b.drive('slither', { mode: 'serpentine', amplitude: 0.08, wavelength: 0.45, raise: clamp(0.28 * NL * NR, 0.15, 0.4), rear: 1.2, sway: 1 })
    b.drive('undulate', { plane: 'side', from: 0.15, amplitude: 0.09 })
    b.info.signature = { phases: [
      { name: 'flare', dur: 0.5, f: 1.4, z: 1, goal: { frill: 1, neck: -0.25, head: -0.1, alert: 1, puff: 0.3 } },
      { name: 'sway', dur: 1.4, f: 1.2, z: 0.8, goal: { frill: 1, neck: -0.25, alert: 1 }, wobble: { neckYaw: [0.18, 0.7], headRoll: [0.08, 0.7] } },
      { name: 'cock', dur: 0.35, f: 2, z: 1, goal: { frill: 1, strike: -1, jaw: 0.2 } },
      { name: 'strike', dur: 0.22, f: 5, z: 0.45, goal: { frill: 1, strike: 1, jaw: 1, lunge: 0.12 }, emit: 'hit' },
      { name: 'recover', dur: 0.9, f: 1, z: 1, goal: { frill: 0.4 } }
    ] }
    void add; void sub; void scale; void mad; void norm; void mix; void lerp; void qEuler; void path; void tail
  },

  skin(g, ctx) {
    if (ctx.genome.archetype !== 'veil') return {}
    return {
      // overlapping diamond scales on the back, wide transverse scutes under the belly and up the throat
      covering: { base: 'scale', iridescence: 0.35, roughness: 0.42, reliefs: [['shingle', 0.012, 0.9, 'back'], ['scute', 0.03, 0.85, 'belly'], ['fold', 0.03, 0.4, 'folds']] },
      palette: {
        dorsal: '#1d1a3a', flank: '#2b2752', ventral: '#8c8272', extremity: '#171530', mark: '#141230', mark2: '#3e3870',
        accent: '#d2481e', inner: '#c23d1c', membrane: '#8f6f5a', hard: '#b8924a', hardTip: '#e8d6a8', iris: '#d99a2b', socket: '#17152e'
      },
      patterns: [{ kind: 'bellyLine', coverage: 0.5, color: 'mark2' }]
    }
  }
})
