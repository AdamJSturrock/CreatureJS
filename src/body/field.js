// Flesh as a signed distance field. Each chain is a group of tapered, flattened
// segments plus muscles and carves. A chain melts into its parent but never
// into its neighbours, so two thighs stay two thighs.

import { sub, dot, cross, scale, norm, perp, qRotate } from '../core/math.js'

const SEG = 24, MASS = 24
const SHAPE = { ellipsoid: 0, box: 1, capsule: 2, crease: 3 }

function smin(a, b, k) {
  const h = k - Math.abs(a - b)
  return (a < b ? a : b) - (h > 0 ? h * h / (4 * k) : 0)
}
function smax(a, b, k) {
  const h = k - Math.abs(a - b)
  return (a > b ? a : b) + (h > 0 ? h * h / (4 * k) : 0)
}

/** Distance to a tapered elliptical segment. Writes the segment parameter to `hit[0]`. */
function segment(S, o, x, y, z, hit) {
  let px = x - S[o], py = y - S[o + 1], pz = z - S[o + 2]
  const dx = S[o + 3], dy = S[o + 4], dz = S[o + 5]
  let t = (px * dx + py * dy + pz * dz) * S[o + 6]
  t = t < 0 ? 0 : t > 1 ? 1 : t
  hit[0] = t
  px -= dx * t; py -= dy * t; pz -= dz * t
  const r = S[o + 7] + (S[o + 8] - S[o + 7]) * t
  if (S[o + 23] === 0) return Math.sqrt(px * px + py * py + pz * pz) - r
  const w = S[o + 9] + (S[o + 10] - S[o + 9]) * t, h = S[o + 11] + (S[o + 12] - S[o + 11]) * t
  const a = (px * S[o + 13] + py * S[o + 14] + pz * S[o + 15]) / w
  const b = (px * S[o + 16] + py * S[o + 17] + pz * S[o + 18]) / h
  const c2 = Math.max(0, px * px + py * py + pz * pz - a * a * w * w - b * b * h * h)
  let l = Math.sqrt(a * a + b * b + c2)
  const g = Math.sqrt(a * a / (w * w) + b * b / (h * h) + c2)
  const sq = S[o + 19]
  if (sq > 0) { const a2 = a * a, b2 = b * b; l += (Math.sqrt(Math.sqrt(a2 * a2 + b2 * b2 + c2 * c2)) - l) * sq }
  if (g < 1e-9) return -r * Math.min(w, h)
  return (l - r) * Math.min(1.6, Math.max(l, r * 0.5) / g)
}

function ellipsoid(M, o, x, y, z) {
  x -= M[o]; y -= M[o + 1]; z -= M[o + 2]
  const a = (x * M[o + 3] + y * M[o + 4] + z * M[o + 5]), b = (x * M[o + 6] + y * M[o + 7] + z * M[o + 8]), c = (x * M[o + 9] + y * M[o + 10] + z * M[o + 11])
  // axes are stored divided by the radius
  const l = Math.sqrt(a * a + b * b + c * c), rmin = M[o + 12]
  if (l < 1e-6) return -rmin
  const ia = M[o + 3] * a + M[o + 6] * b + M[o + 9] * c, ib = M[o + 4] * a + M[o + 7] * b + M[o + 10] * c, ic = M[o + 5] * a + M[o + 8] * b + M[o + 11] * c
  return Math.max((l - 1) * l / Math.sqrt(ia * ia + ib * ib + ic * ic), l < 1 ? -rmin : -Infinity)
}

// Rounded box: unit axes at o+3, inner half sizes at o+15, edge radius at o+18.
function box(M, o, x, y, z) {
  x -= M[o]; y -= M[o + 1]; z -= M[o + 2]
  const a = Math.abs(x * M[o + 3] + y * M[o + 4] + z * M[o + 5]) - M[o + 15]
  const b = Math.abs(x * M[o + 6] + y * M[o + 7] + z * M[o + 8]) - M[o + 16]
  const c = Math.abs(x * M[o + 9] + y * M[o + 10] + z * M[o + 11]) - M[o + 17]
  const pa = a > 0 ? a : 0, pb = b > 0 ? b : 0, pc = c > 0 ? c : 0, m = a > b ? (a > c ? a : c) : (b > c ? b : c)
  return Math.sqrt(pa * pa + pb * pb + pc * pc) + (m < 0 ? m : 0) - M[o + 18]
}

// Tapered capsule: start at o, axis at o+15, 1/|axis|^2 at o+18, radii at o+19 and o+20. Writes t to `T[0]`.
const T = [0]
function rod(M, o, x, y, z) {
  const px = x - M[o], py = y - M[o + 1], pz = z - M[o + 2], dx = M[o + 15], dy = M[o + 16], dz = M[o + 17]
  let t = (px * dx + py * dy + pz * dz) * M[o + 18]
  t = t < 0 ? 0 : t > 1 ? 1 : t
  T[0] = t
  const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - (M[o + 19] + (M[o + 20] - M[o + 19]) * t)
}

/** Signed distance to any packed mass or carve. A crease returns its distance to the groove's edge. */
function prim(M, o, x, y, z) {
  const type = M[o + 14]
  return type === 0 ? ellipsoid(M, o, x, y, z) : type === 1 ? box(M, o, x, y, z) : rod(M, o, x, y, z)
}

// How far a crease pushes the surface in at a point. Fades at both ends of the line.
function crease(M, o, x, y, z) {
  const e = rod(M, o, x, y, z)
  if (e >= 0) return 0
  const u = -e / (M[o + 19] + (M[o + 20] - M[o + 19]) * T[0]), t = T[0], end = Math.min(t, 1 - t) * 4
  const fade = end >= 1 ? 1 : end * end * (3 - 2 * end)
  return M[o + 21] * u * u * fade
}

export class Field {
  constructor(plan) {
    this.plan = plan
    const chains = plan.chains, n = chains.length
    this.n = n
    this.kids = chains.map(() => [])
    this.blend = chains.map(c => Math.max(1e-5, c.blend))
    const flesh = c => c.build === 'field'
    for (const c of chains) if (c.parent >= 0) this.kids[c.parent].push(c.id)
    const segs = []
    this.segsOf = chains.map(() => []); this.massesOf = chains.map(() => []); this.carvesOf = chains.map(() => [])
    for (const c of chains) if (flesh(c)) {
      const spans = c.points.length - 1, per = c.hinge ? 5 : Math.max(3, Math.ceil(18 / spans)), total = spans * per
      let up = null
      for (let i = 0; i < total; i++) {
        const t0 = i / total, t1 = (i + 1) / total, a = c.point(t0), b = c.point(t1), d = sub(b, a), L2 = dot(d, d)
        if (L2 < 1e-16) continue
        const dir = norm(d)
        up = perp(up ?? c.up, dir)
        const side = c.frame((t0 + t1) / 2).side, w0 = c.widthAt(t0), w1 = c.widthAt(t1), h0 = c.heightAt(t0), h1 = c.heightAt(t1)
        const u = norm(cross(dir, side)), uu = dot(u, up) < 0 ? scale(u, -1) : u
        const aspect = c.square > 0 || Math.abs(w0 - 1) + Math.abs(w1 - 1) + Math.abs(h0 - 1) + Math.abs(h1 - 1) > 1e-4
        this.segsOf[c.id].push(segs.length / SEG)
        segs.push(...a, ...d, 1 / L2, c.radiusAt(t0), c.radiusAt(t1), w0, w1, h0, h1, ...side, ...uu, c.square, c.id, t0, t1, aspect ? 1 : 0)
      }
    }
    this.S = new Float64Array(segs)
    const pack = list => {
      const out = new Float64Array(list.length * MASS)
      list.forEach((m, i) => {
        const o = i * MASS, type = SHAPE[m.shape ?? 'ellipsoid']
        out.set(m.c, o)
        out[o + 13] = m.k; out[o + 14] = type
        if (type >= 2) {
          const d = sub(m.to, m.c)
          out.set(d, o + 15); out[o + 18] = 1 / Math.max(1e-12, dot(d, d))
          out[o + 19] = m.r[0]; out[o + 20] = m.r[1]; out[o + 21] = m.depth ?? 0
          out[o + 12] = Math.min(m.r[0], m.r[1])
          return
        }
        const ax = [0, 1, 2].map(k => qRotate(m.rot, [+(k === 0), +(k === 1), +(k === 2)]))
        for (let k = 0; k < 3; k++) out.set(type === 1 ? ax[k] : scale(ax[k], 1 / m.r[k]), o + 3 + k * 3)
        out[o + 12] = Math.min(...m.r)
        if (type === 1) { for (let k = 0; k < 3; k++) out[o + 15 + k] = m.r[k] - m.round; out[o + 18] = m.round }
      })
      return out
    }
    this.M = pack(plan.masses); this.C = pack(plan.carves)
    plan.masses.forEach((m, i) => this.massesOf[m.chain].push(i))
    plan.carves.forEach((m, i) => this.carvesOf[m.chain].push(i))
    this.kmax = Math.max(1e-5, ...this.blend, ...plan.masses.map(m => m.k), ...plan.carves.map(m => m.k))
    this.val = new Float64Array(n); this.self = new Float64Array(n); this.hit = [0]
    // global carves act on the finished union
    this.globalCarves = plan.carves.map((c, i) => c.all ? i : -1).filter(i => i >= 0)
    this.all = this.near(0, 0, 0, Infinity)
  }

  /** Primitives within `reach` of a point: the working set for a block of space. */
  near(x, y, z, reach) {
    const { S, M, C, hit } = this, list = []
    for (let c = 0; c < this.n; c++) {
      const s = [], m = [], k = []
      for (const i of this.segsOf[c]) if (reach === Infinity || segment(S, i * SEG, x, y, z, hit) < reach) s.push(i)
      for (const i of this.massesOf[c]) if (reach === Infinity || prim(M, i * MASS, x, y, z) < reach) m.push(i)
      for (const i of this.carvesOf[c]) if (reach === Infinity || prim(C, i * MASS, x, y, z) < reach) k.push(i)
      if (s.length || m.length) list.push({ c, s, m, k })
    }
    return list
  }

  /** Signed distance, negative inside. `work` comes from near(). */
  eval(x, y, z, work = this.all) {
    const { S, M, C, val, self, hit, blend } = this
    let best = 1e9
    for (let w = work.length - 1; w >= 0; w--) {
      const { c, s, m, k } = work[w]
      let d = 1e9
      for (let i = 0; i < s.length; i++) { const e = segment(S, s[i] * SEG, x, y, z, hit); if (e < d) d = e }
      for (let i = 0; i < m.length; i++) { const o = m[i] * MASS; d = smin(d, prim(M, o, x, y, z), M[o + 13]) }
      for (let i = 0; i < k.length; i++) { const o = k[i] * MASS; if (this.plan.carves[k[i]].all) continue; d = C[o + 14] === 3 ? d + crease(C, o, x, y, z) : smax(d, -prim(C, o, x, y, z), C[o + 13]) }
      self[c] = d
      let v = d
      // children were evaluated first, because a child always has a higher id
      for (let j = w + 1; j < work.length; j++) {
        const q = work[j].c
        if (this.plan.chains[q].parent === c) { const e = smin(d, val[q], blend[q]); if (e < v) v = e }
      }
      val[c] = v
    }
    for (let w = 0; w < work.length; w++) if (val[work[w].c] < best) best = val[work[w].c]
    for (const i of this.globalCarves) { const o = i * MASS; best = C[o + 14] === 3 ? best + crease(C, o, x, y, z) : smax(best, -prim(C, o, x, y, z), C[o + 13]) }
    return best
  }

  /** Unit gradient by a tetrahedral stencil. */
  normal(x, y, z, e, work, out = [0, 0, 0]) {
    const a = this.eval(x + e, y - e, z - e, work), b = this.eval(x - e, y - e, z + e, work)
    const c = this.eval(x - e, y + e, z - e, work), d = this.eval(x + e, y + e, z + e, work)
    const nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l
    out.slope = l / (4 * e)
    return out
  }

  /** Which chain owns a point and where along and round it the point lies. */
  locate(x, y, z, work = this.all) {
    this.eval(x, y, z, work)
    let a = -1, da = 1e9
    for (const w of work) if (this.self[w.c] < da) { da = this.self[w.c]; a = w.c }
    let b = -1, db = 1e9
    for (const w of work) if (w.c !== a && this.self[w.c] < db && (this.plan.chains[w.c].parent === a || this.plan.chains[a].parent === w.c)) { db = this.self[w.c]; b = w.c }
    return { a, da, b, db, A: a >= 0 ? this.along(a, x, y, z) : null, B: b >= 0 ? this.along(b, x, y, z) : null }
  }

  /** Parameter t and angle theta of a point on one chain. */
  along(c, x, y, z) {
    const { S, hit } = this
    let best = 1e9, o = -1, t = 0
    for (const i of this.segsOf[c]) { const d = segment(S, i * SEG, x, y, z, hit); if (d < best) { best = d; o = i * SEG; t = hit[0] } }
    if (o < 0) return { t: 0, theta: 0 }
    const px = x - S[o] - S[o + 3] * t, py = y - S[o + 1] - S[o + 4] * t, pz = z - S[o + 2] - S[o + 5] * t
    const a = px * S[o + 13] + py * S[o + 14] + pz * S[o + 15], b = px * S[o + 16] + py * S[o + 17] + pz * S[o + 18]
    return { t: S[o + 21] + (S[o + 22] - S[o + 21]) * t, theta: Math.atan2(a, b) }
  }

  /** March from the centre line outwards to the finished surface. */
  surface(chain, t, theta) {
    const f = chain.frame(t), c = Math.cos(theta), s = Math.sin(theta)
    const d = norm([0, 1, 2].map(k => f.up[k] * c * chain.heightAt(t) + f.side[k] * s * chain.widthAt(t)))
    let r = 0, inner = 0
    const p = k => [f.pos[0] + d[0] * k, f.pos[1] + d[1] * k, f.pos[2] + d[2] * k], R = chain.radiusAt(t)
    for (let i = 0; i < 48; i++) {
      const q = p(r), e = this.eval(q[0], q[1], q[2])
      if (e > 0) break
      inner = r; r += Math.max(-e * 0.6, R * 0.02)
    }
    for (let i = 0; i < 12; i++) { const m = (inner + r) / 2, q = p(m); if (this.eval(q[0], q[1], q[2]) > 0) r = m; else inner = m }
    const pos = p(r), normal = this.normal(pos[0], pos[1], pos[2], R * 0.04, this.all)
    const along = perp(f.dir, normal)
    return { pos, normal: [normal[0], normal[1], normal[2]], along, side: cross(normal, along), joint: chain.boneAt(t) }
  }
  carveAt(i, x, y, z) { return prim(this.C, i * MASS, x, y, z) }
}
