// Integrity checks for a built body: the things that make a creature look broken
// even when the mesh itself is sound. Cheap enough to run on every build in tests
// and tools.
import { Field } from './field.js'
import { SLOT } from './sink.js'
import { meshProblems } from './check.js'

/**
 * Check a body built by buildBody(plan, quality). Returns a list of problems, empty when sound:
 * { kind, message, part?, count? } with kind one of
 *   'finite'    a position, normal, weight, chart or field value that is not a number
 *   'mesh'      open, twisted or inward flesh, bad weights (see meshProblems)
 *   'island'    a piece of the mesh that touches no flesh: a floating tooth, plate or tuft
 *   'root'      a part whose base ring is not sunk into the flesh
 *   'stab'      a part whose far half goes back into the body
 *   'sheet'     a piece collapsed to almost no area, or many triangles of zero area
 *   'terrace'   the flesh shows grid steps: many faces tilted away from the surface they sit on
 *   'dropped'   flesh the mesher left out because it touched nothing, with the mass or carve that made it
 * opts.field may pass a Field to reuse; opts.limit caps the problems per kind (default 8).
 */
export function validateBody(plan, mesh, opts = {}) {
  const out = [], limit = opts.limit ?? 8, seen = {}
  const add = (kind, message, extra = {}) => { seen[kind] = (seen[kind] ?? 0) + 1; if (seen[kind] <= limit) out.push({ kind, message, ...extra }) }
  const n = mesh.count, P = mesh.position, L = plan.bodyLength ?? plan.size ?? 1

  for (const k of ['position', 'normal', 'skinWeight', 'chart', 'field']) {
    const a = mesh[k]
    if (!a) continue
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) { add('finite', `${k}[${i}] is ${a[i]}`); break }
  }
  for (const m of meshProblems(mesh, plan.joints.length, plan)) add('mesh', m)
  // Flesh the mesher left out because it touched nothing: the plan should not make it.
  for (const d of mesh.stats?.dropped ?? []) add('dropped', `a piece of ${d.chain} flesh touching nothing (${d.mass >= 0 ? 'mass ' + d.mass : d.carve >= 0 ? 'near carve ' + d.carve : 'the chain itself'}, ${d.triangles} triangles) was left out`)

  // Pieces: vertices welded by position, joined by triangles.
  const key = new Map(), id = new Int32Array(n), q = x => Math.round(x * 1e5)
  for (let v = 0; v < n; v++) { const k = `${q(P[v * 3])},${q(P[v * 3 + 1])},${q(P[v * 3 + 2])}`; let i = key.get(k); if (i === undefined) key.set(k, i = key.size); id[v] = i }
  const root = Int32Array.from({ length: key.size }, (_, i) => i), find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
  const I = mesh.index, tri = I.length / 3
  for (let t = 0; t < I.length; t += 3) { const a = find(id[I[t]]), b = find(id[I[t + 1]]), c = find(id[I[t + 2]]); root[b] = a; root[find(c)] = a }
  const pieces = new Map()
  let zero = 0
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2]
    const area = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2
    if (mesh.part[I[t]] < 0 && area < (L * 1e-6) ** 2) zero++
    const r = find(id[I[t]])
    let p = pieces.get(r)
    if (!p) pieces.set(r, p = { area: 0, verts: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], part: mesh.part[I[t]] })
    p.area += area
    for (const v of [I[t], I[t + 1], I[t + 2]]) {
      if (p.verts.length < 400 || (v * 7) % 13 === 0) p.verts.push(v)
      for (let k = 0; k < 3; k++) { p.lo[k] = Math.min(p.lo[k], P[v * 3 + k]); p.hi[k] = Math.max(p.hi[k], P[v * 3 + k]) }
    }
  }
  if (zero > tri * 0.01) add('sheet', `${zero} flesh triangles of ${tri} have no area`, { count: zero })

  const field = opts.field ?? new Field(plan, { tubes: true }), tol = L * 0.01
  // Tubes are meshed on their own, so carves on the whole body never cut them: count them after.
  const tube = new Set(plan.chains.filter(c => c.build === 'sweep').map(c => c.id))
  const value = (x, y, z, w = field.all) => {
    let d = field.eval(x, y, z, w)
    if (tube.size) for (const g of w.groups) if (tube.has(g.c) && field.self[g.c] < d) d = field.self[g.c]
    return d
  }
  const name = p => p >= 0 ? `part ${p} (${plan.parts[p]?.kind})` : 'flesh'
  let biggest = null
  for (const p of pieces.values()) if (p.part < 0 && (!biggest || p.area > biggest.area)) biggest = p
  // A piece is held if it touches flesh, or touches a piece that is held (a claw on a toe part).
  const cell = tol * 2, grid = new Map(), cellKey = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`
  const all = new Map()
  for (let v = 0; v < n; v++) { const r = find(id[v]); let l = all.get(r); if (!l) all.set(r, l = []); l.push(v) }
  const hold = p => { for (const v of all.get(p.root) ?? []) { const k = cellKey(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); if (!grid.has(k)) grid.set(k, p.root) } }
  const touches = (p, x, y, z) => {
    const i = Math.floor(x / cell), j = Math.floor(y / cell), k = Math.floor(z / cell)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const r = grid.get(`${i + a},${j + b},${k + c}`); if (r !== undefined && r !== p.root) return true }
    return false
  }
  for (const [r, p] of pieces) p.root = r
  // Each piece evaluates the field with only the primitives round it.
  const workOf = p => !p ? field.all : p.work ??= field.near((p.lo[0] + p.hi[0]) / 2, (p.lo[1] + p.hi[1]) / 2, (p.lo[2] + p.hi[2]) / 2, Math.hypot(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2]) / 2 + tol * 3)
  const loose = []
  for (const p of pieces.values()) {
    const size = Math.hypot(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2])
    if (size > L * 0.02 && p.area < size * size * 1e-3) add('sheet', `${name(p.part)} has collapsed to ${p.area.toExponential(1)} m2 over ${size.toFixed(3)} m`, { part: p.part })
    let near = p === biggest ? -1 : Infinity
    const w = workOf(p)
    for (const v of p.verts) { if (near < tol) break; near = Math.min(near, value(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], w)) }
    if (near >= 1e8) for (const v of p.verts.slice(0, 32)) near = Math.min(near, value(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]))
    p.near = near
    if (near < tol) hold(p); else loose.push(p)
  }
  for (let changed = true; changed && loose.length;) {
    changed = false
    for (let i = loose.length - 1; i >= 0; i--) {
      const p = loose[i]
      if (p.verts.some(v => touches(p, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]))) { hold(p); loose.splice(i, 1); changed = true }
    }
  }
  for (const p of loose) add('island', `${name(p.part)} floats ${p.near.toFixed(3)} m from the flesh and touches nothing`, { part: p.part })

  // Parts: the base ring (along 0) must be in the flesh, and the far half must stay out of it.
  if (mesh.field) {
    const parts = new Map()
    for (let v = 0; v < n; v++) {
      const p = mesh.part[v]
      if (p < 0) continue
      let s = parts.get(p)
      if (!s) parts.set(p, s = { base: [], far: 0, deep: 0, tips: 0 })
      const along = mesh.field[v * 4 + 3]
      if (along <= 0.001) s.base.push(v)
      else if (along > 0.5) {
        s.tips++
        if (s.tips % 3 === 0 || s.tips < 12) { s.far++; if (value(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], workOf(pieces.get(find(id[v])))) < -tol * 0.5) s.deep++ }
      }
    }
    // Eyes use the channel for radius on the ball, so they have no base to test.
    for (const [p, s] of parts) {
      if (plan.parts[p]?.kind === 'eye') continue
      if (s.tips > 0 && s.base.length >= 3 && s.base.length < 2000) {
        let cx = 0, cy = 0, cz = 0, ring = 0
        for (const v of s.base) { cx += P[v * 3]; cy += P[v * 3 + 1]; cz += P[v * 3 + 2] }
        cx /= s.base.length; cy /= s.base.length; cz /= s.base.length
        for (const v of s.base) ring += Math.hypot(P[v * 3] - cx, P[v * 3 + 1] - cy, P[v * 3 + 2] - cz)
        ring /= s.base.length
        // The base is in if its centre is, or if most base vertices are (a fin along a curved chain).
        const w = workOf(pieces.get(find(id[s.base[0]])))
        let d = value(cx, cy, cz, w)
        if (d >= 1e8) d = value(cx, cy, cz)
        const step = Math.max(1, Math.floor(s.base.length / 24)), each = []
        for (let i = 0; i < s.base.length; i += step) { const v = s.base[i]; each.push(value(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], w)) }
        each.sort((a, b) => a - b)
        d = Math.min(d, each[each.length >> 1])
        if (d > Math.max(ring * 0.35, L * 0.002) && !touches({ root: find(id[s.base[0]]) }, cx, cy, cz)) add('root', `${name(p)} stands ${d.toFixed(3)} m off the flesh at its base`, { part: p })
      }
      if (s.far >= 6 && s.deep > s.far * 0.6) add('stab', `${name(p)} runs back into the body (${s.deep} of ${s.far} far vertices inside)`, { part: p })
    }
  }

  // Terracing: steps leave faces that tilt away from the smooth surface their vertices lie on.
  const g = mesh.groups.find(g => g.slot === SLOT.flesh), N = mesh.normal
  if (g) {
    let faces = 0, off = 0
    for (let t = g.start; t < g.start + g.count; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2]
      if (mesh.part[a] >= 0) continue
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2]
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz)
      if (l < 1e-18) continue
      const mx = N[a * 3] + N[b * 3] + N[c * 3], my = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], mz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2], m = Math.hypot(mx, my, mz) || 1
      faces++
      if ((nx * mx + ny * my + nz * mz) / (l * m) < 0.82) off++
    }
    if (faces && off > faces * 0.02) add('terrace', `${(100 * off / faces).toFixed(1)}% of flesh faces tilt more than 35 degrees from the surface`, { count: off })
  }
  for (const k in seen) if (seen[k] > limit) out.push({ kind: k, message: `and ${seen[k] - limit} more` })
  return out
}

/** One line per problem, for tools and test messages. */
export const describe = problems => problems.map(p => `${p.kind}: ${p.message}`)
