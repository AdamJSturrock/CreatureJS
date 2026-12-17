// Shared anatomy for swimmers and floaters: glowing veins and beads, hydrofoil flippers, a crescent
// fluke, lure filaments, barnacle colonies and throat pleats. Not a module itself: the sea modules
// call these, and any other module may. Builder units: the animal is about 1 long.

import { mad, sub, add, norm, lerp, clamp, cross, dot, qEuler } from '../../core/math.js'
import { skinHit, slab } from '../../clades/kit/shape.js'
import { palette } from '../../skin/palette.js'
import { oklch, toHex } from '../../skin/color.js'

/** A glowing vein laid on a surface as gel segments along `path`. on(p) gives the chain each segment rides. */
export function veinTree(b, path, r0, on) {
  for (let j = 0; j < path.length - 1; j++) {
    const p = path[j], q = path[j + 1], d = sub(q, p), L = Math.hypot(...d), r = r0 * (1 - 0.45 * j / path.length)
    if (L < r * 1.5) continue
    b.part('horn', { on: on(p), at: p, dir: d, length: L + r, radius: r, blunt: 1, thin: -0.5, curve: 0, ridge: 0, base: 0, sides: 4, rings: 3, sink: 0.5, collar: false, slot: 'gel' })
  }
}

/** A glowing drop at the end of a thin chain, bound to its last bone. */
export function glowBead(b, chain, at, dir, r) {
  b.part('horn', { on: chain, at, dir, joint: chain.tip, length: r * 2.6, radius: r, blunt: 1, curve: 0, base: 0, thin: -0.5, sides: 6, rings: 3, sink: 0.3, collar: false, slot: 'gel' })
}

/**
 * A hydrofoil flipper: a thick rounded leading edge carried on a swept tube, a thin cambered trailing
 * blade on finger rays with a gently scalloped edge, and a muscle sheet that fairs the root into the
 * flank. Reads as one fleshy paddle at any size, never as a ruler stuck into a tube.
 * o: { on, at (t on `on`), side, root (inside the body), dir (out and down), length, chord, sweep, droop, order, name }
 */
export function hydrofoil(b, o) {
  const s = o.side, L = o.length, C = o.chord, d = norm(o.dir), sw = o.sweep ?? 0.15
  const base = mad(o.root, [s, 0, 0], 0), out = mad(base, d, L * 0.24)
  const at = (u, back, lift) => add(add(out, mad([0, 0, 0], d, u * L)), [0, lift * L, -back * L])
  const pts = [base, at(0, 0, 0), at(0.22, 0.02 * sw, 0), at(0.45, 0.05 * sw, 0.005), at(0.68, 0.18 * sw, 0.01), at(0.86, 0.5 * sw, 0.025), at(0.97, 0.85 * sw, 0.04)]
  const chain = b.chain({
    name: o.name, role: 'fin', order: o.order ?? 0, on: o.on, at: o.at, build: 'sweep', joints: 4, points: pts,
    radius: [0.6, 0.66, 0.66, 0.6, 0.48, 0.34, 0.14].map(k => k * C * 0.5), width: 1, height: [0.8, 0.58, 0.46, 0.42, 0.42, 0.45, 0.5],
    up: [0, 1, 0], style: { sides: 14 }, limits: [{ max: 0.7, twist: 0.5 }, { axis: [0, 0, 1], min: -0.4, max: 0.4 }]
  })
  // the blade: broadest a third of the way out, cambered down, gently scalloped between the rays
  b.part('fin', { on: chain, from: 0.12, to: 0.99, theta: -Math.PI / 2, height: [0.2, 0.8, 1.2, 1.2, 0.95, 0.55, 0.15].map(k => k * C * 0.55), lean: 0.08,
    rays: o.rays ?? 6, scallop: 0.07, pleats: 0, cup: -0.18, thickness: 0.006, rows: 24 })
  // the root fillet: a muscle sheet from the flank out along the first part of the flipper
  slab(b, o.on, mad(base, [0, 1, 0], C * 0.15), mad(out, d, L * 0.06), { wide: C * 0.75, thick: C * 0.32, face: [s * 0.55, 0.85, 0], blend: C * 0.4, extra: 1.1 })
  return chain
}

/**
 * A crescent fluke on the end of a tail: two swept blades whose roots overlap on the midline so the
 * trailing edge has a notch. o: { on (tail chain), at (point), span, chord, lift }
 */
export function fluke(b, o) {
  const a = o.at, S = o.span, C = o.chord, lift = o.lift ?? 0
  return b.pair((s, n) => b.chain({
    name: 'fluke' + n, role: 'fin', on: o.on, at: 1, build: 'sweep', joints: 2,
    points: [[a[0] - s * 0.012, a[1], a[2] + C * 0.2], [a[0] + s * 0.3 * S, a[1] + 0.03 * S * lift, a[2] - C * 0.2], [a[0] + s * 0.68 * S, a[1] + 0.07 * S * lift, a[2] - C * 0.7], [a[0] + s * S, a[1] + 0.12 * S * lift, a[2] - C * 1.5]],
    radius: [C * 0.35, C * 0.5, C * 0.36, C * 0.1], width: 1, height: [0.15, 0.13, 0.13, 0.3], up: [0, 1, 0],
    limits: [{ axis: [0, 0, 1], min: -0.25, max: 0.25 }], style: { sides: 12 }
  }))
}

/**
 * Lure filaments: slender stalks rising and arching back from a row of points, each ending in a
 * glowing bulb. tops: surface points; o: { on (chain), tOf(p) -> t on it, length, budget (joints) }
 */
export function lureRow(b, tops, o) {
  const out = [], n = Math.min(tops.length, Math.floor((o.budget ?? 30) / 3))
  for (let i = 0; i < n; i++) {
    const f = i / Math.max(1, n - 1), s = i % 2 ? -1 : 1, L = lerp(1, 0.5, f) * o.length * (1 + 0.08 * Math.sin(i * 2.3)), x = tops[i][0] + s * L * 0.07
    const o0 = [x, tops[i][1] - L * 0.03, tops[i][2]], sw = s * L * 0.05, z = o0[2]
    const pts = [o0, [x + sw * 0.2, o0[1] + L * 0.36, z - L * 0.1], [x + sw * 0.5, o0[1] + L * 0.6, z - L * 0.36], [x + sw * 0.8, o0[1] + L * 0.66, z - L * 0.66], [x + sw, o0[1] + L * 0.58, z - L * 0.94]]
    const r = L * 0.016
    const c = b.chain({ name: 'lure' + i, role: 'antenna', on: o.on, at: o.tOf(o0), build: 'sweep', joints: 2, points: pts,
      radius: [r, r * 0.7, r * 0.52, r * 0.44, r * 0.38], style: { sides: 5 }, limits: [{ max: 0.5 }] })
    glowBead(b, c, mad(pts[4], norm(sub(pts[4], pts[3])), -r), norm(sub(pts[4], pts[3])), r * 1.45)
    out.push(c)
  }
  return out
}

/** Barnacle colonies on a patch of a chain, graded by size and sparse at the patch edge. */
export function barnacles(b, on, o) {
  b.part('growths', { on, type: 'barnacle', from: o.from, to: o.to, theta: o.theta ?? 0, spread: o.spread ?? 1, size: o.size, count: o.count, spacing: 2.1, edge: 0.75, jitter: 0.45 })
}

/**
 * Throat pleats: grooves from the chin back to the navel, fanned round the ventral side of `on`.
 * o: { from [z], to [z], y (inside the body), count, width (of the throat), depth }
 * Surface points are read first, then the grooves are cut, so the field is built once.
 */
export function pleats(b, on, chains, o) {
  const n = o.count, gap = o.width / n, zs = Array.from({ length: 6 }, (_, i) => lerp(o.from, o.to, i / 5))
  const lines = Array.from({ length: n }, (_, i) => {
    const a = lerp(-1.6, 1.6, (i + 0.5) / n), out = [Math.sin(a), -Math.cos(a), 0]
    return zs.map((z, j) => skinHit(b, chains, [0, o.y, z + (j === 5 ? Math.abs(a) * 0.05 : 0)], out, 1))
  })
  for (const pts of lines) for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1], d = sub(q, p)
    b.carve({ on, shape: 'crease', at: mad(p, d, -1 / 6), to: mad(q, d, 1 / 6), r: gap * 0.3, depth: o.depth ?? gap * 0.4 })
  }
  return lines
}

/**
 * Palette roles derived from the design's scheme, so a module can lift or tint a role without
 * fighting the home's colours. tune: { role: [L or null, C or null, H or null] } absolute OKLCH values,
 * or { role: ['otherRole', dL] } to take another role's colour, dL lighter.
 */
export function tuneRoles(d, seed, tune) {
  const pal = palette({ scheme: d.skin?.scheme, seed, medium: d.domain === 'air' ? 'air' : 'sea' }), out = {}
  for (const [role, spec] of Object.entries(tune)) {
    // [L, C, H] absolute, or ['otherRole', dL] to copy another role a little lighter or darker
    if (typeof spec[0] === 'string') { const [l1, c1, h1] = pal.lch[spec[0]]; out[role] = toHex(oklch(clamp(l1 + (spec[1] ?? 0), 0.05, 0.95), c1, h1)); continue }
    const [L, C, H] = spec, [l0, c0, h0] = pal.lch[role] ?? pal.lch.flank
    out[role] = toHex(oklch(L ?? l0, C ?? c0, H ?? h0))
  }
  return out
}
/** Hue of a role in the design's scheme, in degrees. */
export function hueOf(d, seed, role) {
  return palette({ scheme: d.skin?.scheme, seed, medium: d.domain === 'air' ? 'air' : 'sea' }).lch[role][2]
}

export { lerp, clamp, cross, dot, qEuler }
