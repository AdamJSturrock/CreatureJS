// A medusa: a fluted glass bell of fused ribs over a hollow, a necklace of dark eye-beads on a
// scalloped rim, glowing organs and veins under the glass, ruffled oral curtains and a halo of
// trailing tentacles. Grows any 'bell' design, in the sea or as a gas bell in the air.
//
// Distilled from the lanternbell: the bell is a ring of rib chains so the seams between siblings read
// as flutes and a jet drive can squeeze the margin rib by rib; every surface point the detail needs is
// read from the bell before the detail changes it.

import { defineModule } from './index.js'
import { qEuler, mad, sub, add, norm, lerp, clamp, cross, TAU } from '../../core/math.js'
import { skinHit } from '../../clades/kit/shape.js'
import { veinTree, glowBead, tuneRoles, hueOf } from './deep.js'

const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k]

export default defineModule({
  id: 'medusa', slot: 'whole', tags: ['bell', 'sea', 'air', 'glow'],
  fits: d => d.plan === 'bell' ? 1 : 0,
  params: {
    flutes: { int: [9, 14] },
    height: [0.3, 0.52],
    flare: [0, 1],
    crown: ['coil', 'spire', 'none', 'knob'],
    rim: { int: [14, 30] },
    curtains: { int: [3, 6] },
    frill: [0.6, 1.4],
    veins: [0.2, 1],
    lean: [-1, 1]
  },
  why: d => d.domain === 'air' ? 'a gas-filled bell keeps it aloft and its tendrils trail below' : 'it pulses its bell to rise and drifts with its curtains spread',

  grow(b, parts, d, ctx) {
    const p = ctx.params, rng = ctx.rng('medusa'), B = d.body ?? {}, air = d.domain === 'air'
    const glowHero = d.hero === 'glow', frillHero = d.hero === 'frill' || d.hero === 'crest'
    const eyeK = clamp((ctx.allo?.eye ?? 1) ** 0.3, 0.6, 1.4)
    const BB = 1, flare = p.flare, rim = 0.86, R = 0.5 * BB, top = rim + p.height * (B.dome ?? 1)
    const profile = y => {
      const f = clamp((y - rim) / (top - rim))
      return R * (Math.sqrt(Math.max(0, 1 - f ** 2.4)) * (1 - 0.08 * flare * f) + 0.07 * flare * (1 - f) ** 5)
    }
    const skew = rng.range(-0.04, 0.04)

    // ---- bell: an axial core under a ring of fused ribs
    const bell = b.chain({ name: 'bell', role: 'bell', joints: 2, up: [0, 0, 1],
      points: [[0, rim + 0.06, 0], [0, lerp(rim, top, 0.6), 0], [skew * 0.3, top - 0.08, 0]], radius: [0.16, 0.2, 0.17], limits: [{ max: 0.2, twist: 0.1 }] })
    b.mass({ on: bell, at: [0, lerp(rim, top, 0.6), 0], r: [R * 0.76, (top - rim) * 0.42, R * 0.76], blend: 0.06 })
    const NF = p.flutes, ribs = []
    for (let i = 0; i < NF; i++) {
      const a = (i + 0.5) / NF * TAU, ca = Math.cos(a), sa = Math.sin(a), side = sa > 0.05 ? '.L' : sa < -0.05 ? '.R' : ''
      const k = 1 + skew * sa * 1.5, at = (y, inset) => { const r = profile(y) * k - inset; return [sa * r, y, ca * r] }
      const ys = [top - 0.05, lerp(rim, top, 0.62), lerp(rim, top, 0.3), rim + 0.02], w = Math.PI * R / NF * 1.3
      const rib = b.chain({ name: `rib${i}${side}`, role: 'frill', on: bell, at: 0.8, joints: 1,
        points: ys.map((y, j) => at(y, [0.07, 0.06, 0.05, 0.03][j])), radius: [0.06, 0.07, 0.06, 0.04],
        width: [w / 0.06 * 0.5, w / 0.07, w / 0.06, w / 0.04 * 0.95].map(v => v * 0.8), height: 0.62,
        up: [sa, 0.2, ca], blend: 0.035, style: { forms: false }, limits: [{ axis: [ca, 0, -sa], min: -0.35, max: 0.2 }] })
      ribs.push(rib)
    }
    const ribOf = a => ribs[Math.floor(((a / TAU) * NF % NF + NF) % NF)]

    // ---- survey: surface points, read before any detail changes the bell
    const flesh = [bell, ...ribs]
    const onBell = (a, y) => {
      const r = profile(y) * (1 + skew * Math.sin(a) * 1.5) - lerp(0.03, 0.07, clamp((y - rim) / (top - rim)))
      return skinHit(b, flesh, [Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a), (y - rim) * 0.6 / R, Math.cos(a)], 0.3)
    }
    const h = [Math.sin(p.lean * 0.6), 0, -Math.cos(p.lean * 0.6)], tilt = Math.atan2(h[0], h[2])
    const rv = ctx.rng('veins'), vAmt = glowHero ? 1 : p.veins, NV = Math.round(3 + 4 * vAmt), veins = []
    for (let i = 0; i < NV; i++) {
      let an = tilt + (rv.next() - 0.5) * TAU * lerp(0.45, 1, i / NV), da = 0
      const y0 = lerp(top - 0.03, rim + 0.3 * (top - rim), rv.range(0, 0.2)), path = []
      for (let j = 0; j <= 7; j++) { path.push(onBell(an, lerp(y0, rim + 0.07, j / 7))); da = da * 0.5 + rv.range(-0.12, 0.12); an += da }
      veins.push({ path, r: 0.007 })
      for (let k = 0; k < 2; k++) {
        const j0 = 1 + rv.int(0, 3), dir = rv.chance() ? 1 : -1, br = [path[j0]]
        let ab = an + dir * 0.1
        for (let j = 1; j <= 3; j++) { ab += dir * rv.range(0.07, 0.15); br.push(onBell(ab, lerp(path[j0][1], rim + 0.1, j / 3.3))) }
        veins.push({ path: br, r: 0.0045 })
      }
    }
    const NFL = NF * 3, flutes = Array.from({ length: NFL }, (_, i) => [top - 0.06, lerp(rim, top, 0.66), lerp(rim, top, 0.33), rim + 0.03].map(y => onBell((i + 0.5) / NFL * TAU, y))).filter((_, i) => i % 3 !== 1)
    const crownAt = onBell(tilt, top - 0.02), NE = p.rim
    const rimAt = Array.from({ length: NE * 2 }, (_, i) => onBell(i / (NE * 2) * TAU, rim + (i % 2 ? 0.03 : 0.035)))

    // hollow under the umbrella, a clean rim, and flutes cut down each rib
    b.carve({ on: bell, all: true, at: [0, rim - 0.06, 0], r: [R * 0.9, (top - rim) * 0.8, R * 0.9], blend: 0.03 })
    b.carve({ on: bell, all: true, shape: 'box', at: [0, rim - 0.3, 0], r: [R * 1.6, 0.3, R * 1.6], blend: 0.015 })
    for (const f of flutes) for (let j = 0; j < f.length - 1; j++) {
      const q0 = f[j], q1 = f[j + 1], dd = sub(q1, q0)
      b.carve({ on: ribOf(Math.atan2(q0[0], q0[2])), shape: 'crease', at: mad(q0, dd, -0.15), to: mad(q1, dd, 0.15), r: 0.007, depth: 0.006 })
    }

    // ---- rim: lappets between dark eye-beads set in pearl sockets
    const sc = 0.4 + 0.4 * rng.next()
    for (let i = 0; i < NE; i++) {
      const a = (i + 0.5) / NE * TAU, q = rimAt[i * 2 + 1]
      b.mass({ on: ribOf(a), at: [q[0], rim - 0.005 - 0.014 * sc, q[2]], r: [0.05 * R * 24 / NE, 0.024 + 0.022 * sc, 0.05 * R * 24 / NE], rot: qEuler(0, a, 0), blend: 0.012 })
    }
    for (let i = 0; i < NE; i++) {
      const a = i / NE * TAU, out = [Math.sin(a), 0.1, Math.cos(a)], on = ribOf(a), q = rimAt[i * 2], er = 0.012 * eyeK * Math.sqrt(24 / NE)
      b.mass({ on, at: mad(q, out, er * 0.15), r: [er * 1.9, er * 1.7, er * 1.9], rot: qEuler(0, a, 0), blend: er * 0.7 })
      b.carve({ on, at: mad(q, out, er * 1.1), r: er * 1.15, blend: er * 0.3, region: 'socket' })
      b.part('horn', { on, at: mad(q, out, er * 0.35), dir: out, length: er * 0.75, radius: er, blunt: 1, curve: 0, ridge: 0, base: 0, thin: -0.45, sides: 8, rings: 4, sink: 0.6, collar: false, slot: 'hard' })
    }

    // ---- crown: a coiled volute, a spire or a knob at the apex
    const up = norm(add([0, 1, 0], scale3(h, 0.15)))
    if (p.crown === 'coil' || (frillHero && p.crown === 'none')) {
      b.mass({ on: bell, at: mad(crownAt, [0, -1, 0], 0.02), r: [0.11, 0.06, 0.11], blend: 0.05 })
      b.part('horn', { on: bell, at: mad(crownAt, up, 0.02), dir: up, bend: h, length: 0.9 + 0.3 * rng.next(), radius: 0.12, curve: (1.3 + 0.5 * rng.next()) * TAU, curl: 0.55,
        ridge: 0.13, ridges: 24, flat: 0.72, base: 0.3, thin: -0.2, blunt: 0.25, sides: 14, rings: 40, sink: 0.4, slot: 'membrane', collar: { width: 1.1, height: 0.45 } })
    } else if (p.crown === 'spire') {
      b.part('horn', { on: bell, at: mad(crownAt, up, 0.01), dir: up, bend: h, length: 0.28 + 0.12 * rng.next(), radius: 0.07, curve: 0.5, ridge: 0.12, ridges: 9, base: 0.4, thin: 0.3, sides: 12, rings: 16, sink: 0.4, slot: 'membrane', collar: { width: 1, height: 0.4 } })
    } else if (p.crown === 'knob') {
      b.mass({ on: bell, at: mad(crownAt, up, 0.03), r: [0.09, 0.07, 0.09], blend: 0.05 })
    }

    // ---- organs: branching veins of light under the glass, the lantern hanging in the hollow
    for (const v of veins) veinTree(b, v.path, v.r, q => ribOf(Math.atan2(q[0], q[2])))
    const CR = 0.8 + 0.4 * rng.next()
    const core = b.chain({ name: 'core', role: 'stalk', on: bell, at: 0, build: 'sweep', joints: 1,
      points: [[0, rim + 0.14, 0], [0, rim - 0.04, 0], [skew, rim - 0.17 * CR, 0], [skew * 1.5, rim - 0.24 * CR, 0]],
      radius: [0.08, 0.14, 0.1, 0.045].map(r => r * CR), style: { slot: 'gel', sides: 14 }, limits: [{ max: 0.25 }] })

    // ---- oral curtains: long silk ruffled at two scales (short and stiff on a gas bell)
    const NA = air ? Math.min(p.curtains, 3) : p.curtains, AF = p.frill * (frillHero ? 1.3 : 1), AL = (air ? 0.5 : 0.95) * clamp((B.trail ?? 1.8) / 1.8, 0.7, 1.3)
    for (let i = 0; i < NA; i++) {
      const a = (i + 0.25) / NA * TAU + rng.range(-0.25, 0.25), sa = Math.sin(a), side = sa > 0.05 ? '.L' : sa < -0.05 ? '.R' : ''
      const L = AL * rng.range(0.82, 1.12), r0 = 0.1, sw = rng.range(0.6, 1) * (rng.chance() ? 1 : -1)
      const P = (r, y, tw = 0) => [Math.sin(a + tw) * r, y, Math.cos(a + tw) * r]
      const pts = [P(r0 * 0.6, rim - 0.04), P(r0 + 0.07, rim - L * 0.25, 0.12 * sw), P(r0 + 0.12, rim - L * 0.5, -0.06 * sw), P(r0 + 0.2, rim - L * 0.76, 0.2 * sw), P(r0 + 0.3, rim - L, 0.42 * sw)]
      const arm = b.chain({ name: `arm${i}${side}`, role: 'tentacle', on: bell, at: 0, build: 'sweep', joints: 2, points: pts,
        radius: [0.02, 0.016, 0.013, 0.01, 0.005], style: { sides: 6, ignoreSize: true }, limits: [{ max: 0.6 }] })
      for (const s of [1, -1]) {
        b.part('fin', { on: arm, from: 0.02, to: 0.98, theta: s * Math.PI / 2, height: [0.06, 0.11, 0.13, 0.11, 0.07, 0.02].map(x => x * AF), lean: 0.04,
          pleats: Math.round(3 + 2 * AF), pleat: 0.5 * AF, scallop: 0.1, rays: Math.round(7 + 3 * AF), cup: 0.45 * s, thickness: 0.0018, rows: 20, cols: 3 })
        if (AF > 0.9) b.part('fin', { on: arm, from: 0.1, to: 0.95, theta: s * Math.PI * 0.62, height: [0.03, 0.06, 0.07, 0.05, 0.02].map(x => x * AF), lean: -0.05,
          pleats: Math.round(4 + 1.5 * AF), pleat: 0.22 * AF, scallop: 0.18, rays: 9, cup: 0.6 * s, thickness: 0.0015, rows: 20, cols: 2 })
      }
    }

    // ---- tentacles: long and short mixed, S-curved, flaring out, glowing drops; a fringe between them
    const want = clamp(B.tentacles ?? 10, 6, 12), TL = clamp((B.trail ?? 1.8) / 1.8, 0.7, 1.5) * (air ? 1.2 : 1), SP = air ? 0.7 : 1.15
    const NT = Math.min(want, Math.floor((90 - b.joints.length) / 3))
    for (let i = 0; i < NT; i++) {
      const a = (i + 0.5) / NT * TAU + rng.range(-0.1, 0.1), side = Math.sin(a) > 0.05 ? '.L' : Math.sin(a) < -0.05 ? '.R' : ''
      const long = i % 2 === 0 || rng.chance(0.45), L = 0.95 * TL * (long ? rng.range(0.9, 1.12) : rng.range(0.45, 0.65))
      const r0 = profile(rim) * 0.88, out = SP * rng.range(0.7, 1.1), wv = rng.range(-0.25, 0.25)
      const P = (r, y, tw) => [Math.sin(a + tw) * r, y, Math.cos(a + tw) * r]
      const pts = [P(r0, rim + 0.01, 0), P(r0 + 0.12 * out, rim - L * 0.22, wv * 0.4), P(r0 + 0.28 * out, rim - L * 0.5, -wv * 0.3), P(r0 + 0.38 * out, rim - L * 0.78, wv), P(r0 + 0.36 * out, rim - L, wv * 1.4)]
      const t = b.chain({ name: `tentacle${i}${side}`, role: 'tentacle', on: ribOf(a), at: 1, build: 'sweep', joints: 2, points: pts,
        radius: [0.0045, 0.0034, 0.0026, 0.002, 0.0014], style: { sides: 4, ignoreSize: true }, limits: [{ max: 0.6 }] })
      glowBead(b, t, pts[4], norm(sub(pts[4], pts[3])), 0.0055)
    }
    for (const rib of ribs) b.part('tendril', { on: rib, from: 0.86, to: 1, theta: 0, spread: 1.6, count: Math.max(1, Math.round(want / 6)), length: 0.8 * TL,
      radius: 0.0032, droop: 1.1, curl: 0.55, lift: 0.2, vary: 0.7, rows: 10 })

    b.drive('jet', { bell: 'bell', skirt: ribs.map(r => r.name), squeeze: 0.28 })
    b.drive('drift', { bob: 0.04, sway: 0.03 })
    b.socket('core', { on: bell, at: [0, rim, 0], dir: [0, -1, 0] })
    b.socket('mouth', { on: core, t: 1, dir: [0, -1, 0] })
    b.socket('eyes', { on: bell, at: [0, rim + 0.05, R], dir: [0, 0, 1] })
    b.socket('sting', { on: core, t: 1, dir: [0, -1, 0] })
    void cross
    return {
      body: { spine: bell, L: 1 }, head: null, limbs: [], end: { ground: false, measure: 'span' }, ornaments: 'own',
      skin: {
        covering: { base: 'gel', translucency: 0.9 }, pattern: 'none', gelGlow: glowHero ? 0.95 : 0.75, gelTint: 0.88,
        // silk curtains and the crown stay light whatever the home's colours: a pale tint of the glass
        palette: tuneRoles(d, ctx.genome?.seed ?? 1, { membrane: [0.7, 0.06, null], inner: [0.8, 0.05, null], extremity: [0.55, null, null] })
      }
    }
  }
})
