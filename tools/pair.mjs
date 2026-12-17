#!/usr/bin/env node
// One sheet to judge a creature against its concept painting, all from the painting's camera:
//   painting            | ours, colour               | ours, clay
//   head: painting, ours | flank: painting, ours     | skin swatch, one relief texel per pixel: colour, clay
//   node tools/pair.mjs --clade sicklecrest [--archetype a] [--seed 2] [--paint file.png] [--out file.png]
//     [--yaw deg] [--pitch deg] [--fov deg] [--free] [--behind]   as in match.mjs
//     [--quality hero|game]   the mesh judged (default hero)
//     [--face]   a face sheet instead: the painting's head, ours from its camera in colour and clay,
//                then ours face on, from the side in clay, and a low three-quarter close-up
import { homedir } from 'node:os'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { match, describe, loadClade, shrink, voronoi, REGIONS } from './match.mjs'
import { render, readPng, png } from './raster.mjs'
import { resolveGenome } from '../src/genome/genome.js'
import { norm, cross } from '../src/core/math.js'

const TW = 480, TH = 360

// Bilinear crop of an RGB byte image: window [x0, x0 + w) x [y0, y0 + h) into W x H.
function crop(img, x0, y0, w, h, W, H) {
  const out = new Uint8Array(W * H * 3), { width: iw, height: ih, rgb } = img
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(iw - 1.001, Math.max(0, x0 + (x + 0.5) / W * w - 0.5)), sy = Math.min(ih - 1.001, Math.max(0, y0 + (y + 0.5) / H * h - 0.5))
    const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy
    for (let j = 0; j < 3; j++) {
      const a = rgb[(iy * iw + ix) * 3 + j], b = rgb[(iy * iw + ix + 1) * 3 + j], c = rgb[((iy + 1) * iw + ix) * 3 + j], d = rgb[((iy + 1) * iw + ix + 1) * 3 + j]
      out[(y * W + x) * 3 + j] = Math.round((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy)
    }
  }
  return out
}

/** Place a W x H image into a sheet at tile column cx, row cy, with an x offset in pixels. */
function put(sheet, SW, img, W, H, ox, oy) {
  for (let y = 0; y < H; y++) sheet.set(img.subarray(y * W * 3, (y + 1) * W * 3), ((oy + y) * SW + ox) * 3)
}

// Window round one region of our label image, as a box of the given aspect (width / height) in label pixels; null when absent.
function windowOf(lab, LW, LH, region, grow = 1.6, aspect = 2 / 3) {
  const id = REGIONS.indexOf(region) + 1
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, sx = 0, sy = 0, n = 0
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) if (lab[y * LW + x] === id) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += x; sy += y; n++ }
  if (n < 6) return null
  const h = Math.max(24, (y1 - y0 + 1) * grow, (x1 - x0 + 1) * grow / aspect)
  return { cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, h, mx: sx / n + 0.5, my: sy / n + 0.5 }
}

/** Render ours for a window of the matched camera, and crop the painting round its own version of the region. */
// ownScale frames the painting's crop on its own region size, so faces compare detail for detail.
function closeUp(r, img, win, W, H, pwin = win, mode = 'color', ownScale = false) {
  const [LW, LH] = r.size, v = r.view, k = LH / v.height, s = img.height / LH
  const ph = ownScale && pwin.h ? pwin.h : win.h, w = ph * W / H
  const paint = crop(img, (pwin.cx - w / 2) * s, (pwin.cy - ph / 2) * s, w * s, ph * s, W, H)
  const dx = (win.cx - LW / 2) / k, dy = -(win.cy - LH / 2) / k
  const target = v.target.map((t, i) => t + v.right[i] * dx + v.up[i] * dy)
  const ours = render(r.model.mesh, { dir: v.dir, up: v.up, target, height: win.h / k, dist: v.dist, shadow: r.model.size * 1.9 }, W, H, mode)
  return [paint, ours]
}

/** A patch of flank skin seen square on, sized so one texel of the first relief map is about one pixel. */
function swatch(r, W, H, mode) {
  const { plan, mesh } = r.model
  const spine = plan.chains.filter(c => c.role === 'spine' && c.build !== 'bones')
  const c = (spine.length ? spine : plan.chains).reduce((a, b) => b.radiusAt(0.5) > a.radiusAt(0.5) ? b : a)
  const fr = c.frame(0.5), at = c.skin(0.5, Math.PI / 2), out = norm(fr.side)
  const unit = 0.14 * (plan.bodyLength ?? r.model.size), rep = mesh.reliefs?.[0]?.repeat ?? 1
  const height = H * unit / (rep * 256)
  const up = Math.abs(out[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]
  return render(mesh, { dir: out, up: norm(cross(out, cross(up, out))), target: at, height, dist: height * 6, shadow: r.model.size * 1.9 }, W, H, mode)
}

/**
 * Face sheet, for close-up work at full size. Top: the painting's head, ours from the painting's
 * camera in colour and in clay. Bottom: ours face on, from the side in clay, and a low three-quarter
 * close-up as a film camera would take it.
 */
export function faceSheet({ genome, paintPath, size = 520, ...opts }) {
  const r = match({ genome, paintPath, ...opts }), img = readPng(paintPath), S = size, SW = S * 3, SH = S * 2, sheet = new Uint8Array(SW * SH * 3).fill(24)
  const [LW, LH] = r.size, near = voronoi(r.labels, LW, LH), plab = near.map((v, i) => r.mask[i] ? v : 0)
  const head = windowOf(r.labels, LW, LH, 'head', 1.5, 1) ?? windowOf(r.labels, LW, LH, 'trunk', 0.5, 1), phead = windowOf(plab, LW, LH, 'head', 1.5, 1) ?? head
  if (head) {
    const [a, b] = closeUp(r, img, head, S, S, phead, 'color', true), [, c] = closeUp(r, img, head, S, S, phead, 'clay')
    put(sheet, SW, a, S, S, 0, 0); put(sheet, SW, b, S, S, S, 0); put(sheet, SW, c, S, S, S * 2, 0)
  }
  const { plan, mesh } = r.model, hc = plan.chains.find(c => c.role === 'head') ?? plan.chains[0]
  const a = hc.point(0), b = hc.point(1), R = Math.max(hc.radiusAt(0), hc.radiusAt(0.5), hc.radiusAt(1))
  const target = a.map((v, i) => (v + b[i]) / 2), height = (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + R * 2) * 1.3
  const fwd = norm([b[0] - a[0], 0, b[2] - a[2]].map((v, i) => i === 2 && Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2]) < 1e-6 ? 1 : v))
  const side = norm(cross([0, 1, 0], fwd)).map(v => -v)
  const views = [
    [[fwd[0], 0.12, fwd[2]], 'color', 3.2],
    [[side[0], 0.05, side[2]], 'clay', 3.2],
    [[fwd[0] * 0.8 + side[0] * 0.6, -0.12, fwd[2] * 0.8 + side[2] * 0.6], 'color', 2.2]
  ]
  views.forEach(([dir, mode, d], i) => put(sheet, SW, render(mesh, { dir, target, height, dist: height * d, shadow: r.model.size * 1.9 }, S, S, mode), S, S, S * i, S))
  return { width: SW, height: SH, rgb: sheet, result: r }
}

/** Build the pair sheet. Returns { width, height, rgb, result } where result is match()'s. */
export function pairSheet({ genome, paintPath, ...opts }) {
  const r = match({ genome, paintPath, ...opts }), img = readPng(paintPath), SW = TW * 3, SH = TH * 2, sheet = new Uint8Array(SW * SH * 3).fill(24)
  const pimg = shrink(img, TW, TH), pb = new Uint8Array(TW * TH * 3)
  for (let i = 0; i < pb.length; i++) pb[i] = Math.round(pimg.rgb[i])
  put(sheet, SW, pb, TW, TH, 0, 0)
  const v = r.view, view = { ...v, ground: r.model.plan.grounded ? 0 : undefined, shadow: r.model.size * 1.9 }
  put(sheet, SW, render(r.model.mesh, view, TW, TH, 'color'), TW, TH, TW, 0)
  put(sheet, SW, render(r.model.mesh, view, TW, TH, 'clay'), TW, TH, TW * 2, 0)
  const [LW, LH] = r.size, half = TW / 2
  // the painting's regions: its outline, each pixel named after the nearest region of ours
  const near = voronoi(r.labels, LW, LH), plab = near.map((v, i) => r.mask[i] ? v : 0)
  const head = windowOf(r.labels, LW, LH, 'head') ?? windowOf(r.labels, LW, LH, 'trunk', 0.5), phead = windowOf(plab, LW, LH, 'head') ?? head
  if (head) { const [a, b] = closeUp(r, img, head, half, TH, phead); put(sheet, SW, a, half, TH, 0, TH); put(sheet, SW, b, half, TH, half, TH) }
  const trunk = windowOf(r.labels, LW, LH, 'trunk'), ptrunk = windowOf(plab, LW, LH, 'trunk') ?? trunk
  if (trunk) {
    const win = { cx: trunk.mx, cy: trunk.my, h: Math.max(24, trunk.h / 1.6 * 0.45) }
    const [a, b] = closeUp(r, img, win, half, TH, { cx: ptrunk.mx, cy: ptrunk.my }); put(sheet, SW, a, half, TH, TW, TH); put(sheet, SW, b, half, TH, TW + half, TH)
  }
  put(sheet, SW, swatch(r, half, TH, 'color'), half, TH, TW * 2, TH)
  put(sheet, SW, swatch(r, half, TH, 'clay'), half, TH, TW * 2 + half, TH)
  // thin separators between halves and tiles
  for (let y = 0; y < SH; y++) for (const x of [TW, TW * 2, half, TW + half, TW * 2 + half]) if (y >= TH || x % TW === 0) sheet.fill(24, (y * SW + x) * 3, (y * SW + x) * 3 + 3)
  for (let x = 0; x < SW; x++) sheet.fill(24, (TH * SW + x) * 3, (TH * SW + x) * 3 + 3)
  return { width: SW, height: SH, rgb: sheet, result: r }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = {}
  for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); const v = process.argv[i + 1]; if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++ } }
  const clade = args.clade ?? 'sicklecrest'
  await loadClade(clade)
  const genome = resolveGenome({ clade, archetype: args.archetype, seed: +(args.seed ?? 1) })
  const pin = Object.fromEntries(['yaw', 'pitch', 'fov'].filter(k => args[k] !== undefined).map(k => [k, +args[k]]))
  const t0 = performance.now()
  const opts = { genome, paintPath: args.paint ?? `${homedir()}/xeno/concepts/${clade}.png`, behind: !!args.behind, free: !!args.free, pin, finalQuality: args.quality ?? 'hero' }
  const s = args.face ? faceSheet(opts) : pairSheet(opts)
  const out = args.out ?? `${homedir()}/xeno/out/lookdev/${args.face ? 'face' : 'pair'}-${clade}.png`
  mkdirSync(dirname(out), { recursive: true })
  png(out, s.width, s.height, s.rgb)
  console.log(`${clade}/${genome.archetype} seed ${genome.seed}\n${describe(s.result)}\npair sheet in ${((performance.now() - t0) / 1000).toFixed(1)} s\nwrote ${out}`)
}
