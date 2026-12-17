import test from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { Field } from '../src/body/field.js'
import { buildBody } from '../src/body/build.js'
import { Pose, skinMesh } from '../src/motion/pose.js'
import { qAxis } from '../src/core/math.js'
import { SLOT } from '../src/body/sink.js'
import { head, headFrame, cameraEye, TEMPERS, FAMILY_NAMES } from '../src/clades/kit/head.js'
import { margin, pupilShape, eyeShade } from '../src/body/parts/eyes.js'

const D = Math.PI / 180

// A short body and neck with a head on the end, the way a clade grows one.
function rig(spec = {}, finish = true) {
  const b = new PlanBuilder({ clade: 'test' })
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 3, points: [[0, 1, -0.6], [0, 1.02, -0.2], [0, 1, 0.2]], radius: [0.22, 0.25, 0.24] })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [[0, 1.05, 0.25], [0, 1.15, 0.45], [0, 1.22, 0.62]], radius: [0.17, 0.1, 0.075], blend: 0.1 })
  const h = head(b, { on: neck, length: 0.5, ...spec })
  return { b, h, plan: finish ? b.finish({ size: 2, ground: false }) : null }
}

// Signed distance crossings along a vertical line through the head, in head lengths.
function crossings(b, h, z) {
  const f = new Field(b), out = []
  let prev = null
  for (let y = 0.45; y > -0.45; y -= 0.004) {
    const inside = f.eval(...h.frame.P(0, y, z)) < 0
    if (prev !== null && inside !== prev) out.push(y)
    prev = inside
  }
  return out
}

test('every family grows a head with a mouth, sockets and eyes', () => {
  for (const family of FAMILY_NAMES) {
    const { plan } = rig({ family })
    const roles = new Set(plan.chains.map(c => c.role))
    assert.ok(roles.has('head'), family)
    assert.ok(roles.has('jaw'), `${family} has a jaw`)
    assert.ok(roles.has('eye'), `${family} has eye bones`)
    for (const k of ['mouth', 'eyes', 'muzzle']) assert.ok(plan.sockets[k], `${family} socket ${k}`)
    assert.ok(plan.regions.includes('socket'), `${family} socket region`)
    for (const c of plan.chains) if (c.role === 'jaw') assert.ok(plan.rest[c.base], `${family} ${c.name} is closed at rest`)
    const mesh = buildBody(plan, 'far')
    for (let i = 0; i < mesh.position.length; i++) assert.ok(Number.isFinite(mesh.position[i]), `${family} finite`)
  }
})

test('every jaw kind builds', () => {
  for (const jaw of ['single', 'split', 'petal', 'beak', 'mandibles', 'baleen', 'trunk']) {
    const { plan } = rig({ family: 'predator', jaw })
    const jaws = plan.chains.filter(c => c.role === 'jaw')
    assert.ok(jaws.length >= (jaw === 'split' || jaw === 'mandibles' ? 2 : jaw === 'petal' ? 3 : 1), jaw)
    if (jaw === 'trunk') assert.ok(plan.chains.some(c => c.role === 'trunk'))
    if (jaw === 'baleen') assert.ok(plan.parts.some(p => p.kind === 'baleen'))
    assert.ok(buildBody(plan, 'far').triangles > 1000, jaw)
  }
})

test('the closed mouth is one solid seam, and a gap is caught', () => {
  for (const family of ['predator', 'grazer', 'serpent', 'flat', 'round']) {
    const { b, h } = rig({ family, open: 0 }, false)
    for (const z of [0.6, 0.8]) assert.equal(crossings(b, h, z).length, 2, `${family} at z ${z}`)
  }
  // Positive control: a jaw set below the palate leaves a gap the check sees.
  const { b, h } = rig({ family: 'predator', open: 0, lap: -0.06 }, false)
  assert.equal(crossings(b, h, 0.7).length, 4)
})

test('teeth stay inside the closed mouth', () => {
  for (const family of ['predator', 'grazer', 'shovel', 'serpent', 'flat', 'round', 'dome']) {
    const { b } = rig({ family, open: 0 }, false)
    const f = new Field(b), teeth = b.parts.filter(p => p.kind === 'tooth')
    assert.ok(teeth.length > 8, family)
    const out = teeth.filter(p => f.eval(...p.at.map((v, i) => v + p.dir[i] * p.length)) > 0.004)
    assert.ok(out.length <= teeth.length * 0.1, `${family}: ${out.length} of ${teeth.length} tooth tips outside the closed head`)
  }
  // Positive control: the same check flags teeth three times too long.
  const { b } = rig({ family: 'predator', open: 0 }, false)
  const f = new Field(b), long = b.parts.filter(p => p.kind === 'tooth').filter(p => f.eval(...p.at.map((v, i) => v + p.dir[i] * p.length * 3)) > 0.004)
  assert.ok(long.length > 5)
})

test('the upper lid covers the top of the iris by temperament', () => {
  const cover = t => {
    const { b } = rig({ family: 'predator', temper: t }, false)
    const eye = b.parts.find(p => p.kind === 'eye'), L = eye.lids, iris = L.iris * 90 * D
    return (iris - margin(L, 0, 1)) / (2 * iris)
  }
  const calm = cover('calm'), wary = cover('wary'), menacing = cover('menacing')
  assert.ok(calm >= 0.15 && calm < wary && wary < menacing && menacing <= 0.4, `${calm} ${wary} ${menacing}`)
  // The lower lid is near tangent and the corners sit just past the iris, so little white shows.
  const { b } = rig({ family: 'grazer' }, false)
  const L = b.parts.find(p => p.kind === 'eye').lids, iris = L.iris * 90 * D
  assert.ok(margin(L, 0, -1) > -iris)
  assert.ok(Math.abs(margin(L, iris * 1.15, 1) - margin(L, iris * 1.15, -1)) < 12 * D)
})

test('a blink closes the eye', () => {
  const { plan } = rig({ family: 'predator' })
  const mesh = buildBody(plan, 'herd'), U = plan.chains.find(c => c.name === 'lidU.L'), Lo = plan.chains.find(c => c.name === 'lidD.L')
  const eye = plan.parts.find(p => p.kind === 'eye' && p.side === 1), L = eye.lids
  // The two margins meet when both lids turn through their blink angles.
  assert.ok(Math.abs((L.top - U.style.blink.angle) - (L.bottom - Lo.style.blink.angle)) < 1e-9)
  const pose = new Pose(plan)
  pose.turn(U.base, qAxis(U.style.blink.axis, U.style.blink.angle)); pose.turn(Lo.base, qAxis(Lo.style.blink.axis, Lo.style.blink.angle)); pose.fk()
  const shut = skinMesh(plan, pose, mesh), open = skinMesh(plan, new Pose(plan).fk(), mesh)
  // Upper lid verts move down past the gaze line; lid verts follow only their own bone.
  const C = eye.at, up = (m, v) => m.position[v * 3 + 1] - C[1]
  let a = 0, s = 0, n = 0
  for (let v = 0; v < mesh.count; v++) if (mesh.skinIndex[v * 4] === U.base && mesh.skinWeight[v * 4] === 1) { a += up(open, v); s += up(shut, v); n++ }
  assert.ok(n > 50)
  assert.ok(s / n < a / n - 0.003, `upper lid drops: ${a / n} -> ${s / n}`)
})

test('eyes have their own bones and lids are skinned to lid bones', () => {
  const { plan } = rig({ family: 'round', eyes: { pairs: 2 } })
  const mesh = buildBody(plan, 'herd'), eyes = plan.parts.filter(p => p.kind === 'eye')
  assert.equal(eyes.length, 4)
  assert.equal(plan.chains.filter(c => c.role === 'lid').length, 8)
  const slot = new Uint8Array(mesh.count)
  for (const g of mesh.groups) for (let i = g.start; i < g.start + g.count; i++) slot[mesh.index[i]] = g.slot
  const eyeBones = new Set(plan.chains.filter(c => c.role === 'eye').map(c => c.base)), lidBones = new Set(plan.chains.filter(c => c.role === 'lid').map(c => c.base))
  let ball = 0, lid = 0
  for (let v = 0; v < mesh.count; v++) {
    if (mesh.part[v] < 0 || plan.parts[mesh.part[v]].kind !== 'eye') continue
    const j = mesh.skinIndex[v * 4]
    if (slot[v] === SLOT.eye) { assert.ok(eyeBones.has(j)); ball++ } else { assert.ok(lidBones.has(j)); lid++ }
  }
  assert.ok(ball > 100 && lid > 100)
  assert.ok(plan.regions.includes('lid'))
})

test('four eye pairs, compound eyes, ocelli and stalks stay inside the joint budget', () => {
  for (const eyes of [{ pairs: 4 }, { kind: 'compound' }, { kind: 'ocelli' }, { kind: 'stalk' }]) {
    const { plan } = rig({ family: eyes.kind === 'compound' ? 'insect' : 'predator', eyes })
    assert.ok(plan.joints.length < 96, `${JSON.stringify(eyes)}: ${plan.joints.length} joints`)
    assert.ok(buildBody(plan, 'far').triangles > 500)
  }
})

test('cameraEye works on a skull a clade sculpts itself', () => {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', joints: 2, points: [[0, 1, 0], [0, 1, 0.5]], radius: 0.2 })
  const fr = headFrame(spine, { length: 0.4, pitch: 0.2 })
  const skull = b.chain({ name: 'head', role: 'head', on: spine, joints: 1, points: [fr.P(0, 0, 0), fr.P(0, 0, 1)], radius: [0.15, 0.06] })
  const c = { b, P: fr.P, V: fr.V, L: fr.L, head: skull, temper: { ...TEMPERS.menacing, cover: 0.3 } }
  const e = b.pair((s, n) => cameraEye(c, s, n, [0.12, 0.05, 0.45], [0.5, 0.1, 0.85], 0.05, 'slit'))
  assert.equal(e.length, 2)
  assert.ok(e[0].lids && e[0].eye.role === 'eye')
  assert.ok(buildBody(b.finish({ size: 1, ground: false }), 'far').triangles > 300)
})

test('pupil shapes are what their names say', () => {
  for (const k of ['round', 'slit', 'bar', 'pinhole', 'cross']) assert.ok(pupilShape(k, 0, 0, 0.4) < 0, k)
  // A slit is tall and narrow, a bar wide and short.
  assert.ok(pupilShape('slit', 0, 0.6, 0.4) < 0 && pupilShape('slit', 0.2, 0, 0.4) > 0)
  assert.ok(pupilShape('bar', 0.6, 0, 0.4) < 0 && pupilShape('bar', 0, 0.3, 0.4) > 0)
  assert.ok(pupilShape('ring', 0.5, 0, 0.4) < 0 && pupilShape('ring', 0, 0, 0.4) > 0)
  assert.ok(pupilShape('round', 0.2, 0, 0.4) < 0)
  // Shading: pupil black, iris bright, outside the iris dark.
  assert.equal(eyeShade(0, 0, 'round'), 0)
  assert.ok(eyeShade(0.45, 0, 'round') > 0.5)
  assert.ok(eyeShade(0.9, 0, 'round') < 0.2)
})
