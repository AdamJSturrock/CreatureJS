// A tiny software renderer for thumbnails: a lit, vertex-coloured specimen on a
// transparent ground. No three.js and no DOM, so it runs inside the build worker.

const norm3 = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l] }

/** Camera directions, from the subject towards the eye. */
export const VIEWS = {
  side: [1, 0.12, 0.08], quarter: [0.78, 0.34, 0.72], front: [0.12, 0.18, 1], top: [0.02, 1, 0.12],
  head: [0.62, 0.22, 0.9], low: [0.85, 0.05, 0.5]
}

/**
 * Render MeshData (position, normal, index) with per-vertex colour into RGBA bytes.
 * opts: view (name or direction), focus ({ min, max } box to frame, default the whole mesh),
 * mode 'color' | 'clay' | 'ink', supersample (default 2), pad (fraction of the frame left empty).
 * @returns {Uint8ClampedArray} w * h * 4 bytes, premultiplied by nothing, alpha 0 outside the body
 */
export function renderThumb(mesh, color, w, h, opts = {}) {
  const dir = norm3(...(Array.isArray(opts.view) ? opts.view : VIEWS[opts.view ?? 'side'] ?? VIEWS.side))
  const ss = opts.supersample ?? 2, W = w * ss, H = h * ss, pos = mesh.position, nrm = mesh.normal, n = mesh.count
  // Camera basis: right, up, forward (towards the eye)
  let rx = dir[2], rz = -dir[0]
  if (Math.hypot(rx, rz) < 1e-3) { rx = 1; rz = 0 }
  const rl = Math.hypot(rx, rz); rx /= rl; rz /= rl
  const ux = -dir[1] * rz, uy = dir[2] * rx - dir[0] * rz, uz = dir[1] * rx
  const ul = Math.hypot(ux, uy, uz), U = [ux / ul, uy / ul, uz / ul]
  const box = opts.focus ?? bounds(pos, n)
  // Project the focus box corners to find the frame.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < 8; i++) {
    const p = [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]
    const sx = p[0] * rx + p[2] * rz, sy = p[0] * U[0] + p[1] * U[1] + p[2] * U[2]
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy)
  }
  const pad = opts.pad ?? 0.08, span = Math.max((x1 - x0) / W, (y1 - y0) / H) * (1 + pad * 2)
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const sxA = new Float32Array(n), syA = new Float32Array(n), szA = new Float32Array(n), lit = new Float32Array(n * 3)
  const key = norm3(dir[0] * 0.3 + rx * -0.6, 0.75, dir[2] * 0.3 + rz * -0.6), mode = opts.mode ?? 'color'
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]
    sxA[v] = (x * rx + z * rz - cx) / span + W / 2
    syA[v] = H / 2 - (x * U[0] + y * U[1] + z * U[2] - cy) / span
    szA[v] = x * dir[0] + y * dir[1] + z * dir[2]
    const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2]
    const d = Math.max(0, nx * key[0] + ny * key[1] + nz * key[2]), facing = nx * dir[0] + ny * dir[1] + nz * dir[2]
    const rim = Math.max(0, 1 - Math.abs(facing)) ** 3 * 0.55, sky = 0.32 + 0.18 * ny
    const base = mode === 'clay' ? [0.52, 0.5, 0.47] : mode === 'ink' ? [0.9, 0.86, 0.78] : color ? [color[v * 3], color[v * 3 + 1], color[v * 3 + 2]] : [0.5, 0.5, 0.5]
    for (let k = 0; k < 3; k++) lit[v * 3 + k] = base[k] * (sky + d * 1.15) + rim * (k === 2 ? 0.9 : 0.75)
  }
  const depth = new Float32Array(W * H).fill(-Infinity), rgb = new Float32Array(W * H * 3), idx = mesh.index
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2]
    const ax = sxA[a], ay = syA[a], bx = sxA[b], by = syA[b], qx = sxA[c], qy = syA[c]
    const area = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax)
    if (!area || !Number.isFinite(area)) continue
    const minX = Math.max(0, Math.ceil(Math.min(ax, bx, qx) - 0.5)), maxX = Math.min(W - 1, Math.floor(Math.max(ax, bx, qx) - 0.5))
    const minY = Math.max(0, Math.ceil(Math.min(ay, by, qy) - 0.5)), maxY = Math.min(H - 1, Math.floor(Math.max(ay, by, qy) - 0.5))
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5
      const w0 = ((bx - px) * (qy - py) - (by - py) * (qx - px)) / area
      const w1 = ((qx - px) * (ay - py) - (qy - py) * (ax - px)) / area
      const w2 = 1 - w0 - w1
      if (w0 < 0 || w1 < 0 || w2 < 0) continue
      const z = w0 * szA[a] + w1 * szA[b] + w2 * szA[c], o = y * W + x
      if (z <= depth[o]) continue
      depth[o] = z
      for (let k = 0; k < 3; k++) rgb[o * 3 + k] = w0 * lit[a * 3 + k] + w1 * lit[b * 3 + k] + w2 * lit[c * 3 + k]
    }
  }
  const out = new Uint8ClampedArray(w * h * 4), toByte = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, cover = 0
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const o = (y * ss + j) * W + x * ss + i
      if (depth[o] === -Infinity) continue
      // Soft filmic shoulder so highlights do not clip to white.
      r += rgb[o * 3] / (1 + rgb[o * 3] * 0.35); g += rgb[o * 3 + 1] / (1 + rgb[o * 3 + 1] * 0.35); b += rgb[o * 3 + 2] / (1 + rgb[o * 3 + 2] * 0.35); cover++
    }
    const q = (y * w + x) * 4
    if (!cover) continue
    out[q] = toByte(r / cover); out[q + 1] = toByte(g / cover); out[q + 2] = toByte(b / cover); out[q + 3] = 255 * cover / (ss * ss)
  }
  return out
}

/** Axis-aligned bounds of a position array. */
export function bounds(pos, n = pos.length / 3) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) { const x = pos[v * 3 + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x }
  return { min, max }
}
