// Eyes: a ball with a cornea, an iris and a shaped pupil, held by two lids that blink.
//
// Channels on eye-slot vertices (slot 'eye'):
//   uv       angle from the gaze axis: u, v in [-1, 1], radius 1 at 90 degrees.
//            u runs to the creature's left (+X side of the eye frame), v runs up.
//   chainT   [pupil, iris, pupilSize, form]
//            pupil      index into PUPILS (round, slit, bar, w, ring, cross, pinhole, facets)
//            iris       radius of the iris in uv units (0.62 means the iris edge is 56 degrees off the gaze)
//            pupilSize  pupil radius as a share of the iris radius, 0..1, at rest
//            form       0 camera eye, 1 compound eye, 2 ocellus
//   field    [ao, 0, 0.5, uv radius]. ao darkens the ball under the upper lid and towards the socket.
//
// Lids are flesh (slot 'flesh') skinned to their own 'lid' joint, so motion blinks them by turning
// that joint. Lid vertices carry the head's chainT and info like the skin round them, and
// region 'lid' (see src/clades/kit/head.js) on the margin and the wet inner roll.
//
// spec (from b.part('eye', ...)):
//   at, dir, radius   centre of the ball, gaze, ball radius in builder units
//   joint             the eye bone; the ball follows it
//   side              +1 left, -1 right. Mirrors the lid slant
//   form              'camera' (default) | 'compound' | 'ocellus'
//   pupil, iris, pupilSize
//   lids              { upper, lower, top, bottom, tilt, arch, iris, corner }: lid joints, margin elevations at the
//                     middle of the eye (radians above and below the gaze), slant of the upper lid
//                     towards the outer corner and how domed the upper margin is (1 round, 0.5 flat)
//   collar            a rim of flesh round the back of the ball (stalk eyes)
//   unbury            false keeps the ball where it is even when flesh covers it from every view
//   flat              compound eyes and ocelli: height of the dome along the gaze, 1 a half ball (default 0.5 compound, 0.55 ocellus)

import { mad, scale, norm, cross, perp, add, sub, clamp, lerp, smoothstep, TAU } from '../../core/math.js'
import { SLOT } from '../sink.js'
import { MOUTH } from './mouth.js'

export const PUPILS = ['round', 'slit', 'bar', 'w', 'ring', 'cross', 'pinhole', 'facets']
const FORMS = { camera: 0, compound: 1, ocellus: 2 }
const D = Math.PI / 180

/**
 * Signed distance to the pupil edge, negative inside. x, y are uv divided by the iris radius,
 * so the iris edge is at radius 1. `size` is the pupil radius at rest as a share of the iris.
 * Materials use the same shapes: keep this in step with any shader that draws pupils.
 */
export function pupilShape(kind, x, y, size = 0.4) {
  const ell = (a, b) => (Math.hypot(x / a, y / b) - 1) * Math.min(a, b)
  switch (typeof kind === 'number' ? PUPILS[kind] : kind) {
    case 'slit': return ell(size * 0.22, Math.min(0.92, size * 2.3))
    case 'bar': return Math.max(Math.abs(x) - Math.min(0.85, size * 2), Math.abs(y) - size * 0.32 * (1 - 0.35 * (x * x)))
    case 'w': { const c = 0.22 * Math.cos(x * 3.6) - 0.05; return Math.max(Math.abs(y - c) - size * 0.28, Math.abs(x) - 0.8) }
    case 'ring': return Math.abs(Math.hypot(x, y) - 0.5) - size * 0.16
    case 'cross': return Math.min(ell(size * 0.2, 0.85), ell(0.85, size * 0.2))
    case 'pinhole': return Math.hypot(x, y) - size * 0.35
    case 'facets': return 1
    default: return Math.hypot(x, y) - size
  }
}

/** Grey level of an eye at uv: 0 pupil, about 1 bright iris, dark limbal ring. For CPU painters and tests. */
export function eyeShade(u, v, pupil = 'round', iris = 0.62, size = 0.4) {
  const x = u / iris, y = v / iris, r = Math.hypot(x, y)
  if (pupil === 'facets' || pupil === 7) return 0.55 + 0.45 * facet(u, v)
  const p = pupilShape(pupil, x, y, size)
  if (p < 0) return 0
  const edge = smoothstep(0, 0.06, p), limbus = 1 - smoothstep(0.82, 1.02, r) * 0.75
  const fibre = 0.85 + 0.15 * Math.cos(Math.atan2(y, x) * 23 + r * 7)
  return r > 1.05 ? 0.12 : edge * limbus * fibre * lerp(1.15, 0.8, r)
}

/** Centre of the hex cell that holds (u, v), cells `s` to a unit. */
function hexCentre(u, v, s) {
  const k = 1.1547, x = u * s, y = v * s * k, a = [Math.round(x), Math.round(y)], b = [Math.round(x - 0.5) + 0.5, Math.round(y - 0.5) + 0.5]
  const c = Math.hypot(x - a[0], y - a[1]) < Math.hypot(x - b[0], y - b[1]) ? a : b
  return [c[0] / s, c[1] / (s * k)]
}

// Hex facets: 1 in the middle of a facet, 0 on its rim.
function facet(u, v) {
  const s = 18, x = u * s, y = v * s * 1.1547, a = [x - Math.round(x), y - Math.round(y)]
  const b = [x - Math.round(x - 0.5) - 0.5, y - Math.round(y - 0.5) - 0.5]
  const d = Math.min(Math.hypot(...a), Math.hypot(...b))
  return 1 - smoothstep(0.35, 0.5, d)
}

/** Frame of an eye: z gaze, x towards the creature's left, y up. */
function frameOf(dir) {
  const z = norm(dir), y = perp([0, 1, 0], z), x = cross(y, z)
  return { x, y, z }
}

export function eye(ctx, spec) {
  const form = spec.form ?? 'camera'
  // An eye smaller than about 6% of the radius of the body it sits on (a bell rim, a broad head)
  // is a speck that cannot show a pupil or a glint; it grows to that, ball and lids together.
  const host = ctx.plan.chains[spec.chain]
  if (host && spec.at && form !== 'ocellus') {
    const t = ctx.field && host.build === 'field' ? ctx.field.along(host.id, ...spec.at).t : 0.5, least = host.radiusAt(clamp(t)) * 0.06 / ctx.plan.unit
    if (spec.radius < least) spec = { ...spec, radius: least }
  }
  if (spec.at && ctx.field && spec.unbury !== false) spec = unbury(ctx, spec)
  if (form === 'compound') return dome(ctx, spec, 1)
  if (form === 'ocellus') return dome(ctx, spec, 2)
  ball(ctx, spec)
  if (spec.lids) { lid(ctx, spec, 1); lid(ctx, spec, -1) }
  if (spec.collar) cup(ctx, spec)
}

// Views an eye must be found from: the near three-quarter, the far three-quarter (across the face)
// and straight down its own gaze. Model space, +Z forward, +X the creature's left.
const QUARTER = [0.75, 0.32, 0.85]

/**
 * An eye that modules have since covered with flesh (a crown slab, a brow shelf, a visor) slides
 * out along its gaze, a tenth of its radius at a time, until the middle of the iris can be seen
 * from at least one of the views: at most 1.2 radii for a camera eye (lids follow, since they fit
 * to the socket), 2.5 for a lens whose centre must stay in the skin.
 */
function unbury(ctx, spec) {
  const { field, plan } = ctx, R = spec.radius * plan.unit, g = norm(spec.dir), side = spec.side ?? 1
  const work = field.near(spec.at[0], spec.at[1], spec.at[2], R * 6 + field.kmax)
  const views = [norm([side * QUARTER[0], QUARTER[1], QUARTER[2]]), norm([-side * QUARTER[0], QUARTER[1], QUARTER[2]]), g]
  const clear = C => {
    const p = mad(C, g, R * 1.04)
    if (field.eval(p[0], p[1], p[2], work) < 0) return false
    return views.some(v => {
      if (v[0] * g[0] + v[1] * g[1] + v[2] * g[2] < 0.15) return false
      for (let t = 0.1; t < 5; t += 0.15) { const q = mad(p, v, R * t); if (field.eval(q[0], q[1], q[2], work) < 0) return false }
      return true
    })
  }
  // A camera eye may slide 0.8 of its radius; a lens (ocellus or compound dome) up to 2.5, as long
  // as its centre stays in the skin, so it never floats in front of the face.
  const lens = spec.form === 'ocellus' || spec.form === 'compound', steps = lens ? 25 : 12
  for (let k = 0; k <= steps; k++) {
    const C = mad(spec.at, g, R * 0.1 * k)
    if (lens && k && field.eval(C[0], C[1], C[2], work) > R * 0.15) break
    if (clear(C)) return k ? { ...spec, at: C } : spec
  }
  return spec
}

function codes(spec, form) {
  const p = PUPILS.indexOf(spec.pupil ?? 'round')
  return [Math.max(0, p), spec.iris ?? 0.62, spec.pupilSize ?? (spec.pupil === 'round' ? 0.38 : 0.45), form]
}

/** The ball. The cornea bulges over the iris so the highlight sits on a dome. */
function ball(ctx, spec) {
  const { sink, plan } = ctx, a = ctx.anchor(spec), R = spec.radius * plan.unit, { x, y, z } = frameOf(spec.dir)
  const iris = spec.iris ?? 0.62, ch = codes(spec, 0), L = spec.lids, side = spec.side ?? 1
  const rings = Math.max(8, Math.round(16 * ctx.detail)), sides = Math.max(12, Math.round(28 * ctx.detail)), start = sink.count, reach = 0.66 * Math.PI
  for (let i = 0; i <= rings; i++) {
    // Rings crowd towards the iris edge, where the shape changes.
    const f = (i / rings) ** 1.25 * reach, c = Math.cos(f), s = Math.sin(f), u = f / (Math.PI / 2)
    // the cornea: a clear dome over the iris, curved more tightly than the ball, so a highlight forms
    // near its apex where the brow's shadow does not reach
    const bulge = 1 + 0.12 * Math.max(0, 1 - (u / (iris * 1.05)) ** 2) ** 1.5
    for (let k = 0; k <= sides; k++) {
      const th = k / sides * TAU, n = add(scale(z, c), add(scale(x, s * Math.cos(th)), scale(y, s * Math.sin(th))))
      // How far under the upper lid this point is: shade it so the lid casts a soft shadow.
      let ao = clamp(1.15 - u * 0.6)
      if (L) {
        const el = Math.asin(clamp(s * Math.sin(th), -1, 1)), az = Math.atan2(s * Math.cos(th) * side, c)
        const top = margin(L, az, 1), under = smoothstep(top - 14 * D, top + 4 * D, el)
        ao *= 1 - 0.55 * under
      }
      // normal of the dome: tilted away from the gaze in step with the slope of the bulge
      const slope = u < iris * 1.05 ? 0.12 * 1.5 * Math.max(0, 1 - (u / (iris * 1.05)) ** 2) ** 0.5 * 2 * u / (iris * 1.05) ** 2 / (Math.PI / 2) : 0
      const nb = norm(add(n, scale(sub(n, scale(z, c)), slope)))
      sink.vert(mad(a.pos, n, R * bulge), nb, a.skin, { uv: [u * Math.cos(th), u * Math.sin(th)], chainT: ch, info: [spec.chain, 0, 0, 0], field: [ao, 0, 0.5, u] })
    }
  }
  const row = sides + 1
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) { const q = start + i * row + k; sink.quad(q, q + row, q + row + 1, q + 1, SLOT.eye) }
}

/**
 * Elevation of a lid margin at azimuth `az` (radians, positive towards the outer corner).
 * which: 1 upper, -1 lower. Beyond the corners the margins cross, so the lids overlap there.
 */
export function margin(L, az, which) {
  // The corners sit just past the iris edge, so the iris fills the opening and the white hardly shows.
  const corner = L.corner ?? Math.max(40 * D, (L.iris ?? 0.62) * 90 * D * 1.12)
  const w = Math.cos(Math.PI / 2 * clamp(az / corner, -1.6, 1.6)), mid = L.canthus ?? lerp(L.bottom, L.top, 0.42)
  if (which > 0) {
    const arch = L.arch ?? 1, ww = Math.sign(w) * Math.abs(w) ** arch
    return mid + (L.top - mid) * ww + (L.tilt ?? 0) * clamp(az / corner, -1, 1)
  }
  return mid + (L.bottom - mid) * w + (L.tilt ?? 0) * 0.25 * clamp(az / corner, -1, 1)
}

// Profile of a lid across its margin: offset away from the opening (radians) and radius (ball radii).
// The inner rows touch the ball, the roll makes the thick wet edge, a short band carries the lid
// crease, and the outer rows (fit) run out until they meet the flesh of the socket, wherever it is.
function profile(detail, thick = 0.1, reach = 0.95) {
  const rows = [], Ri = 1.012, Ro = 1 + thick, mid = (Ri + Ro) / 2, half = (Ro - Ri) / 2
  for (const o of [0.5, 0.28, 0.12]) rows.push({ o, r: Ri, region: 1, ao: 0.35 })
  const roll = Math.max(3, Math.round(5 * detail))
  for (let i = 0; i <= roll; i++) {
    const a = Math.PI * (1 - i / roll)
    rows.push({ o: -half * 1.3 * Math.sin(a), r: mid + half * Math.cos(a), region: i < roll ? 1 : 0, ao: lerp(0.45, 0.75, i / roll) })
  }
  // The crease: a soft fold a little way back from the margin, then a groove behind it.
  const band = Math.max(3, Math.round(5 * detail))
  for (let i = 1; i <= band; i++) {
    const o = 0.42 * i / band, fold = Math.exp(-(((o - 0.2) / 0.07) ** 2)) * 0.025 - Math.exp(-(((o - 0.32) / 0.05) ** 2)) * 0.02
    rows.push({ o, r: Ro + fold, region: 0, ao: lerp(0.8, 0.62, i / band) })
  }
  const outer = Math.max(4, Math.round(7 * detail))
  for (let i = 1; i <= outer; i++) {
    const f = i / outer
    rows.push({ o: 0.42 + f * (reach - 0.42), r: Ro - (thick - 0.01) * f, fit: true, region: 0, ao: lerp(0.6, 0.4, f) })
  }
  return rows
}

function lid(ctx, spec, which) {
  const { sink, plan, field } = ctx, R = spec.radius * plan.unit, { x, y, z } = frameOf(spec.dir), side = spec.side ?? 1, L = spec.lids
  const centre = spec.at, joint = which > 0 ? L.upper : L.lower
  const skin = { joints: [joint], weights: [1] }, region = Math.max(0, plan.regions.indexOf('lid'))
  const loc = field.along(spec.chain, ...centre), chainT = [loc.t, loc.theta, 0, 0]
  const rows = profile(ctx.detail, which > 0 ? 0.08 : 0.065, which > 0 ? 1.85 : 1.3)
  const span = 115 * D, cols = Math.max(14, Math.round(26 * ctx.detail)), start = sink.count, xl = scale(x, side)
  const P = (az, el, r) => {
    const ce = Math.cos(el)
    return mad(centre, add(add(scale(xl, ce * Math.sin(az)), scale(z, ce * Math.cos(az))), scale(y, Math.sin(el))), R * r)
  }
  // Outer rows run out to the flesh round the socket and a little into it, so the lid always meets
  // the skin of the face, however deep or shallow the clade set the eye. Where there is no flesh
  // within reach they tuck back against the ball, under the rim.
  const work = field.near(centre[0], centre[1], centre[2], R * 2.6 + field.kmax), far = 2.3
  const wall = (az, el) => {
    const ce = Math.cos(el), d = add(add(scale(xl, ce * Math.sin(az)), scale(z, ce * Math.cos(az))), scale(y, Math.sin(el)))
    let r = 1.03, step = 0.09
    while (r < far && field.eval(centre[0] + d[0] * r * R, centre[1] + d[1] * r * R, centre[2] + d[2] * r * R, work) > 0) r += step
    if (r >= far) return null
    let lo = r - step, hi = r
    for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (field.eval(centre[0] + d[0] * m * R, centre[1] + d[1] * m * R, centre[2] + d[2] * m * R, work) > 0) lo = m; else hi = m }
    return hi
  }
  const nr = rows.length, rad = []
  for (let k = 0; k <= cols; k++) {
    const az = (k / cols * 2 - 1) * span, m = margin(L, az, which)
    let last = 1
    for (const row of rows) {
      let r = row.r
      if (row.fit) {
        const w = wall(az, m + which * row.o)
        r = w === null ? row.r : Math.max(row.r, Math.min(w + 0.07, 1.5), last * 0.97)
      }
      rad.push(last = r)
    }
  }
  // Smooth the fitted rows across the columns, so one far wall cannot pull the lid into a spike.
  for (let pass = 0; pass < 2; pass++) {
    const old = rad.slice()
    for (let k = 1; k < cols; k++) for (let i = 0; i < nr; i++) if (rows[i].fit) rad[k * nr + i] = Math.max(rows[i].r, (old[(k - 1) * nr + i] + 2 * old[k * nr + i] + old[(k + 1) * nr + i]) / 4)
  }
  const pos = []
  for (let k = 0; k <= cols; k++) {
    const az = (k / cols * 2 - 1) * span, m = margin(L, az, which)
    rows.forEach((row, i) => pos.push(P(az, m + which * row.o, rad[k * nr + i])))
  }
  const N = []
  for (let k = 0; k <= cols; k++) for (let i = 0; i < nr; i++) {
    const ka = pos[Math.max(0, k - 1) * nr + i], kb = pos[Math.min(cols, k + 1) * nr + i]
    const ia = pos[k * nr + Math.max(0, i - 1)], ib = pos[k * nr + Math.min(nr - 1, i + 1)]
    N.push(norm(cross(sub(kb, ka), sub(ib, ia))))
  }
  // The sheet is one surface, so one test on an outer row orients every normal and the winding.
  const t = Math.floor(cols / 2) * nr + nr - 2, o = sub(pos[t], centre), flip = N[t][0] * o[0] + N[t][1] * o[1] + N[t][2] * o[2] < 0
  for (let k = 0; k <= cols; k++) for (let i = 0; i < nr; i++) {
    const row = rows[i], v = k * nr + i
    sink.vert(pos[v], flip ? scale(N[v], -1) : N[v], skin, { chainT, info: [spec.chain, 0, 0, row.region ? region : 0], field: [row.ao, row.region ? 0.6 : 0, 0.3, 0] })
  }
  // cross(dk, di) is the face normal of quad (k, i) -> (k+1, i) -> (k+1, i+1)
  for (let k = 0; k < cols; k++) for (let i = 0; i < nr - 1; i++) {
    const q = start + k * nr + i, r = q + nr
    if (flip) sink.quad(q, q + 1, r + 1, r, SLOT.flesh); else sink.quad(q, r, r + 1, q + 1, SLOT.flesh)
  }
}

/** A round rim of flesh behind the ball, for eyes on stalks. Same profile as a lid. */
function cup(ctx, spec) {
  const { sink, plan } = ctx, a = ctx.anchor(spec), R = spec.radius * plan.unit, { x, y, z } = frameOf(spec.dir)
  const rows = profile(ctx.detail, 0.14, 0.8), sides = Math.max(12, Math.round(22 * ctx.detail)), m0 = (spec.iris ?? 0.62) * 90 * D * 1.05, start = sink.count, nr = rows.length
  const region = Math.max(0, plan.regions.indexOf('lid'))
  for (let k = 0; k <= sides; k++) {
    const ps = k / sides * TAU
    for (const row of rows) {
      const an = m0 + row.o, d = add(scale(z, Math.cos(an)), scale(add(scale(x, Math.cos(ps)), scale(y, Math.sin(ps))), Math.sin(an)))
      const nn = row.o > 0.05 ? d : norm(add(d, scale(z, 0.5)))
      sink.vert(mad(a.pos, d, R * row.r), nn, a.skin, { info: [spec.chain, 0, 0, row.region ? region : 0], field: [row.ao, 0, 0.3, 0] })
    }
  }
  for (let k = 0; k < sides; k++) for (let i = 0; i < nr - 1; i++) { const q = start + k * nr + i, r = q + nr; sink.quad(q, q + 1, r + 1, r, SLOT.flesh) }
}

/** Compound eyes and ocelli: domes that stand proud of the head, with no lids. */
function dome(ctx, spec, form) {
  const { sink, plan } = ctx, a = ctx.anchor(spec), ch0 = plan.chains[spec.chain]
  // a lens smaller than about an eighth of its head's radius cannot be read at any distance
  const R = Math.max(spec.radius * plan.unit, form === 2 && ch0 ? ch0.radiusAt(clamp(a.t ?? 0.5)) * 0.12 : 0), { x, y, z } = frameOf(spec.dir), ch = codes(spec, form)
  const rings = Math.max(6, Math.round((form === 1 ? 16 : 6) * ctx.detail)), sides = Math.max(8, Math.round((form === 1 ? 28 : 12) * ctx.detail)), start = sink.count
  const reach = form === 1 ? 0.6 * Math.PI : 0.55 * Math.PI, flat = spec.flat ?? (form === 1 ? 0.5 : 0.55)
  for (let i = 0; i <= rings; i++) {
    const f = i / rings * reach, c = Math.cos(f), s = Math.sin(f), u = f / (Math.PI / 2)
    for (let k = 0; k <= sides; k++) {
      // A compound eye is an oblate dome: lower along the gaze than across, so it reads as an organ
      // laid on the head, not a ball stuck on it.
      const th = k / sides * TAU, rim = add(scale(x, s * Math.cos(th)), scale(y, s * Math.sin(th)))
      let n = norm(add(scale(z, c / flat), rim))
      // Facets: each vertex takes most of the normal of the hex cell it falls in, so the highlight
      // breaks into a scatter of facets instead of one glassy spot.
      if (form === 1) {
        const [fu, fv] = hexCentre(u * Math.cos(th), u * Math.sin(th), 7), fr = Math.hypot(fu, fv) * Math.PI / 2, ft = Math.atan2(fv, fu)
        const fn = norm(add(scale(z, Math.cos(fr) / flat), add(scale(x, Math.sin(fr) * Math.cos(ft)), scale(y, Math.sin(fr) * Math.sin(ft)))))
        n = norm(add(scale(fn, 0.7), scale(n, 0.3)))
      }
      sink.vert(mad(a.pos, add(scale(z, c * flat), rim), R), n, a.skin, { uv: [u * Math.cos(th), u * Math.sin(th)], chainT: ch, info: [spec.chain, 0, 0, 0], field: [clamp(1.2 - u * 0.5), 0, 0.5, u] })
    }
  }
  const row = sides + 1
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) { const q = start + i * row + k; sink.quad(q, q + row, q + row + 1, q + 1, SLOT.eye) }
}

/** Part kinds this module adds to the registry in ./index.js. */
export const KINDS = { eye, ...MOUTH }
