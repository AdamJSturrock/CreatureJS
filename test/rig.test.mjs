import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { PlanBuilder } from '../src/core/plan.js'
import { Pose, skinMesh } from '../src/motion/pose.js'
import { Motion } from '../src/motion/index.js'
import { describeControls, applyControls, rigFor } from '../src/rig/controls.js'
import { clampRotation, twistAngle } from '../src/rig/limits.js'
import { boneNames } from '../src/rig/names.js'
import { compileRecipe, sampleRecipe, springStep, playRecipe } from '../src/rig/recipe.js'
import { exportGLB, exportRig, readGLB, bakeClip } from '../src/runtime/export.js'
import { qAxis } from '../src/core/math.js'

const plan = grow(resolveGenome({ clade: 'stalker', seed: 2 }))
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const tips = (p, pose) => p.contacts.map(f => pose.worldP(f.joint))

// A small body with limits on every joint, to prove limits hold.
function limited() {
  const b = new PlanBuilder({ clade: 'test' })
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [[0, 1, -0.5], [0, 1.05, 0], [0, 1, 0.5]], radius: 0.2 })
  const head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, points: [[0, 1.05, 0.55], [0, 1.05, 0.85]], radius: 0.1, limits: [{ max: 0.5 }] })
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.1, points: [[0, 0.98, 0.58], [0, 0.95, 0.84]], radius: 0.05, limits: [{ axis: [1, 0, 0], min: -0.05, max: 0.3 }] })
  b.pair((s, n) => {
    for (const [z, name] of [[0.35, 'fore'], [-0.35, 'hind']]) {
      const leg = b.chain({ name: name + n, role: 'leg', on: spine, at: z > 0 ? 0.85 : 0.15, points: [[s * 0.15, 0.95, z], [s * 0.18, 0.55, z + 0.12], [s * 0.18, 0.12, z - 0.05], [s * 0.18, 0.03, z + 0.08]], radius: 0.05,
        limits: [{ max: 0.9 }, { axis: [1, 0, 0], min: -1.2, max: 0.6 }, { axis: [1, 0, 0], min: -0.8, max: 1.2 }] })
      b.foot(leg, { radius: 0.03 })
    }
  })
  void jaw
  return b.finish({ size: 1.2 })
}

test('controls are all zero at rest and change nothing at zero', () => {
  const pose = new Pose(plan).fk(), before = Array.from(pose.P)
  const zero = Object.fromEntries([...rigFor(plan).channels.keys()].map(a => [a, 0]))
  applyControls(pose, zero)
  assert.deepEqual(Array.from(pose.P), before)
  applyControls(pose, { 'spine.arch': 0.3 })
  assert.ok(Array.from(pose.P).some((v, i) => Math.abs(v - before[i]) > 1e-3), 'a non-zero control must move joints')
})

test('describeControls names the controls an agent needs, with ranges and meanings', () => {
  const d = describeControls(plan), names = d.controls.map(c => c.name)
  for (const n of ['body', 'spine', 'neck', 'head', 'head.aim', 'jaw.open', 'tail', 'foot.fore.L', 'foot.hind.R', 'lids', 'breath', 'glow']) assert.ok(names.includes(n), n)
  for (const c of d.controls) for (const ch of c.channels) {
    assert.ok(ch.min <= 0 && ch.max >= 0, `${ch.address} range ${ch.min}..${ch.max} must include rest`)
    assert.ok(ch.unit && ch.plus, ch.address)
  }
  assert.ok(d.controls.find(c => c.name === 'foot.fore.L').bones[2].startsWith('leg_fore_L_'))
})

test('planted feet stay put while the body crouches, turns and arches', () => {
  const pose = new Pose(plan).fk(), before = tips(plan, pose), hip = pose.worldP(plan.chains[0].base)
  const r = applyControls(pose, { 'body.y': '-70%', 'body.yaw': 0.3, 'spine.arch': 0.4, 'spine.bend': 0.3 })
  tips(plan, pose).forEach((t, i) => assert.ok(dist(t, before[i]) < 1e-3, `foot ${i} drifted ${dist(t, before[i])}`))
  assert.ok(hip[1] - pose.worldP(plan.chains[0].base)[1] > 0.1, 'the body must actually crouch')
  assert.ok(r.miss < 1e-3)
})

test('a foot lifts when asked and never goes through the ground', () => {
  const pose = new Pose(plan).fk(), f = plan.contacts.find(c => plan.chains[c.chain].name === 'fore.L')
  applyControls(pose, { 'foot.fore.L.lift': 0.2 })
  assert.ok(Math.abs(pose.worldP(f.joint)[1] - (plan.joints[f.joint].pos[1] + 0.2)) < 2e-3)
  pose.reset()
  applyControls(pose, { 'foot.fore.L.lift': -0.5 }, { ground: () => 0 })
  assert.ok(pose.worldP(f.joint)[1] >= f.radius - 1e-6, 'foot below the ground')
})

test('joint limits hold whatever the value', () => {
  const p = limited(), pose = new Pose(p)
  const jaw = p.chains.find(c => c.role === 'jaw').base, lim = p.joints[jaw].limit
  const r = applyControls(pose, { 'jaw.open': 5 }, { })
  const a = twistAngle(pose.get(jaw), [1, 0, 0])
  assert.ok(a <= lim.max + 1e-4 && a >= lim.min - 1e-4, `jaw at ${a}`)
  const raw = new Pose(p); raw.turn(jaw, qAxis([1, 0, 0], 2)); assert.ok(twistAngle(raw.get(jaw), [1, 0, 0]) > lim.max, 'positive control: unclamped would break the limit')
  assert.ok(r.limited?.includes('jaw.open') || r.clamped > 0)
  const d = describeControls(p).controls.find(c => c.name === 'jaw.open').channels[0]
  assert.ok(d.max <= 0.31 && d.max > 0.2, `jaw range from limits, got ${d.max}`)
  const q = clampRotation(qAxis([0, 1, 0], 1.5), { max: 0.5 }, [0, 0, 1])
  assert.ok(2 * Math.acos(Math.min(1, Math.abs(q[3]))) <= 0.5 + 1e-6)
})

test('controls compose on top of Motion and persist across updates', () => {
  const m = new Motion(plan), jaw = plan.chains.find(c => c.role === 'jaw').base
  for (let i = 0; i < 30; i++) m.update(1 / 60)
  const shut = m.pose.get(jaw)
  applyControls(m, { 'jaw.open': 0.6 })
  for (let i = 0; i < 30; i++) m.update(1 / 60)
  assert.ok(Math.abs(twistAngle(m.pose.get(jaw), [1, 0, 0]) - twistAngle(shut, [1, 0, 0])) > 0.4)
})

test('recipes are springs: start at rest, arrive, hold, return', () => {
  assert.equal(springStep(0, 0.5, 0.4), 0)
  assert.ok(Math.abs(springStep(3, 0.5, 0.4) - 1) < 1e-3)
  assert.ok(Math.max(...Array.from({ length: 50 }, (_, i) => springStep(i * 0.02, 0.42, 0.5))) > 1.02, 'spring overshoots')
  const c = compileRecipe({ steps: [{ control: 'jaw.open', to: '50%', at: 0.2, ease: 'snap', hold: 0.3 }, { control: 'nope.x', to: 1 }] }, plan)
  assert.equal(c.warnings.length, 1)
  const max = rigFor(plan).channels.get('jaw.open').max
  assert.equal(sampleRecipe(c, 0.1)['jaw.open'], 0)
  assert.ok(Math.abs(sampleRecipe(c, 0.5)['jaw.open'] - max / 2) < 0.02 * max)
  assert.ok(Math.abs(sampleRecipe(c, 2)['jaw.open']) < 1e-3)
  assert.deepEqual(sampleRecipe(c, 0.37), sampleRecipe(c, 0.37))
  const m = new Motion(plan), h = playRecipe(m, c)
  for (let i = 0; i < 30; i++) m.update(1 / 60)
  assert.ok(h.time > 0.49 && !h.done)
})

test('bone names are readable and unique', () => {
  const names = boneNames(plan)
  assert.equal(new Set(names).size, names.length)
  assert.ok(names.includes('leg_fore_L_2') && names.includes('spine_0') && names.includes('jaw_0'))
})

test('export: GLB with skin, aligned bones, sockets, clips and the genome, reloads exactly in three.js', async () => {
  const { glb, json, plan: p, mesh } = exportGLB({ clade: 'stalker', seed: 2 }, { clips: ['idle', 'crouch', 'call'], quality: 'far' })
  const back = readGLB(glb)
  assert.equal(back.json.scenes[0].extras.creaturejs.genome.seed, 2)
  assert.equal(json.skins[0].joints.length, p.joints.length + 1)
  assert.ok(back.json.nodes.some(n => n.name === 'socket_mouth'))
  assert.deepEqual(back.json.animations.map(a => a.name), ['idle', 'crouch', 'call'])
  // inverse bind times bind world is identity for a bone, and +Y runs along it
  const rig = exportRig(p), bone = rig.bones.find(b => b.name === 'leg_fore_L_1')
  const [x, y, z, w] = bone.rotation, Y = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], along = [0, 1, 2].map(i => bone.tail[i] - bone.head[i]), l = Math.hypot(...along)
  assert.ok(Math.abs(Y[0] * along[0] / l + Y[1] * along[1] / l + Y[2] * along[2] / l - 1) < 1e-6)
  const THREE = await import('three'), { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', ok, no))
  const skinned = []; gltf.scene.traverse(o => { if (o.isSkinnedMesh) skinned.push(o) })
  const mixer = new THREE.AnimationMixer(gltf.scene), clip = gltf.animations.find(a => a.name === 'crouch')
  const frames = back.read(back.json.animations.find(a => a.name === 'crouch').samplers[0].input), F = 18
  mixer.clipAction(clip).play(); mixer.setTime(frames[F])
  gltf.scene.updateMatrixWorld(true)
  // the same frame straight from the baker, skinned on the CPU
  const baked = bakeClip(p, 'crouch').frames[F], m = { pose: new Pose(p) }
  m.pose.q.set(baked.q); m.pose.p.set(baked.p); m.pose.s.set(baked.s); m.pose.fk()
  const want = skinMesh(p, m.pose, mesh).position, bind = mesh.position, v = new THREE.Vector3()
  let worst = 0, moved = 0
  for (const s of skinned) {
    s.skeleton.update()
    const pos = s.geometry.attributes.position
    for (let i = 0; i < pos.count; i += 5) {
      v.fromBufferAttribute(pos, i); s.applyBoneTransform(i, v)
      worst = Math.max(worst, Math.hypot(v.x - want[i * 3], v.y - want[i * 3 + 1], v.z - want[i * 3 + 2]))
      moved = Math.max(moved, Math.hypot(v.x - bind[i * 3], v.y - bind[i * 3 + 1], v.z - bind[i * 3 + 2]))
    }
  }
  assert.ok(moved > 0.05, 'positive control: the crouch frame must differ from bind')
  assert.ok(worst < 1e-4, `skinned positions differ by ${worst} m`)
})

test('mcp server: initialize, list tools, create, tweak and look over stdio', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'creature-mcp-'))
  const p = spawn(process.execPath, [new URL('../tools/mcp.mjs', import.meta.url).pathname, '--workspace', ws], { stdio: ['pipe', 'pipe', 'ignore'] })
  let buf = '', id = 0
  const waiting = new Map()
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m) } })
  const call = (method, params) => new Promise(ok => { const n = ++id; waiting.set(n, ok); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n') })
  const tool = async (name, args) => (await call('tools/call', { name, arguments: args })).result
  try {
    assert.equal((await call('initialize', { protocolVersion: '2025-06-18', capabilities: {} })).result.serverInfo.name, 'creaturejs')
    const names = (await call('tools/list', {})).result.tools.map(t => t.name)
    for (const n of ['list_clades', 'describe_genes', 'create_creature', 'tweak_creature', 'look', 'filmstrip', 'describe_controls', 'pose', 'play_recipe', 'breed', 'create_biosphere', 'export_glb', 'save', 'load', 'undo']) assert.ok(names.includes(n), n)
    assert.ok(!(await tool('create_creature', { name: 'a', clade: 'stalker', seed: 4 })).isError)
    const bad = await tool('tweak_creature', { name: 'a', edits: ['legs.lenght+0.1'] })
    assert.ok(bad.isError && /legs\.length/.test(bad.content[0].text), 'a typo must fail with the right gene in the message')
    const r = await tool('tweak_creature', { name: 'a', edits: ['legs.length+0.1'], look: true, views: 'side' })
    assert.ok(r.content.some(c => c.type === 'image' && c.data.length > 1000))
    assert.equal((await call('nope', {})).error.code, -32601)
  } finally { p.kill() }
})

test('export takes a live Creature from createCreature, and a plain mesh without a rig', async () => {
  const { createCreature } = await import('../src/runtime/creature.js')
  const c = createCreature({ clade: 'stalker', seed: 3 })
  const r = exportGLB(c, { clips: [], quality: 'far' })
  assert.equal(r.plan, c.plan)
  assert.equal(readGLB(r.glb).json.skins[0].joints.length, c.plan.joints.length + 1)
  const plain = readGLB(exportGLB({ clade: 'stalker', seed: 3 }, { rig: false, quality: 'far' }).glb).json
  assert.ok(!plain.skins && !plain.animations && !plain.meshes[0].primitives[0].attributes.JOINTS_0)
})
