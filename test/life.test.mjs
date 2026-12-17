import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { Pose } from '../src/motion/pose.js'
import { Rng } from '../src/core/rng.js'
import { qRotate, qMul, qInv } from '../src/core/math.js'
import { createLife, readRig, Spring } from '../src/motion/life.js'
import { createActions, weaponOf } from '../src/motion/actions.js'
import { Motion } from '../src/motion/index.js'
import { createVoice, encodeWav } from '../src/voice/index.js'

// A small four-legged animal with everything life and actions look for.
function animal({ size = 1.5, temper = {}, seed = 5, sting = false, arms = false, signature } = {}) {
  const b = new PlanBuilder({ genome: { seed, size, clade: 'test' }, clade: 'test' }), y = 0.6
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 5, points: [[0, y, -0.45], [0, y + 0.04, -0.1], [0, y + 0.05, 0.2], [0, y + 0.05, 0.42]], radius: [0.13, 0.12, 0.16, 0.16], height: 1.2 })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [[0, y + 0.08, 0.42], [0, y + 0.24, 0.56], [0, y + 0.34, 0.66]], radius: [0.12, 0.08, 0.07] })
  const head = b.chain({ name: 'head', role: 'head', on: neck, at: 1, points: [[0, y + 0.35, 0.66], [0, y + 0.37, 0.8], [0, y + 0.31, 0.98]], radius: [0.08, 0.07, 0.035] })
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.2, points: [[0, y + 0.3, 0.7], [0, y + 0.26, 0.84], [0, y + 0.24, 0.96]], radius: [0.04, 0.03, 0.02], height: 0.6 })
  b.rest(jaw.base, [-0.2, 0, 0])
  b.pair((s, n) => {
    const c = [s * 0.05, y + 0.39, 0.86], dir = [s * 0.5, 0, 0.86]
    const eye = b.chain({ name: 'eye' + n, role: 'eye', build: 'bones', on: head, at: 0.5, points: [c, [c[0] + dir[0] * 0.02, c[1], c[2] + dir[2] * 0.02]], limits: [{ max: 0.45 }] })
    b.chain({ name: 'lidU' + n, role: 'lid', build: 'bones', on: head, at: 0.5, points: [c, [c[0], c[1] + 0.02, c[2]]], style: { blink: { axis: [1, 0, 0], angle: 0.9 }, eye: eye.id } })
    b.chain({ name: 'lidD' + n, role: 'lid', build: 'bones', on: head, at: 0.5, points: [c, [c[0], c[1] - 0.02, c[2]]], style: { blink: { axis: [1, 0, 0], angle: -0.3 }, eye: eye.id } })
    b.part('eye', { on: head, at: c, dir, radius: 0.018 })
    b.chain({ name: 'ear' + n, role: 'ear', on: head, at: 0.2, joints: 2, points: [[s * 0.05, y + 0.42, 0.72], [s * 0.08, y + 0.5, 0.7], [s * 0.1, y + 0.56, 0.66]], radius: 0.02 })
    for (const [nm, t, z] of [['hind', 0.05, -0.42], ['fore', 0.92, 0.4]]) {
      const leg = b.chain({ name: nm + n, role: 'leg', on: spine, at: t, points: [[s * 0.09, y, z], [s * 0.1, 0.33, z + 0.08], [s * 0.1, 0.1, z - 0.04], [s * 0.1, 0.02, z + 0.02]], radius: 0.04,
        limits: [{ max: 1 }, { axis: [1, 0, 0], min: -1.5, max: 1.5 }] })
      b.foot(leg, { radius: 0.02 })
    }
    if (arms) b.chain({ name: 'arm' + n, role: 'arm', on: spine, at: 0.85, points: [[s * 0.12, y + 0.05, 0.35], [s * 0.15, y - 0.1, 0.45], [s * 0.15, y - 0.15, 0.6]], radius: 0.03 })
  })
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: [[0, y + 0.02, -0.45], [0, y + 0.04, -0.75], [0, y - 0.05, -1.05], [0, y, -1.35]], radius: [0.07, 0.04, 0.02, 0.008] })
  b.socket('mouth', { on: head, t: 1 }); b.socket('eyes', { on: head, t: 0.5 })
  if (sting) b.socket('sting', { on: tail, t: 1 })
  if (signature) b.info.signature = signature
  const plan = b.finish({ size })
  plan.temper = temper; plan.allo = {}; plan.skin = {}
  return plan
}

// Motion with only the life and actions layers, so these tests depend on nothing else in flux.
function rig(plan, { gravity = 9.81 } = {}) {
  const m = { plan, gravity, rng: new Rng(plan.genome.seed).fork('motion'), pose: new Pose(plan), time: 0, input: { velocity: [0, 0, 0], lookAt: null, alert: 0 },
    sample: () => ({ height: 0, normal: [0, 1, 0] }), state: { pos: [0, 0, 0], heading: 0, speed: 0, turn: 0, gait: 'stand', action: null, effort: 0, vel: [0, 0, 0], local: [0, 0, 0], accel: [0, 0, 0] }, gears: { walk: 1, trot: 2, run: 4 }, listeners: new Map(), events: [] }
  m.on = (t, fn) => { (m.listeners.get(t) ?? m.listeners.set(t, new Set()).get(t)).add(fn); return () => m.listeners.get(t).delete(fn) }
  m.emit = (t, d = {}) => { const e = { type: t, time: m.time, ...d }; m.events.push(e); for (const fn of m.listeners.get(t) ?? []) fn(e) }
  m.layer = n => m.layers.find(l => l.name === n)
  m.layers = [createActions(m), createLife(m)].filter(Boolean)
  m.update = (dt, input) => { if (input) Object.assign(m.input, input); m.time += dt; m.events.length = 0; m.pose.reset(); for (const l of m.layers) l.update(dt); m.pose.fk(); return m.pose }
  return m
}
const run = (m, seconds, input, each) => { for (let t = 0; t < seconds; t += 1 / 60) { m.update(1 / 60, input); each?.(m) } }
const angle = q => 2 * Math.acos(Math.min(1, Math.abs(q[3])))
const settle = async (m, p, max = 60) => { let done = null; p.then(r => { done = r }); for (let t = 0; t < max && !done; t += 1 / 60) { m.update(1 / 60); await null } return done }

test('reads the body: head, neck, eyes, lids, jaws, ears, tail and feet', () => {
  const r = readRig(animal())
  assert.ok(r.headBone >= 0)
  assert.equal(r.neckBones.length, 3)
  assert.equal(r.eyes.length, 2)
  assert.equal(r.lids.length, 4)
  assert.equal(r.lids.filter(l => l.upper).length, 2)
  assert.equal(r.jaws.length, 1)
  assert.equal(r.ears.length, 2)
  assert.equal(r.tails.length, 1)
  assert.equal(r.legs.length, 4)
  assert.ok(r.chest.some(([, w]) => w > 0.5))
})

test('spring settles without blowing up at large steps', () => {
  const s = new Spring(8, 0.6)
  for (let i = 0; i < 50; i++) s.step(0.1, 1)
  assert.ok(Math.abs(s.x - 1) < 1e-3)
  const u = new Spring(2, 0.5), xs = []
  for (let i = 0; i < 120; i++) xs.push(u.step(1 / 60, 1))
  assert.ok(Math.max(...xs) > 1.05, 'underdamped springs overshoot')
})

test('breathing swells the ribcage, slower in a big body', () => {
  const count = size => {
    const m = rig(animal({ size })), chest = readRig(m.plan).chest.sort((a, b) => b[1] - a[1])[0][0]
    let lo = 9, hi = 0, crossings = 0, last = 0
    run(m, 30, null, m => { const s = m.pose.s[chest]; lo = Math.min(lo, s); hi = Math.max(hi, s); const up = m.pose.breath > 0.5 ? 1 : 0; if (up && !last) crossings++; last = up })
    return { lo, hi, crossings }
  }
  const small = count(1.5), big = count(30)
  assert.ok(small.hi > 1.01 && small.lo < 1.005, `chest swells: ${small.lo}..${small.hi}`)
  assert.ok(small.crossings >= 4, `breaths in 30 s: ${small.crossings}`)
  assert.ok(big.crossings < small.crossings / 2, `big ${big.crossings} vs small ${small.crossings}`)
})

test('blinks close the lids, and not on a fixed beat', () => {
  const m = rig(animal()), lid = readRig(m.plan).lids.find(l => l.upper).joint, times = []
  let shut = false, maxTurn = 0
  run(m, 40, null, m => {
    if (m.pose.blink > 0.9 && !shut) times.push(m.time)
    shut = m.pose.blink > 0.9
    if (shut) maxTurn = Math.max(maxTurn, angle(m.pose.get(lid)))
  })
  assert.ok(times.length >= 4, `blinks: ${times.length}`)
  assert.ok(maxTurn > 0.7, `upper lid turned ${maxTurn}`)
  const gaps = times.slice(1).map((t, i) => t - times[i])
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > 0.5, 'gaps vary')
})

test('looks at a target with eyes first, head after, and gives up behind', () => {
  const plan = animal(), r = readRig(plan), m = rig(plan)
  run(m, 2, { lookAt: [0, 1, 6] })
  const left = [4, 0.9, 1.5]
  m.update(1 / 60, { lookAt: left })
  run(m, 0.08, { lookAt: left })
  const eyeEarly = angle(m.pose.get(r.eyes[0].joint)), headEarly = angle(m.pose.get(r.headBone))
  run(m, 2, { lookAt: left })
  const fwd = qRotate(m.pose.worldQ(r.headBone), r.face), to = [left[0] - m.pose.worldP(r.headBone)[0], 0, left[2] - m.pose.worldP(r.headBone)[2]]
  const cos = (fwd[0] * to[0] + fwd[2] * to[2]) / Math.hypot(fwd[0], fwd[2]) / Math.hypot(to[0], to[2])
  assert.ok(eyeEarly > 0.15, `eyes jump first: ${eyeEarly}`)
  assert.ok(headEarly < eyeEarly, `head lags: ${headEarly} < ${eyeEarly}`)
  assert.ok(cos > 0.8, `head faces the target: ${cos}`)
  run(m, 3, { lookAt: [0.3, 1, -8] })
  const back = qRotate(m.pose.worldQ(r.headBone), r.face)
  assert.ok(back[2] > 0.5, 'gives up on a target behind and faces forward')
})

test('fidgets come from temperament and never repeat back to back', () => {
  const picks = temper => {
    const m = rig(animal({ temper })), out = []
    let last = null
    run(m, 240, null, m => { const f = m.layer('life').fidget; if (f && f !== last) out.push(f); last = f })
    return out
  }
  const calm = picks({ calm: 0.95, curious: 0.1, bold: 0.6 }), nervous = picks({ calm: 0.05, curious: 0.9, bold: 0.2 })
  for (const p of [calm, nervous]) for (let i = 1; i < p.length; i++) assert.notEqual(p[i], p[i - 1])
  assert.ok(new Set(calm).size >= 4 && new Set(nervous).size >= 4)
  const share = (list, names) => list.filter(n => names.includes(n)).length / list.length
  assert.ok(share(calm, ['yawn', 'chew', 'stretch', 'sigh']) > share(nervous, ['yawn', 'chew', 'stretch', 'sigh']))
  assert.ok(share(nervous, ['glance', 'tilt', 'sniff', 'earflick', 'scan']) > share(calm, ['glance', 'tilt', 'sniff', 'earflick', 'scan']))
})

test('same seed, same life', () => {
  const a = rig(animal()), b = rig(animal())
  run(a, 8); run(b, 8)
  assert.deepEqual([...a.pose.q], [...b.pose.q])
})

test('a call opens the jaw, raises the head and speaks', async () => {
  const plan = animal(), r = readRig(plan), m = rig(plan), voices = []
  m.on('voice', e => voices.push(e.kind))
  run(m, 1)
  let jaw = 0, lift = 0
  const p = m.play('call')
  m.on('action', () => {})
  const result = await settle(m, p.then(x => { return x }), 20)
  assert.equal(result.interrupted, false)
  assert.ok(voices.includes('call'))
  // replay and measure the peak
  const m2 = rig(plan)
  run(m2, 1)
  m2.play('call')
  run(m2, 2, null, m => { jaw = Math.max(jaw, angle(qMul(qInv(m.pose.restQ.slice(r.jaws[0].joint * 4, r.jaws[0].joint * 4 + 4)), m.pose.get(r.jaws[0].joint)))); lift = Math.min(lift, m.pose.worldP(r.headBone)[1] - plan.joints[r.headBone].pos[1]) })
  assert.ok(jaw > 0.3, `jaw opened ${jaw}`)
  const m3 = rig(plan); run(m3, 1); m3.play('call'); let top = -9
  run(m3, 2, null, m => { top = Math.max(top, m.pose.worldP(r.head.tip)[1]) })
  assert.ok(top > plan.joints[r.head.tip].pos[1] + 0.05, 'the snout lifts')
})

test('big animals act slowly', async () => {
  const time = async size => { const m = rig(animal({ size })); run(m, 0.5); const t0 = m.time; await settle(m, m.play('bite'), 60); return m.time - t0 }
  const small = await time(1.5), big = await time(40)
  assert.ok(big > small * 3, `bite ${small.toFixed(2)} s vs ${big.toFixed(2)} s`)
})

test('dying collapses, lets the legs go and ends still', async () => {
  const plan = animal(), r = readRig(plan), m = rig(plan)
  run(m, 1)
  await settle(m, m.play('die'), 30)
  run(m, 3)
  const before = [...m.pose.P]
  run(m, 1)
  let moved = 0
  for (let i = 0; i < before.length; i++) moved = Math.max(moved, Math.abs(before[i] - m.pose.P[i]))
  assert.ok(moved < 1e-3, `still: ${moved}`)
  assert.ok(m.state.slack > 0.95, `legs let go: ${m.state.slack}`)
  assert.ok(m.pose.worldP(r.rootJoint)[1] < plan.joints[r.rootJoint].pos[1] * 0.6, 'body on the ground')
  assert.ok(m.pose.breath === 0 && m.pose.glow === 0)
  const later = await m.play('call')
  assert.equal(later.interrupted, true, 'the dead do not call')
})

test('strike picks the weapon the body has', () => {
  assert.equal(weaponOf(animal()), 'tail')
  assert.equal(weaponOf(animal({ sting: true })), 'sting')
  assert.equal(weaponOf(animal({ arms: true })), 'claw')
  assert.equal(weaponOf(animal(), 'bite'), 'bite')
})

test('signature actions are data, and unknown names are refused', async () => {
  const plan = animal({ signature: { phases: [{ name: 'flare', dur: 0.4, f: 3, goal: { neck: -0.4, jaw: 0.5 }, emit: 'voice:call' }, { name: 'recover', dur: 0.5, f: 2, goal: {} }] } })
  const m = rig(plan), seen = []
  m.on('voice', e => seen.push(e.kind))
  const r = await settle(m, m.play('signature'), 10)
  assert.equal(r.name, 'signature')
  assert.deepEqual(seen.filter(k => k === 'call'), ['call'])
  await assert.rejects(m.play('moonwalk'), RangeError)
})

test('life and actions are cheap', () => {
  const m = rig(animal()), t0 = performance.now()
  m.play('threat')
  run(m, 20, { lookAt: [2, 1, 4] })
  const ms = (performance.now() - t0) / (20 * 60)
  assert.ok(ms < 0.1, `${ms.toFixed(4)} ms per update`)
})

test('runs inside the full motion stack', () => {
  const m = new Motion(animal())
  assert.ok(m.layer('life') && m.layer('actions') && typeof m.play === 'function')
  for (let i = 0; i < 120; i++) m.update(1 / 60, { lookAt: [1, 1, 3] })
  assert.ok([...m.pose.q].every(Number.isFinite))
})

// --- voice ---

function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] } }
  for (let len = 2; len <= n; len <<= 1) for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
    const a = -2 * Math.PI * k / len, c = Math.cos(a), s = Math.sin(a), p = i + k + len / 2, xr = re[p] * c - im[p] * s, xi = re[p] * s + im[p] * c
    re[p] = re[i + k] - xr; im[p] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi
  }
}
// level, peak and the spectral centroid over the whole sound
const stats = (x, sr = 44100) => {
  let e = 0, peak = 0
  for (const v of x) { e += v * v; peak = Math.max(peak, Math.abs(v)) }
  const N = 4096
  let num = 0, den = 0
  for (let at = 0; at + N <= x.length; at += N) {
    const re = new Float64Array(N), im = new Float64Array(N)
    for (let k = 0; k < N; k++) re[k] = x[at + k] * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / N))
    fft(re, im)
    for (let f = 1; f < N / 2; f++) { const m = re[f] ** 2 + im[f] ** 2; num += m * f * sr / N; den += m }
  }
  return { rms: Math.sqrt(e / x.length), peak, centroid: num / den }
}

test('every creature has its own voice, pitched by its size', () => {
  const small = createVoice(animal({ size: 0.3 })), big = createVoice(animal({ size: 30 }))
  assert.ok(small.describe().f0 > big.describe().f0 * 20)
  const a = stats(small.renderCall('call', { sampleRate: 44100 })), b = stats(big.renderCall('call', { sampleRate: 44100 }))
  assert.ok(a.rms > 0.03 && a.peak <= 1 && b.rms > 0.03 && b.peak <= 1, 'audible and not clipped')
  assert.ok(a.centroid > b.centroid * 2, `centroids ${a.centroid.toFixed(0)} vs ${b.centroid.toFixed(0)} Hz`)
  assert.ok(big.duration('call') > small.duration('call'))
})

test('voices are deterministic, takes differ, threats are rougher than calls', () => {
  const plan = animal({ size: 1.2, temper: { bold: 0.4 } }), v = createVoice(plan)
  const one = v.renderCall('call'), two = createVoice(plan).renderCall('call'), other = v.renderCall('call', { variant: 1 })
  assert.deepEqual(one, two)
  assert.notDeepEqual(one.slice(0, 4000), other.slice(0, 4000))
  // harmonic-to-noise: autocorrelation peak of the loudest 100 ms
  const hnr = x => {
    const W = 4410; let best = 0, at = 0
    for (let i = 0; i + W < x.length; i += W / 2) { let s = 0; for (let k = 0; k < W; k++) s += x[i + k] ** 2; if (s > best) { best = s; at = i } }
    let r0 = 0; for (let k = 0; k < W; k++) r0 += x[at + k] ** 2
    let top = 0
    for (let L = 20; L < 1500; L++) { let r = 0; for (let k = 0; k < W - L; k++) r += x[at + k] * x[at + k + L]; top = Math.max(top, r / r0) }
    return 10 * Math.log10(Math.min(top, 0.9999) / (1 - Math.min(top, 0.9999)))
  }
  assert.ok(hnr(one) > hnr(v.renderCall('threat')) + 2, 'threat is noisier')
  const s = stats(v.renderCall('step')), c = stats(one)
  assert.ok(v.duration('step') < 1 && s.rms < c.rms)
  const wav = encodeWav(one, 44100)
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF')
  assert.equal(wav.length, 44 + one.length * 2)
  assert.throws(() => v.renderCall('sing'), RangeError)
})

test('calls start soft and swell: an envelope, not a switch', () => {
  const x = createVoice(animal({ size: 2 })).renderCall('call')
  const head = x.slice(0, Math.round(x.length * 0.02)).reduce((s, v) => Math.max(s, Math.abs(v)), 0)
  assert.ok(head < 0.3, `onset ${head}`)
})
