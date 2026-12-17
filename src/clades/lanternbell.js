// Lanternbell: a glassy, fluted bell crowned by a coiled volute, a necklace of dark
// eye-beads round its scalloped rim, a glowing lantern of organs under it, ruffled
// oral curtains and a halo of fine trailing tentacles with glowing tips.
//
// Builder units: the bell is about 1 across. y is up from the lowest tentacle tip,
// the bell's axis is x = z = 0 and its rim sits near y 0.86.

import { defineClade, gene, count } from '../genome/genome.js'
import { allometry } from '../genome/allometry.js'
import { qEuler, mad, sub, add, norm, lerp, clamp, cross, TAU } from '../core/math.js'
import { skinHit } from './kit/shape.js'

const TYPICAL = 2.4
const REF = allometry(TYPICAL, { medium: 'sea' })

const mix3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]

export default defineClade({
  id: 'lanternbell', name: 'Lanternbell', medium: 'sea', measure: 'span',
  size: { min: 0.3, max: 25, typical: TYPICAL },
  temper: { boldness: 0.3, curiosity: 0.5, sociability: 0.6, aggression: 0.1 },
  genes: {
    'bell.height': gene(0.75, 1.35, 1),
    'bell.flare': gene(0, 1, 0.45),
    'bell.flutes': count(9, 14, 12, { axes: { ornate: 0.4 } }),
    'body.bulk': gene(0.85, 1.2, 1),
    'crown.size': gene(0, 1.4, 1, { axes: { ornate: 0.7 } }),
    'crown.turns': gene(1, 2, 1.6),
    'crown.lean': gene(-1, 1, 0.35),
    'rim.eyes': count(16, 40, 32),
    'eyes.size': gene(0.7, 1.4, 1),
    'rim.scallop': gene(0, 1, 0.6),
    'arms.count': count(3, 6, 5),
    'arms.length': gene(0.6, 1.4, 1),
    'arms.frill': gene(0.4, 1.5, 1, { axes: { ornate: 0.6 } }),
    'tentacles.count': count(6, 18, 16),
    'tentacles.length': gene(0.6, 1.5, 1, { axes: { robust: -0.3 } }),
    'tentacles.spread': gene(0.3, 1.3, 0.85),
    'tentacles.mix': gene(0, 1, 0.55),
    'core.size': gene(0.6, 1.4, 1),
    'glow.amount': gene(0.3, 1, 0.75, { axes: { ornate: 0.5 } }),
    'veins.amount': gene(0.2, 1, 0.6)
  },
  archetypes: [
    { name: 'coilcrown', size: 2.4, genes: {} },
    { name: 'drifthalo', size: 6, genes: { 'bell.height': 0.8, 'bell.flare': 0.85, 'crown.size': 0.35, 'tentacles.length': 1.45, 'tentacles.spread': 1.25, 'tentacles.count': 16, 'arms.length': 0.75, 'arms.frill': 0.6 },
      skin: { scheme: 'abyss' } },
    { name: 'veilmonk', size: 1.2, genes: { 'bell.height': 1.3, 'bell.flare': 0.1, 'crown.size': 1.35, 'crown.turns': 1.75, 'arms.length': 1.4, 'arms.frill': 1.5, 'arms.count': 6, 'tentacles.length': 0.7, 'tentacles.count': 8 },
      skin: { scheme: 'dusk' } },
    { name: 'stormbell', size: 14, genes: { 'bell.height': 0.9, 'bell.flutes': 14, 'crown.size': 0.7, 'rim.eyes': 40, 'eyes.size': 0.8, 'tentacles.length': 1.3, 'tentacles.mix': 0.9, 'glow.amount': 1, 'veins.amount': 1 },
      skin: { scheme: 'glacier' } },
    { name: 'emberbell', size: 0.6, genes: { 'bell.height': 1.1, 'crown.size': 0.9, 'rim.eyes': 20, 'eyes.size': 1.35, 'arms.count': 4, 'tentacles.count': 10, 'tentacles.length': 0.85, 'core.size': 1.35 },
      skin: { scheme: 'volcanic' } }
  ],

  grow(b, g, ctx) {
    const { allo } = ctx, rng = ctx.rng('bell')
    const orn = allo.ornament, eyeK = (allo.eye / REF.eye) ** 0.3 * g('eyes.size')
    const BH = g('bell.height'), BB = g('body.bulk'), flare = g('bell.flare')
    const rim = 0.86, R = 0.5 * BB, top = rim + 0.45 * BH
    // Outer profile of the bell, radius at height y: steep sides, broad shoulders, flared lip.
    const profile = y => {
      const f = clamp((y - rim) / (top - rim))
      return R * (Math.sqrt(Math.max(0, 1 - f ** 2.2)) * (1 - 0.06 * flare * f) + 0.05 * flare * (1 - f) ** 6)
    }

    // ---- bell -------------------------------------------------------------
    // A short axial core carries the crown; the dome is a ring of fused ribs, so the seams between
    // them read as flutes and the jet drive can squeeze the margin rib by rib.
    const bell = b.chain({
      name: 'bell', role: 'bell', joints: 2, up: [0, 0, 1],
      points: [[0, rim + 0.06, 0], [0, lerp(rim, top, 0.6), 0], [0, top - 0.1, 0]],
      radius: [0.16, 0.2, 0.17].map(r => r * BB), limits: [{ max: 0.2, twist: 0.1 }]
    })
    b.mass({ on: bell, at: [0, lerp(rim, top, 0.62), 0], r: [R * 0.72, (top - rim) * 0.42, R * 0.72], blend: 0.06 })
    const NF = g('bell.flutes'), ribs = []
    for (let i = 0; i < NF; i++) {
      const a = (i + 0.5) / NF * TAU, ca = Math.cos(a), sa = Math.sin(a), side = sa > 0.05 ? '.L' : sa < -0.05 ? '.R' : ''
      const at = (y, inset = 0) => { const r = profile(y) - inset; return [sa * r, y, ca * r] }
      const ys = [top - 0.06, lerp(rim, top, 0.62), lerp(rim, top, 0.3), rim + 0.02]
      const w = Math.PI * R / NF * 1.25
      const rib = b.chain({
        name: `rib${i}${side}`, role: 'frill', on: bell, at: 0.8, joints: 1,
        points: ys.map((y, k) => at(y, [0.08, 0.07, 0.06, 0.035][k] * BB)),
        radius: [0.07, 0.08, 0.07, 0.045].map(r => r * BB), width: [w / 0.07 * 0.5, w / 0.08, w / 0.07, w / 0.045 * 0.95].map(v => v * 0.68), height: 0.75,
        up: [sa, 0.2, ca], blend: 0.04, limits: [{ axis: [ca, 0, -sa], min: -0.35, max: 0.2 }]
      })
      rib.angle = a
      ribs.push(rib)
    }
    // ---- crown ------------------------------------------------------------
    // A coiled volute grown out of the top of the bell, offset to one side like a nautilus.
    const CS = g('crown.size') * orn, turns = g('crown.turns'), lean = g('crown.lean')
    let crown = null, C = null
    if (CS > 0.12) {
      const rho0 = 0.24 * CS * BB, k = Math.log(9) / (turns * TAU), lat = [Math.cos(lean * 0.6), 0, Math.sin(lean * 0.6)]
      const ax = norm(cross(lat, [0, 1, 0]))
      C = add(add([0, top + 0.03 * CS, 0], mad([0, 0, 0], ax, -0.16 * CS)), mad([0, 0, 0], lat, 0.07 * CS))
      const a0 = 0.5, n = 10, pts = [], rad = []
      for (let i = 0; i <= n; i++) {
        const phi = i / n * turns * TAU, rho = rho0 * Math.exp(-k * phi), an = a0 + phi
        pts.push(add(add(C, mad([0, 0, 0], ax, Math.cos(an) * rho)), add(mad([0, 0, 0], [0, 1, 0], Math.sin(an) * rho), mad([0, 0, 0], lat, i / n * 0.05 * CS))))
        rad.push(rho * 0.56)
      }
      pts[0] = mad(pts[0], [0, -1, 0], 0.06)
      rad[0] *= 1.25
      crown = b.chain({ name: 'crown', role: 'shell', on: bell, at: 1, joints: 2, points: pts, radius: rad, width: 1.05, height: 0.8, up: lat, blend: 0.06, limits: [{ max: 0.1 }] })
    }

    // ---- survey -------------------------------------------------------------
    // Surface points for the veins, read from the finished bell before any detail is added.
    const flesh = [bell, ...ribs]
    const onBell = (a, y) => skinHit(b, flesh, [Math.sin(a) * 0.05, y, Math.cos(a) * 0.05], [Math.sin(a) * profile(y), (y - rim) * 0.6, Math.cos(a) * profile(y)], 1)
    const rv = ctx.rng('veins'), NV = Math.round(3 + 4 * g('veins.amount')), veins = []
    const tilt = Math.atan2(Math.sin(lean * 0.6), -Math.cos(lean * 0.6))
    for (let i = 0; i < NV; i++) {
      // most trunks leave from under the volute and fan round the dome
      let an = (i + rv.range(-0.3, 0.3)) / NV * TAU + tilt
      const y0 = lerp(top - 0.04, rim + 0.25 * (top - rim), rv.range(0, 0.25)), steps = 4, path = []
      for (let j = 0; j <= steps; j++) { path.push(onBell(an, lerp(y0, rim + 0.07, j / steps))); an += rv.range(-0.14, 0.14) }
      veins.push({ path, r: 0.011 })
      for (let k = 0; k < 2; k++) {
        const j0 = 1 + rv.int(0, 1), dir = rv.chance() ? 1 : -1, br = [path[j0]]
        let ab = an + dir * 0.1
        for (let j = 1; j <= 2; j++) { ab += dir * rv.range(0.12, 0.22); br.push(onBell(ab, lerp(path[j0][1], rim + 0.1, j / 2.2))) }
        veins.push({ path: br, r: 0.007 })
      }
    }
    const coil = crown ? Array.from({ length: 9 }, (_, i) => { const t = 0.08 + i / 8 * 0.82, p = crown.point(t); return mad(p, norm(sub(p, C)), crown.radiusAt(t) * 0.85) }) : []

    // Hollow under the umbrella, and a clean rim.
    b.carve({ on: bell, all: true, at: [0, rim - 0.06, 0], r: [R * 0.9, (top - rim) * 0.78, R * 0.9], blend: 0.03 })
    b.carve({ on: bell, all: true, shape: 'box', at: [0, rim - 0.3, 0], r: [R * 1.6, 0.3, R * 1.6], blend: 0.015 })

    // Scalloped margin: a lappet between each pair of eyes, hanging just below the rim.
    const NE = g('rim.eyes'), sc = g('rim.scallop')
    const ribOf = a => ribs[Math.floor(((a / TAU) * NF % NF + NF) % NF)]
    for (let i = 0; i < NE; i++) {
      const a = (i + 0.5) / NE * TAU, r = profile(rim + 0.03) + 0.005, on = ribOf(a)
      b.mass({ on, at: [Math.sin(a) * r, rim - 0.005 - 0.012 * sc, Math.cos(a) * r], r: [0.045 * R * 32 / NE, 0.022 + 0.02 * sc, 0.045 * R * 32 / NE], rot: qEuler(0, a, 0), blend: 0.012 })
    }
    // Eye-beads: dark glassy lenses in raised pearl sockets, one over each lappet.
    for (let i = 0; i < NE; i++) {
      const a = i / NE * TAU, y = rim + 0.045, r = profile(y), out = [Math.sin(a), 0.15, Math.cos(a)], on = ribOf(a)
      const p = [Math.sin(a) * r, y, Math.cos(a) * r], er = 0.0095 * eyeK * R / 0.5 * Math.sqrt(32 / NE)
      b.mass({ on, at: mad(p, out, er * 0.1), r: [er * 1.8, er * 1.6, er * 1.8], rot: qEuler(0, a, 0), blend: er * 0.8 })
      b.part('horn', { on, at: mad(p, out, er * 0.5), dir: out, length: er * 0.8, radius: er * 0.95, blunt: 1, curve: 0, ridge: 0, base: 0, thin: -0.4, sides: 6, rings: 3, sink: 0.75, collar: false, slot: 'hard' })
    }
    // Velarium: a thin scalloped skirt flaring out under the rim.
    b.part('frill', { on: bell, t: 0, theta: 0, span: TAU, length: 0.07 * R / 0.5 * (0.6 + 0.6 * sc), tilt: -1.2, rays: NE, scallop: 0.4, pleat: 0.1, thickness: 0.003, rows: 3, cols: NE * 3 })

    // Organs: branching veins of warm light under the glass, and a glowing seam round the volute.
    const vein = (path, r0, on) => {
      for (let j = 0; j < path.length - 1; j++) {
        const p = path[j], q = path[j + 1], d = sub(q, p), L = Math.hypot(...d), r = r0 * (1 - 0.45 * j / path.length)
        if (L < r * 1.5) continue
        b.part('horn', { on: on(p), at: p, dir: d, length: L + r, radius: r, blunt: 1, thin: -0.5, curve: 0, ridge: 0, base: 0, sides: 5, rings: 3, sink: 0.45, collar: false, slot: 'gel' })
      }
    }
    const nearRib = p => ribOf(Math.atan2(p[0], p[2]))
    for (const v of veins) vein(v.path, v.r * BB, nearRib)
    if (crown) {
      vein(coil, 0.012 * CS * BB, () => crown)
      b.focus(C, 0.3 * CS, 2.2)
      // growth ribs across the whorl, and the suture where each whorl laps over the next
      for (let i = 1; i < 18; i++) {
        const t = 0.1 + i / 18 * 0.84, p = crown.point(t), d = crown.dir(t), out = norm(sub(p, C)), r = crown.radiusAt(t) * 1.05
        const across = norm(cross(d, out))
        b.carve({ on: crown, shape: 'crease', at: mad(mad(p, across, r * 0.9), out, r * 0.35), to: mad(mad(p, across, -r * 0.9), out, r * 0.35), r: r * 0.14, depth: r * 0.1 })
      }
      const lat = norm(cross(crown.dir(0.5), sub(crown.point(0.5), C)))
      for (let i = 0; i < 10; i++) {
        const t0 = 0.42 + i * 0.05, t1 = t0 + 0.06, p0 = crown.point(t0), p1 = crown.point(t1)
        const s0 = mix3(p0, C, 0.42), s1 = mix3(p1, C, 0.42), h = crown.radiusAt(t0) * 0.62
        for (const sd of [1, -1]) b.carve({ on: crown, shape: 'crease', at: mad(s0, lat, sd * h), to: mad(s1, lat, sd * h), r: crown.radiusAt(t0) * 0.16, depth: crown.radiusAt(t0) * 0.12 })
      }
    }

    // ---- lantern ------------------------------------------------------------
    // The glowing organs hang in the hollow: a lantern of gel on a short stalk.
    const CR = g('core.size')
    const core = b.chain({ name: 'core', role: 'stalk', on: bell, at: 0, build: 'sweep', joints: 1,
      points: [[0, rim + 0.12, 0], [0, rim - 0.06, 0], [0, rim - 0.2 * CR, 0], [0, rim - 0.26 * CR, 0]],
      radius: [0.07, 0.13, 0.1, 0.05].map(r => r * CR * BB), style: { slot: 'gel', sides: 12 }, limits: [{ max: 0.25 }] })

    // ---- oral curtains ------------------------------------------------------
    // Broad crinkled ribbons from round the lantern, falling in folds and curling at the ends.
    const NA = g('arms.count'), AL = g('arms.length'), AF = g('arms.frill')
    const arms = []
    for (let i = 0; i < NA; i++) {
      const a = (i + 0.25) / NA * TAU + rng.range(-0.2, 0.2), ca = Math.cos(a), sa = Math.sin(a), side = sa > 0.05 ? '.L' : sa < -0.05 ? '.R' : ''
      const L = 0.62 * AL * rng.range(0.85, 1.1), r0 = 0.1, curl = rng.range(0.5, 1) * (rng.chance() ? 1 : -1)
      const P = (r, y, tw = 0) => [Math.sin(a + tw) * r, y, Math.cos(a + tw) * r]
      const pts = [P(r0, rim - 0.02), P(r0 + 0.08, rim - L * 0.3, 0.05 * curl), P(r0 + 0.16, rim - L * 0.62, 0.12 * curl), P(r0 + 0.27, rim - L * 0.86, 0.2 * curl), P(r0 + 0.34, rim - L, 0.32 * curl)]
      const arm = b.chain({ name: `arm${i}${side}`, role: 'tentacle', on: bell, at: 0, build: 'sweep', joints: 2, points: pts,
        radius: [0.012, 0.01, 0.008, 0.006, 0.003], style: { sides: 5, ignoreSize: true }, limits: [{ max: 0.6 }] })
      for (const s of [1, -1]) b.part('fin', { on: arm, from: 0.02, to: 0.97, theta: s * Math.PI / 2, height: [0.07, 0.12, 0.12, 0.085, 0.03].map(h => h * AF), lean: 0.05,
        pleats: Math.round(3 + 2 * AF), pleat: 0.55 * AF, scallop: 0.16, rays: Math.round(8 + 3 * AF), cup: 0.4 * s, thickness: 0.003, rows: 20, cols: 3 })
      arms.push(arm)
    }

    // ---- tentacles ----------------------------------------------------------
    // Fine trailing tentacles from the inner rim, long and short mixed, S-curved and flaring out.
    const left = 96 - b.joints.length
    const NT = Math.min(g('tentacles.count'), Math.floor(left / 3)), TL = g('tentacles.length'), SP = g('tentacles.spread'), MX = g('tentacles.mix')
    for (let i = 0; i < NT; i++) {
      const a = (i + 0.5) / NT * TAU + rng.range(-0.1, 0.1), side = Math.sin(a) > 0.05 ? '.L' : Math.sin(a) < -0.05 ? '.R' : ''
      const long = i % 2 === 0 || rng.chance(1 - MX), L = 0.86 * TL * (long ? rng.range(0.9, 1.1) : rng.range(0.45, 0.65))
      const r0 = profile(rim) * 0.88, out = SP * rng.range(0.7, 1.1), wv = rng.range(-0.25, 0.25)
      const P = (r, y, tw) => [Math.sin(a + tw) * r, y, Math.cos(a + tw) * r]
      const pts = [P(r0, rim + 0.01, 0), P(r0 + 0.12 * out, rim - L * 0.22, wv * 0.4), P(r0 + 0.28 * out, rim - L * 0.5, -wv * 0.3), P(r0 + 0.38 * out, rim - L * 0.78, wv), P(r0 + 0.36 * out, rim - L, wv * 1.4)]
      const on = ribOf(a)
      const t = b.chain({ name: `tentacle${i}${side}`, role: 'tentacle', on, at: 1, build: 'sweep', joints: 2, points: pts,
        radius: [0.006, 0.0045, 0.0035, 0.0028, 0.002], style: { sides: 4, ignoreSize: true }, limits: [{ max: 0.6 }] })
      const tip = pts[4], d = norm(sub(tip, pts[3]))
      b.part('horn', { on: t, at: tip, dir: d, joint: t.tip, length: 0.018, radius: 0.0075, blunt: 1, curve: 0, base: 0, thin: -0.5, sides: 6, rings: 3, sink: 0.3, collar: false, slot: 'gel' })
    }

    // ---- motion -------------------------------------------------------------
    b.drive('jet', { bell: 'bell', skirt: ribs.map(r => r.name), squeeze: 0.28 })
    b.drive('drift', { bob: 0.04, sway: 0.03 })
    b.socket('core', { on: bell, at: [0, rim, 0], dir: [0, -1, 0] })
    b.socket('mouth', { on: core, t: 1, dir: [0, -1, 0] })
    b.socket('eyes', { on: bell, at: [0, rim + 0.05, R], dir: [0, 0, 1] })
    b.socket('sting', { on: core, t: 1, dir: [0, -1, 0] })
    // Signature: a slow bloom of light through the veins, the bell held wide, then a hard pulse.
    b.info.signature = {
      phases: [
        { name: 'gather', dur: 1.4, f: 0.5, z: 1, goal: { puff: 0.6, frill: 1, glow: 0.6 } },
        { name: 'bloom', dur: 1.2, f: 0.6, z: 0.9, goal: { puff: 1, frill: 1, glow: 1, flash: 1 } },
        { name: 'pulse', dur: 0.6, f: 1.6, z: 0.5, goal: { puff: -0.4, frill: 0, glow: 0.8 } },
        { name: 'settle', dur: 1.8, f: 0.5, z: 1, goal: { glow: 0.3 } }
      ]
    }
    void arms
    return { ground: false }
  },

  skin(g, { allo }) {
    // Dark glass with cool cyan and warm coral light running through it, rose curtains, dark eye-beads.
    const v = g('veins.amount'), glow = g('glow.amount') * (1 + (allo.glow ?? 0) * 0.3)
    return {
      scheme: 'fungal', covering: { base: 'gel', translucency: 0.9 },
      palette: {
        dorsal: '#33505f', flank: '#40606f', ventral: '#456574', limb: '#46687a', extremity: '#9fb6c0',
        mark: '#4de3c3', mark2: '#ff8c78', accent: '#4de3c3', glow: '#ff8c78', membrane: '#d6a5af', inner: '#c98a95',
        hard: '#161a18', hardTip: '#2a312d', iris: '#2a2f2b', socket: '#5d7380', callus: '#c9d8de'
      },
      pattern: [{ kind: 'veins', coverage: 0.06 + 0.1 * v, size: 2.2, color: 'mark', glow: 0.5 + 0.4 * glow }]
    }
  }
})
