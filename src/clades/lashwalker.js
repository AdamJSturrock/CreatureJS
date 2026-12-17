// Lashwalker: a domed turret head with hooded bar-pupil eyes, set on a starburst of thick
// boneless arms. Four arms arch down to flared feet and carry it; the rest are held up and
// curl, sucker side in. There is no spine: a short hub joins the arms to the dome.
// Built in units of standing height (1 = ground to the top of the dome).
import { defineClade, gene, count } from '../genome/genome.js'
import { add, sub, scale, mad, norm, cross, dot, mix, lerp, clamp, perp, qLook, TAU } from '../core/math.js'
import { headFrame, cameraEye, region } from './kit/head.js'
import { skinHit } from './kit/shape.js'

// Rotate v about unit axis k by angle a.
function rot(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v)
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]
}

// A curling arm traced like a turtle: it starts along `dir` and turns about `axis` with a
// curvature (radians per unit length) that runs from k0 at the base to k1 at the tip.
function curl(p, dir, axis, L, n, k0, k1, bias = 2.2) {
  const out = [p.slice()], step = L / n
  let d = norm(dir)
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, k = lerp(k0, k1, f ** bias)
    d = norm(rot(d, axis, k * step))
    p = mad(p, d, step)
    out.push(p.slice())
  }
  return out
}

const LOOKS = {
  turretlash: { scheme: 'dusk', patterns: [{ kind: 'rosettes', size: 0.8, coverage: 0.7 }, { kind: 'bellyLine', coverage: 0.5 }],
    reliefs: [{ map: 'wart', repeat: 4, depth: 0.5, mask: 0 }, { map: 'pore', repeat: 10, depth: 0.3, mask: 1 }, { map: 'fold', repeat: 3, depth: 0.4, mask: 2 }],
    palette: { dorsal: 0x4e3832, flank: 0x624838, ventral: 0xae9680, limb: 0x72563e, extremity: 0x4a3428, mark: 0x3a2c44, mark2: 0xb08a6a,
      accent: 0x9a2a3e, inner: 0x7a1430, membrane: 0x9a6a5a, iris: 0xa08a4a, sclera: 0x2a2018, hard: 0xb08a72, hardTip: 0xc89e86 } },
  palecreep: { scheme: 'fungal', patterns: [{ kind: 'veins', coverage: 0.45 }],
    palette: { iris: 0x2a2030, hard: 0xb8a0a8, hardTip: 0xf0dcd8 } },
  reefhood: { scheme: 'reef', patterns: [{ kind: 'ocelli', size: 0.7, coverage: 0.9 }],
    palette: { dorsal: 0x6a5a38, flank: 0x86744a, ventral: 0xc8b890, limb: 0x8e7a4c, extremity: 0x4a3c24, mark: 0x101830, accent: 0x2a70e0,
      iris: 0xe8c030, hard: 0x5a4a30, hardTip: 0xd8c898 } },
  ventlash: { scheme: 'abyss', patterns: [{ kind: 'speckle', coverage: 0.5 }],
    palette: { hard: 0x3a1410, hardTip: 0xd06030, iris: 0x60c8d8 } },
  mudlash: { scheme: 'marsh', patterns: [{ kind: 'marbling', coverage: 0.5 }],
    palette: { iris: 0xd8b040, hard: 0x3a3a20, hardTip: 0x9a8a50 } }
}

export default defineClade({
  id: 'lashwalker', name: 'Lashwalker', medium: 'amphibious', measure: 'height',
  size: { min: 0.4, max: 4, typical: 1.4 },
  genes: {
    'body.bulk': gene(0.82, 1.25, 1),
    'body.height': gene(0.8, 1.2, 1, { label: 'Stance height', axes: { robust: -0.4 } }),
    'head.size': gene(0.8, 1.25, 1),
    'head.dome': gene(0.75, 1.3, 1, { label: 'Dome height' }),
    'head.hood': gene(0.6, 1.5, 1, { label: 'Brow hood', axes: { robust: 0.4 } }),
    'eyes.size': gene(0.75, 1.4, 1),
    'eyes.lids': gene(0, 1, 0.45, { label: 'Lid cover' }),
    'eyes.height': gene(0, 1, 0, { label: 'Periscope eyes' }),
    'arms.count': count(6, 8, 7),
    'arms.length': gene(0.8, 1.35, 1),
    'arms.thick': gene(0.75, 1.3, 1, { axes: { robust: 0.8 } }),
    'arms.spread': gene(0.8, 1.25, 1),
    'arms.curl': gene(0.5, 1.5, 1, { axes: { ornate: 0.4 } }),
    'arms.lift': gene(0.4, 1.3, 1, { label: 'Lash lift' }),
    'arms.taper': gene(0.7, 1.3, 1),
    'feet.size': gene(0.7, 1.4, 1, { axes: { robust: 0.4 } }),
    'suckers.size': gene(0.6, 1.4, 1),
    'suckers.count': count(5, 12, 8),
    'knobs.count': count(0, 220, 140),
    'knobs.size': gene(0.6, 1.6, 1),
    'crest.size': gene(0, 1, 0.45, { label: 'Vein crest', axes: { ornate: 0.8 } }),
    'mantle.length': gene(0, 1, 0, { label: 'Mantle sac' })
  },
  archetypes: [
    { name: 'turretlash', size: 1.4, genes: {} },
    { name: 'palecreep', size: 0.9, genes: { 'arms.length': 1.3, 'arms.thick': 0.78, 'body.bulk': 0.86, 'knobs.count': 30, 'knobs.size': 0.7, 'crest.size': 0.1, 'eyes.size': 1.35, 'eyes.lids': 0.35, 'arms.curl': 1.4, 'feet.size': 0.75, 'body.height': 1.15 } },
    { name: 'reefhood', size: 1.1, genes: { 'mantle.length': 0.85, 'head.hood': 1.45, 'eyes.lids': 0.7, 'knobs.count': 60, 'crest.size': 0.9, 'arms.count': 8, 'arms.lift': 1.2 } },
    { name: 'ventlash', size: 2.6, genes: { 'arms.thick': 1.28, 'body.bulk': 1.22, 'arms.length': 0.85, 'knobs.count': 220, 'knobs.size': 1.5, 'eyes.size': 0.8, 'head.dome': 1.25, 'feet.size': 1.35, 'body.height': 0.85, 'arms.count': 6, 'arms.lift': 0.6 } },
    { name: 'mudlash', size: 1.0, genes: { 'eyes.height': 0.9, 'feet.size': 1.4, 'arms.spread': 1.22, 'knobs.count': 90, 'head.dome': 0.8, 'arms.curl': 0.7, 'body.height': 0.88 } }
  ],
  temper: { bold: 0.45, calm: 0.6, curious: 0.75, social: 0.25 },

  grow(b, g, ctx) {
    const { allo } = ctx, rng = ctx.rng('lash'), asym = ctx.rng('asym')
    const bulk = g('body.bulk') * Math.sqrt(allo.bulk ?? 1), hs = g('head.size') * (allo.head ?? 1) ** 0.4
    const armL = g('arms.length') * (allo.limbLength ?? 1) * (1 - (allo.young ?? 0) * 0.2), thick = g('arms.thick') * Math.sqrt(bulk) * (allo.limb ?? 1) ** 0.6
    const spread = g('arms.spread'), taper = g('arms.taper'), feet = g('feet.size'), suck = g('suckers.size')
    // Everything is measured in mantle diameters D: the cap's rim sits 1.56 D up, the hub 1.4 D.
    const D = 0.54 * hs * bulk, bh = 0.86 * g('body.height') * (0.85 + 0.15 * armL)
    const hubY = 1.4 * D * bh, rimY = hubY + 0.3 * D, dome = g('head.dome')
    const capR = [0.58 * D, 0.42 * D * dome, 0.52 * D]

    // ---- hub: where the arms meet, under the cap
    const body = b.chain({
      name: 'body', role: 'spine', joints: 2,
      points: [[0, hubY + 0.02 * D, -0.16 * D], [0, hubY + 0.06 * D, 0], [0, hubY + 0.05 * D, 0.15 * D]],
      radius: [0.28 * D, 0.32 * D, 0.28 * D], width: 1.05, height: 1.15, blend: 0.06
    })
    // ---- the cap: a vaulted dome over a narrower face, ringed by an overhanging scalloped collar
    const head = b.chain({
      name: 'head', role: 'head', on: body, at: 1, joints: 2,
      points: [[0, rimY + 0.02 * D, -0.3 * D], [0, rimY + 0.04 * D, 0], [0, rimY - 0.02 * D, 0.26 * D]],
      radius: [0.2 * D, 0.24 * D, 0.2 * D], width: 1.3, height: 1, blend: 0.08,
      limits: [{ max: 0.45, twist: 0.6 }, { max: 0.1 }]
    })
    b.mass({ on: head, at: [0, rimY, -0.02 * D], r: capR, blend: 0.05 })
    // face under the rim: narrower, carrying the eyes, sinking into the arm crown
    b.mass({ on: head, at: [0, rimY - 0.2 * D, 0.06 * D], r: [0.4 * D, 0.3 * D, 0.44 * D], blend: 0.07 })
    // collar: a thin lip round the cap that overhangs the face and sides, undulating along its edge
    b.mass({ on: head, at: [0, rimY - 0.02 * D, -0.12 * D], r: [0.54 * D, 0.035 * D, 0.48 * D], blend: 0.04 })
    const lobes = 14
    for (let i = 0; i < lobes; i++) {
      const a = (i + 0.5) / lobes * TAU + asym.range(-0.08, 0.08), lift = (i % 2 ? 0.025 : -0.02) * D
      if (Math.cos(a) > 0.75) continue
      b.mass({ on: head, at: [Math.sin(a) * 0.53 * D, rimY - 0.03 * D + lift, Math.cos(a) * 0.52 * D], r: [0.1 * D, 0.045 * D, 0.1 * D], rot: qLook([Math.sin(a), 0, Math.cos(a)]), blend: 0.03 })
    }
    // a soft hollow under the collar at the sides and back, so the rim casts a shadow without a seam
    b.pair(s => b.carve({ on: head, shape: 'hollow', at: [s * 0.42 * D, rimY - 0.08 * D, -0.1 * D], r: [0.12 * D, 0.06 * D, 0.3 * D], depth: 0.025 * D }))
    const mantle = g('mantle.length')
    if (mantle > 0.4) b.mass({ on: head, at: [0, rimY + 0.05 * D, -capR[2] * (0.8 + mantle * 0.5)], r: [capR[0] * 0.7, capR[1] * 0.9, capR[2] * (0.6 + mantle * 0.5)], blend: 0.08 })

    // ---- face: small brooding eyes sunk under heavy brow folds, wrinkled lids, a crimson cleft between
    const lids = g('eyes.lids'), hood = g('head.hood'), lift = g('eyes.height')
    const eyeY = rimY - 0.12 * D + lift * 0.18 * D
    const fr = headFrame(head, { origin: [0, eyeY, 0], length: D, pitch: 0 })
    const temper = { cover: lerp(0.22, 0.4, lids), lower: 0.75, tilt: lerp(0, -0.14, lids), arch: lerp(0.8, 0.5, lids), brow: 1.2 * hood }
    const c = { b, P: fr.P, V: fr.V, L: D, head, temper, size: ctx.size, iris: 0.72 }
    const eR = 0.1 * g('eyes.size') * (allo.eye ?? 1) ** 0.5, ex = 0.2
    if (lift > 0.4) b.pair(s => b.mass({ on: head, at: fr.P(s * ex, -0.04, 0.3), r: [0.1 * D, 0.14 * D, 0.1 * D], blend: 0.04 }))
    const eyes = b.pair((s, n) => {
      // the brow fold: a fat roll of skin from the cleft out over the eye, lower at the inner end
      b.mass({ on: head, shape: 'capsule', at: fr.P(s * 0.05, 0.08, 0.47), to: fr.P(s * 0.36, 0.15, 0.3), r: [0.06 * D * hood, 0.08 * D * hood], blend: 0.05 * D })
      // the arm roots climb the face under each eye like a heavy beard
      b.mass({ on: head, shape: 'capsule', at: fr.P(s * 0.13, -0.12, 0.42), to: fr.P(s * 0.3, -0.42, 0.3), r: [0.07 * D, 0.11 * D], blend: 0.06 * D })
      const e = cameraEye(c, s, n, [ex, 0, 0.42], [0.2, -0.06, 0.98], eR, 'bar')
      // concentric folds of skin round the socket
      for (const k of [1.55, 1.95]) for (let j = 0; j < 5; j++) {
        const a0 = (j / 5) * TAU + 0.3, a1 = ((j + 0.8) / 5) * TAU + 0.3, x = norm(cross([0, 1, 0], e.dir)), up = cross(e.dir, x)
        const at = th => mad(mad(mad(e.at, x, Math.cos(th) * k * e.radius), up, Math.sin(th) * k * e.radius * 0.85), e.dir, 0.55 * e.radius)
        b.carve({ on: head, shape: 'crease', at: at(a0), to: at(a1), r: 0.18 * e.radius, depth: 0.08 * e.radius })
      }
      return e
    })
    // the cleft: a narrow recessed groove from between the eyes up over the collar, with branching veins.
    // Its path is found on the finished skin so the groove follows the face and cap exactly.
    const crest = g('crest.size')
    if (crest > 0.15) {
      region(b, 'gill')
      const hit = (y, k) => skinHit(b, [head, body], [0, y, 0], [0, k, 1], D)
      const spine = [hit(eyeY + 0.02 * D, 0), hit(rimY - 0.04 * D, 0.1), hit(rimY + 0.04 * D, 0.3), hit(rimY + (0.08 + 0.1 * crest) * D, 0.5)]
      for (let i = 0; i < spine.length - 1; i++) b.carve({ on: head, shape: 'capsule', at: spine[i], to: spine[i + 1], r: [0.02 * D * (1 - i * 0.25), 0.02 * D * (1 - (i + 1) * 0.25)], region: 'gill', blend: 0.006 * D })
      const nv = Math.round(2 + crest * 3)
      for (let i = 0; i < nv; i++) {
        const f = (i + 0.6) / (nv + 0.6), p = mix(spine[1], spine[3], f)
        b.pair(s => {
          const q = skinHit(b, [head, body], [s * (0.07 + 0.04 * crest) * D, p[1] + 0.05 * D, 0], [s * 0.3, 0.3, 1], D)
          b.carve({ on: head, shape: 'capsule', at: p, to: q, r: [0.014 * D, 0.006 * D], blend: 0.005 * D })
        })
      }
    }

    // ---- warts: rounded fleshy papillae packed over the cap, smaller towards the rim
    const nk = g('knobs.count'), kS = g('knobs.size') * (allo.ornament ?? 1)
    if (nk > 0) {
      b.part('growths', { on: head, type: 'bead', from: 0, to: 0.9, theta: 0, spread: 2.3, size: [0.026 * D * kS, 0.036 * D * kS, 0.028 * D * kS], count: nk, spacing: 1.5, edge: 0.5, jitter: 0.5, budget: 2400 })
      b.part('growths', { on: head, type: 'papilla', from: 0.1, to: 0.7, theta: 0, spread: 1.1, size: 0.03 * D * kS, count: Math.round(nk * 0.2), spacing: 3, jitter: 0.5, budget: 600 })
      b.part('growths', { on: head, type: 'bead', from: 0.05, to: 0.95, theta: Math.PI * 0.5, spread: 0.35, size: 0.022 * D * kS, count: Math.round(nk * 0.15), spacing: 1.8, budget: 500 })
      b.part('growths', { on: head, type: 'bead', from: 0.05, to: 0.95, theta: -Math.PI * 0.5, spread: 0.35, size: 0.022 * D * kS, count: Math.round(nk * 0.15), spacing: 1.8, budget: 500 })
    }

    // ---- arms
    const hub = [0, hubY, 0.01 * D], up = [0, 1, 0]
    // suckers in a staggered double row down the oral side; theta follows that side round the chain
    const suckerRow = (arm, oral, from, n = 3, budget = 420) => {
      for (let i = 0; i < n; i++) {
        const t0 = lerp(from, 0.97, i / n), t1 = lerp(from, 0.97, (i + 1) / n), t = (t0 + t1) / 2, f = arm.frame(t), o = oral(t)
        const theta = Math.atan2(dot(o, f.side), dot(o, f.up))
        b.part('suckers', { on: arm, from: t0, to: t1, theta, rows: 2, spread: 0.42, cup: 1, sides: 8, region: 'sucker', budget, size: [arm.radiusAt(t0) * 0.42 * suck, arm.radiusAt(t1) * 0.42 * suck] })
      }
    }
    region(b, 'sucker')

    // walking arms: thick at the crown, out nearly level, then a long steep drop to a webbed foot skirt
    const legs = { 1: { yaw: 1.2, path: [[0.08, 1.33], [0.46, 1.3], [0.86, 1.16], [1.16, 0.84], [1.32, 0.46], [1.39, 0.17], [1.45, 0.06]] },
      2: { yaw: 2.3, path: [[0.08, 1.3], [0.36, 1.2], [0.62, 1.0], [0.75, 0.64], [0.79, 0.32], [0.78, 0.13], [0.8, 0.06]] } }
    const arms = []
    for (const k of [1, 2]) b.pair((s, n) => {
      const yaw = legs[k].yaw + asym.range(-0.05, 0.05), out = [s * Math.sin(yaw), 0, Math.cos(yaw)], R = D * armL * spread * asym.range(0.97, 1.03)
      const at = (r, y) => [hub[0] + out[0] * r * R, y * D * bh, hub[2] + out[2] * r * R]
      const pts = legs[k].path.map(([r, y]) => at(r, y))
      pts[pts.length - 1][1] = 0.06 * D
      const r0 = 0.15 * D * thick, rad = [1, 0.92, 0.85, 0.8, 0.75, 0.72, 0.86].map(f => r0 * f ** taper)
      const arm = b.chain({
        name: 'arm' + k + n, role: 'leg', order: k, on: body, at: k === 1 ? 0.85 : 0.15, joints: 6, points: pts, radius: rad, width: 1.05, height: 0.94, blend: 0.08, soft: 1,
        limits: [{ max: 0.6, twist: 0.4 }, { max: 0.55, twist: 0.3 }], style: { kit: 'tentacle' }
      })
      b.foot(arm, { radius: 0.05 * D, kind: 'pad' })
      // the arm's crown swells where it leaves the hub
      b.mass({ on: body, at: at(0.2, 1.36), r: [r0 * 1.2, r0 * 1.15, r0 * 1.5], rot: qLook(out), blend: 0.07 })
      // ankle flares into a pad, and a translucent web skirt with blunt toe lobes spreads on the ground
      const tip = pts[pts.length - 1], side = [out[2] * s, 0, -out[0] * s]
      b.mass({ on: arm, at: [tip[0], 0.06 * D, tip[2]], r: [0.14 * D * feet, 0.06 * D, 0.14 * D * feet], blend: 0.05 })
      for (const j of [-1, -0.35, 0.35, 1]) {
        const d = norm(add(out, scale(side, j * 1.6)))
        b.mass({ on: arm, at: [tip[0] + d[0] * 0.16 * D * feet, 0.04 * D, tip[2] + d[2] * 0.16 * D * feet], r: [0.06 * D, 0.045 * D, 0.09 * D * feet], rot: qLook(d), blend: 0.035 })
      }
      b.part('fan', { on: arm, at: [tip[0], 0.025 * D, tip[2]], dir: out, width: side, length: 0.3 * D * feet, spread: 2.5, rays: 4, scallop: 0.35, pleat: 0.03, cup: 0, thickness: 0.006, ruffle: 0.05 })
      const centre = [0, hubY * 0.5, 0], fwd = [0, 0, k === 1 ? 1.1 : -0.2]
      suckerRow(arm, t => norm(add(norm(sub(centre, arm.point(t))), fwd)), 0.24)
      arms.push(arm)
    })
    // webs between neighbouring arm roots
    const [a1L, a1R, a2L, a2R] = arms
    for (const [A, B] of [[a1L, a1R], [a1L, a2L], [a1R, a2R], [a2L, a2R]]) b.part('membrane', { on: A, edges: [{ chain: A, from: 0.06, to: 0.34 }, { chain: B, from: 0.06, to: 0.34 }], scallop: 0.3, billow: 0.05, veins: 2, vein: 1.2, thickness: 0.012 })

    // lashes: free arms held up in S-curves, sucker side in
    const nLash = g('arms.count') - 4, lashK = g('arms.lift'), cu = g('arms.curl')
    const lashes = []
    const lash = (name, root, dir, axis, L, k0, k1, bias = 2.2) => {
      const pts = curl(root, dir, axis, L, 11, k0, k1, bias)
      const r0 = 0.12 * D * thick / 0.54 * 0.54, rad = [1.1, 1, 0.92, 0.84, 0.74, 0.62, 0.5, 0.38, 0.25, 0.12].map(f => r0 * f ** taper)
      const arm = b.chain({
        name, role: 'tentacle', on: body, at: 0.5, joints: 7, points: pts, radius: rad, width: 1.05, height: 0.94, blend: 0.08, soft: 1,
        limits: [{ max: 0.7, twist: 0.4 }, { max: 0.6, twist: 0.3 }], style: { kit: 'tentacle', ignoreSize: true }
      })
      b.mass({ on: body, at: mad(root, norm(dir), 0.06), r: [r0 * 1.3, r0 * 1.2, r0 * 1.5], rot: qLook(norm(dir)), blend: 0.06 })
      const sign = Math.sign(k1) || 1
      suckerRow(arm, t => scale(cross(axis, arm.dir(t)), sign), 0.2, 4, 380)
      lashes.push(arm)
      return arm
    }
    const jit = () => rng.range(-0.12, 0.12), L0 = D * armL * 1.75
    if (nLash >= 1) {
      // from the back left, out and up over the cap, curled like a scorpion's tail
      const d = norm([0.8, 0.5 + 0.25 * lashK, -0.3]), ax = norm(cross(d, up))
      lash('lash.L', [0.15 * D, hubY + 0.05 * D, -0.08 * D], d, ax, L0 * 1.05 * lashK ** 0.3, 2.2 * lashK + jit(), -12 * cu / D * 0.54, 1.8)
    }
    if (nLash >= 2) {
      // front right: out wide and low, rising again, the tip hooked down
      const d = norm([-0.85, -0.12, 0.42]), ax = norm(cross(d, up))
      lash('lash.R', [-0.14 * D, hubY + 0.06 * D, 0.08 * D], d, ax, L0, -0.9 + jit(), 13 * cu / D * 0.54, 1.8)
    }
    if (nLash >= 3) {
      // front left: forward and down, coiling back in towards the chest
      const d = norm([0.45, -0.5, 0.75]), ax = norm([0.25, 1, -0.15])
      lash('lash0', [0.1 * D, hubY - 0.02 * D, 0.14 * D], d, ax, L0 * 0.8, -1.2 + jit(), -11 * cu / D * 0.54, 1.6)
    }
    if (nLash >= 4) {
      const d = norm([-0.3, 0.5, -1]), ax = norm(cross(d, up))
      lash('lash9', [-0.06 * D, hubY, -0.14 * D], d, ax, L0 * 0.85, 1.2 + jit(), 9 * cu / D * 0.54)
    }

    // ---- motion data
    b.socket('mouth', { on: body, at: [0, hubY - 0.28 * D, 0.02 * D], dir: [0, -1, 0] })
    b.socket('eyes', { on: head, at: mix(eyes[0].at, eyes[1].at, 0.5), dir: [0, 0, 1] })
    b.socket('saddle', { on: head, at: [0, rimY + capR[1], -0.03 * D], dir: [0, 1, 0] })
    b.socket('core', { on: body, at: [0, hubY, 0], dir: [0, 0, 1] })
    if (lashes.length) b.socket('strike', { on: lashes[0], t: 1, dir: lashes[0].dir(1) })
    b.focus(fr.P(0, 0, 0.35), 0.35 * D, 2.4)
    b.drive('jet', { chamber: 'head', trail: [...arms, ...lashes].map(a => a.name) })
    b.info.gait = { style: 'sprawl' }
    b.info.signature = { name: 'ripple', about: 'Colour ripples down the arms while the lashes uncurl and reach', chains: lashes.map(a => a.name) }
    return { ground: true }
  },

  skin(g, ctx) {
    const look = LOOKS[ctx.genome.archetype] ?? LOOKS.turretlash
    return { covering: { base: 'hide', roughness: 0.5, clearcoat: 0.35 }, ...look }
  }
})
