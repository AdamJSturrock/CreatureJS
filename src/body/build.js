// BodyPlan in, one skinned mesh out. No three.js here: it runs in workers and node.
import { Field } from './field.js'
import { meshField, cellSize, cellAt, lookup } from './mesher.js'
import { sweepChain } from './sweep.js'
import { buildParts } from './parts/index.js'
import { Sink } from './sink.js'
import { Charts } from './chart.js'

/**
 * triangles is for the flesh. detail scales tubes and parts. inflate swells tubes thinner
 * than that share of a flesh cell, so they stay visible far away.
 */
export const QUALITY = {
  hero: { triangles: 44000, detail: 1.6, relax: 1, inflate: 0 },
  game: { triangles: 14000, detail: 1, relax: 1, inflate: 0 },
  herd: { triangles: 3600, detail: 0.6, relax: 1, inflate: 0.18 },
  far: { triangles: 900, detail: 0.35, relax: 0, inflate: 0.3 }
}

/** Field chains thinner than this many cells become tubes from that point on. */
const THIN = 1.2

/**
 * Where each field chain must stop being flesh at cell size h: a map from chain id to t.
 * 0 sweeps the whole chain. Chains that stay thick enough are left out.
 */
export function thinChains(plan, h) {
  const upto = {}
  for (const c of plan.chains) {
    if (c.build !== 'field') continue
    let cut = -1
    for (let i = 0; i <= 48 && cut < 0; i++) {
      const t = i / 48, r = c.radiusAt(t) * Math.min(c.widthAt(t), c.heightAt(t))
      if (r < THIN * cellAt(plan, h, c.point(t))) cut = t
    }
    if (cut >= 0) upto[c.id] = cut < 0.12 ? 0 : cut
  }
  return upto
}

/** Parameter of the point on a chain nearest p, by sampling. */
function along(c, p) {
  let best = 1e9, t = 0
  for (let k = 0; k <= 32; k++) { const q = c.point(k / 32), d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d < best) { best = d; t = k / 32 } }
  return t
}

/** Small masses on the swept part of a chain would float as beads. Leave them out. */
function strays(plan, upto, h) {
  const out = new Set()
  plan.masses.forEach((m, i) => {
    const end = upto[m.chain]
    if (end === undefined || Math.min(...m.r) > THIN * 1.25 * cellAt(plan, h, m.c)) return
    const c = plan.chains[m.chain]
    let best = 1e9, t = 0
    for (let k = 0; k <= 32; k++) { const p = c.point(k / 32), d = Math.hypot(p[0] - m.c[0], p[1] - m.c[1], p[2] - m.c[2]); if (d < best) { best = d; t = k / 32 } }
    if (t > end) out.add(i)
  })
  return out
}

/**
 * Masses and carves smaller than the grid can show at this quality. Meshed anyway, a socket or a
 * bump about one cell across leaves pinholes and tiny tunnels instead of a shape.
 */
export function tooSmall(plan, h) {
  const masses = new Set(), carves = new Set()
  plan.masses.forEach((m, i) => { if (Math.min(...m.r) < 0.6 * cellAt(plan, h, m.c)) masses.add(i) })
  plan.carves.forEach((m, i) => { if (Math.min(...m.r) < (m.shape === 'crease' ? 0.8 : 1.6) * cellAt(plan, h, m.c)) carves.add(i) })
  return { masses, carves }
}

/** Build the mesh. stats holds the cell size, counts and milliseconds per stage. */
export function buildBody(plan, quality = 'game') {
  const q = typeof quality === 'string' ? QUALITY[quality] : quality
  if (!q) throw new RangeError(`Unknown quality "${quality}"`)
  const t0 = performance.now(), sink = new Sink(q.triangles)
  let field = new Field(plan), size = cellSize(plan, field, q.triangles)
  const upto = size.h ? thinChains(plan, size.h) : {}, small = size.h ? tooSmall(plan, size.h) : { masses: new Set(), carves: new Set() }
  // A thin stretch with real flesh beyond it (a tail ending in a club, a neck carrying a head) stays
  // flesh, kept just thick enough to mesh, so what lies beyond is not left as a piece on a tube.
  const floor = {}, lost = strays(plan, upto, size.h)
  for (const id of Object.keys(upto).map(Number)) {
    const c = plan.chains[id], beyond = plan.masses.some((m, i) => m.chain === id && !lost.has(i) && !small.masses.has(i) && along(c, m.c) > upto[id]) ||
      plan.chains.some(k => k.parent === id && k.build === 'field' && k.at > upto[id] && upto[k.id] !== 0)
    if (beyond) { floor[id] = THIN * cellAt(plan, size.h, c.point(1)); delete upto[id] }
  }
  if (Object.keys(upto).length || Object.keys(floor).length) {
    field = new Field(plan, { upto, floor, skip: new Set([...strays(plan, upto, size.h), ...small.masses]), skipCarves: small.carves })
    size = cellSize(plan, field, q.triangles)
  } else if (small.masses.size || small.carves.size) {
    // Tiny shapes hardly change the area, so the cell size stands; only the coarse grid is sampled again.
    field = new Field(plan, { skip: small.masses, skipCarves: small.carves })
    size = cellSize(plan, field, q.triangles)
  }
  const t1 = performance.now()
  // Limbs touching each other are kept a little under a cell apart, so the grid sees two surfaces.
  field.slit = size.h * 0.8
  const charts = new Charts(plan), stats = meshField(plan, field, sink, { ...q, h: size.h, coarse: size.grid, charts })
  const t2 = performance.now()
  // Without flesh, tubes still need a sense of scale for swelling.
  const cell = size.h || plan.size * 0.012 * Math.sqrt(14000 / q.triangles)
  const value = size.grid ? (x, y, z) => lookup(size.grid, x, y, z) : null
  // Tubes are separate closed pieces that sink into the flesh; stats.tubes lists their vertex ranges.
  const tubes = []
  for (const c of plan.chains) {
    const start = sink.count
    if (c.build === 'sweep') sweepChain(plan, c, sink, q, { cell, inflate: q.inflate, value, charts })
    else if (upto[c.id] !== undefined) sweepChain(plan, c, sink, q, { from: upto[c.id], cell, inflate: q.inflate, value, charts })
    if (sink.count > start) tubes.push([start, sink.count, c.id])
  }
  const t3 = performance.now()
  buildParts(plan, field, sink, q)
  const mesh = sink.finish(), t4 = performance.now()
  const ms = x => Math.round(x * 10) / 10
  mesh.stats = { ...stats, swept: Object.keys(upto).map(Number), floored: Object.keys(floor).map(Number), tubes, skipped: { masses: small.masses.size, carves: small.carves.size }, time: { ...stats.time, size: ms(t1 - t0), flesh: ms(t2 - t1), sweeps: ms(t3 - t2), parts: ms(t4 - t3), total: ms(t4 - t0) } }
  return mesh
}
