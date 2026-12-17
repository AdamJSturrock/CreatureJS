// Small geometric helpers shared by the kit: oriented masses, skin lookup and
// creases that follow the surface instead of cutting a straight chord.

import { add, sub, scale, mad, dot, cross, norm, len, perp, mix, qLook, clamp } from '../../core/math.js'
import { Field } from '../../body/field.js'

export { add, sub, scale, mad, dot, cross, norm, len, perp, mix, clamp }

/** A point given as `[out, up, forward]` in a frame where out is the creature's side `s`. */
export const side = (s, p) => [p[0] * s, p[1], p[2]]

/**
 * An ellipsoid whose long axis runs from `a` to `b`. `wide` is the radius across,
 * `thick` the radius along `face` (the direction the flat side looks).
 */
export function slab(b, on, a, c, { wide, thick, face = [0, 1, 0], blend, extra = 1 }) {
  const d = sub(c, a), L = len(d) / 2 * extra, f = perp(face, norm(d))
  const rot = qLook(norm(d), f)
  b.mass({ on, at: mix(a, c, 0.5), r: [wide, thick, Math.max(L, wide * 0.5)], rot, blend: blend ?? Math.min(wide, thick) * 0.8 })
}

/** A muscle belly along a bone: ellipsoid with z along `dir`, y towards `front`. */
export function belly(b, on, at, dir, front, r, blend) {
  b.mass({ on, at, r, rot: qLook(norm(dir), perp(front, norm(dir))), blend: blend ?? Math.min(...r) * 0.7 })
}

// The field of a half-built plan, limited to the chains asked about and rebuilt only when
// chains or masses are added. Creases are left out: they barely move the skin.
const cache = new WeakMap()
function fieldOf(b, ids) {
  const key = `${[...ids].join(',')}/${b.chains.length}/${b.masses.length}`
  let hit = cache.get(b)
  if (!hit) cache.set(b, hit = new Map())
  let f = hit.get(key)
  if (!f) {
    const upto = {}
    for (const c of b.chains) if (!ids.has(c.id)) upto[c.id] = 0
    f = new Field({ chains: b.chains, masses: b.masses, carves: [] }, { upto })
    if (hit.size > 24) hit.clear()
    hit.set(key, f)
  }
  return f
}

// The field's working set cut down to some chains, so a groove on the trunk ignores the legs.
function only(field, b, ids) {
  const all = field.all
  if (Array.isArray(all)) { const w = all.filter(g => ids.has(g.c)); return w.length ? w : null }
  const groups = all.groups.filter(g => ids.has(g.c)).map(g => ({ ...g, kids: [] }))
  if (!groups.length) return null
  const slot = new Map(groups.map((g, i) => [g.c, i]))
  groups.forEach((g, i) => { const p = slot.get(b.chains[g.c].parent); if (p !== undefined) groups[p].kids.push(i) })
  return { groups, glob: [], gv: new Float64Array(groups.length) }
}

/**
 * The first point on the flesh of `chains` (and their masses) met by walking from
 * `from`, which should be inside, along `dir`. Falls back to `from` when nothing is found.
 */
export function skinHit(b, chains, from, dir, reach = 1) {
  const ids = new Set(chains.map(c => c.id ?? c)), field = fieldOf(b, ids), work = only(field, b, ids), d = norm(dir)
  if (!work) return from
  const at = k => mad(from, d, k), f = k => { const p = at(k); return field.eval(p[0], p[1], p[2], work) }
  let lo = 0, hi = 0, step = reach / 64
  if (f(0) > 0) return from
  for (let i = 0; i < 96; i++) {
    const e = f(hi)
    if (e > 0) break
    lo = hi; hi += Math.max(-e * 0.7, step * 0.25)
    if (hi > reach) return at(lo)
  }
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m }
  return at((lo + hi) / 2)
}

/**
 * A crease that follows the skin. `path` is a list of points inside or near the flesh and
 * `out` the direction to project each one; consecutive segments overlap so the groove is even.
 */
export function fold(b, on, chains, path, out, { width, depth, sink = 0 } = {}) {
  const pts = path.map((p, i) => {
    const o = Array.isArray(out[0]) ? out[i] : out
    return mad(skinHit(b, chains, p, o), norm(o), -sink)
  })
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], c = pts[i + 1], d = sub(c, a)
    b.mass({ on, shape: 'crease', at: mad(a, d, -1 / 6), to: mad(c, d, 1 / 6), r: width, depth })
  }
  return pts
}
