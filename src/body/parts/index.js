// Hard and soft attachments. Each kind is a function (ctx, spec) that writes into ctx.sink.
// Kinds live in their own files; this file holds the registry and the placement context.
//
// Placement (every kind): on (chain), then either t + theta (grounded on the finished flesh) or at + dir
// (an exact place). joint binds the whole part to one bone. Lengths are builder units (scaled by plan.unit).
// collar: false | { width, height, region } on every hard part: a raised ring of skin at the root.
// vary: how much a pointed part departs from its spec (seeded); 0 keeps it exact.
//
// | kind      | spec fields (all optional unless marked)                                                          |
// | --------- | ------------------------------------------------------------------------------------------------- |
// | horn      | length*, radius*, power (cone exponent), spiral, lean, splay, dir, bend, turn, curve, twist, curl,  |
// |           | flat, keel, flare, blunt, thin,                                                                      |
// |           | ridge, ridges, ridgeFace, grooves, base, sink, branches, branchAt, branchLength, branchAngle,         |
// |           | fork, forkSpread, sides, rings, slot                                                                |
// | spike     | as horn: short, straight, needle tip                                                                 |
// | spine     | as horn: thin, flattened sideways, swept back                                                        |
// | tusk      | as horn: thick, smooth, bullet tip, gum collar                                                       |
// | claw      | as horn: flat sideways, keeled underneath, curved, with a cuticle                                    |
// | tooth     | as horn: small, gum collar (the mouth module may replace it)                                         |
// | nail      | as horn: broad and flat, lying on a digit, cuticle                                                   |
// | hoof      | radius*, length* (wall height), toes (1 or 2), toe (forward reach), heel, joint                      |
// | quills    | from, to, theta, spread, rows, count, length* (profile), radius*, lean, curve, jitter               |
// | plate     | length*, width, thickness, dome, keel, lip, scallop, scallops, square, point, tilt, shed, lift, cells,|
// |           | wear, sit (false lets the free edge lie lower than a thickness), glow                                |
// | plateRow  | from, to, count, theta, length/width/thickness (profiles over the row), overlap, plus plate fields   |
// | shell     | from, to, theta, span, lift, thickness, dome, ridges, ridge, segments, groove, serrate, rim, notch,  |
// |           | flare (rim stands off the body), square, cells                                                      |
// | wingCase  | from, to, span, gap, lift, thickness, dome, ridges, joints: [left, right]                           |
// | beak      | length*, width, depth, hook, lower (true for the lower half), serrate, tomium, cere                 |
// | mandible  | length*, radius*, curve, teeth, flat, joint                                                         |
// | casque    | from, to, height*, thickness, lean, peak, crest, lattice (true or cell count: open bone with      |
// |           | struts), band (share left solid), strut (strut radius in thicknesses)                               |
// | membrane  | edges* [{ chain, from, to, theta, lift }], scallop, billow, veins, vein, windows, thickness, rows   |
// | fin       | from, to, theta, height* (profile), lean, pleats, pleat, rays, scallop, thickness, cup               |
// | fan       | length*, spread, rays, scallop, cup, pleat, dir, thickness                                          |
// | frill     | t, span, length* (profile round it), tilt, rays, scallop, pleat, cup, from/to (hood along a neck)   |
// | ear       | length*, width*, thickness, cup, tip, lean, splay, dir, fold                                        |
// | gill      | length*, radius, barbs, barb, curve, dir, lean                                                      |
// | tendril   | from, to, theta, spread (patch) or t (fringe), count, length* (profile), radius, droop, curl,  |
// |           | lift, vary, glow, bead, slot                                                                        |
// | tuft      | from, to, theta, spread, count, length* (profile), width, lift, droop, curl, clump, spray, jitter, |
// |           | soft (default true: short broad clumps with rounded ends; false for quill-like locks)               |
// | feather   | from, to, theta, spread, count, length* (profile), width, lift, flight, rows                        |
// | growths   | type* (bead, trumpet, pod, barnacle, papilla, lichen, lure), from, to, theta, spread, spacing,      |
// |           | size* (profile over the patch), height, edge, jitter, slot, count                                   |
// | exo       | radius (profile per segment), cuff, keel, flat, theta, spines (profile, per segment), spine,     |
// |           | splay, tip, rows, sides: rigid arthropod segments bound to their bones, soft joints between     |
// | molars    | from, to, theta, count, size (profile): uneven crushing teeth on a claw's biting edge           |
// | suckers   | from, to, theta, size* (profile), rows, count, cup                                                  |
//
// Channels written by parts (see src/body/sink.js):
//   info    [chain, 0, 0, region]     chainT [t, theta, 0, 0] of the root, so collars paint like the body
//   field   [ao, wear, thickness 0..1 (membranes: light through), along 0 root..1 tip]
//           wear (the curvature slot) is high where keratin is worn pale: horn tips, growth-ring crests,
//           chips, plate rims and bevels; negative in recesses under plates
//   uv      x across, y along (strands, fins, membranes, feathers). Horns, claws, tusks: u round in turns,
//           v along in base circumferences, ready for a tiled growth relief (docs/SURFACE.md)
// The face module adds its kinds through `KINDS` exported from eyes.js.

import { add, sub, scale, mad, dot, cross, norm, perp, clamp, lerp, TAU } from '../../core/math.js'
import { Rng, hash } from '../../core/rng.js'
import { SLOT } from '../sink.js'
import { weigh } from '../mesher.js'
import { Charts } from '../chart.js'
import * as face from './eyes.js'
import { HORNS } from './horns.js'
import { PLATES } from './plates.js'
import { SHEETS } from './sheets.js'
import { BEAKS } from './beaks.js'
import { STRANDS } from './strands.js'
import { GROWTHS } from './growths.js'
import { LIMBS } from './limbs.js'

export const PARTS = { ...HORNS, ...PLATES, ...SHEETS, ...BEAKS, ...STRANDS, ...GROWTHS, ...LIMBS, ...(face.KINDS ?? { eye: face.eye }) }

/** Register a part kind from outside the library. */
export function definePart(kind, build) { PARTS[kind] = build }

// Sweep chains: the same parallel-transported frames as src/body/sweep.js, so parts sit on the tube.
function tubeOf(chain) {
  const n = 64, rows = []
  let up = perp(chain.up, chain.dir(0))
  for (let i = 0; i <= n; i++) {
    const t = i / n, dir = chain.dir(t)
    up = perp(up, dir)
    let side = cross(up, dir)
    if (dot(side, chain.frame(t).side) < 0) side = scale(side, -1)
    rows.push({ t, p: chain.point(t), dir, up, side, r: chain.radiusAt(t), w: chain.widthAt(t), h: chain.heightAt(t) })
  }
  return rows
}
function tubeRow(rows, t) {
  const x = clamp(t) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(x)), f = x - i, a = rows[i], b = rows[i + 1]
  const m = (u, v) => [lerp(u[0], v[0], f), lerp(u[1], v[1], f), lerp(u[2], v[2], f)]
  const dir = norm(m(a.dir, b.dir)), up = perp(m(a.up, b.up), dir)
  return { p: m(a.p, b.p), dir, up, side: perp(m(a.side, b.side), up), r: lerp(a.r, b.r, f), w: lerp(a.w, b.w, f), h: lerp(a.h, b.h, f) }
}

/** Build all parts of a plan. Unknown kinds throw, so a typo never vanishes silently. */
export function buildParts(plan, field, sink, { detail = 1, kinds = PARTS, triangles = 14000 } = {}) {
  const tubes = new Map(), works = new Map(), seed = plan.genome?.seed ?? 1
  let charts = null
  const tube = c => { let r = tubes.get(c.id); if (!r) tubes.set(c.id, r = tubeOf(c)); return r }
  const tubeChains = plan.chains.filter(c => c.build === 'sweep' || (c.build === 'field' && (field.upto?.[c.id] ?? 1) < 1)), bounds = new Map()
  const boundOf = c => {
    let b = bounds.get(c.id)
    if (!b) {
      const pts = [0, 0.25, 0.5, 0.75, 1].map(t => c.point(t)), m = pts.reduce((s, q) => [s[0] + q[0] / 5, s[1] + q[1] / 5, s[2] + q[2] / 5], [0, 0, 0])
      let r = 0
      for (let i = 0; i <= 16; i++) { const q = c.point(i / 16); r = Math.max(r, Math.hypot(q[0] - m[0], q[1] - m[1], q[2] - m[2]) + c.radiusAt(i / 16) * Math.max(c.widthAt(i / 16), c.heightAt(i / 16))) }
      bounds.set(c.id, b = { c: m, r })
    }
    return b
  }
  const ctx = {
    plan, field, sink, detail, SLOT,
    /** About the size of a flesh cell at this quality: parts much smaller than this would only be flecks. */
    cell: (plan.size ?? 1) * 0.012 * Math.sqrt(14000 / triangles),
    /** Where the body's own surface ends in the sink: parts sample flesh below these marks. */
    flesh: { count: sink.count, tris: sink.tris.map(t => t.length) },
    /**
     * Skin coordinates of a point near chain c, as the mesher gives the flesh: { t, theta, chart, flow }.
     * Parts made of skin (collars, ears, welts) use them so colour and relief run on without a seam.
     */
    coords(c, p) {
      const chain = plan.chains[c]
      let t, theta
      if (chain.build === 'field' && (field.upto?.[c] ?? 1) > 0 && field.segsOf?.[c]?.length) ({ t, theta } = field.along(c, p[0], p[1], p[2]))
      else { t = tubeNear(tube(chain), p).t; const r = tubeRow(tube(chain), t), v = sub(p, r.p); theta = Math.atan2(dot(v, r.side), dot(v, r.up)) }
      charts ??= new Charts(plan)
      return { t, theta, chart: [...charts.at(c, t, theta), 0, 0], flow: charts.flow[c] }
    },
    /**
     * A part grows out of the body, never back into it: if a straight reach of length L along dir from a
     * would end inside flesh, turn dir towards the skin's outward normal until it clears. Returns dir.
     */
    outward(a, dir, L, clear = L * 0.35) {
      if (!a.work || !((a.work.groups ?? a.work).length || a.tubes?.length)) return dir
      const tip = d => mad(a.pos, d, L * 0.85)
      if (this.sdf(tip(dir), a) >= clear) return dir
      const out = this.grad(a.pos, a)
      for (const k of [0.25, 0.5, 0.75, 1]) { const d = norm(add(scale(dir, 1 - k), scale(out, k))); if (this.sdf(tip(d), a) >= clear) return d }
      return dir
    },
    /** Round a count to the detail level. */
    lod(n, min = 3, max = 1e4) { return Math.max(min, Math.min(max, Math.round(n * detail))) },
    /** Seeded stream for the part being built. */
    rng(label = '') { return new Rng(hash(`${seed}:part:${sink.partId}:${label}`)) },
    /** Index of a named surface region, added to the plan if new. */
    region(name) { if (!name) return 0; let i = plan.regions.indexOf(name); if (i < 0) i = plan.regions.push(name) - 1; return i },
    /** Skin weights at a place on a chain. */
    skinAt(chain, t) { const c = typeof chain === 'number' ? chain : chain.id, s = weigh(plan, { a: c, A: { t: clamp(t) }, mix: 0 }); return { joints: s.joints.slice(), weights: s.weights.slice() } },
    /** Blend skin weights: list of [skin, weight]. Keeps the four largest. */
    mixSkin(list) {
      const m = new Map()
      for (const [s, w] of list) if (w > 0) s.joints.forEach((j, i) => m.set(j, (m.get(j) ?? 0) + s.weights[i] * w))
      const e = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), tot = e.reduce((s, x) => s + x[1], 0) || 1
      return { joints: e.map(x => x[0]), weights: e.map(x => x[1] / tot) }
    },
    /** Field primitives near a place on a chain (cached). */
    workAt(chain, t) {
      const key = chain.id * 64 + Math.round(clamp(t) * 32)
      let w = works.get(key)
      if (!w) { const p = chain.point(Math.round(clamp(t) * 32) / 32), R = Math.max(chain.radiusAt(t) * Math.max(chain.widthAt(t), chain.heightAt(t)), 1e-4); w = field.near(p[0], p[1], p[2], R * 3.5 + field.kmax + chainLength(chain) / 24); works.set(key, w) }
      return w
    },
    /** True where a chain is a tube here: built as a sweep, or swept by the mesher at this detail. */
    tubular(chain, t = 0.5) { return chain.build === 'sweep' || (chain.build === 'field' && (field.upto?.[chain.id] ?? 1) <= t) },
    /** Signed distance to the flesh near anchor a. */
    sdf(p, a) {
      let d = a.work && size(a.work) ? field.eval(p[0], p[1], p[2], a.work) : 1e9
      for (const c of a.tubes ?? []) d = Math.min(d, tubeDist(tube(c), p))
      return d
    },
    /** Tube chains (sweeps, and flesh swept at this detail) that come within reach of p. */
    tubesNear(p, reach) {
      return tubeChains.filter(c => { const b = boundOf(c); return Math.hypot(p[0] - b.c[0], p[1] - b.c[1], p[2] - b.c[2]) < b.r + reach })
    },
    /** Project a point on to the flesh near anchor a, moving mostly along n. Returns { pos, normal }. */
    ground(p, n, a) {
      let q = p
      const d0 = this.sdf(p, a)
      if (Math.abs(d0) > 1e8) return { pos: p, normal: n }
      for (let i = 0; i < 3; i++) { const d = i ? this.sdf(q, a) : d0; q = mad(q, n, -d) }
      const g = this.grad(q, a), out = mad(q, g, -this.sdf(q, a))
      // a lost projection (no flesh where it was looked for) keeps the point where it was
      if (Math.hypot(out[0] - p[0], out[1] - p[1], out[2] - p[2]) > Math.abs(d0) * 3 + (a.R ?? 0) * 0.5) return { pos: p, normal: n }
      return { pos: out, normal: g }
    },
    grad(p, a, e = (a.R ?? 0.01) * 0.04 + 1e-5) {
      const f = (x, y, z) => this.sdf([p[0] + x, p[1] + y, p[2] + z], a)
      const A = f(e, -e, -e), B = f(-e, -e, e), C = f(-e, e, -e), D = f(e, e, e)
      return norm([A - B - C + D, -A - B + C + D, -A + B - C + D])
    },
    /** The skin of a chain at (t, theta): { pos, normal, along, side }. side points towards larger theta. */
    surf(chain, t, theta) {
      t = clamp(t)
      const c = Math.cos(theta), s = Math.sin(theta)
      if (this.tubular(chain, t)) {
        const r = tubeRow(tube(chain), t), normal = norm(add(scale(r.up, c / r.h), scale(r.side, s / r.w)))
        const pos = mad(mad(r.p, r.up, c * r.r * r.h), r.side, s * r.r * r.w), along = perp(r.dir, normal)
        return { pos, normal, along, side: perp(add(scale(r.up, -s), scale(r.side, c)), normal) }
      }
      const f = chain.frame(t), R = chain.radiusAt(t), h = chain.heightAt(t), w = chain.widthAt(t)
      const d = norm(add(scale(f.up, c * h), scale(f.side, s * w))), dth = add(scale(f.up, -s), scale(f.side, c))
      if (chain.build !== 'field') {
        const normal = d
        return { pos: chain.skin(t, theta), normal, along: perp(f.dir, normal), side: perp(dth, normal) }
      }
      const work = this.workAt(chain, t)
      let r = R * Math.hypot(c * h, s * w), e = 1, q
      for (let i = 0; i < 14; i++) {
        q = mad(f.pos, d, r); e = field.eval(q[0], q[1], q[2], work)
        if (Math.abs(e) < R * 1e-3) break
        r = Math.max(R * 0.02, r - e * 0.85)
      }
      if (Math.abs(e) > R * 0.03) { const g = field.surface(chain, t, theta); return { pos: g.pos, normal: g.normal, along: g.along, side: perp(dth, g.normal) } }
      const n = field.normal(q[0], q[1], q[2], R * 0.04, work), normal = [n[0], n[1], n[2]]
      return { pos: q, normal, along: perp(f.dir, normal), side: perp(dth, normal) }
    },
    /** Resolve a part's placement to { pos, normal, along, side, skin, t, theta, chain, R, work, ground }. */
    anchor(spec) {
      const chain = plan.chains[spec.chain], theta = spec.theta ?? 0
      let t = spec.t
      // the nearest point of the centre line: the flesh may be cut short or swept at this detail
      if (t === undefined) t = spec.at ? tubeNear(tube(chain), spec.at).t : 1
      const skin = this.skinAt(chain, t)
      if (spec.joint !== undefined) { skin.joints = [spec.joint]; skin.weights = [1] }
      const R = chain.radiusAt(clamp(t)) * Math.max(chain.widthAt(clamp(t)), chain.heightAt(clamp(t)))
      const a = { skin, t, theta, chain: chain.id, R, work: null, ground: chain.build !== 'bones' }
      const p0 = spec.at ?? chain.point(clamp(t))
      const reach = R * 2.5 + field.kmax + (spec.length ?? spec.radius ?? 0) * plan.unit * 1.5
      a.work = field.near(p0[0], p0[1], p0[2], reach)
      a.tubes = this.tubesNear(p0, reach)
      if (!size(a.work) && !a.tubes.length) a.ground = false
      if (spec.at) {
        const f = chain.frame(clamp(t)), dir = spec.dir ? norm(spec.dir) : f.up
        let normal = dir
        const d = a.ground ? this.sdf(spec.at, a) : 1e9
        if (Math.abs(d) < Math.max(R, (spec.radius ?? 0) * plan.unit * 2)) normal = this.grad(spec.at, a)
        else a.ground = false
        const along = perp(f.dir, normal)
        return Object.assign(a, { pos: spec.at, normal, dir, along, side: cross(normal, along) })
      }
      const g = this.surf(chain, t, theta)
      return Object.assign(a, { pos: g.pos, normal: g.normal, dir: spec.dir ? norm(spec.dir) : g.normal, along: g.along, side: g.side })
    }
  }
  plan.parts.forEach((spec, i) => {
    const build = kinds[spec.kind]
    if (!build) throw new Error(`Unknown part kind "${spec.kind}"`)
    sink.partId = i
    build(ctx, spec)
  })
  sink.partId = -1
}

/** Primitive groups in a working set from Field.near, whichever shape it has. */
const size = w => (w.groups ?? w).length

function chainLength(c) { let s = 0, p = c.point(0); for (let i = 1; i <= 8; i++) { const q = c.point(i / 8); s += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q } return s }

function tubeNear(rows, p) {
  let best = 1e18, t = 0
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i].p, d = sub(rows[i + 1].p, a), l2 = dot(d, d) || 1e-12, f = clamp(dot(sub(p, a), d) / l2), q = mad(a, d, f), e = dot(sub(p, q), sub(p, q))
    if (e < best) { best = e; t = lerp(rows[i].t, rows[i + 1].t, f) }
  }
  return { t, d: Math.sqrt(best) }
}
function tubeDist(rows, p) {
  const { t } = tubeNear(rows, p), r = tubeRow(rows, t), v = sub(p, r.p)
  const x = dot(v, r.up) / r.h, y = dot(v, r.side) / r.w, l = Math.hypot(x, y, dot(v, r.dir))
  return (l - r.r) * Math.min(r.h, r.w, 1)
}
export { lerp, dot, TAU, SLOT }
