#!/usr/bin/env node
// Survey random wild creatures in bulk: one picture of up to 60 of them, and a report per creature of
// what a reviewer would call broken: geometry, hidden eyes, flat value and missing detail. The flags are
// written on each tile, so a sheet can be read at a glance.
//   node tools/survey.mjs --from 300 [--count 60] [--cols 10] [--tile 256x192] [--mode color|clay]
//     [--view quarter] [--quality game] [--out file.png] [--report file.md] [--closeups]
// --closeups also writes <out>-close.png: each creature's head in colour and flank in clay, as the checks saw them.
// --quick checks geometry and paint only (no eye or close-up renders), for a fast sheet of 60.
// Flags: GEO broken geometry (floating, unrooted or stabbing parts, holes, stray strands, feet off the
// ground), EYE eyes hidden, missing or lost in the face, VAL flat or backdrop-coloured values,
// DET missing middle and fine detail.
import { homedir } from 'node:os'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { render, frameView, png, text, BACKDROP } from './raster.mjs'
import { labels, camera, oklab } from './match.mjs'
import { resolveGenome, grow } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { SLOT } from '../src/body/sink.js'
import { norm, cross, sub } from '../src/core/math.js'

/** Thresholds for the flags. Values are OKLab lightness; detail is mean high-pass energy per pixel. */
export const LIMITS = { eyeOpen: 0.12, eyeContrast: 0.06, valueSpread: 0.12, paintSpread: 0.07, backdrop: 0.05, fine: 0.008, middle: 0.012, stray: 0.75, float: 0.03, sink: 0.06 }

const bgL = oklab(...BACKDROP.map(v => Math.round(v * 255)))[0]

/** Load the wild generator, or nothing when it is missing. */
export async function loadWild() {
  await import('../src/wild/wild.js')
  return (await import('../src/wild/invent.js')).invent
}

/** Grow, build and paint one wild creature as the lead's sheets do. */
export function wildCreature(seed, invent, quality = 'game') {
  const d = invent(seed)
  const plan = grow(resolveGenome({ clade: 'wild', seed, size: d.size, variation: 0.4 })), mesh = buildBody(plan, quality)
  Object.assign(mesh, paint(plan, mesh))
  return { plan, mesh, design: d }
}

// Triangles of each eye part: Map part -> [triangle offsets].
function eyeTriangles(mesh) {
  const eyes = new Map()
  for (const g of mesh.groups ?? []) if (g.slot === SLOT.eye) for (let i = g.start; i < g.start + g.count; i += 3) {
    const p = mesh.part?.[mesh.index[i]] ?? -1
    if (!eyes.has(p)) eyes.set(p, [])
    eyes.get(p).push(i)
  }
  return eyes
}

// How much of one eye shows from a direction, in units of a full disc of the eye's radius.
function eyeShare(mesh, tris, centre, rad, dir) {
  const f = norm(dir), right = norm(cross(Math.abs(f[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], f)), up = cross(f, right)
  const cam = { dir: f, right, up, target: centre, height: rad * 5, dist: rad * 80 }, n = mesh.index.length / 3
  const lab = new Uint8Array(n)
  for (const t of tris) lab[t / 3] = 1
  const all = labels(mesh.position, mesh.index, lab, cam, 40, 40)
  let a = 0
  for (let i = 0; i < all.length; i++) if (all[i] === 2) a++
  return a / (Math.PI * 64)
}

// Lightness detail inside a mask (eroded by 6 px) in two bands: fine (pixel-scale relief: scales, pores,
// cracks) and middle (forms a few to a dozen pixels across: folds, tendons, muscle edges, plate lips).
function detailOf(rgb, mask, W, H) {
  const L = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) L[i] = oklab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])[0]
  const box = (src, r) => {
    const a = new Float32Array(W * H), b = new Float32Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const X = x + k; if (X >= 0 && X < W) { s += src[y * W + X]; n++ } } a[y * W + x] = s / n }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const Y = y + k; if (Y >= 0 && Y < H) { s += a[Y * W + x]; n++ } } b[y * W + x] = s / n }
    return b
  }
  const b1 = box(L, 1), b2 = box(L, 2), b6 = box(L, 6)
  let fine = 0, mid = 0, n = 0
  for (let y = 6; y < H - 6; y++) for (let x = 6; x < W - 6; x++) {
    const i = y * W + x
    if (!mask[i] || !mask[i - 6] || !mask[i + 6] || !mask[i - 6 * W] || !mask[i + 6 * W]) continue
    fine += Math.abs(L[i] - b1[i]); mid += Math.abs(b2[i] - b6[i]); n++
  }
  return n ? { fine: fine / n, middle: mid / n } : null
}

/**
 * Inspect one built and painted creature. Returns { flags: [...], words: [...], geometry, eyes, value, detail, tile }
 * where tile is the RGB of the requested view at tile size (so a survey renders each creature once).
 */
export function inspect(plan, mesh, { tile = [256, 192], view = 'quarter', mode = 'color', validate, quick = false } = {}) {
  const flags = new Set(), words = [], L = plan.bodyLength ?? 1, P = mesh.position, n = P.length / 3
  // ---- geometry ----
  const geometry = { problems: {} }
  for (const p of validate ? validate(plan, mesh) : []) geometry.problems[p.kind] = (geometry.problems[p.kind] ?? 0) + (p.count ?? 1)
  for (const k of ['island', 'root', 'stab', 'finite', 'mesh']) if (geometry.problems[k]) { flags.add('GEO'); words.push(`${geometry.problems[k]} ${k} problem${geometry.problems[k] > 1 ? 's' : ''}`) }
  // stray: skin far from every joint (sheets or plates that run away); strands may reach further
  const J = plan.joints.map(j => j.pos), strand = new Uint8Array(n), radial = /bell|radial/.test(plan.info?.design?.plan ?? '')
  for (const g of mesh.groups ?? []) if (g.slot === SLOT.strand) for (let i = g.start; i < g.start + g.count; i++) strand[mesh.index[i]] = 1
  let stray = 0, minY = Infinity, maxY = -Infinity
  for (let i = 0; i < n; i += 3) {
    if (strand[i] && radial) continue
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]
    let best = Infinity
    for (const q of J) { const d = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2; if (d < best) best = d }
    if (Math.sqrt(best) > LIMITS.stray * L * (strand[i] ? 2 : 1)) stray++
  }
  for (let i = 0; i < n; i++) { minY = Math.min(minY, P[i * 3 + 1]); maxY = Math.max(maxY, P[i * 3 + 1]) }
  geometry.stray = stray
  if (stray > 3) { flags.add('GEO'); words.push(`${stray * 3} vertices more than ${LIMITS.stray} body lengths from any joint`) }
  if (plan.grounded) {
    const h = Math.max(1e-6, maxY - minY)
    geometry.ground = minY / h
    if (minY > LIMITS.float * h) { flags.add('GEO'); words.push(`floats ${(minY / h * 100).toFixed(0)}% of its height above the ground`) }
    if (minY < -LIMITS.sink * h) { flags.add('GEO'); words.push(`sinks ${(-minY / h * 100).toFixed(0)}% of its height into the ground`) }
  }
  // ---- eyes ----
  const eyes = eyeTriangles(mesh), eyeReport = { count: eyes.size, visible: [], contrast: null }
  const sock = plan.sockets.eyes, head = plan.chains.find(c => c.role === 'head')
  const F = norm(sock?.dir ?? head?.dir(1) ?? [0, 0, 1]), mid = sock?.pos ?? head?.point(0.6) ?? [0, 0, 0]
  for (const [, tris] of quick ? [] : eyes) {
    const c = [0, 0, 0], vs = new Set()
    for (const t of tris) for (let k = 0; k < 3; k++) vs.add(mesh.index[t + k])
    for (const v of vs) for (let k = 0; k < 3; k++) c[k] += P[v * 3 + k] / vs.size
    let rad = 0
    for (const v of vs) rad = Math.max(rad, Math.hypot(P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2]))
    let lat = sub(c, mid); const along = lat[0] * F[0] + lat[1] * F[1] + lat[2] * F[2]
    lat = lat.map((v, i) => v - F[i] * along)
    const ll = Math.hypot(...lat); lat = ll > 1e-6 ? lat.map(v => v / ll) : [0, 1, 0]
    // from the head axis round to the eye's own side: the best of these is how open the eye is
    const share = Math.max(...[0, 30, 60, 90].map(a => eyeShare(mesh, tris, c, rad, F.map((v, i) => v * Math.cos(a * Math.PI / 180) + lat[i] * Math.sin(a * Math.PI / 180)))))
    eyeReport.visible.push(+share.toFixed(2))
  }
  if (!eyes.size && head) { flags.add('EYE'); words.push('a head with no eyes') }
  else if (!eyes.size) words.push('no head and no eyes')
  else if (!quick) {
    const best = Math.max(...eyeReport.visible)
    if (best < LIMITS.eyeOpen) { flags.add('EYE'); words.push(`eyes buried: the most open shows ${(best * 100).toFixed(0)}% of a disc its size`) }
  }
  // ---- the tile view: values ----
  const [W, H] = tile, slotLab = new Uint8Array(mesh.index.length / 3)
  for (const g of mesh.groups ?? []) slotLab.fill(g.slot, g.start / 3, (g.start + g.count) / 3)
  const look = (v, w, h, modes) => {
    const f = norm(v.dir), r = norm(cross(Math.abs(f[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], f)), cam = { ...v, dir: f, right: r, up: cross(f, r) }
    const lab = labels(P, mesh.index, slotLab, cam, w, h)
    return { lab, mask: lab.map(x => x ? 1 : 0), ...Object.fromEntries(modes.map(m => [m, render(mesh, { ...v, up: cam.up }, w, h, m)])) }
  }
  const T = look(frameView(mesh, plan, view, W / H), W, H, mode === 'clay' ? ['color', 'clay', 'albedo'] : ['color', 'albedo'])
  const stats = img => {
    const v = []
    for (let i = 0; i < W * H; i++) if (T.mask[i]) v.push(oklab(img[i * 3], img[i * 3 + 1], img[i * 3 + 2])[0])
    v.sort((a, b) => a - b)
    const p = q => v[Math.min(v.length - 1, Math.round((v.length - 1) * q))] ?? 0
    return { p10: +p(0.1).toFixed(3), p50: +p(0.5).toFixed(3), p90: +p(0.9).toFixed(3), spread: +(p(0.9) - p(0.1)).toFixed(3) }
  }
  // paint is judged unlit (countershading, pattern, value structure); the lit picture against the backdrop
  const lit = stats(T.color), paintV = stats(T.albedo)
  const value = { ...lit, paint: paintV, backdrop: +bgL.toFixed(3) }
  if (paintV.spread < LIMITS.paintSpread) { flags.add('VAL'); words.push(`flat paint: unlit lightness ${paintV.p10}-${paintV.p90}`) }
  if (Math.abs(lit.p50 - bgL) < LIMITS.backdrop && lit.spread < LIMITS.valueSpread * 1.5) { flags.add('VAL'); words.push('body lost against the backdrop') }
  // ---- the face, close up: do the eyes read against the skin round them? ----
  let headImg = null
  if (eyes.size && head && !quick) {
    const HW = 160, HH = 120, Hd = look(frameView(mesh, plan, 'head-quarter', HW / HH), HW, HH, ['color']), E = SLOT.eye + 1
    const eyeLs = [], ringLs = []
    let headN = 0
    for (let y = 3; y < HH - 3; y++) for (let x = 3; x < HW - 3; x++) {
      const i = y * HW + x
      if (!Hd.mask[i]) continue
      headN++
      const l = oklab(Hd.color[i * 3], Hd.color[i * 3 + 1], Hd.color[i * 3 + 2])[0]
      if (Hd.lab[i] === E) { eyeLs.push(l); continue }
      let near = false
      for (let j = -3; j <= 3 && !near; j++) for (let k = -3; k <= 3; k++) if (Hd.lab[i + j * HW + k] === E) { near = true; break }
      if (near) ringLs.push(l)
    }
    headImg = Hd.color
    const q = (v, p) => { v.sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.round((v.length - 1) * p))] }
    const eyeN = eyeLs.length
    eyeReport.share = +(eyeN / Math.max(1, headN)).toFixed(4)
    // an eye reads by a pupil darker than the skin round it, or a highlight brighter than it
    eyeReport.contrast = eyeN && ringLs.length ? +Math.max(q(ringLs, 0.5) - q(eyeLs, 0.2), q(eyeLs, 0.95) - q(ringLs, 0.5), 0).toFixed(3) : 0
    if (!eyeN) { flags.add('EYE'); words.push('no eye shows in a three-quarter close-up of the head') }
    else if (eyeReport.contrast < LIMITS.eyeContrast) { flags.add('EYE'); words.push(`eyes do not stand out from the face (contrast ${eyeReport.contrast})`) }
  }
  let detail = null, Fl = { clay: null }
  if (!quick) {
    // ---- the flank, close up: middle and fine detail ----
    const spine = plan.chains.filter(c => c.role === 'spine' && c.build !== 'bones'), trunk = (spine.length ? spine : plan.chains).reduce((a, b) => b.radiusAt(0.5) > a.radiusAt(0.5) ? b : a)
    // a tall body shows its flank, a flat one its back; fall back to the other when little body is in frame
    const fr = trunk.frame(0.5), flat = trunk.widthAt(0.5) > trunk.heightAt(0.5) * 1.3, fh = Math.max(trunk.radiusAt(0.5) * 2.2, L * 0.25)
    const flankAt = theta => {
      const at = trunk.skin(0.5, theta), d = theta ? norm(fr.side) : norm(fr.up), out = theta ? norm([d[0] * 0.8 + fr.up[0] * 0.3, d[1] * 0.8 + fr.up[1] * 0.3, d[2] * 0.8 + fr.up[2] * 0.3]) : d
      return look({ dir: out, target: at, height: fh, dist: fh * 4, shadow: L * 3 }, 128, 128, ['color', 'clay'])
    }
    Fl = flankAt(flat ? 0 : Math.PI / 2)
    const fill = m => m.reduce((a, b) => a + b, 0) / m.length
    if (fill(Fl.mask) < 0.5) { const other = flankAt(flat ? Math.PI / 2 : 0); if (fill(other.mask) > fill(Fl.mask)) Fl = other }
    const dc = detailOf(Fl.clay, Fl.mask, 128, 128), dp = detailOf(Fl.color, Fl.mask, 128, 128)
    detail = dc ? { fine: +dc.fine.toFixed(4), middle: +dc.middle.toFixed(4), paintFine: +dp.fine.toFixed(4) } : null
    if (!detail || fill(Fl.mask) < 0.25) words.push('no flank in view to judge detail')
    else {
      if (detail.middle < LIMITS.middle) { flags.add('DET'); words.push(`no middle-sized forms on the flank (folds, tendons, muscle edges): ${detail.middle}`) }
      if (detail.fine < LIMITS.fine && detail.paintFine < LIMITS.fine * 1.2) { flags.add('DET'); words.push(`smooth skin: little fine relief or paint detail (${detail.fine}, ${detail.paintFine})`) }
    }
  }
  return { flags: [...flags], words, geometry, eyes: eyeReport, value, detail, tile: mode === 'clay' ? T.clay : T.color, close: { head: headImg, flank: Fl.clay } }
}

/** Survey count wild seeds from `from`. Returns { width, height, rgb, reports }. */
export async function survey({ from = 1, count = 60, cols = 10, tile = [256, 192], view = 'quarter', mode = 'color', quality = 'game', closeups = false, quick = false, log = () => {} } = {}) {
  const invent = await loadWild()
  let validate = null
  try { validate = (await import('../src/body/validate.js')).validateBody } catch { validate = null }
  const rows = Math.ceil(count / cols), [TW, TH] = tile, SW = TW * cols, SH = TH * rows, rgb = new Uint8Array(SW * SH * 3).fill(28), reports = []
  // close-ups: head in colour (160 x 120) beside the flank in clay (128 x 128), as the checks saw them
  const CW = 288, CH = 128, close = closeups ? { width: CW * cols, height: CH * rows, rgb: new Uint8Array(CW * cols * CH * rows * 3).fill(28) } : null
  for (let k = 0; k < count; k++) {
    const seed = from + k, ox = (k % cols) * TW, oy = Math.floor(k / cols) * TH, t0 = performance.now()
    let rep
    try {
      const { plan, mesh, design } = wildCreature(seed, invent, quality)
      rep = { seed, kind: `${design.plan} ${design.head?.family ?? ""} ${design.diet} ${design.size.toFixed(2)}m`, ...inspect(plan, mesh, { tile, view, mode, validate, quick }) }
      for (let y = 0; y < TH; y++) rgb.set(rep.tile.subarray(y * TW * 3, (y + 1) * TW * 3), ((oy + y) * SW + ox) * 3)
      if (close) {
        const cx = (k % cols) * CW, cy = Math.floor(k / cols) * CH, put = (img, w, h, dx) => { if (img) for (let y = 0; y < h; y++) close.rgb.set(img.subarray(y * w * 3, (y + 1) * w * 3), ((cy + y) * close.width + cx + dx) * 3) }
        put(rep.close.head, 160, 120, 0); put(rep.close.flank, 128, 128, 160)
        text(close.rgb, close.width, close.height, cx + 3, cy + 3, `${seed} ${rep.flags.join(' ')}`, [255, 200, 120], 1)
      }
    } catch (e) { rep = { seed, kind: 'failed', flags: ['FAIL'], words: [e.message.split('\n')[0].slice(0, 120)] } }
    delete rep.tile; delete rep.close
    rep.ms = Math.round(performance.now() - t0)
    reports.push(rep)
    const x = text(rgb, SW, SH, ox + 4, oy + 4, String(seed), [235, 235, 235], 2)
    text(rgb, SW, SH, x + 6, oy + 4, rep.flags.join(' '), [255, 120, 90], 2)
    log(`${seed} ${rep.kind}: ${rep.flags.join(' ') || 'ok'} ${rep.words.join('; ')} (${rep.ms} ms)`)
  }
  for (let x = 0; x < SW; x++) for (let r = 1; r < rows; r++) rgb.fill(18, (r * TH * SW + x) * 3, (r * TH * SW + x) * 3 + 3)
  for (let y = 0; y < SH; y++) for (let c = 1; c < cols; c++) rgb.fill(18, (y * SW + c * TW) * 3, (y * SW + c * TW) * 3 + 3)
  return { width: SW, height: SH, rgb, reports, close }
}

/** Markdown report: totals per flag, then one line per creature. */
export function markdown(reports, from) {
  const tally = {}
  for (const r of reports) for (const f of r.flags) tally[f] = (tally[f] ?? 0) + 1
  const lines = [`# Survey of wild seeds ${from} to ${from + reports.length - 1}`, '', `Flags: ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'} of ${reports.length}`, '',
    '| seed | kind | flags | what | paint lightness p10-p90 | eyes open | detail fine/middle |', '|---|---|---|---|---|---|---|']
  for (const r of reports) lines.push(`| ${r.seed} | ${r.kind} | ${r.flags.join(' ')} | ${r.words.join('; ')} | ${r.value ? `${r.value.paint.p10}-${r.value.paint.p90}` : ''} | ${r.eyes?.visible?.join(' ') ?? ''} | ${r.detail ? `${r.detail.fine}/${r.detail.middle}` : ''} |`)
  return lines.join('\n') + '\n'
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = {}
  for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); const v = process.argv[i + 1]; if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++ } }
  const from = +(args.from ?? 1), count = +(args.count ?? 60), t0 = performance.now()
  const s = await survey({ from, count, cols: +(args.cols ?? 10), tile: (args.tile ?? '256x192').split('x').map(Number), view: args.view ?? 'quarter', mode: args.mode ?? 'color', quality: args.quality ?? 'game', closeups: !!args.closeups && !args.quick, quick: !!args.quick, log: console.log })
  const out = args.out ?? `${homedir()}/xeno/out/lookdev/survey-${from}.png`, md = args.report ?? out.replace(/\.png$/, '.md')
  mkdirSync(dirname(out), { recursive: true })
  png(out, s.width, s.height, s.rgb)
  if (s.close) png(out.replace(/\.png$/, '-close.png'), s.close.width, s.close.height, s.close.rgb)
  writeFileSync(md, markdown(s.reports, from))
  writeFileSync(md.replace(/\.md$/, '.json'), JSON.stringify(s.reports, null, 1))
  console.log(`${markdown(s.reports, from).split('\n')[2]}\nwrote ${out} and ${md} in ${((performance.now() - t0) / 1000).toFixed(0)} s`)
}
