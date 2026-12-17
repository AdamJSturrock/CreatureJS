// The CPU side of the surface contract (docs/SURFACE.md) as the materials read it:
// body charts (from the mesh, or worked out from chainT when the mesh has none),
// relief layers and their masks, and the glow that spills on to nearby skin.
// No three.js here.

const TAU = Math.PI * 2

/** Largest extent of the body in metres: plan.bodyLength when the mesher gives it. */
export function bodyLength(plan) {
  if (plan.bodyLength > 0) return plan.bodyLength
  const b = plan.bounds
  return b ? Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : plan.size ?? 1
}

/**
 * Per chain: K (whole cells round the chain) and a table of distance along it over local circumference.
 * One chart unit is about 0.14 body lengths of skin on every chain.
 */
export function chartTables(plan, samples = 48) {
  const ref = 0.14 * bodyLength(plan)
  return plan.chains.map(c => {
    const circ = t => Math.PI * Math.max(1e-5, c.radiusAt(t)) * (c.widthAt(t) + c.heightAt(t))
    let big = 0
    const v = new Float32Array(samples + 1)
    let prev = c.point(0)
    for (let i = 0; i <= samples; i++) {
      const t = i / samples, p = c.point(t)
      big = Math.max(big, circ(t))
      if (i) v[i] = v[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) / circ((i - 0.5) / samples)
      prev = p
    }
    return { K: Math.max(1, Math.round(big / ref)), v, samples }
  })
}

const along = (tab, t) => {
  const x = Math.min(1, Math.max(0, t)) * tab.samples, i = Math.min(tab.samples - 1, Math.floor(x)), f = x - i
  return tab.v[i] + (tab.v[i + 1] - tab.v[i]) * f
}

/**
 * Chart coordinates [uA, vA, uB, vB] per vertex from chainT and info, for meshes that do not carry `chart`.
 * u runs round the chain towards the creature's left with its seam on the belly (theta = pi); v runs to the tip.
 * Parts get zeros.
 */
export function fallbackChart(plan, mesh) {
  const n = mesh.count, out = new Float32Array(n * 4), tabs = chartTables(plan), T = mesh.chainT, I = mesh.info
  for (let v = 0; v < n; v++) {
    if (mesh.part[v] >= 0) continue
    const a = I[v * 4] | 0, b = I[v * 4 + 1] | 0, ta = tabs[a], tb = tabs[b] ?? ta
    out[v * 4] = (T[v * 4 + 1] / TAU + 0.5) * ta.K
    out[v * 4 + 1] = along(ta, T[v * 4]) * ta.K
    if (I[v * 4 + 2] > 0) {
      out[v * 4 + 2] = (T[v * 4 + 3] / TAU + 0.5) * tb.K
      out[v * 4 + 3] = along(tb, T[v * 4 + 2]) * tb.K
    } else { out[v * 4 + 2] = out[v * 4]; out[v * 4 + 3] = out[v * 4 + 1] }
  }
  return out
}

/**
 * Make sure no triangle wraps round a chart seam: where a triangle's u spans more than half the chain,
 * its low corners are copied with u + K. K(vertex, column) gives K for chart column 0 (A) or 2 (B).
 * Every array in `arrays` ({ array, size }) gets the copies.
 * Returns { index, arrays, count } with new typed arrays where needed.
 */
export function splitSeams(chart, K, index, arrays, count) {
  const extra = new Map(), add = []
  const idx = Array.from(index)
  for (let i = 0; i < idx.length; i += 3) {
    for (const c of [0, 2]) {
      let lo = Infinity, hi = -Infinity
      for (let k = 0; k < 3; k++) { const u = chart[idx[i + k] * 4 + c]; lo = Math.min(lo, u); hi = Math.max(hi, u) }
      const span = K(idx[i], c), wrap = hi - lo > span * 0.5 && span > 0
      if (!wrap) continue
      for (let k = 0; k < 3; k++) {
        const v = idx[i + k], u = chart[v * 4 + c]
        if (u >= span * 0.5) continue
        const key = v * 4 + c
        let w = extra.get(key)
        if (w === undefined) { w = count + add.length; extra.set(key, w); add.push({ from: v, c, shift: span }) }
        idx[i + k] = w
      }
    }
  }
  if (!add.length) return { index, arrays, count, chart }
  const total = count + add.length
  const grow = (array, size) => { const a = new array.constructor(total * size); a.set(array.subarray(0, count * size)); for (let j = 0; j < add.length; j++) a.set(array.subarray(add[j].from * size, add[j].from * size + size), (count + j) * size); return a }
  const out = arrays.map(({ array, size }) => ({ array: grow(array, size), size }))
  const ch = grow(chart, 4)
  add.forEach((d, j) => { ch[(count + j) * 4 + d.c] += d.shift })
  const I = new (total > 65535 ? Uint32Array : index.constructor === Uint32Array ? Uint32Array : Uint16Array)(idx)
  return { index: I, arrays: out, count: total, chart: ch, copies: add.map(d => d.from) }
}

/**
 * Relief layers for the materials: paint's skin.reliefs when it gives them, else one layer from the covering.
 * Each: { map, repeat (whole tiles per chart unit), depth, mask (which relief channel fades it) }.
 * kindOf(name) maps a covering detail to a relief name; featuresOf(name) is how many features one tile holds.
 */
export function reliefLayers(painted, look, plan, kindOf, featuresOf = () => 12) {
  const given = painted?.reliefs
  if (Array.isArray(given) && given.length) return given.slice(0, 3).map(r => ({ map: r.map, repeat: Math.max(1, Math.round(r.repeat ?? 8)), depth: r.depth ?? 0.6, mask: r.mask ?? 0 }))
  const kind = kindOf(look.body.detail)
  if (!kind) return []
  const spacing = 1 / look.body.detailScale
  return [{ map: kind, repeat: Math.max(1, Math.round(0.14 * bodyLength(plan) / (spacing * featuresOf(kind)))), depth: look.body.detailStrength, mask: 0 }]
}

/** Relief masks and wetness per vertex, [mask0, mask1, mask2, wet]: paint's or the mesh's channel, else layer 0 everywhere on flesh. */
export function reliefChannel(painted, mesh, wet) {
  const given = painted?.relief ?? mesh.relief
  if (given && given.length === mesh.count * 4) return given
  const out = new Float32Array(mesh.count * 4)
  for (let v = 0; v < mesh.count; v++) if (mesh.part[v] < 0) { out[v * 4] = 1; out[v * 4 + 3] = wet }
  return out
}

/**
 * Glow that falls on skin near light organs, 0..1 per vertex. Glowing vertices are pooled in cells,
 * and every vertex sums the cells within reach with a soft falloff.
 */
export function glowSpill(plan, mesh, surface, pattern, patternGlow) {
  const n = mesh.count, out = new Float32Array(n), L = bodyLength(plan), h = 0.05 * L, reach = 0.16 * L
  const cells = new Map(), P = mesh.position
  for (let v = 0; v < n; v++) {
    const g = surface[v * 4 + 1] + (patternGlow && pattern[v] < 0 ? patternGlow[v] : 0)
    if (g <= 0.05) continue
    const key = `${Math.floor(P[v * 3] / h)},${Math.floor(P[v * 3 + 1] / h)},${Math.floor(P[v * 3 + 2] / h)}`
    const c = cells.get(key) ?? cells.set(key, { x: 0, y: 0, z: 0, w: 0 }).get(key)
    c.x += P[v * 3] * g; c.y += P[v * 3 + 1] * g; c.z += P[v * 3 + 2] * g; c.w += g
  }
  if (!cells.size) return out
  // Light cells bucketed by reach, so each vertex looks only at its 27 neighbouring buckets.
  const near = new Map(), key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791)
  for (const c of cells.values()) {
    const l = { x: c.x / c.w, y: c.y / c.w, z: c.z / c.w, w: Math.min(c.w, 40) / 40 }
    const k = key(Math.floor(l.x / reach), Math.floor(l.y / reach), Math.floor(l.z / reach))
    ;(near.get(k) ?? near.set(k, []).get(k)).push(l)
  }
  for (let v = 0; v < n; v++) {
    const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2], bx = Math.floor(px / reach), by = Math.floor(py / reach), bz = Math.floor(pz / reach)
    let s = 0
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const list = near.get(key(bx + i, by + j, bz + k))
      if (list) for (const c of list) {
        const d = Math.hypot(px - c.x, py - c.y, pz - c.z)
        if (d < reach) { const f = 1 - d / reach; s += c.w * f * f }
      }
    }
    out[v] = 1 - Math.exp(-s * 1.5)
  }
  return out
}

/** Part kinds whose uv is [around, along over circumference], so a relief can run round and along them. */
export const HORNLIKE = new Set(['horn', 'spike', 'spine', 'tusk', 'claw', 'tooth', 'nail'])

/**
 * Charts for hard parts shaped like horns: chart A and B = uv scaled to tiles of the hard relief,
 * and relief mask 0 set so the hard material reads them. Other parts are left alone.
 * tile: metres one tile of the hard relief spans.
 */
export function hardCharts(plan, mesh, chart, relief, tile) {
  if (!(tile > 0)) return
  for (let v = 0; v < mesh.count; v++) {
    const i = mesh.part[v]
    if (i < 0) continue
    const spec = plan.parts[i]
    if (!spec || !HORNLIKE.has(spec.kind)) continue
    const k = TAU * (spec.radius ?? 0.02) * plan.unit / tile
    chart[v * 4] = chart[v * 4 + 2] = mesh.uv[v * 2] * k
    chart[v * 4 + 1] = chart[v * 4 + 3] = mesh.uv[v * 2 + 1] * k
    relief[v * 4] = 1
  }
}
