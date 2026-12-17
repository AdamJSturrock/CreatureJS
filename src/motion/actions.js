// Actions: things an animal does on purpose, played over whatever else it is
// doing, so it can call while it walks. Each action is a short list of goal
// poses (anticipation, action, overshoot, recovery) reached through springs:
// slow and critically damped going in, fast and underdamped on the action so
// it overshoots, slow again coming out. Durations and spring speeds follow body
// size, so a colossal animal takes seconds to raise its head.
//
//   motion.play('call')                          -> Promise<{ name, interrupted }>
//   motion.play('bite', { target: [x, y, z] })   options: target, from, side, speed, intensity, duration, with
//   motion.setBehaviour('graze')                 a state that runs until told otherwise (see behave.js)
//   events: 'action' { name, phase }, 'actionend' { name, interrupted }, 'voice' { kind, intensity, position },
//           'hit' { name, weapon, position }, 'eat', 'drink', 'drip' { position }
//
// Actions: call, bite, strike, startle, threat, eat, drink, sniff, sleep, wake, hurt, die, signature.
// strike uses whatever weapon the body has: a sting socket or long tail, free arms, tentacles, horns, else the jaws,
// and the whole body attacks: it gathers, lunges through spine, neck and hips with the weapon leading, holds, steps.
// Eating and drinking solve a reach that puts the mouth at the food with the skull pitched 40 to 70 degrees nose
// down, bending the neck at its base and lowering the forebody; bodies that cannot reach use a trunk, arms or
// tentacles, or splay their forelegs.
//
// A clade can add its own action as data in plan.info.signature (played by 'signature') or plan.info.actions[name]:
//   { phases: [{ name, dur, goal: { channel: value }, f, z, wobble: { channel: [amplitude, hz] }, emit, loop,
//                lag: { channel: seconds }, fx: { channel: frequency multiplier }, move, fall: [channels] }] }
// or a name from SIGNATURES ('slash', 'charge', 'rear', 'alert', 'ripple', 'display', 'swell', 'flare', 'spread',
// 'trumpet', 'periscope', 'lash', 'pulse'), optionally with chain names: { name: 'ripple', chains: [...] },
// { name: 'display', open: [...], spread: [...], raise: name }. Without one, a signature is chosen from the body.
// dur in seconds for a 1.5 m animal, f in Hz, z the damping ratio. Unlisted channels return to 0.
// Channels (radians unless stated):
//   rear (front rises at the hips)  crouch (fraction of hip height down)  lunge (fraction of body length forward)
//   roll (+ tips to the left side)  arch (+ hunches the back)  curl (spine bends sideways, + to the left)
//   neck (+ lowers, bending most at its base)  neckYaw  head (+ nose down)  headYaw  headRoll  jaw (0..1 of the gape)
//   tail (+ lifts)  tailYaw  tailCurl  lash (amplitude of a lashing tail)  strike (-1 cocked .. 1 struck)
//   frill (0..1 frills, hoods, plates and wing cases open)  spread (0..1 wings and fins fan out)  puff (0..1 swell)
//   trunk (0..1 trunk curls down to the ground)  grab (0..1 arms or tentacles reach to the ground)
//   splay (0..1 forelegs spread wide)  brace (0..1 a foreleg pins food)  gulp (0..1 swallows travel up the throat)
//   ripple (amplitude of a wave down tentacles or the signature's chains)
//   lids (-0.2 wide .. 1 shut)  ears (-1 pinned .. 1 pricked)  glow  flash (pulsing glow)  flush  breath (depth multiplier)
//   slack (0..1 legs let go)  front (0..1 forefeet let go, for rearing)  fold (0..1 legs fold along their hinge limits)
//   tuck (0..1 legs laid on the ground)
//   sleep  dead  still  alert (0..1, to life)
//
// Writes state.action, state.actionPhase, state.slack, feet[i].free on the gait layer, and state.life hints.

import { Spring, readRig, timeScale, worldOf, bend, ramp, TEMPER } from './life.js'
import { clamp, lerp, add, sub, scale, norm, dot, len, cross, qAxis, qMul, qFromTo, qSlerp, qRotate, qInv, TAU } from '../core/math.js'
import { limbRig, solveLimb, aim } from './ik.js'
import { createBehaviour } from './behave.js'

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]
const CH = ['rear', 'crouch', 'lunge', 'roll', 'arch', 'curl', 'neck', 'neckYaw', 'head', 'headYaw', 'headRoll', 'jaw', 'tail', 'tailYaw', 'tailCurl', 'lash',
  'strike', 'frill', 'spread', 'puff', 'trunk', 'grab', 'splay', 'brace', 'gulp', 'ripple', 'lids', 'ears', 'glow', 'flash', 'flush', 'breath',
  'slack', 'fold', 'tuck', 'front', 'sleep', 'dead', 'still', 'alert']
const HINTS = ['lids', 'ears', 'glow', 'flush', 'sleep', 'dead', 'still', 'alert']
const RAW = new Set(['dead', 'sleep', 'slack', 'alert', 'still', 'fold', 'tuck', 'front'])
const toPoint = v => v ? (Array.isArray(v) || ArrayBuffer.isView(v) ? [v[0], v[1], v[2]] : [v.x, v.y, v.z]) : null
const tailLength = (plan, t) => { let s = 0; const J = plan.joints, j = t.chain.joints; for (let i = 1; i < j.length; i++) s += len(sub(J[j[i]].pos, J[j[i - 1]].pos)); return s }

/** What this body strikes with: 'sting', 'tail', 'claw', 'tentacle', 'horn' or 'bite'. */
export function weaponOf(plan, want) {
  const rig = readRig(plan), has = {
    sting: !!rig.sockets.sting && rig.tails.length > 0,
    claw: rig.arms.some(a => !a.foot),
    tentacle: rig.tentacles.length > 0,
    horn: !!rig.head && plan.parts.some(p => (p.kind === 'horn' || p.kind === 'tusk') && p.chain === rig.head.id),
    tail: rig.tails.some(t => t.bones.length >= 4 && tailLength(plan, t) > rig.length * 0.35),
    bite: rig.jaws.length > 0 || !!rig.sockets.mouth
  }
  if (want && has[want]) return want
  return ['sting', 'claw', 'tentacle', 'horn', 'tail', 'bite'].find(k => has[k]) ?? 'bite'
}

// Every strike is the whole body: gather (crouch, draw back, coil), lunge through spine, neck and hips with the
// weapon leading, hit and hold a beat, then recover with a step. The weapon changes the details.
function strike(k) {
  const s = k.side, w = k.weapon, r = k.reach
  const gather = { crouch: 0.12, lunge: -0.09, arch: 0.12, neck: -0.18, head: -0.08, ears: -1, lids: 0.2, tail: 0.1, breath: 1.5, alert: 1 }
  const lunge = { crouch: 0.03, lunge: 0.24, arch: -0.08, neck: 0.22, head: 0.08, rear: -0.05, ears: -1, lids: 0.25, tail: 0.2, alert: 1 }
  const hold = { crouch: 0.05, lunge: 0.2, arch: -0.05, neck: 0.2, head: 0.06, rear: -0.04, ears: -0.8, tail: 0.1, alert: 1 }
  if (w === 'bite') { Object.assign(gather, { jaw: 0.35 }); Object.assign(lunge, { jaw: 1, neck: 0.25 + r.neck * 0.25 }); Object.assign(hold, { jaw: -0.05, headRoll: 0.2 * s }) }
  if (w === 'claw') { Object.assign(gather, { strike: -1, rear: 0.08 }); Object.assign(lunge, { strike: 1, curl: -0.12 * s }); Object.assign(hold, { strike: 0.85, curl: -0.08 * s }) }
  if (w === 'tentacle') { Object.assign(gather, { strike: -1, ripple: 0.3 }); Object.assign(lunge, { strike: 1 }); Object.assign(hold, { strike: 0.8 }) }
  if (w === 'horn') { Object.assign(gather, { neck: 0.45, head: 0.32, crouch: 0.14, rear: -0.06 }); Object.assign(lunge, { neck: 0.42, head: 0.3, lunge: 0.3, rear: -0.08 }); Object.assign(hold, { neck: 0.05, head: -0.38, headRoll: 0.22 * s, lunge: 0.22 }) }
  if (w === 'tail') { Object.assign(gather, { tailYaw: -0.8 * s, tail: 0.25, curl: 0.22 * s, headYaw: 0.35 * s, lunge: -0.04 }); Object.assign(lunge, { tailYaw: 1.15 * s, tail: 0.1, curl: -0.3 * s, headYaw: 0.3 * s, lunge: 0.06 }); Object.assign(hold, { tailYaw: 0.8 * s, curl: -0.2 * s, lunge: 0.05 }) }
  if (w === 'sting') { Object.assign(gather, { tail: 0.6, tailCurl: 1.2 }); Object.assign(lunge, { tail: 0.75, tailCurl: 1.8, lunge: 0.12 }); Object.assign(hold, { tail: 0.7, tailCurl: 1.7, lunge: 0.1 }) }
  return [
    { name: 'gather', dur: 0.42, f: 1.9, z: 1, goal: gather },
    { name: 'lunge', dur: 0.14, f: 6, z: 0.45, goal: lunge, lag: { neck: 0.03, head: 0.05, jaw: 0.05, tail: 0.04 } },
    { name: 'hit', dur: 0.16, f: 5, z: 0.6, goal: hold, emit: 'hit' },
    { name: 'recover', dur: 0.95, f: 1.3, z: 0.9, goal: { alert: 1 }, move: w === 'tail' ? 0 : 0.1 }
  ]
}

// Action recipes. Each returns phases for this body. k is a context: { rig, plan, T, side, o, reach, tm, lie, weapon, ... }.
const RECIPES = {
  call: k => {
    // the mouth the body has opens: jaws, beak, split jaws, mandibles or petals; without one the throat and frills swell
    const mouth = k.rig.jaws.length ? 1 : 0, swell = mouth ? 0.4 : 0.9
    return [
      { name: 'anticipate', dur: 0.45, f: 1.6, z: 1, goal: { breath: 2.2, neck: 0.14, head: 0.12, puff: 0.25, crouch: 0.04, ears: 0.3 } },
      { name: 'act', dur: 0.3, f: 2.6, z: 0.55, goal: { neck: -0.42, head: -0.28, jaw: 0.85 * mouth, puff: swell, frill: 0.5 * (1 - mouth) + 0.2, glow: 0.45, ears: 0.6, tail: 0.15, trunk: -0.6 }, emit: 'voice:call', lag: { jaw: 0.06 } },
      { name: 'hold', dur: k.voiceLen('call') * 0.85, f: 2, z: 0.7, goal: { neck: -0.45, head: -0.32, jaw: 0.7 * mouth, puff: swell * 0.9, frill: 0.5 * (1 - mouth) + 0.2, glow: 0.5, ears: 0.6, tail: 0.12, trunk: -0.7 }, wobble: { jaw: [0.08 * mouth, 3.1], head: [0.025, 1.3], puff: [0.1, 2] } },
      { name: 'recover', dur: 1.0, f: 1, z: 1, goal: {}, lag: { neck: 0.15 } }
    ]
  },
  bite: k => strike({ ...k, weapon: 'bite' }),
  strike,
  startle: k => [
    { name: 'act', dur: 0.12, f: 7, z: 0.45, goal: { crouch: 0.08, lunge: -0.06, neck: -0.32, head: -0.08, lids: -0.2, ears: 1, puff: 0.6, frill: 0.6, tail: 0.3 * (k.tm.bold * 2 - 1), glow: 0.6, alert: 1, flush: 0.6, arch: 0.08 }, emit: 'voice:breath' },
    { name: 'freeze', dur: 1.3, f: 3, z: 0.8, goal: { crouch: 0.03, lunge: -0.02, neck: -0.28, head: -0.06, lids: -0.15, ears: 1, puff: 0.35, frill: 0.3, tail: 0.2 * (k.tm.bold * 2 - 1), alert: 1, still: 1, flush: 0.4 } },
    { name: 'recover', dur: 1.6, f: 0.8, z: 1, goal: { alert: 1 } }
  ],
  threat: k => {
    // tall, swollen, frills and jaws open, arms raised, a feint forward and a fixed stare
    const arms = k.weapon === 'claw' || k.weapon === 'tentacle' ? -0.75 : 0
    const show = { ...k.tall, puff: 0.8, frill: 1, spread: 0.7, jaw: 0.9, neck: 0.22, head: -0.38, ears: -1, lids: 0.25, lash: 0.5, flash: 1, flush: 1, alert: 1, arch: 0.08, strike: arms, tail: 0.25, trunk: -0.8 }
    return [
      { name: 'anticipate', dur: 0.45, f: 1.6, z: 1, goal: { crouch: 0.08, lunge: -0.05, neck: 0.1, head: 0.05, breath: 2, frill: 0.25, ears: -0.8, lids: 0.2, alert: 1, strike: arms * 0.4 } },
      { name: 'act', dur: 0.3, f: 3.2, z: 0.45, goal: { ...show, lunge: 0.07 }, emit: 'voice:threat' },
      { name: 'hold', dur: k.voiceLen('threat') + 0.6, f: 2.2, z: 0.6, goal: { ...show, lunge: 0.01 }, wobble: { jaw: [0.12, 2.3], head: [0.05, 1.7], strike: [0.12, 1.1] } },
      { name: 'recover', dur: 1.2, f: 0.9, z: 1, goal: { alert: 1 } }
    ]
  },
  hurt: k => [
    { name: 'act', dur: 0.1, f: 8, z: 0.4, goal: { roll: 0.14 * k.side, curl: -0.25 * k.side, neckYaw: -0.3 * k.side, neck: -0.22, head: -0.1, headRoll: -0.2 * k.side, lunge: -0.04, crouch: 0.08, lids: 1, ears: -1, jaw: 0.45, tail: -0.25, flush: 1, alert: 1 }, emit: 'voice:hurt' },
    { name: 'flinch', dur: 0.4, f: 3, z: 0.55, goal: { roll: 0.06 * k.side, curl: -0.12 * k.side, neckYaw: -0.15 * k.side, neck: -0.1, crouch: 0.05, lids: 0.6, ears: -0.8, jaw: 0.15, tail: -0.15, flush: 0.7, alert: 1 } },
    { name: 'recover', dur: 0.9, f: 1.2, z: 1, goal: { alert: 1 }, move: -0.05 }
  ],
  eat: k => {
    const down = k.feed(1), n = Math.max(2, Math.round((k.o.duration ?? 4) * 1.6))
    return [
      { name: 'reach', dur: 1.1, f: 1.1, z: 0.95, goal: { ...down, lids: 0.25, jaw: 0.15 }, lag: { head: 0.15 } },
      { name: 'feed', dur: n / 1.6, f: 2, z: 0.8, goal: { ...down, lids: 0.3, jaw: 0.3 }, wobble: k.feedWobble, emit: 'eat' },
      { name: 'chew', dur: 1.6, f: 1.2, z: 0.9, goal: { ...k.feed(0.45), jaw: 0.12, lids: 0.15, gulp: 0.4 }, wobble: { jaw: [0.12, 2.2] } },
      { name: 'recover', dur: 0.9, f: 1.1, z: 1, goal: {}, lag: { neck: 0.1 } }
    ]
  },
  drink: k => {
    const down = k.feed(1, 'drink')
    return [
      { name: 'reach', dur: 1.3, f: 0.9, z: 1, goal: { ...down, lids: 0.35, jaw: 0.05, ears: -0.2 }, lag: { head: 0.2 } },
      { name: 'lap', dur: k.o.duration ?? 3, f: 2.5, z: 0.8, goal: { ...down, lids: 0.4, jaw: 0.15, ears: -0.2, gulp: 1 }, wobble: { jaw: [0.15, 3], head: [0.04, 1.5] }, emit: 'drink' },
      { name: 'lift', dur: 1.2, f: 1.3, z: 0.8, goal: { ...k.feed(0.35, 'drink'), head: -0.1, lids: 0.15, ears: 0.6, alert: 0.5, gulp: 0.5 }, emit: 'drip' },
      { name: 'recover', dur: 0.9, f: 1.1, z: 1, goal: {} }
    ]
  },
  sniff: k => {
    const d = k.feed(0.75, 'sniff')
    return [
      { name: 'reach', dur: 0.8, f: 1.4, z: 0.9, goal: { ...d, ears: 0.8, lids: 0.1 } },
      { name: 'sniff', dur: 0.7, f: 3, z: 0.8, goal: { ...d, ears: 1, breath: 1.6 }, wobble: { head: [0.035, 7] }, emit: 'voice:breath' },
      { name: 'pause', dur: 0.5, f: 2, z: 0.8, goal: { ...d, ears: 0.8, headRoll: 0.15 * k.side } },
      { name: 'sniff2', dur: 0.6, f: 3, z: 0.8, goal: { ...d, ears: 1, breath: 1.6 }, wobble: { head: [0.035, 7] } },
      { name: 'recover', dur: 0.8, f: 1.2, z: 1, goal: {} }
    ]
  },
  sleep: k => {
    const s = k.side
    if (k.sleepStyle === 'side') {
      // long legs cannot fold under the body: lie on one side, curled round the belly
      const curled = { crouch: k.lieSide, roll: -1.12 * s, arch: 0.22, neck: 0.4, neckYaw: -0.15 * s, head: 0.3, tail: -0.1, tailYaw: -0.3 * s, tailCurl: -0.5, lids: 1, breath: 1.2, still: 1, slack: 1, fold: 0.75 }
      return [
        { name: 'settle', dur: 1.6, f: 0.65, z: 1, goal: { crouch: k.lie * 0.75, neck: 0.25, head: 0.1, tail: -0.25, lids: 0.5, breath: 0.8, still: 1, slack: 0.5, fold: 0.5 } },
        { name: 'curl', dur: 2.2, f: 0.5, z: 0.95, goal: { ...curled, sleep: 0.6 }, fall: ['roll'] },
        { name: 'asleep', dur: 1.5, f: 0.5, z: 1, goal: { ...curled, sleep: 1 }, loop: true }
      ]
    }
    const curl = k.rig.spineBones.length > 2 ? 0.4 : 0.15, chin = k.feed(1, 'sleep')
    const down = { crouch: k.lie, neck: chin.neck * 0.6, head: chin.head * 0.6, tail: -0.25, lids: 0.5, breath: 0.8, still: 1, slack: 1, tuck: 1 }
    const curled = { crouch: k.lie, curl: curl * s, neck: chin.neck, neckYaw: 0.5 * s, head: chin.head, headRoll: 0.1 * s, tail: -0.3, tailYaw: 0.9 * s, lids: 1, breath: 1.2, still: 1, slack: 1, tuck: 1, roll: 0.08 * s }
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
    const s = k.side, lie = k.fallStyle === 'side' ? k.lieSide : k.lie
    if (k.fallStyle === 'float') return [
      { name: 'stagger', dur: 0.8, f: 2, z: 0.6, goal: { neck: 0.15, jaw: 0.3, lids: 0.4, tail: -0.1 }, emit: 'voice:hurt', wobble: { roll: [0.06, 0.8] } },
      { name: 'turn', dur: 4, f: 0.25, z: 1, goal: { roll: Math.PI * 0.92 * s, neck: 0.2, jaw: 0.35, lids: 0.5, tail: 0.1, slack: 1, dead: 0.6, frill: -0.2, spread: 0.4 } },
      { name: 'last', dur: 1.5, f: 0.3, z: 1, goal: { roll: Math.PI * 0.95 * s, neck: 0.2, jaw: 0.4, lids: 0.55, slack: 1, dead: 0.5, breath: 2.5, spread: 0.4 } },
      { name: 'still', dur: 2, f: 0.2, z: 1, goal: { roll: Math.PI * 0.95 * s, neck: 0.2, jaw: 0.35, lids: 0.55, slack: 1, dead: 1, spread: 0.4 }, loop: true }
    ]
    const side = k.fallStyle === 'side', roll = side ? -1.3 * s : 0
    // the body arrives first, the head and tail after it; a small bounce from the springs at the floor
    const down = { crouch: lie, roll, neck: side ? 0.3 : 0.55, neckYaw: side ? -0.45 * s : 0, head: side ? 0.25 : 0.3, headRoll: side ? -0.25 * s : 0, tail: -0.3, tailYaw: side ? -0.25 * s : 0, jaw: 0.3, lids: 0.45, slack: 1, fold: side ? 0.3 : 0.75, frill: -0.2, ears: -0.6, spread: 0.3 }
    return [
      { name: 'stagger', dur: 0.55, f: 1.8, z: 0.6, goal: { crouch: 0.06, roll: roll * 0.06, neck: 0.22, head: 0.18, jaw: 0.25, lids: 0.3, tail: -0.15, ears: -0.4, slack: 0.15, fold: 0.15, alert: 0 }, emit: 'voice:hurt', wobble: { roll: [0.05, 1.1], neckYaw: [0.08, 0.9], lunge: [0.02, 1.4] } },
      { name: 'buckle', dur: 0.35 + 0.06 * k.rig.legs.length, f: 2.2, z: 0.8, goal: { crouch: lie * 0.3, roll: roll * 0.25, neck: 0.3, head: 0.2, jaw: 0.3, lids: 0.35, tail: -0.2, slack: 1, fold: 0.7, ears: -0.5 }, legs: 0.09 },
      { name: 'fall', dur: k.fallTime + 0.5, f: 2.6, z: 0.35, goal: { ...down, dead: 0.3 }, fall: ['crouch', 'roll'], lag: { neck: 0.12, head: 0.18, neckYaw: 0.12, tail: 0.15, tailYaw: 0.15 }, fx: { neck: 0.6, head: 0.6, tail: 0.6, neckYaw: 0.6, tailYaw: 0.6 } },
      { name: 'last', dur: 1.6, f: 1, z: 1, goal: { ...down, dead: 0.5, breath: 2.6, lids: 0.5, jaw: 0.4 } },
      { name: 'still', dur: 1.5, f: 0.6, z: 1, goal: { ...down, dead: 1, lids: 0.55 }, loop: true }
    ]
  },
  signature: k => k.signature(k),

  // pieces that behaviours string together; each holds its pose so the next starts from it
  crop: k => [{ name: 'crop', dur: k.o.duration ?? 3, f: 1.3, z: 0.9, goal: { ...k.feed(1, 'eat'), jaw: 0.25, lids: 0.3, ears: 0.2 }, lag: { head: 0.2 }, wobble: k.feedWobble, emit: 'eat' }],
  step: k => [{ name: 'step', dur: 1.8, f: 1.3, z: 0.9, goal: { ...k.feed(0.92, 'eat'), jaw: 0.15, lids: 0.25 }, wobble: { jaw: [0.12, 1.6] }, move: 0.12 }],
  chew: k => [{ name: 'chew', dur: k.o.duration ?? 2.4, f: 1.1, z: 0.9, goal: { ...k.feed(0.45, 'eat'), jaw: 0.12, lids: 0.15, gulp: 0.3 }, wobble: { jaw: [0.12, 2.2], headRoll: [0.03, 1.1] } }],
  lookup: k => [{ name: 'lookup', dur: k.o.duration ?? 1.8 + k.tm.calm * 1.5, f: 1.4, z: 0.75, goal: { neck: -0.18, head: 0.05, ears: 1, alert: 0.4 + (1 - k.tm.calm) * 0.5, jaw: 0.05, gulp: k.o.behaviour === 'drink' ? 0.6 : 0 }, wobble: { jaw: [0.05, 2] }, emit: k.o.behaviour === 'drink' ? 'drip' : 'voice:breath' }],
  lap: k => [{ name: 'lap', dur: k.o.duration ?? 3, f: 1.1, z: 0.95, goal: { ...k.feed(1, 'drink'), lids: 0.4, jaw: 0.15, ears: -0.2, gulp: 1 }, lag: { head: 0.25 }, wobble: { jaw: [0.15, 3], head: [0.04, 1.5] }, emit: 'drink' }],
  lie: k => [{ name: 'lie', dur: k.o.duration ?? 4, f: 0.7, z: 1, goal: { crouch: k.lie, slack: 1, tuck: k.sleepStyle === 'belly' ? 1 : 0, fold: k.sleepStyle === 'belly' ? 0 : 0.8, neck: -0.05, head: 0.08, breath: 0.85, still: 0.5, tail: -0.2 } }],
  liescan: k => [{ name: 'liescan', dur: k.o.duration ?? 2.5, f: 1, z: 0.9, goal: { crouch: k.lie, slack: 1, tuck: k.sleepStyle === 'belly' ? 1 : 0, fold: k.sleepStyle === 'belly' ? 0 : 0.8, neck: -0.2, head: 0.1, ears: 1, alert: 0.5, tail: -0.15 } }],
  scan: k => [{ name: 'scan', dur: k.o.duration ?? 2.5 + k.tm.calm, f: 1.3, z: 0.85, goal: { neck: -0.3, head: 0.22, crouch: -0.03, alert: 1, ears: 1, still: 0.8, tail: 0.2 } }],
  stand: k => [{ name: 'stand', dur: 1.4, f: 1.6, z: 0.8, goal: { neck: -0.32, head: 0.24, crouch: -0.04, alert: 1, ears: 1, puff: 0.2, tail: 0.25 }, emit: 'voice:breath' }],
  walk: k => [{ name: 'walk', dur: k.o.duration ?? 4, f: 1, z: 1, goal: {} }],
  pause: k => [{ name: 'pause', dur: k.o.duration ?? 2, f: 1, z: 1, goal: { ears: 0.5 } }]
}

// Signatures by name. Sculptors name one in plan.info.signature; otherwise the body picks.
export const SIGNATURES = {
  // sickle arms: drop low, arms cocked wide and high, crest up, two slashes
  slash: k => [
    { name: 'crouch', dur: 0.5, f: 1.6, z: 1, goal: { crouch: 0.12, lunge: -0.05, strike: -1, frill: 1, neck: 0.1, head: -0.1, ears: -1, alert: 1, arch: 0.1 } },
    { name: 'slash', dur: 0.16, f: 6, z: 0.45, goal: { lunge: 0.12, strike: 1, curl: -0.12 * k.side, frill: 1, jaw: 0.6, neck: 0.15 }, emit: 'voice:threat' },
    { name: 'back', dur: 0.2, f: 5, z: 0.6, goal: { lunge: 0.06, strike: -0.7, curl: 0.08 * k.side, frill: 1, jaw: 0.4 } },
    { name: 'slash2', dur: 0.16, f: 6, z: 0.45, goal: { lunge: 0.16, strike: 1, curl: -0.15 * k.side, frill: 1, jaw: 0.8, neck: 0.2 }, emit: 'hit' },
    { name: 'recover', dur: 1, f: 1.1, z: 1, goal: { alert: 1 }, move: 0.08 }
  ],
  // head low, a paw at the ground, a snort, then a short charge and a toss; plates lift to vent
  charge: k => [
    { name: 'lower', dur: 0.7, f: 1.3, z: 1, goal: { neck: 0.45, head: 0.3, crouch: 0.08, frill: 0.6, glow: 0.6, ears: -0.8, alert: 1 } },
    { name: 'paw', dur: 1.0, f: 2, z: 0.8, goal: { neck: 0.48, head: 0.32, crouch: 0.1, frill: 0.8, glow: 0.8, lunge: -0.04, breath: 2 }, wobble: { lunge: [0.025, 1.6], head: [0.04, 3] }, emit: 'voice:breath' },
    { name: 'charge', dur: 0.45, f: 3, z: 0.6, goal: { neck: 0.42, head: 0.3, crouch: 0.04, lunge: 0.25, rear: -0.06, frill: 1, glow: 1, flash: 0.6 }, move: 0.35 },
    { name: 'toss', dur: 0.35, f: 4, z: 0.45, goal: { neck: 0, head: -0.4, headRoll: 0.25 * k.side, lunge: 0.15, frill: 0.8 }, emit: 'hit' },
    { name: 'recover', dur: 1.2, f: 1, z: 1, goal: {}, move: 0.05 }
  ],
  // up on the hind legs, arms out, a long look, then down hard
  rear: k => [
    { name: 'gather', dur: 0.5, f: 1.5, z: 1, goal: { crouch: 0.1, arch: 0.1, neck: 0.1, breath: 2 } },
    { name: 'rise', dur: 0.7, f: 1.3, z: 0.8, goal: { rear: 0.55, crouch: -0.05, strike: -0.6, spread: 0.6, neck: -0.2, head: 0.25, puff: 0.6, ears: 1, alert: 1, front: 1 }, emit: 'voice:call' },
    { name: 'inspect', dur: 1.6, f: 1.5, z: 0.8, goal: { rear: 0.52, crouch: -0.04, strike: -0.2, neck: -0.15, head: 0.3, headRoll: 0.3 * k.side, ears: 1, alert: 1, front: 1 }, wobble: { headRoll: [0.1, 0.5], strike: [0.15, 0.7] } },
    { name: 'drop', dur: 0.35, f: 3, z: 0.4, goal: { rear: -0.03, crouch: 0.1, neck: 0.1 }, emit: 'step' },
    { name: 'recover', dur: 1, f: 1, z: 1, goal: {} }
  ],
  // freeze, sit up tall, ears forward and swivelling, nose working
  alert: k => [
    { name: 'freeze', dur: 0.25, f: 4, z: 0.7, goal: { crouch: 0.06, still: 1, alert: 1, ears: 1, lids: -0.2 } },
    { name: 'up', dur: 0.5, f: 2, z: 0.7, goal: { rear: 0.35, crouch: -0.04, neck: -0.25, head: 0.15, ears: 1, still: 1, alert: 1, lids: -0.2, tail: 0.3, front: 0.6 } },
    { name: 'listen', dur: 2, f: 2, z: 0.8, goal: { rear: 0.35, crouch: -0.04, neck: -0.28, head: 0.12, ears: 1, still: 1, alert: 1, lids: -0.15, tail: 0.3, front: 0.6 }, wobble: { head: [0.02, 6], headYaw: [0.3, 0.35] }, emit: 'voice:chirp' },
    { name: 'drop', dur: 0.8, f: 1.4, z: 1, goal: { alert: 1 } }
  ],
  // a wave down the arms and a ripple of light
  ripple: k => [
    { name: 'gather', dur: 0.6, f: 1.5, z: 1, goal: { crouch: 0.08, ripple: 0.3, glow: 0.3 } },
    { name: 'ripple', dur: 2.4, f: 1.6, z: 0.8, goal: { ripple: 1, glow: 0.6, flash: 0.8, crouch: -0.03, grab: 0.3 }, emit: 'voice:call' },
    { name: 'recover', dur: 1, f: 1, z: 1, goal: {} }
  ],
  // wing cases part, wings fan, the big claw rises
  display: k => [
    { name: 'open', dur: 0.6, f: 1.6, z: 0.9, goal: { frill: 1, rear: 0.08, alert: 1 } },
    { name: 'fan', dur: 1.6, f: 2, z: 0.7, goal: { frill: 1, spread: 1, strike: -1, rear: 0.12, puff: 0.4, alert: 1 }, wobble: { spread: [0.2, 4], strike: [0.15, 0.8] }, emit: 'voice:call' },
    { name: 'close', dur: 0.9, f: 1.3, z: 1, goal: {} }
  ],
  // domes or throat fill, a deep call, light swells
  swell: k => [
    { name: 'breathe', dur: 1.2, f: 0.8, z: 1, goal: { breath: 2.5, puff: 0.6, neck: 0.15, head: 0.1, glow: 0.3, crouch: 0.04 } },
    { name: 'boom', dur: 0.5, f: 1.6, z: 0.6, goal: { puff: 1, neck: -0.3, head: -0.2, jaw: 0.4, trunk: -0.5, glow: 1, flash: 0.5 }, emit: 'voice:call' },
    { name: 'hold', dur: k.voiceLen('call'), f: 1.2, z: 0.8, goal: { puff: 0.9, neck: -0.32, head: -0.22, jaw: 0.35, trunk: -0.6, glow: 1 }, wobble: { puff: [0.12, 1.1] } },
    { name: 'recover', dur: 1.5, f: 0.7, z: 1, goal: {} }
  ],
  // frills or hood spread, a sway, a hiss
  flare: k => [
    { name: 'rise', dur: 0.5, f: 1.4, z: 1, goal: { frill: 0.6, neck: -0.25, head: 0.1, rear: 0.08, alert: 1, puff: 0.3 } },
    { name: 'sway', dur: 1.8, f: 1.2, z: 0.8, goal: { frill: 1, neck: -0.28, head: 0.1, rear: 0.1, alert: 1, puff: 0.5, jaw: 0.3 }, wobble: { neckYaw: [0.2, 0.6], headRoll: [0.1, 0.6], frill: [0.1, 2.5] }, emit: 'voice:threat' },
    { name: 'recover', dur: 1, f: 1, z: 1, goal: {} }
  ],
  // wings rise and fan slowly
  spread: k => [
    { name: 'lift', dur: 0.6, f: 1.4, z: 1, goal: { spread: 0.7, rear: 0.1, neck: -0.2, alert: 1 } },
    { name: 'fan', dur: 1.8, f: 1.5, z: 0.7, goal: { spread: 1, rear: 0.12, neck: -0.25, head: -0.15, jaw: 0.5, alert: 1, glow: 0.5 }, wobble: { spread: [0.25, 0.9] }, emit: 'voice:call' },
    { name: 'fold', dur: 1, f: 1.2, z: 1, goal: {} }
  ],
  // the trunk goes up and blares
  trumpet: k => [
    { name: 'lift', dur: 0.6, f: 1.3, z: 1, goal: { trunk: -1, neck: -0.25, head: -0.25, breath: 2.4, ears: 1 } },
    { name: 'blare', dur: k.voiceLen('call'), f: 2, z: 0.7, goal: { trunk: -1.2, neck: -0.35, head: -0.35, jaw: 0.4, ears: 1, puff: 0.4 }, wobble: { trunk: [0.12, 2.5] }, emit: 'voice:call' },
    { name: 'recover', dur: 1.2, f: 0.9, z: 1, goal: {} }
  ],
  // a long neck goes straight up and the head turns slowly round the horizon
  periscope: k => [
    { name: 'raise', dur: 0.9, f: 1.1, z: 1, goal: { neck: -0.55, head: 0.35, rear: 0.06, crouch: -0.04, alert: 1, ears: 1 } },
    { name: 'scan', dur: 2.4, f: 1.2, z: 0.85, goal: { neck: -0.58, head: 0.38, rear: 0.06, crouch: -0.04, alert: 1, still: 1 }, wobble: { neckYaw: [0.45, 0.22], headYaw: [0.2, 0.22] }, emit: 'voice:chirp' },
    { name: 'recover', dur: 1.2, f: 0.9, z: 1, goal: {} }
  ],
  // the tail lashes, then slams down
  lash: k => [
    { name: 'raise', dur: 0.5, f: 1.6, z: 1, goal: { tail: 0.5, crouch: 0.05, ears: -0.7, alert: 1 } },
    { name: 'lash', dur: 1.4, f: 2.2, z: 0.6, goal: { tail: 0.55, lash: 0.8, crouch: 0.05, alert: 1, jaw: 0.4 }, emit: 'voice:threat' },
    { name: 'slam', dur: 0.25, f: 5, z: 0.4, goal: { tail: -0.35, crouch: 0.08 }, emit: 'hit' },
    { name: 'recover', dur: 1, f: 1, z: 1, goal: {} }
  ],
  // a slow contraction of the whole body with light
  pulse: k => [
    { name: 'gather', dur: 0.8, f: 1, z: 1, goal: { puff: 0.5, glow: 0.4, frill: 0.3 } },
    { name: 'pulse', dur: 0.4, f: 3, z: 0.5, goal: { puff: -0.6, frill: 1, glow: 1, flash: 1, ripple: 0.8 }, emit: 'voice:call' },
    { name: 'refill', dur: 1.6, f: 0.8, z: 0.9, goal: { puff: 0.3, glow: 0.5, ripple: 0.3 } },
    { name: 'recover', dur: 0.8, f: 1, z: 1, goal: {} }
  ]
}

/** The signature a body shows when its sculptor named none. */
export function signatureFor(plan) {
  const rig = readRig(plan)
  if (plan.chains.some(c => c.role === 'bell') || plan.parts.some(p => p.kind === 'dome')) return rig.headBone >= 0 ? 'swell' : 'pulse'
  if (rig.trunks.length) return 'trumpet'
  if (rig.arms.some(a => !a.foot)) return 'slash'
  if (rig.tentacles.length >= 3) return 'ripple'
  if (rig.frills.length) return 'flare'
  if (plan.parts.some(p => (p.kind === 'horn' || p.kind === 'tusk') && p.chain === rig.head?.id)) return 'charge'
  if (rig.wings.length) return 'spread'
  if (rig.neckLen > rig.length * 0.3) return 'periscope'
  if (rig.legs.length === 4 && rig.hip < rig.length * 0.5) return 'rear'
  if (rig.tails.some(t => t.bones.length >= 4)) return 'lash'
  return 'alert'
}

/**
 * The actions layer. Adds motion.play(name, options), motion.setBehaviour(name) and motion.actions.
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
  // lying: the belly comes down to the ground
  const spineR = rig.spine ? Math.max(...[0.3, 0.5, 0.7].map(t => rig.spine.radiusAt(t) * rig.spine.heightAt(t))) : hip * 0.4
  const spineW = rig.spine ? Math.max(...[0.3, 0.5, 0.7].map(t => rig.spine.radiusAt(t) * rig.spine.widthAt(t))) : hip * 0.4
  const lie = clamp((hip - spineR * 1.05) / hip, 0, 0.88), lieSide = clamp((hip - spineW * 1.1) / hip, 0, 0.9)
  const wide = rig.spine ? rig.spine.widthAt(0.5) > 1.35 * rig.spine.heightAt(0.5) : false
  const sleepStyle = rig.legs.length >= 4 && !wide && hip > 2.6 * spineR ? 'side' : 'belly'
  const swims = !plan.contacts.length && plan.drives?.some(d => ['undulate', 'row', 'jet', 'ray', 'drift'].includes(d.type))
  const midZ = ((plan.bounds?.min[2] ?? 0) + (plan.bounds?.max[2] ?? 0)) / 2
  const legRigs = rig.legs.map(l => { try { return limbRig(plan, l.chain.joints) } catch { return null } })
  const front = rig.legs.map(l => plan.joints[l.chain.joints[0]].pos[2] > midZ)
  const armRigs = rig.arms.filter(a => !a.foot).map(a => { try { return [a, limbRig(plan, a.chain.joints)] } catch { return null } }).filter(Boolean)
  const legFold = rig.legs.map(() => new Spring(1.5, 1)), legFree = rig.legs.map(() => new Spring(1.5, 1))
  const lenOf = { call: 1.2, threat: 1.1, hurt: 0.35, chirp: 0.25, breath: 0.6 }
  const diet = String(plan.info?.design?.diet ?? plan.info?.diet ?? plan.genome?.niche ?? plan.info?.niche ?? '')
  const eats = /meat|hunt|ambush|scaveng|insect/.test(diet) ? 'tear' : /filter/.test(diet) ? 'filter' : /brows/.test(diet) ? 'browse' : 'graze'
  const sig = plan.info?.signature
  const sigName = typeof sig === 'string' ? sig : sig?.name
  const named = names => (names ?? []).map(n => plan.chains.find(c => c.name === n)).filter(Boolean)
  const asLimb = c => ({ chain: c, bones: c.joints.slice(0, Math.max(1, c.joints.length - 1)), dir: norm(sub(c.points[Math.min(2, c.points.length - 1)], c.points[0])), side: c.side })
  const sigLimbs = sig && typeof sig === 'object' ? {
    ripple: named(sig.chains).map(asLimb), open: named(sig.open).map(asLimb), spread: named(sig.spread).map(asLimb), raise: named(sig.raise ? [sig.raise] : []).map(asLimb)
  } : {}
  let cur = null, t = 0, freeOn = false, sy = 0, sv = 0, clearPath = null
  // how far each joint's flesh reaches below it, for resting on the ground
  // the torso carries the weight on the ground; head, neck, tail and limp legs bend out of its way
  const torso = c => c.parent < 0 || c.role === 'spine' || c.role === 'shell' || c.role === 'bell'
  const under = plan.joints.map(j => { const c = plan.chains[j.chain]; return c.build === 'bones' ? -1 : c.radiusAt(j.t) * Math.min(c.widthAt(j.t), c.heightAt(j.t)) * 0.85 })
  const carries = plan.joints.map(j => torso(plan.chains[j.chain]))
  // which leg each joint belongs to, toes and claws included: a limp leg does not hold the body up
  const legOf = new Int16Array(plan.joints.length).fill(-1)
  rig.legs.forEach((l, i) => {
    const mine = new Set([l.chain.id])
    for (const c of plan.chains) if (mine.has(c.parent)) mine.add(c.id)
    for (const c of plan.chains) if (mine.has(c.id)) for (const j of c.joints) legOf[j] = i
  })
  const ground = (x, z) => motion.sample?.(x, z)?.height ?? 0
  const gait = () => motion.layer?.('gait')

  const finish = interrupted => {
    if (!cur) return
    const c = cur
    cur = null
    motion.state.action = null; motion.state.actionPhase = null
    motion.emit('actionend', { name: c.name, interrupted })
    c.resolve({ name: c.name, interrupted })
  }

  const signature = k => {
    if (sig?.phases) return sig.phases
    const fn = SIGNATURES[sigName] ?? SIGNATURES[signatureFor(plan)]
    return fn(k)
  }

  function context(name, o) {
    const target = toPoint(o.target)
    // a side from the target or the blow, else from how the body leans now, else chance
    let side = o.side ?? 0
    const root = worldOf(pose, -1), left = qRotate(root.q, X)
    const P = target ?? toPoint(o.from)
    if (!side && P) side = Math.sign(dot(sub(P, root.p), left)) || 1
    if (!side && rig.headBone >= 0) side = Math.sign(dot(sub(pose.worldP(rig.headBone), root.p), left)) || 0
    if (!side) side = rng.chance() ? 1 : -1
    const k = { rig, plan, T, side, o, tm, lie, lieSide, sleepStyle, eats, weapon: weaponOf(plan, o.with), signature,
      voiceLen: kind => (o.length ?? lenOf[kind] ?? 1) * T ** 0.6 / T,
      tall: rig.neckBones.length ? { rear: 0.1, crouch: -0.05 } : { crouch: -0.07 },
      fallStyle: motion.state.submerged > 0.5 || (swims && !plan.grounded) ? 'float' : !plan.contacts.length || wide ? 'flat' : 'side',
      fallTime: Math.sqrt(2 * Math.max(lie, 0.1) * hip / motion.gravity) / T }
    k.reach = { neck: 0 }
    const solved = {}
    // a reach for the mouth, scaled from the full pose: 1 at the food, smaller on the way up
    k.feed = (amount = 1, what = name) => {
      const r = solved[what] ??= reachMouth(what, what === name ? target : null)
      const out = {}
      for (const c of ['neck', 'head', 'rear', 'crouch', 'trunk', 'grab', 'splay', 'brace']) out[c] = (r[c] ?? 0) * amount
      return out
    }
    if (name === 'bite' || name === 'strike') k.reach = target ? reachMouth('bite', target) : { neck: 0 }
    const tug = eats === 'tear' ? { head: [0.14, 1.2], headRoll: [0.16, 0.6], lunge: [0.025, 1.2], jaw: [0.35, 1.2] }
      : eats === 'filter' ? { headYaw: [0.35, 0.3], jaw: [0.1, 0.6] }
      : eats === 'browse' ? { jaw: [0.28, 1.6], head: [0.06, 1.6], headRoll: [0.06, 0.8] }
      : { jaw: [0.25, 1.6], head: [0.07, 1.6], headYaw: [0.05, 0.4] }
    k.feedWobble = tug
    return k
  }

  // Solve where the neck, head and forebody go for the mouth to reach a point: the skull pitched 40 to 70 degrees
  // nose down, the neck bending most at its base, the forebody lowered for the rest, within the joints' limits.
  function reachMouth(what, target) {
    const out = { neck: 0, head: 0, rear: 0, crouch: 0 }
    if (rig.headBone < 0) return { crouch: 0.25, grab: rig.arms.length || rig.tentacles.length ? 1 : 0 }
    const mouthJ = rig.sockets.mouth?.joint ?? rig.headBone, mouthB = rig.mouth, R = rig.rootJoint
    const root = worldOf(pose, -1), fwd = qRotate(root.q, Z), L = rig.length
    // food on the ground ahead of the chest, water at its surface, or leaves above the head for a browser
    const ahead = qRotate(root.q, [0, 0, rig.mouth[2]]), ax = root.p[0] + ahead[0], az = root.p[2] + ahead[2]
    const browse = eats === 'browse' && (what === 'eat' || what === 'graze')
    let goalY = target && what === 'bite' ? target[1] : (what === 'drink' && motion.water ? motion.water(ax, az) ?? ground(ax, az) : ground(ax, az)) + L * (what === 'sniff' ? 0.05 : what === 'sleep' ? 0.035 : 0.004)
    if (browse) goalY = rig.mouth[1] + L * 0.3
    const zMin = rig.basePos[2] + (rig.mouth[2] - rig.basePos[2]) * 0.35, zMax = rig.mouth[2] + L * 0.25
    const want = what === 'sniff' ? 0.75 : what === 'sleep' ? 0.3 : what === 'bite' ? 0.35 : browse ? -0.25 : 0.96
    const band = what === 'sleep' || what === 'bite' ? 0.35 : 0.26
    const skull = norm(sub(rig.head.point(1), rig.head.point(0))), skullUp = norm(sub(Y, scale(skull, dot(Y, skull))))
    const bones = rig.neckBones, n = bones.length, nw = bones.map((_, i) => (n - i) ** 1.6), sw = nw.reduce((a, b) => a + b, 0) || 1
    for (let i = 0; i < n; i++) nw[i] /= sw
    // the neck may bend as far as its tightest joint allows, never rolling
    const lim = j => { const l = plan.joints[j].limit; return l ? (l.axis ? Math.max(Math.abs(l.max ?? 0.6), 0.15) : l.max ?? 0.6) : 0.6 }
    const neckMax = n ? Math.min(1.7, ...bones.map((j, i) => lim(j) / nw[i])) : 0, headMax = Math.min(1, lim(rig.headBone) + 0.2)
    const joints = [R, ...bones, rig.headBone], saved = joints.map(j => pose.get(j)), py = pose.p[R * 3 + 1]
    const iq = qInv(root.q)
    const eval_ = x => {
      const [a, h, r, c] = x
      pose.set(R, qMul(qAxis(X, -r), saved[0])); pose.p[R * 3 + 1] = py - c * hip
      bones.forEach((j, i) => pose.set(j, qMul(qAxis(X, a * nw[i]), saved[i + 1])))
      pose.set(rig.headBone, qMul(qAxis(X, h), saved[saved.length - 1]))
      const W = worldOf(pose, mouthJ), m = add(W.p, qRotate(W.q, sub(mouthB, plan.joints[mouthJ].pos)))
      const Hq = worldOf(pose, rig.headBone).q, f = qRotate(Hq, skull), up = qRotate(Hq, skullUp), pitch = -Math.asin(clamp(f[1], -1, 1))
      const loc = qRotate(iq, sub(m, root.p)), dy = m[1] - goalY
      const behind = Math.max(0, zMin - loc[2]) / L, past = Math.max(0, loc[2] - zMax) / L
      const off = Math.max(0, Math.abs(pitch - want) - band), flip = Math.max(0, 0.3 - up[1])
      return { cost: (dy / L) ** 2 * 400 + (behind ** 2 + past ** 2) * 60 + off * off * 12 + (pitch - want) ** 2 * 0.5 + flip * flip * 40 + a * a * 0.04 + h * h * 0.2 + r * r * 1.5 + c * c * 2.5, err: Math.abs(dy) }
    }
    const lo = [n ? -0.5 : 0, -headMax, -0.45, 0], hi = [neckMax, headMax, 0.15, 0.5]
    let x = [n ? Math.min(0.5, neckMax) : 0, 0.2, -0.05, 0.05], best = eval_(x), step = [0.25, 0.2, 0.08, 0.06]
    for (let it = 0; it < 40; it++) {
      let moved = false
      for (let d = 0; d < 4; d++) for (const sg of [1, -1]) {
        const y = x.slice(); y[d] = clamp(y[d] + sg * step[d], lo[d], hi[d])
        const e = eval_(y)
        if (e.cost < best.cost) { best = e; x = y; moved = true }
      }
      if (!moved) { for (let d = 0; d < 4; d++) step[d] *= 0.5; if (step[0] < 0.004) break }
    }
    joints.forEach((j, i) => pose.set(j, saved[i])); pose.p[R * 3 + 1] = py
    Object.assign(out, { neck: x[0], head: x[1], rear: x[2], crouch: x[3] })
    layer.reached = { what, goalY, err: best.err, out: { ...out } }
    void fwd
    // still short of the food: a trunk, arms or tentacles bring it up; long legs splay
    if (what !== 'bite' && best.err > rig.length * 0.06) {
      if (rig.trunks.length) out.trunk = 1
      else if (rig.arms.some(a => !a.foot) || rig.tentacles.length) out.grab = 1
      else if (rig.legs.length >= 4 && hip > rig.length * 0.45) out.splay = 1
    }
    if (eats === 'tear' && what === 'eat' && rig.legs.length >= 4) out.brace = 1
    return out
  }

  function play(name, o = {}) {
    if (cur?.name === 'die' && !o.force) return Promise.resolve({ name, interrupted: true })
    const recipe = RECIPES[name] ?? (custom[name] && (() => custom[name].phases))
    if (!recipe) return Promise.reject(new RangeError(`Unknown action "${name}". Known: ${[...Object.keys(RECIPES), ...Object.keys(custom)].join(', ')}`))
    finish(true)
    const k = context(name, o), speed = (o.speed ?? 1) / T
    const phases = recipe(k).map(p => ({ ...p, dur: p.dur / speed, f: (p.f ?? 2) * speed, wobble: p.wobble && Object.fromEntries(Object.entries(p.wobble).map(([c, [a, hz]]) => [c, [a, hz * speed]])),
      lag: p.lag && Object.fromEntries(Object.entries(p.lag).map(([c, s]) => [c, s / speed])), legs: p.legs && p.legs / speed }))
    const intensity = o.intensity ?? 1
    return new Promise(resolve => {
      cur = { name, o, k, phases, i: -1, t: 0, resolve, intensity, from: {}, moved: 0 }
      motion.state.action = name
      enter(0)
    })
  }

  function enter(i) {
    cur.i = i; cur.t = 0; cur.moved = 0
    const p = cur.phases[i], prev = cur.phases[i - 1]
    motion.state.actionPhase = p.name
    for (const c of CH) { ch[c].f = p.f * (p.fx?.[c] ?? 1); ch[c].z = p.z ?? 1; cur.from[c] = ch[c].x }
    cur.prevGoal = prev?.goal ?? {}
    motion.emit('action', { name: cur.name, phase: p.name })
    if (p.emit) {
      const [type, kind] = p.emit.split(':')
      if (type === 'voice') motion.emit('voice', { kind: kind ?? 'call', intensity: cur.intensity, position: socketAt('mouth') })
      else if (type === 'hit') motion.emit('hit', { name: cur.name, weapon: cur.k.weapon, position: weaponAt(cur.k.weapon), target: toPoint(cur.o.target) })
      else motion.emit(type, { name: cur.name, position: socketAt('mouth') })
    }
    // a loop phase means the action has done its work: the promise resolves, the pose holds
    if (p.loop) { const c = cur; Promise.resolve().then(() => c.resolve({ name: c.name, interrupted: false })) }
  }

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

  const behaviour = createBehaviour(motion, { play, get current() { return cur?.name ?? null }, rig, T, tm, eats })

  const layer = {
    name: 'actions',
    play,
    behaviour,
    /** Stop the current action; the pose eases back. */
    stop() { if (cur) finish(true) },
    get current() { return cur?.name ?? null },
    update(dt) {
      t += dt
      const st = motion.state
      behaviour.update(dt)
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
        // a lagging channel keeps the last phase's goal for a moment: head and tail arrive after the body
        let g = p?.lag?.[c] && cur.t < p.lag[c] ? cur.prevGoal[c] ?? 0 : goal?.[c] ?? 0
        if (p?.fall?.includes(c)) {
          // a fall under gravity: slow to start, fast at the end, a bounce from the spring at the floor
          const u = clamp(cur.t / Math.max(cur.k.fallTime * T, 1e-3))
          g = lerp(cur.from[c], g, u * u)
        }
        if (wob?.[c]) g += wob[c][0] * Math.sin(cur.t * TAU * wob[c][1] + c.length)
        if (!RAW.has(c)) g *= k
        const s = ch[c]
        if (!p) { s.f = Math.max(s.f, 0.8 / T); s.z = 1 }
        s.step(dt, g)
        if (Math.abs(s.x) > 1e-4 || Math.abs(s.v) > 1e-4) busy = true
      }
      // a phase that moves the animal: the feet step after the body
      if (p?.move && cur) {
        const want = p.move * clamp(cur.t / p.dur) * rig.length, d = want - cur.moved
        cur.moved = want
        const f = qRotate(pose.root.q, Z)
        st.pos[0] += f[0] * d; st.pos[2] += f[2] * d
        pose.root.pos = [pose.root.pos[0] + f[0] * d, pose.root.pos[1], pose.root.pos[2] + f[2] * d]
      }
      const v = c => ch[c].x
      const hint = st.life ?? (st.life = {})
      for (const c of HINTS) hint[c] = v(c)
      hint.breath = 1 + v('breath')
      hint.glow = v('glow') + v('flash') * (0.5 + 0.5 * Math.sin(t * TAU * 3 / Math.sqrt(T)))
      hint.look = behaviour.look ?? (cur && (cur.o.target && ['bite', 'strike', 'threat', 'call', 'sniff', 'startle', 'hurt'].includes(cur.name)) ? toPoint(cur.o.target)
        : cur && ['eat', 'drink', 'sleep', 'wake', 'die', 'sniff'].includes(cur.name) ? { yaw: 0, pitch: 0 } : null)
      legs(dt, p)
      if (busy) apply(v, dt)
      settle(dt)
      if (busy || sy) keepHeadClear(v)
    }
  }

  // With the legs let go, the body comes down under gravity until its flesh meets the ground, with a small
  // bounce; nothing sinks below it. When the legs take the weight again it rises back.
  function settle(dt) {
    const w = Math.max(...legFree.map(s => s.x), rig.legs.length ? 0 : ch.dead.x, ch.dead.x)
    if (w < 0.05) {
      if (Math.abs(sy) < 1e-5) { sy = sv = 0; return }
      sy *= Math.exp(-dt * 3 / Math.sqrt(T)); sv = 0
      pose.move(rig.rootJoint, [0, -sy, 0])
      return
    }
    pose.move(rig.rootJoint, [0, -sy, 0])
    pose.fk()
    let gap = Infinity
    for (let j = 0; j < under.length; j++) if (under[j] >= 0 && (legOf[j] >= 0 ? legFree[legOf[j]].x < 0.5 : carries[j])) { const o = j * 3; gap = Math.min(gap, pose.P[o + 1] - under[j] - ground(pose.P[o], pose.P[o + 2])) }
    if (!Number.isFinite(gap)) return
    let d = 0
    if (gap < 0) { d = gap; sv = 0 } else {
      sv += motion.gravity * w * dt
      d = Math.min(sv * dt, gap)
      if (d >= gap && sv > 0) sv = -sv * 0.22
    }
    sy += d
    pose.move(rig.rootJoint, [0, -d, 0])
    pose.fk()
    // limp legs lie on the ground beside the body rather than through it
    const left = qRotate(pose.root.q, X)
    rig.legs.forEach((l, i) => {
      const lr = legRigs[i], free = legFree[i].x
      if (!lr || free < 0.5) return
      let worst = 0
      for (const j of l.chain.joints) { const o = j * 3; worst = Math.min(worst, pose.P[o + 1] - Math.max(0, under[j]) - ground(pose.P[o], pose.P[o + 2])) }
      if (worst > -1e-3) return
      const H = pose.worldP(l.chain.joints[0]), F = pose.worldP(l.chain.tip), out = scale(left, (l.side || 1) * (lr.reach ?? hip) * 0.35)
      const x = F[0] + out[0], z = F[2] + out[2], before = l.chain.joints.map(j => pose.get(j))
      solveLimb(pose, lr, [x, ground(x, z) + Math.max(0, under[l.chain.tip]), z])
      l.chain.joints.forEach((j, n) => pose.set(j, qSlerp(before[n], pose.get(j), free)))
      void H
    })
    // so do arms, once the body is down
    if (ch.dead.x > 0.3 || ch.sleep.x > 0.3) armRigs.forEach(([a, ar]) => {
      let worst = 0
      for (const j of a.chain.joints) { const o = j * 3; worst = Math.min(worst, pose.P[o + 1] - Math.max(0, under[j]) - ground(pose.P[o], pose.P[o + 2])) }
      if (worst > -1e-3) return
      const F = pose.worldP(a.chain.tip), out = scale(left, (a.side || 1) * (ar.reach ?? hip) * 0.3), x = F[0] + out[0], z = F[2] + out[2]
      solveLimb(pose, ar, [x, ground(x, z) + Math.max(0, under[a.chain.tip]), z])
    })
    // tails lie on the ground rather than through it
    if (rig.tails.length) {
      pose.fk()
      for (const tl of rig.tails) {
        let worst = 0, L = 0
        for (const j of tl.chain.joints) { const o = j * 3, r = Math.max(0, under[j]) || tl.chain.radiusAt(plan.joints[j].t) * 0.8; worst = Math.min(worst, pose.P[o + 1] - r - ground(pose.P[o], pose.P[o + 2])) }
        for (let i = 1; i < tl.chain.joints.length; i++) L += len(sub(plan.joints[tl.chain.joints[i]].pos, plan.joints[tl.chain.joints[i - 1]].pos))
        if (worst < 0 && L > 0) bend(pose, tl.bones.slice(0, 2), tl.lift, Math.asin(clamp(-worst / L * 1.6, 0, 0.9)))
      }
    }
  }

  // legs give way one after another, or a foreleg is lifted to pin food; through the gait layer when it has one
  function legs(dt, p) {
    const g = gait(), feet = g?.feet, an = g?.analysis?.legs
    const slack = ch.slack.x, fold = ch.fold.x
    let any = false
    rig.legs.forEach((l, i) => {
      // order: the side it falls to first, front before hind
      const order = p?.legs ? (front[i] ? 0 : 2) + ((l.side || 0) === -cur.k.side ? 0 : 1) : 0
      const delay = p?.legs ? order * p.legs : 0
      const late = p?.legs && cur.t < delay
      legFree[i].f = legFold[i].f = 2.2 / Math.sqrt(T)
      const brace = front[i] && (l.side || 1) === (cur?.k.side ?? 1) ? ch.brace.x : 0
      legFree[i].step(dt, late ? legFree[i].target : Math.max(slack, brace, front[i] ? ch.front.x : 0))
      legFold[i].step(dt, late ? legFold[i].target : fold)
      if (legFree[i].x > 1e-3) any = true
    })
    if (feet && an) {
      if (any || freeOn) {
        rig.legs.forEach((l, i) => { const k = an.findIndex(a => (a.chain?.id ?? a.chain) === l.chain.id); if (k >= 0 && feet[k]) feet[k].free = legFree[i].x })
        freeOn = any
      }
      motion.state.slack = 0
    } else motion.state.slack = Math.max(0, ...legFree.map(s => s.x))
  }

  function apply(v, dt) {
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
    // a swallow travels up the throat
    const gulp = v('gulp')
    if (gulp > 1e-3 && rig.neckBones.length) {
      const nb = rig.neckBones, ph = (t * 1.3 / Math.sqrt(T)) % 1
      nb.forEach((j, i) => { const u = 1 - i / Math.max(1, nb.length - 1), d = Math.abs(u - ph); pose.s[j] *= 1 + 0.12 * gulp * Math.max(0, 1 - d * 4) })
    }
    // neck and head: the neck bends most at its base
    const nb = rig.neckBones, neck = v('neck'), neckYaw = v('neckYaw')
    if (nb.length && (neck || neckYaw)) {
      const m = nb.length, pw = nb.map((_, i) => (m - i) ** 1.6), s = pw.reduce((a, b) => a + b, 0), yw = ramp(m, 0.3)
      nb.forEach((j, i) => pose.turn(j, qMul(qAxis(Y, neckYaw * yw[i]), qAxis(X, neck * pw[i] / s))))
    }
    if (rig.headBone >= 0) {
      const h = v('head') + (nb.length ? 0 : v('neck') * 0.5), hy = v('headYaw') + (nb.length ? 0 : neckYaw * 0.5), hr = v('headRoll')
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
    // trunks curl down to the food, or up to call
    const trunk = v('trunk')
    if (trunk) for (const tr of rig.trunks) bend(pose, tr.bones, tr.lift, -trunk * 1.4, ramp(tr.bones.length, 0.5))
    // weapons and hands: cocked back and up, then struck forward and across; or down to the ground to gather food
    const strikeV = v('strike'), grab = v('grab'), ripple = v('ripple')
    const w = cur?.k.weapon, side = cur?.k.side ?? 1, both = cur?.name !== 'strike'
    const free = rig.arms.filter(a => !a.foot)
    const limbs = sigLimbs.raise?.length && cur?.name === 'signature' ? sigLimbs.raise : w === 'tentacle' || (!free.length && rig.tentacles.length) ? rig.tentacles.filter((_, i) => both || i % 2 === 0) : free.filter(a => both || !a.side || a.side === side || free.length === 1)
    if (strikeV) for (const l of limbs) {
      const cock = norm(add(add(Y, scale(Z, -0.35)), scale(X, 0.2 * (l.side || 1)))), hit = norm(add(add(Z, scale(Y, -0.35)), scale(X, -0.3 * (l.side || 1))))
      pose.turn(l.bones[0], strikeV < 0 ? qSlerp([0, 0, 0, 1], qFromTo(l.dir, cock), -strikeV * 0.8) : qSlerp([0, 0, 0, 1], qFromTo(l.dir, hit), strikeV * 0.85))
      if (l.bones.length > 2) bend(pose, l.bones.slice(1), l.lift ?? X, strikeV < 0 ? -strikeV * 0.4 : -strikeV * 0.2)
    }
    if (grab) for (const l of [...free, ...rig.tentacles]) {
      // reach down and forward, curl the tip back towards the mouth as it rises
      const down = norm([0.1 * (l.side || 0), -1, 0.6])
      pose.turn(l.bones[0], qSlerp([0, 0, 0, 1], qFromTo(l.dir, down), clamp(grab) * 0.8))
      if (l.bones.length > 1) bend(pose, l.bones.slice(1), l.lift ?? X, -0.15 * grab * Math.sin(t * TAU * 0.8 / Math.sqrt(T)))
    }
    if (ripple) {
      const chains = sigLimbs.ripple?.length ? sigLimbs.ripple : rig.tentacles
      chains.forEach((l, k) => {
        const m = l.bones.length, ax = l.lift ?? norm(cross(l.dir, Y))
        l.bones.forEach((j, i) => pose.turn(j, qAxis(ax, ripple * 0.35 * Math.sin(t * TAU * 1.2 / Math.sqrt(T) - i * 0.9 - k * 0.6) * (0.4 + i / m))))
      })
    }
    // frills, hoods, plates and wing cases open; wings and fins fan out
    const frill = v('frill'), spread = v('spread')
    if (frill) {
      for (const f of sigLimbs.open?.length ? sigLimbs.open : rig.frills) if (f.bones.length) pose.turn(f.bones[0], qAxis(f.open ?? norm(cross(f.dir, Y)), frill * (f.chain.role === 'shell' ? 0.75 : 0.95)))
      for (const f of rig.fins) if (f.bones.length) pose.turn(f.bones[0], qAxis(f.open, frill * 0.35))
    }
    if (spread) for (const f of sigLimbs.spread?.length ? sigLimbs.spread : [...rig.wings, ...rig.fins]) if (f.bones.length) {
      pose.turn(f.bones[0], qAxis(f.lift ?? norm(cross(f.dir, Y)), spread * 0.45))
      if (f.bones.length > 1) bend(pose, f.bones.slice(1), f.lift ?? X, -spread * 0.25)
    }
    // legs: fold the way the knees bend, splay the forelegs, pin food with one, or lie on the ground
    applyLegs(v)
  }

  function applyLegs(v) {
    const tuck = v('tuck'), splay = v('splay'), brace = v('brace')
    rig.legs.forEach((l, i) => {
      const fold = legFold[i].x
      if (fold > 1e-3) for (const j of l.chain.joints) {
        const lim = plan.joints[j].limit
        if (lim?.axis) pose.turn(j, qAxis(lim.axis, fold * 0.75 * ((lim.max ?? 1) >= -(lim.min ?? 0) ? Math.min(lim.max ?? 1, 1.4) : Math.max(lim.min ?? -1, -1.4))))
      }
    })
    const need = tuck > 1e-3 || (splay > 1e-3 && front.some(Boolean)) || brace > 1e-3
    if (!need || !legRigs.some(Boolean)) return
    pose.fk()
    const fwd = qRotate(pose.root.q, Z), left = qRotate(pose.root.q, X)
    rig.legs.forEach((l, i) => {
      const lr = legRigs[i]
      if (!lr) return
      const j0 = l.chain.joints[0], H = pose.worldP(j0), L = lr.reach ?? hip, foot = plan.contacts.find(c => c.chain === l.chain.id)
      let f = 0, o = 0, w = 0
      if (tuck > 1e-3) { f = front[i] ? 0.5 : 0.15; o = (l.side || 0) * 0.12; w = tuck }
      else if (splay > 1e-3 && front[i]) { f = 0.25; o = (l.side || 0) * 0.45; w = splay }
      else if (brace > 1e-3 && front[i] && (l.side || 1) === (cur?.k.side ?? 1)) { f = 0.75; o = (l.side || 0) * 0.05; w = brace }
      if (!w) return
      const x = H[0] + fwd[0] * L * f + left[0] * o * L, z = H[2] + fwd[2] * L * f + left[2] * o * L
      const before = l.chain.joints.map(j => pose.get(j))
      solveLimb(pose, lr, [x, ground(x, z) + (foot?.radius ?? 0), z])
      l.chain.joints.forEach((j, n) => pose.set(j, qSlerp(before[n], pose.get(j), w)))
      // splaying and kneeling legs are the action's, not the footholds'
      if (!legFree[i].x && splay > 1e-3) legFree[i].x = Math.max(legFree[i].x, splay * 0.9)
    })
  }

  // The head never passes through the body or the ground: rotate the neck base until it clears.
  function keepHeadClear(v) {
    if (rig.headBone < 0 || !rig.spine) return
    if (Math.abs(v('neck')) + Math.abs(v('neckYaw')) + Math.abs(v('curl')) + Math.abs(v('roll')) + Math.abs(v('head')) < 0.15) return
    const nb = rig.neckBones, pivot = nb[0] ?? rig.headBone, headR = rig.head.radiusAt(0.4) * Math.max(rig.head.heightAt(0.4), 1)
    const pts = [rig.head.point(0.3), rig.head.point(0.7), rig.mouth]
    clearPath ??= pose.path(rig.head.boneAt(0.5), ...rig.spineBones, ...[0, 0.25, 0.5, 0.75, 1].map(u => rig.spine.boneAt(u)))
    for (let pass = 0; pass < 3; pass++) {
      pose.fkList(clearPath)
      let worst = 0, from = null, to = null
      const H = rig.head.joints
      for (const b of pts) {
        const j = rig.head.boneAt(0.5), p = add(pose.worldP(j), qRotate(pose.worldQ(j), sub(b, plan.joints[j].pos)))
        // the ground
        const gy = ground(p[0], p[2]) + (b === rig.mouth ? 0 : headR * 0.6)
        if (p[1] < gy && gy - p[1] > worst) { worst = gy - p[1]; from = p; to = [p[0], gy, p[2]] }
        // the trunk of the body, as capsules round the spine
        for (let k = 0; k <= 8; k++) {
          const u = k / 8, sj = rig.spine.boneAt(u), c0 = rig.spine.point(u), c = add(pose.worldP(sj), qRotate(pose.worldQ(sj), sub(c0, plan.joints[sj].pos)))
          const r = rig.spine.radiusAt(u) * Math.max(rig.spine.widthAt(u), rig.spine.heightAt(u)) * 0.9 + headR * 0.5, d = sub(p, c), l = len(d)
          if (l < r && r - l > worst) { worst = r - l; from = p; to = add(c, scale(l > 1e-6 ? scale(d, 1 / l) : Y, r)) }
        }
      }
      void H
      if (!from || worst < headR * 0.05) return
      aim(pose, pivot, from, to, 1)
    }
  }

  motion.play = play
  motion.setBehaviour = (name, o) => behaviour.set(name, o)
  motion.actions = [...Object.keys(RECIPES), ...Object.keys(custom)]
  return layer
}
