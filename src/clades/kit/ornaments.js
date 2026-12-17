// Ornaments: horns, crests, sails, spines, plates, sacs, dewlaps, manes, ruffs and
// glow organs. Sizes follow allo.ornament (young animals carry little), and
// dress() keeps the 70/25/5 rule: one accent, one rhythm, the rest calm.

import { clamp, lerp, qLook } from '../../core/math.js'
import { add, sub, scale, mad, norm, cross, len, fold, skinHit } from './shape.js'

const lengthOf = c => { let s = 0; for (let i = 1; i < c.points.length; i++) s += len(sub(c.points[i], c.points[i - 1])); return s }
const grow = ctx => ctx?.allo?.ornament ?? 1

/** Horn sets as options for the 'horn' part. t and theta place the base on the head chain; size is in head lengths. */
export const HORN_SETS = {
  swept: { t: 0.22, theta: 0.62, pair: true, length: 0.9, radius: 0.075, curve: 1.0, lean: -1.25, splay: 0.35, ridge: 0.07, ridges: 9 },
  spiral: { t: 0.2, theta: 0.85, pair: true, length: 1.5, radius: 0.11, curve: 3.6, twist: 1.1, curl: 0.4, lean: -0.5, splay: 0.8, ridge: 0.1, ridges: 16 },
  forked: { t: 0.62, theta: 0.45, pair: true, length: 0.75, radius: 0.085, curve: 0.5, lean: 0.55, splay: 0.6, fork: 0.55, forkSpread: 0.55 },
  antler: { t: 0.18, theta: 0.55, pair: true, length: 1.4, radius: 0.045, curve: 0.7, lean: -0.55, splay: 0.6, branches: 3, branchAt: [0.25, 0.85], branchLength: 0.45, ridge: 0.03 },
  plough: { t: 0.78, theta: 0, pair: false, length: 0.55, radius: 0.13, curve: -0.5, lean: 0.9, flare: 0.8, blade: 1.25, flat: 0.35 },
  crown: { t: 0.06, theta: 0, pair: false, length: 0.38, radius: 0.04, curve: 0.3, lean: -1.1, ring: 7, arc: 2.6 },
  nasal: { t: 0.86, theta: 0, pair: false, length: 0.6, radius: 0.12, curve: 0.55, lean: 0.25, ridge: 0.04, ridges: 7 }
}

/**
 * Horns on a head chain.
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} o  type (see HORN_SETS), on (head chain), size (multiplier), unit (head length, builder units),
 *   t, theta and any 'horn' part option to override
 */
export function horns(b, o, ctx) {
  const type = o.type ?? 'swept', set = HORN_SETS[type]
  if (!set) throw new RangeError(`Unknown horn set "${type}". Known: ${Object.keys(HORN_SETS).join(', ')}`)
  const { on, size = 1, unit = lengthOf(o.on), type: _, kind, ...rest } = o
  const k = unit * clamp(size, 0.2, 2.5) * grow(ctx), p = { ...set, ...rest }
  const { pair, ring, arc, t, theta, length, radius, ...spec } = p
  const part = (th, extra = {}) => b.part('horn', { ...spec, on, t, theta: th, length: length * k, radius: radius * k * Math.sqrt(Math.max(0.5, size)), ...extra })
  if (ring) for (let i = 0; i < ring; i++) part(lerp(-arc / 2, arc / 2, i / (ring - 1)), { length: length * k * (1 - Math.abs(i / (ring - 1) - 0.5) * 0.9) })
  else if (pair) { part(theta); part(-theta) } else part(theta)
}

/**
 * A blade of flesh along the top of a chain: crest, keel or casque. Extends past the end by `overhang`.
 * o: on, from, to (t), height (in units of the chain's radius), thin, overhang, rake (sweeps the top back)
 */
export function crest(b, o, ctx) {
  const { on, from = 0.1, to = 0.95, height = 1.4, thin = 0.18, overhang = 0.4, rake = 0.6, shape = 'rise' } = o
  const n = 7, g = grow(ctx)
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), t = lerp(from, to, f), c = on.frame(t), r = on.radiusAt(t) * on.heightAt(t)
    const env = shape === 'rise' ? 0.35 + 0.65 * f : shape === 'arch' ? Math.sin(Math.PI * (0.12 + 0.76 * f)) : 1 - 0.6 * f
    const h = height * r * env * g, top = mad(skinHit(b, [on], c.pos, c.up, r * 8), c.up, -r * 0.25), back = norm(add(scale(c.dir, -rake * f), c.up))
    b.mass({ on, shape: 'box', at: mad(top, back, h * 0.5), r: [Math.max(r * thin, 0.004), h * 0.5 + r * 0.1, on.radiusAt(t) * 0.8], rot: qLook(c.dir, back), round: Math.max(r * thin, 0.004) * 0.9, blend: r * 0.15 })
  }
  if (overhang > 0) {
    const c = on.frame(to), r = on.radiusAt(to) * on.heightAt(to), h = height * r * g
    b.mass({ on, shape: 'box', at: mad(mad(c.pos, c.up, r + h * 0.4), c.dir, r * overhang), r: [Math.max(r * thin * 0.8, 0.004), h * 0.45, r * overhang * 1.2], rot: qLook(norm(add(c.dir, scale(c.up, rake))), c.up), round: Math.max(r * thin * 0.7, 0.004), blend: r * 0.2 })
  }
}

/** A row of spines down the midline of a chain. o: on, from, to, count, length (builder units), lean, curve, theta */
export function spines(b, o, ctx) {
  const { on, from = 0.1, to = 0.9, count = 9, length = 0.1, radius, lean = -1.1, curve = 0.4, theta = 0, kind = 'spine', flat, envelope = 'arch' } = o
  const g = grow(ctx)
  for (let i = 0; i < count; i++) {
    const f = count > 1 ? i / (count - 1) : 0.5, env = envelope === 'arch' ? Math.sin((0.15 + f * 0.7) * Math.PI) : envelope === 'fall' ? 1 - f * 0.7 : 0.3 + f * 0.7
    b.part(kind, { on, t: lerp(from, to, f), theta, length: length * env * g, radius: radius ?? length * 0.16, lean, curve, flat })
  }
}

/** A dorsal sail: tall spines joined by a web of skin. o: on, from, to, count, height (builder units) */
export function sail(b, o, ctx) {
  const { on, from = 0.25, to = 0.85, count = 9, height = 0.3, lean = -0.35, web = 0.8 } = o, g = grow(ctx)
  const tops = []
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1), t = lerp(from, to, f), c = on.frame(t), r = on.radiusAt(t) * on.heightAt(t)
    const h = height * Math.sin((0.1 + f * 0.8) * Math.PI) ** 0.7 * g, d = norm(add(c.up, scale(c.dir, lean)))
    b.part('spine', { on, t, theta: 0, length: h * 1.05, radius: h * 0.035 + 0.003, lean: 0, dir: d, curve: 0.15, flat: 0.7 })
    tops.push({ base: mad(skinHit(b, [on], c.pos, c.up, r * 8), c.up, -r * 0.15), d, h, c, r })
  }
  // web: thin sheets between the spines, lower than the spines so the tips stand clear
  for (let i = 0; i < tops.length - 1; i++) {
    const A = tops[i], B = tops[i + 1], h = Math.min(A.h, B.h) * web, mid = mad(scale(add(A.base, B.base), 0.5), norm(add(A.d, B.d)), h * 0.45)
    b.mass({ on, shape: 'box', at: mid, r: [A.r * 0.13, h * 0.47, len(sub(B.base, A.base)) * 0.58], rot: qLook(norm(sub(B.base, A.base)), norm(add(A.d, B.d))), round: A.r * 0.12, blend: A.r * 0.1 })
  }
}

/** Overlapping armour plates down the back, in one row or alternating pairs. o: on, from, to, count, size, pairs */
export function plates(b, o, ctx) {
  const { on, from = 0.05, to = 0.95, count = 8, size = 0.12, pairs = false, lean = -1.2 } = o, g = grow(ctx)
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1), env = Math.sin((0.12 + f * 0.76) * Math.PI)
    const th = pairs ? (i % 2 ? 0.28 : -0.28) : 0
    b.part('spine', { on, t: lerp(from, to, f), theta: th, length: size * env * g, radius: size * env * g * 0.55, flat: 0.16, lean, curve: 0.25, blunt: 0.35, thin: -0.3, keel: 0 })
  }
}

/** An inflatable throat sac with pleats. o: on (neck or head), t, size (builder units) */
export function throatSac(b, o, ctx) {
  const { on, t = 0.4, size = 0.12, pleats = 5 } = o, c = on.frame(t), r = on.radiusAt(t) * on.heightAt(t)
  const at = mad(c.pos, c.up, -r * 0.7 - size * 0.45), s = size * grow(ctx)
  b.mass({ on, at, r: [s * 0.85, s * 0.75, s * 1.1], rot: qLook(c.dir, c.up), blend: s * 0.35 })
  for (let i = 0; i < pleats; i++) {
    const a = lerp(-0.9, 0.9, i / (pleats - 1)), side = cross(c.dir, c.up)
    const out = norm(add(scale(c.up, -Math.cos(a)), scale(side, Math.sin(a))))
    fold(b, on, [on], [mad(at, c.dir, s * 0.8), at, mad(at, c.dir, -s * 0.8)], out, { width: s * 0.12, depth: s * 0.05 })
  }
}

/** A thin fold of skin hanging under the neck. o: on (neck), from, to, depth (builder units) */
export function dewlap(b, o, ctx) {
  const { on, from = 0.15, to = 0.85, depth = 0.1 } = o, g = grow(ctx), n = 5
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), t = lerp(from, to, f), c = on.frame(t), r = on.radiusAt(t) * on.heightAt(t)
    const h = depth * Math.sin((0.1 + f * 0.8) * Math.PI) * g, down = norm(add(scale(c.up, -1), [0, -0.4, 0]))
    b.mass({ on, shape: 'box', at: mad(mad(c.pos, c.up, -r * 0.6), down, h * 0.5), r: [Math.max(r * 0.12, 0.005), h * 0.5 + r * 0.15, on.radiusAt(t) * 0.75], rot: qLook(c.dir, scale(down, -1)), round: Math.max(r * 0.1, 0.004), blend: r * 0.2 })
  }
}

/** A mane of long quills along the top of the neck and back. o: on, from, to, length (builder units), rows */
export function mane(b, o, ctx) {
  const { on, from = 0.05, to = 0.95, length = 0.14, rows = 3, count = 12, spread = 0.8 } = o
  b.part('quills', { on, from, to, rows, count, spread, length: length * grow(ctx), radius: length * 0.03, lean: -1.25, fan: 0.4, curve: 0.5, jitter: 0.35 })
}

/** A collar of quills round a chain, like a lion's ruff or a frilled collar. o: on, t, length (builder units) */
export function ruff(b, o, ctx) {
  const { on, t = 0.1, length = 0.12, count = 14, rows = 2 } = o
  b.part('quills', { on, from: Math.max(0, t - 0.06), to: t + 0.06, rows: count, count: rows, spread: Math.PI * 1.7, length: length * grow(ctx), radius: length * 0.05, lean: -0.6, fan: 0.9, curve: 0.3, jitter: 0.2 })
}

/**
 * Glow organs: small domed photophores with a lit pit (region 'glow'). Keep them under 15% of the body.
 * o: on, from, to, count, size (builder units), theta (one side; mirrored when pair)
 */
export function glow(b, o) {
  const { on, from = 0.2, to = 0.8, count = 5, size = 0.02, theta = 1.6, pair = true } = o
  for (const s of pair ? [1, -1] : [1]) for (let i = 0; i < count; i++) {
    const t = lerp(from, to, count > 1 ? i / (count - 1) : 0.5), c = on.frame(t), r = on.radiusAt(t)
    const th = theta * s, dir = norm(add(scale(c.up, Math.cos(th) * on.heightAt(t)), scale(c.side, Math.sin(th) * on.widthAt(t))))
    const at = mad(c.pos, dir, r * 0.97)
    b.mass({ on, at, r: size * 1.1, blend: size * 0.5 })
    b.carve({ on, at: mad(at, dir, size * 0.95), r: size * 0.55, region: 'glow' })
  }
}

const KINDS = { horns, crest, spines, sail, plates, throatSac, dewlap, mane, ruff, glow }
const TIER = { accent: 1, rhythm: 0.62, calm: 0.38 }

/**
 * Dress a creature by the 70/25/5 rule. Each item is { kind, tier, ...options } where tier is
 * 'accent' (one focal ornament), 'rhythm' (one repeated family) or 'calm'. A second accent is
 * demoted to rhythm and a second rhythm to calm, so no creature shouts everywhere at once.
 * Returns the items as placed, with their final tier and scale.
 */
export function dress(b, items, ctx) {
  let accent = false, rhythm = false
  return items.map(it => {
    let tier = it.tier ?? 'calm'
    if (tier === 'accent') { if (accent) tier = 'rhythm'; else accent = true }
    if (tier === 'rhythm') { if (rhythm) tier = 'calm'; else rhythm = true }
    const k = TIER[tier], fn = KINDS[it.kind]
    if (!fn) throw new RangeError(`Unknown ornament "${it.kind}". Known: ${Object.keys(KINDS).join(', ')}`)
    const { kind, tier: _, ...o } = it
    if (it.kind === 'horns') o.size = (it.size ?? 1) * k
    for (const key of ['length', 'height', 'depth']) if (typeof o[key] === 'number') o[key] *= k
    if (it.kind === 'plates' || it.kind === 'throatSac' || it.kind === 'glow') o.size = (it.size ?? (it.kind === 'glow' ? 0.02 : 0.12)) * k
    fn(b, o, ctx)
    return { kind: it.kind, tier, scale: k }
  })
}

/** Every ornament kind, for menus and tests. */
export const ORNAMENTS = Object.keys(KINDS)
