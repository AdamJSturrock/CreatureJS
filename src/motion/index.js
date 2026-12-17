// Motion ties the layers together. Nothing here is keyframed: feet, spine and
// wings are solved from the plan, the speed and the ground.

import { Pose } from './pose.js'
import { Rng } from '../core/rng.js'
import { qAxis, qRotate, qInv, clamp, dot, cross, norm, mix } from '../core/math.js'
import { surfaceAt, frameQ } from './frame.js'
import * as gait from './gait.js'
import * as feet from './feet.js'
import * as limits from './limits.js'
import { createGround } from './ground.js'

// Layers from other modules load on their own, so one that fails to load leaves the rest of the body moving.
const optional = (name, load) => load.catch(e => { console.error(`creaturejs: motion layer ${name} did not load:`, e.message); return {} })
const [swim, fly, slither, jet, arms, actions, life, springs] = await Promise.all([
  optional('swim', import('./swim.js')), optional('fly', import('./fly.js')), optional('slither', import('./slither.js')),
  optional('jet', import('./jet.js')), optional('arms', import('./arms.js')), optional('actions', import('./actions.js')),
  optional('life', import('./life.js')), optional('springs', import('./springs.js'))
])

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
 *   ground   nothing that hangs from the body passes through the ground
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
  { name: 'limits', create: pick(limits, 'Limits') },
  { name: 'ground', create: m => createGround(m) }
]

const angle = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI

// foot kinds that can hold on to a wall
const GRIP = ['tarsus', 'hook', 'pad', 'claw', 'sucker']
/** A body climbs walls when its plan says so (plan.info.climbs) and its feet can grip. */
export const climber = plan => !!plan.info?.climbs && plan.contacts.some(c => GRIP.includes(c.kind))

/** Root position and heading from what the host asks for, with acceleration, top speed and turn rate limits. */
function createTravel(m) {
  const st = m.state, inp = m.input, climbs = !!m.surface && climber(m.plan)
  const want = [0, 0, 0]
  return {
    name: 'travel', climbs,
    update(dt) {
      const g = m.gears, v = st.vel, ask = inp.velocity ?? [0, 0, 0], free = !m.plan.grounded || st.airborne > 0.5 || st.submerged > 0.5
      // no faster than this body can go
      const top = (g.max ?? g.run * 1.12) / Math.max(Math.hypot(ask[0], free || climbs ? ask[1] : 0, ask[2]), 1e-9)
      for (let k = 0; k < 3; k++) want[k] = ask[k] * Math.min(1, top)
      if (climbs && !free) return climb(dt)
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
      st.pos[1] = free ? st.pos[1] + v[1] * dt : m.surface ? surfaceAt(m, st.pos, [0, 1, 0], m.plan.size).point[1] : m.sample(st.pos[0], st.pos[2]).height
      st.speed = speed
      st.up = [0, 1, 0]
      const c = Math.cos(st.heading), s = Math.sin(st.heading)
      // velocity and acceleration in the body frame: x left, z forward
      st.local[0] = v[0] * c - v[2] * s; st.local[2] = v[0] * s + v[2] * c; st.local[1] = v[1]
      const al = ax * c - az * s, af = ax * s + az * c
      st.accel[0] += (al - st.accel[0]) * Math.min(1, dt * 8); st.accel[2] += (af - st.accel[2]) * Math.min(1, dt * 8)
      m.pose.root.pos = [st.pos[0], st.pos[1], st.pos[2]]
      m.pose.root.q = qAxis([0, 1, 0], st.heading)
    }
  }
  // On walls and overhangs: move in the plane of the surface; pushing into a wall climbs it.
  function climb(dt) {
    const g = m.gears, v = st.vel, size = m.plan.size
    let up = st.up ?? [0, 1, 0], fwd = qRotate(m.pose.root.q, [0, 0, 1])
    // what the feet stand on, and a wall ahead that the body should turn onto
    const support = m.layer('gait')?.body?.support ?? up
    let aimUp = support
    const lead = Math.hypot(want[0], want[1], want[2]) > 1e-6 ? norm(want) : fwd
    const ahead = m.surface([st.pos[0] + up[0] * size * 0.25, st.pos[1] + up[1] * size * 0.25, st.pos[2] + up[2] * size * 0.25], [-lead[0], -lead[1], -lead[2]])
    if (ahead) {
      const d = Math.hypot(ahead.point[0] - st.pos[0], ahead.point[1] - st.pos[1], ahead.point[2] - st.pos[2])
      const w = clamp(1 - d / (size * 0.9)) * clamp(-dot(ahead.normal, lead) * 2)
      if (w > 0) aimUp = norm(mix(aimUp, ahead.normal, w))
    }
    up = norm(mix(up, aimUp, dt > 0 ? 1 - Math.exp(-dt * 4) : 1))
    // the host's velocity in the surface plane; the part pressing into the surface climbs up it
    const into = -dot(want, up)
    let tv = [want[0] + up[0] * into, want[1] + up[1] * into, want[2] + up[2] * into]
    // on a steep face, pressing in climbs up it and pulling away climbs down it
    const steep = 1 - Math.abs(up[1])
    if (steep > 0.25 && Math.abs(into) > 1e-9) {
      const wallUp = [-up[0] * up[1], 1 - up[1] * up[1], -up[2] * up[1]], wl = Math.hypot(...wallUp)
      if (wl > 1e-4) tv = [tv[0] + wallUp[0] / wl * into * steep, tv[1] + wallUp[1] / wl * into * steep, tv[2] + wallUp[2] / wl * into * steep]
    }
    // accelerate within the plane
    const dv = [tv[0] - v[0], tv[1] - v[1], tv[2] - v[2]], l = Math.hypot(...dv)
    const step = Math.min(l, g.accel * dt + l * (1 - Math.exp(-dt * 4)) * 0.25), k = l > 1e-9 ? step / l : 0
    for (let i = 0; i < 3; i++) v[i] += dv[i] * k
    const n = dot(v, up)
    for (let i = 0; i < 3; i++) v[i] -= up[i] * n
    const speed = Math.hypot(...v)
    // face the way it goes, turning about its own up at its turn rate
    if (speed > g.walk * 0.08) {
      const to = norm(v), side = cross(up, fwd), err = Math.atan2(dot(to, side), dot(to, fwd)), rate = g.turn * (1 + speed / Math.max(g.run, 1e-6)) * 0.5
      const yaw = clamp(err * Math.min(1, dt * 6), -rate * dt, rate * dt)
      fwd = qRotate(qAxis(up, yaw), fwd)
      st.turn += ((dt > 0 ? yaw / dt : 0) - st.turn) * Math.min(1, dt * 10)
    } else st.turn *= 1 - Math.min(1, dt * 10)
    // ride the surface: step along it, then settle on it, trying round a convex edge when it drops away
    const p = [st.pos[0] + v[0] * dt, st.pos[1] + v[1] * dt, st.pos[2] + v[2] * dt]
    const probes = [up, norm([up[0] + fwd[0], up[1] + fwd[1], up[2] + fwd[2]]), fwd]
    let hit = null
    // a probe that lands far away has slipped past an edge onto another face: ignore it
    for (const d of probes) {
      hit = m.surface([p[0] + d[0] * size * 0.3, p[1] + d[1] * size * 0.3, p[2] + d[2] * size * 0.3], d)
      if (hit && Math.hypot(hit.point[0] - p[0], hit.point[1] - p[1], hit.point[2] - p[2]) < size * 0.3) break
      hit = null
    }
    st.pos = hit ? hit.point : p
    st.up = up; st.speed = speed
    const q = frameQ(up, fwd), qi = qInv(q)
    st.heading = Math.atan2(fwd[0], fwd[2])
    const lv = qRotate(qi, v)
    st.local[0] = lv[0]; st.local[1] = lv[1]; st.local[2] = lv[2]
    const la = qRotate(qi, [dv[0] * k / Math.max(dt, 1e-6), dv[1] * k / Math.max(dt, 1e-6), dv[2] * k / Math.max(dt, 1e-6)])
    st.accel[0] += (la[0] - st.accel[0]) * Math.min(1, dt * 8); st.accel[2] += (la[2] - st.accel[2]) * Math.min(1, dt * 8)
    m.pose.root.pos = [st.pos[0], st.pos[1], st.pos[2]]
    m.pose.root.q = q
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
   * surface(point, up) -> { point, normal } or null: the first solid point looking from `point` along -up.
   *   Use it instead of ground for caves, ledges and walls; climbers (plan.info.climbs with gripping feet) walk on it.
   * skip: names of layers to leave out, e.g. ['life'] for a clean locomotion clip.
   * mesh: the built body (buildBody), when the host has it: feet are then planted on their true soles,
   *   claws and pads included, instead of on an estimate from the plan.
   */
  constructor(plan, { ground = () => 0, surface = null, water = null, gravity = 9.81 * (plan.genome?.planet?.gravity ?? 1), seed = plan.genome?.seed ?? 1, pos, heading, skip = [], mesh = null } = {}) {
    Object.assign(this, { plan, ground, surface, water, gravity, mesh })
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
    this.state.pos[1] = plan.grounded ? surfaceAt(this, this.state.pos, [0, 1, 0], plan.size).point[1] : this.state.pos[1]
    this.pose.root.pos = [...this.state.pos]; this.pose.root.q = qAxis([0, 1, 0], this.state.heading)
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
      try { layer = create(this) } catch (e) { console.error(`creaturejs: motion layer ${name} failed to start:`, e) }
      if (layer) { layer.name ??= name; this.layers.push(layer) }
    }
    this.update(0)
  }
  /** Jump `height` metres (default 0.6 hip heights): crouch, launch, tuck, land. Emits 'jump' and 'land'. */
  jump(height) { return this.layer('gait')?.jump(height) ?? false }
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
