// The judge: plain rules, no learning. It draws each candidate design as a quick stick figure in
// body lengths (no plan, no mesh, well under a millisecond), scores it, and keeps the best of
// several for a seed. Scores, each 0 to 1:
//   stand    the centre of mass lies over the feet (a heavy biped balanced on its hips, not ahead of them)
//   clear    daylight under the chest, a head and tail that do not drag on the ground
//   face     a head big enough to read, held where it can be seen
//   shape    proportions within docs/ART.md: head to trunk, neck to trunk, legs to depth
//   hero     one clear feature it is known for, not several shouting
//   outline  a silhouette with negative space and taper, neither a blob nor a stick
//   joints   few enough bones to animate cheaply
//   novel    far from the shapes most seeds make, so a hundred seeds look like a hundred species

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'
import { invent } from './invent.js'

const DEPTH = { cursorial: 0.46, heavy: 0.56, hunched: 0.54, sprawled: 0.26, segmented: 0.3, dome: 0.36 }
const BREADTH = { cursorial: 0.78, heavy: 1.3, hunched: 1.1, sprawled: 1.6, segmented: 1, dome: 1 }
const DROOP = { whip: 0.5, rudder: 0.15, club: 0.35, fan: 0.2, paddle: 0.2, plume: 0.9, prehensile: 0.6, stinger: -1.5, split: 0.3, fluke: 0 }
const LIFT = { whip: 0.4, rudder: 0.1, club: 0.3, fan: 0.35, paddle: 0.15, plume: 1.1, prehensile: 0.2, stinger: 1.5, split: 0.2, fluke: 0 }
const STOUT = { pillar: 1.6, plantigrade: 1.1, digitigrade: 1, unguligrade: 0.9, stilt: 0.7, arched: 0.45, sprawled: 1, hopper: 1, knuckle: 1.2 }
const WALKERS = ['quadruped', 'biped', 'upright', 'hexapod', 'octopod', 'centaur', 'segmented', 'flier']

/**
 * A stick figure of a design in trunk lengths: segments { a: [y, z], b: [y, z], r, kind, w }, feet z
 * positions, and the hip height. Side view (y up, z forward), with half widths in w for the span.
 */
export function sketch(d) {
  const segs = [], feet = [], add = (kind, a, b, r, w = r) => segs.push({ kind, a, b, r, w })
  const plan = d.plan, L = 1
  if (WALKERS.includes(plan) && d.torso) {
    const type = d.torso.type ?? 'cursorial', D = DEPTH[type] ?? 0.45, W = BREADTH[type] ?? 1, H = clamp(d.legLength ?? 0.9, 0.25, 2.5)
    const top = H + 0.07, cy = top - D * 0.48
    add('trunk', [cy, -0.6], [cy + (d.plan === 'biped' ? 0.06 : 0), 0.58], D * 0.5, 0.15 * W)
    const hipZ = plan === 'biped' || (plan === 'flier' && d.legs === 2) ? bipedHip(d, H, D, W) : -0.42
    for (const l of d.limbs ?? []) {
      const z = l.at === 'hind' ? hipZ : l.at === 'fore' ? 0.47 : l.at === 'arms' ? 0.62 : lerp(-0.42, 0.47, +l.at)
      if (l.job === 'leg') { feet.push(z + (l.type === 'sprawled' ? 0 : 0.05 * H)); add('leg', [H, z], [0, z + 0.05 * H], 0.06 * (l.thick ?? 1) * (l.type === 'pillar' ? 1.6 : l.type === 'stilt' || l.type === 'arched' ? 0.5 : 1), 0.1 + (l.type === 'sprawled' || l.type === 'arched' ? 0.35 : 0)) }
      else if (l.job === 'fly') add('wing', [cy + 0.1, z], [cy + 0.1, z - 0.2], 0.03, (l.reach ?? 1.4) * 0.9)
      else add('arm', [cy, z], [cy - 0.25 * (l.reach ?? 1), z + 0.25], 0.035, 0.15)
    }
    // centaurs carry an upright chest
    let nb = [top + (d.torso.slope ?? 0.04), 0.6]
    if (plan === 'centaur') { add('chest', nb, [nb[0] + 0.42, nb[1] + 0.13], 0.12); nb = [nb[0] + 0.42, nb[1] + 0.13] }
    neckAndHead(d, nb, add)
    if (d.tail) {
      const tl = d.tail.length, dr = DROOP[d.tail.type] ?? 0.4, li = LIFT[d.tail.type] ?? 0.3, a0 = [H, -0.62]
      const mid = [a0[0] - tl * 0.5 * Math.sin(dr * 0.8), a0[1] - tl * 0.5]
      const end = [mid[0] - tl * 0.5 * Math.sin(dr * 0.8 - li * 0.7), mid[1] - tl * 0.48]
      add('tail', a0, mid, 0.07, 0.07); add('tail', mid, end, 0.03, 0.03)
    }
    return { segs, feet, hip: H, grounded: true }
  }
  if (plan === 'upright' && d.body) {
    const B = d.body, H = B.legs, ly = Math.cos(B.lean), lz = Math.sin(B.lean), R = 0.17 * B.girth
    add('trunk', [H, 0], [H + ly, lz], R, R * 1.3)
    add('leg', [H, 0], [0, 0.04 * H], 0.08 * B.girth, 0.1)
    feet.push(-0.03, 0.17 * H)
    const sh = [H + ly * 0.9, lz * 0.9]
    add('arm', sh, [sh[0] - B.arms * 0.9, sh[1] + 0.12], 0.06, 0.06)
    const top = [H + ly * 1.02, lz * 1.02], nt = [top[0] + B.neck, top[1] + B.neck * 0.35]
    add('neck', top, nt, R * 0.4)
    const hl = d.head?.length ?? 0.36
    add('head', nt, [nt[0], nt[1] + hl], hl * 0.3, hl * 0.32)
    if (d.tail?.type === 'rudder') { add('tail', [H, -0.05], [0.05, -H * 0.95], 0.09, 0.09); feet.push(-H * 0.95) }
    return { segs, feet, hip: H, grounded: true }
  }
  if (plan === 'shelled' && d.body) {
    const B = d.body
    if (B.form === 'snail') {
      add('trunk', [0.05, -0.5], [0.06, 0.46], 0.06, 0.1)
      add('shell', [0.3, -0.05], [0.3, 0.05], 0.3 * B.coil, 0.2)
      add('head', [0.12, 0.46], [0.3, 0.5], 0.03)
      return { segs, feet: [-0.5, 0.46], hip: 0.05, grounded: true, lying: true }
    }
    const P = B.legs
    const D = 0.36 * B.dome
    add('trunk', [P + 0.04 + D * 0.5, -0.5], [P + 0.04 + D * 0.5, 0.5], D * 0.5, 0.4 * B.breadth)
    add('leg', [P, 0.3], [0, 0.32], 0.06, 0.1); add('leg', [P, -0.3], [0, -0.3], 0.06, 0.1)
    feet.push(-0.3, 0.32)
    const n0 = [P + 0.1, 0.44], nt = [n0[0] + B.neck * 0.45, n0[1] + B.neck]
    add('neck', n0, nt, 0.06)
    add('head', nt, [nt[0] - 0.03, nt[1] + 0.2], 0.06)
    return { segs, feet, hip: P, grounded: true }
  }
  if (plan === 'serpent') {
    const B = d.body, R = 0.5 / B.length * B.girth, raise = B.form === 'worm' ? 0 : B.raise
    add('trunk', [R, -0.3], [R, 0.38], R, R * 1.2)
    add('tail', [R, -0.3], [R * 0.6, -0.92], R * 0.5, R * 0.5)
    add('neck', [R, 0.38], [R + raise, 0.38 + 0.16 + raise * 0.24], R * 0.8)
    const hl = Math.max(R * 2.6, 0.075 * d.head.length / 0.6)
    add('head', [R + raise, 0.54 + raise * 0.24], [R + raise - 0.02, 0.54 + raise * 0.24 + hl], hl * 0.3)
    return { segs, feet: [-0.9, 0.5], hip: R, grounded: true, lying: true }
  }
  if (plan === 'swimmer') {
    const B = d.body, R = 0.105 * B.girth, form = B.form, Y = 1
    add('trunk', [Y, -0.2 * B.length], [Y, 0.34 * B.length], R * (form === 'ray' ? 0.4 : 1), R * (form === 'ray' ? 2.4 : 1))
    add('tail', [Y, -0.2 * B.length], [Y, -0.2 * B.length - 0.4], R * 0.35)
    if (form === 'ray' || form === 'flipper' || form === 'fluke') add('fin', [Y, 0.1], [Y - 0.05, -0.05], 0.02, 0.42 * B.span)
    const nz = 0.34 * B.length, nl = d.neck.length > 0.3 ? d.neck.length * 0.45 : 0
    if (nl) add('neck', [Y, nz], [Y + nl * 0.38, nz + nl], R * 0.4)
    const hl = (form === 'eel' ? 0.16 : form === 'ray' ? 0.12 : nl ? 0.11 : 0.24) * B.length
    add('head', [Y + nl * 0.38, nz + nl], [Y + nl * 0.38, nz + nl + hl], hl * 0.3)
    return { segs, feet: [], hip: Y, grounded: false }
  }
  if (plan === 'radial') {
    const B = d.body, reach = 0.85 * B.reach
    add('trunk', [0.3, -0.45], [0.3, 0.45], 0.2, 0.45)
    add('arm', [0.2, 0.3], [0, 0.3 + reach * 0.6], 0.05, reach * 0.6)
    add('arm', [0.2, -0.3], [0, -0.3 - reach * 0.6], 0.05, reach * 0.6)
    add('head', [0.45, 0.4], [0.5, 0.72], 0.1)
    return { segs, feet: [-0.3 - reach * 0.6, 0.3 + reach * 0.6], hip: 0.22, grounded: true, lying: true }
  }
  if (plan === 'bell') {
    const B = d.body, R = 0.32 * B.dome, top = 1.2 + B.trail * 0.6
    add('trunk', [top - R, 0], [top, 0], R * 1.1, R * 1.15)
    add('arm', [top - R, 0], [top - R - B.trail, 0], 0.02, R)
    return { segs, feet: [], hip: top, grounded: false }
  }
  add('trunk', [0.5, -0.5], [0.5, 0.5], 0.2)
  return { segs, feet: [], hip: 0.5, grounded: false }
}

function neckAndHead(d, base, add) {
  const nl = d.neck.length, rise = d.neck.rise ?? 0.6, hl = d.head.length
  const nb = [base[0] + Math.sin(rise) * nl, base[1] + Math.cos(rise) * nl]
  if (nl > 0.16) add('neck', base, nb, 0.09 * (d.neck.thick ?? 1), 0.08 * (d.neck.thick ?? 1))
  const pitch = 0.3
  add('head', nb, [nb[0] - Math.sin(pitch) * hl, nb[1] + Math.cos(pitch) * hl], hl * 0.3, hl * 0.32 * (d.head.width ?? 1))
}

// A biped's hips go where its weight is, so it can stand: the inventor's grower reads this too.
export function bipedHip(d, H = d.legLength, D = DEPTH[d.torso?.type] ?? 0.45, W = 1) {
  const segs = [], add = (kind, a, b, r, w = r) => segs.push({ kind, a, b, r, w })
  const cy = H + 0.07 - D * 0.48
  add('trunk', [cy, -0.6], [cy, 0.58], D * 0.5, 0.15 * W)
  neckAndHead(d, [H + 0.11, 0.6], add)
  if (d.tail) add('tail', [H, -0.62], [H - 0.2, -0.62 - d.tail.length], 0.05, 0.05)
  return clamp(centre(segs)[1], -0.42, 0.05)
}

const volume = s => { const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); return l * s.r * s.w + (s.kind === 'head' ? s.r * s.r * s.w : 0) }
function centre(segs) {
  let m = 0, y = 0, z = 0
  for (const s of segs) {
    if (s.kind === 'leg' || s.kind === 'wing' || s.kind === 'fin') continue
    const v = volume(s) * (s.kind === 'tail' ? 0.8 : 1)
    m += v; y += v * (s.a[0] + s.b[0]) / 2; z += v * (s.a[1] + s.b[1]) / 2
  }
  return [y / (m || 1), z / (m || 1)]
}

/** Simple shape numbers for novelty: [plan, legs, height/length, legs/trunk, neck, tail, head, span, hero, form]. */
export function descriptor(d) {
  const sk = sketch(d)
  let lo = [1e9, 1e9], hi = [-1e9, -1e9], w = 0
  for (const s of sk.segs) for (const p of [s.a, s.b]) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], p[k] - s.r); hi[k] = Math.max(hi[k], p[k] + s.r) }
  for (const s of sk.segs) w = Math.max(w, s.w)
  const len = hi[1] - lo[1], tall = hi[0] - Math.max(0, lo[0])
  const plans = ['quadruped', 'biped', 'upright', 'shelled', 'hexapod', 'octopod', 'centaur', 'serpent', 'segmented', 'swimmer', 'flier', 'radial', 'bell']
  const heroes = ['horns', 'sail', 'plates', 'spines', 'neck', 'tail', 'head', 'crest', 'glow', 'frill', 'arms']
  return [
    plans.indexOf(d.plan) / plans.length * 3, Math.min(d.legs ?? 0, 10) / 4, tall / Math.max(0.3, len) * 1.5, (d.legLength ?? 0) * 1.2,
    (d.neck?.length ?? 0) * 1.2, (d.tail?.length ?? 0) * 0.8, (d.head?.length ?? 0.3) * 2, w / Math.max(0.3, len) * 1.2,
    heroes.indexOf(d.hero) / heroes.length * 1.2, (d.body?.form ? hash(d.body.form) % 7 : 0) / 7 * 0.8 + (d.torso?.type ? hash(d.torso.type) % 5 : 0) / 5 * 0.6
  ]
}

let POOL = null
// what most seeds look like: the raw inventor on a fixed set of seeds
function pool() {
  if (POOL) return POOL
  POOL = []
  // with modules, as real designs are: a star module renames the hero, which the descriptor reads
  for (let i = 0; i < 160; i++) POOL.push(descriptor(invent('pool/' + i)))
  return POOL
}
const dist = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0))

/** How far a design is from common shapes: mean distance to its 6 nearest in the pool, 0 to 1. */
export function novelty(d, others = []) {
  const x = descriptor(d), all = [...pool(), ...others.map(o => Array.isArray(o) ? o : descriptor(o))]
  const near = all.map(p => dist(x, p)).sort((a, b) => a - b).slice(0, 6)
  // saturates early: only shapes that crowd the common ones lose, extremes win nothing. The scale follows
  // the spread of the pool, which recipes (variety.js) widen by about half
  return clamp(near.reduce((s, v) => s + v, 0) / near.length / 0.65)
}

// rough joint count of what the growers make
function joints(d) {
  if (d.plan === 'bell') return 3 + d.body.tentacles * 7 + 12
  const head = 2 + 3 + 6 * (d.head.stalks ? 1 : d.head.pairs) + (d.head.feelers ? 12 : 0)
  if (d.plan === 'serpent') return 11 + 11 + 9 + head
  if (d.plan === 'swimmer') return 7 + 7 + head + (d.body.form === 'flipper' ? 16 : 8) + (d.body.form === 'fluke' ? 6 : 0)
  if (d.plan === 'radial') return 5 + d.body.arms * 11 + 5 + head
  let n = 7 + 5 + head + (d.tail ? 11 : 0)
  for (const l of d.limbs ?? []) n += 2 * (l.type === 'arched' ? 5 : l.type === 'wing' ? 8 : l.job === 'leg' ? 5 + (['pillar', 'unguligrade'].includes(l.type) ? 2 : 12) : 6)
  return n
}

/**
 * Score a design. Returns { score, parts: { stand, clear, face, shape, hero, outline, joints, novel }, flags }.
 * @param {object} d  a design
 * @param {object} [o]  { others: designs or descriptors already chosen, for novelty among a set }
 */
export function judge(d, o = {}) {
  const sk = sketch(d), flags = [], parts = {}
  // stand
  const [cy, cz] = centre(sk.segs)
  if (sk.grounded && sk.feet.length && !sk.lying) {
    const lo = Math.min(...sk.feet) - 0.06, hi = Math.max(...sk.feet) + 0.08, off = cz < lo ? lo - cz : cz > hi ? cz - hi : 0
    parts.stand = clamp(1 - off / 0.25)
    if (parts.stand < 0.5) flags.push('topples')
    // bones strong enough: the slenderest legs an animal can carry fall with its size
    if (d.limbs && d.torso) {
      const legs = d.limbs.filter(l => l.job === 'leg'), slender = Math.max(0, ...legs.map(l => d.legLength / ((STOUT[l.type] ?? 1) * (l.thick ?? 1))))
      const most = 1.6 * d.size ** -0.3
      if (slender > most) { parts.stand *= clamp(1 - (slender / most - 1) * 0.8); flags.push('spindly') }
    }
  } else parts.stand = 1
  // clear
  let clear = 1
  if (sk.grounded && !sk.lying) {
    for (const s of sk.segs) {
      const low = Math.min(s.a[0], s.b[0]) - s.r
      if (s.kind === 'head' && low < 0.02) { clear -= 0.4; flags.push('head on ground') }
      if (s.kind === 'tail' && Math.min(s.a[0], s.b[0]) < -0.02) { clear -= 0.25; flags.push('tail drags') }
      if (s.kind === 'trunk' && low < 0.04 && d.torso?.type !== 'sprawled') { clear -= 0.4; flags.push('belly on ground') }
    }
  }
  parts.clear = clamp(clear)
  // face
  const head = sk.segs.find(s => s.kind === 'head'), hl = d.head?.length ?? 0
  parts.face = d.plan === 'bell' ? 0.85 : !head ? 0.3 : clamp(1 - Math.max(0, 0.2 - hl) * 5 - Math.max(0, hl - 0.6) * 3)
  // shape: proportions
  let shape = 1
  if (WALKERS.includes(d.plan) && d.torso) {
    const D = DEPTH[d.torso.type] ?? 0.45, H = d.legLength
    if (H < D * 0.55 && d.torso.type !== 'sprawled' && d.torso.type !== 'segmented') { shape -= 0.3; flags.push('stubby legs') }
    if (H > 2.2) shape -= 0.2
    if (d.neck.length > 1.2 && d.size > 15) shape -= 0.1
    if (d.plan === 'biped' && d.limbs.some(l => l.type === 'pillar')) { shape -= 0.5; flags.push('biped on pillars') }
    if (d.plan === 'biped' && (d.tail?.length ?? 0) < 0.6) { shape -= 0.2; flags.push('biped without counterweight') }
  }
  parts.shape = clamp(shape)
  // hero: one accent; a hero that did not make it into the body is no hero
  const shown = { horns: 'horns', sail: 'sail', plates: 'plates', spines: 'spines', crest: 'crest', glow: 'glow', frill: 'crest' }[d.hero]
  const loud = (d.ornaments ?? []).filter(o => o.kind !== 'glow').length
  parts.hero = clamp((shown && !(d.ornaments ?? []).some(o => o.kind === shown) && d.plan !== 'serpent' ? 0.5 : 1) - Math.max(0, loud - 2) * 0.2)
  // outline: fill of the bounding box, negative space under the body
  let lo = [1e9, 1e9], hi = [-1e9, -1e9], area = 0
  for (const s of sk.segs) {
    for (const p of [s.a, s.b]) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], p[k] - s.r); hi[k] = Math.max(hi[k], p[k] + s.r) }
    if (s.kind !== 'wing' && s.kind !== 'fin') area += Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) * s.r * 2
  }
  const box = (hi[0] - Math.max(lo[0], sk.grounded ? 0 : lo[0])) * (hi[1] - lo[1]), fill = area / Math.max(1e-6, box)
  parts.outline = clamp(1 - Math.max(0, fill - 0.55) * 2.5 - Math.max(0, 0.12 - fill) * 4)
  if (fill > 0.7) flags.push('blob')
  // joints
  const j = joints(d)
  parts.joints = clamp(1 - Math.max(0, j - 110) / 80)
  // novelty
  parts.novel = novelty(d, o.others)
  const W = { stand: 3, clear: 2, face: 1.5, shape: 2, hero: 1, outline: 1.5, joints: 0.5, novel: 2 }
  let s = 0, wsum = 0
  for (const k in W) { s += W[k] * Math.log(0.05 + parts[k]); wsum += W[k] }
  const score = Math.exp(s / wsum) / 1.05
  return { score, parts, flags, joints: j }
}

/**
 * The wild animal for a seed: several candidate designs, each judged, the best kept.
 * The design keeps the seed and records which candidate won, so it is the same everywhere.
 * @param {number|string} seed
 * @param {object} [wish]  fields to hold fixed (see invent)
 * @param {object} [o]  { candidates = 8 }
 */
export function wild(seed, wish = {}, { candidates = 8 } = {}) {
  // the candidates share the first one's life (home, plan, size, diet, ...): the judge chooses a body, not a lifestyle
  const first = invent(seed, wish), keep = { ...wish }
  for (const k of ['home', 'domain', 'plan', 'size', 'diet', 'hunt', 'defend', 'sense', 'social', 'active']) keep[k] ??= first.life?.[k] ?? first[k]
  let best = null
  for (let k = 0; k < candidates; k++) {
    const d = k ? invent(`${seed}#${k}`, keep) : first, v = judge(d)
    if (!best || v.score > best.v.score) best = { d, v, k }
  }
  const d = best.d
  d.seed = seed; d.id = `wild-${seed}`; d.pick = best.k
  return d
}
