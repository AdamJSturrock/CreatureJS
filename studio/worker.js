// Build worker: grows, meshes and paints creatures off the main thread, so the
// stage never stutters while genes change. Also draws thumbnails and measures
// how each gene moves the body, which places the drag handles.
//
// Jobs carry a lane. When several jobs of one lane are waiting, only the newest
// runs: a drag that outruns the mesher skips the bodies nobody would see.

import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/clades/index.js'
import '../src/wild/index.js'
import { buildBody } from '../src/body/build.js'
import * as skinPaint from '../src/skin/paint.js'
import { renderThumb, bounds } from './raster.js'
import { packGeometry, pickChannels, plainOf } from './pack.js'

let voiceModule = null

const queue = []
let busy = false

self.onmessage = e => {
  queue.push(e.data)
  if (!busy) { busy = true; setTimeout(drain, 0) }
}

function drain() {
  if (!queue.length) { busy = false; return }
  // Newest job per lane wins; drag first, then the main creature, then the rest in order.
  const latest = new Map()
  for (const j of queue) latest.set(j.lane ?? j.id, j)
  for (const j of queue) if (latest.get(j.lane ?? j.id) !== j) self.postMessage({ id: j.id, skipped: true })
  const jobs = [...latest.values()].sort((a, b) => rank(a) - rank(b))
  queue.length = 0
  const job = jobs.shift()
  queue.push(...jobs)
  Promise.resolve().then(() => run(job)).catch(err => self.postMessage({ id: job.id, error: String(err?.stack ?? err) })).finally(() => setTimeout(drain, 0))
}
const rank = j => j.lane === 'drag' ? 0 : j.lane === 'main' ? 1 : j.type === 'probe' ? 2 : 3

function run(job) {
  if (job.type === 'build') return build(job)
  if (job.type === 'thumb') return thumb(job)
  if (job.type === 'probe') return probe(job)
  if (job.type === 'voice') return voice(job)
  if (job.type === 'glb') return glb(job)
  if (job.type === 'invent') return inventJob(job)
  if (job.type === 'planet') return planetJob(job)
  if (job.type === 'breed') return breedJob(job)
  throw new Error('Unknown job ' + job.type)
}

function body(genome, quality) {
  const t0 = performance.now(), plan = grow(genome), t1 = performance.now()
  const mesh = buildBody(plan, quality), t2 = performance.now()
  const skin = skinPaint.paint(plan, mesh)
  // Pattern baked into plain colour, as the runtime does for stock materials and glTF.
  skin.bake = skin.pattern && skinPaint.bakeColor ? skinPaint.bakeColor(skin) : skin.color
  const t3 = performance.now()
  return { plan, mesh, skin, ms: { grow: t1 - t0, mesh: t2 - t1, paint: t3 - t2 } }
}

// The runtime's own buildGeometry, so worker bodies match createCreature exactly. In a browser
// worker the import map does not apply, so its graph is loaded through remap.js; buildBody is
// wrapped on the way to keep the mesh, whose chain and part channels the picker needs.
let runtime = null, lastMesh = null
self.__studioKeep = m => { lastMesh = m }
function runtimeModule() {
  if (runtime) return runtime
  const entry = new URL('../src/runtime/creature.js', import.meta.url).href
  if (typeof WorkerGlobalScope === 'undefined') {
    runtime = import('../src/body/build.js').then(b => { void b; return import(entry) })
    return runtime
  }
  const build = new URL('../src/body/build.js', import.meta.url).href
  const shim = `import { buildBody as b } from '${build}'\nexport * from '${build}'\nexport function buildBody(...a) { const m = b(...a); self.__studioKeep?.(m); return m }\n`
  const map = JSON.parse(new URL(import.meta.url).searchParams.get('map') ?? '{}')
  runtime = import('./remap.js').then(m => m.importMapped(entry, map, { [build]: shim }))
  return runtime
}

async function build(job) {
  const t0 = performance.now(), { buildGeometry } = await runtimeModule(), t1 = performance.now()
  const genome = resolveGenome(job.genome), plan = grow(genome), t2 = performance.now()
  lastMesh = null
  const geo = buildGeometry(plan, job.quality), t3 = performance.now()
  // Without the wrapped buildBody (node), build the mesh again for its channels.
  const mesh = lastMesh ?? buildBody(plan, job.quality)
  const { packed, transfer } = packGeometry(geo)
  const pick = pickChannels(mesh, geo)
  transfer.push(pick.info.buffer, pick.part.buffer)
  let image = null
  if (job.thumb) image = picture(mesh, geo.attributes.color?.array ?? null, job.thumb)
  const painted = geo.userData.painted ?? {}
  self.postMessage({
    id: job.id, genome, plan, geometry: packed, pick, quality: job.quality, triangles: geo.index ? geo.index.count / 3 : 0,
    info: { painted: { palette: plainOf(painted.palette), covering: plainOf(painted.covering), material: plainOf(painted.material) } },
    ms: { load: t1 - t0, grow: t2 - t1, mesh: t3 - t2, paint: 0 }, image
  }, transfer)
}

function thumb(job) {
  const { mesh, skin, ms } = body(job.genome, job.quality ?? 'far')
  self.postMessage({ id: job.id, image: picture(mesh, skin.bake ?? skin.color, job), ms })
}

function picture(mesh, color, { w = 160, h = 110, view = 'side', mode = 'color', focus }) {
  let box = null
  if (focus) box = focusBox(mesh, focus)
  const rgba = renderThumb(mesh, color, w, h, { view, mode, focus: box })
  return { w, h, rgba }
}

// Frame a region of the body: the vertices whose nearest chain has one of these roles.
function focusBox(mesh, roles) {
  const want = new Set(roles.chains), pos = mesh.position, info = mesh.info, n = mesh.count
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  let any = false
  for (let v = 0; v < n; v++) {
    if (!want.has(info[v * 4])) continue
    any = true
    for (let k = 0; k < 3; k++) { const x = pos[v * 3 + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x }
  }
  if (!any) return bounds(pos, n)
  const pad = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 0.12
  return { min: min.map(x => x - pad), max: max.map(x => x + pad) }
}

/**
 * How each gene moves the body near the chains of one part, in metres per unit of gene.
 * Returns, per gene, the place that moves most: { id, joint, at, move, mag }.
 */
function probe(job) {
  const base = resolveGenome(job.genome), plan0 = grow(base), out = []
  const chains = plan0.chains.filter(c => job.chains.includes(c.name))
  for (const id of job.genes) {
    const x = base.genes[id], d = 0.08, lo = Math.max(0, x - d), hi = Math.min(1, x + d)
    if (hi - lo < 1e-3) continue
    const a = grow({ ...base, genes: { ...base.genes, [id]: lo } }), b = grow({ ...base, genes: { ...base.genes, [id]: hi } })
    if (a.joints.length !== b.joints.length) { out.push({ id, topology: true }); continue }
    const found = []
    for (const c of chains) {
      const ca = a.chains.find(k => k.name === c.name), cb = b.chains.find(k => k.name === c.name)
      if (!ca || !cb) continue
      const places = []
      c.joints.forEach((j, i) => places.push({ joint: j, t: c.jt[i], kind: 'joint', pa: a.joints[ca.joints[i]].pos, pb: b.joints[cb.joints[i]].pos, p0: plan0.joints[j].pos }))
      for (const t of [0.35, 0.5, 0.7]) for (const th of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
        places.push({ joint: c.boneAt(t), t, kind: 'skin', pa: ca.skin(t, th), pb: cb.skin(t, th), p0: c.skin(t, th) })
      }
      for (const p of places) {
        const move = [0, 1, 2].map(k => (p.pb[k] - p.pa[k]) / (hi - lo)), mag = Math.hypot(...move)
        if (Number.isFinite(mag)) found.push({ chain: c.name, side: c.side, joint: p.joint, at: p.p0, move, mag, kind: p.kind })
      }
    }
    found.sort((p, q) => q.mag - p.mag)
    out.push({ id, places: found.slice(0, 12) })
  }
  self.postMessage({ id: job.id, probes: out, size: base.size })
}

// A call rendered from the body, as raw samples. The voice module loads on first use.
async function voice(job) {
  voiceModule ??= await import('../src/voice/index.js')
  const plan = grow(job.genome), v = voiceModule.createVoice(plan)
  const data = v.renderCall(job.kind ?? 'call', { sampleRate: job.sampleRate ?? 48000, variant: job.variant ?? 0 })
  self.postMessage({ id: job.id, samples: data, sampleRate: job.sampleRate ?? 48000 }, [data.buffer])
}

let wildModule = null
const wildOf = () => wildModule ??= import('../src/wild/index.js')

// A new wild animal: invented, judged and resolved, so the main thread never runs the generator.
async function inventJob(job) {
  const W = await wildOf(), t0 = performance.now()
  // With kept parts, roll round them; otherwise a free invention.
  const design = job.from?.keep?.length ? (await import('../src/editor/index.js')).rollKept(job.from, job.seed).design : W.wild(job.seed, job.wish ?? {})
  self.postMessage({ id: job.id, genome: resolveGenome(W.wildGenome(design, job.extra ?? {})), ms: performance.now() - t0 })
}

// Children of two wild designs, or kin of one.
async function breedJob(job) {
  const W = await wildOf()
  const designs = job.b ? Array.from({ length: job.count ?? 6 }, (_, i) => W.breedWild(job.a, job.b, { seed: job.seed + i })) : W.kin(job.a, job.count ?? 6, { seed: job.seed })
  self.postMessage({ id: job.id, genomes: designs.map(d => resolveGenome(W.wildGenome(d, job.extra ?? {}))) })
}

// A planet's wild species, adapted to its world.
async function planetJob(job) {
  const W = await wildOf()
  const p = W.planet(job.seed, { count: job.count ?? 7, world: job.world ?? {}, generations: job.generations ?? 2 })
  self.postMessage({ id: job.id, seed: p.seed, world: p.world, genomes: p.species.map(d => resolveGenome(W.wildGenome(d))) })
}

async function glb(job) {
  const { exportGLB } = await import('../src/runtime/export.js')
  const { glb, stats } = exportGLB(job.genome, { quality: job.quality ?? 'game' })
  self.postMessage({ id: job.id, glb, stats: plainOf(stats) }, [glb.buffer])
}

