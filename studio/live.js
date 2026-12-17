// Turns a worker's mesh into a living Creature without meshing on the main
// thread, and carries the walk across rebuilds so editing never resets it.

import * as THREE from 'three/webgpu'
import { Creature } from '../src/runtime/creature.js'
import { grow } from '../src/genome/genome.js'
import { Motion } from '../src/motion/index.js'
import { resolveLook } from '../src/materials/look.js'
import { stockMaterials, DRAWS } from '../src/materials/stock.js'
import { SLOT } from '../src/body/sink.js'

const KNOWN = { position: 3, normal: 3, uv: 2, skinIndex: 4, skinWeight: 4, field: 4, chainT: 4 }

/**
 * A BufferGeometry from a worker build, laid out as buildGeometry() in src/runtime/creature.js does:
 * the same attributes and one draw group per entry in DRAWS.
 */
export function geometryFrom(result) {
  const { mesh, paints } = result, a = mesh.arrays, n = mesh.count, g = new THREE.BufferGeometry()
  for (const [k, size] of Object.entries(KNOWN)) if (a[k]) g.setAttribute(k, new THREE.BufferAttribute(k === 'skinIndex' ? Uint16Array.from(a[k]) : a[k], size))
  const attr = (name, array, size) => g.setAttribute(name, new THREE.BufferAttribute(array, size))
  attr('groundColor', paints.color, 3)
  attr('color', paints.bake ?? paints.color, 3)
  attr('patternColor', paints.patternColor ?? paints.color, 3)
  attr('pattern', paints.pattern ?? new Float32Array(n).fill(1), 1)
  attr('patternGlow', paints.patternGlow ?? new Float32Array(n), 1)
  attr('surface', paints.surface, 4)
  const bySlot = new Map(mesh.groups.map(gr => [gr.slot, a.index.subarray(gr.start, gr.start + gr.count)]))
  const index = new (n > 65535 ? Uint32Array : Uint16Array)(a.index.length)
  let o = 0
  DRAWS.forEach((d, m) => {
    const start = o
    for (const s of d.slots) { const part = bySlot.get(SLOT[s]); if (part) { index.set(part, o); o += part.length } }
    if (o > start) g.addGroup(start, o - start, m)
  })
  g.setIndex(new THREE.BufferAttribute(index, 1))
  g.userData = { triangles: mesh.triangles, stats: mesh.stats, quality: result.quality, painted: result.info?.painted, info: a.info, part: a.part }
  return g
}

function jointReach(plan, g) {
  const reach = new Float32Array(plan.joints.length), pos = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array
  for (let v = 0; v < pos.length / 3; v++) for (let k = 0; k < 4; k++) {
    if (sw[v * 4 + k] <= 0) continue
    const j = si[v * 4 + k], b = plan.joints[j].pos
    const d = Math.hypot(pos[v * 3] - b[0], pos[v * 3 + 1] - b[1], pos[v * 3 + 2] - b[2])
    if (d > reach[j]) reach[j] = d
  }
  return reach
}

/**
 * A Creature from a genome and a finished worker build.
 * @param {object} genome  resolved genome
 * @param {object} result  worker build answer
 * @param {object} o  { plan, ground, water, quality, materials (reuse), uniforms (reuse), from (a creature whose walk to continue) }
 */
export function assemble(genome, result, o = {}) {
  const plan = o.plan ?? grow(genome)
  // Build the object as Creature does, but with a mesh made elsewhere.
  const c = Reflect.construct(THREE.Group, [], Creature)
  c.isCreature = true
  c.name = genome.name?.common ?? genome.clade
  c.genome = genome
  c.options = { ground: o.ground, water: o.water }
  c.plan = plan
  const from = o.from?.motion
  c.motion = new Motion(plan, { ground: o.ground, water: o.water, pos: from?.state.pos, heading: from?.state.heading })
  if (from) {
    const s = c.motion.state, f = from.state
    s.vel = [...f.vel]; s.speed = f.speed; s.phase = f.phase
    Object.assign(c.motion.input, from.input)
  }
  c.uniforms = o.uniforms ?? { time: { value: 0 }, glow: { value: 0 }, glowDriven: { value: 0 }, blink: { value: 0 }, flush: { value: 0 }, breath: { value: 0 } }
  c.quality = o.quality ?? 'game'
  c.materialKind = null
  c._makeSkeleton()
  const geometry = geometryFrom(result)
  c.look = resolveLook(plan, geometry.userData.painted)
  c.mesh = new THREE.SkinnedMesh(geometry, o.materials ?? stockMaterials(c.look))
  c.mesh.name = c.name + '.mesh'
  c.mesh.castShadow = c.mesh.receiveShadow = true
  for (const b of c.rootBones) c.mesh.add(b)
  c.mesh.bind(c.skeleton, new THREE.Matrix4())
  c.mesh.boundingSphere = new THREE.Sphere()
  c.add(c.mesh)
  c.reach = jointReach(plan, geometry)
  c.sockets = new Map()
  c.hitVolumes = c._makeHitVolumes()
  c._root = new THREE.Vector3()
  if (o.materials) c.materialKind = o.materialKind ?? 'shared'
  if (from) c.position.fromArray(from.state.pos)
  c.update(0)
  c.studio = { info: result.info, ms: result.ms, triangles: result.mesh.triangles }
  return c
}

/** Free a creature's GPU memory, keeping materials that another creature now uses. */
export function release(c, keep) {
  c.removeFromParent()
  c.mesh.geometry.dispose()
  if (!keep) for (const m of [].concat(c.mesh.material)) m.dispose()
  c.skeleton.dispose()
}

/** Same look, so materials can be shared across a rebuild. */
export function sameLook(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}
