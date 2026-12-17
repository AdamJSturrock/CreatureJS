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

const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k]

// Shared roles, then each archetype's glass, light and silk.
const BASE = { hard: '#0e1211', hardTip: '#27302d', iris: '#2a2f2b', socket: '#dbe6e6' }
const LOOKS = {
  // Smoky blue-grey glass, a pale glassy rim, warm coral light in the organs, rose silk.
  coilcrown: { scheme: 'fungal', palette: { dorsal: '#2a3140', flank: '#323d4c', ventral: '#38475a', limb: '#36424f', extremity: '#557b82',
    mark: '#4de3c3', mark2: '#ff8c78', glow: '#ff8a68', membrane: '#c08e9a', inner: '#e0b2b8', callus: '#bcd3d4' } },
  // Wine-dark glass from the deep, cold cyan light, smoke-grey veils.
  drifthalo: { scheme: 'abyss', palette: { dorsal: '#231a22', flank: '#2c2129', ventral: '#33262f', limb: '#2b2229', extremity: '#4a3a46',
    mark: '#3a2c35', mark2: '#6a5a63', glow: '#5ef2ff', membrane: '#5a4a56', inner: '#8a7a86', callus: '#6a5a66' } },
  // Twilight violet glass, magenta light, long lilac veils.
  veilmonk: { scheme: 'dusk', palette: { dorsal: '#2e2738', flank: '#382f44', ventral: '#41374f', limb: '#3a3146', extremity: '#6b5c80',
    mark: '#4a3d58', mark2: '#8a7a9a', glow: '#ff6fcf', membrane: '#9c84b0', inner: '#c8b0d8', callus: '#a898bc' } },
  // Pale ice glass, white-cyan light, frost-blue veils.
  stormbell: { scheme: 'glacier', palette: { dorsal: '#4d6372', flank: '#5c7383', ventral: '#6b8292', limb: '#587080', extremity: '#a8c4d0',
    mark: '#7a92a2', mark2: '#c0d4de', glow: '#bff6ff', membrane: '#8aa8b8', inner: '#c6dce6', callus: '#cfe0e8' } },
  // Smoked amber glass, ember light, rust veils.
  emberbell: { scheme: 'volcanic', palette: { dorsal: '#2c241e', flank: '#372d25', ventral: '#40342a', limb: '#382e26', extremity: '#6a5440',
    mark: '#4a3a2c', mark2: '#8a6a4c', glow: '#ff7a30', membrane: '#a86a4a', inner: '#d89a70', callus: '#9a8270' } }
}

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
    'tentacles.count': count(8, 20, 16),
    'tentacles.length': gene(0.6, 1.5, 1, { axes: { robust: -0.3 } }),
    'tentacles.spread': gene(0.4, 1.5, 1.15),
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
    const rim = 0.86, R = 0.5 * BB, top = rim + 0.42 * BH
    // Outer profile of the bell, radius at height y: a broad cap, shoulders, a lip that flares out.
    const profile = y => {
      const f = clamp((y - rim) / (top - rim))
      return R * (Math.sqrt(Math.max(0, 1 - f ** 2.4)) * (1 - 0.08 * flare * f) + 0.07 * flare * (1 - f) ** 5)
    }
    // A little natural asymmetry: the bell leans and swells a touch to one side.
    const skew = rng.range(-0.04, 0.04)

    // ---- bell -------------------------------------------------------------
    // A short axial core carries the crown; the dome is a ring of fused ribs, so the seams between
    // them read as flutes and the jet drive can squeeze the margin rib by rib.
    const bell = b.chain({
      name: 'bell', role: 'bell', joints: 2, up: [0, 0, 1],
      points: [[0, rim + 0.06, 0], [0, lerp(rim, top, 0.6), 0], [skew * 0.3, top - 0.08, 0]],
      radius: [0.16, 0.2, 0.17].map(r => r * BB), limits: [{ max: 0.2, twist: 0.1 }]
    })
    b.mass({ on: bell, at: [0, lerp(rim, top, 0.6), 0], r: [R * 0.76, (top - rim) * 0.42, R * 0.76], blend: 0.06 })
    const NF = g('bell.flutes'), ribs = []
    for (let i = 0; i < NF; i++) {
      const a = (i + 0.5) / NF * TAU, ca = Math.cos(a), sa = Math.sin(a), side = sa > 0.05 ? '.L' : sa < -0.05 ? '.R' : ''
      const k = 1 + skew * sa * 1.5
      const at = (y, inset = 0) => { const r = profile(y) * k - inset; return [sa * r, y, ca * r] }
      const ys = [top - 0.05, lerp(rim, top, 0.62), lerp(rim, top, 0.3), rim + 0.02]
      const w = Math.PI * R / NF * 1.3
      const rib = b.chain({
        name: `rib${i}${side}`, role: 'frill', on: bell, at: 0.8, joints: 1,
        points: ys.map((y, j) => at(y, [0.07, 0.06, 0.05, 0.03][j] * BB)),
        radius: [0.06, 0.07, 0.06, 0.04].map(r => r * BB), width: [w / 0.06 * 0.5, w / 0.07, w / 0.06, w / 0.04 * 0.95].map(v => v * 0.8), height: 0.62,
        up: [sa, 0.2, ca], blend: 0.035, limits: [{ axis: [ca, 0, -sa], min: -0.35, max: 0.2 }]
      })
      rib.angle = a
      ribs.push(rib)
    }
    const ribOf = a => ribs[Math.floor(((a / TAU) * NF % NF + NF) % NF)]

    // ---- survey -------------------------------------------------------------
    // Surface points for the veins and flutes, read from the bell before any detail is added.
    const flesh = [bell, ...ribs]
    // rays start inside the rib wall, so they leave through the outer skin and not the hollow
    const onBell = (a, y) => {
      const r = profile(y) * (1 + skew * Math.sin(a) * 1.5) - lerp(0.03, 0.07, clamp((y - rim) / (top - rim))) * BB
      return skinHit(b, flesh, [Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a), (y - rim) * 0.6 / R, Math.cos(a)], 0.3)
    }
    const lean = g('crown.lean'), h = [Math.sin(lean * 0.6), 0, -Math.cos(lean * 0.6)]
    const rv = ctx.rng('veins'), NV = Math.round(3 + 4 * g('veins.amount')), veins = []
    const tilt = Math.atan2(h[0], h[2])
    for (let i = 0; i < NV; i++) {
      // the trunks leave from under the crown and fan round the dome, densest on the crown's side
      let an = tilt + (rv.next() - 0.5) * TAU * lerp(0.45, 1, i / NV)
      const y0 = lerp(top - 0.03, rim + 0.3 * (top - rim), rv.range(0, 0.2)), steps = 7, path = []
      let da = 0
      for (let j = 0; j <= steps; j++) { path.push(onBell(an, lerp(y0, rim + 0.07, j / steps))); da = da * 0.5 + rv.range(-0.12, 0.12); an += da }
      veins.push({ path, r: 0.007 })
      for (let k = 0; k < 2; k++) {
        const j0 = 1 + rv.int(0, 3), dir = rv.chance() ? 1 : -1, br = [path[j0]]
        let ab = an + dir * 0.1
        for (let j = 1; j <= 3; j++) { ab += dir * rv.range(0.07, 0.15); br.push(onBell(ab, lerp(path[j0][1], rim + 0.1, j / 3.3))) }
        veins.push({ path: br, r: 0.0045 })
      }
    }
    // Flutes: three to a rib, from under the crown to the rim.
    const NFL = NF * 3, flutes = Array.from({ length: NFL }, (_, i) => {
      const a = (i + 0.5) / NFL * TAU + 0.5 / NF * TAU * 0
      return [top - 0.06, lerp(rim, top, 0.66), lerp(rim, top, 0.33), rim + 0.03].map(y => onBell(a, y))
    }).filter((_, i) => i % 3 !== 1)
    const crownAt = onBell(tilt, top - 0.02)
    const NE = g('rim.eyes'), sc = g('rim.scallop')
    const rimAt = Array.from({ length: NE * 2 }, (_, i) => onBell(i / (NE * 2) * TAU, rim + (i % 2 ? 0.03 : 0.035)))

    // Hollow under the umbrella, and a clean rim.
    b.carve({ on: bell, all: true, at: [0, rim - 0.06, 0], r: [R * 0.9, (top - rim) * 0.8, R * 0.9], blend: 0.03 })
    b.carve({ on: bell, all: true, shape: 'box', at: [0, rim - 0.3, 0], r: [R * 1.6, 0.3, R * 1.6], blend: 0.015 })
    for (const f of flutes) for (let j = 0; j < f.length - 1; j++) {
      const p = f[j], q = f[j + 1], d = sub(q, p), on = ribOf(Math.atan2(p[0], p[2]))
      b.carve({ on, shape: 'crease', at: mad(p, d, -0.15), to: mad(q, d, 0.15), r: 0.007 * BB, depth: 0.006 * BB })
    }

    // ---- rim --------------------------------------------------------------
    // Scalloped margin: a lappet between each pair of eyes, hanging just below the rim.
    for (let i = 0; i < NE; i++) {
      const a = (i + 0.5) / NE * TAU, q = rimAt[i * 2 + 1], on = ribOf(a)
      b.mass({ on, at: [q[0], rim - 0.005 - 0.014 * sc, q[2]], r: [0.05 * R * 24 / NE, 0.024 + 0.022 * sc, 0.05 * R * 24 / NE], rot: qEuler(0, a, 0), blend: 0.012 })
    }
    // Eye-beads: dark glassy lenses, each set in a pearl socket in the notch between two lappets.
    for (let i = 0; i < NE; i++) {
      const a = i / NE * TAU, out = [Math.sin(a), 0.1, Math.cos(a)], on = ribOf(a)
      const p = rimAt[i * 2], er = 0.012 * eyeK * R / 0.5 * Math.sqrt(24 / NE)
      b.mass({ on, at: mad(p, out, er * 0.15), r: [er * 1.9, er * 1.7, er * 1.9], rot: qEuler(0, a, 0), blend: er * 0.7 })
      b.carve({ on, at: mad(p, out, er * 1.1), r: er * 1.15, blend: er * 0.3, region: 'socket' })
      b.part('horn', { on, at: mad(p, out, er * 0.35), dir: out, length: er * 0.75, radius: er, blunt: 1, curve: 0, ridge: 0, base: 0, thin: -0.45, sides: 8, rings: 4, sink: 0.6, collar: false, slot: 'hard' })
    }

    // ---- crown ------------------------------------------------------------
    // A coiled volute grown out of the apex like a nautilus: ribbed, flattened, tightening inward.
    const CS = g('crown.size') * orn, turns = g('crown.turns')
    if (CS > 0.12) {
      const up = norm(add([0, 1, 0], scale3(h, 0.15)))
      b.mass({ on: bell, at: mad(crownAt, [0, -1, 0], 0.02), r: [0.11 * CS, 0.06 * CS, 0.11 * CS], blend: 0.05 })
      b.part('horn', { on: bell, at: mad(crownAt, up, 0.02 * CS), dir: up, bend: h, length: 1.0 * CS, radius: 0.13 * CS * BB, curve: turns * TAU, curl: 0.55, twist: 0,
        ridge: 0.13, ridges: 24, flat: 0.72, base: 0.3, thin: -0.2, blunt: 0.25, sides: 14, rings: 40, sink: 0.4, slot: 'membrane', collar: { width: 1.1, height: 0.45 } })
      b.focus(mad(crownAt, up, 0.12 * CS), 0.22 * CS, 1.8)
    }

    // ---- organs -----------------------------------------------------------
    // Branching veins of warm light under the glass, and the lantern hanging in the hollow.
    const vein = (path, r0) => {
      for (let j = 0; j < path.length - 1; j++) {
        const p = path[j], q = path[j + 1], d = sub(q, p), L = Math.hypot(...d), r = r0 * (1 - 0.45 * j / path.length)
        if (L < r * 1.5) continue
        b.part('horn', { on: ribOf(Math.atan2(p[0], p[2])), at: p, dir: d, length: L + r, radius: r, blunt: 1, thin: -0.5, curve: 0, ridge: 0, base: 0, sides: 4, rings: 3, sink: 0.5, collar: false, slot: 'gel' })
      }
    }
    for (const v of veins) vein(v.path, v.r * BB)
    const CR = g('core.size')
    const core = b.chain({ name: 'core', role: 'stalk', on: bell, at: 0, build: 'sweep', joints: 1,
      points: [[0, rim + 0.14, 0], [0, rim - 0.04, 0], [skew, rim - 0.17 * CR, 0], [skew * 1.5, rim - 0.24 * CR, 0]],
      radius: [0.08, 0.14, 0.1, 0.045].map(r => r * CR * BB), style: { slot: 'gel', sides: 14 }, limits: [{ max: 0.25 }] })

    // ---- oral curtains ------------------------------------------------------
    // Long silk curtains falling from round the lantern in S-curves, ruffled at two scales.
    const NA = g('arms.count'), AL = g('arms.length'), AF = g('arms.frill')
    const arms = []
    for (let i = 0; i < NA; i++) {
      const a = (i + 0.25) / NA * TAU + rng.range(-0.25, 0.25), sa = Math.sin(a), side = sa > 0.05 ? '.L' : sa < -0.05 ? '.R' : ''
      const L = 0.95 * AL * rng.range(0.82, 1.12), r0 = 0.1, sw = rng.range(0.6, 1) * (rng.chance() ? 1 : -1)
      const P = (r, y, tw = 0) => [Math.sin(a + tw) * r, y, Math.cos(a + tw) * r]
      const pts = [P(r0 * 0.6, rim - 0.04), P(r0 + 0.07, rim - L * 0.25, 0.12 * sw), P(r0 + 0.12, rim - L * 0.5, -0.06 * sw), P(r0 + 0.2, rim - L * 0.76, 0.2 * sw), P(r0 + 0.3, rim - L, 0.42 * sw)]
      const arm = b.chain({ name: `arm${i}${side}`, role: 'tentacle', on: bell, at: 0, build: 'sweep', joints: 2, points: pts,
        radius: [0.02, 0.016, 0.013, 0.01, 0.005], style: { sides: 6, ignoreSize: true }, limits: [{ max: 0.6 }] })
      for (const s of [1, -1]) {
        b.part('fin', { on: arm, from: 0.02, to: 0.98, theta: s * Math.PI / 2, height: [0.06, 0.11, 0.13, 0.11, 0.07, 0.02].map(x => x * AF), lean: 0.04,
          pleats: Math.round(3 + 2 * AF), pleat: 0.5 * AF, scallop: 0.1, rays: Math.round(7 + 3 * AF), cup: 0.45 * s, thickness: 0.0018, rows: 20, cols: 3 })
        b.part('fin', { on: arm, from: 0.1, to: 0.95, theta: s * Math.PI * 0.62, height: [0.03, 0.06, 0.07, 0.05, 0.02].map(x => x * AF), lean: -0.05,
          pleats: Math.round(4 + 1.5 * AF), pleat: 0.22 * AF, scallop: 0.18, rays: 9, cup: 0.6 * s, thickness: 0.0015, rows: 20, cols: 2 })
      }
      arms.push(arm)
    }

    // ---- tentacles ----------------------------------------------------------
    // Fine trailing tentacles from the inner rim, long and short mixed, S-curved and flaring out,
    // each tipped with a glowing drop; finer filaments between them ride on the rim's own bones.
    const left = 96 - b.joints.length
    const NT = Math.min(g('tentacles.count'), 12, Math.floor(left / 3)), TL = g('tentacles.length'), SP = g('tentacles.spread'), MX = g('tentacles.mix')
    for (let i = 0; i < NT; i++) {
      const a = (i + 0.5) / NT * TAU + rng.range(-0.1, 0.1), side = Math.sin(a) > 0.05 ? '.L' : Math.sin(a) < -0.05 ? '.R' : ''
      const long = i % 2 === 0 || rng.chance(1 - MX), L = 0.95 * TL * (long ? rng.range(0.9, 1.12) : rng.range(0.45, 0.65))
      const r0 = profile(rim) * 0.88, out = SP * rng.range(0.7, 1.1), wv = rng.range(-0.25, 0.25)
      const P = (r, y, tw) => [Math.sin(a + tw) * r, y, Math.cos(a + tw) * r]
      const pts = [P(r0, rim + 0.01, 0), P(r0 + 0.12 * out, rim - L * 0.22, wv * 0.4), P(r0 + 0.28 * out, rim - L * 0.5, -wv * 0.3), P(r0 + 0.38 * out, rim - L * 0.78, wv), P(r0 + 0.36 * out, rim - L, wv * 1.4)]
      const t = b.chain({ name: `tentacle${i}${side}`, role: 'tentacle', on: ribOf(a), at: 1, build: 'sweep', joints: 2, points: pts,
        radius: [0.0045, 0.0034, 0.0026, 0.002, 0.0014], style: { sides: 4, ignoreSize: true }, limits: [{ max: 0.6 }] })
      const tip = pts[4], d = norm(sub(tip, pts[3]))
      b.part('horn', { on: t, at: tip, dir: d, joint: t.tip, length: 0.014, radius: 0.0055, blunt: 1, curve: 0, base: 0, thin: -0.5, sides: 6, rings: 3, sink: 0.3, collar: false, slot: 'gel' })
    }
    for (const rib of ribs) b.part('tendril', { on: rib, from: 0.86, to: 1, theta: 0, spread: 1.6, count: Math.max(1, Math.round(g('tentacles.count') / 7)), length: 0.8 * TL,
      radius: 0.0032, droop: 1.1, curl: 0.55, lift: 0.2, vary: 0.7, rows: 10 })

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

  skin(g, { allo, genome }) {
    const look = LOOKS[genome?.archetype] ?? LOOKS.coilcrown, glow = g('glow.amount') * (1 + (allo.glow ?? 0) * 0.3)
    return {
      scheme: look.scheme, covering: { base: 'gel', translucency: 0.9 }, glow, gelGlow: 0.6 + 0.35 * glow, gelTint: 0.88,
      palette: { ...BASE, ...look.palette, accent: look.palette.glow }, pattern: 'none'
    }
  }
})
