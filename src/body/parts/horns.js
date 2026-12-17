// Horns and their kin: spikes, spines, tusks, claws, teeth, nails, hooves and quill fields.
// One tapered, curved, twisted tube with growth rings does most of the work.

import { add, sub, scale, mad, dot, cross, norm, perp, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { curveLine, lineAt, gridNormals, emitGrid, collar, rot, prof, bump } from './kit.js'

/** Defaults per kind. Anything in the spec wins. */
/**
 * Defaults per kind. Anything in the spec wins. Every kind is one power cone: radius = R * (d / L)^power,
 * d the distance from the tip (power near 1 a straight cone, below 1 a blunt tooth, above 1 a needle),
 * wound along a centre line whose curvature grows towards the tip by `spiral` and turns by `twist`.
 */
export const HORN_PRESETS = {
  horn: { power: 0.72, spiral: 0.55, curve: 0.9, ridge: 0.12, ridges: 9, base: 0.1, sides: 10, rings: 9, collar: { width: 0.85, height: 0.32 } },
  spike: { power: 1.15, spiral: 0.3, curve: 0.12, base: 0.12, sides: 7, rings: 4, collar: { width: 0.8, height: 0.3 } },
  spine: { power: 1.4, spiral: 0.4, curve: 0.3, flat: 0.5, keel: 0.3, base: 0.15, sides: 6, rings: 5, lean: -0.7, collar: { width: 0.9, height: 0.35 } },
  tusk: { power: 0.5, spiral: 0.3, curve: 0.75, flat: 0.9, ridge: 0.015, ridges: 6, base: 0.04, sides: 11, rings: 9, collar: { width: 0.55, height: 0.3, region: 'gum' } },
  claw: { power: 0.95, spiral: 0.6, curve: 1.15, flat: 0.5, keel: 0.6, base: 0.06, sides: 8, rings: 6, sink: 0.35, cuticle: 0.9, collar: { width: 0.45, height: 0.35 } },
  tooth: { power: 0.62, spiral: 0.2, curve: 0.25, flat: 0.72, sides: 6, rings: 3, sink: 0.3, outward: false, collar: { width: 0.6, height: 0.25, region: 'gum' } },
  nail: { power: 0.3, spiral: 0, curve: 0.5, flat: 2.2, keel: 0, sides: 8, rings: 4, sink: 0.55, cuticle: 1, collar: { width: 0.35, height: 0.3 } }
}

/** The cone's exponent. Older specs say blunt (0..1, lower power) and thin (raises it); both still work. */
export const powerOf = o => Math.max(0.15, (o.power ?? 1) * (1 - 0.55 * (o.blunt ?? 0)) * (1 + (o.thin ?? 0)))
/** Radius share at t (0 root, 1 tip): (distance from the tip)^power, with a hair of tip left for a clean point. */
const cone = (t, b) => Math.max(0, 1 - t) ** b

const saw = x => { const f = x - Math.floor(x); return f < 0.8 ? (f / 0.8) ** 2 : 1 - (f - 0.8) / 0.2 }

/**
 * Build one horn-like tube for anchor a. o holds the merged spec. Returns the centre line and radius
 * function so callers can grow branches or dress the root.
 * along0, along1 map the tube on to the part's along channel (branches start partway).
 */
export function hornGeom(ctx, o, a, { along0 = 0, along1 = 1, dressed = true } = {}) {
  const u = ctx.plan.unit, L = o.length * u, R = o.radius * u, sink = (o.sink ?? 0.2) * R
  // smaller than a flesh cell it would read as a fleck: leave it to finer detail levels
  if (dressed && ctx.cell && L < ctx.cell * 0.8 && o.keep !== true) return null
  // small parts (claws, teeth, quills) need fewer rings and sides than a head's main horns
  const small = Math.sqrt(clamp(L / (ctx.plan.size * 0.08), 0.35, 1))
  const n = ctx.lod(((o.rings ?? 8) + (o.ridge ? (o.ridges ?? 6) * 2.1 : 0) + Math.abs(o.curve ?? 0) * 2) * small, 3, 96)
  const sides = ctx.lod((o.sides ?? 8) * small, 4, 32), sign = a.theta < 0 ? -1 : 1
  let dir = o.dir ? norm(o.dir) : norm(mad(mad(a.normal, a.along, o.lean ?? 0), a.side, (o.splay ?? 0) * sign))
  // A part grows out of the body, never back into it: if its tip would end inside flesh, turn it towards
  // the skin's outward normal until the tip clears. Teeth may close into the other jaw, so they keep theirs.
  const near = a.work && ((a.work.groups ?? a.work).length || a.tubes?.length)
  if (dressed && o.outward !== false && near) {
    // a root set deep inside the flesh first comes out to the skin (the buried stub keeps it rooted)
    const d0 = ctx.sdf(a.pos, a)
    if (d0 < -R * 1.5 && d0 > -1e8) { const g = ctx.grad(a.pos, a); a = { ...a, pos: mad(a.pos, g, -d0 - R * 0.3), ground: true, normal: g } }
    const tipAt = d => mad(a.pos, d, L * 0.85), clear = Math.max(R * 0.3, L * 0.35)
    if (ctx.sdf(tipAt(dir), a) < clear) {
      const out = ctx.grad(a.pos, a)
      for (const k of [0.25, 0.5, 0.75, 1]) { const d = norm(add(scale(dir, 1 - k), scale(out, k))); if (ctx.sdf(tipAt(d), a) >= clear) { dir = d; break } }
    }
  }
  let bend = perp(o.bend ?? a.along, dir)
  if (o.turn) bend = rot(bend, dir, o.turn * sign)
  const fork = o.fork ? clamp(o.forkAt ?? 0.6, 0.2, 0.9) : 1
  const pw = powerOf(o)
  const lineOf = (bd, cv) => curveLine(mad(a.pos, dir, -sink), dir, bd, L * fork + sink, { curve: cv * fork, twist: (o.twist ?? 0) * fork * sign, curl: o.curl ?? 0, spiral: o.spiral ?? 0, steps: n })
  let line = lineOf(bend, o.curve ?? 0)
  // a curl that carries the far half back into the body turns away from it instead, then gives up some curl
  if (dressed && o.outward !== false && near && Math.abs(o.curve ?? 0) > 0.3) {
    const stabs = ln => { let k = 0, m = 0; for (let i = n >> 1; i <= n; i++) { m++; if (ctx.sdf(ln.p[i], a) < 0) k++ } return k > m * 0.4 }
    if (stabs(line)) {
      const out = ctx.grad(a.pos, a), away = perp(out, dir)
      for (const [bd, cv] of [[away, o.curve], [away, o.curve * 0.5], [bend, o.curve * 0.3]]) { const l2 = lineOf(bd, cv ?? 0); if (!stabs(l2)) { line = l2; bend = bd; break } }
    }
  }
  const flat = o.flat ?? 1, keel = o.keel ?? 0, ridge = o.ridge ?? 0, ridges = o.ridges ?? 6, face = o.ridgeFace ?? 0
  const grooves = o.grooves ?? 0, flare = o.flare ?? 0, base = o.base ?? 0.15, fib = o.fibres !== false && sides >= 14 ? Math.floor(sides / 2) : 0
  const cap = t => t < 0.78 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.78) / 0.22) ** 2))
  /** Radii [in the curl plane, sideways] at t along the beam. */
  const radii = (t, ph = 0) => {
    const tt = t * fork, cb = Math.cos(ph)
    let r = R * (1 + base * Math.exp(-tt * 14))
    if (flare) r *= cap(tt) * (1 + flare * smoothstep(0.1, 0.8, tt)) * (o.blade ?? 1)
    else r *= cone(tt, pw)
    if (ridge) r *= 1 + ridge * (saw(tt * ridges) - 0.4) * (1 - tt * 0.75) * lerp(1, Math.max(0, -cb) * 1.7, face)
    if (grooves) r *= 1 - 0.07 * (0.5 + 0.5 * Math.cos(ph * grooves)) * (1 - tt)
    // fine keratin fibres where there are enough sides to show them
    if (fib) r *= 1 - 0.022 * (0.5 + 0.5 * Math.cos(ph * fib)) * (1 - tt * 0.6)
    let rb = r, rs = r * flat
    if (flare) { rb = R * Math.max(0.3, 1 - 0.55 * smoothstep(0.1, 0.9, tt)) * cap(tt) * (1 + base * Math.exp(-tt * 14)); rs = r * flat }
    if (keel && cb > 0) rs *= 1 - keel * cb * cb
    // teeth along the inside of the curl (mandibles, sickle claws)
    if (o.teeth && cb > 0.3 && tt > 0.15 && tt < 0.88) rb *= 1 + (o.toothSize ?? 0.35) * saw(tt * o.teeth * 1.2) * cb ** 3
    return [rb, rs]
  }
  const section = (c, d, b, t) => {
    const lat = cross(d, b), out = []
    for (let k = 0; k < sides; k++) {
      const ph = k / sides * TAU, [rb, rs] = radii(t, ph)
      out.push(add(c, add(scale(b, rb * Math.cos(ph)), scale(lat, rs * Math.sin(ph)))))
    }
    return out
  }
  const P = [], T = []
  // A root buried in the flesh: if the base is not deep in tissue, look inwards until it is and run a
  // hidden stub there, so no part ever floats or shows its end. A part that finds no flesh is left alone.
  if (dressed && a.work) {
    const start = line.p[0], inward = norm(scale(add(scale(a.ground ? a.normal : dir, 1.5), scale(dir, 0.5)), -1))
    let d = ctx.sdf(start, a), q = start, gone = 0, skin = null
    const step = Math.max(R * 0.3, 1e-4), max = L * 1.2 + R * 4
    if (d > -0.35 * R && d < 1e8) {
      while (gone < max && d > -0.35 * R) { q = mad(q, inward, step); gone += step; const e = ctx.sdf(q, a); if (!skin && e <= 0) skin = q; d = e }
      if (d <= -0.35 * R) {
        P.push(...section(q, line.d[0], line.b[0], 0)); T.push(0)
        if (!a.ground && skin) { a = { ...a, ground: true, normal: ctx.grad(skin, a) } }
      }
    } else if (d < 1e8) a = { ...a, ground: a.ground || d < 0 }
  }
  for (let i = 0; i <= n; i++) { const t = i / n; P.push(...section(line.p[i], line.d[i], line.b[i], t)); T.push(t) }
  if (fork < 1) {
    // close the beam inside the fork with a short dome
    const e = n, [rb, rs] = radii(1), d = line.d[e], b = line.b[e], lat = cross(d, b)
    for (const [f, s] of [[0.45, 0.75], [0.7, 0]]) {
      for (let k = 0; k < sides; k++) { const ph = k / sides * TAU; P.push(add(mad(line.p[e], d, Math.min(rb, rs) * f), add(scale(b, rb * s * Math.cos(ph)), scale(lat, rs * s * Math.sin(ph))))) }
      T.push(1)
    }
  }
  const rows = T.length
  // Keratin wear for the skin: field curvature is high on the worn tip, on each growth ring's crest and
  // on a few chips. uv runs round the part (u) and along it in base circumferences (v), so a tiled
  // growth relief keeps square cells from root to tip.
  const cr = ctx.rng('chips'), chips = Array.from({ length: 2 + Math.floor(cr.next() * 3) }, () => [0.45 + cr.next() * 0.5, cr.next() * TAU, 0.3 + cr.next() * 0.5])
  const circ = TAU * R, span = L * fork + sink
  const wear = (t, ph) => {
    const tt = t * fork
    let w = smoothstep(0.72, 1, tt) * 0.7
    if (ridge) { const f = tt * ridges - Math.floor(tt * ridges); w += 0.35 * smoothstep(0.6, 0.8, f) * (1 - smoothstep(0.8, 0.95, f)) }
    for (const [ct, cp, cs] of chips) w += cs * bump(tt - ct, 0.06) * bump(Math.atan2(Math.sin(ph - cp), Math.cos(ph - cp)), 0.7)
    return clamp(w)
  }
  emitGrid(ctx.sink, P, rows, sides, {
    wrap: true, slot: SLOT[o.slot ?? 'hard'], skin: a.skin,
    meta: (i, k, j) => {
      const t = T[i], at = lerp(along0, along1, t * fork)
      return { uv: [j / sides, t * span / circ], info: [a.chain, 0, 0, 0], chainT: [a.t, a.theta, 0, 0], field: [clamp(0.42 + t * 2.4), wear(t, k / sides * TAU), clamp(radii(t)[0] / R), at] }
    }
  })
  if (dressed && o.collar !== false && ctx.detail >= 0.45) {
    const c = o.collar ?? {}, W = (c.width ?? 0.8) * R, H = (c.height ?? 0.3) * R
    collar(ctx, a, P, rows, sides, { width: W, height: H, region: ctx.region(c.region), cuticle: o.cuticle ?? 0, toward: scale(bend, -1), steps: small < 0.8 ? 3 : undefined })
  }
  // tines branch from the convex side of the beam and turn back towards its direction
  const nb = o.branches ?? 0
  if (nb > 0 && ctx.detail >= 0.3) {
    const [b0, b1] = o.branchAt ?? [0.3, 0.8]
    for (let i = 0; i < nb; i++) {
      const tb = nb > 1 ? lerp(b0, b1, i / (nb - 1)) : (b0 + b1) / 2, s = lineAt(line, tb / fork * n)
      const out = rot(scale(s.b, -1), s.d, (o.branchSpread ?? 0.5) * (i % 2 ? 1 : -1) + (o.branchTurn ?? 0) * sign)
      const db = norm(rot(s.d, norm(cross(s.d, out)), o.branchAngle ?? 0.75))
      const rb = Math.min(...radii(tb / fork)) / u
      hornGeom(ctx, {
        length: o.length * (o.branchLength ?? 0.42) * (1 - 0.14 * i), radius: rb * 0.72, dir: db, bend: s.d, curve: 0.45,
        flat: lerp(1, flat, 0.5), ridge: ridge * 0.5, ridges: 4, base: 0.1, sink: 0, sides: Math.max(4, (o.sides ?? 8) - 2), rings: 4, slot: o.slot
      }, { ...a, pos: s.p, normal: db }, { along0: tb, along1: 1, dressed: false })
    }
  }
  if (fork < 1) {
    // each tine springs from one half of the beam's end, spreads sideways and keeps curling
    const s = lineAt(line, n), lat = cross(s.d, s.b), [rb, rs] = radii(1)
    for (const k of [-1, 1]) {
      const dt = norm(rot(s.d, norm(cross(s.d, scale(lat, k))), o.forkSpread ?? 0.5))
      hornGeom(ctx, {
        ...o, length: o.length * (1 - fork) * 1.35, radius: Math.min(rb * 1.1, rs * 0.55) / u, flat: Math.max(0.9, Math.min(1.4, flat * 0.8)), flare: 0, blade: 1,
        dir: dt, bend: s.b, curve: (o.curve ?? 0) * (1 - fork) + (o.forkCurve ?? 0.5), fork: 0, branches: 0, sink: 0.3, base: 0.05, ridge: 0, thin: 0.1
      }, { ...a, pos: mad(mad(s.p, lat, k * rs * 0.42), s.d, -rb * 0.4), normal: dt }, { along0: fork, along1: 1, dressed: false })
    }
  }
  return { line, radii, dir }
}

// How much each kind varies from the spec when nothing says otherwise: grown things are never identical,
// so a row of spines never reads as a comb. Paired horns differ only a little.
const VARY = { horn: 0.05, spike: 0.16, spine: 0.16, tusk: 0.04, claw: 0.06, tooth: 0.1, nail: 0.05 }

const hornKind = name => (ctx, spec) => {
  const o = { ...HORN_PRESETS[name], ...spec }
  if (spec.collar && HORN_PRESETS[name].collar) o.collar = { ...HORN_PRESETS[name].collar, ...spec.collar }
  // horns and tusks are never wires: their root is at least this share of their length
  const stout = { horn: 0.07, tusk: 0.085, claw: 0.12, tooth: 0.12 }[name]
  if (stout && !spec.wire) o.radius = Math.max(o.radius, o.length * stout)
  const v = spec.vary ?? VARY[name] ?? 0
  if (v) {
    const r = ctx.rng('vary'), j = () => (r.next() - 0.5) * 2
    o.length *= 1 + v * j(); o.radius *= 1 + v * 0.5 * j(); o.curve = (o.curve ?? 0) * (1 + v * j())
    if (!spec.dir) { o.lean = (o.lean ?? 0) + v * 0.8 * j(); o.splay = (o.splay ?? 0) + v * 0.6 * j() }
  }
  hornGeom(ctx, o, ctx.anchor(spec))
}

/**
 * A hoof round the end of a leg: a keratin wall over a flat sole, sloping forward at the toe and lower
 * at the heel, narrowing up to the leg's own width, one piece or cloven in two. The coronet is a band
 * of skin where the wall meets the leg.
 */
export function hoof(ctx, spec) {
  const { plan } = ctx, chain = plan.chains[spec.chain], u = plan.unit, a = ctx.anchor({ ...spec, t: spec.t ?? 1 })
  const tip = plan.joints[chain.tip].pos, contact = plan.contacts.find(c => c.chain === chain.id)
  const leg = chain.radiusAt(1) * Math.max(chain.widthAt(1), chain.heightAt(1))
  const R = (spec.radius ?? leg / u * 1.4) * u, H = (spec.length ?? R / u * 1.2) * u
  const floor = spec.floor !== undefined ? spec.floor * u : tip[1] - (contact?.radius ?? chain.radiusAt(1))
  let fwd = spec.dir ? norm(spec.dir) : chain.dir(1)
  fwd = Math.abs(fwd[1]) > 0.95 ? [0, 0, 1] : perp(fwd, [0, 1, 0])
  const up = [0, 1, 0], lat = cross(up, fwd), toes = spec.toes ?? 1, cols = ctx.lod(14, 8, 40), toe = spec.toe ?? 0.45, heel = spec.heel ?? 0.6
  const top = Math.max(leg * 1.06, R * 0.62)
  const skin = spec.joint !== undefined ? a.skin : { joints: [chain.tip], weights: [1] }
  // [share of the radius, height share, wall?]: sole, its rim, the rounded bottom edge, then up the wall
  const V = [[0, 0.02, 0], [0.75, 0, 0], [0.97, 0.015, 0], [1, 0.12, 1], [1, 0.45, 1], [1, 0.8, 1], [1, 1, 1]]
  for (let d = 0; d < toes; d++) {
    const s = toes > 1 ? (d ? 1 : -1) : 0, P = [], wall = []
    for (const [rf, v, isWall] of V) {
      for (let k = 0; k < cols; k++) {
        const ph = k / cols * TAU, cf = Math.cos(ph), sf = Math.sin(ph)
        const h = isWall ? v * lerp(heel, 1, (1 + cf) / 2) : v
        // the wall leans back as it rises, so the toe reaches forward at the ground
        const r = lerp(R, top, Math.pow(h, 0.85)), split = toes > 1 ? 0.52 : 1
        let rx = r * split, rz = r * (cf > 0 ? 1 + toe * 0.35 * (1 - h) : 0.85)
        if (toes > 1 && sf * s < 0) rx *= 0.32 + 0.4 * h
        const c = add(add([tip[0], floor + h * H, tip[2]], scale(fwd, (toe * R * 0.35 - R * 0.08) * (1 - h))), scale(lat, s * lerp(R * 0.5, top * 0.45, h)))
        P.push(add(c, add(scale(fwd, rz * cf * rf), scale(lat, rx * sf * rf))))
      }
      if (isWall && v === 1) for (let k = 0; k < cols; k++) wall.push(P[P.length - cols + k])
    }
    const N = gridNormals(P, V.length, cols, true), flip = dot(N[4 * cols], fwd) < 0
    emitGrid(ctx.sink, P, V.length, cols, {
      wrap: true, normals: N, flip, slot: SLOT.hard, skin,
      meta: (i, k, j) => ({ uv: [j / cols, V[i][1]], info: [chain.id, 0, 0, 0], chainT: [1, Math.PI, 0, 0], field: [i < 3 ? 0.45 : 0.55 + i * 0.06, 0, 1, 1 - V[i][1]] })
    })
    if (spec.collar !== false) collar(ctx, { ...a, normal: up, skin }, wall, 1, cols, { width: H * 0.45, height: R * 0.06, region: ctx.region(spec.collar?.region), climb: up })
  }
}

/**
 * Quills packed in staggered rows over part of a chain. Each is a thin spike with a small follicle collar.
 * length and radius may be profiles over the patch (from -> to).
 */
export function quills(ctx, spec) {
  const { plan } = ctx, chain = plan.chains[spec.chain], r = ctx.rng('quills')
  const from = spec.from ?? 0.2, to = spec.to ?? 0.9, rows = spec.rows ?? 3, count = ctx.lod(spec.count ?? 12, 2), spread = spec.spread ?? 0.9, th0 = spec.theta ?? 0
  const o = { ...HORN_PRESETS.spine, flat: 0.8, keel: 0, sides: spec.sides ?? 5, rings: spec.rings ?? 4, ...spec, collar: spec.collar ?? { width: 0.7, height: 0.4 } }
  for (let row = 0; row < rows; row++) for (let i = 0; i < count; i++) {
    const f = (i + (row % 2) * 0.5 + (r.next() - 0.5) * (spec.jitter ?? 0.3)) / count, t = lerp(from, to, clamp(f))
    const g = rows > 1 ? row / (rows - 1) - 0.5 : 0, theta = th0 + g * spread + (r.next() - 0.5) * (spec.jitter ?? 0.3) * spread / rows
    const edge = Math.min(1, Math.min(f, 1 - f) * 6 + 0.25) * (1 - Math.abs(g) * 0.5)
    const len = prof(spec.length, f) * edge * (1 + (r.next() - 0.5) * 0.3), rad = prof(spec.radius, f, len * 0.06)
    if (len <= 0) continue
    hornGeom(ctx, { ...o, length: len, radius: rad, lean: (spec.lean ?? -1.1) + (r.next() - 0.5) * 0.2, splay: g * (spec.fan ?? 0.6), curve: (spec.curve ?? 0.25) * (0.8 + r.next() * 0.4) }, ctx.anchor({ chain: spec.chain, t, theta, joint: spec.joint }))
  }
}

export const HORNS = {
  horn: hornKind('horn'), spike: hornKind('spike'), spine: hornKind('spine'), tusk: hornKind('tusk'),
  claw: hornKind('claw'), tooth: hornKind('tooth'), nail: hornKind('nail'), hoof, quills
}
