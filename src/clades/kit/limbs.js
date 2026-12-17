// Limbs: a hinged chain laid from a girdle to the ground, then dressed with the
// masses that make it read as anatomy: a thigh that starts high on the croup, a
// triceps filling the angle behind the shoulder, hard knobbed joints, tendons
// standing off thin lower legs and folds of skin on the inside of each bend.

import { clamp, lerp, qLook } from '../../core/math.js'
import { slab as rawSlab, belly as rawBelly, fold, hollow, ruck, skinHit, add, sub, scale, mad, dot, cross, norm, len, perp, mix } from './shape.js'

// the radius of a hinged chain near a point, its larger half-axis
function radiusNear(c, p) {
  let best = 1e9, bt = 0
  const n = c.points.length - 1
  for (let i = 0; i < n; i++) {
    const a = c.points[i], d = sub(c.points[i + 1], a), l2 = Math.max(1e-12, dot(d, d)), f = clamp(dot(sub(p, a), d) / l2), q = mad(a, d, f), e = len(sub(p, q))
    if (e < best) { best = e; bt = (i + f) / n }
  }
  return c.radiusAt(bt) * Math.max(c.widthAt(bt), c.heightAt(bt))
}

// a flat muscle is never wider than half the span it covers, nor much thicker than the limb
const slab = (b, on, a, c, o) => {
  const span = len(sub(c, a)), cap = radiusNear(on, mix(a, c, 0.5)) * 1.3
  rawSlab(b, on, a, c, { ...o, wide: Math.min(o.wide, span * 0.5), thick: Math.min(o.thick, span * 0.38, cap) })
}

// a muscle belly is always longer than it is thick, so short stout bones never grow balls, and it
// never swells far past the limb it sits on
const belly = (b, on, at, dir, front, r, blend) => {
  const cap = radiusNear(on, at) * 1.3
  rawBelly(b, on, at, dir, front, [Math.min(r[0], r[2] / 1.6, cap), Math.min(r[1], r[2] / 1.5, cap), r[2]], blend)
}
import { foot as makeFoot } from './feet.js'

// d: direction as [out, down, forward]. l: share of the limb's length. r: radius at the start, in body lengths.
const S = (d, l, r) => ({ d, l, r })
export const LIMBS = {
  digitigrade: {
    hind: [S([0.06, 1, 0.34], 0.34, 0.07), S([0.02, 1, -0.82], 0.44, 0.034), S([-0.02, 1, 0.26], 0.27, 0.021), S([0, 0.14, 1], 0.1, 0.03)], end: 0.032,
    fore: [S([-0.05, 1, -0.42], 0.39, 0.06), S([0, 1, 0.04], 0.34, 0.032), S([0, 1, 0.45], 0.13, 0.022), S([0, 0.14, 1], 0.09, 0.028)], dress: 'mammal', foot: 'padded'
  },
  plantigrade: {
    hind: [S([0.05, 1, 0.28], 0.45, 0.08), S([0.02, 1, -0.2], 0.42, 0.05), S([0, 0.1, 1], 0.22, 0.04)], end: 0.038,
    fore: [S([0.04, 1, -0.16], 0.45, 0.072), S([0, 1, 0.12], 0.42, 0.046), S([0, 0.14, 1], 0.15, 0.032)], dress: 'mammal', foot: 'clawed'
  },
  unguligrade: {
    hind: [S([0.06, 1, 0.55], 0.3, 0.075), S([0.02, 1, -0.62], 0.36, 0.045), S([0, 1, 0.04], 0.34, 0.024), S([0, 1, 0.75], 0.09, 0.024)], end: 0.03,
    fore: [S([0.04, 1, -0.55], 0.26, 0.07), S([0, 1, 0.03], 0.38, 0.045), S([0, 1, 0], 0.3, 0.023), S([0, 1, 0.7], 0.09, 0.024)], dress: 'mammal', foot: 'hoof'
  },
  pillar: {
    hind: [S([0.03, 1, 0.12], 0.5, 0.1), S([0, 1, -0.06], 0.45, 0.074), S([0, 1, 0.14], 0.07, 0.064)], end: 0.07,
    fore: [S([0.03, 1, -0.08], 0.5, 0.095), S([0, 1, 0.05], 0.45, 0.07), S([0, 1, 0.12], 0.07, 0.062)], dress: 'mammal', foot: 'pillar'
  },
  sprawled: {
    hind: [S([1, 0.3, 0.2], 0.32, 0.064), S([0.25, 1, 0.12], 0.34, 0.046), S([0.4, 0.08, 1], 0.18, 0.03)], end: 0.022,
    fore: [S([1, 0.3, -0.15], 0.3, 0.058), S([0.15, 1, 0.15], 0.32, 0.044), S([0.5, 0.08, 1], 0.15, 0.028)], dress: 'reptile', foot: 'clawed'
  },
  arched: {
    hind: [S([1, -0.1, 0], 0.1, 0.064), S([1, -0.45, 0], 0.34, 0.056), S([0.45, 1, 0], 0.4, 0.042), S([1, 0.32, 0], 0.2, 0.026)], end: 0.02,
    dress: 'shell', foot: 'hook', yaw: { fore: 0.55, mid: 0.05, hind: -0.55 }
  },
  stilt: {
    hind: [S([0.4, 1, 0.12], 0.36, 0.036), S([0.18, 1, -0.14], 0.36, 0.022), S([0.08, 1, 0.06], 0.38, 0.017), S([0.05, 0.12, 1], 0.05, 0.016)], end: 0.012,
    fore: [S([0.4, 1, -0.1], 0.36, 0.036), S([0.18, 1, 0.14], 0.36, 0.022), S([0.08, 1, 0.02], 0.38, 0.017), S([0.05, 0.12, 1], 0.05, 0.016)],
    dress: 'stilt', foot: 'bird3', knobs: 1.9
  },
  hopper: {
    hind: [S([0.08, 1, 1.0], 0.3, 0.085), S([0.02, 1, -1.05], 0.4, 0.04), S([0, 0.24, 1], 0.32, 0.026), S([0, 0.04, 1], 0.08, 0.022)], end: 0.02,
    fore: [S([0.08, 1, 0.1], 0.4, 0.035), S([0, 0.6, 1], 0.32, 0.025), S([0, 0.5, 1], 0.12, 0.018)], dress: 'mammal', foot: 'clawed', free: { fore: 0.32 }
  },
  knuckle: {
    fore: [S([0.42, 1, -0.32], 0.44, 0.075), S([-0.16, 1, 0.34], 0.46, 0.056), S([0, 1, 0.08], 0.12, 0.034), S([0, 0.15, 1], 0.06, 0.042)], end: 0.046, forearm: 1.5,
    hind: [S([0.08, 1, 0.3], 0.42, 0.07), S([0.02, 1, -0.22], 0.4, 0.045), S([0, 0.1, 1], 0.2, 0.035)], dress: 'mammal', foot: 'knuckles', hindFoot: 'clawed', role: 'arm'
  },
  raptorial: {
    fore: [S([0.12, 1, 0.4], 0.36, 0.045), S([0.02, -0.5, -1], 0.36, 0.032), S([0.04, 1, 0.55], 0.28, 0.022)], end: 0.008,
    dress: 'raptor', foot: false, role: 'arm', free: { fore: 0.55, hind: 0.55, mid: 0.55 }
  },
  wing: {
    fore: [S([1, -0.1, -0.3], 0.3, 0.045), S([1, 0.08, 0.3], 0.42, 0.03), S([1, 0, 0.05], 0.28, 0.018)], end: 0.01,
    dress: 'wing', foot: false, role: 'wing', free: { fore: 1.3, hind: 1.3, mid: 1.3 }
  },
  flipper: {
    fore: [S([1, 0.45, -0.1], 0.2, 0.065), S([1, 0.35, -0.35], 0.25, 0.048), S([1, 0.3, -0.65], 0.55, 0.042)], end: 0.012,
    dress: 'flipper', foot: false, role: 'fin', free: { fore: 0.6, hind: 0.45, mid: 0.5 }
  },
  tentacle: { dress: 'tentacle', foot: false, role: 'tentacle', free: { fore: 1.2, hind: 1.2, mid: 1.2 } }
}

/** Safe ranges for the options, for genes and sliders. */
export const LIMB_RANGES = { thick: [0.55, 1.7], crouch: [0, 1], splay: [0, 1], reach: [0.2, 2.5], yaw: [-1.2, 1.2], knobs: [0, 2.5], muscle: [0, 1.5] }

const fit = (k, v) => v === undefined ? v : clamp(v, ...LIMB_RANGES[k])

/**
 * Grow one limb on a torso.
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} body  the result of torso()
 * @param {object} o  type (see LIMBS), side (+1 left, -1 right), at ('fore', 'hind', 'mid' or a girdle t),
 *   thick, crouch, splay, yaw, reach (free limbs, in body lengths), muscle, knobs, segments (length
 *   multipliers for the upper, middle and lower bones, 0.5 to 1.8), foot (a foot type,
 *   { type, ... } or false), name, order, root ({ pos, t } to override the girdle)
 * @returns {object} { chain, points, joints, foot, marks }
 */
export function limb(b, body, o = {}, ctx = {}) {
  const type = o.type ?? 'digitigrade', spec = LIMBS[type]
  if (!spec) throw new RangeError(`Unknown limb "${type}". Known: ${Object.keys(LIMBS).join(', ')}`)
  const s = o.side ?? 1, where = typeof o.at === 'number' ? 'mid' : o.at ?? 'hind', L = body.L
  const root = o.root ?? (where === 'hind' ? body.hip(s) : where === 'fore' ? body.shoulder(s) : body.girdle(o.at, s))
  const name = (o.name ?? where) + (s > 0 ? '.L' : '.R')
  const thick = fit('thick', o.thick) ?? 1, allo = ctx.allo ?? {}, upright = allo.upright ?? 0.5
  const crouch = fit('crouch', o.crouch) ?? (1 - upright) * 0.5, splay = fit('splay', o.splay) ?? 0.2
  const muscle = fit('muscle', o.muscle) ?? 1
  if (type === 'tentacle') return tentacle(b, body, { ...o, s, root, name, L, thick, where }, ctx)
  // segment proportions: [upper, middle, lower...] multipliers, each kept inside a safe range;
  // the last value carries on to any further segments (the foot)
  const prop = o.segments ?? [1], segs = (spec[where] ?? spec.hind ?? spec.fore).map((g, i) => ({ ...g, d: g.d.slice(), l: g.l * clamp(prop[Math.min(i, prop.length - 1)] ?? 1, 0.5, 1.8) }))
  const free = spec.free?.[where], grounded = o.grounded ?? !free, role = o.role ?? (grounded ? 'leg' : spec.role ?? 'arm')
  const yaw = fit('yaw', o.yaw) ?? spec.yaw?.[where] ?? 0
  const bulk = ['stilt', 'shell'].includes(spec.dress) ? 1 : body.bulk?.[where === 'fore' ? 'fore' : 'hind'] ?? 1
  // small animals do have slimmer legs, but past a point they read as sticks
  const load = grounded ? Math.max(allo.limb ?? 1, 0.85) : 1, R = L * thick * load * bulk

  // posture: crouch deepens the zigzag, splay pushes the feet out
  segs.forEach((g, i) => {
    if (i < segs.length - 1 && Math.abs(g.d[1]) > 0.3) g.d[2] *= 1 + crouch * 0.7
    g.d[0] += splay * 0.25 * (i === 0 ? 1 : 0.5)
    const c = Math.cos(yaw), si = Math.sin(yaw), ox = g.d[0], fz = g.d[2]
    g.d = [ox * c - fz * si, g.d[1], ox * si + fz * c]
  })
  const dirs = segs.map(g => norm([g.d[0] * s, -g.d[1], g.d[2]]))
  const endR = (spec.end ?? 0.02) * R
  let k
  if (grounded) {
    const drop = segs.reduce((a, g, i) => a - dirs[i][1] * g.l, 0)
    k = Math.max(0.05 * L, root.pos[1] - endR) / Math.max(0.05, drop)
    // The upper bone lives inside the trunk's outline: the elbow comes down to the brisket and the
    // stifle to the belly line, and the lower bones share the rest of the drop. Otherwise a short,
    // stout upper arm hangs below the chest like a ball.
    const line = where === 'fore' ? body.chestBottom : where === 'hind' ? body.belly : undefined, d0 = -dirs[0][1]
    if (['mammal', 'reptile'].includes(spec.dress) && line !== undefined && d0 > 0.3 && segs.length > 2) {
      const want = root.pos[1] - line, have = d0 * segs[0].l * k, rest = drop - d0 * segs[0].l
      if (want > have * 1.15 && want < (root.pos[1] - endR) * 0.6 && rest > 0.05) {
        const k0 = want / (d0 * segs[0].l), kr = (root.pos[1] - endR - want) / rest
        segs.forEach((g, i) => { g.l *= (i ? kr : k0) / k })
      }
    }
  } else k = (fit('reach', o.reach) ?? free) * L
  const points = [root.pos.slice()]
  segs.forEach((g, i) => points.push(mad(points[i], dirs[i], g.l * k)))
  if (grounded) points[points.length - 1][1] = endR

  // radius: one value per joint, with knobs swelling at the hinges of thin legs
  const knobs = fit('knobs', o.knobs) ?? spec.knobs ?? 0, rj = [...segs.map(g => g.r * R), endR]
  // the root is buried in the girdle, so it can be thick; that keeps the mesher from turning a
  // muscled limb into a bare tube at coarse detail
  // weight: under a heavy trunk the lower bones thicken towards a column, most at the foot, so a
  // barrel never stands on a horse's shins
  const heavy = spec.dress === 'mammal' && type !== 'pillar' ? clamp((bulk * thick - 1.1) / 0.7) : 0
  for (let i = 1; i < rj.length; i++) rj[i] *= 1 + heavy * 0.65 * (i / (rj.length - 1))
  const natural0 = rj[0]
  if (['mammal', 'reptile'].includes(spec.dress)) rj[0] = Math.max(rj[0], 0.085 * R)
  let radius = rj
  let deep = null, flat = null
  if (knobs > 0) {
    // long bones: narrowest mid-shaft, flaring like a trumpet into each joint, and the joint wider
    // side to side than front to back, like paired condyles. No ball on a stick.
    const R8 = [1, 1.3, 1.04, 0.9, 0.84, 0.9, 1.04, 1.3], W8 = [1.32, 1.15, 1, 0.94, 0.92, 0.94, 1, 1.15], H8 = [0.84, 0.92, 1, 1.05, 1.06, 1.05, 1, 0.92]
    radius = []; deep = []; flat = []
    for (let i = 0; i < rj.length - 1; i++) for (let j = 0; j < 8; j++) {
      const base = lerp(rj[i], rj[i + 1], j / 8)
      radius.push(j === 0 && i ? rj[i] * (1 + knobs * 0.42) : base * (i || j > 3 ? R8[j] : 1)); flat.push(i || j > 3 ? W8[j] : 1); deep.push(i || j > 3 ? H8[j] : 1)
    }
    radius.push(endR); flat.push(1); deep.push(1)
  }
  // Arthropod legs are hard tubes: each segment swells along its length and necks down into a
  // narrow soft joint, the thigh is a blade taller than it is wide, and the last segment runs along
  // the ground in small beads to the claw. Written into the chain, so it holds as a swept tube.
  if (spec.dress === 'shell') {
    // each segment starts narrow and ends in a flared cup that holds the next one's narrow base
    const R8 = [0.68, 0.84, 0.94, 1.0, 1.04, 1.08, 1.13, 1.12], n = rj.length - 1
    radius = []; deep = []; flat = []
    for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) {
      const base = lerp(rj[i], rj[i + 1], j / 8), last = i === n - 1
      radius.push(base * (last ? 0.85 + 0.15 * Math.cos(j / 8 * Math.PI * 6) : i === 0 && j < 2 ? 1 : R8[j]))
      flat.push(i === 1 ? 0.78 : 1); deep.push(i === 1 ? 1.28 : 1)
    }
    radius.push(endR); flat.push(1); deep.push(1)
  }
  // The section of each bone is written into the chain itself, so it holds whether the mesher keeps
  // the limb as flesh or sweeps its thin lower half as a tube: a bony end wider than it is deep, a
  // muscle belly high on the bone and deeper than it is wide, a pinch of tendon above the next joint.
  if (!knobs && ['mammal', 'reptile'].includes(spec.dress)) {
    // pillars are columns: barely any waist, so they stay flesh and carry their feet
    const [R6, W6, H6] = type === 'pillar'
      ? [[1.03, 1.05, 1.0, 0.96, 0.93, 0.96], [1.08, 1, 0.97, 0.95, 0.95, 1], [0.95, 1.05, 1.06, 1.04, 1, 0.97]]
      : [[1.06, 1.12, 1.0, 0.86, 0.76, 0.84], [1.18, 0.98, 0.9, 0.84, 0.8, 0.96], [0.9, 1.1, 1.14, 1.12, 1.04, 0.94]]
    const paw = ['digitigrade', 'plantigrade', 'hopper', 'knuckle', 'sprawled'].includes(type)
    radius = []; deep = []; flat = []
    for (let i = 0; i < rj.length - 1; i++) for (let j = 0; j < 6; j++) {
      const f = j / 6, last = i === rj.length - 2, top = i === 0
      // the waist suits a slender bone; on a thick one it fades, or the limb turns to balloons
      const ease = clamp((rj[i] - 0.035 * L) / (0.05 * L)) * 0.7, k6 = R6.map(v => lerp(v, 1, ease))
      // a thin shin or forearm carries its calf or forearm muscles in the profile itself, so they
      // survive when the mesher sweeps it as a tube; a thick one keeps them as masses
      const M6 = type === 'pillar' || rj[1] > 0.045 * L ? R6 : [1.06, 1.3, 1.24, 1.02, 0.8, 0.86]
      // only the very root is held thick (it is buried in the girdle, and keeps the limb flesh for the
      // mesher); below that the upper bone has its own girth, or a short arm swells like a balloon
      const tg = (i * 6 + j) / ((rj.length - 1) * 6), r0 = top ? Math.max(lerp(natural0, rj[1], f), rj[0] * (tg < 0.14 ? lerp(1, 0.8, tg / 0.14) : 0)) : lerp(rj[i], rj[i + 1], f)
      radius.push(r0 * (top ? Math.max(k6[j], 0.95) : last ? 1 : i === 1 ? M6[j] : k6[j]))
      // the foot itself is broad and low
      flat.push(top ? 1 : last && paw ? lerp(1.15, 1.45, f) : W6[j]); deep.push(top ? 1 : last && paw ? lerp(0.9, 0.7, f) : H6[j])
    }
    radius.push(endR); flat.push(paw ? 1.45 : 1); deep.push(paw ? 0.7 : 1)
    if (spec.dress === 'reptile') { deep = null; flat = null }
  }
  const thin = Math.min(...rj.slice(0, -1)) < 0.017 * L
  const build = o.build ?? (thin ? 'sweep' : 'field')
  const chain = b.chain({
    name, role, order: o.order ?? 0, on: body.spine, at: root.t, points, radius,
    width: o.width ?? (type === 'flipper' ? [1, 1.3, 1.8, 2.4] : type === 'sprawled' ? [1, 1, 1.2, 1.45] : flat ?? 1), height: o.height ?? (type === 'flipper' ? [1, 0.8, 0.45, 0.3] : type === 'sprawled' ? [1, 1, 0.8, 0.6] : deep ?? 1),
    limits: limits(points, s, where, spec.role), blend: o.blend ?? (build === 'field' ? Math.max(0.03 * L, segs[0].r * R * 0.9) : 0.02 * L),
    soft: 0.35, build, style: { kit: type, ...o.style }
  })

  const out = { chain, points, dirs, s, L, R, type, where, grounded, root, build, marks: {} }
  const dress = DRESS[spec.dress]
  if (dress && build === 'field' && muscle > 0) dress(b, body, out, muscle, ctx)
  if (build === 'field' && ['mammal', 'reptile', 'stilt'].includes(spec.dress)) joints(b, out, ctx)
  const ft = o.foot === undefined ? (where === 'hind' && spec.hindFoot) || spec.foot : o.foot
  const own = (where === 'hind' && spec.hindFoot) || spec.foot
  if (ft) out.foot = makeFoot(b, out, typeof ft === 'string' ? { type: ft } : { type: own || 'clawed', ...ft }, ctx)
  else if (grounded) b.foot(chain, { radius: endR, kind: 'point' })
  return out
}

// Hinge axes come from the bind pose: each joint folds the way it is already bent.
function limits(points, s, where, role) {
  const out = [{ max: role === 'wing' ? 1.4 : 0.9, twist: 0.35 }]
  for (let i = 1; i < points.length - 1; i++) {
    const a = norm(sub(points[i], points[i - 1])), c = norm(sub(points[i + 1], points[i]))
    let axis = cross(a, c), bent = len(axis)
    if (bent < 0.05) { axis = [1, 0, 0]; bent = 0 } else axis = scale(axis, 1 / bent)
    const angle = Math.atan2(bent, dot(a, c))
    out.push({ axis, min: -Math.min(angle + 0.15, 1.2), max: Math.max(0.6, Math.PI - 0.35 - angle) })
  }
  return out
}

// Every hinge gets a bony end with flat faces on its outside and folds of skin on its inside.
// Folds big enough for the flesh grid are real rolls with a groove under them; finer ones are
// shallow creases, and the skin's relief maps carry the rest. Big animals carry more (allo.terrain).
function joints(b, o, ctx) {
  const { chain, points: P, L } = o, terrain = ctx.allo?.terrain ?? 0, folds = 1 + Math.round(terrain * 3)
  for (let i = 1; i < P.length - 2; i++) {
    const a = norm(sub(P[i], P[i - 1])), c = norm(sub(P[i + 1], P[i])), inner = sub(c, a)
    if (len(inner) < 0.12) continue
    const v = norm(inner), r = chain.radiusAt(i / (P.length - 1)), across = norm(cross(a, c)), mid = norm(add(a, c))
    b.mass({ on: chain, shape: 'box', at: mad(P[i], v, -r * 0.1), r: [r * 1.05, r * 0.86, r * 0.92], rot: qLook(mid, v), round: r * 0.55, blend: r * 0.45 })
    for (let k = 0; k < folds; k++) {
      // a fan of rays round the inside of the bend, so the fold follows the curve of the limb
      const at = mad(P[i], mid, (k - (folds - 1) / 2) * r * 0.7), angles = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2]
      const outs = angles.map(a => norm(add(scale(v, Math.cos(a)), scale(across, Math.sin(a))))), path = angles.map(() => at)
      if (terrain > 0.15 && r * 0.3 > 0.022 * L) ruck(b, chain, [chain], path, outs, { r: r * 0.3, hang: scale(mid, 1) })
      else fold(b, chain, [chain], path, outs, { width: r * 0.22, depth: r * 0.08 })
    }
  }
}

// frame for a bone: z along it, y towards the front, x to the outside
function bone(o, i) {
  const a = o.points[i], c = o.points[i + 1], d = norm(sub(c, a))
  const front = perp([0, 0.2, 1], d), outside = norm(cross(front, d))
  return { a, c, d, front, out: dot(outside, [o.s, 0, 0]) >= 0 ? outside : scale(outside, -1), l: len(sub(c, a)) }
}

const DRESS = {
  mammal(b, body, o, m, ctx) {
    const { chain, L, R, s } = o, n = o.points.length - 1, B = [...Array(n).keys()].map(i => bone(o, i)), up = [0, 1, 0]
    const cs = [chain, body.spine]
    if (o.where === 'hind') {
      const [th, sh] = B, hip = th.a, knee = th.c, hock = sh.c
      // thigh: from the hip crest and croup down to the stifle, deep front to back, flat across
      const crest = [hip[0], body.hip(s).top - 0.02 * L, hip[2] + 0.02 * L]
      slab(b, chain, mix(crest, hip, 0.35), mad(knee, th.d, -0.06 * th.l), { wide: 0.11 * R * m, thick: 0.075 * R * m, face: [s, 0.1, 0], blend: 0.05 * L, extra: 1.08 })
      // hamstrings: the rear curve from the seat bone to behind the stifle
      const seat = [hip[0] * 0.6, crest[1] - 0.06 * L, hip[2] - 0.17 * L]
      slab(b, chain, seat, mad(mad(knee, sh.d, 0.12 * sh.l), sh.front, -0.03 * L), { wide: 0.06 * R * m, thick: 0.065 * R * m, face: [s, 0, -0.4], blend: 0.045 * L })
      // the knee sits near the front of the leg: the heads of the calf fill in behind it
      belly(b, chain, mad(mad(knee, sh.front, -0.04 * R), sh.d, 0.02 * L), norm(add(th.d, sh.d)), sh.front, [0.034 * R * m, 0.034 * R * m, 0.07 * R], 0.03 * L)
      // quadriceps over the front of the femur to the kneecap
      belly(b, chain, mad(mix(hip, knee, 0.55), th.front, 0.045 * R), th.d, th.front, [0.05 * R * m, 0.05 * R * m, th.l * 0.34], 0.035 * L)
      // calf and the tendon that stands off the shin to the point of the hock
      if (n >= 3) {
        const heel = mad(mad(hock, sh.front, -0.035 * R), sh.d, -0.01 * L)
        belly(b, chain, mad(mix(knee, hock, 0.26), sh.front, -0.032 * R), sh.d, sh.front, [0.04 * R * m, 0.05 * R * m, sh.l * 0.27], 0.03 * L)
        b.mass({ on: chain, shape: 'capsule', at: mad(mix(knee, hock, 0.45), sh.front, -0.035 * R), to: heel, r: [0.016 * R, 0.011 * R], blend: 0.015 * L })
        b.mass({ on: chain, at: heel, r: 0.018 * R, blend: 0.012 * L })
        // the crest of the shin: a hard ridge down the front of the bone under thin skin
        const shin = k => mad(skinHit(b, [chain], mix(knee, hock, k), sh.front, L), sh.front, -0.003 * L)
        b.mass({ on: chain, shape: 'wedge', at: shin(0.12), to: shin(0.62), r: [0.012 * R, 0.01 * R, 0.006 * R, 0.003 * R], up: sh.front, round: 0.003 * R, blend: 0.006 * L })
        b.mass({ on: chain, at: hock, r: [0.026 * R, 0.022 * R, 0.022 * R], blend: 0.015 * L })
        const [, , mt] = B
        b.mass({ on: chain, shape: 'capsule', at: mad(mad(hock, mt.d, 0.12 * mt.l), mt.front, -0.022 * R), to: mad(mad(mt.c, mt.d, -0.1 * mt.l), mt.front, -0.018 * R), r: [0.011 * R, 0.01 * R], blend: 0.01 * L })
        fold(b, chain, [chain], [mad(hock, th.d, -0.02 * L), hock, mad(hock, mt.d, 0.02 * L)], scale(norm(add(sh.front, mt.front)), 1), { width: 0.012 * R, depth: 0.004 * R })
      } else {
        belly(b, chain, mad(mix(knee, hock, 0.3), sh.front, -0.025 * R), sh.d, sh.front, [0.045 * R * m, 0.045 * R * m, sh.l * 0.3], 0.03 * L)
        b.mass({ on: chain, at: hock, r: 0.03 * R, blend: 0.02 * L })
      }
      // the web of skin from the stifle forward to the flank, and the hollow of the groin behind it
      const flankAt = [knee[0] * 0.72, Math.max(body.belly + 0.04 * L, knee[1] + 0.05 * L), knee[2] + 0.13 * L]
      slab(b, chain, mad(knee, th.front, 0.025 * R), flankAt, { wide: 0.045 * L, thick: 0.016 * L, face: [s, 0, 0.25], blend: 0.03 * L, extra: 1.1 })
      hollow(b, body.spine, [body.spine], [0, body.belly + 0.1 * L, knee[2] + 0.04 * L], [s, -0.35, 0], { r: [0.07 * L, 0.09 * L, 0.06 * L], depth: 0.02 * L })
      // the pinch either side of the hock tendon
      if (n >= 3) for (const k of [-1, 1]) hollow(b, chain, [chain], mad(mix(knee, hock, 0.72), sh.front, -0.012 * R), scale(sh.out, k), { r: [0.02 * R, 0.03 * R, 0.07 * R], along: sh.d, depth: 0.008 * R })
      o.marks = { hip, knee, hock, crest }
    } else {
      const [hu, fa] = B, sh = hu.a, elbow = hu.c, wrist = fa.c
      // deltoid caps the point of the shoulder and laps onto the blade
      slab(b, chain, mad(mad(sh, up, 0.11 * L), hu.front, -0.05 * L), mad(mix(sh, elbow, 0.4), hu.out, 0.01 * R), { wide: 0.05 * R * m, thick: 0.03 * R * m, face: hu.out, blend: 0.035 * L })
      // triceps fills the angle between the blade and the elbow
      const back = mad(mad(sh, up, 0.07 * L), hu.front, -0.09 * L)
      slab(b, chain, back, mad(elbow, hu.front, -0.035 * R), { wide: 0.075 * R * m, thick: 0.06 * R * m, face: [s, 0, -0.2], blend: 0.04 * L })
      // biceps, then the point of the elbow
      belly(b, chain, mad(mix(sh, elbow, 0.55), hu.front, 0.035 * R), hu.d, hu.front, [0.035 * R * m, 0.035 * R * m, hu.l * 0.3], 0.025 * L)
      b.mass({ on: chain, at: mad(mad(elbow, hu.front, -0.05 * R), up, 0.012 * L), r: [0.03 * R, 0.042 * R, 0.034 * R], rot: qLook(hu.d, hu.front), blend: 0.014 * L })
      // forearm: muscle in the upper half, tendon and knobbed wrist below
      const fm = m * (LIMBS[o.type].forearm ?? 1)
      belly(b, chain, mad(mad(mix(elbow, wrist, 0.28), fa.front, 0.01 * R), fa.out, 0.008 * R * fm), fa.d, fa.front, [0.047 * R * fm, 0.05 * R * fm, fa.l * 0.32], 0.03 * L)
      b.mass({ on: chain, at: wrist, r: [0.03 * R, 0.024 * R, 0.028 * R], blend: 0.015 * L })
      if (n >= 3) {
        const mc = B[2]
        b.mass({ on: chain, shape: 'capsule', at: mad(mad(wrist, mc.d, 0.15 * mc.l), mc.front, -0.02 * R), to: mad(mad(mc.c, mc.d, -0.1 * mc.l), mc.front, -0.018 * R), r: [0.011 * R, 0.01 * R], blend: 0.01 * L })
      }
      // the web of skin from the elbow to the chest, and the armpit hollow behind the arm
      slab(b, chain, mad(mad(elbow, hu.front, 0.02 * R), [-s, 0, 0], 0.01 * L), [elbow[0] * 0.55, elbow[1] + 0.09 * L, elbow[2] + 0.1 * L], { wide: 0.04 * L, thick: 0.016 * L, face: [s, 0, -0.2], blend: 0.03 * L, extra: 1.1 })
      hollow(b, body.spine, [body.spine], [0, elbow[1] + 0.1 * L, elbow[2] - 0.07 * L], [s, -0.2, -0.3], { r: [0.07 * L, 0.09 * L, 0.06 * L], along: [0, 1, 0], depth: 0.02 * L })
      // the pinch either side of the flexor tendons above the wrist
      if (n >= 3) for (const k of [-1, 1]) hollow(b, chain, [chain], mad(mix(elbow, wrist, 0.75), fa.front, -0.01 * R), scale(fa.out, k), { r: [0.018 * R, 0.026 * R, 0.06 * R], along: fa.d, depth: 0.006 * R })
      o.marks = { shoulder: sh, elbow, wrist }
    }
  },
  reptile(b, body, o, m) {
    const { chain, L, R } = o, [up, lo] = [bone(o, 0), bone(o, 1)]
    belly(b, chain, mad(mix(up.a, up.c, 0.4), [0, 1, 0], 0.012 * L), up.d, [0, 1, 0], [0.06 * R * m, 0.05 * R * m, up.l * 0.42], 0.035 * L)
    if (o.where === 'hind') belly(b, chain, mad(up.a, [0, 0, -1], 0.08 * L), [0, 0, -1], [0, 1, 0], [0.05 * R * m, 0.045 * R * m, 0.12 * L], 0.04 * L)
    belly(b, chain, mad(mix(lo.a, lo.c, 0.3), lo.front, o.where === 'hind' ? -0.02 * R : 0.015 * R), lo.d, lo.front, [0.04 * R * m, 0.04 * R * m, lo.l * 0.3], 0.025 * L)
    b.mass({ on: chain, at: up.c, r: 0.03 * R, blend: 0.015 * L })
    fold(b, chain, [chain], [mad(up.c, up.d, -0.03 * L), up.c, mad(up.c, lo.d, 0.03 * L)], norm(sub(scale(lo.d, -1), up.d)), { width: 0.02 * L, depth: 0.006 * L })
  },
  stilt(b, body, o, m) {
    const { chain, L, R } = o, up = bone(o, 0)
    belly(b, chain, mix(up.a, up.c, 0.25), up.d, up.front, [0.045 * R * m, 0.05 * R * m, up.l * 0.3], 0.03 * L)
  },
  raptor(b, body, o, m) {
    const { chain, L, R } = o, up = bone(o, 0)
    belly(b, chain, mix(up.a, up.c, 0.35), up.d, up.front, [0.045 * R * m, 0.04 * R * m, up.l * 0.32], 0.025 * L)
    for (let i = 0; i < 4; i++) {
      const fa = bone(o, 1), p = mix(fa.a, fa.c, 0.25 + i * 0.18)
      b.part('spike', { on: chain, at: mad(p, fa.front, -0.015 * R), dir: norm(add(scale(fa.front, -1), [0, -0.6, 0])), length: (0.035 - i * 0.004) * L, radius: 0.007 * L, curve: 0.5, joint: chain.joints[2] })
    }
  },
  wing(b, body, o, m) {
    const { chain, L, R, s } = o, up = bone(o, 0), fa = bone(o, 1), hand = o.points[o.points.length - 1], span = len(sub(hand, o.points[0]))
    // three fingers fan back from the hand and a membrane fills the frame
    const fingers = [0.35, 0.95, 1.6].map((a, i) => {
      const d = norm([s * Math.cos(a) * 0.9, -0.1 - i * 0.05, -Math.sin(a) - 0.1]), l = span * (0.95 - i * 0.12)
      const pts = [hand, mad(hand, d, l * 0.5), mad(mad(hand, d, l), [0, -1, 0], l * 0.06)]
      return b.chain({ name: `${chain.name.slice(0, -2)}.finger${i}${chain.name.slice(-2)}`, role: 'digit', on: chain, at: 1, points: pts, radius: [R * 0.012, R * 0.008, R * 0.004], build: 'sweep', blend: 0.005 * L, limits: [{ max: 0.5 }] })
    })
    b.part('membrane', { on: chain, edges: [{ chain: chain.id, from: 0.15, to: 1 }, ...fingers.map(f => ({ chain: f.id }))], scallop: 0.25, billow: 0.05, veins: 3 })
    o.fingers = fingers
    belly(b, chain, mad(mix(up.a, up.c, 0.3), [0, 1, 0], 0.01 * L), up.d, [0, 1, 0], [0.04 * R * m, 0.05 * R * m, up.l * 0.35], 0.03 * L)
    belly(b, chain, mix(fa.a, fa.c, 0.25), fa.d, [0, 1, 0], [0.025 * R * m, 0.03 * R * m, fa.l * 0.3], 0.02 * L)
  },
  flipper(b, body, o, m) {
    const { chain, L, R } = o, up = bone(o, 0)
    belly(b, chain, mad(up.a, [0, 1, 0], 0.01 * L), up.d, [0, 1, 0], [0.06 * R * m, 0.05 * R * m, 0.08 * L], 0.04 * L)
  },
  shell(b, body, o, m) {
    const { chain, L } = o, p = o.points
    // a hard collar where each segment meets the next
    for (let i = 1; i < p.length - 1; i++) b.mass({ on: chain, at: p[i], r: 0.02 * L * (1 - i * 0.18), blend: 0.008 * L })
  }
}

// A tentacle arm: a smooth chain from the girdle that reaches out, droops and curls at the tip.
function tentacle(b, body, o, ctx) {
  const { s, root, L, thick } = o, reach = (fit('reach', o.reach) ?? 1.2) * L, curl = o.curl ?? 1.4
  const dir = norm(o.dir ?? [s * 1, -0.35, o.where === 'fore' ? 0.6 : o.where === 'hind' ? -0.6 : 0])
  const pts = [], n = 7
  let p = root.pos.slice(), d = dir
  const side = norm(cross(d, [0, 1, 0]))
  for (let i = 0; i <= n; i++) {
    pts.push(p.slice())
    const f = i / n, step = reach / n * (1 - f * 0.3)
    // droops near the root, then the tip coils up and back like a question mark
    d = norm(add(d, add(scale([0, -1, 0], 0.22 * (1 - f) - curl * f * f * 0.75), scale(side, curl * f * f * 0.3 * s))))
    p = mad(p, d, step)
  }
  if (o.grounded) { pts[pts.length - 1][1] = 0.01 * L; pts[pts.length - 2][1] = Math.min(pts[pts.length - 2][1], 0.05 * L) }
  const r0 = 0.075 * L * thick, rad = [r0, r0 * 0.8, r0 * 0.62, r0 * 0.46, r0 * 0.33, r0 * 0.22, r0 * 0.13, r0 * 0.06]
  const build = o.build ?? (r0 * 0.4 < 0.017 * L ? 'sweep' : 'field')
  const chain = b.chain({ name: o.name, role: 'tentacle', on: body.spine, at: root.t, joints: 10, points: pts, radius: rad, width: 1, height: 0.85, blend: 0.04 * L, build, limits: [{ max: 0.7 }], style: { kit: 'tentacle' } })
  b.part('suckers', { on: chain, from: 0.2, to: 0.96, theta: Math.PI, rows: 2 })
  if (o.grounded) b.foot(chain, { radius: 0.01 * L, kind: 'point' })
  return { chain, points: pts, s, L, R: L * thick, type: 'tentacle', where: o.where, grounded: !!o.grounded, root, build, marks: {} }
}

/**
 * Webs of skin between neighbouring limbs, from their roots out to `to` (0..1 along each),
 * scalloped at the free edge: the umbrella between an octopus's arms, the skin between splayed
 * fingers. `limbs` is a list of limb() results or chains, in order round the body; `ring` closes it.
 */
export function webs(b, limbs, { to = 0.32, scallop = 0.3, ring = false } = {}) {
  const chains = limbs.map(l => l.chain ?? l), out = []
  for (let i = 0; i < chains.length - (ring ? 0 : 1); i++) {
    const a = chains[i], c = chains[(i + 1) % chains.length]
    out.push(b.part('membrane', { on: a, edges: [{ chain: a.id, from: 0.02, to }, { chain: c.id, from: 0.02, to }], scallop, billow: 0.08, veins: 2, thickness: 0.006 }))
  }
  return out
}

/** Every limb type, for menus and tests. */
export const LIMB_TYPES = Object.keys(LIMBS)
