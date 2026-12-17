// Growers for each wild body plan. A grower lays the trunk, limbs, neck, head and tail of one plan
// from a design and returns what it grew, so modules can attach to it. Builder units: the animal is
// about 1 long; the plan is scaled to metres at the end.

import * as kit from '../clades/kit/index.js'
import { head as growHead } from '../clades/kit/head.js'
import { add, sub, scale, mad, norm, lerp, clamp, qEuler } from '../core/math.js'
import { bipedHip } from './judge.js'
import { upright } from './upright.js'
import { shelled } from './shell.js'

const TAU = Math.PI * 2

/** The head of a design on a chain, with stalked eyes and feelers when the design asks. */
export function face(b, d, g, ctx, on, o = {}) {
  const H = d.head, eyes = H.stalks ? { kind: 'stalk', stalk: 0.4 } : H.family === 'insect' ? { kind: 'compound' } : { pairs: H.pairs }
  // head.depth and head.eyeSize are optional: tall skulls and big night eyes (src/wild/variety.js)
  if (H.eyeSize) eyes.size = H.eyeSize
  const h = growHead(b, {
    on, name: o.name, origin: o.origin, pitch: o.pitch, family: H.family, length: o.length, width: H.width, muzzle: H.muzzle, depth: H.depth,
    temper: H.temper, diet: H.diet, eyes, allo: ctx.allo, rng: ctx.rng('head' + (o.name ?? ''))
  })
  if (H.feelers > 0) {
    // long touch feelers from above the nostrils, for an animal that finds its way in the dark
    b.pair((s, n) => {
      const base = h.surf(0.85, s * 0.6, 0.95), len = (o.length ?? 0.3) * 2.2 * H.feelers, dir = norm(h.dir(s * 0.45, 0.35, 1))
      const pts = [base, mad(base, dir, len * 0.4), mad(mad(base, dir, len * 0.75), h.dir(s, -0.2, 0), len * 0.12), mad(mad(base, dir, len), h.dir(s, -0.5, -0.2), len * 0.25)]
      b.chain({ name: `${o.name ?? 'head'}.feeler${n}`, role: 'antenna', on: h.head, at: 0.85, joints: 5, points: pts, radius: [0.012, 0.008, 0.005, 0.002].map(r => r * (o.length ?? 0.3) * 4), build: 'sweep', blend: 0.004, limits: [{ max: 0.5 }] })
    })
  }
  return h
}

// A body the kit's limb() and tail() can hang from, for trunks the kit did not make.
function pseudoBody(spine, L, at) {
  return {
    spine, L, type: 'custom', bulk: { fore: 1, hind: 1 },
    girdle: at, hip: s => at(0.12, s), shoulder: s => at(0.85, s),
    neck: { pos: spine.point(1), dir: spine.dir(1), r: spine.radiusAt(1), t: 1 },
    tail: { pos: spine.point(0), dir: scale(spine.dir(0), -1), r: spine.radiusAt(0), t: 0 }
  }
}

// --- legs ------------------------------------------------------------------

/** Quadrupeds, bipeds, hexapods, octopods, many-legged crawlers and centaurs. */
export function legged(b, d, g, ctx) {
  // Folds on giants are carried by the skin's relief: one crease per joint, never stacked rucks, so
  // a big body is not lumps on lumps (the shape budget in wild.js)
  ctx = { ...ctx, allo: { ...ctx.allo, terrain: Math.min(ctx.allo?.terrain ?? 0, 0.15) } }
  const leg = g('legs.thick'), by = at => d.limbs.find(l => l.at === at)
  // the leanest body (ctx.lean 2) carries every limb's muscle in its profile, with no dressing
  const opt = l => l && ({ type: l.type, thick: l.thick * leg, reach: l.reach, crouch: d.crouch, ...(ctx.lean >= 2 ? { muscle: 0 } : {}) })
  const torso = { ...d.torso }
  for (const k in torso) if (torso[k] === undefined) delete torso[k]
  // one hanging fold and a few belly pleats read as weight; more read as lumps. A lean body (over the
  // shape budget at first) has none, and no rib lines or keel
  torso.folds = ctx.lean ? 0 : Math.min(torso.folds ?? 0.3, 0.3); torso.pleats = ctx.lean ? 0 : Math.min(torso.pleats ?? 0.2, 0.2)
  if (ctx.lean) Object.assign(torso, { ribs: 0, keel: 0 })
  const fore = by('fore'), arms = by('arms'), mids = d.limbs.filter(l => typeof l.at === 'number'), legs = d.legLength * g('legs.length')
  let body, limbs = []
  const twoLegs = !d.limbs.some(l => l.job === 'leg' && l.at !== 'hind')
  if (twoLegs) {
    // On two legs the hips sit under the weight, ahead of the rump, so the animal can stand
    const hind = by('hind'), t = { ...torso, slope: torso.slope ?? 0.1, tuck: torso.tuck ?? 0.7 }
    if (hind.type === 'stilt') Object.assign(t, { depth: 0.36, breadth: 0.8 })
    if (hind.type === 'hopper') t.slope = Math.max(t.slope, 0.2)
    body = kit.torso(b, { ...t, hip: legs }, ctx)
    const z = bipedHip(d), at = clamp((z + 0.62) / 1.18, 0, 0.5)
    for (const s of [1, -1]) {
      const hip = body.hip(s), g = body.girdle(at, s)
      limbs.push(kit.limb(b, body, { at: 'hind', order: 2, ...opt(hind), side: s, root: { pos: [hip.pos[0], hip.pos[1], Math.max(hip.pos[2], g.pos[2])], t: Math.max(hip.t, g.t), r: hip.r } }, ctx))
    }
    if (fore) limbs.push(...kit.pair(b, body, { at: 'fore', order: 0, ...opt(fore) }, ctx))
  } else if (fore && d.asym?.part === 'claw') {
    // one great claw: the front pair is grown one side at a time, one arm far heavier than the other
    body = kit.torso(b, { ...torso, hip: legs }, ctx)
    limbs.push(...kit.pair(b, body, { at: 'hind', order: 2, ...opt(by('hind')) }, ctx))
    for (const s of [1, -1]) {
      const big = s === d.asym.side, o = opt(fore)
      limbs.push(kit.limb(b, body, { ...o, at: 'fore', order: 0, side: s, thick: o.thick * (big ? d.asym.k : 1 / Math.sqrt(d.asym.k)), reach: (o.reach ?? 0.55) * (big ? 1.25 : 0.85) }, ctx))
    }
  } else if (fore) {
    const out = kit.build(b, { torso, hind: opt(by('hind')), fore: opt(fore), legs }, ctx)
    body = out.body; limbs.push(...out.hind, ...out.fore)
  } else {
    // two legs, or a centaur whose front pair walks: lay the torso, then the walking pairs
    const t = { ...torso }
    if (d.plan === 'biped') { t.slope = t.slope ?? 0.08; t.tuck = t.tuck ?? 0.7 }
    body = kit.torso(b, { ...t, hip: legs }, ctx)
    limbs.push(...kit.pair(b, body, { at: 'hind', order: 2, ...opt(by('hind')) }, ctx))
    if (arms) limbs.push(...kit.pair(b, body, { at: 'fore', order: 0, ...opt(by('hind')), thick: by('hind').thick * leg * 0.92, ...(ctx.lean ? { muscle: 0 } : {}) }, ctx))
  }
  // a lean body keeps the muscle dressing on its main walking legs only
  const spare = ctx.lean ? { muscle: 0 } : {}
  mids.forEach((l, i) => limbs.push(...kit.pair(b, body, { ...opt(l), ...spare, at: l.at, name: 'mid' + (i || ''), order: 1 }, ctx)))
  let neckOn = body, out = { body, limbs }
  if (arms) {
    // a centaur: the chest rises from the shoulders, carries the arms, then the neck and head
    // a second, upright torso: a broad ribcage under wide shoulders, narrowing to the neck
    const L = body.L, base = body.neck.pos, rise = 0.5 * L
    const pts = [base, mad(base, [0, 0.7, 0.6], rise * 0.3), mad(base, [0, 0.95, 0.35], rise * 0.68), mad(base, [0, 1, 0.12], rise)]
    const r0 = body.neck.r * 1.7
    const chest = b.chain({ name: 'chest', role: 'neck', on: body.spine, at: 1, joints: 3, points: pts, radius: [r0, r0 * 1.05, r0 * 0.95, r0 * 0.6], width: [1.15, 1.35, 1.45, 1.1], height: [1, 0.85, 0.75, 0.8], blend: r0 * 0.9, limits: [{ max: 0.4, twist: 0.3 }] })
    if (!ctx.lean) b.mass({ on: chest, at: mad(chest.point(0.5), [0, 0, 1], r0 * 0.4), r: [r0 * 1.1, r0 * 1.0, r0 * 0.75], blend: r0 * 0.5 })
    const at = (t, s) => { const f = chest.frame(t); return { pos: mad(mad(f.pos, f.side, s * chest.radiusAt(t) * chest.widthAt(t) * 0.82), f.up, chest.radiusAt(t) * 0.1), t, r: chest.radiusAt(t) * 0.5 } }
    const cb = { ...pseudoBody(chest, L, at), shoulder: s => ({ ...at(0.8, s), pos: add(chest.point(0.8), [s * r0 * 1.4, -r0 * 0.15, 0]) }) }
    limbs.push(...kit.pair(b, cb, { at: 'fore', name: 'arm', type: arms.type, thick: arms.thick * leg * (arms.type === 'knuckle' ? 0.85 : 1.25), reach: arms.reach ?? 1, order: 0, ...spare }, ctx))
    neckOn = { ...body, spine: chest, neck: { pos: chest.point(1), dir: chest.dir(1), r: r0 * 0.6, t: 1 } }
  }
  const nopt = { ...d.neck, length: d.neck.length * g('neck.length'), pleats: 0, folds: ctx.lean ? 0 : Math.min(d.neck.folds ?? 0.3, 0.3), ...(ctx.lean ? { crest: 0 } : {}) }
  // a second head costs as many shapes as a whole small animal: the leanest body keeps one
  if ((d.head.count ?? 1) > 1 && ctx.lean >= 2) b.info.dropped = [...(b.info.dropped ?? []), 'second head']
  if ((d.head.count ?? 1) > 1 && !(ctx.lean >= 2)) {
    // two necks from one pair of shoulders, each carrying a head
    const off = s => ({ ...neckOn, neck: { ...neckOn.neck, pos: add(neckOn.neck.pos, [s * neckOn.neck.r * 0.95, 0, 0]) } })
    const thin = { ...nopt, thick: (nopt.thick ?? 1) * 0.72 }, b2 = twin(b, '2')
    const n1 = kit.neck(b, off(1), thin, ctx), n2 = kit.neck(b2, off(-1), thin, ctx)
    out.neck = n1.chain
    out.head = heads(b, d, g, ctx, neckOn, n1, body.L)
    heads(b2, d, g, ctx, neckOn, n2, body.L)
  } else {
    const neck = kit.neck(b, neckOn, nopt, ctx)
    out.neck = neck.chain
    out.head = heads(b, d, g, ctx, neckOn, neck, body.L)
  }
  if (d.tail) out.tail = kit.tail(b, body, { ...d.tail, length: d.tail.length * g('tail.length'), ignoreSize: true }, ctx).chain
  if (d.plan === 'segmented' && d.tail === null) out.tail = null
  if (d.limbs.some(l => l.job === 'fly')) b.drive('flap', { soar: 0.6, tandem: 0.25 })
  return out
}

// One head, or two on a forked neck.
// A builder that names everything it adds with a tag, so a second head's eyes, lids and jaw do not
// clash with the first's. Sockets get the tag too, so the first head keeps 'mouth' and 'eyes'.
function twin(b, tag) {
  const t = Object.create(b), rename = n => /\.(L|R)$/.test(n) ? n.slice(0, -2) + tag + n.slice(-2) : n + tag
  t.chain = spec => b.chain({ ...spec, name: rename(spec.name ?? 'head') })
  t.socket = (name, o) => b.socket(name + tag, o)
  return t
}

function heads(b, d, g, ctx, body, neck, L) {
  // the leanest body keeps one pair of eyes: each extra pair cuts about six more shapes
  if (ctx.lean >= 2 && d.head.pairs > 1) d = { ...d, head: { ...d.head, pairs: 1 } }
  const length = L * d.head.length * g('head.size') * (ctx.allo.head ** 0.5)
  const h = face(b, d, g, ctx, neck.chain, { length })
  if (d.head.trunk > 0) {
    // a trunk from the tip of the snout: out, down, and curling back under at the end
    const len = length * 1.7 * d.head.trunk, r0 = length * 0.1, base = h.surf(0.96, 0, 0.9)
    const fw = h.dir(0, -0.3, 1), down = h.dir(0, -1, 0.25), back = h.dir(0, -0.5, -0.8)
    const pts = [base, mad(base, fw, len * 0.22), mad(mad(base, fw, len * 0.32), down, len * 0.32), mad(mad(mad(base, fw, len * 0.36), down, len * 0.62), back, len * 0.12), mad(mad(mad(base, fw, len * 0.32), down, len * 0.72), back, len * 0.3)]
    b.chain({ name: b.chains.some(c => c.name === 'trunk') ? 'trunk2' : 'trunk', role: 'trunk', on: h.head, at: 0.97, joints: 8, points: pts, radius: [r0, r0 * 0.85, r0 * 0.66, r0 * 0.5, r0 * 0.42], width: 1.05, height: 0.95, blend: r0 * 0.7, soft: 1, limits: [{ max: 0.6, twist: 0.2 }] })
  }
  return h.head
}

// --- legless -----------------------------------------------------------------

/** Serpents and worms: a long body on the ground in an S, the forebody raised by `raise`. */
export function serpent(b, d, g, ctx) {
  const B = d.body, worm = B.form === 'worm', ratio = B.length, R = 0.5 / ratio * B.girth * g('body.bulk'), lie = R * 0.85
  const cv = B.curve * (worm ? 0.5 : 1), raise = worm ? 0 : B.raise
  // trunk from the rump (t 0) to the front (t 1), lying in a slow S
  const tz = [-0.3, -0.16, -0.02, 0.12, 0.26, 0.38], tx = [0.05, 0.11, 0.06, -0.06, -0.08, 0].map(x => x * cv)
  const TR = worm ? [0.95, 1, 1, 1, 1, 0.98] : [0.86, 0.95, 1, 1, 0.96, 0.88]
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 10, points: tz.map((z, i) => [tx[i], TR[i] * lie, z]), radius: TR.map(r => r * R), width: 1.18, height: 0.86, square: worm ? 0.05 : 0.15, soft: 1 })
  // belly scutes: a flat keel along the underside
  b.mass({ on: spine, shape: 'box', at: [0, lie * 0.35, 0.04], r: [R * 0.95, R * 0.3, 0.32], round: R * 0.25, blend: R * 0.4 })
  // the tail thins to a point and lifts a little at the tip
  const TL = 0.62 * g('tail.length') ** 0.5, z0 = tz[0], tp = [[tx[0], TR[0] * lie, z0], [-0.1 * cv, lie * 0.9, z0 - 0.22 * TL], [-0.12 * cv, lie * 0.78, z0 - 0.45 * TL], [0.02 * cv, lie * 0.6, z0 - 0.68 * TL], [0.1 * cv, lie * 0.45, z0 - 0.88 * TL], [0.08 * cv, lie * 0.5, z0 - TL]]
  const tr = worm ? [0.95, 0.92, 0.88, 0.8, 0.7, 0.5] : [0.86, 0.74, 0.58, 0.4, 0.22, 0.06]
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 10, points: tp, radius: tr.map(r => r * R), width: 1.15, height: 0.88, blend: R * 0.5, soft: 1, limits: [{ max: 0.5, twist: 0.15 }] })
  // the forebody: raised in an S like a cobra, or low and reaching
  const front = spine.point(1), Hh = raise, NL = 0.16 + raise * 0.4
  const np = Hh > 0.05
    ? [front, mad(front, [0, 0.06, 1], NL * 0.3), add(front, [0, Hh * 0.45, NL * 0.45]), add(front, [0, Hh * 0.85, NL * 0.4]), add(front, [0, Hh, NL * 0.6])]
    : [front, add(front, [0.01 * cv, 0, NL * 0.35]), add(front, [-0.01 * cv, lie * 0.15, NL * 0.7]), add(front, [0, lie * 0.3, NL])]
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: Hh > 0.05 ? 8 : 5, points: np, radius: np.map((_, i) => R * lerp(0.88, worm ? 0.9 : 0.66, i / (np.length - 1))), width: 1.2, height: 0.86, blend: R * 0.5, soft: 1, limits: [{ max: 0.6, twist: 0.3 }] })
  // a hood behind the head of a rearing hunter
  if (Hh > 0.12 && (d.hero === 'frill' || d.hero === 'crest')) b.pair(s => b.mass({ on: neck, at: mad(neck.point(0.78), [s, 0, 0], R * 0.9), r: [R * 1.2, R * 1.4, R * 0.25], rot: qEuler(0.3, 0, s * 0.25), blend: R * 0.6 }))
  if (worm) {
    // annuli: shallow grooves ringing the body, closer together towards the tail
    for (const [c, n] of [[spine, 11], [tail, 9], [neck, 4]]) for (let i = 1; i < n; i++) {
      const t = i / n, ring = []
      for (let k = 0; k <= 6; k++) ring.push(c.skin(t, -2.4 + k * 0.8, 0.99))
      for (let k = 0; k < 6; k++) b.carve({ on: c, shape: 'crease', at: ring[k], to: ring[k + 1], r: c.radiusAt(t) * 0.12, depth: c.radiusAt(t) * 0.07 })
    }
    // a swollen saddle a third of the way back, as on an earthworm
    b.mass({ on: spine, at: spine.point(0.72), r: [R * 1.12, R * 1.0, R * 1.6], blend: R * 0.5 })
  }
  const length = Math.max(R * 2.6, 0.075 * d.head.length / 0.6) * g('head.size')
  const h = face(b, d, g, ctx, neck, { length, pitch: Hh > 0.05 ? 0.35 : 0.06 })
  if (B.fins > 0) kit.sail(b, { on: spine, from: 0.05, to: 0.95, height: R * 1.4 * B.fins, rays: 14, shape: 'flat', lean: 0.6 }, ctx)
  const sea = d.domain === 'sea'
  b.drive(sea ? 'undulate' : 'slither', sea ? { plane: 'side', from: 0.05, amplitude: 0.09 } : { mode: worm ? 'concertina' : 'serpentine', amplitude: 0.08, wavelength: 0.45, raise: Hh > 0.05 ? clamp(Hh * 1.4, 0, 0.35) : 0 })
  return { body: { spine, L: 1, tail: { pos: tp[0], dir: [0, 0, -1], r: R, t: 0 } }, neck, head: h.head, tail, limbs: [], end: { ground: false } }
}

/** Swimmers: a spindle with fins. fluke (horizontal tail, like a whale), eel, ray, flipper (four oars). */
export function swimmer(b, d, g, ctx) {
  const B = d.body, form = B.form, girth = B.girth * g('body.bulk')
  const R = 0.105 * girth, Y = R * 1.8
  const W = form === 'ray' ? 2.4 : form === 'eel' ? 0.82 : 1.05, Hgt = form === 'ray' ? 0.38 : form === 'eel' ? 1.15 : 0.92
  // trunk: rump (t 0) to the back of the head (t 1), widest a little ahead of the middle
  const zs = form === 'eel' ? [-0.3, -0.12, 0.06, 0.24, 0.36] : [-0.2, -0.05, 0.1, 0.24, 0.34], prof = form === 'eel' ? [0.8, 0.92, 1, 0.98, 0.9] : [0.62, 0.88, 1, 0.96, 0.82]
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 6, points: zs.map((z, i) => [0, Y + (form === 'fluke' ? -0.01 * i : 0), z * B.length]), radius: prof.map(p => p * R), width: W, height: Hgt, square: form === 'ray' ? 0.1 : 0.05, soft: 1 })
  // a keeled back and a paler, flatter belly; a ray's disc thins to its margins
  if (form !== 'ray') b.mass({ on: spine, shape: 'wedge', at: [0, Y + R * Hgt * 0.55, -0.1 * B.length], to: [0, Y + R * Hgt * 0.65, 0.22 * B.length], r: [R * 0.35, R * 0.25, R * 0.45, R * 0.3], blend: R * 0.4 })
  else b.mass({ on: spine, at: [0, Y, 0.04], r: [R * W * 1.35, R * 0.26, R * 2.8], blend: R * 0.8 })
  // the tail stock narrows to the flukes or the whip
  const z0 = zs[0] * B.length, TL = (form === 'eel' ? 0.42 : form === 'ray' ? 0.6 : 0.32) * (d.tail?.length ?? 1)
  const tp = [[0, Y, z0], [0, Y + 0.005, z0 - TL * 0.35], [0, Y + 0.01, z0 - TL * 0.7], [0, Y + 0.012, z0 - TL]]
  const tr = form === 'ray' ? [0.4, 0.16, 0.07, 0.025] : form === 'eel' ? [0.8, 0.6, 0.4, 0.2] : [0.6, 0.36, 0.22, 0.16]
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: form === 'eel' ? 8 : 6, points: tp, radius: tr.map(r => r * R), width: form === 'fluke' ? [0.9, 0.7, 0.62, 0.7] : form === 'ray' ? 1 : 0.7, height: form === 'fluke' ? [1, 1.15, 1.25, 1] : form === 'ray' ? 1 : 1.3, blend: R * 0.5, soft: 1, limits: [{ max: 0.45, twist: 0.1 }], style: { ignoreSize: form === 'ray' } })
  if (form === 'fluke') {
    // a horizontal crescent fluke
    b.pair((s, n) => {
      const a = tp[3], pts = [a, add(a, [s * 0.09 * B.span, 0, -0.03]), add(a, [s * 0.17 * B.span, 0.004, -0.08])]
      b.chain({ name: 'fluke' + n, role: 'fin', on: tail, at: 1, joints: 2, points: pts, radius: [R * 0.18, R * 0.15, R * 0.04], width: 2.4, height: 0.22, blend: R * 0.12, limits: [{ max: 0.3 }] })
    })
  }
  if (form === 'eel') kit.sail(b, { on: tail, from: 0.05, to: 1, height: R * 0.9 * B.fins, rays: 12, shape: 'flat', lean: 0.5 }, ctx)
  // dorsal fin, set back as on a fast swimmer
  if (form === 'fluke' || form === 'flipper') kit.sail(b, { on: spine, from: 0.12, to: 0.42, height: R * 0.9 * B.fins, rays: 7, shape: 'rise', lean: 0.9 }, ctx)
  const at = (t, s) => { const f = spine.frame(t), r = spine.radiusAt(t); return { pos: mad(mad(f.pos, f.side, s * r * spine.widthAt(t) * 0.8), f.up, -r * Hgt * 0.35), t, r: r * 0.5 } }
  const body = pseudoBody(spine, 1, at), limbs = []
  if (form === 'ray') {
    // the wings are the disc: long flattened fins from the shoulder sweeping out and back
    b.pair((s, n) => {
      const r0 = at(0.75, s).pos, span = 0.42 * B.span
      const pts = [r0, add(r0, [s * span * 0.35, 0.01, -0.06]), add(r0, [s * span * 0.7, 0.02, -0.18]), add(r0, [s * span, 0.0, -0.34])]
      limbs.push({ chain: b.chain({ name: 'fore' + n, role: 'fin', on: spine, at: 0.75, joints: 4, points: pts, radius: [R * 0.7, R * 0.5, R * 0.3, R * 0.06], width: [2.4, 2.6, 2.4, 1.5], height: [0.32, 0.25, 0.22, 0.3], blend: R * 0.6, limits: [{ max: 0.8, twist: 0.3 }] }) })
    })
  } else {
    limbs.push(...kit.pair(b, body, { at: 'fore', type: 'flipper', thick: 0.9 * B.fins, reach: 0.25 * B.span, order: 0 }, ctx))
    if (form === 'flipper') limbs.push(...kit.pair(b, body, { at: 'hind', type: 'flipper', thick: 0.75 * B.fins, reach: 0.2 * B.span, order: 2 }, ctx))
  }
  let on = spine
  const out = { body, limbs, tail }
  if (d.neck.length > 0.3) {
    // a long neck on a rowing swimmer, for snapping at fish from a still body
    const f = spine.point(1), len = d.neck.length * 0.45 * g('neck.length')
    const pts = [f, add(f, [0, len * 0.12, len * 0.35]), add(f, [0, len * 0.3, len * 0.7]), add(f, [0, len * 0.38, len])]
    on = out.neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 5, points: pts, radius: [R * 0.6, R * 0.42, R * 0.32, R * 0.28], blend: R * 0.5, limits: [{ max: 0.5, twist: 0.3 }] })
  }
  const length = (form === 'eel' ? 0.16 : form === 'ray' ? 0.12 : out.neck ? 0.11 : 0.24) * B.length * g('head.size')
  out.head = face(b, d, g, ctx, on, { length, pitch: 0.04 }).head
  b.drive(form === 'ray' ? 'ray' : form === 'flipper' ? 'row' : 'undulate', form === 'fluke' ? { plane: 'vertical', from: 0.5, amplitude: 0.1 } : form === 'eel' ? { plane: 'side', from: 0.05, amplitude: 0.1 } : { glide: 0.5 })
  if (form === 'flipper') b.drive('undulate', { plane: 'side', from: 0.7, amplitude: 0.03 })
  return { ...out, end: { ground: false } }
}

/** Radial walkers and swimmers: a domed mantle on a ring of arms joined by webs at the root. */
export function radial(b, d, g, ctx) {
  const B = d.body, n = B.arms, sea = d.domain === 'sea'
  // a small mantle: the arms are the animal
  const body = kit.torso(b, { type: 'dome', length: 0.62, breadth: 0.9, depth: 0.42 * B.dome, rim: 0.4, hip: sea ? 0.3 : 0.2 }, ctx)
  const limbs = []
  for (let i = 0; i < n; i++) {
    // one arm points back when the count is odd, so the animal still has a front
    const a = (i + (n % 2 ? 0 : 0.5)) / n * TAU + Math.PI / n * (n % 2 ? 1 : 0) + (n % 2 ? Math.PI - Math.PI / n : 0)
    const s = Math.sin(a) >= 0 ? 1 : -1, root = body.rim(a), dir = [Math.sin(a), sea ? -0.6 : -0.3, Math.cos(a)]
    limbs.push(kit.limb(b, body, { type: 'tentacle', side: s, at: 0.5, root, dir, name: 'arm' + i, reach: 0.85 * B.reach, thick: 1.5, curl: sea ? 1.1 : 0.9, grounded: !sea, order: i }, ctx))
  }
  kit.webs(b, limbs, { ring: true, to: 0.28 })
  const neck = kit.neck(b, body, { length: 0.15, rise: 0.5, thick: 1, curve: 0.4 }, ctx)
  const h = face(b, d, g, ctx, neck.chain, { length: 0.32 * g('head.size') })
  b.drive(sea ? 'jet' : 'arms', sea ? { squeeze: 0.2 } : {})
  if (sea) b.drive('drift', {})
  return { body, limbs, neck: neck.chain, head: h.head, end: sea ? { ground: false } : {} }
}

/** Bells: a gas or water bell pulsing over a curtain of trailing tentacles. No head; eyes on the rim. */
export function bell(b, d, g, ctx) {
  const B = d.body, R = 0.32 * B.dome, top = 1.2 + B.trail * 0.6
  const pts = [[0, top - R * 0.7, 0], [0, top - R * 0.3, 0], [0, top, 0]]
  const spine = b.chain({ name: 'bell', role: 'bell', joints: 3, points: pts, radius: [R * 0.95, R * 1.05, R * 0.75], width: 1, height: 1, up: [0, 0, 1], soft: 1 })
  b.mass({ on: spine, at: [0, top - R * 0.35, 0], r: [R * 1.18, R * 0.62, R * 1.18], blend: R * 0.3 })
  // the underside is a soft dent: a carve deep enough to hollow the bell cuts its rim off as a loose ring
  b.carve({ on: spine, shape: 'hollow', at: [0, top - R * 1.6, 0], r: [R * 0.8, R * 0.5, R * 0.8], depth: R * 0.3, region: 'inner' })
  // lit organs as spots on the outside of the dome: a carve inside the flesh would leave a hollow bubble
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.25) / 6 * TAU, out = [Math.sin(a), 0, Math.cos(a)], at = [out[0] * R * 1.16, top - R * 0.5, out[2] * R * 1.16]
    b.mass({ on: spine, at, r: R * 0.07, blend: R * 0.04 })
    b.carve({ on: spine, at: mad(at, out, R * 0.06), r: R * 0.045, region: 'glow' })
  }
  const body = { spine, L: 1 }, limbs = [], n = B.tentacles
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * TAU, s = Math.sin(a) >= 0 ? 1 : -1, rim = [Math.sin(a) * R * 0.95, top - R * 0.92, Math.cos(a) * R * 0.95]
    const len = B.trail * (0.75 + 0.25 * ((i * 7) % n) / n), side = [Math.cos(a), 0, -Math.sin(a)]
    const p = [rim, add(rim, [Math.sin(a) * 0.05, -len * 0.3, Math.cos(a) * 0.05]), add(add(rim, scale(side, 0.05)), [0, -len * 0.62, 0]), add(add(rim, scale(side, -0.04)), [Math.sin(a) * -0.05, -len, Math.cos(a) * -0.05])]
    limbs.push({ chain: b.chain({ name: `arm${i}${s > 0 ? '.L' : '.R'}`, role: 'tentacle', on: spine, at: 0, joints: 6, points: p, radius: [0.03, 0.02, 0.012, 0.004].map(r => r * B.dome), build: 'sweep', blend: 0.01, limits: [{ max: 0.7 }], style: { ignoreSize: true } }) })
  }
  // a frilled skirt at the margin
  kit.webs(b, limbs, { ring: true, to: 0.12, scallop: 0.45 })
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, s = Math.sin(a) >= 0 ? 1 : -1, dir = norm([Math.sin(a), -0.3, Math.cos(a)]); b.part('eye', { on: spine, at: [Math.sin(a) * R * 1.08, top - R * 0.8, Math.cos(a) * R * 1.08], dir, radius: R * 0.06, side: s, form: 'camera', pupil: 'round' }) }
  b.drive('jet', { chain: 'bell', squeeze: 0.28 }); b.drive('drift', { bob: 0.04 })
  return { body, limbs, head: null, end: { ground: false, measure: 'height' } }
}

/** Which grower makes each plan. */
export const GROWERS = { upright, shelled, quadruped: legged, biped: legged, hexapod: legged, octopod: legged, centaur: legged, segmented: legged, flier: legged, serpent, swimmer, radial, bell }
