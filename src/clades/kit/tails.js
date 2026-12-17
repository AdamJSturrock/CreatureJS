// Tails: one chain from the rump with a gesture (a sag and a counter-curve) and
// an end that says what the tail is for: balance, steering, defence or display.

import { clamp, lerp, qLook } from '../../core/math.js'
import { add, scale, mad, norm, cross, perp } from './shape.js'

/** Defaults per tail type. length in body lengths; droop bends it down, lift brings the tip back up. */
export const TAILS = {
  whip: { length: 1.6, thick: 0.8, droop: 0.5, lift: 0.4, curl: 0.15, taper: 2.2 },
  rudder: { length: 1.1, thick: 1.2, droop: 0.12, lift: 0.1, curl: 0, taper: 1.1, deep: 1.5 },
  club: { length: 0.9, thick: 1, droop: 0.35, lift: 0.3, curl: 0, taper: 1.2, knob: 1 },
  fan: { length: 0.7, thick: 0.9, droop: 0.2, lift: 0.35, curl: 0, taper: 1.4, rays: 9 },
  paddle: { length: 1, thick: 1.1, droop: 0.2, lift: 0.15, curl: 0, taper: 1, deep: 1.7, fin: 1 },
  plume: { length: 1.3, thick: 0.45, droop: 0.9, lift: 1.1, curl: 0.2, taper: 1.6, tuft: 1 },
  prehensile: { length: 1.3, thick: 0.85, droop: 0.6, lift: 0.2, curl: 1.4, taper: 1.5 },
  stinger: { length: 1.2, thick: 0.9, droop: -1.5, lift: 1.5, curl: 0, taper: 0.9, sting: 1 },
  split: { length: 1, thick: 0.9, droop: 0.3, lift: 0.2, curl: 0, taper: 1.3, fork: 0.55 }
}

/** Safe ranges for the options. */
export const TAIL_RANGES = { length: [0.15, 3], thick: [0.3, 1.8], droop: [-1.5, 1.5], lift: [-1.5, 1.5], curl: [0, 2], taper: [0.6, 3], deep: [0.6, 2.2], knob: [0.4, 1.8], rays: [3, 15], fin: [0, 1.6], tuft: [0.3, 1.8], sting: [0.4, 1.8], fork: [0.3, 0.8] }

/**
 * Grow a tail from the rump of a torso.
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} body  the result of torso()
 * @param {object} o  type (see TAILS) and any preset value; name, joints, ignoreSize
 * @returns {object} { chain, points, tip, dir, branches? }
 */
export function tail(b, body, o = {}, ctx = {}) {
  const type = o.type ?? 'whip', base = TAILS[type]
  if (!base) throw new RangeError(`Unknown tail "${type}". Known: ${Object.keys(TAILS).join(', ')}`)
  const p = { ...base }
  for (const k in o) if (o[k] !== undefined) p[k] = TAIL_RANGES[k] ? clamp(o[k], ...TAIL_RANGES[k]) : o[k]
  const L = body.L, root = body.tail, len = p.length * L * (type === 'split' ? p.fork : 1)
  const r0 = root.r * p.thick, side = [1, 0, 0]
  const pts = line(root.pos, root.dir, side, len, p, 7)
  const rad = profile(r0, p.taper, 8, type)
  const deep = p.deep ?? 1
  const chain = b.chain({
    name: o.name ?? 'tail', role: 'tail', on: body.spine, at: root.t ?? 0, joints: o.joints ?? (type === 'whip' || type === 'prehensile' ? 12 : 8),
    points: pts, radius: rad, height: deep === 1 ? 1 : [1, deep, deep, deep * 0.9, 0.9], width: deep === 1 ? 1 : [1, 0.85, 0.75, 0.7, 0.8],
    blend: o.blend ?? r0 * 0.8, build: o.build ?? (r0 * 0.3 < 0.012 * L ? 'sweep' : 'field'), style: { kit: type, ignoreSize: o.ignoreSize ?? false },
    limits: [{ max: 0.6 }]
  })
  // the tail root is muscle: it swells into the rump instead of plugging into it
  if (chain.build === 'field') b.mass({ on: chain, at: mad(root.pos, root.dir, r0 * 0.6), r: [r0 * 1.15, r0 * 1.1, r0 * 1.8], rot: qLook(root.dir), blend: r0 * 0.6 })
  const out = { chain, points: pts, tip: pts[pts.length - 1], dir: norm(add(pts[pts.length - 1], scale(pts[pts.length - 2], -1))), type }
  END[type]?.(b, out, p, r0, L, ctx)
  return out
}

// centre line: starts along `dir`, sags by droop, recovers by lift (the counter-curve) and curls at the tip
function line(start, dir, side, len, p, n) {
  const pts = [start.slice()], step = len / n
  let d = norm(dir)
  for (let i = 1; i <= n; i++) {
    const f = i / n, a = (p.droop * (1 - f) * 1.6 - p.lift * f * 1.4 + p.curl * f * f * f * 3) / n
    d = norm(add(scale(d, Math.cos(a)), scale(cross(side, d), -Math.sin(a))))
    pts.push(mad(pts[i - 1], d, step * (1 - f * 0.15)))
  }
  return pts
}

const profile = (r0, taper, n, type) => {
  const out = []
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1)
    out.push(r0 * Math.max(type === 'whip' ? 0.04 : 0.1, (1 - f) ** taper))
  }
  return out
}

const END = {
  club(b, t, p, r0, L) {
    const { chain, tip, dir } = t, k = p.knob * r0 * 1.6, up = perp([0, 1, 0], dir)
    b.mass({ on: chain, shape: 'box', at: mad(tip, dir, -k * 0.3), r: [k * 1.1, k * 0.8, k * 1.1], rot: qLook(dir, up), round: k * 0.55, blend: k * 0.4 })
    for (const s of [-1, 1]) b.mass({ on: chain, at: mad(mad(tip, cross(up, dir), s * k * 0.9), dir, -k * 0.4), r: [k * 0.55, k * 0.5, k * 0.75], rot: qLook(dir, up), blend: k * 0.25 })
    for (const s of [-1, 1]) b.part('spike', { on: chain, at: mad(mad(tip, cross(up, dir), s * k * 1.3), dir, -k * 0.4), dir: norm(add(cross(up, dir), scale(dir, -0.2 * s)).map(v => v * s)), length: k * 0.9, radius: k * 0.32, curve: 0.2, joint: chain.tip })
  },
  fan(b, t, p, r0, L) {
    const { chain, tip, dir } = t, n = Math.round(p.rays), up = perp([0, 1, 0], dir), side = cross(up, dir)
    for (let i = 0; i < n; i++) {
      const a = lerp(-1.1, 1.1, i / (n - 1)), d = norm(add(add(scale(dir, Math.cos(a)), scale(side, Math.sin(a))), scale(up, 0.25)))
      b.part('spine', { on: chain, at: mad(tip, dir, -r0 * 0.3), dir: d, length: L * 0.42 * (1 - Math.abs(a) * 0.3), radius: Math.max(r0 * 0.3, 0.012 * L), curve: 0.3, flat: 0.35, bend: up, joint: chain.tip })
    }
  },
  paddle(b, t, p, r0) {
    // a fin keel along the top and bottom of the rear half
    const { chain } = t
    for (let i = 0; i < 6; i++) {
      const f = 0.35 + i * 0.11, c = chain.frame(f), r = chain.radiusAt(f) * chain.heightAt(f), h = r0 * p.fin * (0.6 + Math.sin(f * Math.PI) * 0.5)
      for (const s of [1, -1]) b.mass({ on: chain, shape: 'box', at: mad(c.pos, c.up, s * (r + h * 0.4)), r: [r0 * 0.06, h * 0.55, chain.radiusAt(f) * 0.9 + r0 * 0.25], rot: qLook(c.dir, c.up), round: r0 * 0.05, blend: r0 * 0.12 })
    }
  },
  plume(b, t, p, r0, L) {
    const { chain } = t
    b.part('quills', { on: chain, from: 0.82, to: 1, rows: 7, count: 6, spread: Math.PI * 2, length: L * 0.32 * p.tuft, radius: L * 0.005, lean: -0.3, fan: 1.2, curve: 0.5, jitter: 0.45 })
  },
  stinger(b, t, p, r0, L) {
    const { chain, tip, dir } = t, k = r0 * p.sting
    b.mass({ on: chain, at: mad(tip, dir, -k * 0.6), r: [k * 0.75, k * 0.85, k * 1.3], rot: qLook(dir), blend: k * 0.3 })
    b.part('claw', { on: chain, at: mad(tip, dir, k * 0.3), dir: norm(add(dir, [0, -0.3, 0])), bend: [0, -1, 0], length: k * 2.2, radius: k * 0.35, curve: 1.2, joint: chain.tip })
  },
  split(b, t, p, r0, L) {
    const { chain, tip, dir } = t, len = p.length * L * (1 - p.fork) * 1.4, r = chain.radiusAt(1)
    t.branches = [-1, 1].map(s => {
      const d = norm(add(dir, [s * 0.45, 0.05, 0])), pts = line(tip, d, [1, 0, 0], len, { ...p, droop: p.droop * 0.5 }, 5)
      return b.chain({ name: `${chain.name}.fork${s > 0 ? '.L' : '.R'}`, role: 'tail', on: chain, at: 1, joints: 6, points: pts, radius: [r * 1.1, r * 0.7, r * 0.35, r * 0.08], blend: r * 0.6, build: r * 0.3 < 0.012 * L ? 'sweep' : 'field', style: { kit: 'split' } })
    })
  }
}

/** Every tail type, for menus and tests. */
export const TAIL_TYPES = Object.keys(TAILS)
