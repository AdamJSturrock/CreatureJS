#!/usr/bin/env node
// Compare a creature with its concept painting: find the painting's camera, then
// measure outline overlap, per-region proportions, colour and surface detail.
//   node tools/match.mjs --clade sicklecrest [--archetype a] [--seed 2] [--paint file.png]
//     [--out sheet.png] [--json] [--quality far] [--behind: the painting may look from behind]
//     [--yaw deg] [--pitch deg] [--fov deg]  pin the camera (yaw 0 = face on, -90 = head to the right)
//     [--free] search the yaw too instead of the painting's known view   [--final hero] quality of the colour render
// The painting needs a plain grey backdrop. Limbs are scored apart from the trunk,
// head and tail, because poses differ in the legs.
import { readPng, png, render } from './raster.mjs'
import { resolveGenome, grow } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { norm, cross, dot, sub } from '../src/core/math.js'
import { homedir } from 'node:os'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/** Load one clade module (so a broken neighbour cannot stop the tool), or all of them. */
export async function loadClade(name) {
  try { await import(`../src/clades/${name}.js`) } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; await import('../src/clades/index.js') }
}

/**
 * How each concept painting looks at its creature, in degrees: yaw 0 is face on, -90 a side view with
 * the head to the right, +90 with the head to the left. The camera solve keeps this yaw, so it cannot
 * turn the camera to hide a proportion error. Pitch is only a starting guess.
 */
export const PAINTING_VIEW = {
  sicklecrest: { yaw: -85 }, stiltweaver: { yaw: -45 }, ribbonfang: { yaw: -70 }, casquewing: { yaw: -70 }, tuftling: { yaw: -65 },
  bellowsback: { yaw: -60 }, veilray: { yaw: -50, pitch: -20 }, hexhorn: { yaw: -45 }, vaultknuckle: { yaw: -40 }, shellwright: { yaw: -25 },
  lashwalker: { yaw: 0 }, lanternbell: { yaw: 0 }, gillmaw: { yaw: 45 }, abyssarch: { yaw: 70 }
}

/** Pitches to try and the range allowed for a painting with a known view: near its pitch (default a little above). */
export function viewLimits(known, free = false) {
  if (free || !known) return {}
  const p = known.pitch ?? 8
  return { pitches: [p - 8, p, p + 8], pitchRange: [p - 12, p + 12], fovRange: [15, 45] }
}

/** Weight of limb pixels in the outline score; paintings pose legs differently. */
export const LIMB_WEIGHT = 0.4

/** Mesh settings for outlines: fine enough for thin limbs, no inflation of thin parts. */
export const OUTLINE = { triangles: 2400, detail: 0.5, relax: 0, inflate: 0 }

export const REGIONS = ['trunk', 'neck', 'head', 'tail', 'limbs', 'wings', 'fins', 'crest', 'other']
const ROLE = { spine: 'trunk', shell: 'trunk', bell: 'trunk', neck: 'neck', head: 'head', jaw: 'head', lid: 'head', ear: 'head', antenna: 'head', stalk: 'head', trunk: 'head',
  tail: 'tail', leg: 'limbs', arm: 'limbs', digit: 'limbs', tentacle: 'limbs', wing: 'wings', fin: 'fins', frill: 'fins' }
const CORE = new Set([0, 1, 2, 3, 7])

/** Region index per vertex, from its chain role or its part kind. */
export function vertexRegions(plan, mesh) {
  const n = mesh.position.length / 3, out = new Uint8Array(n), id = name => REGIONS.indexOf(name)
  const byChain = plan.chains.map(c => id(ROLE[c.role] ?? 'other'))
  for (let i = 0; i < n; i++) {
    const p = mesh.part?.[i] ?? -1
    if (p >= 0) {
      const part = plan.parts[p]
      out[i] = /horn|crest|casque|antler|tusk|sail/.test(part.kind) ? id('crest') : byChain[part.chain] ?? id('other')
    } else out[i] = byChain[mesh.info[i * 4]] ?? id('other')
  }
  return out
}

/** Camera from angles. yaw 0 looks at the creature's face, +90 at its left side. */
export function camera({ yaw, pitch, roll = 0, fov }) {
  const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]
  const r0 = norm(cross([0, 1, 0], f)), u0 = cross(f, r0), c = Math.cos(roll), s = Math.sin(roll)
  return { dir: f, right: r0.map((v, i) => v * c + u0[i] * s), up: u0.map((v, i) => v * c - r0[i] * s), fov }
}

/** Rasterise triangles into a label image (0 = empty, else region + 1), nearest first. */
export function labels(pos, index, triLabel, cam, W, H) {
  const n = pos.length / 3, k = H / cam.height, D = cam.dist, P = new Float32Array(n * 3), t = cam.target
  let near = Infinity
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3] - t[0], y = pos[i * 3 + 1] - t[1], z = pos[i * 3 + 2] - t[2]
    const d = x * cam.dir[0] + y * cam.dir[1] + z * cam.dir[2], q = D / Math.max(1e-6, D - d)
    if (D - d < near) near = D - d
    P[i * 3] = W / 2 + (x * cam.right[0] + y * cam.right[1] + z * cam.right[2]) * k * q
    P[i * 3 + 1] = H / 2 - (x * cam.up[0] + y * cam.up[1] + z * cam.up[2]) * k * q
    P[i * 3 + 2] = d
  }
  const img = new Uint8Array(W * H), zb = new Float32Array(W * H).fill(-1e9)
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3
    const ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1]
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (!area) continue
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
    const L = triLabel[i / 3] + 1
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5
      const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, w = 1 - u - v
      if (u < 0 || v < 0 || w < 0) continue
      const z = u * P[a + 2] + v * P[b + 2] + w * P[c + 2], o = y * W + x
      if (z > zb[o]) { zb[o] = z; img[o] = L }
    }
  }
  img.near = near / D
  return img
}

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
/** sRGB bytes to OKLab L and chroma. */
export function oklab(r, g, b) {
  r = lin(r); g = lin(g); b = lin(b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)]
}

/** Box-filter an RGB image down to W x H. */
export function shrink(img, W, H) {
  const out = new Float32Array(W * H * 3), sx = img.width / W, sy = img.height / H
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xa = Math.floor(x * sx), xb = Math.max(xa + 1, Math.floor((x + 1) * sx)), ya = Math.floor(y * sy), yb = Math.max(ya + 1, Math.floor((y + 1) * sy))
    let r = 0, g = 0, b = 0, n = 0
    for (let j = ya; j < yb; j++) for (let i = xa; i < xb; i++) { const o = (j * img.width + i) * 3; r += img.rgb[o]; g += img.rgb[o + 1]; b += img.rgb[o + 2]; n++ }
    const o = (y * W + x) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n
  }
  return { width: W, height: H, rgb: out }
}

/**
 * Cut the creature out of a painting on a plain backdrop, at W x H. The backdrop is modelled per row
 * from both side margins. Soft floor shadows (darker, neutral, smooth at full resolution) are dropped.
 */
export function cutout(img, W, H) {
  const { width: w, height: h, rgb } = img
  const L = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) L[i] = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])
  // local texture, box-averaged with an integral image
  const I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      const i = y * w + x, g = x > 0 && x < w - 1 && y > 0 && y < h - 1 ? Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + w] - L[i - w]) : 0
      row += g; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row
    }
  }
  const T = Math.max(2, Math.round(w / 256)), tex = (x, y) => {
    const x0 = Math.max(0, x - T), x1 = Math.min(w, x + T + 1), y0 = Math.max(0, y - T), y1 = Math.min(h, y + T + 1)
    return (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0))
  }
  // The backdrop as a quadratic in x and y per channel (gradients and vignettes): fitted on the
  // margins first, then on every smooth pixel close to that first guess.
  const m = Math.round(w * 0.03), step = Math.max(1, Math.round(w / 300))
  const basis = (x, y) => { x = x / w - 0.5; y = y / h - 0.5; return [1, x, y, x * x, y * y, x * y] }
  let coef = null
  const bgAt = (x, y, out) => { const b = basis(x, y); for (let j = 0; j < 3; j++) { let v = 0; for (let k = 0; k < 6; k++) v += coef[j][k] * b[k]; out[j] = v } return out }
  const tmp = [0, 0, 0]
  for (let pass = 0; pass < 3; pass++) {
    const A = Array.from({ length: 6 }, () => new Float64Array(6)), B = [0, 1, 2].map(() => new Float64Array(6))
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      const i = y * w + x, o = i * 3
      if (pass === 0) { if (x >= m && x < w - m && y >= m) continue }
      else { bgAt(x, y, tmp); if (Math.hypot(rgb[o] - tmp[0], rgb[o + 1] - tmp[1], rgb[o + 2] - tmp[2]) > 10 || tex(x, y) > 6) continue }
      const b = basis(x, y)
      for (let a = 0; a < 6; a++) { for (let c = 0; c < 6; c++) A[a][c] += b[a] * b[c]; for (let j = 0; j < 3; j++) B[j][a] += b[a] * rgb[o + j] }
    }
    for (let a = 0; a < 6; a++) A[a][a] += 1e-3
    coef = B.map(rhs => solve(A, rhs))
  }
  const full = new Uint8Array(w * h)
  const b = [0, 0, 0]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      bgAt(x, y, b)
      const bl = lum(b[0], b[1], b[2]), i = y * w + x, o = i * 3, d = Math.hypot(rgb[o] - b[0], rgb[o + 1] - b[1], rgb[o + 2] - b[2])
      if (d < 12) continue
      // a shadow is the backdrop scaled down: same channel ratios, little texture
      const k = L[i] / Math.max(1, bl), tint = Math.hypot(rgb[o] - b[0] * k, rgb[o + 1] - b[1] * k, rgb[o + 2] - b[2] * k)
      if (k < 1 && k > 0.35 && tint < 8 && tex(x, y) < (y > h * 0.55 ? 5.5 : 3.5)) continue
      full[i] = 1
    }
  }
  // majority vote into the working grid
  const mask = new Uint8Array(W * H), sx = w / W, sy = h / H
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0, c = 0
    for (let j = Math.floor(y * sy); j < Math.floor((y + 1) * sy); j++) for (let i = Math.floor(x * sx); i < Math.floor((x + 1) * sx); i++) { n++; c += full[j * w + i] }
    mask[y * W + x] = c * 2.5 > n ? 1 : 0
  }
  close(mask, W, H, 1)
  fillHoles(mask, W, H, Math.round(W * H * 0.002))
  keepLargest(mask, W, H)
  return mask
}

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k] }
  }
  return M.map((r, i) => r[n] / r[i])
}

function dilate(mask, W, H, r) {
  const out = new Uint8Array(mask.length)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0
    for (let j = -r; j <= r && !v; j++) for (let i = -r; i <= r; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < W && Y < H && mask[Y * W + X]) { v = 1; break } }
    out[y * W + x] = v
  }
  return out
}
const erode = (mask, W, H, r) => dilate(mask.map(v => 1 - v), W, H, r).map(v => 1 - v)
function close(mask, W, H, r) { mask.set(erode(dilate(mask, W, H, r), W, H, r)) }
// Fill enclosed holes smaller than `most` pixels (specks inside the body), keep real gaps such as between legs.
function fillHoles(mask, W, H, most = Infinity) {
  const seen = new Uint8Array(W * H)
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || mask[s]) continue
    const stack = [s], cells = []; let edge = false
    seen[s] = 1
    while (stack.length) {
      const i = stack.pop(), x = i % W
      cells.push(i)
      if (x === 0 || x === W - 1 || i < W || i >= W * (H - 1)) edge = true
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j] && !mask[j]) { seen[j] = 1; stack.push(j) }
    }
    if (!edge && cells.length <= most) for (const i of cells) mask[i] = 1
  }
}
function keepLargest(mask, W, H) {
  const comp = new Int32Array(W * H).fill(-1), sizes = []
  for (let s = 0; s < W * H; s++) {
    if (!mask[s] || comp[s] >= 0) continue
    const id = sizes.length, stack = [s]; let n = 0
    comp[s] = id
    while (stack.length) {
      const i = stack.pop(); n++
      const x = i % W
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && mask[j] && comp[j] < 0) { comp[j] = id; stack.push(j) }
    }
    sizes.push(n)
  }
  const big = Math.max(0, ...sizes)
  for (let i = 0; i < W * H; i++) if (mask[i] && sizes[comp[i]] < big * 0.03) mask[i] = 0
}

function moments(mask, W) {
  let n = 0, sx = 0, sy = 0
  for (let i = 0; i < mask.length; i++) if (mask[i]) { n++; sx += i % W; sy += Math.floor(i / W) }
  return { n, x: sx / Math.max(1, n) + 0.5, y: sy / Math.max(1, n) + 0.5 }
}
function iou(a, b) {
  let i = 0, u = 0
  for (let k = 0; k < a.length; k++) { const x = a[k] > 0, y = b[k] > 0; if (x && y) i++; if (x || y) u++ }
  return u ? i / u : 0
}

/**
 * Place the camera so our outline has the painting's area and centroid, for given angles.
 * adj = { s, dx, dy } scales and shifts the result further (pixels at W x H).
 * Returns the camera and our label image at W x H.
 */
function fit(model, angles, target, W, H, M, adj = { s: 1, dx: 0, dy: 0 }, passes = 2) {
  const c = camera(angles), t = Math.tan(angles.fov / 2)
  let cam = { ...c, target: [...model.mid], height: model.size * 1.3 }
  cam.dist = cam.height / 2 / t
  let img
  for (let p = 0; p <= passes; p++) {
    img = labels(model.pos, model.index, model.tri, cam, W, H)
    if (p === passes) break
    const m = moments(img, W)
    if (!m.n) break
    const s = Math.sqrt(target.n / m.n) * (p ? 1 : adj.s), height = cam.height / s, k = H / height
    const dx = target.x + adj.dx - (W / 2 + (m.x - W / 2) * s), dy = target.y + adj.dy - (H / 2 + (m.y - H / 2) * s)
    const tg = cam.target.map((v, i) => v - cam.right[i] * dx / k + cam.up[i] * dy / k)
    cam = { ...cam, target: tg, height, dist: height / 2 / t }
    if (p === 0) target = { ...target, n: target.n * adj.s * adj.s }
  }
  // a camera inside or touching the creature is not a painting's camera
  const ok = img.near > 0.3
  return { cam, img, score: ok ? iou(img, M) : 0, ok }
}

// Outline pixels of a mask, as flat [x, y, ...], every `step`th one.
function outline(mask, W, H, step = 1) {
  const out = []
  let n = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (!mask[i]) continue
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W]) { if (n++ % step === 0) out.push(x, y) }
  }
  return out
}
// Distance in pixels to the nearest outline pixel (two-pass 3-4 chamfer).
function distanceTo(pts, W, H) {
  const d = new Float32Array(W * H).fill(1e6)
  for (let k = 0; k < pts.length; k += 2) d[pts[k + 1] * W + pts[k]] = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    let v = d[i]
    if (x > 0) v = Math.min(v, d[i - 1] + 3)
    if (y > 0) { v = Math.min(v, d[i - W] + 3); if (x > 0) v = Math.min(v, d[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4) }
    d[i] = v
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x
    let v = d[i]
    if (x < W - 1) v = Math.min(v, d[i + 1] + 3)
    if (y < H - 1) { v = Math.min(v, d[i + W] + 3); if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4); if (x > 0) v = Math.min(v, d[i + W - 1] + 4) }
    d[i] = v
  }
  for (let i = 0; i < d.length; i++) d[i] /= 3
  return d
}
// A mask softened by a 3 x 3 box, so thin parts that alias in and out of single pixels do not make the score jump.
function soften(mask, W, H) {
  const out = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < W && Y < H && mask[Y * W + X]) s++ }
    out[y * W + x] = s / 9
  }
  return out
}
const PAINT = new WeakMap()
function paintingOf(M, W, H) {
  if (!PAINT.has(M)) { let n = 0; for (const v of M) n += v; const o = outline(M, W, H, 2); PAINT.set(M, { o, dt: distanceTo(outline(M, W, H), W, H), scale: Math.sqrt(n), soft: soften(M, W, H) }) }
  return PAINT.get(M)
}

// Best 2D scale and shift of our outline (already centred on the painting's centroid). The score is
// overlap minus the mean distance between the two outlines, so a fat body cannot win by swelling
// over a slim painting, nor a slim one by shrinking inside it.
function align(img, M, W, H, c, limbWeight = LIMB_WEIGHT) {
  const P = paintingOf(M, W, H), ours = outline(img, W, H, 2), dto = distanceTo(outline(img, W, H), W, H)
  // Limbs count for less: the paintings pose their legs differently. Each pixel takes the weight of
  // the nearest region of ours.
  const near = limbWeight < 1 ? voronoi(img, W, H) : null, LIMB = REGIONS.indexOf('limbs') + 1
  const wAt = q => near && near[q] === LIMB ? limbWeight : 1
  const ob = soften(img, W, H), pb = P.soft
  const at = (s, dx, dy) => {
    let i = 0, u = 0
    for (let y = 0; y < H; y++) {
      const sy = Math.floor(c.y + (y + 0.5 - c.y - dy) / s)
      for (let x = 0; x < W; x++) {
        const sx = Math.floor(c.x + (x + 0.5 - c.x - dx) / s), inside = sx >= 0 && sy >= 0 && sx < W && sy < H, q = sy * W + sx
        const a = inside ? ob[q] : 0, b = pb[y * W + x]
        if (!a && !b) continue
        const w = inside ? wAt(q) : 1
        if (a < b) { i += a * w; u += b * w } else { i += b * w; u += a * w }
      }
    }
    let A = 0, B = 0, nA = 0, nB = 0
    for (let k = 0; k < ours.length; k += 2) {
      const X = Math.floor(c.x + (ours[k] + 0.5 - c.x) * s + dx), Y = Math.floor(c.y + (ours[k + 1] + 0.5 - c.y) * s + dy), w = wAt(ours[k + 1] * W + ours[k])
      A += (X >= 0 && Y >= 0 && X < W && Y < H ? P.dt[Y * W + X] : P.scale) * w; nA += w
    }
    for (let k = 0; k < P.o.length; k += 2) {
      const x = Math.floor(c.x + (P.o[k] + 0.5 - c.x - dx) / s), y = Math.floor(c.y + (P.o[k + 1] + 0.5 - c.y - dy) / s), inside = x >= 0 && y >= 0 && x < W && y < H
      const w = inside ? wAt(y * W + x) : 1
      B += (inside ? dto[y * W + x] : P.scale) * s * w; nB += w
    }
    const chamfer = (A / Math.max(1, nA) + B / Math.max(1, nB)) / 2
    return (u ? i / u : 0) - chamfer / P.scale
  }
  let best = { s: 1, dx: 0, dy: 0, score: at(1, 0, 0) }, step = { s: 0.12, dx: W * 0.06, dy: H * 0.06 }
  for (let it = 0; it < 5; it++) {
    let moved = true
    while (moved) {
      moved = false
      for (const k of ['s', 'dx', 'dy']) for (const g of [-1, 1]) {
        const q = { ...best, [k]: best[k] + g * step[k] }
        if (q.s < 0.6 || q.s > 1.6) continue
        q.score = at(q.s, q.dx, q.dy)
        if (q.score > best.score + 1e-4) { best = q; moved = true }
      }
    }
    for (const k in step) step[k] /= 2
  }
  return best
}

function trial(model, a, target, W, H, M) {
  const r0 = fit(model, a, target, W, H, M), adj = align(r0.img, M, W, H, target)
  // the shift and scale must not bring the camera close to the body either
  const far = 1 - (1 - r0.img.near) * adj.s > 0.3
  return { adj, angles: a, score: r0.ok && far ? adj.score : 0 }
}

/**
 * Score a model from fixed angles after the best 2D scale and shift: overlap minus outline distance.
 * Returns { score, iou, labels, cam }. M is the painting's mask at W x H.
 */
export function scoreView(model, angles, M, W, H) {
  const target = moments(M, W), t = trial(model, angles, target, W, H, M)
  const r = fit(model, angles, target, W, H, M, t.adj)
  return { score: t.score, iou: iou(r.img, M), labels: r.img, cam: r.cam }
}

/** Search yaw, pitch, field of view and roll for the best outline overlap. */
export function solveCamera(model, M, W, H, { behind = false, pin = {}, pitches = [0, 12, 28], pitchRange = [-60, 60], fovRange = [10, 60] } = {}) {
  const deg = Math.PI / 180, w = W >> 1, h = H >> 1, Mh = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) Mh[y * w + x] = M[(y * 2) * W + x * 2] | M[(y * 2 + 1) * W + x * 2 + 1]
  const th = moments(Mh, w), target = moments(M, W), prior = a => 0.02 * (a.pitch / (30 * deg)) ** 2 + 0.03 * Math.max(0, (Math.abs(a.yaw) - 95 * deg) / (30 * deg))
  const coarse = []
  const yaws = pin.yaw !== undefined ? [pin.yaw] : Array.from({ length: 18 }, (_, i) => -180 + i * 20).filter(y => behind || Math.abs(y) <= 100)
  for (const yaw of yaws) for (const pitch of pin.pitch !== undefined ? [pin.pitch] : pitches) for (const fov of pin.fov !== undefined ? [pin.fov] : [20, 45]) {
    const a = { yaw: yaw * deg, pitch: pitch * deg, roll: 0, fov: fov * deg }, r = trial(model, a, th, w, h, Mh)
    coarse.push({ ...r, score: r.score - prior(a) })
  }
  coarse.sort((p, q) => q.score - p.score)
  const refine = (angles, fixed = {}) => {
    let cur = trial(model, angles, target, W, H, M)
    cur.score -= prior(cur.angles)
    const step = { yaw: 10 * deg, pitch: 7 * deg, roll: 3 * deg, fov: 10 * deg }
    for (let it = 0; it < 3; it++) {
      for (const key of ['yaw', 'pitch', 'fov', 'roll']) for (const sgn of [-1, 1]) {
        if (pin[key] !== undefined || fixed[key]) continue
        const a = { ...cur.angles, [key]: cur.angles[key] + sgn * step[key] }
        if ((!behind && Math.abs(a.yaw) > 105 * deg) || a.fov < fovRange[0] * deg || a.fov > fovRange[1] * deg || a.pitch < pitchRange[0] * deg || a.pitch > pitchRange[1] * deg || Math.abs(a.roll) > 8 * deg) continue
        const r = trial(model, a, target, W, H, M)
        r.score -= prior(a)
        if (r.score > cur.score) cur = r
      }
      for (const k in step) step[k] /= 2
    }
    return cur
  }
  let best = null
  for (const start of coarse.slice(0, 2)) {
    const cur = refine(start.angles)
    if (!best || cur.score > best.score) best = cur
  }
  // Concept paintings are mostly true side views. A wrong body can buy a little overlap by turning
  // the camera, which hides its proportions; so a side view that fits nearly as well wins.
  if (pin.yaw === undefined && Math.abs(Math.abs(best.angles.yaw) - Math.PI / 2) > 8 * deg && Math.abs(Math.abs(best.angles.yaw) - Math.PI / 2) < 55 * deg) {
    const side = refine({ ...best.angles, yaw: Math.sign(best.angles.yaw || -1) * Math.PI / 2 }, { yaw: true })
    if (side.score > best.score - 0.02) best = side
  }
  // Seen from front-left above and back-left below, a bilateral body casts nearly the same outline.
  // Paintings look from level or above and at the face, which the prior prefers; check the twin.
  const a = best.angles, twin = { ...a, yaw: Math.sign(a.yaw || 1) * Math.PI - a.yaw, pitch: -a.pitch }
  if ((behind || Math.abs(twin.yaw) <= 105 * deg) && pin.yaw === undefined && pin.pitch === undefined) {
    const r = trial(model, twin, target, W, H, M)
    r.score -= prior(twin)
    if (r.score > best.score) best = r
  }
  return best
}

/** Nearest-label fill: every pixel takes the region of the closest labelled pixel of ours. */
export function voronoi(lab, W, H) {
  const out = lab.slice(), q = []
  for (let i = 0; i < W * H; i++) if (lab[i]) q.push(i)
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, L = out[i]
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]) if (j >= 0 && !out[j]) { out[j] = L; q.push(j) }
  }
  return out
}

const pct = (v, p) => v.length ? v[Math.min(v.length - 1, Math.max(0, Math.round((v.length - 1) * p)))] : 0

/**
 * Per-region comparison in image space. lab: our label image (region + 1), M: painting mask,
 * forward: +1 when the head points to image right. Lengths are relative to the painting's body extent.
 */
export function regionReport(lab, M, W, H, forward) {
  const near = voronoi(lab, W, H), out = []
  const pm = moments(M, W)
  let xs = [], ys = []
  for (let i = 0; i < W * H; i++) if (M[i] && CORE.has(near[i] - 1) && near[i] - 1 !== 7) { xs.push(i % W); ys.push(Math.floor(i / W)) }
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b)
  const body = Math.max(1, pct(xs, 0.99) - pct(xs, 0.01))
  for (let r = 0; r < REGIONS.length; r++) {
    const O = [], P = []
    for (let i = 0; i < W * H; i++) {
      if (lab[i] - 1 === r) O.push(i)
      if (M[i] && near[i] - 1 === r) P.push(i)
    }
    if (O.length < 12 && P.length < 12) continue
    // principal axis of our pixels (or the painting's when ours is tiny)
    const src = O.length >= 12 ? O : P
    let mx = 0, my = 0
    for (const i of src) { mx += i % W; my += Math.floor(i / W) }
    mx /= src.length; my /= src.length
    let a = 0, b = 0, c = 0
    for (const i of src) { const dx = i % W - mx, dy = Math.floor(i / W) - my; a += dx * dx; b += dx * dy; c += dy * dy }
    const ang = 0.5 * Math.atan2(2 * b, a - c), ax = [Math.cos(ang), Math.sin(ang)], ay = [-ax[1], ax[0]]
    const span = (S, d) => { const v = S.map(i => (i % W) * d[0] + Math.floor(i / W) * d[1]).sort((p, q) => p - q); return [pct(v, 0.02), pct(v, 0.98)] }
    const box = S => { const x = S.map(i => i % W).sort((p, q) => p - q), y = S.map(i => Math.floor(i / W)).sort((p, q) => p - q); return { x0: pct(x, 0.02), x1: pct(x, 0.98), y0: pct(y, 0.02), y1: pct(y, 0.98) } }
    const lo = span(O, ax), lp = span(P, ax), wo = span(O, ay), wp = span(P, ay)
    const e = {
      region: REGIONS[r], ours: O.length, painting: P.length,
      area: P.length ? O.length / P.length : Infinity,
      length: (lo[1] - lo[0]) / Math.max(1, lp[1] - lp[0]),
      thickness: (wo[1] - wo[0]) / Math.max(1, wp[1] - wp[0]),
      words: []
    }
    if (O.length < 12) { e.words.push(`${e.region} missing (painting has ${(P.length / pm.n * 100).toFixed(0)}% of the outline here)`); out.push(e); continue }
    if (P.length < 12) { e.words.push(`${e.region} is extra (not in the painting)`); out.push(e); continue }
    const bo = box(O), bp = box(P), horiz = Math.abs(ax[0]) > 0.7
    const name = e.region === 'trunk' ? (horiz ? ['long', 'short', 'deep', 'shallow'] : ['tall', 'short', 'wide', 'narrow']) : ['long', 'short', 'thick', 'thin']
    const rel = (x, big, small) => Math.abs(x - 1) >= 0.08 ? `${(Math.abs(x - 1) * 100).toFixed(0)}% too ${x > 1 ? big : small}` : null
    const l = rel(e.length, name[0], name[1]), t = rel(e.thickness, name[2], name[3])
    if (l) e.words.push(`${e.region} ${l}`)
    if (t) e.words.push(`${e.region} ${t}`)
    // reach in each direction, relative to body length
    // image right is the head end when forward > 0
    const [right, left] = forward > 0 ? ['front', 'back'] : ['back', 'front']
    const ends = [[right, bo.x1 - bp.x1], [left, bp.x0 - bo.x0], ['top', bp.y0 - bo.y0], ['bottom', bo.y1 - bp.y1]]
    e.reach = {}
    for (const [side, d] of ends) {
      const f = d / body, n = `${(Math.abs(f) * 100).toFixed(0)}%`
      e.reach[side] = f
      if (Math.abs(f) < 0.05) continue
      const word = { front: f > 0 ? 'too far forward' : 'short at the front', back: f > 0 ? 'too far back' : 'short at the back', top: f > 0 ? 'too high' : 'low at the top', bottom: f > 0 ? 'too low' : 'high at the bottom' }[side]
      e.words.push(`${e.region} ${f > 0 ? 'reaches' : 'stops'} ${n} ${word}`)
    }
    out.push(e)
  }
  return out
}

function colourStats(rgb, mask, W, H) {
  const Ls = [], Cs = [], grad = []
  const inner = erode(mask, W, H, 2)
  const Lmap = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) Lmap[i] = oklab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])[0]
  for (let i = 0; i < W * H; i++) {
    if (!mask[i]) continue
    const [L, C] = oklab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])
    Ls.push(L); Cs.push(C)
    const x = i % W
    if (inner[i] && x > 0 && x < W - 1 && i >= W && i < W * (H - 1)) grad.push(Math.hypot(Lmap[i + 1] - Lmap[i - 1], Lmap[i + W] - Lmap[i - W]) / 2)
  }
  Ls.sort((a, b) => a - b); Cs.sort((a, b) => a - b)
  const hist = (v, lo, hi, n = 10) => { const h = new Array(n).fill(0); for (const x of v) h[Math.min(n - 1, Math.max(0, Math.floor((x - lo) / (hi - lo) * n)))]++; return h.map(c => c / Math.max(1, v.length)) }
  const mean = v => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length)
  return { value: { mean: mean(Ls), p10: pct(Ls, 0.1), p50: pct(Ls, 0.5), p90: pct(Ls, 0.9), hist: hist(Ls, 0, 1) },
    chroma: { mean: mean(Cs), p50: pct(Cs, 0.5), p90: pct(Cs, 0.9), hist: hist(Cs, 0, 0.25) }, edges: mean(grad) }
}
const emd = (a, b, width) => { let s = 0, c = 0; for (let i = 0; i < a.length; i++) { c += a[i] - b[i]; s += Math.abs(c) } return s * width / a.length }

/** Build our creature for matching: a light mesh for the search, labels per triangle. */
export function prepare(genome, quality = 'herd') {
  const plan = grow(genome), mesh = buildBody(plan, quality), reg = vertexRegions(plan, mesh)
  const tri = new Uint8Array(mesh.index.length / 3)
  for (let i = 0; i < tri.length; i++) tri[i] = reg[mesh.index[i * 3]]
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], P = mesh.position
  for (let i = 0; i < P.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], P[i]); hi[k] = Math.max(hi[k], P[i]) }
  return { plan, mesh, pos: P, index: mesh.index, tri, mid: lo.map((v, i) => (v + hi[i]) / 2), size: Math.max(...sub(hi, lo)) }
}

/** Full comparison. Returns numbers and an RGB sheet: painting, ours from its camera, overlay. */
export function match({ genome, paintPath, W = 384, H = 288, quality = OUTLINE, finalQuality = 'game', behind = false, pin = {}, free = false }) {
  const known = PAINTING_VIEW[genome.clade]
  if (!free && known && pin.yaw === undefined) pin = { ...pin, yaw: known.yaw }
  const t0 = performance.now(), pimg = readPng(paintPath)
  const Ms = cutout(pimg, 192, 144)
  const model = prepare(genome, quality)
  const t1 = performance.now(), best = solveCamera(model, Ms, 192, 144, { behind, pin, ...viewLimits(known, free) }), t2 = performance.now()
  // final pass at full working size
  const big = shrink(pimg, W, H), M = cutout(pimg, W, H), target = moments(M, W)
  const fin = fit(model, best.angles, target, W, H, M, { ...best.adj, dx: best.adj.dx * W / 192, dy: best.adj.dy * H / 144 })
  const cam = fin.cam, lab = fin.img
  const fwd = dot(cam.right, [0, 0, 1]) >= 0 ? 1 : -1
  const regions = regionReport(lab, M, W, H, fwd)
  // IoU of core (trunk, neck, head, tail, crest) and of limbs
  const near = voronoi(lab, W, H), split = which => { let i = 0, u = 0; for (let k = 0; k < W * H; k++) { if (which(near[k] - 1) !== true) continue; const a = lab[k] > 0, b = M[k] > 0; if (a && b) i++; if (a || b) u++ } return u ? i / u : 0 }
  const iouAll = iou(lab, M), iouCore = split(r => CORE.has(r)), iouLimbs = split(r => r === 4)
  // our colour render from the same camera
  const fmodel = finalQuality === quality ? model : prepare(genome, finalQuality)
  Object.assign(fmodel.mesh, paint(fmodel.plan, fmodel.mesh))
  const ours = render(fmodel.mesh, { dir: cam.dir, up: cam.up, target: cam.target, height: cam.height, dist: cam.dist, ground: fmodel.plan.grounded ? 0 : undefined }, W, H, 'color')
  const ourMask = labels(fmodel.pos, fmodel.index, fmodel.tri, cam, W, H)
  const bigBytes = new Uint8Array(W * H * 3); for (let i = 0; i < bigBytes.length; i++) bigBytes[i] = Math.round(big.rgb[i])
  const cp = colourStats(bigBytes, M, W, H), co = colourStats(ours, ourMask, W, H)
  const colour = {
    painting: cp, ours: co,
    valueShift: co.value.mean - cp.value.mean, chromaRatio: co.chroma.mean / Math.max(1e-4, cp.chroma.mean),
    valueEmd: emd(co.value.hist, cp.value.hist, 1), chromaEmd: emd(co.chroma.hist, cp.chroma.hist, 0.25),
    detail: co.edges / Math.max(1e-6, cp.edges)
  }
  // sheet
  const out = new Uint8Array(W * 3 * H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, o = i * 3, put = (col, c) => { const q = (y * W * 3 + col * W + x) * 3; out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2] }
    put(0, [bigBytes[o], bigBytes[o + 1], bigBytes[o + 2]])
    put(1, [ours[o], ours[o + 1], ours[o + 2]])
    const a = M[i], b = lab[i] > 0, g = lum(bigBytes[o], bigBytes[o + 1], bigBytes[o + 2]) * 0.5
    put(2, a && b ? [g + 40, g + 40, g + 40] : a ? [235, 60, 150] : b ? [40, 200, 235] : [g * 0.6, g * 0.6, g * 0.6])
  }
  // our outline in white over the overlay
  const edge = outline(lab, W, H)
  for (let k = 0; k < edge.length; k += 2) { const q = (edge[k + 1] * W * 3 + 2 * W + edge[k]) * 3; out[q] = out[q + 1] = out[q + 2] = 255 }
  const deg = 180 / Math.PI
  return {
    camera: { yaw: best.angles.yaw * deg, pitch: best.angles.pitch * deg, roll: best.angles.roll * deg, fov: best.angles.fov * deg, distance: cam.dist, target: cam.target, facing: fwd > 0 ? 'right' : 'left' },
    iou: { all: iouAll, core: iouCore, limbs: iouLimbs }, regions, colour,
    ms: { build: t1 - t0, search: t2 - t1, total: performance.now() - t0 },
    // for tools that draw more from the same camera: camera in world terms, our labels and the painting's mask at W x H, the painted mesh
    view: { dir: cam.dir, up: cam.up, right: cam.right, target: cam.target, height: cam.height, dist: cam.dist }, labels: lab, mask: M, size: [W, H], model: fmodel,
    sheet: { width: W * 3, height: H, rgb: out }
  }
}

/** Plain-language summary of a match result. */
export function describe(r) {
  const f = v => v.toFixed(2), p = v => `${(v * 100).toFixed(0)}%`, lines = []
  const c = r.camera
  lines.push(`camera: yaw ${c.yaw.toFixed(0)}, pitch ${c.pitch.toFixed(0)}, roll ${c.roll.toFixed(0)}, fov ${c.fov.toFixed(0)} deg, distance ${c.distance.toFixed(2)} m, head faces ${c.facing}`)
  lines.push(`outline overlap (IoU): all ${f(r.iou.all)}, trunk+head+tail ${f(r.iou.core)}, limbs ${f(r.iou.limbs)}`)
  for (const e of r.regions) for (const w of e.words) lines.push(`  ${w}`)
  const k = r.colour
  lines.push(`value: ours mean ${f(k.ours.value.mean)} vs ${f(k.painting.value.mean)} (${k.valueShift > 0 ? 'lighter' : 'darker'} by ${f(Math.abs(k.valueShift))}), spread p10-p90 ${f(k.ours.value.p10)}-${f(k.ours.value.p90)} vs ${f(k.painting.value.p10)}-${f(k.painting.value.p90)}`)
  lines.push(`chroma: ours mean ${k.ours.chroma.mean.toFixed(3)} vs ${k.painting.chroma.mean.toFixed(3)} (${p(k.chromaRatio)} of painting), p90 ${k.ours.chroma.p90.toFixed(3)} vs ${k.painting.chroma.p90.toFixed(3)}`)
  lines.push(`surface detail (edge density inside the outline): ours ${p(k.detail)} of painting`)
  lines.push(`took ${(r.ms.total / 1000).toFixed(1)} s (build ${(r.ms.build / 1000).toFixed(1)}, camera ${(r.ms.search / 1000).toFixed(1)})`)
  return lines.join('\n')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = {}
  for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); const v = process.argv[i + 1]; if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++ } }
  const clade = args.clade ?? 'sicklecrest'
  await loadClade(clade)
  const genome = resolveGenome({ clade, archetype: args.archetype, seed: +(args.seed ?? 1) })
  const paintPath = args.paint ?? `${homedir()}/xeno/concepts/${clade}.png`
  const r = match({ genome, paintPath, quality: args.quality ?? OUTLINE, finalQuality: args.final ?? 'game', free: !!args.free, behind: !!args.behind, pin: Object.fromEntries(['yaw', 'pitch', 'fov'].filter(k => args[k] !== undefined).map(k => [k, +args[k]])) })
  const out = args.out ?? `${homedir()}/xeno/out/lookdev/match-${clade}.png`
  mkdirSync(dirname(out), { recursive: true })
  png(out, r.sheet.width, r.sheet.height, r.sheet.rgb)
  if (args.json) { const { sheet, labels, mask, model, ...rest } = r; console.log(JSON.stringify(rest, null, 1)) }
  else console.log(`${clade}/${genome.archetype} seed ${genome.seed}\n${describe(r)}\nwrote ${out}`)
}
