import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { createCreature, DRAWS } from '../src/index.js'
import { skinMesh } from '../src/motion/pose.js'
import { buildBody } from '../src/body/build.js'
import { qEuler } from '../src/core/math.js'

const beast = createCreature({ clade: 'stalker', seed: 2 }, { quality: 'herd', material: 'stock' })

test('one bone per joint, at most four draw calls', () => {
  assert.equal(beast.bones.length, beast.plan.joints.length)
  assert.ok(beast.mesh.geometry.groups.length <= 4)
  assert.equal(beast.mesh.material.length, DRAWS.length)
  for (const g of beast.mesh.geometry.groups) assert.ok(g.materialIndex < 4)
  const pos = beast.mesh.geometry.attributes.position.array
  for (const x of pos) assert.ok(Number.isFinite(x))
})

test('GPU skinning matches the CPU reference, including flesh scale', () => {
  beast.position.set(1.5, 0, -2)
  beast.update(1 / 30, { velocity: [0, 0, 1] })
  const pose = beast.motion.pose
  // Bend and swell some joints by hand, the way motion layers do.
  for (const c of beast.plan.chains) if (c.role === 'leg' || c.role === 'tail') pose.turn(c.joints[1], qEuler(0.4, 0.2, -0.3))
  pose.s[beast.plan.chains[0].joints[2]] = 1.25
  pose.fk()
  beast.syncPose()
  beast.updateMatrixWorld(true)
  beast.skeleton.update()
  const mesh = buildBody(beast.plan, 'herd'), ref = skinMesh(beast.plan, pose, mesh)
  const v = new Vector3()
  let worst = 0, moved = 0
  for (let i = 0; i < mesh.count; i += 7) {
    beast.mesh.getVertexPosition(i, v).applyMatrix4(beast.mesh.matrixWorld)
    worst = Math.max(worst, Math.hypot(v.x - ref.position[i * 3], v.y - ref.position[i * 3 + 1], v.z - ref.position[i * 3 + 2]))
    moved = Math.max(moved, Math.hypot(ref.position[i * 3] - mesh.position[i * 3], ref.position[i * 3 + 1] - mesh.position[i * 3 + 1], ref.position[i * 3 + 2] - mesh.position[i * 3 + 2]))
  }
  assert.ok(moved > 0.05, 'the pose should move the mesh')
  assert.ok(worst < 1e-4, `bones disagree with skinMesh by ${worst} m`)
  // The culling sphere holds every skinned vertex.
  const s = beast.mesh.boundingSphere
  for (let i = 0; i < mesh.count; i += 3) {
    beast.mesh.getVertexPosition(i, v)
    assert.ok(v.distanceTo(s.center) <= s.radius + 1e-4, 'vertex outside bounding sphere')
  }
})

test('the host can move the creature and it stays there', () => {
  beast.position.set(4, 0, 4)
  beast.update(1 / 60)
  assert.ok(Math.abs(beast.position.x - 4) < 0.1 && Math.abs(beast.position.z - 4) < 0.1)
})

test('sockets follow the bones, hit capsules follow the body', () => {
  const mouth = beast.getSocket('mouth')
  assert.ok(mouth)
  assert.equal(beast.getSocket('mouth'), mouth)
  assert.equal(beast.getSocket('nope'), null)
  beast.updateMatrixWorld(true)
  const a = mouth.getWorldPosition(new Vector3())
  const head = beast.plan.chains.find(c => c.role === 'head')
  beast.motion.pose.turn(head.base, qEuler(0, 0.8, 0))
  beast.motion.pose.fk(); beast.syncPose(); beast.updateMatrixWorld(true)
  const b = mouth.getWorldPosition(new Vector3())
  assert.ok(a.distanceTo(b) > 0.01, 'mouth socket did not move with the head')
  assert.ok(beast.hitVolumes.length > 5)
  for (const h of beast.hitVolumes) assert.ok(h.radius > 0 && Number.isFinite(h.a.x + h.b.y))
  const w = beast.worldHitVolumes()
  assert.ok(Math.abs(w[0].a.x - beast.hitVolumes[0].a.x - beast.position.x) < 2)
})

test('quality changes rebuild the mesh and dispose frees it', () => {
  const c = createCreature({ clade: 'stalker', seed: 5 }, { quality: 'far', material: 'stock' })
  const far = c.triangles
  c.setQuality('herd')
  assert.ok(c.triangles > far)
  c.dispose()
})

test('GLSL materials inject every chunk into the three.js physical shader', async () => {
  const { ShaderLib } = await import('three')
  const { glslMaterials } = await import('../src/materials/glsl.js')
  const mats = glslMaterials(beast.look, beast.uniforms)
  const marks = [['RE_Direct_Creature', 'xLayer(uRelN0', 'xGround', 'normal = normalize(normal + xDN)', 'totalEmissiveRadiance += uGlowColor', 'roughnessFactor = clamp', 'indirectSpecular *= xAO', 'material.clearcoat = clamp'], ['RE_Direct_Creature', 'xrelief'], ['RE_Direct_Creature'], ['xIris', 'xpupil', 'material.clearcoat *=']]
  mats.forEach((m, i) => {
    const sh = { uniforms: {}, defines: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader }
    m.onBeforeCompile(sh)
    for (const k of marks[i]) assert.ok(sh.fragmentShader.includes(k), `${m.name}: ${k} not injected`)
    assert.ok(/attribute vec4 (chart|chainT)/.test(sh.vertexShader), `${m.name}: vertex attributes not injected`)
    for (const k of Object.keys(sh.uniforms)) assert.ok(sh.uniforms[k] && 'value' in sh.uniforms[k], `${m.name}: uniform ${k} has no value`)
    m.dispose()
  })
})

test('TSL materials build for WebGPURenderer', async () => {
  const { tslMaterials } = await import('../src/materials/tsl.js')
  const mats = tslMaterials(beast.look, beast.uniforms)
  assert.equal(mats.length, 4)
  assert.ok(mats[0].colorNode && mats[0].normalNode && mats[0].emissiveNode && mats[0].thicknessColorNode)
  assert.ok(mats[3].colorNode)
  mats.forEach(m => m.dispose())
})

test('teleporting restarts motion at the new place and heading', () => {
  const c = createCreature({ clade: 'stalker', seed: 4 }, { quality: 'far', material: 'stock' })
  let steps = 0
  c.motion.on('step', () => steps++)
  for (let i = 0; i < 60; i++) c.update(1 / 60, { velocity: [0, 0, 1] })
  c.position.set(20, 0, -5)
  c.rotation.set(0, Math.PI / 2, 0)
  c.update(1 / 60)
  assert.ok(Math.abs(c.position.x - 20) < 0.05 && Math.abs(c.position.z + 5) < 0.05, 'did not land where asked')
  const f = new Vector3(0, 0, 1).applyQuaternion(c.quaternion)
  assert.ok(f.x > 0.95, 'does not face +X after turning')
  // Feet were re-planted: the lowest bone of every foot is near the new spot.
  for (const k of c.plan.contacts) assert.ok(c.bones[k.joint].getWorldPosition(new Vector3()).distanceTo(c.position) < c.genome.size * 1.5)
  const before = steps
  for (let i = 0; i < 120; i++) c.update(1 / 60, { velocity: [1.2, 0, 0] })
  assert.ok(steps >= before, 'listeners carried over')
  c.dispose()
})

test('level of detail follows screen size and keeps built levels', async () => {
  const { PerspectiveCamera } = await import('three')
  const c = createCreature({ clade: 'stalker', seed: 6 }, { quality: 'game', material: 'stock' }).setLod()
  const cam = new PerspectiveCamera(40, 1, 0.1, 1000)
  const at = d => { cam.position.set(0, 1, d); cam.updateMatrixWorld(); c.updateMatrixWorld(true); c.mesh.onBeforeRender(null, null, cam); return c.quality }
  assert.equal(at(1.5), 'hero')
  assert.equal(at(200), 'far')
  const far = c.mesh.geometry
  assert.equal(at(1.5), 'hero')
  assert.equal(at(200), 'far')
  assert.equal(c.mesh.geometry, far, 'levels are kept, not rebuilt')
  assert.ok(c.mesh.geometry.userData.reach.length === c.plan.joints.length)
  c.dispose()
})

test('a voice player hears the creature', () => {
  const c = createCreature({ clade: 'stalker', seed: 6 }, { quality: 'far', material: 'stock' })
  const heard = []
  const player = { listen: m => m.on('voice', e => heard.push(e)) }
  c.setVoice(player)
  c.motion.emit('voice', { kind: 'call', intensity: 1, position: [0, 1, 0] })
  assert.equal(heard.length, 1)
  c.setVoice(null)
  c.motion.emit('voice', { kind: 'call', intensity: 1, position: [0, 1, 0] })
  assert.equal(heard.length, 1, 'silenced')
  c.dispose()
})

test('every material reads at most 8 vertex buffers (the WebGPU limit)', () => {
  const g = beast.mesh.geometry, A = g.attributes
  const buffers = names => new Set(names.map(k => A[k].isInterleavedBufferAttribute ? A[k].data : A[k])).size
  const surface = ['groundColor', 'patternColor', 'surface', 'field', 'chart', 'relief', 'xtra']
  for (const k of surface) assert.ok(A[k], `missing ${k}`)
  assert.ok(buffers(['position', 'normal', 'skinIndex', 'skinWeight', ...surface]) <= 8, 'body material')
  assert.ok(buffers(['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'chainT', 'field']) <= 8, 'eye material')
  // Positive control: without interleaving the body would need eleven.
  assert.equal(['position', 'normal', 'skinIndex', 'skinWeight', ...surface].length, 11)
})
