// Lashwalker: a domed turret head with hooded bar-pupil eyes, set on a starburst of thick
// boneless arms. Four arms arch down to flared feet and carry it; the rest are held up and
// curl, sucker side in. There is no spine: a short hub joins the arms to the dome.
// Built in units of standing height (1 = ground to the top of the dome).
import { defineClade, gene, count } from '../genome/genome.js'
import { add, sub, scale, mad, norm, cross, dot, mix, lerp, clamp, perp, qLook, TAU } from '../core/math.js'
import { headFrame, cameraEye, region } from './kit/head.js'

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
  turretlash: { scheme: 'dusk', patterns: [{ kind: 'ocelli', size: 0.9, coverage: 0.85 }],
    palette: { dorsal: 0x4e2420, flank: 0x6e3a28, ventral: 0xb8907a, limb: 0x8a5a30, extremity: 0x4a2a22, mark: 0x3a2038, mark2: 0xc08a48,
      accent: 0x7a4a28, inner: 0x5c0c1e, membrane: 0x4a1020, iris: 0xd8a62c, sclera: 0x3a2618, hard: 0x6a3428, hardTip: 0xe09a70 } },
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
    'knobs.count': count(0, 80, 54),
    'knobs.size': gene(0.6, 1.8, 1.25),
    'crest.size': gene(0, 1, 0.45, { label: 'Vein crest', axes: { ornate: 0.8 } }),
    'mantle.length': gene(0, 1, 0, { label: 'Mantle sac' })
  },
  archetypes: [
    { name: 'turretlash', size: 1.4, genes: {} },
    { name: 'palecreep', size: 0.9, genes: { 'arms.length': 1.3, 'arms.thick': 0.78, 'body.bulk': 0.86, 'knobs.count': 12, 'knobs.size': 0.6, 'crest.size': 0.1, 'eyes.size': 1.35, 'eyes.lids': 0.35, 'arms.curl': 1.4, 'feet.size': 0.75, 'body.height': 1.15 } },
    { name: 'reefhood', size: 1.1, genes: { 'mantle.length': 0.85, 'head.hood': 1.45, 'eyes.lids': 0.7, 'knobs.count': 20, 'crest.size': 0.9, 'arms.count': 8, 'arms.lift': 1.2 } },
    { name: 'ventlash', size: 2.6, genes: { 'arms.thick': 1.28, 'body.bulk': 1.22, 'arms.length': 0.85, 'knobs.count': 80, 'knobs.size': 1.75, 'eyes.size': 0.8, 'head.dome': 1.25, 'feet.size': 1.35, 'body.height': 0.85, 'arms.count': 6, 'arms.lift': 0.6 } },
    { name: 'mudlash', size: 1.0, genes: { 'eyes.height': 0.9, 'feet.size': 1.4, 'arms.spread': 1.22, 'knobs.count': 28, 'head.dome': 0.8, 'arms.curl': 0.7, 'body.height': 0.88 } }
  ],
  temper: { bold: 0.45, calm: 0.6, curious: 0.75, social: 0.25 },

  grow(b, g, ctx) {
    const { allo } = ctx, rng = ctx.rng('lash')
    const bulk = g('body.bulk') * Math.sqrt(allo.bulk ?? 1), hs = g('head.size') * (allo.head ?? 1) ** 0.4
    const armL = g('arms.length') * (allo.limbLength ?? 1) * (1 - (allo.young ?? 0) * 0.2), thick = g('arms.thick') * Math.sqrt(bulk) * (allo.limb ?? 1) ** 0.6
    const spread = g('arms.spread'), taper = g('arms.taper'), feet = g('feet.size'), suck = g('suckers.size')
    const hubY = 0.5 * g('body.height') * (0.85 + 0.15 * armL)
    const rx = 0.27 * hs * bulk, ry = 0.19 * hs * g('head.dome'), rz = 0.24 * hs * bulk
    const Cy = hubY + 0.05 + ry * 0.85

    // ---- hub: the short column where the arms meet, under the dome
    const body = b.chain({
      name: 'body', role: 'spine', joints: 2,
      points: [[0, hubY + 0.04, -0.09], [0, hubY + 0.06, 0], [0, hubY + 0.05, 0.08]],
      radius: [0.12 * bulk, 0.14 * bulk, 0.12 * bulk], width: 1.1, height: 1.1, blend: 0.06
    })
    // ---- the dome
    // the head chain runs back to front through the dome, so its top is the back and its face the flank
    const head = b.chain({
      name: 'head', role: 'head', on: body, at: 1, joints: 2,
      points: [[0, Cy, -rz * 0.55], [0, Cy + 0.01, 0], [0, Cy - 0.02, rz * 0.45]],
      radius: [0.6 * ry, 0.75 * ry, 0.6 * ry], width: 1.25 * rx / ry, height: 1, blend: 0.08,
      limits: [{ max: 0.5, twist: 0.6 }, { max: 0.1 }]
    })
    b.mass({ on: head, at: [0, Cy, -0.02], r: [rx, ry, rz], blend: 0.05 })
    // the back of the dome swells over the arm crown; the brow side is flattened into a face
    b.mass({ on: head, at: [0, Cy - ry * 0.1, -rz * 0.35], r: [rx * 0.9, ry * 0.85, rz * 0.75], blend: 0.06 })
    const mantle = g('mantle.length')
    if (mantle > 0.4) b.mass({ on: head, at: [0, Cy - ry * 0.2, -rz * (0.8 + mantle * 0.5)], r: [rx * 0.7, ry * 0.75, rz * (0.6 + mantle * 0.5)], blend: 0.08 })

    // ---- face: heavy hooded brows over two bar-pupil eyes
    const Lh = rz, fr = headFrame(head, { origin: [0, Cy, 0], length: Lh, pitch: 0 })
    const lids = g('eyes.lids'), hood = g('head.hood'), lift = g('eyes.height')
    const temper = { cover: lerp(0.14, 0.32, lids), lower: 0.8, tilt: lerp(0.02, -0.12, lids), arch: lerp(0.9, 0.5, lids), brow: 1 }
    const c = { b, P: fr.P, V: fr.V, L: Lh, head, temper }
    const eR = 0.26 * g('eyes.size') * (allo.eye ?? 1) ** 0.5
    const ey = -0.2 + lift * 0.55, ex = 0.38, ez = Math.sqrt(Math.max(0.05, 1 - ex * ex * (rz / rx) ** 2 - (ey * rz / ry) ** 2)) * 0.9
    const eyes = b.pair((s, n) => {
      if (lift > 0.4) b.mass({ on: head, at: fr.P(s * ex, ey - 0.2, ez - 0.2), r: [0.2 * Lh, 0.32 * Lh, 0.2 * Lh], blend: 0.05 })
      // brow hood: thick, lower at the inner end so the face frowns
      b.mass({ on: head, shape: 'capsule', at: fr.P(s * 0.08, ey + eR * 0.75, ez + 0.12), to: fr.P(s * (ex + eR * 1.2), ey + eR * 1.25, ez - 0.2), r: [0.15 * Lh * hood, 0.19 * Lh * hood], blend: 0.08 * Lh })
      // cheek pad under the eye pushes the lower lid up into a squint
      b.mass({ on: head, at: fr.P(s * (ex + 0.02), ey - eR * 1.25, ez - 0.02), r: [0.2 * Lh, 0.13 * Lh, 0.14 * Lh], blend: 0.08 * Lh })
      return cameraEye(c, s, n, [ex, ey, ez], [0.24, -0.06, 0.97], eR, 'bar')
    })
    // the turret's brim: a shelf round the front of the dome that overhangs both eyes
    b.mass({ on: head, at: fr.P(0, ey + eR * 1.55, ez * 0.62), r: [rx * 0.92, 0.16 * Lh * hood, rz * 0.5], blend: 0.1 * Lh })
    // a deep furrow between the brows, and folds that run from the eyes down to the arm roots
    b.carve({ on: head, shape: 'crease', at: fr.P(0, ey + 0.02, 1.0), to: fr.P(0, ey + 0.4, 0.92), r: 0.05 * Lh, depth: 0.02 * Lh })
    b.pair(s => b.carve({ on: head, shape: 'crease', at: fr.P(s * (ex - 0.1), ey - eR * 1.4, ez - 0.02), to: fr.P(s * 0.12, -0.95, 0.75), r: 0.05 * Lh, depth: 0.02 * Lh }))
    // the vein crest: a blood-filled stripe up the forehead with veins branching off it
    const crest = g('crest.size')
    if (crest > 0.15) {
      region(b, 'gill')
      const top = 0.5 + crest * 0.45, zt = Math.sqrt(Math.max(0.05, 1 - (top * rz / ry) ** 2)) * 0.95
      // a raised vein down the middle, the stripe cut either side of it
      b.mass({ on: head, shape: 'capsule', at: fr.P(0, ey + 0.08, ez + 0.06), to: fr.P(0, top, zt), r: [0.05 * Lh, 0.035 * Lh], blend: 0.04 * Lh })
      b.carve({ on: head, shape: 'crease', at: fr.P(0, ey + 0.04, ez + 0.05), to: fr.P(0, top + 0.05, zt - 0.02), r: 0.075 * Lh * (0.6 + crest * 0.5), depth: 0.01 * Lh, region: 'gill' })
      const nv = Math.round(1 + crest * 2)
      for (let i = 0; i < nv; i++) {
        const y = lerp(ey + 0.2, top - 0.08, i / Math.max(1, nv - 1)), zf = k => Math.sqrt(Math.max(0.05, 1 - (k * rz / rx) ** 2 - (y * rz / ry) ** 2)) * 0.97
        b.pair(s => b.carve({ on: head, shape: 'crease', at: fr.P(0, y - 0.05, zf(0)), to: fr.P(s * (0.12 + crest * 0.08), y + 0.14, zf(0.18)), r: 0.04 * Lh, depth: 0.01 * Lh, region: 'gill' }))
      }
    }

    // ---- tubercles over the dome, densest on the crown, none on the face
    const nk = g('knobs.count'), kS = g('knobs.size') * (allo.ornament ?? 1)
    for (let i = 0; i < nk; i++) {
      let t, th, q
      for (let k = 0; k < 10; k++) {
        t = rng.next(); th = rng.range(-2.5, 2.5); q = head.skin(t, th)
        const face = q[2] > rz * 0.15 && q[1] < Cy + ry * (0.45 + lift * 0.3)
        if (!face) break
      }
      const L = kS * Lh * rng.range(0.06, 0.14) * lerp(1.1, 0.7, Math.abs(th) / 2.5)
      b.part('spike', { on: head, t, theta: th, length: L, radius: L * 0.46, lean: rng.range(-0.25, 0.25), splay: rng.range(-0.2, 0.2), curve: 0.1, sides: 5, rings: 3, collar: { width: 0.7, height: 0.25 } })
    }

    // ---- arms
    const hub = [0, hubY, 0.01], up = [0, 1, 0]
    const arms = []
    // suckers: cupped discs with a rolled rim, in a zigzag row down the oral side
    const suckers = (arm, oral, rad, n, from = 0.22) => {
      for (let i = 0; i < n; i++) {
        const t = lerp(from, 0.95, i / Math.max(1, n - 1)), p = arm.point(t), d = arm.dir(t), o = perp(oral(t), d), side = norm(cross(d, o))
        const r = rad(t), s = 0.34 * r * suck * lerp(1.1, 0.8, t)
        const q = mad(mad(p, o, r * 0.95), side, (i % 2 ? 0.32 : -0.32) * r)
        b.part('plate', { on: arm, at: q, dir: o, length: 2 * s, width: 2 * s, thickness: s * 0.45, dome: -0.9, tilt: 0, lip: 0.9, cells: 3, collar: false })
      }
    }
    region(b, 'sucker')

    // walking arms: thick at the crown, arching out and down to flared feet
    const walk = [[0.92, 1], [2.25, 2]]
    for (const [yaw, k] of walk) b.pair((s, n) => {
      const out = [s * Math.sin(yaw), 0, Math.cos(yaw)], R = armL * spread * (k === 1 ? 1 : 0.92)
      const at = (r, y) => [hub[0] + out[0] * r, y, hub[2] + out[2] * r]
      const pts = [at(0.05, hubY + 0.04), at(0.21 * R, hubY + 0.07), at(0.38 * R, hubY + 0.01), at(0.52 * R, hubY * 0.74), at(0.6 * R, hubY * 0.42), at(0.64 * R, 0.13), at(0.69 * R, 0.05)]
      const r0 = 0.115 * thick, rad = [1, 0.9, 0.78, 0.66, 0.58, 0.54, 0.7].map(f => r0 * f ** taper)
      const arm = b.chain({
        name: 'arm' + k + n, role: 'leg', order: k, on: body, at: 0.1, joints: 6, points: pts, radius: rad, width: 1.05, height: 0.92, blend: 0.07, soft: 1,
        limits: [{ max: 0.6, twist: 0.4 }, { max: 0.55, twist: 0.3 }], style: { kit: 'tentacle' }
      })
      b.foot(arm, { radius: 0.03, kind: 'pad' })
      // flared foot: a broad pad on the ground with three blunt lobes at its front edge
      const tip = pts[6], side = [out[2] * s, 0, -out[0] * s]
      b.mass({ on: arm, at: [tip[0] + out[0] * 0.04, 0.045, tip[2] + out[2] * 0.04], r: [0.1 * feet, 0.05, 0.12 * feet], rot: qLook(out), blend: 0.04 })
      for (const j of [-1, 0, 1]) b.mass({ on: arm, at: mad(mad([tip[0], 0.042, tip[2]], out, 0.13 * feet - Math.abs(j) * 0.035), side, j * 0.075 * feet), r: [0.05 * feet, 0.045, 0.055 * feet], rot: qLook(out), blend: 0.025 })
      // the crown of the arm swells where it leaves the hub
      b.mass({ on: body, at: at(0.12 * R, hubY + 0.04), r: [r0 * 1.2, r0 * 1.15, r0 * 1.5], rot: qLook(out), blend: 0.07 })
      const centre = [0, hubY * 0.6, 0], fwd = [0, 0, k === 1 ? 1.1 : -0.3]
      suckers(arm, t => norm(add(norm(sub(centre, arm.point(t))), fwd)), t => arm.radiusAt(t), g('suckers.count'), 0.3)
      arms.push(arm)
    })

    // lashes: held up, curling, sucker side inward
    const nLash = g('arms.count') - 4, lashK = g('arms.lift'), cu = g('arms.curl')
    const lashes = []
    const lash = (name, root, dir, axis, L, k0, k1, bias = 2.6) => {
      const pts = curl(root, dir, axis, L, 11, k0, k1, bias)
      const r0 = 0.1 * thick, rad = [1, 0.9, 0.8, 0.68, 0.56, 0.44, 0.32, 0.22, 0.13, 0.07].map(f => r0 * f ** taper)
      const arm = b.chain({
        name, role: 'tentacle', on: body, at: 0.1, joints: 7, points: pts, radius: rad, width: 1.05, height: 0.92, blend: 0.07, soft: 1,
        limits: [{ max: 0.7, twist: 0.4 }, { max: 0.6, twist: 0.3 }], style: { kit: 'tentacle', ignoreSize: true }
      })
      b.mass({ on: body, at: mad(root, norm(dir), 0.06), r: [r0 * 1.1, r0 * 1.05, r0 * 1.3], rot: qLook(norm(dir)), blend: 0.06 })
      const sign = Math.sign(k1) || 1
      suckers(arm, t => scale(cross(axis, arm.dir(t)), sign), t => arm.radiusAt(t), g('suckers.count') + 2, 0.26)
      lashes.push(arm)
      return arm
    }
    const jit = () => rng.range(-0.12, 0.12)
    if (nLash >= 1) {
      // raised high on the left, a question mark over the dome
      const d = norm([0.9, 0.35 + 0.2 * lashK, -0.15]), ax = norm(cross(d, up))
      lash('lash.L', [0.08, hubY + 0.03, -0.03], d, ax, 1.1 * armL * lashK ** 0.3, 1.5 * lashK + jit(), -11 * cu, 1.8)
    }
    if (nLash >= 2) {
      // held out to the right, the tip hooked down and back
      const d = norm([-0.95, 0.12 * lashK, 0.22]), ax = norm(cross(d, up))
      lash('lash.R', [-0.07, hubY + 0.0, 0.03], d, ax, 0.95 * armL, 0.55 * lashK + jit(), -15 * cu)
    }
    if (nLash >= 3) {
      // in front, reaching forward and curling under
      const d = norm([0.75, 0.12, 0.65]), ax = norm(cross(d, up))
      lash('lash0', [0.06, hubY - 0.01, 0.08], d, ax, 0.8 * armL, 0.5 + jit(), -15 * cu)
    }
    if (nLash >= 4) {
      // behind, raised and curled back
      const d = norm([-0.2, 0.45, -1]), ax = norm(cross(d, up))
      lash('lash9', [0, hubY, -0.08], d, ax, 0.7 * armL, 0.8 + jit(), 8 * cu)
    }

    // ---- motion data
    b.socket('mouth', { on: body, at: [0, hubY - 0.08, 0.02], dir: [0, -1, 0] })
    b.socket('eyes', { on: head, at: mix(eyes[0].at, eyes[1].at, 0.5), dir: [0, 0, 1] })
    b.socket('saddle', { on: head, at: [0, Cy + ry, -0.03], dir: [0, 1, 0] })
    b.socket('core', { on: body, at: [0, hubY + 0.05, 0], dir: [0, 0, 1] })
    if (lashes.length) b.socket('strike', { on: lashes[0], t: 1, dir: lashes[0].dir(1) })
    b.focus(fr.P(0, ey, ez), 0.7 * Lh, 2.2)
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
