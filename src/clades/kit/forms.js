// Middle-sized forms for any body: the tendons, muscle edges and folds that sit between the big
// masses and the fine skin relief. A clade calls forms(b, ctx) at the end of grow(); it reads the
// roles of the chains built so far, lays each form on the finished skin and sizes it against the
// flesh grid, so nothing is added that the mesher would turn into noise.

import { clamp, lerp } from '../../core/math.js'
import { fleshArea } from '../../body/mesher.js'
import { fold, hollow, ruck, skinHit, depthAt, add, sub, scale, mad, dot, cross, norm, len, perp, mix } from './shape.js'

/** The flesh cell of the hero mesh, in builder units, from the chains built so far. */
export function heroCell(b, triangles = 44000) {
  return Math.sqrt(3 * Math.max(1e-9, fleshArea(b)) / triangles)
}

/**
 * Add middle-sized forms to every fleshy limb and neck that does not dress itself.
 * Limbs grown by the kit (style.kit) are already dressed and are left alone; so is any chain with
 * style.forms === false.
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} ctx  the grow context; ctx.allo.terrain adds folds on big animals
 * @param {object} o  strength (0.5 to 1.5), tendons, edges, folds, necks (false to leave one kind out),
 *   focus (1 to 2.5: how much finer the flesh grid gets round the limbs, 1 for none; default 1.7),
 *   skip (chain names to leave alone)
 * @returns {object} counts of what was added
 */
export function forms(b, ctx = {}, o = {}) {
  const k = clamp(o.strength ?? 1, 0.5, 1.5), terrain = ctx.allo?.terrain ?? 0, detail = clamp(o.focus ?? 1.7, 1, 2.5)
  const skip = new Set(o.skip ?? []), out = { tendons: 0, edges: 0, folds: 0, necks: 0, focus: 0 }
  const chains = b.chains.filter(c => c.build === 'field' && !c.style?.kit && c.style?.forms !== false && !skip.has(c.name))
  // finer flesh round the knees, hocks and wrists, where these forms live; the trunk gives up a little
  const cell = heroCell(b) / (detail > 1 ? detail * 0.8 : 1)
  if (detail > 1) for (const c of chains) if ((c.role === 'leg' || c.role === 'arm') && c.points.length > 2) {
    const P = c.points, mid = P[Math.floor(P.length / 2)], r = c.radiusAt(0.5) * Math.max(c.widthAt(0.5), c.heightAt(0.5))
    b.focus(mid, len(sub(P[P.length - 1], P[1])) * 0.6 + r * 2, detail); out.focus++
  }
  for (const c of chains) {
    if (c.role === 'leg' || c.role === 'arm') limbForms(b, c, { k, cell, terrain, o, out })
    else if (c.role === 'neck' && o.necks !== false) neckForms(b, c, { k, cell, terrain, out })
  }
  return out
}

// thickness of a chain at t, its smaller half-axis
const thick = (c, t) => c.radiusAt(t) * Math.min(c.widthAt(t), c.heightAt(t))

function limbForms(b, c, { k, cell, terrain, o, out }) {
  const P = c.points, n = P.length - 1, tOf = i => i / n
  if (n < 2) return
  // slender limbs show tendons and muscle edges; stout columns fold at the joints instead
  const reach = len(sub(P[n], P[0])), stout = thick(c, 0.5) / Math.max(1e-6, reach) > 0.12
  const parent = b.chains[c.parent]
  const seg = i => { const a = P[i], e = P[i + 1], d = norm(sub(e, a)), front = perp([0, 0.2, 1], d); return { a, e, d, front, l: len(sub(e, a)), side: norm(cross(front, d)) } }
  for (let i = 0; i < n; i++) {
    const S = seg(i), t0 = tOf(i), t1 = tOf(i + 1), r = thick(c, lerp(t0, t1, 0.4)), foot = i === n - 1 && Math.abs(S.d[1]) < 0.5
    if (foot) continue
    // muscle edges: the groove between the front and back muscle groups of a fleshy upper bone
    if (o.edges !== false && !stout && i < n - 1 && r * 0.2 > cell * 0.7) for (const s of [1, -1]) {
      const line = [0.2, 0.45, 0.7].map(f => mix(S.a, S.e, f)), outw = norm(add(scale(S.side, s), scale(S.front, -0.35)))
      fold(b, c, [c], line, outw, { width: r * 0.2, depth: r * 0.06 * k })
      out.edges++
    }
    // tendons: on a lower bone, a cord stands off the back down to the joint, with a pinch either side
    if (o.tendons !== false && !stout && i > 0 && r * 0.18 > cell * 0.6) {
      const back = scale(S.front, -1), at = f => mad(skinHit(b, [c], mix(S.a, S.e, f), back, r * 6), back, -r * 0.08)
      const tr = r * 0.18
      b.mass({ on: c, shape: 'capsule', at: at(0.3), to: at(0.92), r: [tr * 1.15, tr * 0.85], blend: tr * 0.8 })
      for (const s of [1, -1]) hollow(b, c, [c], mix(S.a, S.e, 0.7), norm(add(back, scale(S.side, s * 1.2))), { r: [r * 0.22, r * 0.45, S.l * 0.25], along: S.d, depth: r * 0.07 * k })
      out.tendons++
    }
  }
  // folds on the inside of every bend: rolls on big joints, creases on small ones
  if (o.folds === false) return
  for (let i = 1; i < n; i++) {
    const a = norm(sub(P[i], P[i - 1])), e = norm(sub(P[i + 1], P[i])), inner = sub(e, a)
    if (len(inner) < 0.15) continue
    const v = norm(inner), across = norm(cross(a, e)), mid = norm(add(a, e)), r = thick(c, tOf(i)), count = 1 + Math.round(terrain * 3 + (stout ? 1 : 0))
    // a joint tucked against the trunk would fold into a slit
    if (parent && depthAt(b, [parent], P[i]) < r * 1.6) continue
    for (let j = 0; j < count; j++) {
      // the fold follows the curve of the limb: a fan of rays from the bone round the inside of the bend
      const at = mad(P[i], mid, (j - (count - 1) / 2) * r * 0.6), angles = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2]
      const outs = angles.map(a => norm(add(scale(v, Math.cos(a)), scale(across, Math.sin(a))))), path = angles.map(() => at)
      if (r * 0.26 > cell * 1.8) ruck(b, c, [c], path, outs, { r: r * 0.26 * k, hang: mid })
      else if (r * 0.2 > cell * 0.6) fold(b, c, [c], path, outs, { width: r * 0.2, depth: r * 0.08 * k })
      else continue
      out.folds++
    }
  }
}

function neckForms(b, c, { k, cell, terrain, out }) {
  const r = thick(c, 0.4)
  if (r * 0.2 < cell) return
  const ring = (t, th) => { const f = c.frame(t); return norm(add(scale(f.up, Math.cos(th) * c.heightAt(t)), scale(f.side, Math.sin(th) * c.widthAt(t)))) }
  // the jugular groove either side of the windpipe
  for (const s of [1, -1]) hollow(b, c, [c], c.point(0.45), ring(0.45, s * 2.3), { r: [r * 0.24, r * 0.45, r * 1.1], along: c.dir(0.45), depth: r * 0.07 * k })
  // folds across the throat where the neck bends under the head
  const count = 2 + Math.round(terrain * 2)
  for (let j = 0; j < count; j++) {
    const t = lerp(0.62, 0.88, count > 1 ? j / (count - 1) : 0.5), cc = c.point(t), ths = [-1, -0.5, 0, 0.5, 1].map(x => Math.PI + x)
    if (thick(c, t) * 0.22 > cell * 2.5) ruck(b, c, [c], ths.map(() => cc), ths.map(th => ring(t, th)), { r: thick(c, t) * 0.22 * k, hang: scale(c.dir(t), -1) })
    else fold(b, c, [c], ths.map(() => cc), ths.map(th => ring(t, th)), { width: thick(c, t) * 0.14, depth: thick(c, t) * 0.05 * k })
  }
  out.necks++
}
