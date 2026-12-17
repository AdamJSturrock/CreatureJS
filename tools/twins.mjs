#!/usr/bin/env node
// How alike are random animals to the eye? Draws fresh wild animals small, from the side, the front and
// the head, and compares what a viewer sees: the outline, where the mass sits, the head's shape, how many
// legs, wings and arms stand out, the colours and the pattern. Not the design's numbers.
//
//   node tools/twins.mjs --from 61000 --count 200 --out out/twins
//     --sheet 100     also draw the first 100 from the side, ten by ten (sheet.png)
//     --pairs 12      draw the closest twin pairs side by side (pairs.png)
//     --cut 0.65      distance under which two animals count as one kind (calibrated by eye with --calibrate)
//     --quality herd  mesh quality
//     --load 1        reuse features.json from --out instead of drawing again; --rescale 1 prints group medians
//     --calibrate 1   draw pairs just below and just above the cut (below-cut.png, above-cut.png)
//
// Prints: kinds an eye would count per 100, the most common look and its share, and the closest pairs.
// Writes report.json with every animal's nearest twin.

import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, frameView, png, text } from './raster.mjs'
import { resolveGenome, grow } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { wild } from '../src/wild/judge.js'
import '../src/wild/index.js'

const args = { from: '61000', count: '200', out: 'out/twins', cut: '0.65', pairs: '12', quality: 'herd' }
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
const N = +args.count, FROM = +args.from, CUT = +args.cut
mkdirSync(args.out, { recursive: true })

// --- looking -----------------------------------------------------------------------------------

const GRID = 20, HEAD = 14
// sRGB bytes to OKLab
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
function lab(r, g, b) {
  r = lin(r); g = lin(g); b = lin(b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

/** A silhouette cropped to its box and fitted, aspect kept, into a square grid of coverage values. */
function shapeGrid(img, W, H, n) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (img[(y * W + x) * 3] < 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const g = new Float32Array(n * n)
  if (x1 < 0) return { g, aspect: 1, box: null }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, s = Math.max(bw, bh) / n, ox = (n * s - bw) / 2, oy = (n * s - bh) / 2
  const hits = new Float32Array(n * n)
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const gx = Math.min(n - 1, Math.floor((x - x0 + ox) / s)), gy = Math.min(n - 1, Math.floor((y - y0 + oy) / s))
    hits[gy * n + gx]++
    if (img[(y * W + x) * 3] < 128) g[gy * n + gx]++
  }
  for (let i = 0; i < n * n; i++) g[i] = hits[i] ? g[i] / hits[i] : 0
  return { g, aspect: bw / bh, box: [x0, y0, x1, y1] }
}

/** Mass: centroid, spread, how much sits high, and the daylight under the body, all in box units. */
function massOf(g, n) {
  let m = 0, cx = 0, cy = 0
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = g[y * n + x]; m += v; cx += v * x; cy += v * y }
  cx /= m || 1; cy /= m || 1
  let sx = 0, sy = 0, low = 0, under = 0
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = g[y * n + x]; sx += v * (x - cx) ** 2; sy += v * (y - cy) ** 2 }
  // daylight under the body: in each column, empty cells below the lowest filled cell's first run
  for (let x = 0; x < n; x++) {
    let top = -1
    for (let y = 0; y < n; y++) if (g[y * n + x] > 0.5) { top = y; break }
    if (top < 0) continue
    let gap = 0, seen = false
    for (let y = top; y < n; y++) { if (g[y * n + x] > 0.5) { if (gap) seen = true } else if (!seen) gap++ }
    under += seen ? gap : 0
  }
  for (let y = n >> 1; y < n; y++) for (let x = 0; x < n; x++) low += g[y * n + x]
  return [cx / n, cy / n, Math.sqrt(sx / (m || 1)) / n, Math.sqrt(sy / (m || 1)) / n, m / (n * n), low / (m || 1), under / (n * n)]
}

/** Colour and pattern from the unpainted-light render: back and belly in OKLab, contrast at two scales. */
function colourOf(alb, sil, W, H) {
  const L = new Float32Array(W * H).fill(NaN), A = [], B = []
  let n = 0, top = [0, 0, 0, 0], bot = [0, 0, 0, 0], y0 = H, y1 = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (sil[(y * W + x) * 3] < 128) { y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const mid = (y0 + y1) / 2
  const chroma = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3
    if (sil[o] >= 128) continue
    const c = lab(alb[o], alb[o + 1], alb[o + 2]), t = y < mid ? top : bot
    t[0] += c[0]; t[1] += c[1]; t[2] += c[2]; t[3]++
    L[y * W + x] = c[0]; A.push(c[1]); B.push(c[2]); n++
    chroma.push(Math.hypot(c[1], c[2]))
  }
  for (const t of [top, bot]) for (let k = 0; k < 3; k++) t[k] /= t[3] || 1
  // contrast: fine (pixel minus its 5x5 mean) and broad (5x5 means across the body)
  let fine = 0, broad = 0, fn = 0, mean = 0
  const blur = new Float32Array(W * H).fill(NaN)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!Number.isFinite(L[y * W + x])) continue
    let s = 0, k = 0
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const v = L[(y + j) * W + x + i]; if (y + j >= 0 && y + j < H && x + i >= 0 && x + i < W && Number.isFinite(v)) { s += v; k++ } }
    blur[y * W + x] = s / k; fine += (L[y * W + x] - s / k) ** 2; fn++; mean += s / k
  }
  mean /= fn || 1
  for (let i = 0; i < W * H; i++) if (Number.isFinite(blur[i])) broad += (blur[i] - mean) ** 2
  chroma.sort((a, b) => a - b)
  const c90 = chroma[Math.floor(chroma.length * 0.9)] ?? 0
  return { top: top.slice(0, 3), bot: bot.slice(0, 3), fine: Math.sqrt(fine / (fn || 1)), broad: Math.sqrt(broad / (fn || 1)), c90 }
}

const count = (plan, roles) => plan.chains.filter(c => roles.includes(c.role) && !/\.(R)$/.test(c.name)).length

/** Everything the eye takes in about one animal. */
function look(seed) {
  const d = wild(seed), plan = grow(resolveGenome({ clade: 'wild', seed, size: d.size })), mesh = buildBody(plan, args.quality)
  Object.assign(mesh, paint(plan, mesh))
  const W = 96, H = 64
  const side = render(mesh, frameView(mesh, plan, 'side', W / H), W, H, 'silhouette')
  const albedo = render(mesh, frameView(mesh, plan, 'side', W / H), W, H, 'albedo')
  const front = render(mesh, frameView(mesh, plan, 'front', 1), 48, 48, 'silhouette')
  const hasHead = plan.chains.some(c => c.role === 'head')
  const head = hasHead ? render(mesh, frameView(mesh, plan, 'head-side', 1), 40, 40, 'silhouette') : null
  const headF = hasHead ? render(mesh, frameView(mesh, plan, 'head-front', 1), 40, 40, 'silhouette') : null
  const S = shapeGrid(side, W, H, GRID), F = shapeGrid(front, 48, 48, 12)
  const hS = head ? shapeGrid(head, 40, 40, HEAD) : { g: new Float32Array(HEAD * HEAD), aspect: 1 }, hF = headF ? shapeGrid(headF, 40, 40, 10) : { g: new Float32Array(100), aspect: 1 }
  // the head's size in the whole animal: head chain length over the body's longest extent
  const hc = plan.chains.find(c => c.role === 'head'), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  for (let i = 0; i < mesh.position.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], mesh.position[i]); hi[k] = Math.max(hi[k], mesh.position[i]) }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
  const hl = hc ? Math.hypot(...[0, 1, 2].map(k => hc.point(1)[k] - hc.point(0)[k])) * plan.unit + 2 * hc.radiusAt(0.4) * plan.unit : 0
  const C = colourOf(albedo, side, W, H)
  const legs = plan.contacts.length, wings = count(plan, ['wing']), arms = count(plan, ['arm']), fins = count(plan, ['fin']), tent = count(plan, ['tentacle'])
  return {
    seed, plan: d.plan, whole: d.modules.find(u => u.slot === 'whole')?.id ?? 'plan', recipe: d.recipe ?? null, head: d.head?.family ?? null,
    outline: [...S.g, ...F.g], aspect: [Math.log(S.aspect), Math.log(F.aspect)], mass: massOf(S.g, GRID),
    face: [...hS.g, ...hF.g, Math.log(hS.aspect), Math.min(1, hl / ext) * 3],
    limbs: [Math.min(legs, 10) / 4, Math.min(wings, 2), Math.min(arms, 4) / 2, Math.min(fins, 4) / 4, Math.min(tent, 10) / 5, (hi[1] - lo[1]) / ext],
    colour: [...C.top, ...C.bot, C.c90].map((v, i) => i === 0 || i === 3 ? v : v * 2.5), pattern: [C.fine * 6, C.broad * 3],
    mesh, planObj: plan
  }
}

// --- comparing ---------------------------------------------------------------------------------

// What the eye weighs most: the outline, then head and limbs, then colour, mass and pattern.
const GROUPS = { outline: 0.38, aspect: 0.06, mass: 0.1, face: 0.18, limbs: 0.14, colour: 0.09, pattern: 0.05 }
// Each group's distances are divided by a fixed scale: the median distance between two animals of the
// first measured set (seeds 61000 to 61199, before recipes). Fixed, so a more varied set measures as one.
// --rescale prints the medians of the set in hand.
const SCALE = { outline: 9.2, aspect: 1.46, mass: 0.27, face: 9.1, limbs: 1.12, colour: 0.19, pattern: 0.12 }
const l2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s) }

function distances(list) {
  const n = list.length, D = Array.from({ length: n }, () => new Float32Array(n))
  if (args.rescale) {
    const med = {}
    for (const g in GROUPS) {
      const v = []
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) v.push(l2(list[i][g], list[j][g]))
      v.sort((a, b) => a - b); med[g] = +v[v.length >> 1].toFixed(3)
    }
    console.log('median distance per group:', JSON.stringify(med))
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let s = 0
    for (const g in GROUPS) s += GROUPS[g] * Math.min(2, l2(list[i][g], list[j][g]) / SCALE[g])
    D[i][j] = D[j][i] = s
  }
  return D
}

/** Kinds: average-linkage clusters cut at CUT. Returns lists of indices, biggest first. */
function kinds(D, idx) {
  let cl = idx.map(i => [i])
  const link = (a, b) => { let s = 0; for (const i of a) for (const j of b) s += D[i][j]; return s / (a.length * b.length) }
  for (;;) {
    let best = Infinity, bi = -1, bj = -1
    for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const v = link(cl[i], cl[j]); if (v < best) { best = v; bi = i; bj = j } }
    if (best > CUT || bi < 0) break
    cl[bi] = cl[bi].concat(cl[bj]); cl.splice(bj, 1)
  }
  return cl.sort((a, b) => b.length - a.length)
}

// --- run ---------------------------------------------------------------------------------------

const cache = join(args.out, 'features.json')
let list = []
if (args.load) list = JSON.parse(readFileSync(cache, 'utf8'))
else {
  const t0 = performance.now()
  for (let s = FROM; list.length < N && s < FROM + N * 2; s++) {
    try { const { mesh, planObj, ...f } = look(s); list.push(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, ArrayBuffer.isView(v) ? [...v] : v]))) } catch (e) { console.log(s, 'failed:', e.message.slice(0, 100)) }
  }
  console.log(`looked at ${list.length} animals in ${((performance.now() - t0) / 1000).toFixed(0)} s`)
  writeFileSync(cache, JSON.stringify(list))
}
const D = distances(list), n = list.length
const near = list.map((a, i) => { let m = Infinity, k = -1; for (let j = 0; j < n; j++) if (j !== i && D[i][j] < m) { m = D[i][j]; k = j } return { i, j: k, d: m } })
const per100 = []
for (let s = 0; s + 100 <= n; s += 100) per100.push(kinds(D, Array.from({ length: 100 }, (_, k) => s + k)))
const all = kinds(D, list.map((_, i) => i))
const label = c => { const o = {}; for (const i of c) { const k = `${list[i].plan}/${list[i].recipe ?? list[i].whole}`; o[k] = (o[k] ?? 0) + 1 } return Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') }
const nd = near.map(x => x.d).sort((a, b) => a - b)
console.log(`cut ${CUT}. nearest twin distance: tenth ${nd[Math.floor(n * 0.1)].toFixed(3)}, middle ${nd[n >> 1].toFixed(3)}, ninetieth ${nd[Math.floor(n * 0.9)].toFixed(3)}`)
for (const [k, cl] of per100.entries()) {
  console.log(`animals ${k * 100 + 1} to ${k * 100 + 100}: ${cl.length} kinds; most common look ${cl[0].length} in 100 (${label(cl[0])}); next ${cl[1]?.length ?? 0} (${cl[1] ? label(cl[1]) : ''}), ${cl[2]?.length ?? 0} (${cl[2] ? label(cl[2]) : ''})`)
}
console.log(`all ${n}: ${all.length} kinds, biggest ${all[0].length} (${label(all[0])})`)

// pairs: the closest twins, each pair once
const seen = new Set(), pairs = []
for (const x of [...near].sort((a, b) => a.d - b.d)) { const k = [x.i, x.j].sort((a, b) => a - b).join(); if (!seen.has(k)) { seen.add(k); pairs.push(x) } }
const P = Math.min(+args.pairs, pairs.length)
console.log('closest pairs:', pairs.slice(0, P).map(p => `${list[p.i].seed}~${list[p.j].seed} ${p.d.toFixed(3)}`).join(', '))

// drawing grows the animals again, one at a time
const tileW = 240, tileH = 160
function draw(rgb, W, seed, x, y, note) {
  const d = wild(seed), plan = grow(resolveGenome({ clade: 'wild', seed, size: d.size })), mesh = buildBody(plan, args.quality)
  Object.assign(mesh, paint(plan, mesh))
  const img = render(mesh, frameView(mesh, plan, 'side', tileW / tileH), tileW, tileH, 'color')
  for (let r = 0; r < tileH; r++) rgb.set(img.subarray(r * tileW * 3, (r + 1) * tileW * 3), ((y + r) * W + x) * 3)
  text(rgb, W, rgb.length / 3 / W, x + 4, y + 4, note, [235, 235, 235], 1)
}
function pairSheet(file, list2) {
  if (!list2.length) return
  const W = tileW * 4, H = tileH * Math.ceil(list2.length / 2), rgb = new Uint8Array(W * H * 3).fill(30)
  list2.forEach((p, k) => {
    const x = (k % 2) * tileW * 2, y = Math.floor(k / 2) * tileH
    draw(rgb, W, list[p.i].seed, x, y, `${list[p.i].seed} ${p.d.toFixed(2)}`); draw(rgb, W, list[p.j].seed, x + tileW, y, `${list[p.j].seed}`)
  })
  png(join(args.out, file), W, H, rgb)
}
if (P) pairSheet('pairs.png', pairs.slice(0, P))
// pairs either side of the cut, to calibrate it by eye: below it should look like one kind, above like two
if (args.calibrate) {
  const all2 = []
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) all2.push({ i, j, d: D[i][j] })
  const pick = (lo, hi) => { const r = all2.filter(p => p.d > lo && p.d < hi); const out = []; for (let k = 0; k < 6 && r.length; k++) out.push(r[Math.floor((k + 0.5) / 6 * r.length)]); return out }
  pairSheet('below-cut.png', pick(CUT - 0.06, CUT - 0.01))
  pairSheet('above-cut.png', pick(CUT + 0.01, CUT + 0.06))
}
if (args.sheet) {
  const k = Math.min(+args.sheet, n), cols = 10, W = tileW * cols, H = tileH * Math.ceil(k / cols), rgb = new Uint8Array(W * H * 3).fill(30)
  const kindOf = new Map(); per100[0]?.forEach((c, ci) => c.forEach(i => kindOf.set(i, ci)))
  for (let i = 0; i < k; i++) draw(rgb, W, list[i].seed, (i % cols) * tileW, Math.floor(i / cols) * tileH, `${list[i].seed} K${kindOf.get(i) ?? '-'}`)
  png(join(args.out, 'sheet.png'), W, H, rgb)
}
writeFileSync(join(args.out, 'report.json'), JSON.stringify({
  from: FROM, count: n, cut: CUT, kinds: per100.map(c => c.length), biggest: per100.map(c => c[0].length),
  animals: near.map(x => ({ seed: list[x.i].seed, plan: list[x.i].plan, whole: list[x.i].whole, recipe: list[x.i].recipe, head: list[x.i].head, twin: list[x.j].seed, d: +x.d.toFixed(4) }))
}, null, 1))
