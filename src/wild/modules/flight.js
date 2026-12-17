// Shared anatomy for flying animals, distilled from the casquewing and veilray sculpts: a compact
// trunk pitched for flight with a keel and a carved waist, legs that land on talons, the design's
// own neck, head and tail, and wings of three kinds:
//   skinWings   an arm and long fingers holding a membrane back to the flank (bats, pterosaurs)
//   bladeWings  one or two pairs of stiff veined blades on the shoulders (insects, the casquewing)
//   gliderSkin  a membrane stretched between splayed fore and hind limbs
// Everything reads the design and the module's params, never a seed. Builder units: trunk about 1.

import * as kit from '../../clades/kit/index.js'
import { face } from '../plans.js'
import { add, sub, scale, mad, mix, norm, cross, len, lerp, clamp, qEuler, sampleCurve } from '../../core/math.js'
import { livingPalette } from '../../skin/palette.js'
import { oklch, toOklch, toHex } from '../../skin/color.js'
import { hash } from '../../core/rng.js'
import './sheets.js'

const TAU = Math.PI * 2

/**
 * A membrane colour that belongs to this animal: its own living palette (the one wild.js paints with),
 * darkened and warmed for thin skin over blood ('skin'), greyed to smoky glass for stiff insect blades
 * ('glass'), or a pale parchment for the windowed margins of a living wing ('parchment').
 * Returns skin overrides to merge into the plan's skin: { palette: { membrane } }.
 */
export function membraneSkin(d, ctx, kind = 'skin') {
  // the same living palette wild.js paints the animal with, so the membrane belongs to this body
  const pal = livingPalette(d, { planet: ctx.genome?.planet, seed: hash(`wild/${d.seed}/colour`) })
  const [L, C, H] = pal.lch.limb ?? pal.lch.flank, [, , Hb] = pal.lch.inner
  const lch = kind === 'glass' ? [clamp(L * 0.6 + 0.2, 0.4, 0.52), 0.014, 75] : kind === 'parchment' ? [clamp(L * 0.5 + 0.34, 0.5, 0.64), Math.min(C, 0.025), H] : [clamp(L * 0.6, 0.18, 0.32), clamp(C * 0.6 + 0.015, 0.015, 0.045), H + ((((Hb - H) % 360) + 540) % 360 - 180) * 0.25]
  return { palette: { membrane: '#' + toHex(oklch(...lch)).toString(16).padStart(6, '0') } }
}

/** Rotate p about the x axis through `pivot` by angle a (positive lifts +z towards +y). */
const pitchAbout = (p, pivot, a) => {
  const dy = p[1] - pivot[1], dz = p[2] - pivot[2], c = Math.cos(a), s = Math.sin(a)
  return [p[0], pivot[1] + dy * c + dz * s, pivot[2] + dz * c - dy * s]
}

/**
 * The trunk of a flier: rump (t 0) to shoulders (t 1), pitched nose-up by `pitch` about the hips,
 * a deep keel and breast under the shoulders, a waist carved in behind them.
 * o: { length (rump to shoulder), hip (height of the hip above the ground), pitch, bulk, keel, flat (0 round .. 1 flat) }
 * Returns a body the kit's limb(), neck() and tail() can hang from.
 */
export function flierTrunk(b, o) {
  const T = o.length ?? 0.8, H = o.hip ?? 0.6, B = o.bulk ?? 1, keel = o.keel ?? 1, flat = o.flat ?? 0, pitch = o.pitch ?? 0.5
  const pivot = [0, H, -T * 0.42]
  const raw = [[0, H, -T * 0.48], [0, H + 0.02, -T * 0.12], [0, H + 0.03, T * 0.22], [0, H + 0.02, T * 0.5]]
  const pts = raw.map(p => pitchAbout(p, pivot, pitch))
  const W = lerp(0.92, 1.6, flat), Ht = lerp(1.05, 0.62, flat)
  const spine = b.chain({
    name: 'spine', role: 'spine', joints: 5, points: pts,
    radius: [0.11, 0.17, 0.2, 0.15].map(r => r * B * T), width: W, height: [Ht, Ht * 1.03, Ht * 1.06, Ht * 1.02], square: 0.08,
    limits: [{ max: 0.25, twist: 0.12 }]
  })
  const R = qEuler(-pitch, 0, 0), at = (y, z) => pitchAbout([0, H + y * T, z * T], pivot, pitch)
  // breast and keel: the flight muscle hangs under the shoulders
  if (keel > 0.3) b.mass({ on: spine, at: at(-0.03, 0.34), r: [0.14 * B * T * W * 0.9, 0.14 * B * T * keel * Ht, 0.17 * T], rot: R, blend: 0.07 * T })
  // a tucked belly: fliers carry no paunch between the legs
  b.carve({ on: spine, at: at(-0.2 * Ht, -0.12), r: [0.16 * T * W, 0.07 * T, 0.2 * T], rot: R, blend: 0.07 * T })
  // the waist behind the ribs, carved from both sides, and a hollow under each wing root
  b.pair(s => {
    b.carve({ on: spine, at: add(at(-0.04, -0.06), [s * 0.17 * B * T * W, 0, 0]), r: [0.05 * T, 0.11 * T, 0.18 * T], rot: R, blend: 0.06 * T })
    b.carve({ on: spine, at: add(at(0.06, 0.18), [s * 0.18 * B * T * W, 0, 0]), r: [0.04 * T, 0.05 * T, 0.1 * T], rot: R, blend: 0.04 * T })
  })
  // the kit's limbs read pos, t, r and top (the height of the back above that girdle)
  const girdle = (t, s, down = 0.45) => {
    const f = spine.frame(t), r = spine.radiusAt(t)
    return { pos: mad(mad(f.pos, f.side, s * r * spine.widthAt(t) * 0.62), f.up, -r * down), t, r: r * 0.55, top: f.pos[1] + r * spine.heightAt(t) }
  }
  // the same fields as the kit's torso() result, so its limbs, tails and forms read this body the same way
  const belly = Math.min(...[0.2, 0.5, 0.8].map(t => spine.point(t)[1] - spine.radiusAt(t) * spine.heightAt(t)))
  const D = 2 * spine.radiusAt(0.6) * spine.heightAt(0.6), Wd = 2 * spine.radiusAt(0.6) * spine.widthAt(0.6)
  return {
    spine, L: 1, T, pitch, type: 'custom', bulk: { fore: 1, hind: 1 }, girdle, H, depth: D, breadth: Wd, belly, chestBottom: belly,
    marks: { withers: spine.point(0.9), croup: spine.point(0.1), keel: [0, belly, spine.point(0.75)[2]], loin: spine.point(0.35) },
    hip: s => girdle(0.1, s, 0.4), shoulder: s => girdle(0.86, s, -0.35),
    back: (t, s = 0) => { const f = spine.frame(t), r = spine.radiusAt(t); return mad(mad(f.pos, f.up, r * spine.heightAt(t) * 0.85), f.side, s * r * 0.5) },
    neck: { pos: spine.point(1), dir: spine.dir(1), r: spine.radiusAt(1), t: 1 },
    tail: { pos: spine.point(0), dir: scale(spine.dir(0), -1), r: spine.radiusAt(0) * 0.85, t: 0 }
  }
}

/** Legs that land: digitigrade, with talons when it hunts, grounded so the toes touch y 0. */
export function landingLegs(b, body, d, g, ctx, o = {}) {
  const hunter = ['meat', 'carrion', 'insect'].includes(d.diet)
  // bird toes are chains (about 11 joints a foot): only raptors that hunt with them get them
  const foot = o.foot ?? (hunter && d.diet !== 'insect' && o.talons !== false ? 'bird3' : 'clawed')
  return kit.pair(b, body, { at: 'hind', type: 'digitigrade', thick: (o.thick ?? 0.75) * g('legs.thick'), crouch: 0.35, splay: 0.15, foot: { type: foot, claw: hunter ? 2.6 : 1.4, toes: foot === 'clawed' ? 3 : undefined }, order: 2 }, ctx)
}

/** The design's neck and head on a flier's shoulders. */
export function flierHead(b, body, d, g, ctx, o = {}) {
  const N = d.neck ?? { length: 0.3, rise: 0.8, thick: 1, curve: 0.5 }
  const neck = kit.neck(b, body, { length: clamp(N.length * (o.neck ?? 0.8) * g('neck.length'), 0.15, 0.9), rise: clamp(N.rise ?? 0.8, 0.4, 1.2), thick: (N.thick ?? 1) * 0.85, curve: N.curve ?? 0.5, crest: 0.3, droop: 0.5 }, ctx)
  const length = (o.head ?? 1) * (d.head?.length ?? 0.3) * g('head.size') * (ctx.allo.head ** 0.5)
  const h = face(b, d, g, ctx, neck.chain, { length })
  return { neck: neck.chain, head: h.head, face: h }
}

/** The design's tail. Fan tails end in a fan of stiff feathers, burnt at the rim. */
export function flierTail(b, body, d, g, ctx, o = {}) {
  const t = d.tail
  if (!t) return null
  const type = t.type === 'fan' ? 'whip' : t.type, length = t.length * g('tail.length') * (o.length ?? 1)
  // six bones are plenty for a flier's tail and leave joints for the wings
  const got = kit.tail(b, body, { type, length: type === 'whip' && t.type === 'fan' ? length * 0.75 : length, ignoreSize: true, droop: o.droop, lift: o.lift, joints: 6 }, ctx)
  if (t.type === 'fan') {
    const c = got.chain, d1 = norm(sub(c.point(1), c.point(0.85)))
    b.part('featherfan', { on: c, t: 1, dir: d1, plane: o.plane ?? [0, 1, 0], length: 0.32 * (o.fan ?? 1) * Math.sqrt(length), spread: 1.5, rays: 11, scallop: 0.12, cup: 0.1, slot: 'hard' })
  }
  return got.chain
}

/**
 * Skin wings: humerus, forearm and a long spar finger, with two finer fingers fanning from the wrist,
 * and a membrane from the arm back to the flank. p: { span (half span in trunk lengths), sweep, raise,
 * fingers (0 to 3 extra), windows, camber }.
 */
export function skinWings(b, body, d, ctx, p) {
  const S = p.span, sweep = p.sweep ?? 0.5, raise = p.raise ?? 0.5, fingers = p.fingers ?? 2, out = []
  b.pair((sd, n) => {
    const sh = body.girdle(0.82, sd, -0.55)
    // raised in a V so the membrane shows from any camera: the elbow up and back, the wrist high, the tip swept
    const elbow = add(sh.pos, [sd * 0.27 * S, 0.14 * S * raise + 0.03 * S, -0.08 * S]), wrist = add(sh.pos, [sd * 0.47 * S, 0.3 * S * raise + 0.05 * S, 0.1 * S])
    const tip = add(sh.pos, [sd * 0.92 * S, 0.34 * S * raise - 0.02 * S, -0.4 * S * sweep])
    const arm = b.chain({ name: 'wing' + n, role: 'wing', on: body.spine, at: 0.86, points: [sh.pos, elbow, wrist, tip],
      radius: [0.07, 0.042, 0.024, 0.006].map(r => r * body.T), width: [1, 1.1, 1.2, 1.4], height: [1.1, 0.9, 0.8, 0.7], blend: 0.05,
      limits: [{ max: 1.2, twist: 0.6 }, { axis: [0, 1, 0], min: -1.6, max: 0.4 }, { axis: [0, 1, 0], min: -0.4, max: 1.6 }, { max: 0.3 }] })
    // the biceps and the leading fold of skin (propatagium) between shoulder and wrist
    b.mass({ on: arm, shape: 'capsule', at: mix(sh.pos, elbow, 0.2), to: mix(sh.pos, elbow, 0.75), r: [0.055 * body.T, 0.035 * body.T], blend: 0.04 })
    const hip = body.girdle(0.18, sd, 0.1).pos, rays = []
    for (let i = 0; i < fingers; i++) {
      const f = (i + 1) / (fingers + 1), end = mix(mix(tip, hip, 0.45), add(hip, [sd * 0.3 * S, -0.02, -0.12 * S]), f)
      const ray = b.chain({ name: `finger${i}${n}`, role: 'digit', build: 'sweep', on: arm, at: 0.67, points: [wrist, end],
        radius: [0.011 * body.T, 0.003 * body.T], style: { sides: 5 }, limits: [{ max: 0.6 }] })
      rays.push({ chain: ray, end })
    }
    // the membrane: leading edge along the arm, trailing edge from the tip in scallops between the fingers to the flank
    const ST = [0, 0.2, 0.42, 0.62, 0.82, 1]
    const le = ST.map(s => s < 0.5 ? mix(sh.pos, elbow, s * 1.2) : s < 0.62 ? mix(elbow, wrist, (s - 0.5) / 0.12) : mix(wrist, tip, (s - 0.62) / 0.38))
    le[0] = sh.pos; le[2] = mix(elbow, wrist, 0.3); le[3] = mix(wrist, tip, 0.05); le[5] = tip
    const te = ST.map(s => mix(hip, tip, s ** 1.15))
    // scallops: the free edge sags in between the finger tips and is pulled out at them
    for (let i = 1; i < 5; i++) te[i] = mad(te[i], norm(sub(le[i], te[i])), len(sub(le[i], te[i])) * (i % 2 ? 0.26 : 0.08) * Math.sin(Math.PI * ST[i]))
    te[5] = tip
    const o = le[0]
    b.part('wingsheet', { on: arm, at: o, o, le, te, t: [0, 0.2, 0.45, 0.67, 0.85, 1], spar: ST.map(s => lerp(0.026, 0.004, s) * body.T), skin: 0.004 * body.T,
      camber: p.camber ?? 0.05, windows: p.windows ?? [], rim: 0.004 * body.T, crossEvery: 4, ribH: 0.002 * body.T, veinShade: 0.25, taper: 2.5,
      wedge: ST.map(s => lerp(0.05, 0.004, s ** 0.7) * body.T), wedgeTo: ST.map(s => lerp(0.42, 0.12, s)),
      body: body.spine.id, bodyT: [0.82, 0.18], bodyMix: [0.9, 0.3, 0, 0, 0, 0], sparSlot: 'flesh', rows: 34, cols: 14 })
    out.push({ chain: arm, job: 'fly', at: 'fore', rays })
  })
  return out
}

/**
 * Stiff veined blades on the shoulders: one or two pairs, the fore pair raised, faces turned to show.
 * p: { span, chord, pairs, raise, hind (size of the hind pair), tint }.
 */
export function bladeWings(b, body, d, ctx, p) {
  const out = [], S = p.span, C = p.chord ?? 1, pairs = p.pairs ?? 2, raise = p.raise ?? 0.5
  const sets = [
    { name: 'forewing', at: 0.9, z: 0.02, k: 1, rise: 0.35 + 0.45 * raise, tilt: 1.0, chord: [0.12, 0.33, 0.48, 0.47, 0.34, 0] },
    { name: 'hindwing', at: 0.76, z: -0.1, k: p.hind ?? 0.8, rise: 0.05 + 0.15 * raise, tilt: 0.9, chord: [0.1, 0.27, 0.36, 0.35, 0.25, 0] }
  ].slice(0, pairs)
  for (const W of sets) b.pair((sd, n) => {
    const root = add(body.back(W.at, sd), [sd * 0.04, -0.02, W.z * body.T]), L = S * W.k
    const mid = add(root, [sd * 0.5 * L, 0.3 * L * W.rise, -0.12 * L]), tip = add(root, [sd * L, 0.52 * L * W.rise, -0.32 * L])
    const wing = b.chain({ name: W.name + n, role: 'wing', build: 'bones', on: body.spine, at: W.at, points: [root, mid, tip], radius: 0.02,
      limits: [{ max: 1.1, twist: 0.6 }, { max: 0.25, twist: 0.2 }] })
    const ST = [0, 0.15, 0.4, 0.7, 0.9, 1], dir = norm(sub(tip, root)), back = perp3([0, -W.tilt, -1], dir)
    const le = ST.map(s => mad(s < 0.5 ? mix(root, mid, s * 2) : mix(mid, tip, s * 2 - 1), [0, 1, 0], 0.03 * Math.sin(Math.PI * s) * L))
    const te = ST.map((s, i) => mad(mad(le[i], back, W.chord[i] * C * L * 0.55), dir, -0.04 * W.chord[i] * L * Math.sin(Math.PI * s)))
    b.part('wingsheet', { on: wing, at: le[0], o: le[0], le, te, t: ST, spar: ST.map(s => lerp(0.012, 0.003, s) * body.T), skin: 0.003 * body.T, camber: 0.025,
      ribs: 5, crossEvery: 3, ribH: 0.002 * body.T, veinShade: 0.12, sparSlot: 'flesh', rows: 36, cols: 19, taper: 2.5,
      body: body.spine.id, bodyT: [0.9, 0.8], bodyMix: [0.7, 0, 0, 0, 0, 0] })
    b.mass({ on: body.spine, at: root, r: [0.05 * body.T, 0.04 * body.T, 0.06 * body.T], blend: 0.04 * body.T })
    out.push({ chain: wing, job: 'fly', at: W.name })
  })
  return out
}
const perp3 = (v, axis) => { const d = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2]; return norm([v[0] - axis[0] * d, v[1] - axis[1] * d, v[2] - axis[2] * d]) }

/** A sheet between a fore and a hind limb chain on each side, spread wide in a glide. p: { sag } */
export function gliderSkin(b, body, fore, hind, p = {}) {
  for (const [f, h] of [[fore[0], hind[0]], [fore[1], hind[1]]]) {
    const ST = [0, 0.25, 0.5, 0.75, 1]
    const le = ST.map(s => f.chain.point(lerp(0.05, 0.92, s))), te = ST.map(s => h.chain.point(lerp(0.05, 0.92, s)))
    b.part('wingsheet', { on: f.chain, at: le[0], o: le[0], le, te, t: ST.map(s => lerp(0.05, 0.92, s)), spar: ST.map(() => 0.012), skin: 0.004, camber: 0.04,
      crossEvery: 5, ribH: 0.0015, veinShade: 0.2, sparSlot: 'flesh', rows: 22, cols: 18, taper: 2, sag: p.sag ?? 0.18,
      wedge: ST.map(s => lerp(0.04, 0.012, s)), wedgeTo: ST.map(() => 0.12),
      body: body.spine.id, bodyT: [0.85, 0.12], bodyMix: [0.95, 0.4, 0.1, 0, 0] })
  }
}

export { TAU, pitchAbout, sampleCurve, cross }
