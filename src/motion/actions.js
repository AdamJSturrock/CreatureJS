// Actions: things an animal does on purpose, played over whatever else it is
// doing, so it can call while it walks. Each action is a short list of goal
// poses (anticipation, action, overshoot, recovery) reached through springs:
// slow and critically damped going in, fast and underdamped on the action so
// it overshoots, slow again coming out. Durations and spring speeds follow body
// size, so a colossal animal takes seconds to raise its head.
//
//   motion.play('call')                        -> Promise<{ name, interrupted }>
//   motion.play('bite', { target: [x, y, z] })   options: target, from, side, speed, intensity, duration, with
//   motion.on('hit', e => ...)                 events: 'action' { name, phase }, 'actionend' { name, interrupted },
//                                              'voice' { kind, intensity, position }, 'hit' { name, weapon, position }
//
// Actions: call, bite, strike, startle, threat, eat, drink, sniff, sleep, wake, hurt, die, signature.
// strike uses whatever weapon the body has: a sting socket or long tail, free arms, tentacles, horns, else the jaws.
//
// A clade can add its own as data in plan.info.signature (played by 'signature') or plan.info.actions[name]:
//   { phases: [{ name, dur, goal: { channel: value }, f, z, wobble: { channel: [amplitude, hz] }, emit, loop }] }
// dur in seconds for a 1.5 m animal, f in Hz, z the damping ratio. Unlisted channels return to 0.
// Channels (radians unless stated):
//   rear (front rises at the hips)  crouch (fraction of hip height down)  lunge (fraction of body length forward)
//   roll (+ tips to the left side)  arch (+ hunches the back)  curl (spine bends sideways, + to the left)
//   neck (+ lowers)  neckYaw  head (+ nose down)  headYaw  headRoll  jaw (0..1 of the gape)
//   tail (+ lifts)  tailYaw  tailCurl  lash (amplitude of a lashing tail)  strike (-1 cocked .. 1 struck)
//   frill (0..1 frills, hoods, plates and wing cases open)  puff (0..1 swell)
//   lids (-0.2 wide .. 1 shut)  ears (-1 pinned .. 1 pricked)  glow  flash (pulsing glow)  flush  breath (depth multiplier)
//   slack (0..1 legs let go of the ground)  fold (0..1 legs fold along their hinge limits)  tuck (0..1 legs laid on the ground beside the body)  sleep  dead  still  alert (0..1, to life)
//
// Writes state.action, state.actionPhase, state.slack (0 feet planted .. 1 legs limp) and state.life hints.
// A feet layer that blends its IK out by state.slack itself sets `slack: true` on the layer; otherwise this
// layer does the blend round it, so a dying animal's legs never stay nailed to their footholds.

import { Spring, readRig, timeScale, worldOf, bend, ramp, TEMPER } from './life.js'
import { clamp, lerp, add, sub, scale, norm, dot, qAxis, qMul, qFromTo, qSlerp, qRotate, TAU } from '../core/math.js'
import { limbRig, solveLimb } from './ik.js'

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]
const CH = ['rear', 'crouch', 'lunge', 'roll', 'arch', 'curl', 'neck', 'neckYaw', 'head', 'headYaw', 'headRoll', 'jaw', 'tail', 'tailYaw', 'tailCurl', 'lash',
  'strike', 'frill', 'puff', 'lids', 'ears', 'glow', 'flash', 'flush', 'breath', 'slack', 'fold', 'tuck', 'sleep', 'dead', 'still', 'alert']
const HINTS = ['lids', 'ears', 'glow', 'flush', 'sleep', 'dead', 'still', 'alert']
const toPoint = v => v ? (Array.isArray(v) || ArrayBuffer.isView(v) ? [v[0], v[1], v[2]] : [v.x, v.y, v.z]) : null

/** What this body strikes with: 'sting', 'tail', 'claw', 'tentacle', 'horn' or 'bite'. */
export function weaponOf(plan, want) {
  const rig = readRig(plan), has = {
    sting: !!rig.sockets.sting && rig.tails.length > 0,
    claw: rig.arms.length > 0,
    tentacle: rig.tentacles.length > 0,
    horn: !!rig.head && plan.parts.some(p => (p.kind === 'horn' || p.kind === 'tusk') && p.chain === rig.head.id),
    tail: rig.tails.some(t => t.bones.length >= 4 && tailLength(plan, t) > rig.length * 0.35),
    bite: rig.jaws.length > 0 || !!rig.sockets.mouth
  }
  if (want && has[want]) return want
  return ['sting', 'claw', 'tentacle', 'horn', 'tail', 'bite'].find(k => has[k]) ?? 'bite'
}
const tailLength = (plan, t) => { let s = 0; const J = plan.joints, j = t.chain.joints; for (let i = 1; i < j.length; i++) s += Math.hypot(...sub(J[j[i]].pos, J[j[i - 1]].pos)); return s }

// Action recipes. Each returns phases for this body. k is a context: { rig, plan, T, side, o, reach, tm, lie, weapon }.
const RECIPES = {
  call: k => [
    { name: 'anticipate', dur: 0.45, f: 1.6, z: 1, goal: { breath: 2.2, neck: 0.12, head: 0.1, puff: 0.25, crouch: 0.03, ears: 0.3 } },
    { name: 'act', dur: 0.3, f: 2.6, z: 0.55, goal: { neck: -0.42, head: -0.3, jaw: 0.75, puff: 0.4, glow: 0.45, ears: 0.6, tail: 0.15 }, emit: 'voice:call' },
    { name: 'hold', dur: k.voiceLen('call') * 0.85, f: 2, z: 0.7, goal: { neck: -0.45, head: -0.33, jaw: 0.62, puff: 0.35, glow: 0.5, ears: 0.6, tail: 0.12 }, wobble: { jaw: [0.08, 3.1], head: [0.025, 1.3] } },
    { name: 'recover', dur: 1.0, f: 1, z: 1, goal: {} }
  ],
  bite: k => [
    { name: 'anticipate', dur: 0.32, f: 2.2, z: 1, goal: { neck: -0.16, head: -0.1, jaw: 0.25, crouch: 0.05, lunge: -0.03, ears: -0.6, lids: 0.15, tail: -0.05 } },
    { name: 'act', dur: 0.14, f: 5.5, z: 0.5, goal: { neck: 0.28 + k.reach.neck * 0.3, head: 0.12, jaw: 1, lunge: 0.09, crouch: 0.03, ears: -0.8, lids: 0.2 } },
    { name: 'snap', dur: 0.12, f: 8, z: 0.6, goal: { neck: 0.3 + k.reach.neck * 0.3, head: 0.15, jaw: -0.05, lunge: 0.1, crouch: 0.03, ears: -0.8 }, emit: 'hit' },
    { name: 'tear', dur: 0.35, f: 3, z: 0.45, goal: { neck: 0.1, head: -0.12, headRoll: 0.25 * k.side, jaw: 0, lunge: 0.02, ears: -0.5 }, wobble: { headRoll: [0.18, 4] } },
    { name: 'recover', dur: 0.7, f: 1.3, z: 1, goal: {} }
  ],
  strike: k => STRIKES[k.weapon](k),
  startle: k => [
    { name: 'act', dur: 0.12, f: 7, z: 0.45, goal: { crouch: 0.07, lunge: -0.05, neck: -0.32, head: -0.08, lids: -0.2, ears: 1, puff: 0.6, frill: 0.6, tail: 0.3 * (k.tm.bold * 2 - 1), glow: 0.6, alert: 1, flush: 0.6 }, emit: 'voice:breath' },
    { name: 'freeze', dur: 1.3, f: 3, z: 0.8, goal: { crouch: 0.03, lunge: -0.02, neck: -0.28, head: -0.06, lids: -0.15, ears: 1, puff: 0.35, frill: 0.3, tail: 0.2 * (k.tm.bold * 2 - 1), alert: 1, still: 1, flush: 0.4 } },
    { name: 'recover', dur: 1.6, f: 0.8, z: 1, goal: { alert: 1 } }
  ],
  threat: k => {
    // tall, swollen, frills and jaws open, arms raised, a feint forward and a fixed stare
    const arms = k.weapon === 'claw' || k.weapon === 'tentacle' ? -0.75 : 0
    const show = { ...k.tall, puff: 0.8, frill: 1, jaw: 0.9, neck: 0.22, head: -0.38, ears: -1, lids: 0.25, lash: 0.5, flash: 1, flush: 1, alert: 1, arch: 0.08, strike: arms, tail: 0.25 }
    return [
      { name: 'anticipate', dur: 0.45, f: 1.6, z: 1, goal: { crouch: 0.07, lunge: -0.04, neck: 0.1, head: 0.05, breath: 2, frill: 0.25, ears: -0.8, lids: 0.2, alert: 1, strike: arms * 0.4 } },
      { name: 'act', dur: 0.3, f: 3.2, z: 0.45, goal: { ...show, lunge: 0.06 }, emit: 'voice:threat' },
      { name: 'hold', dur: k.voiceLen('threat') + 0.6, f: 2.2, z: 0.6, goal: { ...show, lunge: 0.01 }, wobble: { jaw: [0.12, 2.3], head: [0.05, 1.7], strike: [0.12, 1.1] } },
      { name: 'recover', dur: 1.2, f: 0.9, z: 1, goal: { alert: 1 } }
    ]
  },
  hurt: k => [
    { name: 'act', dur: 0.1, f: 8, z: 0.4, goal: { roll: 0.14 * k.side, curl: -0.25 * k.side, neckYaw: -0.3 * k.side, neck: -0.22, head: -0.1, headRoll: -0.2 * k.side, lunge: -0.03, crouch: 0.07, lids: 1, ears: -1, jaw: 0.45, tail: -0.25, flush: 1, alert: 1 }, emit: 'voice:hurt' },
    { name: 'flinch', dur: 0.4, f: 3, z: 0.55, goal: { roll: 0.06 * k.side, curl: -0.12 * k.side, neckYaw: -0.15 * k.side, neck: -0.1, crouch: 0.04, lids: 0.6, ears: -0.8, jaw: 0.15, tail: -0.15, flush: 0.7, alert: 1 } },
    { name: 'recover', dur: 0.9, f: 1.2, z: 1, goal: { alert: 1 } }
  ],
  eat: k => {
    const r = k.reach, graze = k.graze, n = Math.max(2, Math.round((k.o.duration ?? 4) * 1.6))
    return [
      { name: 'reach', dur: 1.0, f: 1.1, z: 0.95, goal: { neck: r.neck, head: r.head, crouch: r.crouch, rear: r.rear, lids: 0.25, jaw: 0.15 } },
      { name: 'feed', dur: n / 1.6, f: 2, z: 0.8, goal: { neck: r.neck + 0.04, head: r.head, crouch: r.crouch, rear: r.rear, lids: 0.3, jaw: 0.3 },
        wobble: graze ? { jaw: [0.25, 1.6], headYaw: [0.14, 0.4], neck: [0.03, 1.6] } : { jaw: [0.35, 1.6], head: [0.12, 1.6], headRoll: [0.1, 0.8] }, emit: 'eat' },
      { name: 'chew', dur: 1.6, f: 1.2, z: 0.9, goal: { neck: 0.05, head: 0.05, jaw: 0.12, lids: 0.15 }, wobble: { jaw: [0.12, 2.2] } },
      { name: 'recover', dur: 0.8, f: 1.2, z: 1, goal: {} }
    ]
  },
  drink: k => {
    const r = k.reach
    return [
      { name: 'reach', dur: 1.2, f: 1, z: 1, goal: { neck: r.neck, head: r.head, crouch: r.crouch, rear: r.rear, lids: 0.35, jaw: 0.05, ears: -0.2 } },
      { name: 'lap', dur: k.o.duration ?? 3, f: 2.5, z: 0.8, goal: { neck: r.neck, head: r.head, crouch: r.crouch, rear: r.rear, lids: 0.4, jaw: 0.15, ears: -0.2 }, wobble: { jaw: [0.15, 3], head: [0.05, 3] }, emit: 'drink' },
      { name: 'swallow', dur: 0.8, f: 1.6, z: 0.75, goal: { neck: r.neck * 0.4, head: -0.15, crouch: r.crouch * 0.5, lids: 0.2, puff: 0.15 } },
      { name: 'recover', dur: 0.9, f: 1.1, z: 1, goal: {} }
    ]
  },
  sniff: k => {
    const r = k.reach
    return [
      { name: 'reach', dur: 0.8, f: 1.4, z: 0.9, goal: { neck: r.neck * 0.8, head: r.head * 0.8, crouch: r.crouch * 0.6, rear: r.rear * 0.6, ears: 0.8, lids: 0.1 } },
      { name: 'sniff', dur: 0.7, f: 3, z: 0.8, goal: { neck: r.neck * 0.85, head: r.head * 0.85, crouch: r.crouch * 0.6, rear: r.rear * 0.6, ears: 1, breath: 1.6 }, wobble: { head: [0.035, 7] }, emit: 'voice:breath' },
      { name: 'pause', dur: 0.5, f: 2, z: 0.8, goal: { neck: r.neck * 0.8, head: r.head * 0.7, crouch: r.crouch * 0.6, rear: r.rear * 0.6, ears: 0.8, headRoll: 0.15 * k.side } },
      { name: 'sniff2', dur: 0.6, f: 3, z: 0.8, goal: { neck: r.neck * 0.85, head: r.head * 0.85, crouch: r.crouch * 0.6, rear: r.rear * 0.6, ears: 1, breath: 1.6 }, wobble: { head: [0.035, 7] } },
      { name: 'recover', dur: 0.8, f: 1.2, z: 1, goal: {} }
    ]
  },
  sleep: k => {
    const s = k.side
    if (k.sleepStyle === 'side') {
      // long legs cannot fold under the body: lie on one side, curled round the belly
      const curled = { crouch: k.lieSide, roll: -1.12 * s, arch: 0.22, neck: 0.45, neckYaw: -0.15 * s, head: 0.35, headRoll: -0.1 * s, tail: -0.1, tailYaw: -0.3 * s, tailCurl: -0.5, lids: 1, breath: 1.2, still: 1, slack: 1, fold: 0.75 }
      return [
        { name: 'settle', dur: 1.6, f: 0.65, z: 1, goal: { crouch: k.lie * 0.75, neck: 0.25, head: 0.1, tail: -0.25, lids: 0.5, breath: 0.8, still: 1, slack: 0.5, fold: 0.5 } },
        { name: 'curl', dur: 2.2, f: 0.5, z: 0.95, goal: { ...curled, sleep: 0.6 } },
        { name: 'asleep', dur: 1.5, f: 0.5, z: 1, goal: { ...curled, sleep: 1 }, loop: true }
      ]
    }
    const curl = k.rig.spineBones.length > 2 ? 0.45 : 0.15
    const down = { crouch: k.lie, neck: k.chin.neck * 0.6, head: k.chin.head * 0.6, tail: -0.25, lids: 0.5, breath: 0.8, still: 1, slack: 1, tuck: 1 }
    const curled = { crouch: k.lie, curl: curl * s, neck: k.chin.neck, neckYaw: 0.6 * s, head: k.chin.head, headRoll: 0.1 * s, tail: -0.3, tailYaw: 0.9 * s, lids: 1, breath: 1.2, still: 1, slack: 1, tuck: 1, roll: 0.1 * s }
    return [
      { name: 'settle', dur: 1.8, f: 0.6, z: 1, goal: down },
      { name: 'curl', dur: 2.2, f: 0.45, z: 1, goal: { ...curled, sleep: 0.6 } },
      { name: 'asleep', dur: 1.5, f: 0.5, z: 1, goal: { ...curled, sleep: 1 }, loop: true, wobble: { headRoll: [0.015, 0.05] } }
    ]
  },
  wake: k => [
    { name: 'stir', dur: 0.9, f: 0.9, z: 1, goal: k.sleepStyle === 'side' ? { crouch: k.lie * 0.8, roll: -0.3 * k.side, neck: 0.15, head: 0.05, lids: 0.35, tail: -0.2, still: 0.5, slack: 0.6, fold: 0.5 } : { crouch: k.lie, curl: 0.2 * k.side, neck: 0.3, neckYaw: 0.3 * k.side, head: 0.1, lids: 0.35, tail: -0.2, still: 0.5, slack: 1, tuck: 1 }, emit: 'voice:breath' },
    { name: 'rise', dur: 1.4, f: 0.7, z: 1, goal: { crouch: 0.08, neck: 0.1, head: 0.05, lids: 0.15 } },
    { name: 'stretch', dur: 1.8, f: 0.9, z: 0.9, goal: { arch: -0.1, crouch: 0.05, neck: 0.38, head: -0.3, jaw: 0.85, lids: 0.6, ears: -0.3, tail: 0.15, breath: 2 } },
    { name: 'recover', dur: 1.2, f: 0.8, z: 1, goal: {} }
  ],
  die: k => {
    const s = k.side, style = k.fallStyle, lie = k.lie
    if (style === 'float') return [
      { name: 'stagger', dur: 0.6, f: 2, z: 0.6, goal: { neck: 0.15, jaw: 0.3, lids: 0.4, tail: -0.1 }, emit: 'voice:hurt' },
      { name: 'turn', dur: 4, f: 0.25, z: 1, goal: { roll: Math.PI * 0.92 * s, neck: 0.2, jaw: 0.35, lids: 0.5, tail: 0.1, slack: 1, dead: 1, frill: -0.2 } },
      { name: 'still', dur: 2, f: 0.2, z: 1, goal: { roll: Math.PI * 0.95 * s, neck: 0.2, jaw: 0.35, lids: 0.5, slack: 1, dead: 1 }, loop: true }
    ]
    const roll = style === 'side' ? -1.32 * s : 0
    const flop = { crouch: style === 'side' ? k.lieSide : lie, fold: 0.3, roll, neck: style === 'side' ? 0.35 : 0.6, neckYaw: style === 'side' ? -0.55 * s : 0, head: 0.3, headRoll: style === 'side' ? -0.2 * s : 0, tail: -0.35, tailYaw: style === 'side' ? -0.3 * s : 0, jaw: 0.35, lids: 0.5, slack: 1, dead: 1, frill: -0.2, ears: -0.6 }
    return [
      { name: 'stagger', dur: 0.55, f: 1.8, z: 0.7, goal: { crouch: 0.06, roll: roll * 0.08, neck: 0.2, head: 0.15, jaw: 0.25, lids: 0.3, tail: -0.15, ears: -0.4, slack: 0.15, fold: 0.15 }, emit: 'voice:hurt', wobble: { roll: [0.03, 1.4], neckYaw: [0.06, 1.1] } },
      { name: 'fall', dur: k.fallTime + 0.25, f: 2.4, z: 0.38, fall: true, goal: { ...flop, dead: 0.7 } },
      { name: 'still', dur: 1.5, f: 0.6, z: 1, goal: flop, loop: true }
    ]
  }
}

const STRIKES = {
  bite: k => RECIPES.bite(k),
  sting: k => [
    { name: 'anticipate', dur: 0.5, f: 1.6, z: 1, goal: { tail: 0.55, tailCurl: 1.1, crouch: 0.05, lunge: -0.03, ears: -0.7, lids: 0.2, arch: 0.05 } },
    { name: 'act', dur: 0.16, f: 6, z: 0.4, goal: { tail: 0.7, tailCurl: 1.7, lunge: 0.05, crouch: 0.04, ears: -0.8, arch: 0.08 }, emit: 'hit' },
    { name: 'recover', dur: 0.9, f: 1.2, z: 1, goal: {} }
  ],
  tail: k => [
    { name: 'anticipate', dur: 0.45, f: 1.8, z: 1, goal: { tailYaw: -0.7 * k.side, tail: 0.2, curl: 0.15 * k.side, headYaw: 0.25 * k.side, crouch: 0.04, ears: -0.6 } },
    { name: 'act', dur: 0.2, f: 5, z: 0.35, goal: { tailYaw: 1.1 * k.side, tail: 0.1, curl: -0.25 * k.side, headYaw: 0.3 * k.side, crouch: 0.05 }, emit: 'hit' },
    { name: 'recover', dur: 1, f: 1.1, z: 1, goal: {} }
  ],
  claw: k => [
    { name: 'anticipate', dur: 0.38, f: 2, z: 1, goal: { strike: -1, rear: 0.06, lunge: -0.02, neck: -0.08, ears: -0.7, lids: 0.15 } },
    { name: 'act', dur: 0.16, f: 5.5, z: 0.4, goal: { strike: 1, rear: 0.02, lunge: 0.07, neck: 0.08, curl: -0.1 * k.side, ears: -0.8 }, emit: 'hit' },
    { name: 'recover', dur: 0.8, f: 1.3, z: 1, goal: {} }
  ],
  tentacle: k => [
    { name: 'anticipate', dur: 0.4, f: 2, z: 1, goal: { strike: -1, crouch: 0.04, lunge: -0.03 } },
    { name: 'act', dur: 0.18, f: 5, z: 0.35, goal: { strike: 1, lunge: 0.06 }, emit: 'hit' },
    { name: 'recover', dur: 1, f: 1.1, z: 1, goal: {} }
  ],
  horn: k => [
    { name: 'anticipate', dur: 0.6, f: 1.5, z: 1, goal: { neck: 0.5, head: 0.3, crouch: 0.08, lunge: -0.06, rear: -0.05, ears: -0.8, lids: 0.25, tail: 0.2 } },
    { name: 'act', dur: 0.2, f: 4.5, z: 0.5, goal: { neck: 0.45, head: 0.28, crouch: 0.05, lunge: 0.2, rear: -0.04 }, emit: 'hit' },
    { name: 'toss', dur: 0.3, f: 4, z: 0.45, goal: { neck: 0.05, head: -0.35, lunge: 0.14, crouch: 0.02, headRoll: 0.2 * k.side } },
    { name: 'recover', dur: 1, f: 1.1, z: 1, goal: {} }
  ]
}

/**
 * The actions layer. Adds motion.play(name, options) and motion.actions (the names it knows).
 * @param {import('./index.js').Motion} motion
 */
export function createActions(motion) {
  const { plan, pose } = motion
  if (!plan.joints.length) return null
  const rig = readRig(plan), T = timeScale(plan, motion.gravity), rng = motion.rng.fork('actions'), hip = rig.hip
  const tm = {}
  for (const k in TEMPER) tm[k] = clamp(plan.temper?.[k] ?? TEMPER[k])
  const ch = {}
  for (const c of CH) ch[c] = new Spring(1, 1)
  const custom = { ...(plan.info?.actions ?? {}) }
  if (plan.info?.signature) custom.signature = plan.info.signature
  // lying: the belly comes down to the ground
  const spineR = rig.spine ? Math.max(...[0.3, 0.5, 0.7].map(t => rig.spine.radiusAt(t) * rig.spine.heightAt(t))) : hip * 0.4
  const lie = clamp((hip - spineR * 1.05) / hip, 0, 0.88)
  const spineW = rig.spine ? Math.max(...[0.3, 0.5, 0.7].map(t => rig.spine.radiusAt(t) * rig.spine.widthAt(t))) : hip * 0.4
  const lieSide = clamp((hip - spineW * 1.1) / hip, 0, 0.9)
  const legJoints = rig.legs.flatMap(l => l.chain.joints)
  const legRigs = rig.legs.map(l => { try { return limbRig(plan, l.chain.joints) } catch { return null } })
  const midZ = ((plan.bounds?.min[2] ?? 0) + (plan.bounds?.max[2] ?? 0)) / 2
  let wrapped = false
  // blend the feet layer's IK out by state.slack, unless it does that itself
  const wrapFeet = () => {
    wrapped = true
    const f = motion.layer?.('feet')
    if (!f || f.slack || !legJoints.length) return
    const orig = f.update.bind(f)
    f.update = dt => {
      const s = motion.state.slack ?? 0
      if (s < 1e-3) return orig(dt)
      const before = legJoints.map(j => pose.get(j))
      orig(dt)
      legJoints.forEach((j, i) => pose.set(j, qSlerp(pose.get(j), before[i], s)))
    }
  }
  const wide = rig.spine ? rig.spine.widthAt(0.5) > 1.35 * rig.spine.heightAt(0.5) : false
  const sleepStyle = rig.legs.length >= 4 && !wide && hip > 2.6 * spineR ? 'side' : 'belly'
  const swims = !plan.contacts.length && plan.drives?.some(d => ['undulate', 'row', 'jet', 'ray', 'drift'].includes(d.type))
  const lenOf = { call: 1.2, threat: 1.1, hurt: 0.35, chirp: 0.25, breath: 0.6 }
  let cur = null, t = 0
  const ground = (x, z) => motion.sample?.(x, z)?.height ?? 0

  const finish = interrupted => {
    if (!cur) return
    const c = cur
    cur = null
    motion.state.action = null; motion.state.actionPhase = null
    motion.emit('actionend', { name: c.name, interrupted })
    c.resolve({ name: c.name, interrupted })
  }

  function context(name, o) {
    const target = toPoint(o.target)
    // a side from the target or the blow, else from how the body leans now, else chance
    let side = o.side ?? 0
    const root = worldOf(pose, -1), left = qRotate(root.q, X)
    const P = target ?? toPoint(o.from)
    if (!side && P) side = Math.sign(dot(sub(P, root.p), left)) * (name === 'hurt' ? 1 : 1) || 1
    if (!side && rig.headBone >= 0) side = Math.sign(dot(sub(pose.worldP(rig.headBone), root.p), left)) || 0
    if (!side) side = rng.chance() ? 1 : -1
    const k = { rig, plan, T, side, o, tm, lie, weapon: weaponOf(plan, o.with), graze: /graz|brows|filter|plant/.test(String(plan.info?.diet ?? plan.info?.niche ?? '')) || (!plan.info?.diet && tm.bold < 0.55),
      voiceLen: kind => (o.length ?? lenOf[kind] ?? 1) * T ** 0.6,
      reach: { neck: 0, head: 0, crouch: 0, rear: 0 },
      tall: rig.neckBones.length ? { rear: 0.1, crouch: -0.05 } : { crouch: -0.07 },
      fallStyle: swims || motion.state.submerged > 0.5 ? 'float' : !plan.contacts.length || wide ? 'flat' : 'side',
      fallTime: Math.sqrt(2 * Math.max(lie, 0.1) * hip / motion.gravity), lieSide, chin: { neck: 0.5, head: -0.1 }, sleepStyle }
    if (name === 'sleep') { const r = reachDown('sleep', null, lie * hip); k.chin = { neck: r.neck, head: r.head - 0.2 } }
    if (['eat', 'drink', 'sniff', 'bite'].includes(name)) k.reach = reachDown(name, target)
    return k
  }

  // how far the neck and head must pitch, and the body crouch, to bring the mouth to a point on the ground or water
  function reachDown(name, target, drop = 0) {
    const out = { neck: 0, head: 0, crouch: 0, rear: 0 }
    const mouthJ = rig.sockets.mouth?.joint ?? (rig.headBone >= 0 ? rig.headBone : rig.rootJoint), mouthB = rig.mouth
    const root = worldOf(pose, -1)
    let goal = target
    if (!goal) {
      const ahead = qRotate(root.q, [mouthB[0], 0, mouthB[2] + rig.length * (name === 'sniff' ? 0.2 : 0.08)]), x = root.p[0] + ahead[0], z = root.p[2] + ahead[2]
      const g = ground(x, z), w = name === 'drink' && motion.water ? motion.water(x, z) : null
      goal = [x, (w ?? g) + rig.length * (name === 'sniff' ? 0.04 : name === 'sleep' ? 0.03 : 0.005), z]
    }
    goal = [goal[0], goal[1] + drop, goal[2]]
    const bones = rig.neckBones, saved = [...bones, rig.headBone].filter(j => j >= 0).map(j => [j, pose.get(j)])
    const pw = ramp(Math.max(1, bones.length), -0.5)
    const mouthAt = p => {
      bones.forEach((j, i) => pose.set(j, qMul(qAxis(X, p * pw[i]), saved[i][1])))
      if (rig.headBone >= 0) pose.set(rig.headBone, qMul(qAxis(X, p * 0.35), saved[saved.length - 1][1]))
      const W = worldOf(pose, mouthJ), y = add(W.p, qRotate(W.q, sub(mouthB, plan.joints[mouthJ].pos)))[1]
      for (const [j, q] of saved) pose.set(j, q)
      return y
    }
    if (rig.headBone < 0) { out.crouch = 0.3; return out }
    let lo = -0.2, hi = bones.length ? 1.5 : 0.6
    if (mouthAt(hi) > goal[1]) {
      // the neck cannot reach: drop the front of the body for the rest
      const short = mouthAt(hi) - goal[1]
      out.crouch = clamp(short / hip * 0.6, 0, 0.45); out.rear = -clamp(short / rig.length * 0.8, 0, 0.3)
      out.neck = hi; out.head = hi * 0.35
      return out
    }
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (mouthAt(m) > goal[1]) lo = m; else hi = m }
    out.neck = (lo + hi) / 2; out.head = out.neck * 0.35
    return out
  }

  function play(name, o = {}) {
    if (cur?.name === 'die' && !o.force) return Promise.resolve({ name, interrupted: true })
    const recipe = RECIPES[name] ?? (custom[name] && (() => custom[name].phases))
    if (!recipe) return Promise.reject(new RangeError(`Unknown action "${name}". Known: ${[...Object.keys(RECIPES), ...Object.keys(custom)].join(', ')}`))
    finish(true)
    const k = context(name, o), speed = (o.speed ?? 1) / T
    const phases = recipe(k).map(p => ({ ...p, dur: p.dur / speed, f: (p.f ?? 2) * speed, wobble: p.wobble && Object.fromEntries(Object.entries(p.wobble).map(([c, [a, hz]]) => [c, [a, hz * speed]])) }))
    const intensity = o.intensity ?? 1
    return new Promise(resolve => {
      cur = { name, o, k, phases, i: -1, t: 0, resolve, intensity, fallFrom: 0 }
      motion.state.action = name
      enter(0)
    })
  }

  function enter(i) {
    cur.i = i; cur.t = 0
    const p = cur.phases[i]
    motion.state.actionPhase = p.name
    for (const c of CH) { ch[c].f = p.f; ch[c].z = p.z ?? 1 }
    cur.fallFrom = ch.crouch.x
    motion.emit('action', { name: cur.name, phase: p.name })
    if (p.emit) {
      const [type, kind] = p.emit.split(':')
      if (type === 'voice') motion.emit('voice', { kind, intensity: cur.intensity, position: socketAt('mouth') })
      else if (type === 'hit') motion.emit('hit', { name: cur.name, weapon: cur.k.weapon, position: weaponAt(cur.k.weapon), target: toPoint(cur.o.target) })
      else motion.emit(type, { name: cur.name, position: socketAt('mouth') })
    }
    // a loop phase means the action has done its work: the promise resolves, the pose holds
    if (p.loop) { const c = cur; setTimeout0(() => c.resolve({ name: c.name, interrupted: false })) }
  }
  const setTimeout0 = fn => Promise.resolve().then(fn)

  function socketAt(name) {
    const s = rig.sockets[name]
    if (!s) return pose.root.pos
    const W = worldOf(pose, s.joint)
    return add(W.p, qRotate(W.q, sub(s.pos, plan.joints[s.joint].pos)))
  }
  function weaponAt(w) {
    if (w === 'sting') return socketAt('sting')
    const c = w === 'tail' ? rig.tails[0]?.chain : w === 'claw' ? rig.arms[0]?.chain : w === 'tentacle' ? rig.tentacles[0]?.chain : null
    return c ? worldOf(pose, c.tip).p : socketAt('mouth')
  }

  const layer = {
    name: 'actions',
    play,
    /** Stop the current action; the pose eases back. */
    stop() { if (cur) { finish(true) } },
    get current() { return cur?.name ?? null },
    update(dt) {
      t += dt
      if (!wrapped) wrapFeet()
      const st = motion.state
      let goal = null, wob = null, p = null
      if (cur) {
        p = cur.phases[cur.i]
        cur.t += dt
        if (cur.t >= p.dur && !p.loop) {
          if (cur.i + 1 < cur.phases.length) { enter(cur.i + 1); p = cur.phases[cur.i] }
          else { finish(false); p = null }
        }
      }
      if (p) { goal = p.goal; wob = p.wobble }
      let busy = !!p
      const k = cur?.intensity ?? 1
      for (const c of CH) {
        let g = goal?.[c] ?? 0
        if (c === 'crouch' && p?.fall) {
          // a fall under gravity: slow to start, fast at the end, a bounce from the spring at the floor
          const u = clamp(cur.t / Math.max(cur.k.fallTime, 1e-3))
          g = lerp(cur.fallFrom, g, u * u)
        }
        if (wob?.[c]) g += wob[c][0] * Math.sin(cur.t * TAU * wob[c][1] + c.length)
        if (c !== 'dead' && c !== 'sleep' && c !== 'slack') g *= c === 'alert' || c === 'still' ? 1 : k
        const s = ch[c]
        if (!p) { s.f = Math.max(s.f, 0.8 / T); s.z = 1 }
        s.step(dt, g)
        if (Math.abs(s.x) > 1e-4 || Math.abs(s.v) > 1e-4) busy = true
      }
      const v = c => ch[c].x
      st.slack = clamp(v('slack'))
      const hint = st.life ?? (st.life = {})
      for (const c of HINTS) hint[c] = v(c)
      hint.breath = 1 + v('breath')
      hint.glow = v('glow') + v('flash') * (0.5 + 0.5 * Math.sin(t * TAU * 3 / Math.sqrt(T)))
      hint.look = cur && (cur.o.target && ['bite', 'strike', 'threat', 'call', 'sniff', 'startle', 'hurt'].includes(cur.name)) ? toPoint(cur.o.target)
        : cur && ['eat', 'drink', 'sleep', 'wake', 'die', 'sniff'].includes(cur.name) ? { yaw: 0, pitch: 0 } : null
      if (!busy) return
      apply(v)
    }
  }

  function apply(v) {
    const R = rig.rootJoint
    const crouch = v('crouch'), lunge = v('lunge'), roll = v('roll'), rear = v('rear')
    if (crouch || lunge) pose.move(R, [0, -crouch * hip, lunge * rig.length])
    if (roll || rear) pose.turn(R, qMul(qAxis(Z, roll), qAxis(X, -rear)))
    const sb = rig.spineBones, n = sb.length
    if (n > 1) {
      const arch = v('arch'), curl = v('curl')
      if (arch) bend(pose, sb, X, -arch * 2, sb.map((_, i) => (i < n / 2 ? 1 : -1) / n))
      if (curl) bend(pose, sb, Y, curl)
    }
    const puff = v('puff')
    if (puff) { for (const j of sb) pose.s[j] *= 1 + 0.07 * puff; for (const j of rig.neckBones) pose.s[j] *= 1 + 0.1 * puff }
    // neck and head
    const nb = rig.neckBones, neck = v('neck'), neckYaw = v('neckYaw')
    if (nb.length && (neck || neckYaw)) {
      const pw = ramp(nb.length, -0.5), yw = ramp(nb.length, 0.3)
      nb.forEach((j, i) => pose.turn(j, qMul(qAxis(Y, neckYaw * yw[i]), qAxis(X, neck * pw[i]))))
    }
    if (rig.headBone >= 0) {
      const h = v('head') + (nb.length ? 0 : neck * 0.5), hy = v('headYaw') + (nb.length ? 0 : neckYaw * 0.5), hr = v('headRoll')
      if (h || hy || hr) pose.turn(rig.headBone, qMul(qAxis(Y, hy), qMul(qAxis(X, h), qAxis(Z, hr))))
    }
    const jaw = v('jaw')
    if (jaw) for (const j of rig.jaws) pose.turn(j.joint, qAxis(j.axis, jaw * j.gape * (j.main ? 1 : 0.8)))
    // tails
    const tail = v('tail'), tailYaw = v('tailYaw') + v('lash') * Math.sin(t * TAU * 1.6 / Math.sqrt(T)), tailCurl = v('tailCurl')
    if (tail || tailYaw || tailCurl) for (const tl of rig.tails) {
      const m = tl.bones.length, lw = ramp(m, -0.7), yw = ramp(m, 0.6)
      tl.bones.forEach((j, i) => pose.turn(j, qMul(qAxis(tl.swing, tailYaw * yw[i]), qAxis(tl.lift, tail * lw[i] + tailCurl / m))))
    }
    // weapons on limbs: cocked back and up, then struck forward and across
    const strike = v('strike')
    if (strike && cur) {
      const w = cur.k.weapon, side = cur.k.side, both = cur.name !== 'strike'
      const limbs = w === 'claw' ? rig.arms.filter(a => both || !a.side || a.side === side || rig.arms.length === 1) : w === 'tentacle' ? rig.tentacles.filter((_, i) => both || i % 2 === 0) : []
      for (const l of limbs) {
        const fwd = Z, cock = norm(add(add(scale(Y, 1), scale(fwd, -0.35)), scale(X, 0.2 * (l.side || 1)))), hit = norm(add(add(fwd, scale(Y, -0.35)), scale(X, -0.3 * (l.side || 1))))
        const q = strike < 0 ? qSlerp([0, 0, 0, 1], qFromTo(l.dir, cock), -strike * 0.8) : qSlerp([0, 0, 0, 1], qFromTo(l.dir, hit), strike * 0.85)
        pose.turn(l.bones[0], q)
        if (l.bones.length > 2) bend(pose, l.bones.slice(1), l.lift, strike < 0 ? -strike * 0.4 : -strike * 0.2)
      }
    }
    // legs fold the way their knees bend
    const fold = v('fold')
    if (fold > 1e-3) for (const j of legJoints) {
      const lim = plan.joints[j].limit
      if (lim?.axis) pose.turn(j, qAxis(lim.axis, fold * 0.75 * ((lim.max ?? 1) >= -(lim.min ?? 0) ? Math.min(lim.max ?? 1, 1.4) : Math.max(lim.min ?? -1, -1.4))))
    }
    // lying down: forefeet reach forward along the ground, hind feet tuck under, all beside the body
    const tuck = v('tuck')
    if (tuck > 1e-3 && legRigs.some(Boolean)) {
      pose.fk()
      const fwd = qRotate(pose.root.q, Z), left = qRotate(pose.root.q, X)
      rig.legs.forEach((l, i) => {
        const lr = legRigs[i]
        if (!lr) return
        const j0 = l.chain.joints[0], H = pose.worldP(j0), front = plan.joints[j0].pos[2] > midZ, L = lr.reach ?? rig.hip
        const f = front ? 0.5 : 0.15, o = (l.side || 0) * 0.12 * L, foot = plan.contacts.find(c => c.chain === l.chain.id)
        const x = H[0] + fwd[0] * L * f + left[0] * o, z = H[2] + fwd[2] * L * f + left[2] * o
        const before = l.chain.joints.map(j => pose.get(j))
        solveLimb(pose, lr, [x, ground(x, z) + (foot?.radius ?? 0), z])
        l.chain.joints.forEach((j, n) => pose.set(j, qSlerp(before[n], pose.get(j), tuck)))
      })
    }
    // frills, hoods, plates and wing cases open; fins flare; folded wings lift
    const frill = v('frill')
    if (frill) {
      for (const f of rig.frills) if (f.bones.length) pose.turn(f.bones[0], qAxis(f.open, frill * (f.chain.role === 'shell' ? 0.75 : 0.95)))
      for (const f of rig.fins) if (f.bones.length) pose.turn(f.bones[0], qAxis(f.open, frill * 0.35))
      for (const f of rig.wings) if (f.bones.length) pose.turn(f.bones[0], qAxis(f.lift, frill * 0.3))
    }
  }

  motion.play = play
  motion.actions = [...Object.keys(RECIPES), ...Object.keys(custom)]
  return layer
}
