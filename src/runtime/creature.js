// A living creature as a three.js object: one skinned mesh, a skeleton at
// identity bind rotation driven by Motion, sockets, hit capsules and materials
// chosen to suit the renderer.

import { Group, Object3D, SkinnedMesh, Skeleton, Bone, BufferGeometry, BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute, Matrix4, Vector3, Quaternion, Sphere } from 'three'
import { resolveGenome, grow } from '../genome/genome.js'
import '../clades/index.js'
import { buildBody } from '../body/build.js'
import { SLOT } from '../body/sink.js'
import * as skinPaint from '../skin/paint.js'
import { Motion } from '../motion/index.js'
import { qInv, qRotate, qLook } from '../core/math.js'
import { DRAWS, stockMaterials } from '../materials/stock.js'
import { resolveLook } from '../materials/look.js'
import { glslMaterials } from '../materials/glsl.js'
import { createVoicePlayer } from '../voice/player.js'
import { fallbackChart, chartTables, splitSeams, reliefChannel, glowSpill, hardCharts } from '../materials/surface.js'
import { featuresOf } from '../materials/detail.js'

const { paint, bakeColor } = skinPaint

const _v = new Vector3(), _w = new Vector3()
const toArray = v => v == null ? v : Array.isArray(v) ? v : [v.x, v.y, v.z]

/**
 * Turn a plan and a quality into a BufferGeometry with draw groups in DRAWS order.
 * Attributes:
 *   position, normal, uv, skinIndex, skinWeight, field, chainT   from the mesh
 *   chart     [uA, vA, uB, vB] body chart coordinates (docs/SURFACE.md), worked out from chainT when the mesh has none
 *   color     pattern baked in, for stock materials and glTF
 *   groundColor, patternColor, surface   from paint
 *   relief    [mask0, mask1, mask2, wet]
 *   xtra      [pattern, patternGlow, share of chart B, glow spilled from nearby light organs]
 * geometry.userData.painted keeps paint's palette, material hints and relief layers.
 * @param {object} plan
 * @param {string|object} quality  'hero' | 'game' | 'herd' | 'far' or a QUALITY entry
 */
export function buildGeometry(plan, quality = 'game') {
  const mesh = buildBody(plan, quality), skin = paint(plan, mesh), g = new BufferGeometry()
  let n = mesh.count
  const wet = /slick|gel/.test(skin.material?.covering ?? '') ? 0.7 : 0
  const pattern = skin.pattern ?? new Float32Array(n).fill(1), patternGlow = skin.patternGlow ?? new Float32Array(n)
  const xtra = new Float32Array(n * 4), spill = glowSpill(plan, mesh, skin.surface, pattern, patternGlow)
  for (let v = 0; v < n; v++) { xtra[v * 4] = pattern[v]; xtra[v * 4 + 1] = patternGlow[v]; xtra[v * 4 + 2] = mesh.info[v * 4 + 2]; xtra[v * 4 + 3] = spill[v] }
  let chart = mesh.chart && mesh.chart.some(x => x !== 0) ? mesh.chart : null, index = mesh.index
  const relief = reliefChannel(skin, mesh, wet).slice()
  const named = {
    position: [mesh.position, 3], normal: [mesh.normal, 3], uv: [mesh.uv, 2], skinIndex: [Uint16Array.from(mesh.skinIndex), 4], skinWeight: [mesh.skinWeight, 4],
    field: [mesh.field, 4], chainT: [mesh.chainT, 4], groundColor: [skin.color, 3], color: [skin.pattern && bakeColor ? bakeColor(skin) : skin.color, 3],
    patternColor: [skin.patternColor ?? skin.color, 3], surface: [skin.surface, 4], relief: [relief, 4], xtra: [xtra, 4]
  }
  const fromMesh = !!chart
  if (chart) {
    chart = chart.slice()
    const flow = mesh.chartFlow
    if (flow) for (let v = 0; v < n; v++) { chart[v * 4 + 1] *= flow.length === n * 2 ? flow[v * 2] : flow[v]; chart[v * 4 + 3] *= flow.length === n * 2 ? flow[v * 2 + 1] : flow[v] }
  } else {
    // No charts from the mesher: work them out from chainT and split the belly seam ourselves.
    chart = fallbackChart(plan, mesh)
    const K = chartTables(plan).map(t => t.K), keys = Object.keys(named)
    const split = splitSeams(chart, (v, c) => mesh.part[v] >= 0 ? 0 : K[mesh.info[v * 4 + (c ? 1 : 0)] | 0], mesh.index, keys.map(k => ({ array: named[k][0], size: named[k][1] })), n)
    if (split.count !== n) { keys.forEach((k, i) => { named[k][0] = split.arrays[i].array }); chart = split.chart; index = split.index; n = split.count }
  }
  // Horns, claws and teeth carry their own around-and-along chart for the hard relief (growth rings).
  const hard = skin.hardRelief ?? skin.material?.hardRelief
  if (hard && n === mesh.count) hardCharts(plan, mesh, chart, named.relief[0], featuresOf(hard.map) * hard.size)
  // The surface channels travel in one interleaved buffer: WebGPU allows only 8 vertex buffers per draw.
  named.chart = [chart, 4]
  const packed = ['groundColor', 'patternColor', 'surface', 'field', 'chart', 'relief', 'xtra'], stride = packed.reduce((s, k) => s + named[k][1], 0)
  const inter = new Float32Array(n * stride)
  let off = 0
  const buffer = new InterleavedBuffer(inter, stride)
  for (const k of packed) {
    const [a, size] = named[k]
    for (let v = 0; v < n; v++) for (let c = 0; c < size; c++) inter[v * stride + off + c] = a[v * size + c]
    g.setAttribute(k, new InterleavedBufferAttribute(buffer, size, off))
    off += size
  }
  for (const k in named) if (!packed.includes(k)) g.setAttribute(k, new BufferAttribute(named[k][0], named[k][1]))
  // Reorder triangles so merged slots sit together, one group per draw.
  const bySlot = new Map(mesh.groups.map(gr => [gr.slot, index.subarray(gr.start, gr.start + gr.count)]))
  const ordered = new (n > 65535 ? Uint32Array : Uint16Array)(index.length)
  let o = 0
  DRAWS.forEach((d, m) => {
    const start = o
    for (const s of d.slots) { const part = bySlot.get(SLOT[s]); if (part) { ordered.set(part, o); o += part.length } }
    if (o > start) g.addGroup(start, o - start, m)
  })
  g.setIndex(n > 65535 ? new Uint32BufferAttribute(ordered, 1) : new Uint16BufferAttribute(ordered, 1))
  g.userData = { triangles: mesh.triangles, stats: mesh.stats, quality, charts: fromMesh ? 'mesh' : 'chainT',
    painted: { material: skin.material, palette: skin.palette, covering: skin.covering, reliefs: skin.reliefs, hardRelief: hard, patternMap: skin.patternMap } }
  return g
}

/** Distance from each joint to the farthest vertex it moves, in bind pose. */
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
 * A grown, moving creature. Add it to a scene and call update(dt, input) every frame.
 * By default the creature moves itself from input.velocity: its position and rotation
 * follow the motion root. Move it yourself (set position or rotation) and it teleports there;
 * creature.motion is then a new Motion that keeps the listeners and input.
 */
export class Creature extends Group {
  /**
   * @param {object} genome  resolved genome
   * @param {object} [options]
   * @param {string} [options.quality]  'hero' | 'game' | 'herd' | 'far'
   * @param {'auto'|'stock'|'glsl'|'tsl'|function} [options.material]  'auto' picks from the renderer on first render
   * @param {object} [options.renderer]  lets 'auto' choose before the first frame
   * @param {function} [options.ground]  (x, z) -> height or { height, normal }
   * @param {function} [options.water]   (x, z) -> surface height or null
   * @param {boolean} [options.shadows]   cast and receive shadows, default true
   */
  constructor(genome, options = {}) {
    super()
    this.isCreature = true
    this.name = genome.name ?? genome.clade
    this.genome = genome
    this.options = options
    this.plan = grow(genome)
    this.env = { ground: options.ground, water: options.water }
    this.motion = new Motion(this.plan, this.env)
    this.uniforms = { time: { value: 0 }, glow: { value: 0 }, glowDriven: { value: 0 }, blink: { value: 0 }, flush: { value: 0 }, breath: { value: 0 } }
    this.quality = options.quality ?? 'game'
    this.materialKind = null
    this._makeSkeleton()
    const geometry = buildGeometry(this.plan, this.quality)
    this.look = resolveLook(this.plan, geometry.userData.painted)
    this.mesh = new SkinnedMesh(geometry, stockMaterials(this.look))
    this.mesh.name = this.name + '.mesh'
    this.mesh.castShadow = this.mesh.receiveShadow = options.shadows ?? true
    for (const b of this.rootBones) this.mesh.add(b)
    this.mesh.bind(this.skeleton, new Matrix4())
    this.mesh.boundingSphere = new Sphere()
    this.add(this.mesh)
    this.reach = geometry.userData.reach = jointReach(this.plan, geometry)
    this.sockets = new Map()
    this.hitVolumes = this._makeHitVolumes()
    const want = options.material ?? 'auto'
    if (want === 'auto') {
      this.setMaterial(options.renderer?.isWebGPURenderer ? 'tsl' : 'glsl')
      this._auto = true
    } else this.setMaterial(want)
    this.mesh.onBeforeRender = (renderer, scene, camera) => this._beforeRender(renderer, camera)
    this.lod = null
    this._levels = new Map([[this.quality, geometry]])
    this._root = new Vector3()
    this._rootQ = new Quaternion()
    this.update(0)
  }

  _makeSkeleton() {
    const { joints } = this.plan, bones = [], inverses = []
    for (const j of joints) {
      const b = new Bone()
      b.name = j.name
      const o = j.parent >= 0 ? joints[j.parent].pos : [0, 0, 0]
      b.position.set(j.pos[0] - o[0], j.pos[1] - o[1], j.pos[2] - o[2])
      bones.push(b)
      inverses.push(new Matrix4().makeTranslation(-j.pos[0], -j.pos[1], -j.pos[2]))
    }
    this.rootBones = []
    for (const j of joints) j.parent >= 0 ? bones[j.parent].add(bones[j.id]) : this.rootBones.push(bones[j.id])
    this.bones = bones
    this.skeleton = new Skeleton(bones, inverses)
  }

  _makeHitVolumes() {
    const out = []
    for (const c of this.plan.chains) {
      if (c.build === 'bones') continue
      for (let i = 0; i + 1 < c.joints.length; i++) {
        const t = (c.jt[i] + c.jt[i + 1]) / 2
        out.push({ chain: c.name, role: c.role, joint: c.joints[i], end: c.joints[i + 1], rest: c.radiusAt(t) * Math.max(c.widthAt(t), c.heightAt(t)), radius: 0, a: new Vector3(), b: new Vector3() })
      }
    }
    return out
  }

  /**
   * Swap the material set: 'stock' (glTF friendly), 'glsl' (WebGLRenderer) or 'tsl' (WebGPURenderer).
   * 'tsl' loads three/webgpu on demand, so it resolves a frame or two later.
   * A function is called with (look, uniforms, plan) and must return four materials.
   * @returns {Promise<void>}
   */
  setMaterial(kind) {
    if (kind === this.materialKind) return Promise.resolve()
    this.materialKind = kind
    const apply = mats => { if (this.materialKind !== kind) { mats.forEach(m => m.dispose()); return } this._swap(mats) }
    if (typeof kind === 'function') return Promise.resolve(apply(kind(this.look, this.uniforms, this.plan)))
    if (kind === 'stock') return Promise.resolve(apply(stockMaterials(this.look)))
    if (kind === 'glsl') return Promise.resolve(apply(glslMaterials(this.look, this.uniforms, this.plan)))
    if (kind === 'tsl') return import('../materials/tsl.js').then(m => apply(m.tslMaterials(this.look, this.uniforms, this.plan)))
    return Promise.reject(new RangeError(`Unknown material "${kind}"`))
  }

  _swap(mats) {
    const old = this.mesh.material
    this.mesh.material = mats
    for (const m of [].concat(old)) if (!mats.includes(m)) m.dispose()
  }

  _beforeRender(renderer, camera) {
    if (this._auto) {
      this._auto = false
      const want = renderer.isWebGPURenderer ? 'tsl' : 'glsl'
      if (this.materialKind !== want) this.setMaterial(want)
    }
    if (this.lod && camera?.isPerspectiveCamera) this._pickLevel(camera)
  }

  /**
   * Switch quality by how much of the screen height the creature fills, with hysteresis.
   * Each level is built the first time it is needed and kept. Pass null to stop.
   * @param {{ hero?: number, game?: number, herd?: number } | boolean | null} [levels]  share of screen height above which each quality is used; below the last, 'far'
   */
  setLod(levels = true) {
    this.lod = levels === true ? { hero: 0.55, game: 0.16, herd: 0.045 } : levels || null
    return this
  }

  _pickLevel(camera) {
    const s = this.mesh.boundingSphere, c = _v.copy(s.center).applyMatrix4(this.mesh.matrixWorld)
    const d = Math.max(1e-3, c.distanceTo(camera.getWorldPosition(_w))), scale = this.mesh.matrixWorld.getMaxScaleOnAxis()
    const share = s.radius * scale * 2 / (2 * d * Math.tan(camera.fov * Math.PI / 360) / camera.zoom)
    const order = ['hero', 'game', 'herd', 'far'], cur = order.indexOf(this.quality)
    let want = 'far'
    for (const q of order) if (this.lod[q] !== undefined && share >= this.lod[q] * (order.indexOf(q) < cur ? 1.15 : 0.87)) { want = q; break }
    if (want !== this.quality) this.setQuality(want)
  }

  /**
   * Give the creature a voice: its 'voice' events (calls, threats, breaths from actions and life)
   * play through createVoicePlayer from src/voice/player.js. Pass an AudioContext, a three.js
   * AudioListener, a player, or null to silence it. Returns the player.
   */
  setVoice(audio) {
    this._unvoice?.()
    this._unvoice = null
    if (!audio) return null
    const player = audio.listen ? audio : createVoicePlayer(audio.context ?? audio)
    this._unvoice = player.listen(this.motion)
    this.voicePlayer = player
    return player
  }

  /**
   * Advance the creature. input: { velocity, heading, lookAt, alert, ... } as Motion reads it.
   * velocity and lookAt may be Vector3s or arrays, in the space of the creature's parent.
   * @param {number} dt seconds
   * @param {object} [input]
   */
  update(dt, input) {
    // The host moved or turned us: start the motion afresh there, so feet and springs do not stretch across the jump.
    if (!this.position.equals(this._root) || !this.quaternion.equals(this._rootQ)) this.teleport(this.position, this.quaternion)
    const m = this.motion, pose = m.pose
    if (input) {
      const i = { ...input }
      if (i.velocity) i.velocity = toArray(i.velocity)
      if ('lookAt' in i) i.lookAt = toArray(i.lookAt)
      m.update(dt, i)
    } else m.update(dt)
    const rp = pose.root.pos, rq = pose.root.q
    this.position.set(rp[0], rp[1], rp[2])
    this.quaternion.set(rq[0], rq[1], rq[2], rq[3])
    this._root.copy(this.position)
    this._rootQ.copy(this.quaternion)
    this.syncPose()
    const u = this.uniforms
    u.time.value = m.time; u.glow.value = pose.glow; if (pose.glow > 0) u.glowDriven.value = 1; u.blink.value = pose.blink; u.flush.value = pose.flush; u.breath.value = pose.breath
    return this
  }

  /**
   * Put the creature somewhere new, facing the way `rotation` turns +Z (only its yaw is used).
   * Motion restarts there with the same listeners and input. Setting position or rotation and then calling update() does the same.
   * @param {Vector3|number[]} position
   * @param {import('three').Quaternion} [rotation]
   */
  teleport(position, rotation = this.quaternion) {
    const p = toArray(position), f = new Vector3(0, 0, 1).applyQuaternion(rotation), old = this.motion
    this.motion = new Motion(this.plan, { ...this.env, pos: p, heading: Math.atan2(f.x, f.z) })
    this.motion.listeners = old.listeners
    Object.assign(this.motion.input, old.input)
    const rp = this.motion.pose.root.pos, rq = this.motion.pose.root.q
    this.position.set(rp[0], rp[1], rp[2]); this.quaternion.set(rq[0], rq[1], rq[2], rq[3])
    this._root.copy(this.position); this._rootQ.copy(this.quaternion)
    return this
  }

  /** Copy motion.pose into the bones, the bounding sphere and the hit capsules. update() does this; call it after editing the pose by hand. */
  syncPose() {
    const pose = this.motion.pose, { joints } = this.plan, bones = this.bones
    for (let j = 0; j < joints.length; j++) {
      const b = bones[j], a = joints[j].parent, ps = a >= 0 ? pose.s[a] || 1 : 1, s = pose.s[j] || 1, o3 = j * 3, o4 = j * 4
      b.position.set((pose.offset[o3] + pose.p[o3]) / ps, (pose.offset[o3 + 1] + pose.p[o3 + 1]) / ps, (pose.offset[o3 + 2] + pose.p[o3 + 2]) / ps)
      b.quaternion.set(pose.q[o4], pose.q[o4 + 1], pose.q[o4 + 2], pose.q[o4 + 3])
      b.scale.setScalar(s / ps)
    }
    // Joint positions in the creature's own space, for culling and hit volumes.
    const inv = qInv(pose.root.q), rp = pose.root.pos, local = this._local ??= new Float32Array(joints.length * 3)
    let cx = 0, cy = 0, cz = 0, n = 0
    for (let j = 0; j < joints.length; j++) {
      const w = pose.worldP(j), l = qRotate(inv, [w[0] - rp[0], w[1] - rp[1], w[2] - rp[2]])
      local[j * 3] = l[0]; local[j * 3 + 1] = l[1]; local[j * 3 + 2] = l[2]
      if (this.reach[j] > 0) { cx += l[0]; cy += l[1]; cz += l[2]; n++ }
    }
    n = Math.max(1, n); cx /= n; cy /= n; cz /= n
    let r = 0
    for (let j = 0; j < joints.length; j++) if (this.reach[j] > 0) r = Math.max(r, Math.hypot(local[j * 3] - cx, local[j * 3 + 1] - cy, local[j * 3 + 2] - cz) + this.reach[j] * (pose.s[j] || 1))
    this.mesh.boundingSphere.center.set(cx, cy, cz)
    this.mesh.boundingSphere.radius = r
    for (const h of this.hitVolumes) {
      h.a.fromArray(local, h.joint * 3); h.b.fromArray(local, h.end * 3)
      h.radius = h.rest * (pose.s[h.joint] || 1)
    }
  }

  /**
   * Hit capsules in world space: [{ chain, role, joint, a, b, radius }]. Updates the world matrix first.
   * creature.hitVolumes holds the same capsules in the creature's own space, refreshed by update().
   */
  worldHitVolumes() {
    this.updateWorldMatrix(true, false)
    return this.hitVolumes.map(h => ({ chain: h.chain, role: h.role, joint: h.joint, radius: h.radius * this.matrixWorld.getMaxScaleOnAxis(), a: h.a.clone().applyMatrix4(this.matrixWorld), b: h.b.clone().applyMatrix4(this.matrixWorld) }))
  }

  /**
   * Start an action: 'call', 'bite', 'strike', 'threat', 'eat', 'sleep', 'die' and others the body supports.
   * @returns {Promise<void>} resolves when the action ends
   */
  play(action, options) {
    return this.motion.play ? Promise.resolve(this.motion.play(action, options)) : Promise.resolve()
  }

  /**
   * An Object3D that follows a named place on the body ('mouth', 'eyes', 'saddle', ...). Its +Z points along the socket.
   * @param {string} name
   * @returns {Object3D|null}
   */
  getSocket(name) {
    if (this.sockets.has(name)) return this.sockets.get(name)
    const s = this.plan.sockets[name]
    if (!s) return null
    const o = new Object3D(), bind = this.plan.joints[s.joint].pos
    o.name = 'socket.' + name
    o.position.set(s.pos[0] - bind[0], s.pos[1] - bind[1], s.pos[2] - bind[2])
    const q = qLook(s.dir, Math.abs(s.dir[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])
    o.quaternion.set(q[0], q[1], q[2], q[3])
    this.bones[s.joint].add(o)
    this.sockets.set(name, o)
    return o
  }

  /** Names of the sockets this body has. */
  get socketNames() { return Object.keys(this.plan.sockets) }

  /**
   * Rebuild the mesh at another quality. The skeleton, motion and materials stay.
   * @param {'hero'|'game'|'herd'|'far'} quality
   */
  setQuality(quality) {
    if (quality === this.quality) return this
    const old = this.mesh.geometry, g = this._levels.get(quality) ?? buildGeometry(this.plan, quality)
    this.mesh.geometry = g
    g.userData.reach ??= jointReach(this.plan, g)
    this.reach = g.userData.reach
    if (this.lod) this._levels.set(quality, g)
    else { old.dispose(); this._levels = new Map([[quality, g]]) }
    this.quality = quality
    this.syncPose()
    return this
  }

  /** Triangles drawn, all groups. */
  get triangles() { return this.mesh.geometry.index.count / 3 }

  /** Free GPU memory. The creature cannot be drawn again afterwards. */
  dispose() {
    this._unvoice?.()
    for (const g of new Set([this.mesh.geometry, ...this._levels.values()])) g.dispose()
    for (const m of [].concat(this.mesh.material)) m.dispose()
    this.skeleton.dispose()
    this.removeFromParent()
  }
}

/**
 * Grow a creature from a genome or a partial one, e.g. { clade: 'hexhorn', size: 5, seed: 7 }.
 * @param {object} [genome]
 * @param {object} [options]  see Creature
 * @returns {Creature}
 */
export function createCreature(genome = {}, options = {}) {
  return new Creature(resolveGenome(genome), options)
}

