// Shared helpers for the runner, biped and hopper modules: where a head points, which way is up
// on a chain, where its skin is. Not a module itself; the module files import it.

import { add, sub, scale, mad, norm, cross, dot, len, perp } from '../../core/math.js'
import { skinHit } from '../../clades/kit/shape.js'

/** Length of a chain along its centre line. */
export function chainLength(c, n = 12) {
  let s = 0, p = c.point(0)
  for (let i = 1; i <= n; i++) { const q = c.point(i / n); s += len(sub(q, p)); p = q }
  return s
}

/**
 * The frame of a head chain in world terms: origin at the back of the skull, F forward along the
 * skull, U up (world up made perpendicular to F), S to the creature's left, L its length, R its
 * largest radius. back is the horizontal direction behind the head.
 */
export function headFrame(head) {
  const O = head.point(0), tip = head.point(1), F = norm(sub(tip, O)), U = norm(perp([0, 1, 0], F)), S = norm(cross(U, F))
  let R = 0
  for (let i = 0; i <= 8; i++) R = Math.max(R, head.radiusAt(i / 8) * Math.max(head.widthAt(i / 8), head.heightAt(i / 8)))
  const flat = norm([F[0], 0, F[2]]), left = dot(S, [1, 0, 0]) >= 0 ? S : scale(S, -1)
  return { O, F, U, S: left, L: len(sub(tip, O)), R, back: scale(flat, -1), at: (t, up = 0, side = 0) => add(add(head.point(t), scale(U, up)), scale(left, side)) }
}

/** Eyes on a chain, from the plan's eye parts: [{ at, radius, dir, side }]. */
export function eyesOn(b, chain) {
  return b.parts.filter(p => p.kind === 'eye' && p.chain === chain.id && p.at).map(p => ({ at: p.at, radius: p.radius, dir: p.dir, side: p.side ?? (p.at[0] >= 0 ? 1 : -1) }))
}

/**
 * The angle round a chain (theta, as parts and tufts use it) that faces a world direction at t.
 * A chain's own up can point anywhere (a rising neck's up points forward), so never assume theta 0 is the back.
 */
export function thetaToward(chain, t, dir) {
  const f = chain.frame(t)
  return Math.atan2(dot(dir, f.side), dot(dir, f.up))
}

/** The skin met by walking from `from` (inside the flesh of `chains`) along dir, sunk by `depth` back along it. */
export function seat(b, chains, from, dir, depth = 0, reach = 1) {
  const d = norm(dir), hit = skinHit(b, chains, from, d, reach)
  return mad(hit, d, -depth)
}

/** A body length to size things by: the trunk's L when the torso kit made it, else the plan's spine length. */
export function bodyLength(parts) {
  return parts.body?.L ?? (parts.body?.spine ? chainLength(parts.body.spine) : 1)
}

export { add, sub, scale, mad, norm, cross, dot, len, perp }
