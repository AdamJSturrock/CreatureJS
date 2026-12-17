// Turns a worker build (the runtime's own geometry and plan, as plain arrays)
// into a living Creature without growing or meshing on the main thread, and
// carries the walk across rebuilds so editing never resets it.

import { Group, SkinnedMesh, BufferGeometry, BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Vector3, Quaternion, Sphere } from 'three'
import { Creature } from '../src/runtime/creature.js'
import { Chain } from '../src/core/plan.js'
import { Motion } from '../src/motion/index.js'
import { resolveLook } from '../src/materials/look.js'
import { stockMaterials } from '../src/materials/stock.js'

/** A BufferGeometry from packGeometry() in the worker. */
export function unpackGeometry(p) {
  const g = new BufferGeometry(), inter = p.inter.map(x => new InterleavedBuffer(x.array, x.stride))
  for (const [name, a] of Object.entries(p.attrs)) {
    g.setAttribute(name, a.inter != null ? new InterleavedBufferAttribute(inter[a.inter], a.itemSize, a.offset, a.normalized) : new BufferAttribute(a.array, a.itemSize, a.normalized))
  }
  if (p.index) g.setIndex(new BufferAttribute(p.index, 1))
  for (const gr of p.groups) g.addGroup(gr.start, gr.count, gr.materialIndex)
  g.userData = { ...p.userData }
  return g
}

/** A plan that crossed from the worker: chains get their methods back. */
export function rehydrate(plan) {
  for (const c of plan.chains) if (!(c instanceof Chain)) Object.setPrototypeOf(c, Chain.prototype)
  return plan
}

function jointReach(plan, g) {
  const reach = new Float32Array(plan.joints.length), P = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight
  for (let v = 0; v < P.count; v++) for (let k = 0; k < 4; k++) {
    const w = sw.getComponent(v, k)
    if (w <= 0) continue
    const j = si.getComponent(v, k), b = plan.joints[j].pos
    const d = Math.hypot(P.getX(v) - b[0], P.getY(v) - b[1], P.getZ(v) - b[2])
    if (d > reach[j]) reach[j] = d
  }
  return reach
}

/**
 * A Creature from a finished worker build. Built as the Creature constructor does,
 * with the plan and geometry the worker made.
 * @param {object} result  worker build answer: { genome, plan, geometry, pick, quality }
 * @param {object} o  { ground, water, material, from (a creature whose walk to continue), uniforms }
 */
export function assemble(result, o = {}) {
  const genome = result.genome, plan = rehydrate(result.plan), quality = result.quality ?? 'game'
  const c = Reflect.construct(Group, [], Creature)
  c.isCreature = true
  c.name = genome.name?.common ?? genome.clade
  c.genome = genome
  c.options = { ground: o.ground, water: o.water, material: o.material }
  c.plan = plan
  c.env = { ground: o.ground, water: o.water }
  const from = o.from?.motion
  c.motion = new Motion(plan, { ...c.env, pos: from?.state.pos, heading: from?.state.heading })
  if (from) {
    const s = c.motion.state, f = from.state
    s.vel = [...f.vel]; s.speed = f.speed; s.phase = f.phase
    Object.assign(c.motion.input, from.input)
  }
  c.uniforms = o.uniforms ?? { time: { value: 0 }, glow: { value: 0 }, glowDriven: { value: 0 }, blink: { value: 0 }, flush: { value: 0 }, breath: { value: 0 } }
  c.quality = quality
  c.materialKind = null
  c._makeSkeleton()
  const geometry = unpackGeometry(result.geometry)
  geometry.userData.info = result.pick?.info
  geometry.userData.part = result.pick?.part
  c.look = resolveLook(plan, geometry.userData.painted)
  c.mesh = new SkinnedMesh(geometry, stockMaterials(c.look))
  c.mesh.name = c.name + '.mesh'
  c.mesh.castShadow = c.mesh.receiveShadow = true
  for (const b of c.rootBones) c.mesh.add(b)
  c.mesh.bind(c.skeleton, new Matrix4())
  c.mesh.boundingSphere = new Sphere()
  c.add(c.mesh)
  c.reach = geometry.userData.reach = jointReach(plan, geometry)
  c.sockets = new Map()
  c.hitVolumes = c._makeHitVolumes()
  if (o.material) c.setMaterial(o.material).catch(() => c.setMaterial('stock'))
  if (typeof c._beforeRender === 'function') c.mesh.onBeforeRender = (renderer, scene, camera) => c._beforeRender(renderer, camera, scene)
  c.lod = null
  c._levels = new Map([[quality, geometry]])
  c._root = new Vector3()
  c._rootQ = new Quaternion()
  c.update(0)
  // a furred animal grows its coat at its first draw
  c.fur = o.fur ?? 'auto'
  c._growCoat?.()
  c.studio = { info: result.info, ms: result.ms, triangles: result.triangles }
  return c
}

/** Free a creature's GPU memory. */
export function release(c) {
  c.setFur?.(false)
  c.removeFromParent()
  for (const g of c._levels?.values() ?? [c.mesh.geometry]) g.dispose()
  for (const m of [].concat(c.mesh.material)) m.dispose()
  c.skeleton.dispose()
}
