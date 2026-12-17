#!/usr/bin/env node
// Every covering at three distances: ten body lengths (the herd), two (the animal), a hand's width (the skin).
// One row per covering: the families, the leathers and the strange materials, on one plain wild body.
//   node tools/coverings.mjs [--out coverings.png] [--only crocodile,glass] [--seed 1] [--quality hero] [--tile 300x220]
// Writes one sheet per twelve coverings: coverings-1.png, coverings-2.png, ...
import { render, png, text } from './raster.mjs'
import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/clades/index.js'
import '../src/wild/index.js'
import { wild } from '../src/wild/judge.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { ALL_COVERINGS } from '../src/skin/coverings.js'

const a = {}
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
const [W, H] = (a.tile ?? '300x220').split('x').map(Number), out = (a.out ?? 'coverings.png').replace(/\.png$/, '')
const names = a.only ? a.only.split(',') : Object.keys(ALL_COVERINGS)

// A plain four-legged body to wear every covering: the first wild quadruped from the seed on.
let seed = +(a.seed ?? 1), plan, mesh
for (; seed < 400; seed++) {
  const d = wild(seed)
  if (d.plan !== 'quadruped' || d.size < 0.8 || d.size > 4) continue
  try { plan = grow(resolveGenome({ clade: 'wild', seed, size: 2 })); mesh = buildBody(plan, a.quality ?? 'hero'); break } catch { }
}
const P = mesh.position, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]) }
const L = plan.bodyLength ?? (hi[2] - lo[2]), mid = lo.map((v, i) => (v + hi[i]) / 2)
const flank = plan.chains.find(c => c.role === 'spine')?.skin(0.5, 1.4) ?? mid
// Heights of the frame: ten body lengths away shows about seven body lengths; two away about one and a half; a hand is 0.1 m.
const VIEWS = [
  { label: '10 lengths', dir: [0.75, 0.32, 0.85], target: mid, height: 7 * L },
  { label: '2 lengths', dir: [0.75, 0.32, 0.85], target: mid, height: 1.5 * L },
  { label: 'a hand', dir: [0.9, 0.25, 0.35], target: flank, height: 0.1 }
]
console.log(`body: wild ${seed}, ${L.toFixed(2)} m long, ${mesh.triangles} triangles`)

for (let page = 0; page * 12 < names.length; page++) {
  const rows = names.slice(page * 12, page * 12 + 12), img = new Uint8Array(W * 3 * H * rows.length * 3).fill(40)
  rows.forEach((name, r) => {
    const t = performance.now()
    const look = paint(plan, mesh, { covering: name, coverings: { main: name, zones: [] }, life: { home: 'forest', covering: name, purpose: 'hide', strange: 0, seed: 1, size: 2 }, pattern: 'none', palette: {} })
    const m = { ...mesh, ...look }
    VIEWS.forEach((v, c) => {
      const tile = render(m, { dir: v.dir, target: v.target, height: v.height, shadow: L * 2, ground: 0 }, W, H, 'color')
      for (let y = 0; y < H; y++) img.set(tile.subarray(y * W * 3, (y + 1) * W * 3), ((r * H + y) * W * 3 + c * W) * 3)
      if (r === 0) text(img, W * 3, H * rows.length, c * W + 8, 8, v.label)
    })
    text(img, W * 3, H * rows.length, 8, r * H + H - 22, `${name} (${look.material.family})`)
    console.log(name.padEnd(12), look.material.family.padEnd(8), look.reliefs.map(x => `${x.map}x${x.repeat}`).join(' '), (performance.now() - t).toFixed(0) + ' ms')
  })
  png(`${out}-${page + 1}.png`, W * 3, H * rows.length, img)
  console.log('wrote', `${out}-${page + 1}.png`)
}
