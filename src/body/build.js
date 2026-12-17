// BodyPlan in, one skinned mesh out. No three.js here: it runs in workers and node.
import { Field } from './field.js'
import { meshField } from './mesher.js'
import { sweepChain } from './sweep.js'
import { buildParts } from './parts/index.js'
import { Sink } from './sink.js'

/** triangles is for the flesh. detail scales tubes and parts. */
export const QUALITY = {
  hero: { triangles: 44000, detail: 1.6, relax: 1 },
  game: { triangles: 14000, detail: 1, relax: 1 },
  herd: { triangles: 3600, detail: 0.6, relax: 1 },
  far: { triangles: 900, detail: 0.35, relax: 0 }
}

export function buildBody(plan, quality = 'game') {
  const q = typeof quality === 'string' ? QUALITY[quality] : quality
  if (!q) throw new RangeError(`Unknown quality "${quality}"`)
  const field = new Field(plan), sink = new Sink(q.triangles)
  const stats = meshField(plan, field, sink, q)
  for (const c of plan.chains) if (c.build === 'sweep') sweepChain(plan, c, sink, q)
  buildParts(plan, field, sink, q)
  const mesh = sink.finish()
  mesh.stats = stats
  return mesh
}
