// Life: what an animal does between actions. Breath, weight shifts, blinks,
// saccades and fixations, a head that follows the eyes and settles, ears and
// antennae that attend, tail moods, fidgets chosen by temperament, posture by
// alertness and a glow rhythm. Everything is read from chain roles, sockets and
// plan.temper; nothing here knows which clade it is moving.
//
// Reads (all optional)
//   plan.temper   { bold, calm, curious, social }, each 0..1, 0.5 typical.
//                 bold: 0 shy .. 1 bold. calm: 0 nervous .. 1 calm.
//   input.lookAt  a world point, [x, y, z] or { x, y, z }. Without it the animal looks about by itself.
//   input.alert   0..1 raised and still.  input.stalk  0..1 low and slow (also state.gait 'stalk').
//   state.life    hints from actions: { look: [x, y, z] | { yaw, pitch }, lids 0..1, sleep 0..1, dead 0..1,
//                 still 0..1, alert 0..1, breath (depth multiplier), glow, flush, ears -1 pinned .. 1 pricked }
// Writes rotations on spine, neck, head, jaw, eye, lid, ear, antenna, tail and frill chains, pose.s on the
// ribcage and throat, pose.p on the root joint, and the pose channels breath, blink, glow and flush.
// Emits 'voice' { kind: 'chirp' | 'breath' } for social and sniffing fidgets.
//
// Chain conventions read here
//   eye  build 'bones'. Base joint at the eyeball centre; the chain points along the resting gaze.
//        limits[0].max, if given, is how far the eye can turn (radians, default 0.4).
//   lid  build 'bones'. Base joint at the eyeball centre (the pivot); the chain points to the middle of
//        the lid margin. Closing swings the margin to just below the gaze line, or by style.close radians.
//   jaw  opens by turning its base joint about style.axis, else +X (or limits[0].axis, towards the larger limit).
//        style.gape: widest opening in radians (default from the limit, 0.75).

import { clamp, lerp, smooth, add, sub, scale, dot, cross, len, norm, qAxis, qMul, qInv, qRotate, TAU } from '../core/math.js'

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]

/** Temperament when the plan does not say. */
export const TEMPER = { bold: 0.5, calm: 0.5, curious: 0.5, social: 0.5 }

/**
 * A second-order spring towards a target. f: natural frequency in Hz. z: damping ratio,
 * 1 settles without overshoot, 0.6 overshoots by about 10%. Stable at any dt.
 */
export class Spring {
  constructor(f = 2, z = 1, x = 0) { this.f = f; this.z = z; this.x = x; this.v = 0; this.target = x }
  step(dt, target = this.target) {
    this.target = target
    const w = TAU * this.f, n = Math.min(64, Math.max(1, Math.ceil(dt * w / 0.3))), h = dt / n
    for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * this.z * w * this.v) * h; this.x += this.v * h }
    return this.x
  }
  kick(v) { this.v += v }
  snap(x) { this.x = this.target = x; this.v = 0 }
}

/** Seconds per beat for this body: 1 at 1.5 m, about 4 at 30 m, 0.3 for a mite. Slower in low gravity. */
export function timeScale(plan, gravity = 9.81) {
  return clamp((plan.size / 1.5) ** 0.45, 0.3, 5) * clamp(Math.sqrt(9.81 / Math.max(gravity, 0.1)), 0.6, 1.8)
}

/** Smooth rise over the first `a` of u and fall over the last `r`. */
export const bump = (u, a = 0.25, r = 0.35) => smooth(u / a) * (1 - smooth((u - 1 + r) / r))

/** Axis that lifts a chain pointing along d: tips go up, or forward for chains that stand or hang. */
export const liftAxis = d => Math.abs(d[1]) < 0.85 ? norm(cross(d, Y)) : norm(cross(d, Z))
/** Axis that swings a chain sideways. */
export const swingAxis = d => Math.abs(d[1]) < 0.85 ? Y : Z

const rigs = new WeakMap()
const chainLength = (plan, c) => { let s = 0; for (let i = 1; i < c.joints.length; i++) s += len(sub(plan.joints[c.joints[i]].pos, plan.joints[c.joints[i - 1]].pos)); return s }

/**
 * What a body offers to life and actions, read once from the plan's roles and sockets.
 * @param {object} plan a BodyPlan
 */
export function readRig(plan) {
  let rig = rigs.get(plan)
  if (rig) return rig
  const C = plan.chains, J = plan.joints, S = plan.sockets ?? {}
  const role = k => C.filter(c => c.role === k)
  const bones = c => c.joints.slice(0, Math.max(1, c.joints.length - 1))
  const root = C[0], rootJoint = root.joints[0]
  const spine = C.find(c => c.role === 'spine' && c.parent < 0) ?? role('spine')[0] ?? null
  const heads = role('head')
  const head = heads.find(h => S.mouth && h.joints.includes(S.mouth.joint)) ?? heads.find(h => h.parent >= 0) ?? heads[0] ?? null
  const neck = []
  for (let c = head && head.parent >= 0 ? C[head.parent] : null; c && c.role === 'neck'; c = c.parent >= 0 ? C[c.parent] : null) neck.unshift(c)
  const neckBones = neck.flatMap(bones), headBone = head && head.parent >= 0 ? head.joints[0] : -1
  const first = neckBones[0] ?? headBone, base = first >= 0 ? J[first].parent : -1
  const lo = plan.bounds?.min ?? [-1, 0, -1], hi = plan.bounds?.max ?? [1, 1, 1]
  const length = Math.max(hi[2] - lo[2], hi[0] - lo[0], 1e-3), hip = Math.max(J[rootJoint].pos[1], 1e-3)
  const neckLen = neck.reduce((s, c) => s + chainLength(plan, c), 0)
  const mouth = S.mouth?.pos ?? head?.point(1) ?? J[rootJoint].pos
  const face = head ? norm(sub(mouth, head.point(0))) : Z
  const eyesAt = S.eyes?.pos ?? head?.point(0.5) ?? J[rootJoint].pos
  const basePos = base >= 0 ? J[base].pos : [0, 0, 0]
  // which end of the spine carries the chest: the end the neck or head hangs from
  const front = spine ? ((neck[0] ?? head)?.parent === spine.id ? (neck[0] ?? head).at : 1) >= 0.5 : true
  const chest = [], belly = []
  if (spine) for (const j of bones(spine)) {
    const t = front ? J[j].t : 1 - J[j].t
    chest.push([j, Math.max(0, 1 - Math.abs(t - 0.68) / 0.36)]); belly.push([j, Math.max(0, 1 - Math.abs(t - 0.35) / 0.3)])
  }
  const spineBones = spine ? bones(spine) : [rootJoint]
  const frontBones = spineBones.slice(front ? -2 : 0, front ? undefined : 2)
  const feet = new Set(plan.contacts.map(f => f.chain))
  const limb = c => {
    const d = norm(sub(c.points[Math.min(2, c.points.length - 1)], c.points[0]))
    const out = c.parent >= 0 ? norm(sub(c.points[0], C[c.parent].point(c.at))) : Y
    return { chain: c, bones: bones(c), dir: d, lift: liftAxis(d), swing: swingAxis(d), out, open: norm(cross(d, out)), side: c.side, foot: feet.has(c.id) }
  }
  const eyeParts = plan.parts.filter(p => p.kind === 'eye' && p.at)
  const eyes = role('eye').map(c => ({ id: c.id, joint: c.joints[0], parent: J[c.joints[0]].parent, pos: c.points[0], rest: norm(sub(c.points[c.points.length - 1], c.points[0])), range: c.limits?.[0]?.max ?? 0.4 }))
  for (const e of eyes) e.side = norm(cross(Y, e.rest))
  const lids = role('lid').map(c => {
    const pivot = c.points[0], up = dot(norm(sub(c.points[c.points.length - 1], pivot)), Y) >= 0
    const centres = [...eyes.map(e => [e.pos, e.rest, e]), ...eyeParts.map(p => [p.at, norm(p.dir ?? Z), null])]
    let best = eyes.find(e => e.id === c.style?.eye) ? [null, null, eyes.find(e => e.id === c.style.eye)] : null, bd = Infinity
    if (!best) for (const e of centres) { const d = len(sub(e[0], pivot)); if (d < bd) { bd = d; best = e } }
    const eye = best?.[2] ?? null, bl = c.style?.blink
    if (bl?.axis) return { joint: c.joints[0], axis: norm(bl.axis), close: bl.angle ?? 0, upper: c.style?.upper ?? up, eye }
    // no blink given: swing the margin to just below the gaze line
    const centre = eye?.pos ?? best?.[0] ?? pivot, g = eye?.rest ?? best?.[1] ?? Z
    const mid = scale(c.points.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / c.points.length)
    const m = norm(sub(mid, centre)), meet = norm(sub(g, scale(Y, 0.18))), upper = c.style?.upper ?? dot(m, Y) > dot(g, Y)
    const axis = cross(m, meet)
    return { joint: c.joints[0], axis: len(axis) > 1e-4 ? norm(axis) : (upper ? X : scale(X, -1)), close: (c.style?.close ?? Math.acos(clamp(dot(m, meet), -1, 1)) * 1.03) * (upper ? 1 : 0.8), upper, eye }
  })
  const jaws = role('jaw').map(c => {
    // the kit writes the opening axis in style.axis (hinged jaws, split halves, mandibles, petals)
    const lim = c.limits?.[0], given = c.style?.axis, axis = given ? norm(given) : lim?.axis ? norm(lim.axis) : X
    const sign = !given && lim?.axis && (lim.max ?? 1) < -(lim.min ?? 0) ? -1 : 1
    const gape = c.style?.gape ?? clamp(lim?.axis ? Math.abs(lim.max ?? 0.75) : lim?.max ?? 0.75, 0.3, 1)
    return { joint: c.joints[0], axis: scale(axis, sign), gape, main: head ? c.parent === head.id : true, kind: c.style?.mandible ? 'mandible' : c.style?.petal !== undefined ? 'petal' : c.style?.split ? 'split' : 'jaw' }
  })
  rig = {
    plan, root, rootJoint, spine, spineBones, frontBones, chest, belly, head, headBone, neck, neckBones, base, basePos,
    length, hip, neckLen, face, eyesAt, mouth, eyes, lids, jaws,
    faceYaw: Math.atan2(face[0], face[2]), faceElev: Math.atan2(face[1], Math.hypot(face[0], face[2])),
    // how far the whole neck and head may turn, and how far up or down
    yawLimit: clamp(0.55 + 2.4 * neckLen / length, 0.55, 1.9), pitchUp: neck.length ? 0.75 : 0.35, pitchDown: neck.length ? 0.9 : 0.4,
    tails: role('tail').filter(c => c.build !== 'bones' || c.joints.length > 2).map(limb),
    ears: role('ear').map(limb), antennae: role('antenna').map(limb), frills: [...role('frill'), ...role('shell')].map(limb),
    arms: role('arm').map(limb), tentacles: role('tentacle').map(limb), wings: role('wing').map(limb), fins: role('fin').map(limb),
    trunks: role('trunk').map(limb), legs: C.filter(c => feet.has(c.id)).map(limb),
    sockets: S, feet
  }
  rigs.set(plan, rig)
  return rig
}

/** World rotation and position of joint j from the local pose as it stands now (no fk needed). */
export function worldOf(pose, j) {
  let q = pose.root.q, p = pose.root.pos
  if (j < 0) return { q, p }
  const J = pose.plan.joints, path = []
  for (let k = j; k >= 0; k = J[k].parent) path.push(k)
  for (let i = path.length - 1; i >= 0; i--) {
    const k = path[i], o = k * 3
    p = add(p, qRotate(q, [pose.offset[o] + pose.p[o], pose.offset[o + 1] + pose.p[o + 1], pose.offset[o + 2] + pose.p[o + 2]]))
    q = qMul(q, pose.get(k))
  }
  return { q, p }
}

/** Turn each bone by a share of `angle` about `axis` in its parent's axes. weights default to equal shares. */
export function bend(pose, bones, axis, angle, weights) {
  if (!angle || !bones.length) return
  for (let i = 0; i < bones.length; i++) {
    const w = weights ? weights[i] : 1 / bones.length
    if (w) pose.turn(bones[i], qAxis(axis, angle * w))
  }
}

/** Weights along n bones that grow towards the tip with exponent k, summing to 1. */
export function ramp(n, k = 1) {
  const w = Array.from({ length: n }, (_, i) => ((i + 1) / n) ** k), s = w.reduce((a, b) => a + b, 0)
  return w.map(x => x / s)
}

const toPoint = v => v ? (Array.isArray(v) || ArrayBuffer.isView(v) ? [v[0], v[1], v[2]] : [v.x, v.y, v.z]) : null
const wave = (t, a, b, c) => (Math.sin(t * a) + Math.sin(t * b + 1.7) * 0.6 + Math.sin(t * c + 4.1) * 0.35) / 1.95

// Fidgets. w: weight from temperament t, alertness a and whether moving m. run writes channel targets.
const FIDGETS = {
  shake: { need: r => r.headBone >= 0, w: t => 0.25 + t.bold * 0.45, dur: 0.9,
    run(u, k, o, f) { const e = Math.sin(Math.PI * u) ** 0.5 * (1 - u); o.hr += k * 0.42 * Math.sin(u * TAU * 3.4) * e; o.hy += k * 0.12 * Math.sin(u * TAU * 3.4 + 1) * e; if (!f.kicked && u > 0.2) { f.kicked = 1; o.earKick += 6; o.tailKick += 2 } } },
  tilt: { need: r => r.headBone >= 0, w: t => 0.08 + t.curious * 1.1, dur: 2.2,
    run(u, k, o, f) { o.hr += f.side * k * 0.4 * bump(u, 0.18, 0.3); o.hp -= k * 0.06 * bump(u, 0.18, 0.3); o.earLift += 0.25 * bump(u) } },
  glance: { need: r => r.headBone >= 0 || r.eyes.length, w: (t, a) => 0.15 + (1 - t.calm) * 0.9 + a * 0.4, dur: 1.4,
    run(u, k, o, f) { const b = u > 0.06 && u < 0.78 ? 1 : 0; o.gw = Math.max(o.gw, b); o.gy += f.side * (1.0 + k * 0.6) * b; o.gp += -0.04 * b } },
  sniff: { need: r => r.headBone >= 0, w: t => 0.15 + t.curious * 0.55 + (1 - t.calm) * 0.2, dur: 1.6,
    run(u, k, o, f, life) { const e = bump(u, 0.2, 0.3); o.hp -= k * 0.26 * e; o.np -= 0.08 * e; o.hp += 0.035 * Math.sin(u * TAU * 9) * e; if (!f.said && u > 0.2) { f.said = 1; life.say('breath', 0.4) } } },
  chew: { need: r => r.jaws.length, w: (t, a, m) => 0.6 * t.calm * (1 - m), dur: 2,
    run(u, k, o) { o.jaw += k * 0.16 * Math.max(0, Math.sin(u * TAU * 4.5)) * bump(u, 0.1, 0.15); o.hr += 0.03 * Math.sin(u * TAU * 4.5) * bump(u) } },
  yawn: { need: r => r.jaws.length, w: (t, a, m) => 0.32 * t.calm * (1 - a) * (1 - m), dur: 3.4,
    run(u, k, o) { const e = bump(u, 0.4, 0.35); o.jaw += k * 0.95 * e; o.hp -= 0.28 * e; o.np -= 0.1 * e; o.lids += 0.8 * e; o.breath += 0.9 * e; o.earLift -= 0.3 * e } },
  stretch: { need: r => r.neckBones.length || r.spineBones.length > 1, w: (t, a, m) => (0.28 * t.calm + 0.12 * t.bold) * (1 - a) * (1 - m), dur: 2.8,
    run(u, k, o) { const e = bump(u, 0.35, 0.35); o.np += k * 0.4 * e; o.hp -= 0.3 * e; o.sp -= 0.1 * e; o.crouch -= 0.05 * e; o.jaw += 0.08 * e; o.tl += 0.15 * e } },
  shiver: { need: r => r.spineBones.length, w: () => 0.22, dur: 0.6,
    run(u, k, o, f) { o.shiver += k * bump(u, 0.1, 0.5); o.shiverAt = f.side } },
  earflick: { need: r => r.ears.length || r.antennae.length, w: t => 0.3 + (1 - t.calm) * 0.6, dur: 0.3, still: true,
    run(u, k, o, f) { if (!f.kicked) { f.kicked = 1; o.earKick += 10 * k; o.earWhich = f.side } } },
  tailflick: { need: r => r.tails.length, w: t => 0.2 + (1 - t.calm) * 0.4, dur: 0.6,
    run(u, k, o, f) { if (!f.kicked) { f.kicked = 1; o.tailKick += 4 * k * f.side } } },
  sigh: { need: () => true, w: (t, a, m) => 0.35 * t.calm * (1 - a) * (1 - m), dur: 3.6,
    run(u, k, o, f, life) { o.breath += k * 1.6 * bump(u, 0.35, 0.55); o.np += 0.06 * smooth((u - 0.4) / 0.5) * bump(u, 0.4, 0.2); o.crouch -= 0.02 * bump(u, 0.4, 0.3); if (!f.said && u > 0.45) { f.said = 1; life.say('breath', 0.5) } } },
  chirp: { need: r => r.headBone >= 0, w: t => Math.max(0, t.social * 0.9 - 0.15), dur: 0.9,
    run(u, k, o, f, life) { const e = bump(u, 0.3, 0.5); o.np -= 0.1 * e; o.hp -= 0.14 * e; o.jaw += 0.3 * bump((u - 0.25) / 0.5, 0.2, 0.6); if (!f.said && u > 0.28) { f.said = 1; life.say('chirp', k) } } },
  crest: { need: r => r.frills.length, w: t => 0.15 + t.bold * 0.5, dur: 1.6,
    run(u, k, o) { o.frill += k * 0.8 * bump(u, 0.15, 0.5) } },
  scan: { need: r => r.headBone >= 0, w: (t, a) => (0.15 + (1 - t.calm) * 0.6) * (0.5 + a), dur: 3.6, still: true,
    run(u, k, o, f) { const step = Math.floor(u * 5), hold = u > 0.04 && u < 0.92 ? 1 : 0; o.gw = Math.max(o.gw, hold); o.gy += f.side * (-0.9 + step * 0.45) * k * hold; o.gp -= 0.06 * hold } }
}

/**
 * The life layer. Returns null for a plan with no joints.
 * @param {import('./index.js').Motion} motion
 */
export function createLife(motion) {
  const { plan, pose } = motion
  if (!plan.joints.length) return null
  const rig = readRig(plan), T = timeScale(plan, motion.gravity), rng = motion.rng.fork('life')
  const tm = {}
  for (const k in TEMPER) tm[k] = clamp(plan.temper?.[k] ?? TEMPER[k])
  const sT = Math.sqrt(T), hip = rig.hip
  // breathing: about 16 a minute at 1.5 m, falling with size as mass^-0.25
  const breathRate = clamp(0.27 * (plan.size / 1.5) ** -0.75, 0.04, 3.2) * lerp(0.85, 1.15, rng.next())
  const breathDepth = clamp(0.03 * (plan.size / 1.5) ** -0.08, 0.018, 0.05)
  const glowRate = lerp(0.07, 0.16, rng.next()) / sT, glowStyle = rng.int(0, 2)
  const seedT = rng.range(0, 100), canSay = () => motion.time - said > 2.5 * T
  let said = -1e9
  const life = {
    say(kind, intensity = 1) {
      if (!canSay() && kind !== 'chirp') return
      said = motion.time
      const at = rig.sockets.mouth ? worldOf(pose, rig.sockets.mouth.joint).p : pose.root.pos
      motion.emit('voice', { kind, intensity, position: at })
    }
  }
  const sp = (f, z, x = 0) => new Spring(f, z, x)
  // posture and fidget channels: slower for big bodies
  const ch = {
    hy: sp(2.6 / sT, 0.55), hp: sp(2.2 / sT, 0.6), hr: sp(2.8 / sT, 0.5), np: sp(1.1 / sT, 0.8), jaw: sp(4 / sT, 0.85), sp: sp(0.9 / sT, 0.9),
    sr: sp(0.5 / sT, 0.9), crouch: sp(0.7 / sT, 0.9), tl: sp(0.8 / sT, 0.75), frill: sp(2.2 / sT, 0.6), earLift: sp(2.4 / sT, 0.55),
    shift: sp(0.32 / sT, 1), lids: sp(5 / Math.sqrt(sT), 1), raise: sp(0.6 / sT, 0.85), still: sp(0.8, 1)
  }
  const head = { yaw: sp(2.1 / T ** 0.6, 0.62), pitch: sp(2.1 / T ** 0.6, 0.66), goalYaw: 0, goalPitch: 0, behind: false }
  const eyes = rig.eyes.map(() => ({ yaw: sp(11 / T ** 0.3, 0.95), pitch: sp(11 / T ** 0.3, 0.95), p: 0 }))
  const ears = [...rig.ears, ...rig.antennae].map((e, i) => ({ e, yaw: sp((i < rig.ears.length ? 2.6 : 1.6) / sT, 0.45), lift: sp(2.4 / sT, 0.5), listen: 0, next: rng.range(1, 4), antenna: i >= rig.ears.length }))
  const tails = rig.tails.map(t => ({ t, side: sp(1.6 / sT, 0.45), tip: sp(4 / sT, 0.35), w: ramp(t.bones.length, 1.1), lw: ramp(t.bones.length, -0.6) }))
  const gaze = { yaw: 0, pitch: 0.1, dist: 3, hold: rng.range(0.5, 1.5), mx: 0, my: 0, mhold: 0.4 }
  const blink = { next: rng.range(0.5, 3), u: -1, dur: 0.2, again: false }
  const fid = { next: rng.range(1.5, 4) * T ** 0.4, cur: null, last: [], o: {} }
  const shift = { next: rng.range(2, 5) * sT, side: rng.chance() ? 1 : -1 }
  let breathPhase = rng.next(), exert = 0, arousal = 0, lastGoalYaw = 0
  const avail = Object.entries(FIDGETS).filter(([, f]) => f.need(rig))
  const chans = ['hy', 'hp', 'hr', 'np', 'jaw', 'sp', 'sr', 'crouch', 'tl', 'frill', 'earLift', 'breath', 'lids', 'gy', 'gp', 'gw', 'shiver', 'earKick', 'tailKick']
  const zero = o => { for (const k of chans) o[k] = 0; o.shiverAt = 0; o.earWhich = 0 }

  function pickFidget(t, a, m, asleep) {
    let total = 0
    const opts = avail.filter(([n, f]) => !fid.last.includes(n) && (!asleep || n === 'shiver' || n === 'earflick') && (a < 0.5 || f.still || n === 'glance')).map(([n, f]) => {
      const w = Math.max(0, f.w(t, a, m)); total += w; return [n, f, w]
    })
    let x = rng.next() * total
    for (const o of opts) if ((x -= o[2]) <= 0) return o
    return null
  }

  return {
    name: 'life',
    life,
    /** The fidget playing now, or null. */
    get fidget() { return fid.cur?.name ?? null },
    update(dt) {
      const st = motion.state, inp = motion.input, hint = st.life ?? {}, t = motion.time + seedT
      const dead = (hint.dead ?? 0) > 0.98 ? 1 : clamp(hint.dead ?? 0), sleep = clamp(hint.sleep ?? 0), awake = (1 - sleep) * (1 - dead)
      const gears = motion.gears ?? { walk: 1, run: 4 }, speed = st.speed ?? 0
      const moving = clamp(speed / Math.max(gears.walk, 1e-3))
      // exertion builds while running and lingers afterwards
      const want = clamp(Math.max(st.effort ?? 0, speed / Math.max(gears.run, 1e-3)))
      exert += (want - exert) * Math.min(1, dt / (want > exert ? 1.5 * sT : 10 * sT))
      arousal = Math.max(clamp(hint.alert ?? 0), arousal * Math.exp(-dt / (6 * sT)))
      const alert = clamp(Math.max(inp.alert ?? 0, arousal)) * awake
      const stalk = clamp(inp.stalk ?? (st.gait === 'stalk' ? 1 : 0)) * awake
      const calm = tm.calm * (1 - alert)
      const still = Math.max(ch.still.step(dt, Math.max(alert * 0.85, clamp(hint.still ?? 0), stalk * 0.7)), dead)
      const o = fid.o
      zero(o)

      // fidgets: chosen by temperament, never twice in a row, at uneven intervals
      if (dead < 0.5) {
        if (fid.cur) {
          fid.cur.u += dt / fid.cur.dur
          if (fid.cur.u >= 1) fid.cur = null
          else fid.cur.f.run(fid.cur.u, fid.cur.k, o, fid.cur, life)
        } else if ((fid.next -= dt * (1 - still * 0.85)) <= 0) {
          const p = pickFidget(tm, alert, moving, sleep > 0.5)
          if (p) {
            fid.cur = { name: p[0], f: p[1], u: 0, k: lerp(0.7, 1.2, rng.next()) * (sleep > 0.5 ? 0.5 : 1), dur: p[1].dur * T ** 0.5 * lerp(0.85, 1.2, rng.next()), side: rng.chance() ? 1 : -1 }
            fid.last.unshift(p[0]); fid.last.length = Math.min(fid.last.length, 2)
          }
          fid.next = lerp(2.5, 7.5, calm) * T ** 0.4 * (0.35 + rng.next() * 1.3) * (1 + alert)
        }
      }

      // breath: in quickly, out slowly, a pause when calm; faster and deeper with effort, slow in sleep
      const rate = breathRate * (1 + exert * 2.2 + alert * 0.35) * lerp(1, 0.6, sleep) * (1 - dead)
      breathPhase = (breathPhase + rate * dt) % 1
      const u = breathPhase, inhale = 0.36 + exert * 0.1
      const b = u < inhale ? smooth(u / inhale) : u < 0.88 - exert * 0.2 ? 1 - smooth((u - inhale) / (0.88 - exert * 0.2 - inhale)) : 0
      const depth = breathDepth * (1 + exert * 1.4 + sleep * 0.3 + o.breath) * (hint.breath ?? 1) * (1 - dead)
      for (const [j, w] of rig.chest) pose.s[j] *= 1 + depth * b * w
      for (const [j, w] of rig.belly) pose.s[j] *= 1 + depth * 0.45 * smooth((b - 0.15) / 0.85) * w
      if (rig.neckBones.length) pose.s[rig.neckBones[0]] *= 1 + depth * 0.35 * b
      pose.breath = b * (1 - dead)

      // weight shifts and a slow sway that never quite repeats
      if ((shift.next -= dt) <= 0) { shift.side = -shift.side * (rng.chance(0.8) ? 1 : -1); shift.next = lerp(2.5, 8, calm) * sT * (0.5 + rng.next()) }
      const idle = (1 - moving) * (1 - still * 0.8) * awake
      const sh = ch.shift.step(dt, shift.side * idle * lerp(0.6, 1, calm))
      const sway = wave(t / sT, 0.31, 0.53, 0.97) * idle * (0.4 + calm * 0.6)
      // posture by alertness: raised and still when alert, low when stalking, loose when calm, low in sleep
      const raise = ch.raise.step(dt, (alert * 0.45 - stalk * 0.4 - calm * 0.12 + (tm.bold - 0.5) * 0.1) * awake - sleep * 0.3)
      const crouch = ch.crouch.step(dt, (-stalk * 0.16 + alert * 0.035 - calm * 0.02) * awake + o.crouch)
      pose.move(rig.rootJoint, [sh * 0.028 * hip, (crouch + depth * b * 0.25) * hip, sway * 0.006 * hip])
      if (rig.spineBones.length) {
        pose.turn(rig.rootJoint, qAxis(Z, -sh * 0.03 + ch.sr.step(dt, sway * 0.012) * awake))
        const spn = ch.sp.step(dt, o.sp + stalk * 0.04)
        if (spn) bend(pose, rig.spineBones, X, spn)
      }
      if (o.shiver && rig.spineBones.length) {
        const j = rig.spineBones[Math.floor((o.shiverAt * 0.5 + 0.5) * (rig.spineBones.length - 1))]
        pose.s[j] *= 1 + 0.018 * o.shiver * Math.sin(t * TAU * 13)
      }

      // gaze: fixations and saccades, a head that follows late and settles with a small overshoot
      const target = toPoint(inp.lookAt)
      const look = hint.look
      const B = worldOf(pose, rig.base), Bi = qInv(B.q), eyeOff = sub(rig.eyesAt, rig.basePos)
      let gy, gp, gd
      const fromWorld = P => {
        const r = sub(qRotate(Bi, sub(P, B.p)), eyeOff)
        return [Math.atan2(r[0], r[2]) - rig.faceYaw, rig.faceElev - Math.atan2(r[1], Math.hypot(r[0], r[2])), len(r)]
      }
      if (look && (Array.isArray(look) || look.x !== undefined)) [gy, gp, gd] = fromWorld(toPoint(look))
      else if (look) { gy = look.yaw ?? 0; gp = look.pitch ?? 0; gd = look.dist ?? rig.length * 2 }
      else if (target) [gy, gp, gd] = fromWorld(target)
      else {
        // looking about: fixations whose length follows temperament; the path ahead when moving
        if ((gaze.hold -= dt) <= 0) {
          const far = rng.chance(0.12 + (1 - tm.calm) * 0.25 + tm.curious * 0.15 + alert * 0.2)
          gaze.yaw = far ? (rng.chance() ? 1 : -1) * rng.range(0.6, 1.3) * rig.yawLimit : rng.bell() * 0.22
          gaze.pitch = alert > 0.4 ? rng.range(-0.15, 0.05) : rng.chance(0.5 - tm.curious * 0.2) ? rng.range(0.15, 0.5) : rng.range(-0.08, 0.15)
          gaze.dist = rig.length * rng.range(1.5, 6)
          gaze.hold = lerp(0.5, 2.8, tm.calm) * (1 - alert * 0.5) * (1 - tm.curious * 0.3) * T ** 0.3 * (0.5 + rng.next() * 1.2)
        }
        const loc = st.local ?? [0, 0, 0], ahead = moving * 0.85
        gy = lerp(gaze.yaw, Math.atan2(loc[0], Math.max(loc[2], 1e-3)) * 0.5 + (st.turn ?? 0) * 0.35 * sT, ahead)
        gp = lerp(gaze.pitch, 0.18, ahead); gd = gaze.dist
      }
      if (o.gw) { gy = lerp(gy, o.gy, o.gw); gp = lerp(gp, o.gp, o.gw) }
      // tiny fixational jumps
      if ((gaze.mhold -= dt) <= 0) { gaze.mx = rng.bell() * 0.012; gaze.my = rng.bell() * 0.01; gaze.mhold = rng.range(0.25, 0.9) }
      gy += gaze.mx; gp += gaze.my
      // behind it: give up and face forward, eyes to the corner
      const ay = Math.abs(gy)
      if (ay > rig.yawLimit + 0.55) head.behind = true
      else if (ay < rig.yawLimit + 0.25) head.behind = false
      const hgy = head.behind ? Math.sign(gy) * rig.yawLimit * 0.25 : clamp(gy, -rig.yawLimit, rig.yawLimit)
      const hgp = clamp(gp, -rig.pitchUp, rig.pitchDown)
      // the head moves only for shifts the eyes cannot comfortably make alone
      const dead0 = rig.eyes.length ? 0.1 : 0.02
      if (Math.abs(hgy - head.goalYaw) > dead0 || Math.abs(hgp - head.goalPitch) > dead0 * 0.8 || look || target) { head.goalYaw = hgy * 0.92; head.goalPitch = hgp * 0.85 }
      if (Math.abs(head.goalYaw - lastGoalYaw) > 0.5 && blink.u < 0 && rng.chance(0.4)) blink.next = 0
      lastGoalYaw = head.goalYaw
      const hy = head.yaw.step(dt, head.goalYaw * awake) + ch.hy.step(dt, o.hy)
      const hpv = head.pitch.step(dt, head.goalPitch * awake) + ch.hp.step(dt, o.hp) + (1 - awake) * 0.15
      const hr = ch.hr.step(dt, o.hr + sway * 0.03)
      const np = ch.np.step(dt, o.np) - raise
      // the neck shares the turn: base bones lift, the head keeps the face level, the chest helps on big turns
      if (rig.headBone >= 0) {
        const n = rig.neckBones.length, headShare = n ? 0.34 : 1, chestYaw = n ? clamp(Math.abs(hy) - 0.6, 0, 1) * 0.3 * Math.sign(hy) : 0
        if (chestYaw) bend(pose, rig.frontBones, Y, chestYaw)
        if (n) {
          const yw = ramp(n, 0.4), pw = ramp(n, -0.5)
          for (let i = 0; i < n; i++) pose.turn(rig.neckBones[i], qMul(qAxis(Y, (hy - chestYaw) * (1 - headShare) * yw[i]), qAxis(X, hpv * 0.5 * pw[i] + np * pw[i] - depth * b * 0.6 * pw[i])))
        }
        pose.turn(rig.headBone, qMul(qAxis(Y, (hy - chestYaw) * headShare), qMul(qAxis(X, hpv * (n ? 0.5 : 1) - np * 0.75), qAxis(Z, hr))))
      }

      // jaw: panting after effort, fidgets, slack in sleep and death
      const pant = exert > 0.35 ? (exert - 0.35) * 0.4 * (0.6 + 0.4 * b) : 0
      const jaw = ch.jaw.step(dt, o.jaw + pant + sleep * 0.02 + dead * 0.12)
      if (jaw) for (const j of rig.jaws) pose.turn(j.joint, qAxis(j.axis, jaw * j.gape * (j.main ? 1 : 0.7)))

      // eyes: each turns towards the gaze point from where it sits, so near things make them converge
      const gazeP = target && !look && !o.gw ? target : null
      rig.eyes.forEach((e, i) => {
        const W = worldOf(pose, e.parent), Wi = qInv(W.q)
        let d
        if (gazeP) d = norm(qRotate(Wi, sub(gazeP, add(W.p, qRotate(W.q, sub(e.pos, pose.plan.joints[e.parent].pos))))))
        else {
          // direction in the base frame from the gaze angles, then into the eye's parent frame
          const yaw = gy + rig.faceYaw, el = rig.faceElev - gp, c = Math.cos(el)
          d = norm(qRotate(qMul(Wi, B.q), [Math.sin(yaw) * c * gd, Math.sin(el) * gd, Math.cos(yaw) * c * gd]))
        }
        const side = e.side, up = cross(e.rest, side)
        const ey = Math.atan2(dot(d, side), dot(d, e.rest)), ep = -Math.atan2(dot(d, up), dot(d, e.rest))
        const k = Math.hypot(ey, ep) > e.range ? e.range / Math.hypot(ey, ep) : 1
        const s = eyes[i], yv = s.yaw.step(dt, ey * k * awake), pv = s.pitch.step(dt, ep * k * awake)
        s.p = pv
        pose.turn(e.joint, qMul(qAxis(up, yv), qAxis(side, pv)))
      })
      // blinks: single, double, slow when calm; some come with big gaze shifts
      let closing = 0
      if (blink.u >= 0) {
        blink.u += dt / blink.dur
        const v = blink.u
        closing = v < 0.3 ? smooth(v / 0.3) : v < 0.42 ? 1 : 1 - smooth((v - 0.42) / 0.58)
        if (v >= 1) { blink.u = -1; if (blink.again) { blink.again = false; blink.next = 0.08 * sT } }
      } else if ((blink.next -= dt) <= 0 && awake > 0.5) {
        const slow = rng.chance(0.12 * calm + 0.03)
        blink.u = 0; blink.dur = (slow ? 0.65 : 0.17) * T ** 0.35; blink.again = !slow && rng.chance(0.14)
        blink.next = lerp(1.6, 6.5, calm) * T ** 0.25 * (1 + alert * 0.4) * (0.3 + rng.next() * 1.4)
      }
      const rest = ch.lids.step(dt, clamp(calm * 0.18 - alert * 0.14 + o.lids * 0.85 + sleep + (hint.lids ?? 0) - stalk * 0.05, -0.2, 1) * (1 - dead) + dead * 0.55)
      const shut = clamp(rest + closing * (1 - Math.max(rest, 0)), -0.2, 1)
      pose.blink = Math.max(0, shut)
      const open = 1 - Math.max(shut, 0)
      for (const l of rig.lids) {
        const e = l.eye && eyes[rig.eyes.indexOf(l.eye)], q = qAxis(l.axis, shut * l.close)
        pose.turn(l.joint, e ? qMul(qAxis(l.eye.side, e.p * (l.upper ? 0.55 : 0.3) * open), q) : q)
      }

      // ears and antennae: towards what is watched, a free ear listening elsewhere, flicks; pinned or pricked by mood
      const prick = alert * 0.35 - calm * 0.12 - sleep * 0.3 + (hint.ears ?? 0) * 0.5 + ch.earLift.step(dt, o.earLift)
      ears.forEach((s, i) => {
        if ((s.next -= dt) <= 0) { s.listen = rng.chance(0.35 * (1 - alert)) ? rng.range(-1, 1) * 1.2 : 0; s.next = rng.range(1.2, 4.5) * sT }
        if (o.earKick && (!o.earWhich || Math.sign(s.e.side || 1) === o.earWhich || s.antenna)) s.yaw.kick(o.earKick * (rng.next() - 0.3) / sT)
        const aim = s.antenna ? wave(t * 1.3 / sT + i * 2.1, 0.9, 1.7, 2.9) * 0.35 * (1 - still * 0.6) : 0
        const y = s.yaw.step(dt, (clamp(gy * 0.55, -0.7, 0.7) + s.listen) * awake * (1 - dead) + aim)
        const l = s.lift.step(dt, (s.antenna ? prick * 0.6 + wave(t / sT + i, 0.7, 1.1, 2.3) * 0.15 : prick) * (1 - dead) - dead * 0.2)
        if (s.e.bones.length) {
          pose.turn(s.e.bones[0], qMul(qAxis(s.e.swing, y), qAxis(s.e.lift, l)))
          if (s.e.bones.length > 1) bend(pose, s.e.bones.slice(1), s.e.lift, l * 0.5)
        }
      })

      // tails: carriage by mood, a lazy swish when calm, a twitching tip when stalking, limp in sleep
      const tl = ch.tl.step(dt, ((alert * 0.34 + (tm.bold - 0.5) * 0.3 - stalk * 0.22 - (1 - tm.bold) * (1 - tm.calm) * 0.15 + moving * 0.1) * awake - sleep * 0.25 - dead * 0.3 + o.tl))
      const swish = (0.05 + calm * 0.13) * (1 - still * 0.85) * (1 - moving * 0.6) * awake
      tails.forEach((s, i) => {
        if (o.tailKick) s.tip.kick(o.tailKick / sT)
        if (stalk > 0.3 && rng.chance(dt * 1.2 / sT)) s.tip.kick((rng.next() - 0.5) * 6 * stalk / sT)
        const side = s.side.step(dt, 0), tip = s.tip.step(dt, 0), n = s.t.bones.length, ph = t * TAU * 0.22 / T + i * 1.3
        for (let k = 0; k < n; k++) {
          const f = (k + 1) / n
          const yaw = (swish * Math.sin(ph - f * 2.4) * (0.3 + f) * 2 + side * 0.5 + (f > 0.6 ? tip * (f - 0.6) * 2.5 : 0)) / n * 1.6
          pose.turn(s.t.bones[k], qMul(qAxis(s.t.swing, yaw), qAxis(s.t.lift, tl * s.lw[k])))
        }
      })

      // frills, crests and wing cases breathe a little and flare in a crest fidget
      const fl = ch.frill.step(dt, o.frill)
      if (fl || b) for (const f of rig.frills) if (f.bones.length) pose.turn(f.bones[0], qAxis(f.open, (fl * 0.6 + b * 0.025 * awake) * (f.chain.role === 'shell' ? 0.3 : 1)))

      // glow: a slow rhythm of its own, tied loosely to breath, brighter when alert, out when dead
      const gt = t * glowRate * TAU
      const pulse = glowStyle === 0 ? 0.5 + 0.5 * Math.sin(gt) : glowStyle === 1 ? Math.max(0, Math.sin(gt)) ** 3 + 0.6 * Math.max(0, Math.sin(gt - 0.7)) ** 3 : 0.5 + 0.5 * wave(gt, 1, 1.618, 2.414)
      pose.glow = clamp((0.42 + 0.14 * pulse + 0.1 * b + alert * 0.18 + (hint.glow ?? 0)) * lerp(1, 0.55, sleep) * (1 - dead))
      pose.flush = clamp(exert * 0.45 + arousal * 0.3 + (hint.flush ?? 0))
    }
  }
}
