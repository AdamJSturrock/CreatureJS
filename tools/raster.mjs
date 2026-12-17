// A small software renderer, so anyone (and any agent) can look at a creature
// from node in a second, without a browser or a GPU.
import { deflateSync } from 'node:zlib'
import { writeFileSync, readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { norm, cross, dot, sub, clamp } from '../src/core/math.js'

export function png(path, w, h, rgb) {
  const crcT = new Int32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? -306674912 ^ (n >>> 1) : n >>> 1; return n })
  const chunk = (type, data) => {
    const b = Buffer.concat([Buffer.from(type), data]); let c = -1
    for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8)
    const len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeInt32BE(~c)
    return Buffer.concat([len, b, crc])
  }
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1)
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]))
}

/** Read an 8-bit, non-interlaced PNG (grey, RGB, grey+alpha or RGBA). Returns { width, height, rgb } with alpha dropped. */
export function readPng(path) {
  const b = readFileSync(path)
  let o = 8, w = 0, h = 0, type = 2
  const idat = []
  while (o < b.length) {
    const len = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len)
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || d[12]) throw new Error(`${path}: only 8-bit non-interlaced PNG`) }
    else if (t === 'IDAT') idat.push(d)
    else if (t === 'IEND') break
    o += 12 + len
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type]
  if (!ch) throw new Error(`${path}: palette PNG not supported`)
  const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, px = new Uint8Array(stride * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, up = y ? px[dst - stride + x] : 0, c = x >= ch && y ? px[dst - stride + x - ch] : 0
      let v = raw[src + x]
      if (f === 1) v += a
      else if (f === 2) v += up
      else if (f === 3) v += (a + up) >> 1
      else if (f === 4) { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c }
      px[dst + x] = v
    }
  }
  const rgb = new Uint8Array(w * h * 3)
  for (let i = 0; i < w * h; i++) for (let j = 0; j < 3; j++) rgb[i * 3 + j] = px[i * ch + (ch < 3 ? 0 : j)]
  return { width: w, height: h, rgb }
}

function fill(W, H, P, index, put) {
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3
    const ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1]
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (!area || !Number.isFinite(area)) continue
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5
      const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, w = 1 - u - v
      if (u < 0 || v < 0 || w < 0) continue
      put(y * W + x, u * P[a + 2] + v * P[b + 2] + w * P[c + 2], i, u, v, w, area)
    }
  }
}

/**
 * Render { position, normal, color, surface, index } from one direction.
 * view: { dir: from target towards the eye, target, height: world height shown, persp }
 * mode: 'color' | 'clay' | 'silhouette' | 'normal'
 */
export function render(mesh, view, W, H, mode = 'color') {
  const S = 2, w = W * S, h = H * S, n = mesh.position.length / 3
  const f = norm(view.dir), r = norm(cross(view.up ?? [0, 1, 0], f)), u = cross(f, r), k = h / view.height, D = view.dist ?? view.height * 2.6
  const project = (P, right, up, fwd, sc, ox, oy, persp) => {
    const out = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const p = sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], view.target), z = dot(p, fwd), q = persp ? D / (D - z) : 1
      out[i * 3] = ox + dot(p, right) * sc * q; out[i * 3 + 1] = oy - dot(p, up) * sc * q; out[i * 3 + 2] = persp ? z * q : z
    }
    return out
  }
  const P = project(mesh.position, r, u, f, k, w / 2, h / 2, true), img = new Float32Array(w * h * 3), zb = new Float32Array(w * h).fill(-1e9)
  const sun = norm(view.sun ?? [0.55, 0.9, 0.5]), M = 900, sr = norm(cross([0, 1, 0], sun)), su = cross(sun, sr), sk = M / (view.shadow ?? view.height * 2.2)
  const L = project(mesh.position, sr, su, sun, sk, M / 2, M / 2, false), sb = new Float32Array(M * M).fill(-1e9)
  fill(M, M, L, mesh.index, (o, z) => { if (z > sb[o]) sb[o] = z })
  const bias = view.height * 0.012
  const lit = (p, n = [0, 1, 0]) => {
    p = [p[0] + n[0] * bias, p[1] + n[1] * bias, p[2] + n[2] * bias]
    const q = sub(p, view.target), x = Math.floor(M / 2 + dot(q, sr) * sk), y = Math.floor(M / 2 - dot(q, su) * sk), z = dot(q, sun)
    let s = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; s += X < 0 || Y < 0 || X >= M || Y >= M || sb[Y * M + X] < z + bias ? 1 : 0 }
    return s / 9
  }
  const tone = x => { x *= 1.15; x = x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14); return clamp(x) ** (1 / 2.2) }
  // backdrop and ground
  const eye = [0, 1, 2].map(i => view.target[i] + f[i] * D), ground = view.ground
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 3, t = y / h
    if (mode === 'silhouette') { img[o] = img[o + 1] = img[o + 2] = 0.95; continue }
    let c = [0.26 - t * 0.06, 0.29 - t * 0.06, 0.33 - t * 0.06]
    if (ground !== undefined) {
      const d = [0, 1, 2].map(i => -f[i] * D + (r[i] * (x - w / 2) - u[i] * (y - h / 2)) / k)
      if (d[1] < -1e-6) {
        const s = (ground - eye[1]) / d[1]
        if (s > 0) { const p = [eye[0] + d[0] * s, ground, eye[2] + d[2] * s], fade = clamp(1.6 - s * 0.6) * clamp(-d[1] / D * 6); const g = 0.30 * (0.45 + 0.55 * lit(p)); c = c.map((v, i) => v + (g * [1, 0.97, 0.9][i] - v) * fade) }
      }
    }
    img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]
  }
  const A = mesh, N = A.normal, C = A.color, F = A.surface, PF = A.pattern, PC = A.patternColor, PG = A.patternGlow
  fill(w, h, P, mesh.index, (o, z, i, a, b, c, area) => {
    if (z <= zb[o]) return
    zb[o] = z
    const q = o * 3
    if (mode === 'silhouette') { img[q] = img[q + 1] = img[q + 2] = 0.02; return }
    const I = mesh.index, A0 = I[i], A1 = I[i + 1], A2 = I[i + 2], g = (arr, s, j) => a * arr[A0 * s + j] + b * arr[A1 * s + j] + c * arr[A2 * s + j]
    let nn = norm([g(N, 3, 0), g(N, 3, 1), g(N, 3, 2)])
    const back = dot(nn, f) < -0.15 && area > 0
    if (dot(nn, f) < 0 && mode !== 'normal') nn = back ? nn.map(v => -v) : nn
    if (mode === 'normal') { for (let j = 0; j < 3; j++) img[q + j] = nn[j] * 0.5 + 0.5; return }
    const p = [g(A.position, 3, 0), g(A.position, 3, 1), g(A.position, 3, 2)], nl = dot(nn, sun), sh = nl > -0.1 ? lit(p, nn) : 0
    const sky = 0.5 + 0.5 * nn[1], hv = norm([sun[0] + f[0], sun[1] + f[1], sun[2] + f[2]]), rough = F ? g(F, 4, 0) : 0.7
    const gloss = 2 / Math.max(0.0016, rough ** 4), sp = Math.max(0, dot(nn, hv)) ** gloss * Math.min(40, gloss * 0.04) * 0.12, fr = (1 - Math.max(0, dot(nn, f))) ** 4
    const key = Math.max(0, nl * 0.9 + 0.1) * sh * 2.3, glow = F ? g(F, 4, 1) : 0
    // The pattern field is sharpened per pixel, as the materials do: edge width from its screen-space slope.
    let mk = 0, pg = 0
    if (PF && mode === 'color') {
      const x0 = P[A0 * 3], y0 = P[A0 * 3 + 1], x1 = P[A1 * 3], y1 = P[A1 * 3 + 1], x2 = P[A2 * 3], y2 = P[A2 * 3 + 1]
      const f0 = PF[A0], f1 = PF[A1], f2 = PF[A2], det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0) || 1e-9
      const dx = ((f1 - f0) * (y2 - y0) - (f2 - f0) * (y1 - y0)) / det, dy = ((f2 - f0) * (x1 - x0) - (f1 - f0) * (x2 - x0)) / det
      const wdt = Math.abs(dx) + Math.abs(dy) + 1e-4, pf = a * f0 + b * f1 + c * f2, e = clamp((pf + wdt) / (2 * wdt))
      mk = (F ? g(F, 4, 3) : 1) * (1 - e * e * (3 - 2 * e))
      if (PG) pg = (a * PG[A0] + b * PG[A1] + c * PG[A2]) * mk
    }
    for (let j = 0; j < 3; j++) {
      let base = mode === 'clay' ? 0.42 : g(C, 3, j)
      if (mk > 0) base += (g(PC, 3, j) - base) * mk
      const amb = [0.62, 0.72, 0.86][j] * sky * 0.75 + [0.36, 0.30, 0.24][j] * (1 - sky) * 0.6
      img[q + j] = base * (key * [1, 0.95, 0.86][j] + amb) + sp * key * 0.5 + fr * (1 - rough * 0.8) * 0.3 * sky + base * (glow + pg) * 2.5
    }
  })
  const out = new Uint8Array(W * H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let j = 0; j < 3; j++) {
    let s = 0
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) { const v = img[((y * S + b) * w + x * S + a) * 3 + j]; s += mode === 'color' || mode === 'clay' ? tone(v) : v }
    out[(y * W + x) * 3 + j] = Math.round(s / (S * S) * 255)
  }
  return out
}

export const VIEWS = {
  side: [1, 0.08, 0], front: [0, 0.1, 1], back: [0, 0.25, -1], top: [0.001, 1, 0], quarter: [0.75, 0.32, 0.85], rear: [0.8, 0.4, -0.8], low: [0.6, -0.12, 0.9]
}

/** Draw several views of one mesh into a sheet. Each view is a name, or 'head' for a close-up. */
export function sheet(items, { tile = [480, 380], columns = 3 } = {}) {
  const rows = Math.ceil(items.length / columns), W = tile[0] * columns, H = tile[1] * rows, out = new Uint8Array(W * H * 3).fill(30)
  items.forEach(({ mesh, plan, view, mode }, n) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], P = mesh.position
    for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i] }
    const ext = sub(hi, lo), mid = lo.map((v, i) => (v + hi[i]) / 2), aspect = tile[0] / tile[1]
    const head = view.startsWith('head'), dir = VIEWS[head ? view.slice(5) || 'quarter' : view] ?? VIEWS.quarter
    const f = norm(dir), r = norm(cross([0, 1, 0], f)), u = cross(f, r)
    const across = Math.abs(r[0]) * ext[0] + Math.abs(r[2]) * ext[2] + Math.abs(r[1]) * ext[1], tall = Math.abs(u[0]) * ext[0] + Math.abs(u[1]) * ext[1] + Math.abs(u[2]) * ext[2]
    let target = mid, height = Math.max(tall, across / aspect) * 1.14, shadow = Math.max(...ext) * 1.9
    if (head) {
      const c = plan.chains.find(c => c.role === 'head') ?? plan.chains[0]
      const a = c.point(0), b = c.point(1), R = Math.max(c.radiusAt(0), c.radiusAt(0.5), c.radiusAt(1))
      target = a.map((v, i) => (v + b[i]) / 2); height = (Math.hypot(...sub(a, b)) + R * 2) * 1.35
    }
    const img = render(mesh, { dir, target, height, shadow, ground: plan?.grounded ? 0 : undefined }, tile[0], tile[1], mode)
    const ox = n % columns * tile[0], oy = Math.floor(n / columns) * tile[1]
    for (let y = 0; y < tile[1]; y++) out.set(img.subarray(y * tile[0] * 3, (y + 1) * tile[0] * 3), ((oy + y) * W + ox) * 3)
  })
  return { width: W, height: H, rgb: out }
}
