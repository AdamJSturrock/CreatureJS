// Shelled animals: a body that can withdraw into a hard house. Two starting points:
//   tortoise  a domed carapace over a flat plastron, pillar legs at the openings, a neck that folds back
//   snail     a soft foot on the ground under a coiled shell, eyes on stalks
// The shell is a few large forms (a dome, a rim, a flat underside; or a coil of tapering whorls), so a
// whole animal stays inside the shape budget.

import { add, sub, scale, mad, norm, lerp, clamp, qEuler, cross } from '../core/math.js'
import { face } from './plans.js'
import * as kit from '../clades/kit/index.js'

const TAU = Math.PI * 2

/**
 * The shelled part of a design.
 * @param {object} T  an Rng
 * @param {object} L  the life
 * @param {object} why  reasons, filled in here
 */
export function shellBody(T, L, why) {
  const form = L.form ?? (L.size < 0.6 && L.diet !== 'meat' ? (T.chance(0.6) ? 'snail' : 'tortoise') : T.chance(0.2) ? 'snail' : 'tortoise')
  const u = (a, b) => +T.range(a, b).toFixed(3)
  why.body = form === 'snail'
    ? 'it carries its house on its back and draws its soft foot into the coil when threatened'
    : 'a domed shell is its fortress: head and legs fold inside it'
  if (form === 'snail') return { legs: 0, form, tail: false, fields: { body: { form, coil: u(0.8, 1.25), whorls: 3, height: u(0.85, 1.2), foot: u(0.9, 1.15), hand: T.chance(0.85) ? 1 : -1 }, covering: 'slick', head: 'flat' } }
  return { legs: 4, form, tail: false, fields: { body: { form, dome: u(0.75, 1.15), breadth: u(0.9, 1.15), legs: u(0.22, 0.32), neck: u(0.28, 0.42), rim: u(0.4, 1) }, covering: 'plate', head: T.pick(['casque', 'flat', 'serpent']) } }
}

/** Grow a shelled animal. Builder units: the shell is about 1 long. */
export function shelled(b, d, g, ctx) {
  return d.body.form === 'snail' ? snail(b, d, g, ctx) : tortoise(b, d, g, ctx)
}

function tortoise(b, d, g, ctx) {
  const B = d.body, P = B.legs * g('legs.length'), W = B.breadth * g('body.bulk'), D = 0.36 * B.dome
  // a short spine under the shell carries everything
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 3, points: [[0, P + 0.08, -0.42], [0, P + 0.1, 0], [0, P + 0.08, 0.42]], radius: 0.1, width: 1.4 * W, height: 0.8, soft: 1, limits: [{ max: 0.08 }] })
  // the carapace: a high dome, a rim that overhangs the limbs, and a flat plastron underneath
  b.mass({ on: spine, at: [0, P + 0.05, -0.01], r: [0.4 * W, D + 0.05, 0.5], blend: 0.03 })
  b.mass({ on: spine, at: [0, P + 0.06, 0], r: [0.45 * W, 0.045 + 0.03 * B.rim, 0.54], blend: 0.03 })
  b.mass({ on: spine, shape: 'box', at: [0, P + 0.02, 0], r: [0.36 * W, 0.05, 0.44], round: 0.04, blend: 0.03 })
  // nothing of the shell below the plastron: the legs carry it clear of the ground
  b.carve({ on: spine, shape: 'box', at: [0, P - 0.5, 0], r: [1, 0.5 - 0.01, 1], round: 0.02 })
  // the openings at shoulder and hip, where head and legs withdraw
  b.carve({ on: spine, at: [0, P + 0.1, 0.52], r: [0.2 * W, 0.08, 0.08] })
  const at = (z, s) => ({ pos: [s * 0.27 * W, P + 0.06, z], t: clamp((z + 0.42) / 0.84), r: 0.06 })
  const body = { spine, L: 1, type: 'tortoise', bulk: { fore: 1, hind: 1 }, hip: s => at(-0.3, s), shoulder: s => at(0.3, s), girdle: (t, s) => at(lerp(-0.3, 0.3, t), s),
    neck: { pos: [0, P + 0.1, 0.44], dir: [0, 0.2, 1], r: 0.07, t: 1 }, tail: { pos: [0, P + 0.07, -0.46], dir: [0, -0.3, -1], r: 0.05, t: 0 } }
  const limbs = []
  for (const where of ['fore', 'hind']) for (const s of [1, -1]) {
    // scaly columns: their muscle is the chain's own profile, no dressing
    limbs.push(kit.limb(b, body, { type: 'pillar', at: where, side: s, thick: 0.8, splay: 0.6, muscle: 0, order: where === 'fore' ? 0 : 2 }, ctx))
  }
  const nl = B.neck * g('neck.length'), n0 = body.neck.pos
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 4, points: [n0, add(n0, [0, nl * 0.25, nl * 0.5]), add(n0, [0, nl * 0.45, nl])], radius: [0.075, 0.062, 0.055], width: 1.15, height: 0.95, blend: 0.04, limits: [{ max: 0.9, twist: 0.4 }] })
  const h = face(b, d, g, ctx, neck, { length: 0.2 * g('head.size'), pitch: 0.15 })
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 3, points: [body.tail.pos, add(body.tail.pos, [0, -0.04, -0.08]), add(body.tail.pos, [0, -0.07, -0.14])], radius: [0.045, 0.03, 0.008], blend: 0.03, limits: [{ max: 0.5 }] })
  // the parts it can draw inside the shell, for the life layer
  b.info.shell = { withdraw: ['neck', ...limbs.map(l => l.chain.name), 'tail'], into: 'spine' }
  b.info.gait = { style: 'quadruped' }
  return { body, limbs, neck, head: h.head, tail, end: {} }
}

function snail(b, d, g, ctx) {
  const B = d.body, F = B.foot * g('body.bulk'), R = 0.11 * F
  // the foot: long, flat and wide on the ground, rising a little at the head
  const pts = [[0, R * 0.45, -0.5], [0, R * 0.5, -0.2], [0, R * 0.55, 0.1], [0, R * 0.7, 0.32], [0, R * 1.3, 0.46]]
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 8, points: pts, radius: [R * 0.4, R * 0.85, R, R * 0.9, R * 0.75], width: 1.7, height: 0.5, square: 0.2, soft: 1, limits: [{ max: 0.35, twist: 0.15 }] })
  // the coiled shell: whorls that shrink along a logarithmic spiral, wound to one side
  // three turns: past that the inner whorls are thinner than the mesh can keep apart and close into loops
  const whorls = Math.min(3, B.whorls), turns = whorls * 0.95, base = [0, R * 0.9, -0.05], S = 0.3 * B.coil, hand = B.hand
  let prev = null
  const steps = Math.round(turns * 10)
  for (let i = 0; i <= steps; i++) {
    // ten samples a turn, or the coil is a polygon. Each turn shrinks by about half so it sits inside
    // the one before, and the tube is half the spiral's radius, or the coil melts into a bean. The
    // largest whorl rests on the foot.
    const f = i / steps, a = Math.PI + f * turns * TAU, k = Math.exp(-f * turns * 0.62), rad = S * k
    // the coil stands on edge over the foot; its axis leans to the side the shell is wound
    const p = add(base, [hand * f * S * 0.3, S * 1.45 + Math.cos(a) * rad, -Math.sin(a) * rad * B.height])
    const r = rad * 0.5
    if (prev) b.mass({ on: spine, shape: 'capsule', at: prev.p, to: p, r: [prev.r, r], blend: r * 0.3 })
    // the suture, where each whorl meets the one inside it: a shallow groove on both faces of the coil
    // (only on the outer turns: on the last, thin whorls a groove would cut right through)
    if (prev && i > 10 && i % 2 === 0 && f < 0.7) for (const side of [1, -1]) {
      const at = (q, rr, aa, kk) => add(base, [hand * q * S * 0.3 + side * rr * 0.82, S * 1.45 + Math.cos(aa) * S * kk * 0.68, -Math.sin(aa) * S * kk * 0.68 * B.height])
      const fa = (i - 2) / steps
      b.carve({ on: spine, shape: 'crease', at: at(fa, prev.r, Math.PI + fa * turns * TAU, Math.exp(-fa * turns * 0.62)), to: at(f, r, a, k), r: r * 0.16, depth: r * 0.1 })
    }
    prev = { p, r }
  }
  // the apex fills the middle of the coil, which would otherwise be a hole through the shell
  b.mass({ on: spine, at: add(base, [hand * S * 0.3, S * 1.45, 0]), r: S * Math.exp(-turns * 0.62) * 1.6, blend: S * 0.05 })
  // head: two eyes on tall stalks and two short feelers below
  const tip = spine.point(1), up = [0, 1, 0.25]
  b.pair((s, n) => {
    const root = add(tip, [s * R * 0.35, R * 0.2, 0]), len = 0.24 * B.height * g('head.size')
    const stalk = b.chain({ name: 'stalk' + n, role: 'stalk', on: spine, at: 1, joints: 4, points: [root, add(root, [s * len * 0.12, len * 0.5, len * 0.12]), add(root, [s * len * 0.2, len, len * 0.22])], radius: [R * 0.16, R * 0.11, R * 0.1], build: 'sweep', blend: R * 0.1, limits: [{ max: 0.7 }] })
    const end = stalk.point(1), dir = norm([s * 0.5, 0.15, 1])
    b.part('eye', { on: stalk, at: mad(end, dir, R * 0.02), dir, radius: R * 0.16, side: s, form: 'camera', pupil: 'round', joint: stalk.tip })
    const froot = add(tip, [s * R * 0.4, -R * 0.1, R * 0.15])
    b.chain({ name: 'feeler' + n, role: 'antenna', on: spine, at: 1, joints: 3, points: [froot, add(froot, [s * 0.03, -0.01, 0.06]), add(froot, [s * 0.06, -0.03, 0.1])], radius: [R * 0.12, R * 0.08, R * 0.04], build: 'sweep', blend: R * 0.06, limits: [{ max: 0.6 }] })
  })
  b.socket('mouth', { on: spine, t: 1, at: add(tip, [0, -R * 0.4, R * 0.2]) })
  b.socket('eyes', { on: spine, t: 1, at: add(tip, [0, R * 1.2, R * 0.3]) })
  b.info.shell = { withdraw: ['stalk.L', 'stalk.R', 'feeler.L', 'feeler.R', 'spine'], into: 'spine' }
  // a snail glides on a wave along its foot
  b.drive('slither', { mode: 'concertina', amplitude: 0.01, wavelength: 0.3 })
  return { body: { spine, L: 1 }, limbs: [], head: null, end: { ground: false } }
}
