#!/usr/bin/env node
// Wild animals from the command line.
//   node tools/wild.mjs sheet --from 1 --count 24 --out wild.png [--mode color|clay|silhouette] [--view quarter|side] [--columns 6] [--raw 1]
//   node tools/wild.mjs describe --seed 7          the design and the reasons for it
//   node tools/wild.mjs judge --from 1 --count 60   scores only, no pictures
//   --seeds 3,9,12   these seeds only
//   --plan serpent --domain sea --home reef --diet meat --size 3   hold parts of the animal's life fixed
// Sheets show the judge's pick for each seed unless --raw 1.
import { sheet, png } from './raster.mjs'
import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/wild/wild.js'
import { invent } from '../src/wild/invent.js'
import { wild, describeDesign, wildGenome } from '../src/wild/index.js'
import { judge } from '../src/wild/judge.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'

const [cmd = 'sheet', ...rest] = process.argv.slice(2), args = {}
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, '')] = rest[i + 1]
const from = +(args.from ?? args.seed ?? 1), count = +(args.count ?? (cmd === 'describe' ? 1 : 24))

const wish = {}
for (const k of ['plan', 'form', 'domain', 'home', 'diet', 'size']) if (args[k]) wish[k] = k === 'size' ? +args[k] : args[k]
const designFor = s => args.raw === '1' ? invent(s, wish) : wild(s, wish)
if (cmd === 'describe') {
  for (let s = from; s < from + count; s++) { const d = designFor(s); console.log(describeDesign(d)); console.log(JSON.stringify(d, null, 1).slice(0, +(args.json ?? 0))) }
} else if (cmd === 'judge') {
  let t = 0
  for (let s = from; s < from + count; s++) {
    const t0 = performance.now(), d = designFor(s), v = judge(d); t += performance.now() - t0
    console.log(s, d.plan, d.body?.form ?? '', d.size.toFixed(2) + ' m', 'score', v.score.toFixed(2), Object.entries(v.parts).map(([k, x]) => `${k} ${x.toFixed(2)}`).join(' '), v.flags.join(','))
  }
  console.log('ms per seed', (t / count).toFixed(1))
} else {
  const items = [], seeds = args.seeds ? args.seeds.split(',').map(x => isNaN(+x) ? x : +x) : Array.from({ length: count }, (_, i) => from + i)
  for (const s of seeds) {
    const d = designFor(s)
    try {
      const t0 = performance.now(), plan = grow(resolveGenome(wildGenome(d, { variation: 0.4 }))), mesh = buildBody(plan, args.quality ?? 'game')
      Object.assign(mesh, paint(plan, mesh)); items.push({ plan, mesh, view: args.view ?? 'quarter', mode: args.mode ?? 'color' })
      const v = judge(d)
      console.log(items.length - 1, 'seed', s, d.plan, d.body?.form ?? d.torso?.type ?? '', `${d.size.toFixed(2)} m`, d.life.home, d.diet, d.life.hunt, d.life.defend, 'hero:' + d.hero, d.skin.covering, d.skin.scheme, `${plan.joints.length}j`, `${(performance.now() - t0).toFixed(0)} ms`, 'score', v.score.toFixed(2), v.flags.join(','))
    } catch (e) { console.log('seed', s, 'FAILED', e.stack.split('\n').slice(0, 3).join(' | ')) }
  }
  const t = sheet(items, { tile: (args.tile ?? '400x300').split('x').map(Number), columns: +(args.columns ?? 6) })
  png(args.out ?? 'wild.png', t.width, t.height, t.rgb)
  console.log('wrote', args.out ?? 'wild.png')
}
