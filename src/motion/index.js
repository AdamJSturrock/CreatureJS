// Motion ties the layers together. Nothing here is keyframed: feet, spine and
// wings are solved from the plan, the speed and the ground.

import { Pose } from './pose.js'
import { Rng } from '../core/rng.js'
import { qAxis, clamp } from '../core/math.js'
import * as gait from './gait.js'
import * as swim from './swim.js'
import * as fly from './fly.js'
import * as slither from './slither.js'
import * as jet from './jet.js'
import * as arms from './arms.js'
import * as actions from './actions.js'
import * as life from './life.js'
import * as springs from './springs.js'
import * as feet from './feet.js'
import * as limits from './limits.js'

const pick = (mod, name) => mod['create' + name] ?? mod.default ?? (() => null)

/**
 * Layers run in this order every update. Each module exports create<Name>(motion),
 * which returns { update(dt) } or null when the plan has nothing for it to do.
 *   travel   root position and heading from input.velocity and input.heading
 *   gait     gait clock, footholds, body placed from the feet, spine and neck
 *   swim, fly, slither, jet, arms   drives for bodies that do not (only) walk
 *   actions  played actions, additive over everything above
 *   life     breath, gaze, blinks, fidgets
 *   springs  tails, ears, tendrils
 *   feet     leg IK to the footholds, last so nothing above can lift a planted foot
 *   limits   joint limits
 */
export const LAYERS = [
  { name: 'travel', create: m => createTravel(m) },
  { name: 'gait', create: pick(gait, 'Gait') },
  { name: 'swim', create: pick(swim, 'Swim') },
  { name: 'fly', create: pick(fly, 'Fly') },
  { name: 'slither', create: pick(slither, 'Slither') },
  { name: 'jet', create: pick(jet, 'Jet') },
  { name: 'arms', create: pick(arms, 'Arms') },
  { name: 'actions', create: pick(actions, 'Actions') },
  { name: 'life', create: pick(life, 'Life') },
  { name: 'springs', create: pick(springs, 'Springs') },
  { name: 'feet', create: pick(feet, 'Feet') },
  { name: 'limits', create: pick(limits, 'Limits') }
]

const angle = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI

/** Root position and heading from what the host asks for, with acceleration and turn rate limits. */
function createTravel(m) {
  const st = m.state, inp = m.input
  return {
    update(dt) {
      const g = m.gears, v = st.vel, want = inp.velocity ?? [0, 0, 0], free = !m.plan.grounded || st.airborne > 0.5 || st.submerged > 0.5
      // acceleration limit, with a softer approach near the goal
      const accel = g.accel, dv = [want[0] - v[0], free ? want[1] - v[1] : 0, want[2] - v[2]], l = Math.hypot(...dv)
      const step = Math.min(l, accel * dt + l * (1 - Math.exp(-dt * 4)) * 0.25), k = l > 1e-9 ? step / l : 0
      const ax = dv[0] * k / Math.max(dt, 1e-6), az = dv[2] * k / Math.max(dt, 1e-6)
      v[0] += dv[0] * k; v[1] = free ? v[1] + dv[1] * k : 0; v[2] += dv[2] * k
      const speed = Math.hypot(v[0], v[2])
      // heading: the host's, else the direction of travel
      const aim = typeof inp.heading === 'number' ? inp.heading : speed > g.walk * 0.08 || Math.hypot(want[0], want[2]) > g.walk * 0.08 ? Math.atan2(want[0] || v[0], want[2] || v[2]) : st.heading
      const err = angle(aim - st.heading), rate = g.turn * (1 + speed / Math.max(g.run, 1e-6)) * 0.5
      const yaw = clamp(err * Math.min(1, dt * 6), -rate * dt, rate * dt)
      const turn = dt > 0 ? yaw / dt : 0
      st.turn += (turn - st.turn) * Math.min(1, dt * 10)
      st.heading = angle(st.heading + yaw)
      st.pos[0] += v[0] * dt; st.pos[2] += v[2] * dt
      st.pos[1] = free ? st.pos[1] + v[1] * dt : m.sample(st.pos[0], st.pos[2]).height
      st.speed = speed
      const c = Math.cos(st.heading), s = Math.sin(st.heading)
      // velocity and acceleration in the body frame: x left, z forward
      st.local[0] = v[0] * c - v[2] * s; st.local[2] = v[0] * s + v[2] * c; st.local[1] = v[1]
      const al = ax * c - az * s, af = ax * s + az * c
      st.accel[0] += (al - st.accel[0]) * Math.min(1, dt * 8); st.accel[2] += (af - st.accel[2]) * Math.min(1, dt * 8)
      m.pose.root.pos = [st.pos[0], st.pos[1], st.pos[2]]
      m.pose.root.q = qAxis([0, 1, 0], st.heading)
    }
  }
}

/** Speeds for a body when the gait module cannot say: walk, trot and run in m/s, plus limits. */
function defaultGears(plan, gravity) {
  const h = Math.max(0.01, plan.size * 0.4), v = f => Math.sqrt(f * gravity * h)
  return { walk: v(0.25), trot: v(1), run: v(3), accel: gravity * 0.4, turn: clamp(3 / Math.sqrt(plan.size), 0.2, 8) }
}

export class Motion {
  /**
   * ground(x, z) -> { height, normal } or a number. Default: flat at 0.
   * water(x, z) -> surface height, or null.
   * skip: names of layers to leave out, e.g. ['life'] for a clean locomotion clip.
   */
  constructor(plan, { ground = () => 0, water = null, gravity = 9.81 * (plan.genome?.planet?.gravity ?? 1), seed = plan.genome?.seed ?? 1, pos, heading, skip = [] } = {}) {
    Object.assign(this, { plan, ground, water, gravity })
    this.rng = new Rng(seed).fork('motion')
    this.pose = new Pose(plan)
    this.time = 0
    /**
     * What the host asks for. Distances in metres, angles in radians.
     * velocity world m/s; heading null faces the direction of travel, a number holds that facing (a sidestep or a turn
     * on the spot); gait 'auto' or a gait name to force one; lookAt, alert for the life layer.
     */
    this.input = { velocity: [0, 0, 0], heading: null, gait: 'auto', lookAt: null, alert: 0 }
    /**
     * What the creature is doing. Layers read and write this.
     * vel world velocity; local the same in the body frame (x left, z forward); accel body-frame acceleration;
     * turn yaw rate; phase gait cycle 0..1; gait 'stand' | 'step' (settling or turning on the spot) | 'walk' | 'trot' | 'pace' |
     * 'canter' | 'gallop' | 'bound' | 'hop' | 'run' | 'wave' | 'tetrapod' | 'tripod'.
     * Legged bodies also get period (seconds per stride), duty (fraction of the stride a foot is down) and froude.
     * slack 0..1, written by actions: legs let go of the ground (lying down, dying).
     */
    this.state = { pos: pos ? [...pos] : [0, 0, 0], heading: heading ?? 0, speed: 0, turn: 0, phase: 0, gait: 'stand', action: null, airborne: 0, submerged: 0, effort: 0,
      vel: [0, 0, 0], local: [0, 0, 0], accel: [0, 0, 0], up: [0, 1, 0] }
    this.state.pos[1] = plan.grounded ? this.sample(this.state.pos[0], this.state.pos[2]).height : this.state.pos[1]
    /** walk, trot, run: speeds in m/s for this body; accel in m/s^2; turn in rad/s. */
    this.gears = gait.gears?.(plan, this.gravity) ?? defaultGears(plan, this.gravity)
    /**
     * Events from the last update: { type, time, ... }. Also sent to listeners added with on().
     * 'step' { leg, name, position, normal, strength 0..1, size } when a foot lands.
     */
    this.events = []
    this.listeners = new Map()
    this.layers = []
    for (const { name, create } of LAYERS) {
      if (skip.includes(name)) continue
      let layer = null
      try { layer = create(this) } catch (e) { console.error(`xenofauna: motion layer ${name} failed to start:`, e) }
      if (layer) { layer.name ??= name; this.layers.push(layer) }
    }
    this.update(0)
  }
  /** The running layer with this name, or undefined. */
  layer(name) { return this.layers.find(l => l.name === name) }
  sample(x, z) { const g = this.ground(x, z); return typeof g === 'number' ? { height: g, normal: [0, 1, 0] } : g }
  on(type, fn) { (this.listeners.get(type) ?? this.listeners.set(type, new Set()).get(type)).add(fn); return () => this.listeners.get(type).delete(fn) }
  emit(type, data = {}) {
    const e = { type, time: this.time, ...data }
    this.events.push(e)
    for (const fn of this.listeners.get(type) ?? []) fn(e)
  }
  update(dt, input) {
    if (input) Object.assign(this.input, input)
    dt = Math.min(Math.max(dt, 0), 0.1)
    this.time += dt
    this.events.length = 0
    this.pose.reset()
    for (const layer of this.layers) layer.update(dt)
    this.pose.fk()
    return this.pose
  }
}
