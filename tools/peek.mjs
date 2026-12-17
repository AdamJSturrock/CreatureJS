#!/usr/bin/env node
// Look at creatures from the command line.
//   node tools/peek.mjs --clade stalker --seed 7 --out /tmp/a.png
//   --views side,front,quarter,top,head,head-side   --mode color|clay|silhouette|normal
//   --seeds 1,2,3,4,5,6    one quarter view each    --size 3.2   --quality hero|game|herd|far
//   --archetype name       --genes '{"legs.length":0.9}'   --age 0.1   --check 0 skips the integrity warnings
import { sheet, png } from './raster.mjs'
import { resolveGenome, grow, CLADES } from '../src/genome/genome.js'
import { loadClade } from './match.mjs'
import { buildBody } from '../src/body/build.js'
import { validateBody, describe } from '../src/body/validate.js'
import { paint } from '../src/skin/paint.js'

const args = {}
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
if (args.clade) await loadClade(args.clade)
else await import('../src/clades/index.js')
const base = { clade: args.clade ?? [...CLADES.keys()][0], archetype: args.archetype }
if (args.size) base.size = +args.size
if (args.age) base.age = +args.age
if (args.genes) base.genes = JSON.parse(args.genes)

const make = seed => {
  const genome = resolveGenome({ ...base, seed }), t0 = performance.now(), plan = grow(genome), t1 = performance.now()
  const mesh = buildBody(plan, args.quality ?? 'game'), t2 = performance.now()
  Object.assign(mesh, paint(plan, mesh))
  console.log(`${genome.clade}/${genome.archetype} seed ${seed} size ${genome.size.toFixed(2)} m: ${mesh.triangles} tris, ${mesh.count} verts, ${plan.joints.length} joints, plan ${(t1 - t0).toFixed(1)} ms, body ${(t2 - t1).toFixed(0)} ms, grid ${mesh.stats.grid}`)
  // Integrity warnings: floating parts, unrooted or buried parts, broken flesh. --check 0 skips them.
  if (args.check !== '0') for (const line of describe(validateBody(plan, mesh, { limit: 4 }))) console.log('  warning', line)
  return { mesh, plan }
}
const mode = args.mode ?? 'color'
let items
if (args.seeds) items = args.seeds.split(',').map(s => ({ ...make(+s), view: args.views ?? 'quarter', mode }))
else { const c = make(+(args.seed ?? 1)); items = (args.views ?? 'side,quarter,front,top,head,head-side').split(',').map(view => ({ ...c, view, mode })) }
const s = sheet(items, { columns: Math.min(3, items.length), tile: args.tile?.split('x').map(Number) ?? [480, 380] })
png(args.out ?? 'peek.png', s.width, s.height, s.rgb)
console.log('wrote', args.out ?? 'peek.png')
