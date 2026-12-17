// Geometry as plain arrays, to cross from a worker, and the per-vertex chain and
// part channels the picker reads.

const isArray = v => ArrayBuffer.isView(v) && !(v instanceof DataView)

/** A JSON copy, typed arrays as plain arrays; null when it cannot be copied. */
export function plainOf(v) {
  if (v === undefined) return null
  try { return JSON.parse(JSON.stringify(v, (k, x) => isArray(x) ? Array.from(x) : x)) } catch { return null }
}

/** A BufferGeometry as plain arrays: attributes, interleaved buffers, index, groups and userData. */
export function packGeometry(g) {
  const inter = [], attrs = {}, transfer = new Set()
  for (const [name, a] of Object.entries(g.attributes)) {
    if (a.isInterleavedBufferAttribute) {
      let i = inter.findIndex(x => x.src === a.data)
      if (i < 0) { i = inter.push({ src: a.data, array: a.data.array, stride: a.data.stride }) - 1; transfer.add(a.data.array.buffer) }
      attrs[name] = { inter: i, itemSize: a.itemSize, offset: a.offset, normalized: a.normalized }
    } else { attrs[name] = { array: a.array, itemSize: a.itemSize, normalized: a.normalized }; transfer.add(a.array.buffer) }
  }
  const index = g.index?.array ?? null
  if (index) transfer.add(index.buffer)
  const userData = {}
  for (const [k, v] of Object.entries(g.userData ?? {})) userData[k] = isArray(v) ? v.slice() : plainOf(v)
  return { packed: { attrs, inter: inter.map(x => ({ array: x.array, stride: x.stride })), index, groups: g.groups.map(x => ({ ...x })), userData }, transfer: [...transfer] }
}

/**
 * Chain and part of each geometry vertex, from the mesh it was made from.
 * The runtime may split seams, so vertices are matched by position.
 */
export function pickChannels(mesh, geo) {
  const n = geo.attributes.position.count, info = new Float32Array(n * 4), part = new Int16Array(n).fill(-1)
  const key = (p, i) => `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`
  const same = mesh.count === n, at = same ? null : new Map()
  if (!same) for (let v = 0; v < mesh.count; v++) at.set(key(mesh.position, v), v)
  const gp = geo.attributes.position
  const P = gp.isInterleavedBufferAttribute ? Float32Array.from({ length: n * 3 }, (_, i) => [gp.getX, gp.getY, gp.getZ][i % 3].call(gp, Math.floor(i / 3))) : gp.array
  for (let v = 0; v < n; v++) {
    const o = same ? v : at.get(key(P, v)) ?? -1
    if (o < 0) continue
    for (let k = 0; k < 4; k++) info[v * 4 + k] = mesh.info[o * 4 + k]
    part[v] = mesh.part[o]
  }
  return { info, part }
}

