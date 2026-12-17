// Feet: where the weight lands. Toes are sized to the load, spread to take it,
// and every claw, nail and hoof meets the toe through a cuticle or a coronet.

import { clamp, lerp, qLook } from '../../core/math.js'
import { add, sub, scale, mad, norm, cross, perp, mix, len, belly } from './shape.js'

/** Defaults per foot type. toes: count; spread: fan angle in radians; claw: claw length in toe radii. */
export const FEET = {
  clawed: { toes: 4, spread: 0.9, toe: 1, claw: 3.2, curve: 1.2, kind: 'paw' },
  padded: { toes: 4, spread: 0.75, toe: 1.05, claw: 1.8, curve: 1, kind: 'pad' },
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
 * @param {object} o  type (see FEET), toes, spread, toe (toe length), claw, curve, size, chains (toes as chains)
 * @returns {object} { radius, kind, toes: [{ base, tip, dir, chain? }] }
 */
export function foot(b, leg, o = {}, ctx = {}) {
  const type = o.type ?? 'clawed', base = FEET[type]
  if (!base) throw new RangeError(`Unknown foot "${type}". Known: ${Object.keys(FEET).join(', ')}`)
  const p = { ...base }
  for (const k in o) if (o[k] !== undefined) p[k] = FOOT_RANGES[k] ? clamp(o[k], ...FOOT_RANGES[k]) : o[k]
  const { chain, points, s, L } = leg, n = points.length - 1
  const tip = points[n], ball = points[n - 1], size = p.size ?? 1
  const r = chain.radiusAt(1) * size, fwd = norm([tip[0] - ball[0], 0, tip[2] - ball[2]])
  const out = norm(cross([0, 1, 0], fwd)), lat = scale(out, Math.sign(out[0] || s) === s ? 1 : -1)
  const f = { type, chain, tip, ball, fwd, lat, s, L, r, size, p, toes: [], g: tip[1] - chain.radiusAt(1) }
  BUILD[type](b, f, ctx)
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

// a toe made of flesh: knuckle, pad and a dressed claw
function fleshToe(b, f, at, dir, { len: tl, rad, claw, curve, nail = false, hard = true }) {
  const { chain } = f, mid = mad(at, dir, tl * 0.5)
  belly(b, chain, [mid[0], f.g + rad * 0.92, mid[2]], dir, [0, 1, 0], [rad, rad * 0.85, tl * 0.55], rad * 0.5)
  b.mass({ on: chain, at: [at[0], f.g + rad * 1.25, at[2]], r: rad * 0.75, blend: rad * 0.5 })
  const end = mad(at, dir, tl)
  if (claw > 0 && hard) {
    const cl = claw * rad
    b.mass({ on: chain, at: [end[0], f.g + rad * 0.95, end[2]], r: [rad * 0.7, rad * 0.6, rad * 0.5], rot: qLook(dir), blend: rad * 0.35 })
    b.part('claw', {
      on: chain, at: mad([end[0], f.g + rad * (nail ? 0.75 : 1.05), end[2]], dir, -rad * 0.25), dir: norm(add(dir, [0, nail ? -0.45 : 0.1, 0])),
      bend: [0, -1, 0], length: cl, radius: rad * (nail ? 0.85 : 0.5), curve, flat: nail ? 0.45 : 0.8, joint: chain.tip, rings: 6, sides: 7
    })
  }
  f.toes.push({ base: at, tip: end, dir })
}

const BUILD = {
  clawed(b, f) {
    const { p, r, L } = f, n = Math.round(p.toes), tr = r * 0.55 * p.toe
    b.mass({ on: f.chain, at: [f.tip[0], f.g + r * 0.7, f.tip[2]], r: [r * 1.15, r * 0.7, r * 1.1], blend: r * 0.5 })
    for (let i = 0; i < n; i++) {
      const d = fan(f, i, n, p.spread), mid = 1 - Math.abs(i - (n - 1) / 2) / Math.max(1, n / 2) * 0.35
      fleshToe(b, f, row(f, i, n, r * 1.05, r * 0.25), d, { len: r * 1.3 * p.toe * mid, rad: tr * (0.85 + 0.15 * mid), claw: p.claw, curve: p.curve })
    }
    // the dewclaw, high on the inside
    b.mass({ on: f.chain, at: mad(mad(f.ball, f.lat, -r * 0.9), [0, 1, 0], r * 0.6), r: r * 0.32, blend: r * 0.2 })
  },
  padded(b, f) {
    const { p, r } = f, n = Math.round(p.toes), tr = r * 0.6 * p.toe
    // the big pad behind the toes carries the weight
    b.mass({ on: f.chain, at: [f.tip[0] - f.fwd[0] * r * 0.3, r * 0.75, f.tip[2] - f.fwd[2] * r * 0.3], r: [r * 1.2, r * 0.8, r * 1.1], blend: r * 0.45 })
    for (let i = 0; i < n; i++) {
      const d = fan(f, i, n, p.spread), mid = 1 - Math.abs(i - (n - 1) / 2) / Math.max(1, n / 2) * 0.3
      fleshToe(b, f, row(f, i, n, r * 1.1, r * 0.55), d, { len: r * 0.9 * p.toe * mid, rad: tr, claw: p.claw, curve: p.curve })
    }
  },
  bird3(b, f) { birdFoot(b, f, true) },
  bird2(b, f) { birdFoot(b, f, false) },
  cloven(b, f) {
    const { r } = f
    for (const k of [-1, 1]) {
      const d = norm(add(f.fwd, scale(f.lat, k * 0.18))), c = mad(mad(f.tip, f.lat, k * r * 0.48), d, r * 0.35)
      hoofShell(b, f, c, d, r * 0.62, r * 1.6)
    }
    if (f.p.dew) for (const k of [-1, 1]) b.mass({ on: f.chain, at: mad(mad(mad(f.ball, f.lat, k * r * 0.6), f.fwd, -r * 0.9), [0, 1, 0], r * 0.2), r: r * 0.28, blend: r * 0.15 })
    f.toes.push({ base: f.tip, tip: mad(f.tip, f.fwd, r), dir: f.fwd })
  },
  hoof(b, f) {
    hoofShell(b, f, mad(f.tip, f.fwd, f.r * 0.25), f.fwd, f.r * 1.1, f.r * 1.7)
    f.toes.push({ base: f.tip, tip: mad(f.tip, f.fwd, f.r), dir: f.fwd })
  },
  pillar(b, f) {
    const { r, p } = f, n = Math.round(p.toes)
    // a broad cushion that spreads under load, with nails round the front of the rim
    b.mass({ on: f.chain, at: [f.tip[0], f.g + r * 0.55, f.tip[2]], r: [r * 1.32, r * 0.6, r * 1.28], blend: r * 0.35 })
    b.mass({ on: f.chain, shape: 'crease', at: mad([f.tip[0], f.g + r * 1.05, f.tip[2]], f.lat, -r * 1.3), to: mad([f.tip[0], f.g + r * 1.05, f.tip[2]], f.lat, r * 1.3), r: r * 0.12, depth: r * 0.06 })
    for (let i = 0; i < n; i++) {
      const d = fan(f, i, n, p.spread), at = mad([f.tip[0], f.g + r * 0.42, f.tip[2]], d, r * 1.12)
      b.mass({ on: f.chain, at, r: [r * 0.36, r * 0.33, r * 0.28], rot: qLook(d), blend: r * 0.15 })
      b.part('claw', { on: f.chain, at: mad(at, d, r * 0.12), dir: norm(add(d, [0, -0.5, 0])), bend: [0, -1, 0], length: r * 0.34 * p.claw * 1.6, radius: r * 0.26, flat: 0.5, curve: 0.3, joint: f.chain.tip, rings: 4, sides: 7 })
      f.toes.push({ base: at, tip: mad(at, d, r * 0.3), dir: d })
    }
  },
  webbed(b, f) {
    const { p, r } = f, n = Math.round(p.toes), tr = r * 0.42
    b.mass({ on: f.chain, at: [f.tip[0], f.g + r * 0.6, f.tip[2]], r: [r * 1.1, r * 0.55, r * 1.0], blend: r * 0.4 })
    const ends = []
    for (let i = 0; i < n; i++) {
      const d = fan(f, i, n, p.spread), at = mad(f.tip, d, r * 0.5)
      fleshToe(b, f, at, d, { len: r * 1.7 * p.toe, rad: tr, claw: p.claw, curve: p.curve })
      ends.push(mad(at, d, r * 1.5 * p.toe))
    }
    // webbing: thin sheets between neighbouring toes
    for (let i = 0; i < n - 1; i++) {
      const c = mix(mix(ends[i], ends[i + 1], 0.5), f.tip, 0.4), d = norm(sub(mix(ends[i], ends[i + 1], 0.5), f.tip))
      b.mass({ on: f.chain, at: [c[0], f.g + tr * 0.5, c[2]], r: [len(sub(ends[i], ends[i + 1])) * 0.35, tr * 0.2, r * 0.75 * p.toe], rot: qLook(d), blend: tr * 0.4 })
    }
  },
  sucker(b, f) {
    const { r } = f
    b.mass({ on: f.chain, at: [f.tip[0], f.g + r * 0.45, f.tip[2]], r: [r * 1.5, r * 0.45, r * 1.5], blend: r * 0.5 })
    b.carve({ on: f.chain, at: [f.tip[0], f.g + -r * 0.15, f.tip[2]], r: [r * 1.05, r * 0.4, r * 1.05], region: 'sucker' })
    b.mass({ on: f.chain, shape: 'crease', at: mad([f.tip[0], f.g + r * 0.75, f.tip[2]], f.lat, -r * 1.4), to: mad([f.tip[0], f.g + r * 0.75, f.tip[2]], f.lat, r * 1.4), r: r * 0.15, depth: r * 0.08 })
  },
  pincer(b, f) {
    const { r, L } = f, d = norm(sub(f.tip, f.ball))
    for (const k of [-1, 1]) b.part('claw', { on: f.chain, at: f.tip, dir: norm(add(d, scale(f.lat, k * 0.5))), bend: scale(f.lat, -k), length: Math.max(r * 4, 0.025 * L), radius: Math.max(r * 0.9, 0.004 * L), curve: 1, joint: f.chain.tip, rings: 5, sides: 6 })
  },
  hook(b, f) {
    const { r, L } = f, d = norm(sub(f.tip, f.ball))
    b.part('claw', { on: f.chain, at: f.tip, dir: d, bend: norm(add(f.fwd, [0, -0.3, 0])), length: Math.max(r * 4, 0.022 * L), radius: Math.max(r * 0.95, 0.004 * L), curve: 0.9, joint: f.chain.tip, rings: 5, sides: 6 })
  },
  knuckles(b, f) {
    const { p, r } = f, n = Math.round(p.toes)
    // fingers curled under the palm; the weight rests on the backs of the middle bones
    for (let i = 0; i < n; i++) {
      const a = lerp(-0.5, 0.5, i / (n - 1)), at = mad(mad([f.tip[0], f.g + r * 0.62, f.tip[2]], f.lat, a * r * 1.7), f.fwd, -Math.abs(a) * r * 0.4)
      b.mass({ on: f.chain, at, r: [r * 0.42, r * 0.6, r * 0.55], blend: r * 0.25 })
      b.mass({ on: f.chain, at: mad(mad(at, f.fwd, -r * 0.45), [0, 1, 0], r * 0.2), r: [r * 0.36, r * 0.45, r * 0.38], blend: r * 0.2 })
      if (p.claw > 0) b.part('claw', { on: f.chain, at: mad(mad(at, f.fwd, -r * 0.65), [0, 1, 0], -r * 0.1), dir: norm(add(scale(f.fwd, -1), [0, 0.5, 0])), bend: [0, 1, 0], length: r * 0.5 * p.claw, radius: r * 0.17, curve: p.curve, joint: f.chain.tip, rings: 5, sides: 6 })
      f.toes.push({ base: at, tip: at, dir: f.fwd })
    }
    // thumb, set back and inside
    fleshToe(b, f, mad(mad(f.ball, f.lat, -r * 0.85), [0, 1, 0], -r * 0.2), norm(add(f.fwd, scale(f.lat, -0.6))), { len: r * 0.9, rad: r * 0.3, claw: p.claw, curve: p.curve })
  },
  flipper(b, f) {
    const { r } = f
    b.mass({ on: f.chain, at: mad([f.tip[0], f.g + r * 0.4, f.tip[2]], f.fwd, r * 0.8), r: [r * 1.4, r * 0.35, r * 1.8], rot: qLook(f.fwd), blend: r * 0.5 })
  }
}

// a hoof: a hard-walled cup, wider at the ground, with a coronet band at the hair line
function hoofShell(b, f, at, dir, w, l) {
  const { chain } = f, h = f.r * 1.15
  b.mass({ on: chain, shape: 'box', at: [at[0], f.g + h * 0.5, at[2]], r: [w, h * 0.5, l * 0.5], rot: qLook(dir), round: Math.min(w, h * 0.5) * 0.7, blend: f.r * 0.2 })
  b.mass({ on: chain, at: mad([at[0], f.g + h * 0.95, at[2]], dir, -l * 0.08), r: [w * 1.02, f.r * 0.22, l * 0.5], rot: qLook(dir), blend: f.r * 0.15 })
  b.mass({ on: chain, shape: 'crease', at: mad([at[0], f.g + h * 0.86, at[2]], scale(f.lat, 1), -w * 1.1), to: mad([at[0], f.g + h * 0.86, at[2]], f.lat, w * 1.1), r: f.r * 0.1, depth: f.r * 0.05 })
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
