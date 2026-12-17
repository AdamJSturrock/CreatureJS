// Checks a finished body mesh: finite unit normals, weights that sum to one on real joints,
// and flesh that is closed, consistently wound and facing out.
import { SLOT } from './sink.js'
import { Charts } from './chart.js'

/**
 * Problems with a mesh, as short strings; empty when it is sound. Closed and outward are
 * checked on the flesh the body makes (field and tubes), not on parts. Give the plan to check charts too.
 */
export function meshProblems(mesh, joints, plan = null) {
  const K = plan ? new Charts(plan).K : null
  const out = [], n = mesh.count, P = mesh.position, N = mesh.normal
  for (let v = 0; v < n; v++) {
    const o = v * 3, l = Math.hypot(N[o], N[o + 1], N[o + 2])
    if (![P[o], P[o + 1], P[o + 2]].every(Number.isFinite)) { out.push(`vertex ${v} position not finite`); break }
    if (!(Math.abs(l - 1) < 1e-3)) { out.push(`vertex ${v} normal length ${l}`); break }
    let s = 0
    for (let k = 0; k < 4; k++) {
      const w = mesh.skinWeight[v * 4 + k], j = mesh.skinIndex[v * 4 + k]
      if (w < 0 || (w > 0 && !(j >= 0 && j < joints))) { out.push(`vertex ${v} bad weight ${w} on joint ${j}`); break }
      s += w
    }
    if (Math.abs(s - 1) > 1e-4) { out.push(`vertex ${v} weights sum to ${s}`); break }
  }
  const tris = []
  for (const g of mesh.groups) if (g.slot === SLOT.flesh) for (let i = g.start; i < g.start + g.count; i += 3) {
    const a = mesh.index[i], b = mesh.index[i + 1], c = mesh.index[i + 2]
    if (mesh.part[a] < 0 && mesh.part[b] < 0 && mesh.part[c] < 0) tris.push(a, b, c)
  }
  // Weld repeats: tube seams and chart borders repeat a vertex with the same position and normal.
  // Two sides of a thin sheet may meet at a point, but they face opposite ways, so they stay apart.
  const key = new Map(), id = new Int32Array(n)
  const q = x => Math.round(x * 1e5), r = x => Math.round(x * 2)
  for (let v = 0; v < n; v++) { const k = `${q(P[v * 3])},${q(P[v * 3 + 1])},${q(P[v * 3 + 2])},${r(N[v * 3])},${r(N[v * 3 + 1])},${r(N[v * 3 + 2])}`; let i = key.get(k); if (i === undefined) key.set(k, i = key.size); id[v] = i }
  const edges = new Map()
  let open = 0, twisted = 0, inward = 0, volume = 0, faces = 0
  for (let t = 0; t < tris.length; t += 3) {
    const v = [id[tris[t]], id[tris[t + 1]], id[tris[t + 2]]]
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue
    faces++
    for (let e = 0; e < 3; e++) { const k = v[e] + ',' + v[(e + 1) % 3]; edges.set(k, (edges.get(k) ?? 0) + 1) }
    const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]].map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    let m = 0
    for (const i of [tris[t], tris[t + 1], tris[t + 2]]) m += f[0] * N[i * 3] + f[1] * N[i * 3 + 1] + f[2] * N[i * 3 + 2]
    if (m < 0) inward++
  }
  for (const [k, c] of edges) {
    const [a, b] = k.split(','), back = edges.get(b + ',' + a) ?? 0
    if (c > 1) twisted++
    else if (back !== 1) open++
  }
  // Charts: one pair of chains per triangle, u without a wrap, duplicates that match in place.
  if (mesh.chart) {
    let mixed = 0, wrapped = 0, blank = 0
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]]
      if (mesh.info[a * 4] !== mesh.info[b * 4] || mesh.info[a * 4] !== mesh.info[c * 4] || mesh.info[a * 4 + 1] !== mesh.info[b * 4 + 1] || mesh.info[a * 4 + 1] !== mesh.info[c * 4 + 1]) mixed++
      // A wrap spans about K. Round a pole a triangle may span up to two thirds of K.
      if (K) for (const k of [0, 2]) {
        const u = [a, b, c].map(i => mesh.chart[i * 4 + k]), span = Math.max(...u) - Math.min(...u)
        if (span > 0.7 * K[mesh.info[a * 4 + k / 2]]) wrapped++
      }
      if ([a, b, c].every(i => !mesh.chart[i * 4] && !mesh.chart[i * 4 + 1])) blank++
    }
    if (mixed) out.push(`${mixed} triangles mix chart pairs`)
    if (wrapped) out.push(`${wrapped} triangle charts wrap`)
    if (blank > tris.length / 3 * 0.01) out.push(`${blank} triangles without a chart`)
  }
  if (open) out.push(`${open} open edges`)
  if (twisted) out.push(`${twisted} edges used twice the same way`)
  if (faces && inward > faces * 0.005) out.push(`${inward} of ${faces} triangles face against their normals`)
  if (faces && !(volume > 0)) out.push(`flesh volume ${volume}`)
  return out
}
