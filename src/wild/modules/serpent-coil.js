// A legless body: a thick trunk that lies in a slow S on the ground, a forebody that rises in an
// S under an arrowhead skull (or stays low and reaching), a tail that thins to a whip, belly
// scutes, and, when the animal's life asks for them, a cobra hood and continuous fin curtains.
// Burrowers get a blunt shovel head, annuli and a short thick tail instead. Distilled from the
// ribbonfang.

import { defineModule } from './index.js'
import { mad, lerp, clamp } from '../../core/math.js'
import { viperHead, bluntHead, eyeLook, eyePalette } from './lowkit.js'

/** The hood and the fin curtains, shared with the hood and fin-curtains modules. */
export function hoodOn(b, neck, { size = 1, span = 1, cup = 0.5, t = 0.78, theta = 0, rays = 24 } = {}) {
  b.part('frill', { on: neck, t, theta, span: 4.8 * span, length: [0.34, 0.42, 0.46, 0.44, 0.42, 0.44, 0.46, 0.42, 0.34].map(l => l * size), tilt: cup * 0.2,
    rays, scallop: 0.1, pleat: 0.03 })
}
export function curtains(b, { neck, spine, tail, height = 1, lower = 0, below = false, pleats = 1, R = 0.08 }) {
  const k = R / 0.082 * 0.78
  if (neck) b.part('fin', { on: neck, from: 0.1, to: 0.84, theta: 0, height: [0.08, 0.22, 0.26, 0.26].map(v => v * height * k), lean: 0, pleats: Math.round(14 * pleats), pleat: 0.035, scallop: 0.06 })
  if (spine) b.part('fin', { on: spine, from: 0, to: 1, theta: 0, height: [0.16, 0.2, 0.19, 0.15].map(v => v * height * k), lean: 0.3, pleats: Math.round(22 * pleats), pleat: 0.035, scallop: 0.06 })
  if (tail) b.part('fin', { on: tail, from: 0, to: 0.82, theta: 0, height: [0.15, 0.12, 0.07, 0.02].map(v => v * height * k), lean: 0.4, pleats: Math.round(16 * pleats), pleat: 0.03, scallop: 0.05 })
  // a swimmer's lower fin runs under the belly; on the ground two skirts spread to the sides
  if (lower > 0.05 && below) {
    if (spine) b.part('fin', { on: spine, from: 0.3, to: 1, theta: Math.PI, height: [0.08, 0.12, 0.13, 0.12].map(v => v * lower * k), lean: 0.3, pleats: Math.round(14 * pleats), pleat: 0.035, scallop: 0.06 })
    if (tail) b.part('fin', { on: tail, from: 0, to: 0.85, theta: Math.PI, height: [0.13, 0.11, 0.06, 0.02].map(v => v * lower * k), lean: 0.4, pleats: Math.round(14 * pleats), pleat: 0.03, scallop: 0.05 })
  } else if (lower > 0.05) for (const s of [1, -1]) {
    if (spine) b.part('fin', { on: spine, from: 0, to: 0.96, theta: s * 1.58, height: [0.13, 0.17, 0.15, 0.1].map(v => v * lower * k), lean: 0.35, pleats: Math.round(20 * pleats), pleat: 0.035, scallop: 0.06 })
    if (tail) b.part('fin', { on: tail, from: 0, to: 0.5, theta: s * 1.75, height: [0.08, 0.05, 0.015].map(v => v * lower * k), lean: 0.4, pleats: Math.round(9 * pleats), pleat: 0.03, scallop: 0.05 })
  }
}

export default defineModule({
  id: 'serpent-coil',
  slot: 'whole',
  tags: ['serpent', 'legless', 'worm'],
  fits(d) { return d.plan === 'serpent' ? 0.97 : d.plan === 'swimmer' && d.body?.form === 'eel' ? 0.9 : 0 },
  params: {
    girth: [0.85, 1.2],
    coil: [0.6, 1.4],
    head: [0.85, 1.25],
    brow: [0.7, 1.4],
    hood: [0.7, 1.3],
    fins: [0.6, 1.3],
    pleats: [0.7, 1.4],
    whip: [0.6, 1.5]
  },
  why(d) { return d.body?.form === 'worm' ? 'a blunt, armoured head pushes through soil' : 'it rises in an S to strike from its coils' },

  grow(b, parts, d, ctx) {
    const P = ctx.params, g = ctx.g, allo = ctx.allo, Bd = d.body ?? {}, worm = Bd.form === 'worm', eel = d.plan === 'swimmer'
    const water = eel || d.domain === 'sea' || d.domain === 'marsh'
    // thickness from the design's length-to-girth ratio; the layout stays one length
    // an eel's design length is a body proportion, not a ratio: it gets a moray's girth
    const ratio = eel ? 10 : Bd.length ?? 9.5
    // a burrower is a caecilian, not a grub: slim, however thick the design asks
    const R = Math.min(worm ? 0.085 : 0.13, clamp(0.082 * (11 / ratio) ** 0.85, 0.06, 0.13) * (eel ? 1 : Bd.girth ?? 1) * P.girth * g('body.bulk')), lie = R * 0.85 + (eel ? 0.35 : 0)
    const CV = (eel ? 0.45 : Bd.curve ?? 1) * P.coil * (worm ? 0.6 : 1), raise = worm || eel ? 0 : clamp(Bd.raise ?? 0, 0, 0.35)
    // trunk on the ground in an S: rump (t 0) to the base of the forebody (t 1)
    const TR = worm ? [0.96, 1, 1, 1, 0.98, 0.96] : [0.9, 1, 1, 0.98, 0.94, 0.9]
    const tz = [-0.86, -0.68, -0.48, -0.28, -0.12, 0], tx = [0.1, 0.34, 0.3, -0.06, -0.16, 0].map(x => x * CV)
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 12, points: tz.map((z, i) => [tx[i], TR[i] * lie, z]), radius: TR.map(v => v * R), width: 1.18, height: 0.85, square: worm ? 0.05 : 0.15, soft: 1 })
    // forebody: an S that leaves the ground forward, swings back and carries the head forward;
    // a low hunter keeps it near the ground, a little raised
    const H = lerp(0.14, 0.86, raise / 0.32) * (worm ? 0.4 : 1), up = raise > 0.08
    const n = up
      ? [[0, lie, 0], [0, lie + 0.012 * H, 0.14], [0, 0.3 * H, 0.19], [0, 0.56 * H, 0.0], [0, 0.76 * H, -0.12], [0, 0.93 * H, -0.06], [0, H, 0.08]]
      : [[0, lie, 0], [0.02 * CV, lie * 1.02, 0.12], [0.04 * CV, lie * 1.1, 0.24], [0.02 * CV, lie + 0.4 * H, 0.34], [0, lie + 0.7 * H, 0.42], [0, lie + 0.8 * H, 0.5]]
    const NR = up ? [0.95, 0.92, 0.88, 0.85, 0.84, 0.8, 0.64] : [0.9, 0.86, 0.82, 0.76, 0.7, 0.64]
    const hooded = up && !water ? 1 : 0
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: up ? 10 : 6, points: n, radius: NR.map(v => v * R * (worm ? 1.08 : 1)),
      width: up ? [1.18, 1.25, 1.35, 1.42, 1.48, 1.5, 1.28] : 1.18, height: 0.8, up: up ? [0, 0.42, -0.906] : undefined, blend: 0.05, soft: 1, limits: [{ max: 0.6, twist: 0.3 }] })
    // tail: on back in a long curve to a whip that lifts at the tip, or a short blunt end on a worm
    const TL = (worm ? 0.55 : 1) * g('tail.length') ** 0.5, W = worm ? 0.5 : P.whip, z0 = tz[0]
    const low = eel ? [0.98, 0.96, 0.95, 0.94] : [0.92, 0.8, 0.62, 0]
    const tp = [[tx[0], TR[0] * lie, z0], [-0.16 * CV, lie * low[0], z0 - 0.3 * TL], [-0.3 * CV, lie * low[1], z0 - 0.62 * TL], [-0.12 * CV, lie * low[2], z0 - 0.9 * TL], [0.16 * CV, worm ? lie * 0.6 : eel ? lie * 0.95 : 0.045, z0 - (1.08 + 0.1 * W) * TL], [0.28 * CV, worm ? lie * 0.6 : eel ? lie * 0.97 : 0.1 + 0.05 * W, z0 - (1.2 + 0.2 * W) * TL]]
    const tr = worm ? [0.95, 0.92, 0.88, 0.82, 0.72, 0.5] : [0.92, 0.8, 0.62, 0.44, 0.24, 0.07]
    const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 12, points: tp, radius: tr.map(v => v * R), width: [1.18, 1.14, 1.06, 1, 1, 1], height: [0.85, 0.85, 0.9, 0.95, 1, 1],
      blend: 0.04, soft: 1, limits: [{ max: 0.5, twist: 0.15 }] })
    // belly plates: a flat keel the length of the trunk, and creases across it
    b.mass({ on: spine, shape: 'box', at: [0.02 * CV, lie - R * 0.6, -0.43], r: [R * 0.95, R * 0.28, 0.42], round: R * 0.25, blend: R * 0.4 })
    if (worm) for (let i = 0; i < 22; i++) {
      // annuli: rings of soft grooves round the whole body
      const on = i < 14 ? spine : tail, t = i < 14 ? i / 13 : (i - 13) / 9 * 0.85
      b.carve({ on, shape: 'crease', at: on.skin(t, 1.2), to: on.skin(t, -1.2), r: R * 0.12, depth: R * 0.06 })
    }

    // head: arrowhead for hunters, blunt shovel for burrowers, broad for a filtering marsh snake
    const HS = P.head * g('head.size') * (allo.head ?? 1)
    const look = eyeLook(d)
    let h
    if (worm) h = bluntHead(b, neck, { length: R * 3 * HS, width: 1, look, rng: ctx.rng('serpent/head') })
    // a grazing or filtering snake keeps the arrowhead but broad, blunt and fangless
    else h = viperHead(b, neck, { length: R * 3.65 * HS, width: d.diet === 'meat' ? 1.08 : d.diet === 'plant' || d.diet === 'filter' ? 1.2 : 0.95, muzzle: d.diet === 'meat' ? 1 : 0.82, brow: P.brow * (d.diet === 'meat' ? 1 : 0.7), fangs: d.diet === 'meat' ? 1 : 0, eye: d.life?.sense === 'sight' ? 1.15 : 0.95, pitch: up ? 0.16 : 0.08, look, allo, rng: ctx.rng('serpent/head') })

    // hood and curtains, when its life calls for them
    const bluff = d.hero === 'frill' || d.hero === 'crest' || d.life?.defend === 'bluff'
    if (hooded && bluff) hoodOn(b, neck, { size: P.hood * (allo.appendage ?? 1) * h.HL / 0.3 * 0.72, t: 0.72, span: 1, cup: 0.5, theta: (ctx.rng('serpent/asym').next() - 0.5) * 0.12 })
    const fins = water ? Math.max(Bd.fins ?? 0, 0.6) * P.fins : 0
    if (fins > 0.05) curtains(b, { neck, spine, tail, height: fins, lower: eel ? fins * 0.7 : d.domain === 'marsh' && d.hero === 'fin-curtains' ? fins * 0.45 : 0, below: eel, pleats: P.pleats, R })

    b.socket('strike', { on: h.head, at: h.P(0, -0.05, 1), dir: h.frame.F })
    b.socket('saddle', { on: spine, t: 0.6, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.5 })
    if (!eel) b.drive('slither', { mode: worm ? 'concertina' : 'serpentine', amplitude: 0.08, wavelength: 0.45, raise: up ? clamp(0.28 * H / 0.86, 0.12, 0.4) : 0, rear: 1.2, sway: 1 })
    if (water) b.drive('undulate', { plane: 'side', from: 0.15, amplitude: 0.09 })
    if (bluff && up) b.info.signature = { phases: [
      { name: 'flare', dur: 0.5, f: 1.4, z: 1, goal: { frill: 1, neck: -0.25, head: -0.1, alert: 1, puff: 0.3 } },
      { name: 'sway', dur: 1.4, f: 1.2, z: 0.8, goal: { frill: 1, neck: -0.25, alert: 1 }, wobble: { neckYaw: [0.18, 0.7], headRoll: [0.08, 0.7] } },
      { name: 'strike', dur: 0.22, f: 5, z: 0.45, goal: { frill: 1, strike: 1, jaw: 1, lunge: 0.12 }, emit: 'hit' },
      { name: 'recover', dur: 0.9, f: 1, z: 1, goal: { frill: 0.4 } }
    ] }
    const scaled = d.skin?.covering === 'scale' || d.skin?.covering === 'plate' || d.skin?.covering === 'hide'
    const skin = worm ? { covering: { base: 'slick', roughness: 0.6, clearcoat: 0.2, reliefs: [['fold', 0.02, 0.8, 'body'], ['pore', 0.003, 0.4, 'all']] } }
      : scaled || !water ? { covering: { base: 'scale', iridescence: 0.15, reliefs: [['shingle', 0.012, 0.9, 'back'], ['scute', 0.03, 0.85, 'belly'], ['fold', 0.03, 0.4, 'folds']] } } : {}
    skin.palette = { ...eyePalette(d), ...skin.palette }
    return { body: { spine, L: 1, type: 'serpent', tail: { pos: tp[0], dir: [0, 0, -1], r: R, t: 0 } }, neck, head: h.head, tail, limbs: [], skin, end: { ground: false } }
  }
})
