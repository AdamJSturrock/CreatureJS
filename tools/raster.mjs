// A software renderer, so anyone can look at a creature from node in a second or two, without a
// browser or a GPU. It shades the surface description the materials use (docs/SURFACE.md): relief
// maps sampled per pixel in the body charts, pattern edges broken up per pixel, GGX highlights from
// per-pixel roughness, baked and screen-space occlusion, soft shadows, light through thin skin and
// membranes, see-through gel and glow with bloom. The studio matches the concept paintings: a warm
// key from the upper left, a cool rim from behind, and a neutral grey backdrop and floor.
import { deflateSync, inflateSync } from 'node:zlib'
import { writeFileSync, readFileSync } from 'node:fs'
import { norm, cross, sub } from '../src/core/math.js'

// The maps are optional: without them the preview falls back to plain vertex shading.
let T = {}
try { T = await import('../src/skin/textures.js') } catch { T = {} }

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

// Scan-convert triangles [from, to) of index. put(pixel, depth, triangle offset, a, b, c, area).
function fill(W, H, P, index, put, from = 0, to = index.length) {
  for (let i = from; i < to; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3
    const ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1]
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (!area || !Number.isFinite(area)) continue
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
    const az = P[a + 2], bz = P[b + 2], cz = P[c + 2], ia = 1 / area
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5
        const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * ia, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * ia, w = 1 - u - v
        if (u < 0 || v < 0 || w < 0) continue
        put(y * W + x, u * az + v * bz + w * cz, i, u, v, w, area)
      }
    }
  }
}

// ---- maps -------------------------------------------------------------------------------------

// Box-filtered pyramid of an RGBA8 map, as floats 0..1.
function pyramid(bytes, n) {
  let d = new Float32Array(n * n * 4)
  for (let i = 0; i < d.length; i++) d[i] = bytes[i] / 255
  const out = [{ n, d }]
  while (n > 4) {
    const m = n >> 1, e = new Float32Array(m * m * 4), row = n * 4
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 4; c++) {
      const a = (2 * y * n + 2 * x) * 4 + c
      e[(y * m + x) * 4 + c] = (d[a] + d[a + 4] + d[a + row] + d[a + row + 4]) * 0.25
    }
    out.push({ n: m, d: e }); d = e; n = m
  }
  return out
}
const LEVELS = new Map()
function mapLevels(name) {
  if (LEVELS.has(name)) return LEVELS.get(name)
  let v = null
  try {
    if (name === 'breakup' && T.breakupMap) { const m = T.breakupMap(); v = { size: m.size, normal: pyramid(m.data, m.size) } }
    else if (T.reliefMap && T.RELIEFS?.includes(name)) { const m = T.reliefMap(name, { size: 256 }); v = { size: m.size, features: m.features, normal: pyramid(m.normal, m.size), extra: pyramid(m.extra, m.size) } }
  } catch { v = null }
  LEVELS.set(name, v)
  return v
}
// Bilinear, wrapped, at a mip level.
function sample(levels, lod, u, v, out) {
  const L = levels[Math.min(levels.length - 1, Math.max(0, Math.round(lod)))], n = L.n, d = L.d, m = n - 1
  const x = u * n - 0.5, y = v * n - 0.5, fx0 = Math.floor(x), fy0 = Math.floor(y), fx = x - fx0, fy = y - fy0
  const x0 = fx0 & m, x1 = (fx0 + 1) & m, y0 = (fy0 & m) * n, y1 = ((fy0 + 1) & m) * n
  const a = (y0 + x0) * 4, b = (y0 + x1) * 4, c = (y1 + x0) * 4, e = (y1 + x1) * 4
  for (let k = 0; k < 4; k++) { const t = d[a + k] + (d[b + k] - d[a + k]) * fx, s = d[c + k] + (d[e + k] - d[c + k]) * fx; out[k] = t + (s - t) * fy }
}

// ---- studio -----------------------------------------------------------------------------------

/** Backdrop and floor grey of the concept paintings, display values. */
export const BACKDROP = [0.392, 0.388, 0.384]
const KEY_SIZE = 0.11, FILL = [0.2, 0.2, 0.21], KEY = [3.0, 2.72, 2.35], RIM = [0.8, 1.0, 1.4], SKY = [0.44, 0.47, 0.53], BOUNCE = [0.22, 0.2, 0.18]
const SLOT = { flesh: 0, hard: 1, membrane: 2, eye: 3, gel: 4, strand: 5 }

// Gentle filmic curve: extended Reinhard with a white point at 4, a little S, then sRGB.
const srgb = x => x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055
function tone(x) {
  if (!(x > 0)) return 0
  let y = x * (1 + x / 16) / (1 + x)
  y = Math.min(1, y)
  y += (y * y * (3 - 2 * y) - y) * 0.18
  return srgb(y)
}
const TONE = new Float32Array(4097)
for (let i = 0; i <= 4096; i++) TONE[i] = tone(i / 256)
const toneFast = x => { if (!(x > 0)) return 0; const t = x * 256; if (t >= 4096) return TONE[4096]; const i = t | 0; return TONE[i] + (TONE[i + 1] - TONE[i]) * (t - i) }
function untone(v) { let lo = 0, hi = 8; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (tone(m) < v) lo = m; else hi = m } return (lo + hi) / 2 }
const BG = BACKDROP.map(untone)

const POISSON = new Float32Array([-0.94, -0.4, 0.95, -0.77, -0.09, -0.93, 0.34, 0.29, -0.92, 0.46, -0.38, 0.28, 0.98, 0.17, 0.44, -0.6, -0.44, -0.47, 0.05, 0.92, 0.53, 0.86, -0.6, 0.91, 0.1, -0.31, -0.15, 0.48, 0.71, -0.21, -0.73, -0.08])

// Depth map from a light. Larger z is nearer the light.
function shadowMap(pos, index, dir, target, extent, res) {
  const helper = Math.abs(dir[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], sr = norm(cross(helper, dir)), su = cross(dir, sr), sk = res / extent
  const n = pos.length / 3, L = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3] - target[0], y = pos[i * 3 + 1] - target[1], z = pos[i * 3 + 2] - target[2]
    L[i * 3] = res / 2 + (x * sr[0] + y * sr[1] + z * sr[2]) * sk; L[i * 3 + 1] = res / 2 - (x * su[0] + y * su[1] + z * su[2]) * sk; L[i * 3 + 2] = x * dir[0] + y * dir[1] + z * dir[2]
  }
  const sb = new Float32Array(res * res).fill(-1e9)
  fill(res, res, L, index, (o, z) => { if (z > sb[o]) sb[o] = z })
  return { sb, res, sr, su, sk, dir, target }
}
// Share of light reaching p (world), percentage-closer over a disc of `rad` texels.
function lit(m, px, py, pz, rad, bias, taps = 16) {
  const x = px - m.target[0], y = py - m.target[1], z = pz - m.target[2], res = m.res
  const cx = res / 2 + (x * m.sr[0] + y * m.sr[1] + z * m.sr[2]) * m.sk, cy = res / 2 - (x * m.su[0] + y * m.su[1] + z * m.su[2]) * m.sk
  const d = x * m.dir[0] + y * m.dir[1] + z * m.dir[2] + bias
  let s = 0
  for (let i = 0; i < taps; i++) {
    const X = (cx + POISSON[i * 2] * rad) | 0, Y = (cy + POISSON[i * 2 + 1] * rad) | 0
    s += X < 0 || Y < 0 || X >= res || Y >= res || m.sb[Y * res + X] < d ? 1 : 0
  }
  return s / taps
}

// Shadows on the floor as soft maps on the ground plane: the body projected along the key light,
// and a contact shadow from what sits close above the ground. Blurred once, read with one lookup.
function floorMaps(pos, index, key, target, ground, extent, size) {
  const res = 256, half = extent / 2, sk = res / extent, n = pos.length / 3, L = new Float32Array(n * 3), C = new Float32Array(n * 3)
  const ky = Math.max(0.2, key[1]), reach = size * 0.12
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1] - ground, z = pos[i * 3 + 2], t = y / ky
    L[i * 3] = (x - key[0] * t - target[0] + half) * sk; L[i * 3 + 1] = (z - key[2] * t - target[2] + half) * sk; L[i * 3 + 2] = 1
    C[i * 3] = (x - target[0] + half) * sk; C[i * 3 + 1] = (z - target[2] + half) * sk; C[i * 3 + 2] = Math.max(0, 1 - y / reach)
  }
  const ks = new Float32Array(res * res), cs = new Float32Array(res * res)
  fill(res, res, L, index, o => { ks[o] = 1 })
  fill(res, res, C, index, (o, z) => { if (z > cs[o]) cs[o] = z })
  const blur1 = (m, sigma) => blur(m, res, res, sigma, 1)
  return { key: blur1(ks, res * 0.006), contact: blur1(cs, res * 0.03), res, sk, half, target }
}
// Floor shadow at a ground point: 1 - (1 - 0.36 key) (1 - 0.5 contact).
function floorAt(F, gx, gz) {
  const x = (gx - F.target[0] + F.half) * F.sk, y = (gz - F.target[2] + F.half) * F.sk
  if (x < 0 || y < 0 || x >= F.res - 1 || y >= F.res - 1) return 0
  const i = (y | 0) * F.res + (x | 0), fx = x - (x | 0), fy = y - (y | 0)
  const bl = m => (m[i] * (1 - fx) + m[i + 1] * fx) * (1 - fy) + (m[i + F.res] * (1 - fx) + m[i + F.res + 1] * fx) * fy
  return 1 - (1 - 0.36 * bl(F.key)) * (1 - 0.5 * bl(F.contact))
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// GGX: normal distribution times visibility times Fresnel, times n.l.
function ggx(nl, nv, nh, vh, rough, f0) {
  const a = Math.max(0.002, rough * rough), a2 = a * a, dd = nh * nh * (a2 - 1) + 1, D = a2 / (Math.PI * dd * dd)
  const k = a * 0.5, vis = 0.25 / ((nl * (1 - k) + k) * (nv * (1 - k) + k)), F = f0 + (1 - f0) * (1 - vh) ** 5
  return Math.min(40, D * vis * F * nl)
}

/**
 * Render a painted mesh { position, normal, color, surface, index, ... } from one direction.
 * view: { dir: from target towards the eye, target, height: world height shown, dist: eye distance
 *         (default 2.6 heights), up, ground: floor height or undefined, shadow: extent the shadow map covers,
 *         sun: a fixed world key direction (default: upper left of the picture) }
 * mode: 'color' | 'clay' | 'silhouette' | 'normal' | 'albedo' (the paint alone, unlit)
 * Returns RGB bytes.
 */
export function render(mesh, view, W, H, mode = 'color') {
  const S = 2, w = W * S, h = H * S, N = w * h, n = mesh.position.length / 3, POS = mesh.position, index = mesh.index
  // an up parallel to the view (looking straight down) would leave no frame: take another
  const f = norm(view.dir), up0 = view.up ?? [0, 1, 0], par = Math.abs(f[0] * up0[0] + f[1] * up0[1] + f[2] * up0[2]) / (Math.hypot(...up0) || 1) > 0.999
  const r = norm(cross(par ? (Math.abs(f[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]) : up0, f)), u = cross(f, r), k = h / view.height, D = view.dist ?? view.height * 2.6, tg = view.target
  const P = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const x = POS[i * 3] - tg[0], y = POS[i * 3 + 1] - tg[1], z = POS[i * 3 + 2] - tg[2]
    const d = x * f[0] + y * f[1] + z * f[2], q = D / Math.max(D * 0.05, D - d)
    P[i * 3] = w / 2 + (x * r[0] + y * r[1] + z * r[2]) * k * q; P[i * 3 + 1] = h / 2 - (x * u[0] + y * u[1] + z * u[2]) * k * q; P[i * 3 + 2] = d
  }
  // Triangles by slot: opaque first, gel after.
  const ntri = index.length / 3, slotOf = new Uint8Array(ntri)
  for (const g of mesh.groups ?? []) slotOf.fill(g.slot, g.start / 3, (g.start + g.count) / 3)
  const gelTris = []
  for (let t = 0; t < ntri; t++) if (slotOf[t] === SLOT.gel && mode !== 'silhouette') gelTris.push(t)
  // G-buffer: nearest opaque triangle and its barycentrics
  const tri = new Int32Array(N).fill(-1), BA = new Float32Array(N), BB = new Float32Array(N), zb = new Float32Array(N).fill(-1e9)
  fill(w, h, P, index, (o, z, i, a, b) => {
    if (z <= zb[o] || (slotOf[i / 3] === SLOT.gel && mode !== 'silhouette')) return
    zb[o] = z; tri[o] = i; BA[o] = a; BB[o] = b
  })
  const out = new Uint8Array(W * H * 3)
  if (mode === 'silhouette') {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0
      for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) s += tri[(y * S + b) * w + x * S + a] >= 0 ? 0.02 : 0.95
      out.fill(Math.round(s / (S * S) * 255), (y * W + x) * 3, (y * W + x) * 3 + 3)
    }
    return out
  }
  const clay = mode === 'clay', NRM = mesh.normal, C = mesh.color, F = mesh.surface, FLD = mesh.field, RL = mesh.relief, CH = mesh.chart, INFO = mesh.info
  const PF = clay ? null : mesh.pattern, PC = mesh.patternColor, PG = mesh.patternGlow, mat = mesh.material ?? {}
  // eye position, lights in world space
  const eye = [tg[0] + f[0] * D, tg[1] + f[1] * D, tg[2] + f[2] * D]
  const key = norm(view.sun ?? [-0.5 * r[0] + 1.0 * u[0] + 0.55 * f[0], -0.5 * r[1] + 1.0 * u[1] + 0.55 * f[1], -0.5 * r[2] + 1.0 * u[2] + 0.55 * f[2]])
  const rim = norm([0.7 * r[0] + 0.3 * u[0] - 0.75 * f[0], 0.7 * r[1] + 0.3 * u[1] - 0.75 * f[1], 0.7 * r[2] + 0.3 * u[2] - 0.75 * f[2]])
  // a soft fill from beside the camera, slightly above: little light, but the catchlight in an eye shaded by its brow
  const fillL = norm([f[0] + 0.12 * r[0] + 0.3 * u[0], f[1] + 0.12 * r[1] + 0.3 * u[1], f[2] + 0.12 * r[2] + 0.3 * u[2]])
  const ext = view.shadow ?? view.height * 2.2, SM = shadowMap(POS, index, key, tg, ext, 1024), texel = ext / 1024
  const ground = view.ground, FM = ground !== undefined ? floorMaps(POS, index, key, tg, ground, ext * 1.4, view.size ?? ext / 1.9) : null

  // ---- surface description (docs/SURFACE.md), when the skin provides it ----
  const layers = [], charted = !clay || true
  if (CH && RL && charted) for (const l of mesh.reliefs ?? mat.reliefs ?? []) {
    const lv = mapLevels(l.map)
    if (lv && l.depth > 0) layers.push({ lv, rep: l.repeat ?? 1, depth: l.depth, mask: l.mask ?? layers.length })
  }
  const pm = !clay && CH && mesh.patternMap ? mesh.patternMap : null, brk = pm ? mapLevels(pm.map ?? 'breakup') : null
  const hr = mesh.hardRelief, hlv = hr ? mapLevels(hr.map) : null, hscale = hlv ? 1 / (hr.size * (hlv.features ?? 8)) : 0
  const glowColor = mat.glow ?? null, wrapFlesh = mat.covering === 'fur' ? 0.45 : 0.25, transl = mat.translucency ?? 0.15, sheen = clay ? 0 : mat.sheen ?? 0
  const inner = mesh.palette?.linear?.inner ?? [0.55, 0.12, 0.1]

  // Per-triangle: chart frames, chart footprint per final pixel, pattern edge width.
  const TD = new Float32Array(ntri * 16), done = new Uint8Array(ntri)
  const triData = t => {
    const o = t * 16
    if (done[t]) return o
    done[t] = 1
    const i0 = index[t * 3], i1 = index[t * 3 + 1], i2 = index[t * 3 + 2]
    const x0 = P[i0 * 3], y0 = P[i0 * 3 + 1], x1 = P[i1 * 3], y1 = P[i1 * 3 + 1], x2 = P[i2 * 3], y2 = P[i2 * 3 + 1]
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0) || 1e-9
    const grad = (f0, f1, f2) => [((f1 - f0) * (y2 - y0) - (f2 - f0) * (y1 - y0)) / det, ((f2 - f0) * (x1 - x0) - (f1 - f0) * (x2 - x0)) / det]
    if (PF) { const g = grad(PF[i0], PF[i1], PF[i2]); TD[o + 14] = Math.abs(g[0]) + Math.abs(g[1]) + 1e-4 }
    if (CH) {
      const e1 = [POS[i1 * 3] - POS[i0 * 3], POS[i1 * 3 + 1] - POS[i0 * 3 + 1], POS[i1 * 3 + 2] - POS[i0 * 3 + 2]]
      const e2 = [POS[i2 * 3] - POS[i0 * 3], POS[i2 * 3 + 1] - POS[i0 * 3 + 1], POS[i2 * 3 + 2] - POS[i0 * 3 + 2]]
      for (let c = 0; c < 2; c++) {
        const u0 = CH[i0 * 4 + c * 2], v0 = CH[i0 * 4 + c * 2 + 1], du1 = CH[i1 * 4 + c * 2] - u0, dv1 = CH[i1 * 4 + c * 2 + 1] - v0, du2 = CH[i2 * 4 + c * 2] - u0, dv2 = CH[i2 * 4 + c * 2 + 1] - v0
        const dd = du1 * dv2 - du2 * dv1
        if (Math.abs(dd) < 1e-12) { TD[o + 15] = 1; continue }
        const Tx = (e1[0] * dv2 - e2[0] * dv1) / dd, Ty = (e1[1] * dv2 - e2[1] * dv1) / dd, Tz = (e1[2] * dv2 - e2[2] * dv1) / dd
        const Bx = (e2[0] * du1 - e1[0] * du2) / dd, By = (e2[1] * du1 - e1[1] * du2) / dd, Bz = (e2[2] * du1 - e1[2] * du2) / dd
        // like the shader's cotangent frame: scaled together, so a stretched chart keeps its slant
        const im = 1 / Math.sqrt(Math.max(Tx * Tx + Ty * Ty + Tz * Tz, Bx * Bx + By * By + Bz * Bz, 1e-24)), b = o + c * 6
        TD[b] = Tx * im; TD[b + 1] = Ty * im; TD[b + 2] = Tz * im; TD[b + 3] = Bx * im; TD[b + 4] = By * im; TD[b + 5] = Bz * im
        const gu = grad(u0, u0 + du1, u0 + du2), gv = grad(v0, v0 + dv1, v0 + dv2)
        TD[o + 12 + c] = Math.hypot(Math.abs(gu[0]) + Math.abs(gu[1]), Math.abs(gv[0]) + Math.abs(gv[1])) * S
      }
    }
    return o
  }

  // ---- geometry pass: normals and view-space positions for occlusion ----
  const NB = new Float32Array(N * 3), PB = new Float32Array(N * 3)
  for (let o = 0; o < N; o++) {
    const t = tri[o]
    if (t < 0) continue
    const a = BA[o], b = BB[o], c = 1 - a - b, i0 = index[t] * 3, i1 = index[t + 1] * 3, i2 = index[t + 2] * 3
    let nx = a * NRM[i0] + b * NRM[i1] + c * NRM[i2], ny = a * NRM[i0 + 1] + b * NRM[i1 + 1] + c * NRM[i2 + 1], nz = a * NRM[i0 + 2] + b * NRM[i1 + 2] + c * NRM[i2 + 2]
    const px = a * POS[i0] + b * POS[i1] + c * POS[i2], py = a * POS[i0 + 1] + b * POS[i1 + 1] + c * POS[i2 + 1], pz = a * POS[i0 + 2] + b * POS[i1 + 2] + c * POS[i2 + 2]
    let l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
    nx *= l; ny *= l; nz *= l
    const vx = eye[0] - px, vy = eye[1] - py, vz = eye[2] - pz
    if (nx * vx + ny * vy + nz * vz < 0) { nx = -nx; ny = -ny; nz = -nz }
    NB[o * 3] = nx; NB[o * 3 + 1] = ny; NB[o * 3 + 2] = nz
    PB[o * 3] = px; PB[o * 3 + 1] = py; PB[o * 3 + 2] = pz
  }
  // ---- screen-space occlusion: points above the tangent plane within R darken ----
  const AO = new Float32Array(N).fill(1), R = view.height * 0.045, Rp = R * k, OFF = new Int16Array(16 * 8 * 2)
  for (let p = 0; p < 16; p++) for (let j = 0; j < 8; j++) {
    const ang = p * 0.3927 + j * 0.785, rad = Rp * (0.15 + 0.85 * ((j * 5 % 8) + 0.5) / 8)
    OFF[(p * 8 + j) * 2] = Math.round(Math.cos(ang) * rad); OFF[(p * 8 + j) * 2 + 1] = Math.round(Math.sin(ang) * rad)
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x
    if (tri[o] < 0) continue
    const nx = NB[o * 3], ny = NB[o * 3 + 1], nz = NB[o * 3 + 2], px = PB[o * 3], py = PB[o * 3 + 1], pz = PB[o * 3 + 2]
    const rot = ((x & 3) * 4 + (y & 3)) * 16
    let occ = 0
    for (let j = 0; j < 8; j++) {
      const sx = x + OFF[rot + j * 2], sy = y + OFF[rot + j * 2 + 1]
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue
      const s = sy * w + sx
      if (tri[s] < 0) continue
      const dx = PB[s * 3] - px, dy = PB[s * 3 + 1] - py, dz = PB[s * 3 + 2] - pz, d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (d < 1e-6 || d > 2 * R) continue
      occ += Math.max(0, (dx * nx + dy * ny + dz * nz) / d - 0.12) * (1 - d / (2 * R))
    }
    AO[o] = Math.max(0, 1 - occ / 8 * 1.7)
  }
  { // light 3x3 blur among body pixels
    const A2 = AO.slice()
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const o = y * w + x
      if (tri[o] < 0) continue
      let s = 0, c = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = o + j * w + i; if (tri[q] >= 0) { s += A2[q]; c++ } }
      AO[o] = s / c
    }
  }

  const HDR = new Float32Array(N * 3), EM = new Float32Array(N * 3)
  // ---- backdrop and floor, per final pixel ----
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    let any = false
    for (let b = 0; b < S && !any; b++) for (let a = 0; a < S; a++) if (tri[(Y * S + b) * w + X * S + a] < 0) { any = true; break }
    if (!any) continue
    const x = X * S + S / 2, y = Y * S + S / 2, v = 0.985 + 0.03 * y / h
    let shade = 1
    if (ground !== undefined && mode !== 'normal') {
      const dx = -f[0] * D + (r[0] * (x - w / 2) - u[0] * (y - h / 2)) / k, dy = -f[1] * D + (r[1] * (x - w / 2) - u[1] * (y - h / 2)) / k, dz = -f[2] * D + (r[2] * (x - w / 2) - u[2] * (y - h / 2)) / k
      if (dy < -1e-6) {
        const s = (ground - eye[1]) / dy
        if (s > 0) {
          const gx = eye[0] + dx * s, gz = eye[2] + dz * s, fade = smooth(0, 1, 1.8 - s * 0.6)
          if (fade > 0) {
            shade = 1 - fade * floorAt(FM, gx, gz)
          }
        }
      }
    }
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) {
      const o = (Y * S + b) * w + X * S + a
      if (tri[o] >= 0) continue
      for (let j = 0; j < 3; j++) HDR[o * 3 + j] = mode === 'normal' ? 0.5 : BG[j] * v * shade
    }
  }

  // ---- shading ----
  const sN = new Float32Array(4), sE = new Float32Array(4), sN2 = new Float32Array(4), sE2 = new Float32Array(4)
  let a = 0, b = 0, c = 0, j0 = 0, j1 = 0, j2 = 0, q0 = 0, q1 = 0, q2 = 0
  const g3 = (A, j) => a * A[j0 + j] + b * A[j1 + j] + c * A[j2 + j], g4 = (A, j) => a * A[q0 + j] + b * A[q1 + j] + c * A[q2 + j]
  const col = new Float32Array(3)
  const shadePixel = (o, t, ba, bb, gel, wscale = 1) => {
    a = ba; b = bb; c = 1 - a - b
    const i0 = index[t], i1 = index[t + 1], i2 = index[t + 2], slot = slotOf[t / 3], td = triData(t / 3)
    j0 = i0 * 3; j1 = i1 * 3; j2 = i2 * 3; q0 = i0 * 4; q1 = i1 * 4; q2 = i2 * 4
    let nx, ny, nz, px, py, pz
    if (gel) {
      nx = g3(NRM, 0); ny = g3(NRM, 1); nz = g3(NRM, 2); px = g3(POS, 0); py = g3(POS, 1); pz = g3(POS, 2)
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= l; ny *= l; nz *= l
      if (nx * (eye[0] - px) + ny * (eye[1] - py) + nz * (eye[2] - pz) < 0) { nx = -nx; ny = -ny; nz = -nz }
    } else { nx = NB[o * 3]; ny = NB[o * 3 + 1]; nz = NB[o * 3 + 2]; px = PB[o * 3]; py = PB[o * 3 + 1]; pz = PB[o * 3 + 2] }
    let vx = eye[0] - px, vy = eye[1] - py, vz = eye[2] - pz
    const vl = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz); vx *= vl; vy *= vl; vz *= vl
    let rough = F ? g4(F, 0) : 0.7, glow = F && !clay ? g4(F, 1) : 0, detail = F ? g4(F, 2) : 0.5, pmask = F ? g4(F, 3) : 1
    const ao = FLD ? g4(FLD, 0) : 1, thick = FLD ? g4(FLD, 2) : 0.5, wet = RL && !clay ? g4(RL, 3) : 0, share = INFO ? g4(INFO, 2) : 0
    let dnx = 0, dny = 0, dnz = 0, shade = 1, tint = 1, droug = 0, trans = 0, fine = 0
    // relief layers in the two charts
    if (layers.length && slot !== SLOT.hard && slot !== SLOT.eye && TD[td + 15] === 0) {
      const ua = g4(CH, 0), va = g4(CH, 1), ub = g4(CH, 2), vb = g4(CH, 3)
      for (const L of layers) {
        const amt = L.depth * g4(RL, L.mask)
        if (amt < 0.002) continue
        const sz = L.lv.size, fpa = TD[td + 12] * L.rep * sz, fpb = TD[td + 13] * L.rep * sz, fp = Math.max(fpa, fpb), keep = 1 - smooth(1, 4, fp)
        if (share < 0.995) { const lod = Math.log2(Math.max(1, fpa / S)); sample(L.lv.normal, lod, ua * L.rep, va * L.rep, sN); sample(L.lv.extra, lod, ua * L.rep, va * L.rep, sE) }
        if (share > 0.005) { const lod = Math.log2(Math.max(1, fpb / S)); sample(L.lv.normal, lod, ub * L.rep, vb * L.rep, sN2); sample(L.lv.extra, lod, ub * L.rep, vb * L.rep, sE2) }
        if (share <= 0.005) { sN2.set(sN); sE2.set(sE) } else if (share >= 0.995) { sN.set(sN2); sE.set(sE2) }
        const ka = (1 - share) * amt * keep, kb = share * amt * keep, tax = sN[0] * 2 - 1, tay = sN[1] * 2 - 1, tbx = sN2[0] * 2 - 1, tby = sN2[1] * 2 - 1
        dnx += (tax * TD[td] + tay * TD[td + 3]) * ka + (tbx * TD[td + 6] + tby * TD[td + 9]) * kb
        dny += (tax * TD[td + 1] + tay * TD[td + 4]) * ka + (tbx * TD[td + 7] + tby * TD[td + 10]) * kb
        dnz += (tax * TD[td + 2] + tay * TD[td + 5]) * ka + (tbx * TD[td + 8] + tby * TD[td + 11]) * kb
        const cav = sN[3] + (sN2[3] - sN[3]) * share, er = sE[0] + (sE2[0] - sE[0]) * share, eg = sE[1] + (sE2[1] - sE[1]) * share, ea = sE[3] + (sE2[3] - sE[3]) * share
        shade *= 1 + (0.3 + 0.7 * cav - 1) * amt
        tint *= 1 + (eg - 0.5) * 0.6 * amt
        droug += (er - 0.5) * 0.5 * amt + amt * (1 - keep) * 0.2
        trans += ea * amt; fine += amt * keep
      }
    }
    // hard parts carry no chart: their relief is projected from three sides
    if (hlv && slot === SLOT.hard && detail > 0.01) {
      const amt = hr.depth * detail, wpp = (D - (px - tg[0]) * f[0] - (py - tg[1]) * f[1] - (pz - tg[2]) * f[2]) / (D * k), fp = hscale * hlv.size * wpp * S, keep = 1 - smooth(1, 4, fp), lod = Math.log2(Math.max(1, fp / S))
      let ax = nx * nx * nx * nx, ay = ny * ny * ny * ny, az = nz * nz * nz * nz
      const sw = 1 / (ax + ay + az); ax *= sw; ay *= sw; az *= sw
      let cav = 0
      const k2 = amt * keep
      if (ax > 0.02) { sample(hlv.normal, lod, py * hscale, pz * hscale, sN); dny += (sN[0] * 2 - 1) * ax * k2; dnz += (sN[1] * 2 - 1) * ax * k2; cav += sN[3] * ax }
      if (ay > 0.02) { sample(hlv.normal, lod, px * hscale, pz * hscale, sN); dnx += (sN[0] * 2 - 1) * ay * k2; dnz += (sN[1] * 2 - 1) * ay * k2; cav += sN[3] * ay }
      if (az > 0.02) { sample(hlv.normal, lod, px * hscale, py * hscale, sN); dnx += (sN[0] * 2 - 1) * az * k2; dny += (sN[1] * 2 - 1) * az * k2; cav += sN[3] * az }
      cav += (ax <= 0.02 ? ax : 0) + (ay <= 0.02 ? ay : 0) + (az <= 0.02 ? az : 0)
      shade *= 1 + (0.45 + 0.55 * cav - 1) * amt * 0.8
      droug += amt * (1 - keep) * 0.1
    }
    if (dnx || dny || dnz) {
      nx += dnx; ny += dny; nz += dnz
      const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= l; ny *= l; nz *= l
      const nv = nx * vx + ny * vy + nz * vz
      if (nv < 0.02) { nx += vx * (0.02 - nv); ny += vy * (0.02 - nv); nz += vz * (0.02 - nv); const m = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= m; ny *= m; nz *= m }
    }
    if (mode === 'normal') { HDR[o * 3] = nx * 0.5 + 0.5; HDR[o * 3 + 1] = ny * 0.5 + 0.5; HDR[o * 3 + 2] = nz * 0.5 + 0.5; return }
    // colour: vertex colour, then the pattern with its broken-up edge, then relief value and cavity, then wetness
    let cr, cg, cb, mk = 0
    if (clay) { cr = cg = cb = 0.2 }
    else {
      cr = g3(C, 0); cg = g3(C, 1); cb = g3(C, 2)
      if (PF && PC) {
        let pf = a * PF[i0] + b * PF[i1] + c * PF[i2], wd = TD[td + 14] * wscale
        if (brk && TD[td + 15] === 0 && slot !== SLOT.hard && slot !== SLOT.eye) {
          const rep = pm.repeat ?? 1
          if (share < 0.995) sample(brk.normal, 0, g4(CH, 0) * rep, g4(CH, 1) * rep, sN)
          if (share > 0.005) sample(brk.normal, 0, g4(CH, 2) * rep, g4(CH, 3) * rep, sN2)
          if (share <= 0.005) sN2.set(sN); else if (share >= 0.995) sN.set(sN2)
          const br = sN[0] + (sN2[0] - sN[0]) * share, bb = sN[2] + (sN2[2] - sN[2]) * share
          pf += ((br - 0.5) + (bb - 0.5) * 0.4) * (pm.amount ?? 0.06) * pmask
          wd = Math.max(wd, pm.softness ?? 0.004)
        }
        const e = Math.min(1, Math.max(0, (pf + wd) / (2 * wd)))
        mk = pmask * (1 - e * e * (3 - 2 * e))
        if (mk > 0) { cr += (g3(PC, 0) - cr) * mk; cg += (g3(PC, 1) - cg) * mk; cb += (g3(PC, 2) - cb) * mk }
      }
      const m = shade * Math.min(1.5, Math.max(0.5, tint)) * (1 - 0.12 * wet)
      cr *= m; cg *= m; cb *= m
    }
    if (clay) { const m = shade; cr *= m; cg *= m; cb *= m }
    if (mode === 'albedo') { HDR[o * 3] = cr; HDR[o * 3 + 1] = cg; HDR[o * 3 + 2] = cb; return Math.max(1e-3, nx * vx + ny * vy + nz * vz) }
    rough = Math.min(1, Math.max(0.03, (clay ? 0.6 : rough) + droug))
    rough += (rough * 0.55 - rough) * wet
    const thin = Math.min(1, Math.max(slot === SLOT.membrane ? 0.3 : 0, 1 - smooth(0.05, 0.6, thick), trans))
    const ind = (0.45 + 0.55 * smooth(0.1, 0.85, ao)) * (0.7 + 0.3 * shade) * (gel ? 1 : AO[o])
    const nv = Math.max(1e-3, nx * vx + ny * vy + nz * vz), f0 = slot === SLOT.eye ? 0.06 : slot === SLOT.hard ? 0.05 : 0.04
    // key light, shadowed
    const kl = nx * key[0] + ny * key[1] + nz * key[2], wrap = slot === SLOT.hard ? 0.05 : wrapFlesh
    let sh = 0
    if (kl > -wrap || thin > 0.05) sh = lit(SM, px + nx * texel * 1.5, py + ny * texel * 1.5, pz + nz * texel * 1.5, 1.6, texel * 1.5)
    const diff = Math.max(0, (kl + wrap) / (1 + wrap)) * sh
    let spec = 0
    if (kl > 0 && sh > 0) {
      let hx = key[0] + vx, hy = key[1] + vy, hz = key[2] + vz
      const hl = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz); hx *= hl; hy *= hl; hz *= hl
      const nh = Math.max(0, nx * hx + ny * hy + nz * hz), vh = Math.max(0, vx * hx + vy * hy + vz * hz)
      // the key is a softbox, not a point: its size widens the sharpest highlights (KEY_SIZE as a roughness floor),
      // so a wet eye shows a catchlight as it would in a studio
      spec = ggx(kl, nv, nh, vh, Math.max(rough, KEY_SIZE), f0) * sh
      if (wet > 0.01) spec += ggx(kl, nv, nh, vh, Math.max(0.1 + fine * 0.12, KEY_SIZE), 0.04) * sh * wet * 0.6
      if (slot === SLOT.eye) spec += ggx(kl, nv, nh, vh, KEY_SIZE * 1.2, 0.04) * sh * 1.5
    }
    // fill: unshadowed, dimmed by occlusion; its highlight is what a wet eye reflects
    const fl = nx * fillL[0] + ny * fillL[1] + nz * fillL[2]
    let fdiff = 0, fspec = 0
    if (fl > 0) {
      let hx = fillL[0] + vx, hy = fillL[1] + vy, hz = fillL[2] + vz
      const hl = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz); hx *= hl; hy *= hl; hz *= hl
      fdiff = fl * ind
      fspec = ggx(fl, nv, Math.max(0, nx * hx + ny * hy + nz * hz), Math.max(0, vx * hx + vy * hy + vz * hz), Math.max(rough, KEY_SIZE * 0.8), f0) * ind * (slot === SLOT.eye ? 1 : 0.35)
    }
    // rim light from behind: diffuse, a highlight and the edge it carves
    const rl = nx * rim[0] + ny * rim[1] + nz * rim[2]
    let rdiff = Math.max(0, rl), rspec = 0
    if (rl > 0) {
      let hx = rim[0] + vx, hy = rim[1] + vy, hz = rim[2] + vz
      const hl = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz); hx *= hl; hy *= hl; hz *= hl
      rspec = ggx(rl, nv, Math.max(0, nx * hx + ny * hy + nz * hz), Math.max(0, vx * hx + vy * hy + vz * hz), Math.max(rough, 0.25), f0)
    }
    // light through thin skin and membranes, coloured by what it passes through
    let back = 0, backR = 0
    if (thin > 0.02) {
      const through = (L, s, I) => {
        const lx = L[0] + nx * 0.35, ly = L[1] + ny * 0.35, lz = L[2] + nz * 0.35, ll = 1 / Math.sqrt(lx * lx + ly * ly + lz * lz)
        const bd = Math.max(0, -(vx * lx + vy * ly + vz * lz) * ll)
        return (bd * bd * bd * 1.6 + Math.max(0, -(nx * L[0] + ny * L[1] + nz * L[2])) * 0.5) * I * s
      }
      // sky light through the far side as well, so a thin sheet glows a little even when lit from the front
      const k = thin * (slot === SLOT.membrane ? 1 : gel ? 1.6 : slot === SLOT.hard ? transl * 0.3 : transl)
      back = (through(key, Math.max(sh, 0.5), 1) + 0.12) * k; backR = through(rim, 1, 1.3) * k
    }
    const sky = 0.5 + 0.5 * ny, rdy = 2 * nv * ny - vy, env = 0.5 + 0.5 * rdy
    const fenv = f0 + (Math.max(1 - rough, f0) - f0) * (1 - nv) ** 5, envk = fenv * ind * (1 - rough) * (1 - rough) * 1.2
    const sheenK = sheen * (1 - nv) ** 3 * 0.6
    col[0] = cr; col[1] = cg; col[2] = cb
    const pg = PG && mk > 0 ? (a * PG[i0] + b * PG[i1] + c * PG[i2]) * mk : 0
    for (let j = 0; j < 3; j++) {
      const base = col[j], amb = (BOUNCE[j] + (SKY[j] - BOUNCE[j]) * sky) * ind
      const scat = Math.sqrt(base) * 0.6 + inner[j] * 0.4
      let v = base * (KEY[j] * diff + amb + RIM[j] * rdiff * 0.5 + FILL[j] * fdiff) + KEY[j] * spec + RIM[j] * rspec * 0.8 + FILL[j] * fspec * 2.5 + scat * (back * KEY[j] * 0.35 + backR * RIM[j] * 0.5)
      v += envk * (BOUNCE[j] + (SKY[j] * 1.6 - BOUNCE[j]) * env) + sheenK * base * (KEY[j] * Math.max(0, kl) * sh + amb * 2)
      const g = clay ? 0 : glow + pg
      if (g > 0.001) { const e = (glowColor ? glowColor[j] : base) * g * 2.2; v += e; EM[o * 3 + j] += e }
      HDR[o * 3 + j] = v
    }
    return nv
  }
  // Inside a smooth patch the four samples of a pixel are shaded once; silhouettes, creases and
  // depth breaks keep all four.
  const zTol = view.height * 0.004
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const o0 = Y * S * w + X * S, o1 = o0 + 1, o2 = o0 + w, o3 = o2 + 1, t0 = tri[o0]
    let once = t0 >= 0 && tri[o1] >= 0 && tri[o2] >= 0 && tri[o3] >= 0
    if (once) {
      const z = zb[o0]
      once = Math.abs(zb[o1] - z) < zTol && Math.abs(zb[o2] - z) < zTol && Math.abs(zb[o3] - z) < zTol &&
        NB[o0 * 3] * NB[o3 * 3] + NB[o0 * 3 + 1] * NB[o3 * 3 + 1] + NB[o0 * 3 + 2] * NB[o3 * 3 + 2] > 0.97 &&
        NB[o1 * 3] * NB[o2 * 3] + NB[o1 * 3 + 1] * NB[o2 * 3 + 1] + NB[o1 * 3 + 2] * NB[o2 * 3 + 2] > 0.97
    }
    if (once) {
      shadePixel(o3, tri[o3], BA[o3], BB[o3], false, S)
      for (const q of [o0, o1, o2]) { HDR[q * 3] = HDR[o3 * 3]; HDR[q * 3 + 1] = HDR[o3 * 3 + 1]; HDR[q * 3 + 2] = HDR[o3 * 3 + 2]; EM[q * 3] = EM[o3 * 3]; EM[q * 3 + 1] = EM[o3 * 3 + 1]; EM[q * 3 + 2] = EM[o3 * 3 + 2] }
    } else for (const q of [o0, o1, o2, o3]) { const t = tri[q]; if (t >= 0) shadePixel(q, t, BA[q], BB[q], false) }
  }
  // ---- gel, back to front over what is behind it ----
  if (gelTris.length) {
    gelTris.sort((p, q) => (P[index[p * 3] * 3 + 2] + P[index[p * 3 + 1] * 3 + 2] + P[index[p * 3 + 2] * 3 + 2]) - (P[index[q * 3] * 3 + 2] + P[index[q * 3 + 1] * 3 + 2] + P[index[q * 3 + 2] * 3 + 2]))
    const keep3 = new Float32Array(3), gi = new Uint32Array(gelTris.length * 3)
    gelTris.forEach((t, j) => { gi[j * 3] = index[t * 3]; gi[j * 3 + 1] = index[t * 3 + 1]; gi[j * 3 + 2] = index[t * 3 + 2] })
    fill(w, h, P, gi, (o, z, i, a, b) => {
      if (z <= zb[o]) return
      const t = gelTris[i / 3] * 3
      keep3[0] = HDR[o * 3]; keep3[1] = HDR[o * 3 + 1]; keep3[2] = HDR[o * 3 + 2]
      const nv = shadePixel(o, t, a, b, true)
      if (mode === 'normal') return
      const alpha = Math.min(0.92, 0.22 + 0.55 * (1 - nv) ** 2), c3 = index[t] * 3
      for (let j = 0; j < 3; j++) {
        const through = 0.55 + 0.45 * Math.min(1, C[c3 + j] * 3)
        HDR[o * 3 + j] = keep3[j] * (1 - alpha) * through + HDR[o * 3 + j] * alpha
      }
    })
  }
  // ---- resolve: average, bloom, tone ----
  const hdr = new Float32Array(W * H * 3), em = new Float32Array(W * H * 3), inv = 1 / (S * S)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let j = 0; j < 3; j++) {
    let s = 0, e = 0
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) { const q = ((y * S + b) * w + x * S + a) * 3 + j; s += HDR[q]; e += EM[q] }
    hdr[(y * W + x) * 3 + j] = s * inv; em[(y * W + x) * 3 + j] = e * inv
  }
  if (mode === 'normal') { for (let i = 0; i < hdr.length; i++) out[i] = Math.round(Math.min(1, Math.max(0, hdr[i])) * 255); return out }
  if (mode === 'albedo') { for (let i = 0; i < hdr.length; i++) out[i] = Math.round(srgb(Math.min(1, Math.max(0, hdr[i]))) * 255); return out }
  let anyGlow = false
  for (let i = 0; i < em.length; i++) if (em[i] > 0.01) { anyGlow = true; break }
  if (anyGlow) {
    const b1 = blur(em, W, H, W * 0.012), b2 = blur(em, W, H, W * 0.045)
    for (let i = 0; i < hdr.length; i++) hdr[i] += b1[i] * 0.7 + b2[i] * 0.45
  }
  for (let i = 0; i < hdr.length; i++) out[i] = Math.round(toneFast(hdr[i]) * 255)
  return out
}

// Gaussian-like blur of a float image of ch channels: three running-sum box passes each way.
function blur(src, W, H, sigma, ch = 3) {
  const r = Math.max(1, Math.round(Math.sqrt(sigma * sigma * 4 + 1) / 2)), n = 2 * r + 1
  let a = Float32Array.from(src), b = new Float32Array(src.length)
  for (let pass = 0; pass < 6; pass++) {
    const horiz = pass % 2 === 0, len = horiz ? W : H, lines = horiz ? H : W, step = horiz ? ch : W * ch
    for (let l = 0; l < lines; l++) for (let j = 0; j < ch; j++) {
      const base = (horiz ? l * W * ch : l * ch) + j, at = i => a[base + Math.min(len - 1, Math.max(0, i)) * step]
      let s = 0
      for (let i = -r; i <= r; i++) s += at(i)
      for (let i = 0; i < len; i++) { b[base + i * step] = s / n; s += at(i + r + 1) - at(i - r) }
    }
    const t = a; a = b; b = t
  }
  return a
}
export const VIEWS = {
  side: [1, 0.08, 0], front: [0, 0.1, 1], back: [0, 0.25, -1], top: [0.001, 1, 0], quarter: [0.75, 0.32, 0.85], rear: [0.8, 0.4, -0.8], low: [0.6, -0.12, 0.9]
}

/**
 * Frame a view of a mesh for a tile of the given aspect, as the sheets do. view is a name from VIEWS,
 * or 'head' / 'head-<name>' for a close-up. Returns a view for render(): { dir, target, height, dist, shadow, ground }.
 */
export function frameView(mesh, plan, view, aspect = 4 / 3) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], P = mesh.position
  for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i] }
  const ext = sub(hi, lo), mid = lo.map((v, i) => (v + hi[i]) / 2)
  const head = view.startsWith('head'), dir = VIEWS[head ? view.slice(5) || 'quarter' : view] ?? VIEWS.quarter
  const f = norm(dir), r = norm(cross([0, 1, 0], f)), u = cross(f, r)
  const across = Math.abs(r[0]) * ext[0] + Math.abs(r[2]) * ext[2] + Math.abs(r[1]) * ext[1], tall = Math.abs(u[0]) * ext[0] + Math.abs(u[1]) * ext[1] + Math.abs(u[2]) * ext[2]
  let target = mid, height = Math.max(tall, across / aspect) * 1.14
  if (head) {
    const c = plan.chains.find(c => c.role === 'head') ?? plan.chains[0]
    const a = c.point(0), b = c.point(1), R = Math.max(c.radiusAt(0), c.radiusAt(0.5), c.radiusAt(1))
    target = a.map((v, i) => (v + b[i]) / 2); height = (Math.hypot(...sub(a, b)) + R * 2) * 1.35
  }
  return { dir, target, height, dist: height * 2.6, shadow: Math.max(...ext) * 1.9, ground: plan?.grounded ? 0 : undefined }
}

/** Draw several views of one mesh into a sheet. Each view is a name, or 'head' for a close-up. */
export function sheet(items, { tile = [480, 380], columns = 3 } = {}) {
  const rows = Math.ceil(items.length / columns), W = tile[0] * columns, H = tile[1] * rows, out = new Uint8Array(W * H * 3).fill(30)
  items.forEach(({ mesh, plan, view, mode }, n) => {
    const img = render(mesh, frameView(mesh, plan, view, tile[0] / tile[1]), tile[0], tile[1], mode)
    const ox = n % columns * tile[0], oy = Math.floor(n / columns) * tile[1]
    for (let y = 0; y < tile[1]; y++) out.set(img.subarray(y * tile[0] * 3, (y + 1) * tile[0] * 3), ((oy + y) * W + ox) * 3)
  })
  return { width: W, height: H, rgb: out }
}

// ---- labels -------------------------------------------------------------------------------------
// A 5 x 7 pixel font for seed numbers and flags on sheets.
const GLYPHS = {
  '0': '.###.#...##..###.#.###..##...#.###.', '1': '..#...##....#....#....#....#...###.', '2': '.###.#...#....#...#...#...#...#####', '3': '####.....#....#.###.....#....#####.',
  '4': '...#...##..#.#.#..#.#####...#....#.', '5': '######....####.....#....##...#.###.', '6': '..##..#...#....####.#...##...#.###.', '7': '#####....#...#...#...#....#....#...',
  '8': '.###.#...##...#.###.#...##...#.###.', '9': '.###.#...##...#.####....#...#..##..',
  A: '.###.#...##...#######...##...##...#', B: '####.#...##...#####.#...##...#####.', C: '.###.#...##....#....#....#...#.###.', D: '####.#...##...##...##...##...#####.',
  E: '######....#....####.#....#....#####', F: '######....#....####.#....#....#....', G: '.###.#...##....#.####...##...#.####', H: '#...##...##...#######...##...##...#',
  I: '.###...#....#....#....#....#...###.', J: '..###...#....#....#....#.#..#..##..', K: '#...##..#.#.#..##...#.#..#..#.#...#', L: '#....#....#....#....#....#....#####',
  M: '#...###.###.#.##...##...##...##...#', N: '#...###..##.#.##..###...##...##...#', O: '.###.#...##...##...##...##...#.###.', P: '####.#...##...#####.#....#....#....',
  Q: '.###.#...##...##...##.#.##..#..##.#', R: '####.#...##...#####.#.#..#..#.#...#', S: '.####.....#.....###.....#....#####.', T: '#####..#....#....#....#....#....#..',
  U: '#...##...##...##...##...##...#.###.', V: '#...##...##...##...##...#.#.#...#..', W: '#...##...##...##.#.##.#.##.#.#.#.#.', X: '#...##...#.#.#...#...#.#.#...##...#',
  Y: '#...##...#.#.#...#....#....#....#..', Z: '#####....#...#...#...#...#....#####',
  ' ': '.'.repeat(35), '.': '.'.repeat(30) + '..#..', '-': '.'.repeat(15) + '#####' + '.'.repeat(15), ':': '.....'.repeat(1) + '..#..' + '.....' + '.....' + '..#..' + '.....' + '.....',
  '/': '....#....#...#...#...#...#....#....', '%': '##..###..#...#...#...#...#..###..##', '+': '.......#....#..#####..#....#.......'
}

/**
 * Draw text into an RGB byte image at (x, y), top left, with a dark shadow so it reads on any tile.
 * scale multiplies the 5 x 7 glyphs. Unknown characters draw as blanks; letters are upper-cased.
 */
export function text(rgb, W, H, x, y, str, color = [235, 235, 235], scale = 2) {
  const plot = (px, py, c) => { if (px >= 0 && py >= 0 && px < W && py < H) { const o = (py * W + px) * 3; rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2] } }
  let cx = x
  for (const ch of String(str).toUpperCase()) {
    const g = GLYPHS[ch] ?? GLYPHS[' ']
    for (const [dx, dy, c] of [[1, 1, [16, 16, 16]], [0, 0, color]])
      for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r * 5 + q] === '#')
        for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) plot(cx + (q * scale) + i + dx, y + r * scale + j + dy, c)
    cx += 6 * scale
  }
  return cx
}
