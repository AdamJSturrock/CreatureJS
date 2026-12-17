// Export a creature as a rigged glTF binary (.glb) or a rig description.
// No three.js and no DOM: it runs in node, in workers and in the browser.
//
//   const { glb } = exportGLB({ clade: 'stalker', seed: 3 }, { clips: ['idle', 'walk'] })
//
// What is inside:
//   one skinned mesh in up to four primitives (body, hard, clear, eye) sharing one vertex buffer,
//   vertex colours (COLOR_0) and per-vertex surface values (_SURFACE: roughness, glow, detail, mask),
//   a `root` bone at the ground under the plan's bones, named like `leg_fore_L_2`,
//   bone axes along the bone (+Y towards the child, +Z towards the chain's up side) unless boneFrames: 'identity',
//   sockets as empty nodes (`socket_mouth`, +Z along the socket),
//   baked clips from Motion and recipes, and the genome in scene.extras.creaturejs so it can be reopened.

import { resolveGenome, grow } from '../genome/genome.js'
import '../clades/index.js'
import { buildBody } from '../body/build.js'
import { SLOT } from '../body/sink.js'
import { paint } from '../skin/paint.js'
import { Motion } from '../motion/index.js'
import { Pose } from '../motion/pose.js'
import { resolveLook } from '../materials/look.js'
import { sub, norm, cross, perp, qMul, qInv, qRotate, qLook, qSlerp } from '../core/math.js'
import { boneNames, socketName } from '../rig/names.js'
import { describeControls, applyControls } from '../rig/controls.js'
import { playRecipe, RECIPES } from '../rig/recipe.js'

/** Draw groups of the export, in material order. Same merge as the runtime: at most four. */
export const PRIMITIVES = [
  { name: 'body', slots: ['flesh', 'strand'] },
  { name: 'hard', slots: ['hard'] },
  { name: 'clear', slots: ['membrane', 'gel'] },
  { name: 'eye', slots: ['eye'] }
]

/** Clips exportGLB bakes by default. */
export const CLIPS = ['idle', 'walk', 'run', 'call', 'strike']

/** Rotation whose columns are the unit vectors x, y, z. */
function qBasis(x, y, z) {
  const t = x[0] + y[1] + z[2]
  let q
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4] }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s] }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s] }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s] }
  const l = Math.hypot(...q)
  return q.map(v => v / l)
}

/**
 * Bind rotation of every joint in the exported skeleton.
 * 'aligned': +Y along the bone towards its child, +Z towards the chain's up side (Blender's bone convention).
 * 'identity': every bone keeps the creature's axes.
 */
export function boneFrames(plan, mode = 'aligned') {
  return plan.joints.map(j => {
    if (mode === 'identity') return [0, 0, 0, 1]
    const c = plan.chains[j.chain], k = c.joints.indexOf(j.id), J = c.joints
    const a = k < J.length - 1 ? k : k - 1
    const y = norm(sub(plan.joints[J[a + 1]].pos, plan.joints[J[a]].pos)), z = perp(c.frame(j.t).up, y), x = cross(y, z)
    return qBasis(x, y, z)
  })
}

/** Grow, build and paint whatever we were given: a genome, a partial genome, a Creature or { plan, mesh }. */
function source(input, quality) {
  if (!input?.isObject3D && input?.plan && ArrayBuffer.isView(input?.mesh?.position)) return { plan: input.plan, mesh: input.mesh, genome: input.plan.genome }
  const genome = resolveGenome(input?.isObject3D ? input.genome : input)
  const plan = input?.isObject3D && input.plan ? input.plan : grow(genome)
  const mesh = buildBody(plan, quality)
  Object.assign(mesh, paint(plan, mesh))
  return { plan, mesh, genome }
}

/** Speed in m/s for a locomotion clip name, or 0. */
const gearOf = (gears, name) => ({ walk: gears.walk, trot: gears.trot, run: gears.run })[name] ?? 0
const snap = P => ({ q: P.q.slice(), p: P.p.slice(), s: P.s.slice(), root: { pos: [...P.root.pos], q: [...P.root.q] } })

/**
 * Record a clip from Motion: per frame the pose arrays and the root.
 * Strides start where the gait clock wraps and last one cycle, with the seam spread over the cycle.
 * Actions the body knows (motion.actions) play through motion.play; other names and objects are recipes.
 */
export function bakeClip(plan, name, { fps = 30, controls = {}, rootMotion = false } = {}) {
  const probe = new Motion(plan), speed = gearOf(probe.gears ?? {}, name), stride = speed > 0
  const motion = stride ? new Motion(plan, { skip: ['life', 'actions'] }) : probe
  if (Object.keys(controls).length) applyControls(motion, controls)
  const input = { velocity: [0, 0, speed], heading: 0 }, dt = 1 / 120
  const run = secs => { for (let t = 0; t < secs - 1e-9; t += Math.min(dt, secs - t)) motion.update(Math.min(dt, secs - t), input) }
  run(stride ? Math.max(3, 6 * (motion.state.period ?? 1)) : 2)
  let duration, loop = true, warnings = []
  if (stride) {
    let last = motion.state.phase
    for (let i = 0; i < 2000; i++) { motion.update(dt, input); if (motion.state.phase < last) break; last = motion.state.phase }
    duration = motion.state.period ?? 1
  } else if (name === 'idle') duration = 4
  else {
    loop = false
    if (typeof name === 'string' && Array.isArray(motion.actions) && motion.actions.includes(name) && typeof motion.play === 'function') {
      // measure the action on a twin first, so the clip ends when the animal has recovered
      const twin = new Motion(plan)
      for (let t = 0; t < 2; t += dt) twin.update(dt, input)
      twin.play(name).catch(() => { })
      let t = 0
      while (t < 12 && (twin.state.action === name || t < 0.2)) { twin.update(dt, input); t += dt }
      duration = t + 0.3
      motion.play(name).catch(() => { })
    } else {
      const recipe = typeof name === 'object' ? name : RECIPES[name]
      if (!recipe) throw new RangeError(`Unknown clip "${name}". Clips: ${CLIPS.join(', ')}, ${motion.actions ? 'actions: ' + motion.actions.join(', ') + ', ' : ''}recipes: ${Object.keys(RECIPES).join(', ')}, or a recipe object`)
      const h = playRecipe(motion, recipe)
      duration = h.compiled.duration + 0.4; warnings = h.compiled.warnings
    }
  }
  const blend = loop && !stride ? Math.min(0.5, duration * 0.25) : 0
  const keep = Math.max(2, Math.round(duration * fps) + 1), extra = Math.round(blend * fps), step = duration / (keep - 1), n = plan.joints.length
  const frames = [snap(motion.pose)]
  for (let f = 1; f < keep + extra; f++) { run(step); frames.push(snap(motion.pose)) }
  const start = frames[0].root
  const out = frames.slice(0, keep).map((fr, i) => {
    const root = rootMotion ? { pos: sub(fr.root.pos, [start.pos[0], 0, start.pos[2]]), q: qMul(qInv(start.q), fr.root.q) } : { pos: [0, fr.root.pos[1] - start.pos[1], 0], q: [0, 0, 0, 1] }
    return { q: fr.q, p: fr.p, s: fr.s, root }
  })
  if (blend) {
    // the first `blend` seconds fade in from the frames just past the end, so the last frame meets the first
    for (let i = 0; i < extra; i++) {
      const late = frames[keep - 1 + i], fr = out[i], w = i / extra, q = new Float32Array(n * 4)
      for (let j = 0; j < n; j++) q.set(qSlerp(Array.from(late.q.subarray(j * 4, j * 4 + 4)), Array.from(fr.q.subarray(j * 4, j * 4 + 4)), w), j * 4)
      out[i] = { ...fr, q, p: fr.p.map((v, k) => late.p[k] + (v - late.p[k]) * w), s: fr.s.map((v, k) => late.s[k] + (v - late.s[k]) * w) }
    }
    out[keep - 1] = { ...out[keep - 1], q: out[0].q, p: out[0].p, s: out[0].s }
  } else if (stride) {
    // springs never repeat exactly: spread what is left of the seam over the cycle
    const F = keep - 1, a = out[0], z = out[F]
    for (let j = 0; j < n; j++) {
      const fix = qMul(Array.from(a.q.subarray(j * 4, j * 4 + 4)), qInv(Array.from(z.q.subarray(j * 4, j * 4 + 4))))
      for (let f = 1; f <= F; f++) {
        const q = f === F ? Array.from(a.q.subarray(j * 4, j * 4 + 4)) : qMul(qSlerp([0, 0, 0, 1], fix, f / F), Array.from(out[f].q.subarray(j * 4, j * 4 + 4)))
        out[f].q.set(q, j * 4)
      }
    }
    for (let k = 0; k < n * 3; k++) { const d = a.p[k] - z.p[k]; if (d) for (let f = 1; f <= F; f++) out[f].p[k] += d * f / F }
  }
  return { name: typeof name === 'string' ? name : name.name ?? 'recipe', fps: (keep - 1) / duration, loop, frames: out, warnings }
}

class Bin {
  constructor() { this.parts = []; this.length = 0; this.views = []; this.accessors = [] }
  view(bytes, target) {
    const pad = (4 - (this.length % 4)) % 4
    if (pad) { this.parts.push(new Uint8Array(pad)); this.length += pad }
    const u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.parts.push(u8)
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: u8.byteLength, ...(target ? { target } : {}) })
    this.length += u8.byteLength
    return this.views.length - 1
  }
  accessor(array, type, { target, minmax = false, normalized = false } = {}) {
    const comp = array instanceof Float32Array ? 5126 : array instanceof Uint32Array ? 5125 : array instanceof Uint16Array ? 5123 : 5121
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type], count = array.length / size
    const a = { bufferView: this.view(array, target), componentType: comp, count, type }
    if (normalized) a.normalized = true
    if (minmax) {
      const lo = new Array(size).fill(Infinity), hi = new Array(size).fill(-Infinity)
      for (let i = 0; i < array.length; i++) { const k = i % size; if (array[i] < lo[k]) lo[k] = array[i]; if (array[i] > hi[k]) hi[k] = array[i] }
      a.min = lo; a.max = hi
    }
    this.accessors.push(a)
    return this.accessors.length - 1
  }
  bytes() {
    const out = new Uint8Array(this.length + ((4 - (this.length % 4)) % 4)); let o = 0
    for (const p of this.parts) { out.set(p, o); o += p.byteLength }
    return out
  }
}

function materials(plan) {
  const look = resolveLook(plan), pbr = (roughness, extra = {}) => ({ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: roughness }, ...extra })
  const coat = (f, r) => ({ extensions: { KHR_materials_clearcoat: { clearcoatFactor: f, clearcoatRoughnessFactor: r } } })
  return [
    { name: 'creature.body', ...pbr(look.body.roughness, look.body.clearcoat ? coat(look.body.clearcoat, 0.35) : {}) },
    { name: 'creature.hard', ...pbr(look.hard.roughness, coat(look.hard.clearcoat, 0.3)) },
    { name: 'creature.clear', ...pbr(0.45), doubleSided: true },
    { name: 'creature.eye', ...pbr(0.05, coat(1, 0.02)) }
  ]
}

/**
 * Export a creature as a GLB.
 * @param {object} input  genome (partial is fine), a Creature from createCreature, or { plan, mesh }
 * @param {object} [opts]
 * @param {Array<string|object>} [opts.clips]  'idle' | 'walk' | 'trot' | 'run' | 'call' | 'strike' | recipe names or objects. Default CLIPS. [] for none.
 * @param {string} [opts.quality]  'hero' | 'game' | 'herd' | 'far'
 * @param {'aligned'|'identity'} [opts.boneFrames]  bone axes; 'aligned' suits Blender, Godot and Unity
 * @param {boolean} [opts.rig]  false writes a plain mesh with no skin, bones or clips
 * @param {boolean} [opts.rootMotion]  keep travel on the root bone instead of baking in place
 * @param {object} [opts.controls]  control values added to every clip (also baked as a one-frame 'pose' clip)
 * @param {number} [opts.fps]  clip sample rate, default 30
 * @returns {{ glb: Uint8Array, json: object, stats: object }}
 */
export function exportGLB(input, opts = {}) {
  const { quality = 'game', boneFrames: frameMode = 'aligned', rig = true, rootMotion = false, controls = {}, fps = 30 } = opts
  const clips = rig ? opts.clips ?? CLIPS : []
  const { plan, mesh, genome } = source(input, quality)
  const bin = new Bin(), n = plan.joints.length, names = boneNames(plan), R = boneFrames(plan, frameMode)
  const nodes = [], gltf = {
    asset: { version: '2.0', generator: 'CreatureJS' },
    scene: 0, scenes: [{ name: genome?.name ?? plan.clade, nodes: [0], extras: { creaturejs: { v: 1, genome, controls, quality, boneFrames: frameMode } } }],
    nodes, meshes: [], materials: materials(plan), buffers: [], bufferViews: bin.views, accessors: bin.accessors,
    extensionsUsed: ['KHR_materials_clearcoat']
  }
  nodes.push({ name: genome?.name ?? plan.clade ?? 'creature', children: [] })

  // vertex data shared by every primitive
  const count = mesh.count, attrs = {}
  attrs.POSITION = bin.accessor(mesh.position, 'VEC3', { target: 34962, minmax: true })
  attrs.NORMAL = bin.accessor(mesh.normal, 'VEC3', { target: 34962 })
  attrs.TEXCOORD_0 = bin.accessor(mesh.uv, 'VEC2', { target: 34962 })
  attrs.COLOR_0 = bin.accessor(mesh.bake ?? mesh.color, 'VEC3', { target: 34962 })
  if (mesh.surface) attrs._SURFACE = bin.accessor(mesh.surface, 'VEC4', { target: 34962 })
  if (rig) {
    const J = new (n + 1 > 255 ? Uint16Array : Uint8Array)(count * 4), W = new Float32Array(count * 4)
    for (let v = 0; v < count; v++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += mesh.skinWeight[v * 4 + k]
      for (let k = 0; k < 4; k++) { const w = s > 0 ? mesh.skinWeight[v * 4 + k] / s : k === 0 ? 1 : 0; W[v * 4 + k] = w; J[v * 4 + k] = w > 0 ? mesh.skinIndex[v * 4 + k] + 1 : 0 }
      if (s <= 0) J[v * 4] = 1
    }
    attrs.JOINTS_0 = bin.accessor(J, 'VEC4', { target: 34962 })
    attrs.WEIGHTS_0 = bin.accessor(W, 'VEC4', { target: 34962 })
  }
  const bySlot = new Map(mesh.groups.map(g => [g.slot, mesh.index.subarray(g.start, g.start + g.count)]))
  const primitives = []
  PRIMITIVES.forEach((d, m) => {
    const parts = d.slots.map(s => bySlot.get(SLOT[s])).filter(Boolean)
    const total = parts.reduce((s, p) => s + p.length, 0)
    if (!total) return
    const idx = new (count > 65535 ? Uint32Array : Uint16Array)(total)
    let o = 0
    for (const p of parts) { idx.set(p, o); o += p.length }
    primitives.push({ attributes: attrs, indices: bin.accessor(idx, 'SCALAR', { target: 34963 }), material: m, mode: 4 })
  })
  gltf.meshes.push({ name: 'body', primitives })
  const meshNode = nodes.push({ name: 'body', mesh: 0 }) - 1
  nodes[0].children.push(meshNode)

  const stats = { triangles: mesh.triangles, vertices: count, bones: 0, sockets: 0, clips: [] }
  if (rig) {
    // skeleton: a root bone at the origin, then the plan's joints in order
    const rootNode = nodes.push({ name: 'root', children: [] }) - 1, jointNode = []
    nodes[0].children.push(rootNode)
    for (const j of plan.joints) jointNode[j.id] = nodes.push({ name: names[j.id] }) - 1
    const parentFrame = j => j.parent >= 0 ? R[j.parent] : [0, 0, 0, 1], parentPos = j => j.parent >= 0 ? plan.joints[j.parent].pos : [0, 0, 0]
    for (const j of plan.joints) {
      const node = nodes[jointNode[j.id]], iq = qInv(parentFrame(j)), c = plan.chains[j.chain]
      node.translation = qRotate(iq, sub(j.pos, parentPos(j)))
      const r = qMul(iq, R[j.id]); if (Math.abs(r[3]) < 1 - 1e-9) node.rotation = r
      node.extras = { chain: c.name, role: c.role, index: c.joints.indexOf(j.id), ...(j.limit ? { limit: j.limit } : {}) }
      const parent = j.parent >= 0 ? nodes[jointNode[j.parent]] : nodes[rootNode];
      (parent.children ??= []).push(jointNode[j.id])
    }
    // sockets
    for (const [name, s] of Object.entries(plan.sockets ?? {})) {
      const iq = qInv(R[s.joint]), q = qLook(s.dir, Math.abs(s.dir[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])
      const id = nodes.push({ name: socketName(name), translation: qRotate(iq, sub(s.pos, plan.joints[s.joint].pos)), rotation: qMul(iq, q), extras: { socket: name } }) - 1;
      (nodes[jointNode[s.joint]].children ??= []).push(id)
      stats.sockets++
    }
    // inverse bind matrices, column major
    const ibm = new Float32Array((n + 1) * 16)
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 0)
    for (const j of plan.joints) {
      const [x, y, z, w] = R[j.id], p = j.pos
      const m = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]
      // rows of R^T are the columns of R: m holds R column by column
      const o = (j.id + 1) * 16, col = k => [m[k * 3], m[k * 3 + 1], m[k * 3 + 2]], dotp = v => v[0] * p[0] + v[1] * p[1] + v[2] * p[2]
      const c0 = col(0), c1 = col(1), c2 = col(2)
      ibm.set([c0[0], c1[0], c2[0], 0, c0[1], c1[1], c2[1], 0, c0[2], c1[2], c2[2], 0, -dotp(c0), -dotp(c1), -dotp(c2), 1], o)
    }
    gltf.skins = [{ name: 'skeleton', skeleton: rootNode, joints: [rootNode, ...jointNode], inverseBindMatrices: bin.accessor(ibm, 'MAT4') }]
    nodes[meshNode].skin = 0
    stats.bones = n + 1

    // clips
    const list = [...clips]
    if (Object.keys(controls).length && !list.includes('pose')) list.push('pose')
    gltf.animations = []
    for (const c of list) {
      const clip = c === 'pose' ? poseClip(plan, controls) : bakeClip(plan, c, { fps, controls, rootMotion })
      gltf.animations.push(animation(bin, plan, clip, R, jointNode, rootNode))
      stats.clips.push({ name: clip.name, seconds: Math.round((clip.frames.length - 1) / clip.fps * 100) / 100, loop: clip.loop, warnings: clip.warnings })
    }
    if (!gltf.animations.length) delete gltf.animations
  }

  const body = bin.bytes()
  gltf.buffers.push({ byteLength: body.byteLength })
  const json = new TextEncoder().encode(JSON.stringify(gltf)), jpad = (4 - (json.byteLength % 4)) % 4
  const total = 12 + 8 + json.byteLength + jpad + 8 + body.byteLength, glb = new Uint8Array(total), dv = new DataView(glb.buffer)
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true)
  dv.setUint32(12, json.byteLength + jpad, true); dv.setUint32(16, 0x4e4f534a, true); glb.set(json, 20); glb.fill(0x20, 20 + json.byteLength, 20 + json.byteLength + jpad)
  const b0 = 20 + json.byteLength + jpad
  dv.setUint32(b0, body.byteLength, true); dv.setUint32(b0 + 4, 0x004e4942, true); glb.set(body, b0 + 8)
  stats.bytes = total
  return { glb, json: gltf, stats, plan, mesh }
}

function poseClip(plan, controls) {
  const pose = new Pose(plan)
  applyControls(pose, controls)
  const fr = { q: pose.q.slice(), p: pose.p.slice(), s: pose.s.slice(), root: { pos: [0, 0, 0], q: [0, 0, 0, 1] } }
  return { name: 'pose', fps: 30, loop: false, frames: [fr, fr], warnings: [] }
}

/** Local transform of joint j in a frame, in exported (possibly aligned) bone axes. Mirrors Creature.syncPose. */
export function exportLocal(plan, frame, j, R) {
  const joint = plan.joints[j], a = joint.parent, o3 = j * 3, o4 = j * 4
  const ps = a >= 0 ? frame.s[a] || 1 : 1, s = frame.s[j] || 1
  const off = [(frame.offset[o3] + frame.p[o3]) / ps, (frame.offset[o3 + 1] + frame.p[o3 + 1]) / ps, (frame.offset[o3 + 2] + frame.p[o3 + 2]) / ps]
  const iq = qInv(a >= 0 ? R[a] : [0, 0, 0, 1]), q = [frame.q[o4], frame.q[o4 + 1], frame.q[o4 + 2], frame.q[o4 + 3]]
  return { t: qRotate(iq, off), r: qMul(qMul(iq, q), R[j]), s: s / ps }
}

function animation(bin, plan, clip, R, jointNode, rootNode) {
  const F = clip.frames.length, n = plan.joints.length, offset = new Pose(plan).offset
  const times = Float32Array.from({ length: F }, (_, i) => i / clip.fps), input = bin.accessor(times, 'SCALAR', { minmax: true })
  const samplers = [], channels = []
  const add = (node, path, data, type) => {
    const s = samplers.push({ input, output: bin.accessor(data, type), interpolation: 'LINEAR' }) - 1
    channels.push({ sampler: s, target: { node, path } })
  }
  const rt = new Float32Array(F * 3), rr = new Float32Array(F * 4)
  clip.frames.forEach((f, i) => { rt.set(f.root.pos, i * 3); rr.set(f.root.q, i * 4) })
  add(rootNode, 'translation', rt, 'VEC3'); add(rootNode, 'rotation', rr, 'VEC4')
  for (let j = 0; j < n; j++) {
    const T = new Float32Array(F * 3), Q = new Float32Array(F * 4), S = new Float32Array(F * 3)
    let moved = false, scaled = false, prev = null
    clip.frames.forEach((f, i) => {
      const l = exportLocal(plan, { ...f, offset }, j, R)
      if (prev && prev[0] * l.r[0] + prev[1] * l.r[1] + prev[2] * l.r[2] + prev[3] * l.r[3] < 0) l.r = l.r.map(v => -v)
      prev = l.r
      T.set(l.t, i * 3); Q.set(l.r, i * 4); S.set([l.s, l.s, l.s], i * 3)
      if (Math.abs(f.p[j * 3]) + Math.abs(f.p[j * 3 + 1]) + Math.abs(f.p[j * 3 + 2]) > 1e-6) moved = true
      if (Math.abs(l.s - 1) > 1e-5) scaled = true
    })
    add(jointNode[j], 'rotation', Q, 'VEC4')
    if (moved || scaled) add(jointNode[j], 'translation', T, 'VEC3')
    if (scaled) add(jointNode[j], 'scale', S, 'VEC3')
  }
  return { name: clip.name, samplers, channels, extras: { loop: clip.loop } }
}

/**
 * The rig as plain JSON, for tools and engines that build their own skeleton:
 * bones with parents, bind head and tail positions, bone axes, roles and limits; sockets; feet; the controls.
 * @param {object} input  genome, Creature or BodyPlan
 * @param {{ boneFrames?: 'aligned'|'identity' }} [opts]
 */
export function exportRig(input, { boneFrames: mode = 'aligned' } = {}) {
  const plan = input?.joints && input?.chains ? input : input?.isObject3D && input.plan ? input.plan : grow(resolveGenome(input))
  const names = boneNames(plan), R = boneFrames(plan, mode)
  return {
    v: 1, units: 'metres', axes: '+y up, +z forward, +x the creature\'s left', boneFrames: mode, genome: plan.genome, root: 'root',
    bones: plan.joints.map(j => {
      const c = plan.chains[j.chain], k = c.joints.indexOf(j.id), next = c.joints[k + 1]
      return { name: names[j.id], parent: j.parent >= 0 ? names[j.parent] : 'root', head: j.pos, tail: next !== undefined ? plan.joints[next].pos : null, rotation: R[j.id], chain: c.name, role: c.role, index: k, limit: j.limit ?? null }
    }),
    sockets: Object.entries(plan.sockets ?? {}).map(([name, s]) => ({ name: socketName(name), bone: names[s.joint], position: s.pos, direction: s.dir })),
    feet: plan.contacts.map(f => ({ bone: names[f.joint], chain: plan.chains[f.chain].name, radius: f.radius, kind: f.kind })),
    controls: describeControls(plan)
  }
}

/** Read a GLB back: { json, bin, read(accessorIndex) -> typed array }. Handy for checks and tests. */
export function readGLB(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  if (dv.getUint32(0, true) !== 0x46546c67) throw new TypeError('Not a GLB file')
  const jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl)))
  const bl = dv.getUint32(20 + jl, true), bin = u8.subarray(28 + jl, 28 + jl + bl)
  const read = i => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType]
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type], start = bin.byteOffset + v.byteOffset + (a.byteOffset ?? 0)
    return new T(bin.buffer.slice(start, start + a.count * size * T.BYTES_PER_ELEMENT))
  }
  return { json, bin, read }
}
