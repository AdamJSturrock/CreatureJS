import test from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { Field } from '../src/body/field.js'
import { buildBody } from '../src/body/build.js'
import { Pose, skinMesh } from '../src/motion/pose.js'
import { qAxis } from '../src/core/math.js'
import { SLOT } from '../src/body/sink.js'
import { head, headFrame, cameraEye, TEMPERS, FAMILY_NAMES, eyeSize, eyeLook, skullPlanes, jawLine, nostrils, throatFrame, faceFrame, faceFolds, browShelf, nosePad, tubercles } from '../src/clades/kit/head.js'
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

// A skull a clade might sculpt itself: one chain, no kit families.
function sculpted() {
  const b = new PlanBuilder()
  const spine = b.chain({ name: 'spine', joints: 2, points: [[0, 1, 0], [0, 1, 0.5]], radius: 0.2 })
  const fr = headFrame(spine, { length: 0.4, pitch: 0.1 })
  const skull = b.chain({ name: 'head', role: 'head', on: spine, joints: 1, points: [fr.P(0, 0.02, 0), fr.P(0, 0, 0.55), fr.P(0, -0.04, 1)], radius: [0.17, 0.13, 0.07] })
  return { b, fr, c: { b, P: fr.P, V: fr.V, L: fr.L, head: skull, temper: TEMPERS.wary } }
}

test('an eye asked to sit outside the skull is seated under the skin; recess false keeps it', () => {
  const at = [0.42, 0.05, 0.5], gaze = [0.6, 0.1, 0.8]
  const seated = sculpted(), f0 = new Field(seated.b)
  const outside = f0.eval(...seated.fr.P(at[0], at[1], at[2]))
  assert.ok(outside > 0, 'the asked centre is outside the flesh')
  const e = cameraEye({ ...seated.c, across: false }, 1, '.L', at, gaze, 0.05, 'round')
  assert.ok(f0.eval(...e.at) < -0.5 * e.radius, 'seated at least half a radius deep')
  // Positive control: without seating the ball stays where it was asked, bulging out.
  const loose = sculpted(), f1 = new Field(loose.b)
  const k = cameraEye({ ...loose.c, recess: false }, 1, '.L', at, gaze, 0.05, 'round')
  assert.ok(f1.eval(...k.at) > 0)
})

test('eye size stays between readable and cartoon, and follows body size', () => {
  assert.ok(eyeSize(0.28) < 0.15 && eyeSize(0.28) > 0.07)
  assert.equal(eyeSize(0.05), 0.05)
  assert.ok(eyeSize(0.01) >= 0.03)
  assert.ok(eyeSize(0.3, 0.3) > eyeSize(0.3, 40))
  const hunter = eyeLook({ diet: 'meat', size: 2 }), prey = eyeLook({ diet: 'plant', size: 2 }), big = eyeLook({ diet: 'plant', size: 40 })
  const angle = g => Math.atan2(g[0], g[2]) * 180 / Math.PI
  assert.ok(angle(hunter.gaze) >= 15 && angle(hunter.gaze) <= 30)
  assert.ok(angle(prey.gaze) >= 65 && angle(prey.gaze) <= 85)
  assert.ok(big.radius < prey.radius && hunter.temper === 'menacing' && prey.temper === 'calm')
})

test('face helpers cut hollows and dress a sculpted skull', () => {
  const { b, c } = sculpted()
  const carves = b.carves.length, masses = b.masses.length
  skullPlanes(c, { bridge: { from: [0.1, 0.5], to: [0.05, 0.95] }, cheek: { from: [0.12, -0.02, 0.55], to: [0.15, -0.04, 0.25] }, temple: { at: [0.14, 0.08, 0.35] } })
  jawLine(c, { tip: [0.05, -0.05, 0.97], corner: [0.12, -0.08, 0.5] })
  nostrils(c, { at: [0.03, 0.02, 0.98] })
  const ruff = throatFrame(c, { chin: [-0.1, 0.9], throat: [-0.15, 0.3], jowl: [0.14, -0.1, 0.45] })
  assert.ok(b.carves.length - carves >= 12, 'hollows are carved, not only added')
  assert.ok(b.masses.length > masses)
  for (const r of ['mouth', 'lip', 'nostril']) assert.ok(b.regions.includes(r), r)
  assert.equal(ruff.length, 2)
  // Every snapped landmark sits on the skin, not floating off it.
  const f = new Field(b)
  for (const k of b.carves.slice(carves)) if (k.shape === 'crease') assert.ok(Math.abs(f.eval(...k.c)) < 0.03, 'crease on the skin')
  assert.ok(buildBody(b.finish({ size: 1, ground: false }), 'far').triangles > 300)
})

test('face frame, folds, brows, noses and knobs build on any head chain', () => {
  const { b, c } = sculpted()
  const f = faceFrame(b, c.head)
  const q = f.local(f.P(0.1, -0.2, 0.7))
  assert.ok(Math.abs(q[0] - 0.1) < 1e-9 && Math.abs(q[1] + 0.2) < 1e-9 && Math.abs(q[2] - 0.7) < 1e-9, 'local undoes P')
  const n0 = b.carves.length, m0 = b.masses.length
  faceFolds(f, { eye: { at: [0.12, 0.05, 0.5], r: 0.05, count: 3 }, cheek: { from: [0.13, -0.05, 0.5], to: [0.1, -0.15, 0.75], count: 3 }, muzzle: { from: [0.05, 0.7], to: [0.02, 0.9], count: 3 }, ring: { chain: c.head, from: 0.6, to: 0.9, count: 3 } })
  // eye arcs 3 x 3 segments a side, cheek 3 a side, muzzle 3, rings 3 x 6
  assert.equal(b.carves.length - n0, 18 + 6 + 3 + 18)
  const n1 = b.carves.length
  browShelf(f, { at: [0.12, 0.1, 0.5], across: false })
  assert.equal(b.carves.length - n1, 2, 'one undercut per eye, no midline notch')
  const m1 = b.masses.length
  tubercles(f, { from: [0.05, 0.12, 0.6], to: [0.03, 0.08, 0.9], count: 5 })
  tubercles(f, { from: [0, 0.14, 0.5], to: [0, 0.1, 0.8], count: 4 })
  assert.equal(b.masses.length - m1, 10 + 4, 'pairs mirrored, the midline row once')
  nosePad(f, { at: [0, 0, 0.98], lip: -0.08, corner: [0.1, -0.1, 0.85] })
  jawLine(f, { line: [[0.04, -0.05, 0.95], [0.1, -0.07, 0.8], [0.13, -0.1, 0.6]] })
  assert.ok(b.regions.includes('nostril') && b.regions.includes('mouth'))
  assert.ok(b.masses.length > m0 && buildBody(b.finish({ size: 1, ground: false }), 'far').triangles > 300)
})

test('plant eaters get a face for their size, not one snout', () => {
  const at = size => { const { b, h } = rig({ family: 'grazer', size }, false); const e = b.parts.find(p => p.kind === 'eye'); return { b, h, eye: e.radius / h.frame.L, wide: h.head.radiusAt(0.3) * h.head.widthAt(0.3) / h.frame.L, eyeZ: h.frame.local(e.at)[2] } }
  const small = at(0.3), mid = at(1.6), big = at(10)
  assert.ok(small.eye > mid.eye && mid.eye > big.eye, `eyes shrink with size: ${small.eye} ${mid.eye} ${big.eye}`)
  assert.ok(big.wide > mid.wide * 1.3, 'big grazers have broad skulls')
  assert.ok(small.eyeZ > mid.eyeZ + 0.08, 'small grazers have short faces: the eye sits further forward')
  for (const g of [small, mid, big]) assert.ok(g.b.regions.includes('nostril'), 'a nose pad with nostrils')
  // Without a size or an allometry to read it from, the default is a 2 m animal.
  const plain = rig({ family: 'grazer', allo: { eye: 1 } }, false)
  assert.equal(plain.b.parts.find(p => p.kind === 'eye').radius / plain.h.frame.L, at(2).eye)
})

test('an eye hidden from the far three-quarter view moves up the face until it can be seen', () => {
  // a broad skull with the eye low on its side, looking out sideways
  const far = n => n.map((v, i) => v + [-0.75, 0.32, 0.85][i] * 0)
  const seenFrom = (b, e, s) => {
    const f = new Field(b), v = [-s * 0.75, 0.32, 0.85].map(x => x / Math.hypot(0.75, 0.32, 0.85)), p = e.at.map((x, i) => x + e.dir[i] * e.radius * 1.05)
    for (let t = 0.15; t < 8; t += 0.2) if (f.eval(...p.map((x, i) => x + v[i] * e.radius * t)) < 0) return false
    return true
  }
  const make = across => {
    const { b, c } = sculpted()
    const e = cameraEye({ ...c, across }, 1, '.L', [0.17, -0.02, 0.45], [1, 0, 0.15], 0.05, 'round')
    return { b, e }
  }
  const moved = make(undefined), kept = make(false)
  assert.ok(!seenFrom(kept.b, kept.e, 1), 'positive control: low on the side of the skull it is hidden from across the face')
  assert.ok(seenFrom(moved.b, moved.e, 1), 'moved up and forward it can be seen')
  void far
})
