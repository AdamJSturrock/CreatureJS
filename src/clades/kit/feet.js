// Feet: where the weight lands. Toes are sized to the load, spread to take it,
// and every claw, nail and hoof meets the toe through a cuticle or a coronet.

import { clamp, lerp, qLook } from '../../core/math.js'
import { add, sub, scale, mad, norm, cross, perp, mix, len, belly, skinHit } from './shape.js'

/** Defaults per foot type. toes: count; spread: fan angle in radians; claw: claw length in toe radii. */
export const FEET = {
  clawed: { toes: 4, spread: 0.9, toe: 1, claw: 3.2, curve: 1.2, kind: 'paw' },
  padded: { toes: 4, spread: 0.75, toe: 1.05, claw: 1.1, curve: 1, kind: 'pad' },
  bird3: { toes: 3, spread: 1.15, toe: 1, claw: 1.8, curve: 1.3, kind: 'claw', hallux: 1 },
  bird2: { toes: 2, spread: 0.55, toe: 1.15, claw: 2.2, curve: 1.2, kind: 'claw' },
  cloven: { toes: 2, spread: 0.32, toe: 1, kind: 'hoof', dew: 1 },
  hoof: { toes: 1, spread: 0, toe: 1, kind: 'hoof' },
  pillar: { toes: 5, spread: 1.7, toe: 1, claw: 0.55, kind: 'pillar' },
  webbed: { toes: 5, spread: 1.5, toe: 1.1, claw: 1.2, curve: 0.6, kind: 'flipper' },
  sucker: { toes: 1, spread: 0, toe: 1, kind: 'pad' },
  pincer: { toes: 2, spread: 0.5, toe: 1, kind: 'point' },
  hook: { toes: 1, spread: 0, toe: 1, kind: 'point' },
  knuckles: { toes: 4, spread: 0.55, toe: 1, claw: 0.9, curve: 1, kind: 'pad' },
  flipper: { toes: 1, spread: 0, toe: 1, kind: 'flipper' }
}

/** Safe ranges for the options. */
export const FOOT_RANGES = { toes: [1, 6], spread: [0, 2], toe: [0.6, 1.6], claw: [0, 4], curve: [0, 2], size: [0.6, 1.8] }

/**
 * Put a foot on the end of a limb and register it as a contact.
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} leg  the result of limb(): { chain, points, dirs, s, L, R }
 * @param {object} o  type (see FEET), toes, spread, toe (toe length), claw, curve, size, clawK and spreadK
 *   (multipliers on the type's own claw and spread)
 * @returns {object} { radius, kind, toes: [{ base, tip, dir, chain? }] }
 */
export function foot(b, leg, o = {}, ctx = {}) {
  const type = o.type ?? 'clawed', base = FEET[type]
  if (!base) throw new RangeError(`Unknown foot "${type}". Known: ${Object.keys(FEET).join(', ')}`)
  const p = { ...base }
  for (const k in o) if (o[k] !== undefined) p[k] = FOOT_RANGES[k] ? clamp(o[k], ...FOOT_RANGES[k]) : o[k]
  // multipliers on the type's own claws and spread, as limbOptions() gives them
  if (p.claw !== undefined) p.claw = clamp(p.claw * (o.clawK ?? 1), ...FOOT_RANGES.claw)
  if (p.spread !== undefined) p.spread = clamp(p.spread * (o.spreadK ?? 1), ...FOOT_RANGES.spread)
  const { chain, points, s, L } = leg, n = points.length - 1
  const tip = points[n], ball = points[n - 1], size = p.size ?? 1
  const r = chain.radiusAt(1) * size, fwd = norm([tip[0] - ball[0], 0, tip[2] - ball[2]])
  const out = norm(cross([0, 1, 0], fwd)), lat = scale(out, Math.sign(out[0] || s) === s ? 1 : -1)
  // heavier animals spread their toes wider
  const splay = 1 + clamp((ctx.allo?.limb ?? 1) - 0.9, 0, 0.6) * 0.5
  const f = { type, chain, tip, ball, fwd, lat, s, L, r, size, p, toes: [], g: tip[1] - chain.radiusAt(1), splay }
  BUILD[type](b, f, ctx)
  // weight: the ground presses every pad flat where it touches
  if (leg.grounded !== false) for (const c of [chain, ...f.toes.map(t => t.chain).filter(Boolean)]) {
    const reach = r * 6
    b.carve({ on: c, shape: 'box', at: [tip[0], f.g - reach + r * 0.06, tip[2]], r: [reach, reach, reach], blend: r * 0.28 })
  }
  if (leg.grounded !== false) b.foot(chain, { radius: tip[1], kind: p.kind, toes: f.toes.length || undefined })
  return { radius: tip[1], kind: p.kind, toes: f.toes }
}

// direction of toe i of n, fanned about the forward line; toes splay outward a little
const fan = (f, i, n, spread) => {
  const a = n > 1 ? lerp(-spread / 2, spread / 2, i / (n - 1)) : 0, c = Math.cos(a), si = Math.sin(a)
  return norm(add(scale(f.fwd, c), scale(f.lat, si)))
}

// base of toe i of n in a row across the front of the foot; outer toes sit further back
const row = (f, i, n, width, ahead) => {
  const x = n > 1 ? i / (n - 1) - 0.5 : 0
  return mad(mad(f.tip, f.lat, x * width * (n > 2 ? 1.6 : 1)), f.fwd, ahead - Math.abs(x) * width * 0.45)
}

// a toe made of flesh: a knuckle arch, a pad underneath and a claw dressed by its cuticle
function fleshToe(b, f, at, dir, { len: tl, rad, claw, curve, nail = false, hard = true }) {
  const { chain } = f, end = mad(at, dir, tl), k = rad * 0.28
  b.mass({ on: chain, at: [at[0], f.g + rad * 1.15, at[2]], r: [rad * 0.85, rad * 0.8, rad * 0.9], rot: qLook(dir), blend: k })
  const mid = mad(at, dir, tl * 0.55)
  belly(b, chain, [mid[0], f.g + rad * 0.88, mid[2]], dir, [0, 1, 0], [rad * 0.92, rad * 0.86, tl * 0.5], k)
  b.mass({ on: chain, at: mad([end[0], f.g + rad * 0.62, end[2]], dir, -rad * 0.35), r: [rad * 0.78, rad * 0.6, rad * 0.75], rot: qLook(dir), blend: k })
  if (claw > 0 && hard) b.part(nail ? 'nail' : 'claw', {
    on: chain, at: mad([end[0], f.g + rad * (nail ? 0.7 : 0.95), end[2]], dir, -rad * 0.45), dir: norm(add(dir, [0, nail ? -0.3 : -0.12, 0])),
    bend: [0, -1, 0], length: claw * rad, radius: rad * (nail ? 0.8 : 0.42), curve, joint: chain.tip
  })
  f.toes.push({ base: at, tip: end, dir })
}

// Toes as chains. A chain survives coarse detail as a tube, where small flesh toes would vanish,
// and it can curl and grip. Each toe rises over its knuckle and comes down on a pad, claw last.
function toeChains(b, f, { n, tl, tr, spread, claw, curve, arch = 0.6, width, nail = false }) {
  const { chain, L } = f, out = [], w = width ?? tr * 2 * (n - 1)
  for (let i = 0; i < n; i++) {
    const d = fan(f, i, n, spread), mid = n > 2 ? 1 - Math.abs(i - (n - 1) / 2) / ((n - 1) / 2) * 0.3 : 1, l = tl * mid
    const base = row(f, i, n, w, f.r * 0.15), a = [base[0], f.g + tr * 1.25, base[2]]
    const k = mad([a[0], f.g + tr * (1.25 + arch * 0.6), a[2]], d, l * 0.42), e = mad([k[0], f.g + tr * 0.62, k[2]], d, l * 0.58)
    const thin = tr < 0.012 * L
    const toe = b.chain({ name: `${chain.name.slice(0, -2)}.toe${i}${chain.name.slice(-2)}`, role: 'digit', on: chain, at: 1, points: [a, k, e], radius: [tr, tr * 0.95, tr * 0.62], width: [1.05, 1.1, 1.15], height: [1, 0.95, 0.8], blend: tr * 0.6, build: thin ? 'sweep' : 'field', limits: [{ max: 0.35 }, { axis: norm(cross(d, [0, 1, 0])), min: -0.3, max: 1 }] })
    // the digital pad under the last bone, flattened by the ground
    if (!thin) b.mass({ on: toe, at: mad([e[0], f.g + tr * 0.5, e[2]], d, -l * 0.22), r: [tr * 0.85, tr * 0.55, tr * 0.95], rot: qLook(d), blend: tr * 0.35 })
    if (claw > 0) b.part(nail ? 'nail' : 'claw', { on: toe, at: mad(e, [0, 1, 0], tr * (nail ? 0.05 : 0.15)), dir: norm(add(d, [0, nail ? -0.3 : -0.25, 0])), bend: [0, -1, 0], length: tr * claw * (nail ? 0.9 : 1.4), radius: tr * (nail ? 0.75 : 0.55), curve, joint: toe.tip })
    f.toes.push({ base: a, tip: e, dir: d, chain: toe })
    out.push(toe)
  }
  return out
}

const BUILD = {
  clawed(b, f) {
    const { p, r, L } = f, n = Math.round(p.toes), tr = Math.max(r * 0.5 * Math.min(1, 4 / n) ** 0.5, 0.004 * L)
    b.mass({ on: f.chain, at: mad([f.tip[0], f.g + r * 0.55, f.tip[2]], f.fwd, -r * 0.35), r: [r * 1.15, r * 0.6, r * 0.95], rot: qLook(f.fwd), blend: r * 0.35 })
    toeChains(b, f, { n, tl: r * 1.45 * p.toe, tr, spread: p.spread * f.splay * 0.8, claw: p.claw * 0.9, curve: p.curve })
    // the dewclaw, high on the inside
    b.mass({ on: f.chain, at: mad(mad(f.ball, f.lat, -r * 0.85), [0, 1, 0], r * 0.5), r: r * 0.28, blend: r * 0.15 })
  },
  padded(b, f) {
    const { p, r, L } = f, n = Math.round(p.toes), tr = Math.max(r * 0.56 * Math.min(1, 4 / n) ** 0.5, 0.004 * L)
    // the big heel pad carries the weight; the toes are short and tight
    b.mass({ on: f.chain, at: mad([f.tip[0], f.g + r * 0.6, f.tip[2]], f.fwd, -r * 0.4), r: [r * 1.25, r * 0.62, r * 1.0], rot: qLook(f.fwd), blend: r * 0.4 })
    toeChains(b, f, { n, tl: r * 1.05 * p.toe, tr, spread: p.spread * f.splay * 0.7, claw: p.claw, curve: p.curve, arch: 0.9 })
  },
  bird3(b, f) { birdFoot(b, f, true) },
  bird2(b, f) { birdFoot(b, f, false) },
  cloven(b, f) {
    const { r } = f
    b.part('hoof', { on: f.chain, t: 1, at: f.tip, toes: 2, radius: r * 1.3, length: r * 1.35, toe: 0.45, heel: 0.5, dir: f.fwd })
    if (f.p.dew) for (const k of [-1, 1]) b.mass({ on: f.chain, at: mad(mad(mad(f.ball, f.lat, k * r * 0.55), f.fwd, -r * 0.7), [0, 1, 0], -r * 0.1), r: r * 0.26, blend: r * 0.15 })
    f.toes.push({ base: f.tip, tip: mad(f.tip, f.fwd, r), dir: f.fwd })
  },
  hoof(b, f) {
    const { r } = f
    b.part('hoof', { on: f.chain, t: 1, at: f.tip, toes: 1, radius: r * 1.3, length: r * 1.45, toe: 0.4, heel: 0.55, dir: f.fwd })
    f.toes.push({ base: f.tip, tip: mad(f.tip, f.fwd, f.r), dir: f.fwd })
  },
  pillar(b, f) {
    const { r, p } = f, n = Math.round(p.toes)
    // one round cushion as wide as the ankle, pressed flat by the ground into a broad sole
    b.mass({ on: f.chain, at: mad([f.tip[0], f.g + r * 0.6, f.tip[2]], f.fwd, r * 0.08), r: [r * 1.0, r * 0.78, r * 1.06], rot: qLook(f.fwd), blend: r * 0.5 })
    for (let i = 0; i < n; i++) {
      // short worn nails set into the front of the pad, each under a roll of skin
      const d = fan(f, i, n, p.spread * 0.62), rim = skinHit(b, [f.chain], [f.tip[0], f.g + r * 0.28, f.tip[2]], d, r * 4)
      b.mass({ on: f.chain, shape: 'capsule', at: mad(mad(rim, [0, 1, 0], r * 0.3), cross(d, [0, 1, 0]), -r * 0.2), to: mad(mad(rim, [0, 1, 0], r * 0.3), cross(d, [0, 1, 0]), r * 0.2), r: [r * 0.1, r * 0.1], blend: r * 0.12 })
      b.part('nail', { on: f.chain, at: mad(rim, d, -r * 0.04), dir: norm(add(scale(d, 0.3), [0, -1, 0])), bend: [0, -1, 0], length: r * 0.24 * p.claw * 1.6, radius: r * 0.19, blunt: 0.9, sink: 0.45, joint: f.chain.tip })
      f.toes.push({ base: rim, tip: mad(rim, d, r * 0.2), dir: d })
    }
  },
  webbed(b, f) {
    const { p, r, L } = f, n = Math.round(p.toes)
    // long splayed toes with skin stretched between them, scalloped at the free edge
    const toes = toeChains(b, f, { n, tl: r * 3.2 * p.toe, tr: Math.max(r * 0.36, 0.004 * L), spread: p.spread, claw: p.claw, curve: p.curve })
    b.part('membrane', { on: f.chain, edges: toes.map(t => ({ chain: t.id, from: 0.05, to: 0.92 })), scallop: 0.14, billow: 0.03, veins: 0, thickness: 0.003 })
  },
  sucker(b, f) {
    const { r } = f
    b.mass({ on: f.chain, at: [f.tip[0], f.g + r * 0.45, f.tip[2]], r: [r * 1.5, r * 0.45, r * 1.5], blend: r * 0.5 })
    b.carve({ on: f.chain, at: [f.tip[0], f.g + -r * 0.15, f.tip[2]], r: [r * 1.05, r * 0.4, r * 1.05], region: 'sucker' })
    b.mass({ on: f.chain, shape: 'crease', at: mad([f.tip[0], f.g + r * 0.75, f.tip[2]], f.lat, -r * 1.4), to: mad([f.tip[0], f.g + r * 0.75, f.tip[2]], f.lat, r * 1.4), r: r * 0.15, depth: r * 0.08 })
  },
  pincer(b, f) {
    const { r, L } = f, d = norm(sub(f.tip, f.ball))
    for (const k of [-1, 1]) b.part('claw', { on: f.chain, at: f.tip, dir: norm(add(d, scale(f.lat, k * 0.5))), bend: scale(f.lat, -k), length: Math.max(r * 6, 0.05 * L), radius: Math.max(r * 1.1, 0.008 * L), curve: 1, joint: f.chain.tip })
  },
  hook(b, f) {
    // a pair of curved claws at the end of the tarsus, gripping down into the ground
    const { r, L } = f, d = norm(sub(f.tip, f.ball)), side = norm(cross(d, [0, 1, 0]))
    for (const k of [-1, 1]) b.part('claw', { on: f.chain, at: mad(f.tip, d, -r * 0.3), dir: norm(add(add(d, [0, -0.6, 0]), scale(side, k * 0.35))), bend: [0, -1, 0], length: Math.max(r * 3.2, 0.02 * L), radius: Math.max(r * 0.55, 0.004 * L), curve: 1.1, joint: f.chain.tip })
  },
  knuckles(b, f) {
    const { p, r, L, chain } = f, n = Math.round(p.toes), tr = Math.max(r * 0.36, 0.004 * L), w = tr * 2.05 * (n - 1)
    // fingers run forward from the palm, roll over on to the ground at the middle knuckle and curl
    // back under the palm, so the weight rests on the backs of the middle bones
    for (let i = 0; i < n; i++) {
      const x = n > 1 ? i / (n - 1) - 0.5 : 0, l = r * (1.1 - Math.abs(x) * 0.5)
      const a = mad(mad([f.tip[0], f.g + r * 0.95, f.tip[2]], f.lat, x * w), f.fwd, -r * 0.35 - Math.abs(x) * r * 0.3)
      const k = mad([a[0], f.g + tr * 1.05, a[2]], f.fwd, l * 0.45), e = mad([k[0], f.g + tr * 1.3, k[2]], f.fwd, -l * 0.42)
      const toe = b.chain({ name: `${chain.name.slice(0, -2)}.finger${i}${chain.name.slice(-2)}`, role: 'digit', on: chain, at: 1, points: [a, k, e], radius: [tr * 1.05, tr * 1.1, tr * 0.8], width: 1.08, height: 0.95, blend: tr * 0.5, build: tr < 0.012 * L ? 'sweep' : 'field', limits: [{ max: 0.3 }, { axis: norm(cross(f.fwd, [0, 1, 0])), min: -0.4, max: 0.8 }] })
      // the fingertips and their nails are tucked under the palm, out of sight
      f.toes.push({ base: a, tip: k, dir: f.fwd, chain: toe })
    }
    // thumb, set back and inside
    fleshToe(b, f, mad(mad(f.ball, f.lat, -r * 0.85), [0, 1, 0], -r * 0.2), norm(add(f.fwd, scale(f.lat, -0.6))), { len: r * 0.9, rad: r * 0.3, claw: p.claw, curve: p.curve })
  },
  flipper(b, f) {
    const { r } = f
    b.mass({ on: f.chain, at: mad([f.tip[0], f.g + r * 0.4, f.tip[2]], f.fwd, r * 0.8), r: [r * 1.4, r * 0.35, r * 1.8], rot: qLook(f.fwd), blend: r * 0.5 })
  }
}

// bird toes are chains: they curl, grip and read at medium detail
function birdFoot(b, f, hallux) {
  const { p, r, L, chain } = f, n = Math.round(p.toes), tl = r * 3.2 * p.toe, tr = r * 0.42
  const thin = tr < 0.012 * L
  for (let i = 0; i < n; i++) {
    const d = fan(f, i, n, p.spread), mid = n === 3 && i === 1 ? 1.15 : 1, l = tl * mid
    const a = mad([f.tip[0], f.g + tr * 1.1, f.tip[2]], d, r * 0.2), k1 = mad([a[0], f.g + tr * 1.05, a[2]], d, l * 0.45), k2 = mad([k1[0], f.g + tr * 0.95, k1[2]], d, l * 0.33), e = mad([k2[0], f.g + tr * 0.75, k2[2]], d, l * 0.22)
    const toe = b.chain({ name: `${chain.name.slice(0, -2)}.toe${i}${chain.name.slice(-2)}`, role: 'digit', on: chain, at: 1, points: [a, k1, k2, e], radius: [tr, tr * 0.8, tr * 0.68, tr * 0.5], blend: tr * 0.6, build: thin ? 'sweep' : 'field', height: 0.85, limits: [{ max: 0.4 }, { axis: norm(cross(d, [0, 1, 0])), min: -0.3, max: 1.1 }] })
    if (!thin) for (const q of [k1, k2]) b.mass({ on: toe, at: [q[0], f.g + tr * 0.65, q[2]], r: [tr * 1.05, tr * 0.6, tr * 0.9], blend: tr * 0.4 })
    b.part('claw', { on: toe, at: mad(e, [0, 1, 0], tr * 0.15), dir: norm(add(d, [0, -0.15, 0])), bend: [0, -1, 0], length: tr * p.claw * 1.6, radius: tr * 0.62, curve: p.curve, joint: toe.tip, rings: 6, sides: 7 })
    f.toes.push({ base: a, tip: e, dir: d, chain: toe })
  }
  if (hallux) {
    const d = norm(add(scale(f.fwd, -1), scale(f.lat, -0.35))), a = mad([f.ball[0], f.g + (f.ball[1] - f.g) * 0.6 + tr, f.ball[2]], d, r * 0.4), e = mad([a[0], f.g + tr * 0.9, a[2]], d, tl * 0.35)
    const toe = b.chain({ name: `${chain.name.slice(0, -2)}.hallux${chain.name.slice(-2)}`, role: 'digit', on: chain, at: 0.85, points: [a, e], radius: [tr * 0.8, tr * 0.5], blend: tr * 0.5, build: thin ? 'sweep' : 'field' })
    b.part('claw', { on: toe, at: e, dir: norm(add(d, [0, -0.3, 0])), bend: [0, -1, 0], length: tr * p.claw * 1.3, radius: tr * 0.5, curve: p.curve, joint: toe.tip, rings: 5, sides: 6 })
  }
}
