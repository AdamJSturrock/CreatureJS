#!/usr/bin/env node
// Tune a clade's shape genes so its outline matches its concept painting, and print the better values.
//   node tools/fit.mjs --clade sicklecrest [--archetype a] [--seed 1] [--genes tail.length,neck.length]
//     [--starts 3] [--budget 160] [--keep 0.01] [--yaw deg] [--paint file.png] [--out file.png]
// --keep pulls genes towards the archetype (score minus keep times the squared change per gene).
// The camera keeps the painting's known yaw (PAINTING_VIEW in match.mjs); pitch, field of view and roll
// are solved once for the starting genome and then held, so only the body can change to fit. Each
// candidate is scored by outline overlap minus outline distance after a 2D scale and shift. Several
// starts (the archetype, then seeded jitters of it) each run a shrinking coordinate search.
import { homedir } from 'node:os'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { readPng, png } from './raster.mjs'
import { loadClade, cutout, solveCamera, scoreView, prepare, viewLimits, PAINTING_VIEW, OUTLINE, REGIONS, shrink } from './match.mjs'
import { resolveGenome, CLADES, readGene } from '../src/genome/genome.js'
import { Rng } from '../src/core/rng.js'

// Genes that do not move the outline much, or are not shape at all.
const SKIP = /stripe|spot|band|pattern|colou?r|glow|cover|eye|pupil|quill|whisker|tooth|teeth|count|lid|iris|hue|sheen/

const shuffle = (rng, list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }

/** Shape genes of a clade worth tuning: number genes, not counts or choices. */
export function shapeGenes(clade, only) {
  const defs = CLADES.get(clade).genes
  return Object.keys(defs).filter(id => only ? only.includes(id) : !defs[id].options && !defs[id].whole && !SKIP.test(id))
}

/**
 * Search gene values for the best outline match. Returns { base, best, angles, history }.
 * evaluate(genes) -> score is built here from the painting mask M (W x H) and fixed camera angles.
 */
export function fitGenes({ genome, M, W, H, ids, starts = 3, budget = 160, seed = 1, keep = 0.01, gain = 0.001, log = () => {} }) {
  const base = resolveGenome(genome), cache = new Map()
  let evals = 0
  const model0 = prepare(base, OUTLINE)
  const known = PAINTING_VIEW[base.clade]
  const pin = genome.yaw !== undefined ? { yaw: genome.yaw } : known ? { yaw: known.yaw } : {}, limits = viewLimits(known)
  // the yaw stays the painting's; pitch, field of view and roll follow the body as it changes
  const solve = genes => solveCamera(genes ? prepare(resolveGenome({ ...genome, genes }), OUTLINE) : model0, M, W, H, { pin, ...limits }).angles
  let angles = solve()
  const score = genes => {
    const key = ids.map(id => genes[id].toFixed(3)).join(',') + '@' + [angles.pitch, angles.fov, angles.roll].map(v => v.toFixed(4)).join(',')
    if (cache.has(key)) return cache.get(key)
    evals++
    let s = -1
    try { s = scoreView(prepare(resolveGenome({ ...genome, genes }), OUTLINE), angles, M, W, H).score } catch { s = -1 }
    // a gentle pull towards the archetype, so genes move only for a real gain in the outline
    for (const id of ids) s -= keep * (genes[id] - base.genes[id]) ** 2
    cache.set(key, s)
    return s
  }
  const startGenes = { ...base.genes }, start0 = angles, baseScore = score(startGenes), rng = new Rng(seed)
  let best = { genes: startGenes, score: baseScore, angles }
  const history = []
  for (let k = 0; k < starts && evals < budget; k++) {
    angles = start0
    let cur = { genes: { ...startGenes } }
    if (k > 0) { const r = rng.fork('start' + k); for (const id of ids) cur.genes[id] = Math.min(1, Math.max(0, cur.genes[id] + r.bell() * 0.22)) }
    cur.score = score(cur.genes)
    for (const step of [0.2, 0.1, 0.05]) {
      const order = shuffle(rng.fork(`order${k}:${step}`), ids)
      for (const id of order) {
        if (evals >= budget) break
        // try both ways; keep walking the way that helps while it still helps
        for (const sgn of [1, -1]) {
          let moved = false
          while (evals < budget) {
            const v = Math.min(1, Math.max(0, cur.genes[id] + sgn * step))
            if (Math.abs(v - cur.genes[id]) < 1e-4) break
            const g = { ...cur.genes, [id]: v }, s = score(g)
            if (s > cur.score + gain) { cur = { genes: g, score: s }; moved = true } else break
          }
          if (moved) break
        }
      }
      // let the camera settle on the new body, then go on from there
      angles = solve(cur.genes); cur.score = score(cur.genes)
      log(`start ${k + 1}, step ${step}: score ${cur.score.toFixed(3)} after ${evals} builds`)
    }
    history.push(cur.score)
    if (cur.score > best.score) best = { ...cur, angles }
  }
  angles = best.angles
  return { base: { genes: startGenes, score: baseScore }, best, angles, evals, history }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = {}
  for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); const v = process.argv[i + 1]; if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++ } }
  const clade = args.clade ?? 'sicklecrest', t0 = performance.now()
  await loadClade(clade)
  const genome = { clade, archetype: args.archetype, seed: +(args.seed ?? 1) }
  if (args.yaw !== undefined) genome.yaw = +args.yaw
  const paintPath = args.paint ?? `${homedir()}/xeno/concepts/${clade}.png`, img = readPng(paintPath), W = 288, H = 216, M = cutout(img, W, H)
  const ids = shapeGenes(clade, args.genes?.split(','))
  const base = resolveGenome(genome)
  console.log(`${clade}/${base.archetype} seed ${base.seed}: tuning ${ids.length} genes (${ids.join(', ')})`)
  const r = fitGenes({ genome: { ...genome, archetype: base.archetype }, M, W, H, ids, starts: +(args.starts ?? 3), budget: +(args.budget ?? 160), keep: +(args.keep ?? 0.01), log: s => console.log('  ' + s) })
  const defs = CLADES.get(clade).genes, deg = 180 / Math.PI, a = r.angles
  console.log(`camera held at yaw ${(a.yaw * deg).toFixed(0)}, pitch ${(a.pitch * deg).toFixed(0)}, fov ${(a.fov * deg).toFixed(0)}, roll ${(a.roll * deg).toFixed(0)}`)
  // Final scores and pictures at a finer size.
  const FW = 384, FH = 288, FM = cutout(img, FW, FH)
  const view = genes => scoreView(prepare(resolveGenome({ ...genome, archetype: base.archetype, genes }), OUTLINE), a, FM, FW, FH)
  const before = view(r.base.genes), after = view(r.best.genes)
  console.log(`outline score ${before.score.toFixed(3)} -> ${after.score.toFixed(3)}, overlap (IoU) ${before.iou.toFixed(2)} -> ${after.iou.toFixed(2)} (${r.evals} builds, starts ended at ${r.history.map(s => s.toFixed(3)).join(', ')})`)
  const changed = ids.filter(id => Math.abs(r.best.genes[id] - r.base.genes[id]) >= 0.02)
  if (!changed.length) console.log('no gene moved: the archetype is already the best fit this search found')
  else {
    console.log('\ngene                 genome 0..1      real units (archetype)')
    for (const id of changed) {
      const d = defs[id], u0 = readGene(d, r.base.genes[id]), u1 = readGene(d, r.best.genes[id])
      console.log(`${id.padEnd(20)} ${r.base.genes[id].toFixed(2)} -> ${r.best.genes[id].toFixed(2)}     ${u0.toFixed(3)} -> ${u1.toFixed(3)}   (range ${d.min} to ${d.max})`)
    }
    const g = Object.fromEntries(changed.map(id => [id, +r.best.genes[id].toFixed(3)])), u = Object.fromEntries(changed.map(id => [id, +readGene(defs[id], r.best.genes[id]).toFixed(3)]))
    console.log(`\ntry it:   node tools/peek.mjs --clade ${clade} --archetype ${base.archetype} --seed ${base.seed} --genes '${JSON.stringify(g)}'`)
    console.log(`archetype genes (real units): ${JSON.stringify(u)}`)
  }
  // painting | before overlay | after overlay
  const out = new Uint8Array(FW * 3 * FH * 3), p = shrink(img, FW, FH)
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = y * FW + x, o = i * 3, g = (p.rgb[o] * 0.2126 + p.rgb[o + 1] * 0.7152 + p.rgb[o + 2] * 0.0722) * 0.5
    const put = (col, c) => { const q = (y * FW * 3 + col * FW + x) * 3; out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2] }
    put(0, [p.rgb[o], p.rgb[o + 1], p.rgb[o + 2]])
    for (const [col, lab] of [[1, before.labels], [2, after.labels]]) {
      const m = FM[i], b = lab[i] > 0
      put(col, m && b ? [g + 40, g + 40, g + 40] : m ? [235, 60, 150] : b ? [40, 200, 235] : [g * 0.6, g * 0.6, g * 0.6])
    }
  }
  const file = args.out ?? `${homedir()}/xeno/out/lookdev/fit-${clade}.png`
  mkdirSync(dirname(file), { recursive: true })
  png(file, FW * 3, FH, out)
  console.log(`painting | before | after (magenta: missing, cyan: extra)\nwrote ${file} in ${((performance.now() - t0) / 1000).toFixed(0)} s`)
}
