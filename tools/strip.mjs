#!/usr/bin/env node
// Filmstrips of a moving creature, drawn in node without a GPU.
//   node tools/strip.mjs --clade stalker --seed 2 --speed walk --frames 8 --out /tmp/s.png
//   --speed 2 | walk | trot | run    metres per second, or a gear of this body
//   --gait auto | walk | trot | pace | canter | gallop | bound | hop | tripod | wave   force a gait
//   --frames 8   --every 0.1 (seconds between frames; default spreads one stride over the frames)
//   --view side | quarter | front | top | rear | low    --mode color | clay | silhouette
//   --plot strip | onion | paths    onion: ghosts in one tile, paths: foot tracks (red stance, blue swing)
//   --turn 0.6 (rad/s)   --action call   --warm 2 (seconds before the first frame)
//   --stop 0.3 (seconds into the strip when the creature is asked to stand still)
//   --quality game | herd   --tile 360x300   --cols 4   --size 3   --archetype x   --genes '{..}'
//   --ground flat | hills | slope | cross | rough   --angle 0.25 (slope, radians)   --dt 0.0167 (simulation step)
import { render, png, VIEWS } from './raster.mjs'
import { resolveGenome, grow, CLADES } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { readdirSync } from 'node:fs'
// clades not yet listed in the index can still be drawn by name
const dir = new URL('../src/clades/', import.meta.url)
for (const f of readdirSync(dir)) if (f.endsWith('.js') && f !== 'index.js') { try { await import(new URL(f, dir)) } catch (e) { if (!/already|Duplicate/.test(e.message)) console.error(`skipping clade ${f}: ${e.message}`) } }
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { Motion } from '../src/motion/index.js'
import { skinMesh } from '../src/motion/pose.js'
import * as G from '../src/motion/grounds.js'

const args = {}
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]

const base = { clade: args.clade ?? [...CLADES.keys()][0], archetype: args.archetype, seed: +(args.seed ?? 1) }
if (args.size) base.size = +args.size
if (args.age) base.age = +args.age
if (args.genes) base.genes = JSON.parse(args.genes)

/**
 * Draw a filmstrip. Exported so tests and other tools can call it with a plan of their own.
 * opts: { plan, mesh?, speed, gait, frames, every, view, mode, plot, turn, action, warm, quality, tile, cols, ground, dt, out }
 */
export async function filmstrip(opts) {
  const { plan } = opts, quality = opts.quality ?? 'game'
  const mesh = opts.mesh ?? buildBody(plan, quality)
  if (!mesh.color) Object.assign(mesh, paint(plan, mesh))
  const s0 = plan.size, kind = opts.ground ?? 'flat', hills = kind !== 'flat'
  const ground = kind === 'hills' ? G.hills(s0) : kind === 'slope' ? G.slope(+(opts.angle ?? 0.25), +(opts.uphill ?? 0)) : kind === 'rough' ? G.rough(s0, 0.05, +(opts.seed ?? 1)) : kind === 'cross' ? G.slope(+(opts.angle ?? 0.25), Math.PI / 2) : () => 0
  const motion = new Motion(plan, { ground })
  const g = motion.gears, speed = typeof opts.speed === 'string' && isNaN(+opts.speed) ? g[opts.speed] ?? 0 : +(opts.speed ?? 0)
  const input = { velocity: [0, 0, speed], gait: opts.gait ?? 'auto' }
  const dt = +(opts.dt ?? 1 / 60), turn = +(opts.turn ?? 0)
  let aim = motion.state.heading
  const steer = () => { if (turn) { aim += turn * dt; input.velocity = [Math.sin(aim) * speed, 0, Math.cos(aim) * speed]; input.heading = speed ? null : aim } }
  const steps = []
  motion.on('step', e => steps.push(e))
  const warm = +(opts.warm ?? Math.max(1.5, 3 * (motion.state.period ?? 1)))
  for (let t = 0; t < warm; t += dt) { steer(); motion.update(dt, input) }
  if (opts.action && motion.play) motion.play(opts.action)
  const frames = +(opts.frames ?? 8), period = motion.state.period ?? 0
  const plot0 = opts.plot ?? 'strip'
  // a path plot follows two strides at least, so there is something to see
  const every = +(opts.every ?? (speed > 0 && period > 0 ? period / frames * (plot0 === 'paths' ? Math.max(1, 16 / frames) : 1) : 0.12))
  const plot = opts.plot ?? 'strip', view = opts.view ?? 'side', mode = opts.mode ?? 'color'
  // planted-foot markers follow the legs the gait layer moves, or every contact when none does
  const legList = motion.layer('gait')?.analysis.legs
  const contacts = legList ? legList.map(l => l.contact.joint) : plan.contacts.map(c => c.joint)
  const shots = [], track = contacts.map(() => [])
  let turnOff = false
  const before = steps.length
  for (let f = 0; f < frames; f++) {
    const p = motion.pose
    shots.push({ mesh: skinMesh(plan, p, mesh), pos: [...motion.state.pos], P: Float32Array.from(p.P), heading: motion.state.heading, state: { ...motion.state } })
    if (f === frames - 1) break
    for (let t = 0; t < every - 1e-9; t += dt) {
      if (opts.stop !== undefined && f * every + t >= +opts.stop) { input.velocity = [0, 0, 0]; input.heading = motion.state.heading; turnOff = true }
      if (!turnOff) steer()
      motion.update(dt, input)
      const legs = motion.layer('gait')?.feet
      contacts.forEach((j, i) => track[i].push({ p: motion.pose.worldP(j), stance: legs ? legs[i]?.stance : true }))
    }
  }
  // camera
  // frame the flesh as built: masses and parts can reach well past the chains
  const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
  for (let i = 0; i < mesh.position.length; i++) { const k = i % 3; b.min[k] = Math.min(b.min[k], mesh.position[i]); b.max[k] = Math.max(b.max[k], mesh.position[i]) }
  const ext = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]]
  const dir = VIEWS[view] ?? VIEWS.side, [tw, th] = (opts.tile ?? '360x300').split('x').map(Number)
  const across = Math.max(ext[2], ext[0]) * 1.25, height = Math.max(ext[1] * 1.5, across * th / tw)
  const mid = [(b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2 * 1.1, (b.max[2] + b.min[2]) / 2]
  const yawed = (h, v) => [v[0] * Math.cos(h) + v[2] * Math.sin(h), v[1], -v[0] * Math.sin(h) + v[2] * Math.cos(h)]
  const tick = Math.max(0.01, 10 ** Math.floor(Math.log10(plan.size / 4)) * (plan.size / 4 / 10 ** Math.floor(Math.log10(plan.size / 4)) > 4 ? 5 : plan.size / 4 / 10 ** Math.floor(Math.log10(plan.size / 4)) > 2 ? 2 : 1))
  const sh = hills ? (x, z) => ground(x, z).height : () => 0
  const decor = (center, span) => hills ? merge([terrain(center, span, tick, sh), ticks(center, span, tick, plan.size, sh)]) : ticks(center, span, tick, plan.size, sh)
  const tiles = []
  if (plot === 'strip') {
    for (const s of shots) {
      const h0 = s.heading, mr = yawed(h0, mid), c = [s.pos[0] + mr[0], mid[1] + s.pos[1], s.pos[2] + mr[2]]
      const d = view === 'top' ? dir : yawed(h0 * (view === 'side' ? 0 : 1), dir)
      const scene = merge([s.mesh, decor(c, across * 1.4), markers(s.P, contacts, plan, motion)])
      tiles.push(render(scene, { dir: d, target: c, height, shadow: across * 2, ground: hills ? undefined : 0 }, tw, th, mode))
    }
  } else {
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
    for (const s of shots) { const mr = yawed(s.heading, mid); for (const k of [0, 2]) { lo[k / 2] = Math.min(lo[k / 2], s.pos[k] + mr[k]); hi[k / 2] = Math.max(hi[k / 2], s.pos[k] + mr[k]) } }
    const c = [(lo[0] + hi[0]) / 2, mid[1] + shots[0].pos[1], (lo[1] + hi[1]) / 2]
    const span = Math.max(hi[0] - lo[0], hi[1] - lo[1]) + across * 1.6
    const W = tw * Math.min(4, Math.max(1, Math.round(span / across))), H = th * 1.4, ht = Math.max(height * 1.4, span * H / W)
    const list = plot === 'onion' ? shots : [shots[shots.length - 1]]
    const parts = list.map(s => s.mesh)
    if (plot === 'paths') parts.push(paths(track, plan.size))
    const scene = merge([...parts, decor(c, span * 1.2)])
    tiles.push(render(scene, { dir, target: c, height: ht, shadow: span * 2, ground: hills ? undefined : 0 }, W, H | 0, mode))
    tiles.w = W; tiles.h = H | 0
  }
  const cols = plot === 'strip' ? +(opts.cols ?? Math.min(4, tiles.length)) : 1
  const TW = tiles.w ?? tw, TH = tiles.h ?? th, rows = Math.ceil(tiles.length / cols)
  const out = new Uint8Array(TW * cols * TH * rows * 3).fill(30)
  tiles.forEach((img, n) => {
    const ox = n % cols * TW, oy = Math.floor(n / cols) * TH
    for (let y = 0; y < TH; y++) out.set(img.subarray(y * TW * 3, (y + 1) * TW * 3), ((oy + y) * TW * cols + ox) * 3)
  })
  if (opts.out) png(opts.out, TW * cols, TH * rows, out)
  return { motion, steps: steps.slice(before), shots, track, width: TW * cols, height: TH * rows, rgb: out }
}

// Flat geometry helpers. Every helper returns { position, normal, color, surface, index }.
function geo() { return { P: [], N: [], C: [], I: [] } }
function quad(g, a, b, c, d, n, col) {
  const o = g.P.length / 3
  for (const p of [a, b, c, d]) { g.P.push(...p); g.N.push(...n); g.C.push(...col) }
  g.I.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2)
}
function box(g, c, r, col) {
  const [x, y, z] = c, [a, b, e] = typeof r === 'number' ? [r, r, r] : r
  const v = (i, j, k) => [x + i * a, y + j * b, z + k * e]
  quad(g, v(-1, 1, -1), v(1, 1, -1), v(1, 1, 1), v(-1, 1, 1), [0, 1, 0], col)
  quad(g, v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1), [1, 0, 0], col)
  quad(g, v(-1, -1, -1), v(-1, 1, -1), v(-1, 1, 1), v(-1, -1, 1), [-1, 0, 0], col)
  quad(g, v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), [0, 0, 1], col)
  quad(g, v(-1, -1, -1), v(1, -1, -1), v(1, 1, -1), v(-1, 1, -1), [0, 0, -1], col)
}
function done(g) {
  const n = g.P.length / 3
  return { count: n, position: Float32Array.from(g.P), normal: Float32Array.from(g.N), color: Float32Array.from(g.C), surface: new Float32Array(n * 4).fill(0.8).map((v, i) => i % 4 === 1 ? 0 : v), index: Uint32Array.from(g.I) }
}
// world-fixed ground ticks across the path and a row of pegs behind it, so a sliding foot shows
function ticks(c, span, step, size, h) {
  const g = geo(), w = size * 0.004, x0 = Math.floor((c[0] - span) / step), x1 = Math.ceil((c[0] + span) / step)
  const z0 = Math.floor((c[2] - span) / step), z1 = Math.ceil((c[2] + span) / step)
  for (let i = z0; i <= z1; i++) {
    const z = i * step, major = i % 5 === 0, col = major ? [0.02, 0.02, 0.02] : [0.06, 0.06, 0.07]
    for (let x = c[0] - span; x < c[0] + span; x += step) box(g, [x, h(x, z) + w * 0.2, z], [step * 0.42, w * 0.2, w * (major ? 2.2 : 1.2)], col)
    box(g, [-size * 0.7, h(-size * 0.7, z) + size * 0.02 * (major ? 2 : 1), z], [w * 1.5, size * 0.02 * (major ? 2 : 1), w * 1.5], [0.85, 0.8, 0.6])
  }
  for (let i = x0; i <= x1; i++) { const x = i * step; for (let z = c[2] - span; z < c[2] + span; z += step) box(g, [x, h(x, z) + w * 0.2, z], [w, w * 0.2, step * 0.42], [0.07, 0.07, 0.08]) }
  return done(g)
}
// a checkered sheet that follows uneven ground
function terrain(c, span, step, h) {
  const g = geo(), n = Math.min(120, Math.ceil(span * 2 / step)), d = span * 2 / n, x0 = c[0] - span, z0 = c[2] - span
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = x0 + i * d, z = z0 + j * d, xi = Math.floor(x / step), zj = Math.floor(z / step), col = (xi + zj) & 1 ? [0.3, 0.29, 0.27] : [0.36, 0.35, 0.33]
    const p = (a, b) => [a, h(a, b) - 0.002 * step, b], A = p(x, z), B = p(x + d, z), C = p(x + d, z + d), D = p(x, z + d)
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...nn) || 1
    const up = nn[1] < 0 ? -1 / l : 1 / l
    quad(g, A, B, C, D, nn.map(x => x * up), col)
  }
  return done(g)
}
// a small mark on each foot: red when planted, blue in the air
function markers(P, contacts, plan, motion) {
  const g = geo(), legs = motion.layer('gait')?.feet, r = plan.size * 0.008
  contacts.forEach((j, i) => box(g, [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]], r, legs && !legs[i]?.stance ? [0.1, 0.4, 1] : [1, 0.1, 0.05]))
  return done(g)
}
function paths(track, size) {
  const g = geo(), r = size * 0.004
  for (const t of track) for (const { p, stance } of t) box(g, p, r, stance ? [1, 0.1, 0.05] : [0.1, 0.4, 1])
  return done(g)
}
function merge(list) {
  let n = 0, m = 0
  for (const x of list) { n += x.position.length / 3; m += x.index.length }
  const out = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), surface: new Float32Array(n * 4), index: new Uint32Array(m) }
  let o = 0, k = 0
  for (const x of list) {
    const c = x.position.length / 3
    out.position.set(x.position, o * 3); out.normal.set(x.normal, o * 3); out.color.set(x.color, o * 3)
    if (x.surface) out.surface.set(x.surface, o * 4); else out.surface.fill(0.7, o * 4, (o + c) * 4)
    for (let i = 0; i < x.index.length; i++) out.index[k + i] = x.index[i] + o
    o += c; k += x.index.length
  }
  return out
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // wild animals: the inventor decides the size from how the animal lives
  if (base.clade === 'wild') {
    await import('../src/wild/wild.js')
    const { invent } = await import('../src/wild/invent.js')
    base.size ??= invent(base.seed).size; base.variation = 0.4
  }
  const genome = resolveGenome(base), plan = grow(genome), t0 = performance.now()
  const r = await filmstrip({ ...args, plan, quality: args.quality ?? 'game' })
  const st = r.motion.state
  console.log(`${genome.clade} seed ${genome.seed} size ${genome.size.toFixed(2)} m, gears walk ${r.motion.gears.walk.toFixed(2)} trot ${r.motion.gears.trot.toFixed(2)} run ${r.motion.gears.run.toFixed(2)} m/s`)
  console.log(`gait ${st.gait}, speed ${st.speed.toFixed(2)} m/s, stride ${(st.period ?? 0).toFixed(2)} s, duty ${(st.duty ?? 0).toFixed(2)}, ${r.steps.length} steps, ${((performance.now() - t0) / 1000).toFixed(1)} s`)
  console.log('wrote', args.out ?? '(nothing: pass --out)')
}
