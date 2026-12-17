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
  const { on, from = 0.1, to = 0.95, height = 2.2, thin = 0.16, overhang = 0.7, rake = 0.6, shape = 'rise' } = o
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

/** A dorsal sail: a pleated fin of skin on rays along the back. o: on, from, to, height (builder units), rays, lean */
export function sail(b, o, ctx) {
  const { on, from = 0.2, to = 0.88, height = 0.3, rays, lean = 0.35, scallop = 0.16, shape = 'arch' } = o, g = grow(ctx)
  const h = height * g, env = shape === 'arch' ? [0.25, 0.75, 1, 0.85, 0.45] : shape === 'rise' ? [0.2, 0.45, 0.7, 0.95, 1] : [1, 0.95, 0.8, 0.55, 0.25]
  b.part('fin', { on, from, to, theta: 0, height: env.map(k => k * h), rays: rays ?? 11, lean, scallop, pleats: 0, thickness: 0.006 })
}

/** Overlapping armour plates down the back, in one row or two. o: on, from, to, count, size (builder units), pairs, keel */
export function plates(b, o, ctx) {
  const { on, from = 0.08, to = 0.92, count = 8, size = 0.12, pairs = false, keel = 0.6, tilt = 0.6 } = o, g = grow(ctx)
  const len = [0.6, 0.9, 1, 0.9, 0.6].map(k => k * size * g)
  for (const th of pairs ? [0.32, -0.32] : [0]) b.part('plateRow', { on, from, to, count, theta: th, length: len, width: len.map(v => v * 0.9), thickness: len.map(v => v * 0.14), keel, tilt, overlap: 0.25 })
}

/** An inflatable throat sac with pleats. o: on (neck or head), t, size (builder units) */
export function throatSac(b, o, ctx) {
  const { on, t = 0.6, size = 0.16, pleats = 5 } = o, c = on.frame(t), r = on.radiusAt(t) * on.heightAt(t)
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

/** A mane of locks along the top of the neck and back. o: on, from, to, length (builder units), spread */
export function mane(b, o, ctx) {
  const { on, from = 0.05, to = 0.95, length = 0.22, spread = 1.3, droop = 0.4, lift = 0.6 } = o
  b.part('tuft', { on, from, to, theta: 0, spread, length: [length * 0.7, length, length * 0.85].map(v => v * grow(ctx)), lift, droop, curl: 0.3, clump: 0.6, jitter: 0.3 })
}

/** A frilled collar round a chain, standing out and leaning towards the head. o: on, t, length (builder units), span, rays */
export function ruff(b, o, ctx) {
  const { on, t = 0.15, length = 0.12, span = 4.2, rays = 11, tilt = 0.5 } = o
  b.part('frill', { on, t, span, theta: 0, length: length * grow(ctx), rays, tilt, scallop: 0.2 })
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
    if (it.kind === 'plates' || it.kind === 'throatSac' || it.kind === 'glow') o.size = (it.size ?? { glow: 0.02, plates: 0.12, throatSac: 0.16 }[it.kind]) * k
    fn(b, o, ctx)
    return { kind: it.kind, tier, scale: k }
  })
}

/** Every ornament kind, for menus and tests. */
export const ORNAMENTS = Object.keys(KINDS)
