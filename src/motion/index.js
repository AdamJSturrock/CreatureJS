// Motion ties the layers together. Nothing here is keyframed: feet, spine and
// wings are solved from the plan, the speed and the ground.

import { Pose } from './pose.js'
import { Rng } from '../core/rng.js'

/**
 * Layers run in this order every update. Each module exports create<Name>(motion),
 * which returns { update(dt) } or null when the plan has nothing for it to do.
 */
export const LAYERS = []

export class Motion {
  /**
   * ground(x, z) -> { height, normal } or a number. Default: flat at 0.
   * water(x, z) -> surface height, or null.
   */
  constructor(plan, { ground = () => 0, water = null, gravity = 9.81 * (plan.genome?.planet?.gravity ?? 1), seed = plan.genome?.seed ?? 1 } = {}) {
    Object.assign(this, { plan, ground, water, gravity })
    this.rng = new Rng(seed).fork('motion')
    this.pose = new Pose(plan)
    this.time = 0
    /** What the host asks for. Distances in metres, angles in radians. */
    this.input = { velocity: [0, 0, 0], heading: 0, lookAt: null, alert: 0 }
    /** What the creature is doing. Layers read and write this. */
    this.state = { pos: [0, 0, 0], heading: 0, speed: 0, turn: 0, phase: 0, gait: 'stand', action: null, airborne: 0, submerged: 0, effort: 0 }
    this.events = []
    this.listeners = new Map()
    this.layers = LAYERS.map(make => make(this)).filter(Boolean)
    this.update(0)
  }
  sample(x, z) { const g = this.ground(x, z); return typeof g === 'number' ? { height: g, normal: [0, 1, 0] } : g }
  on(type, fn) { (this.listeners.get(type) ?? this.listeners.set(type, new Set()).get(type)).add(fn); return () => this.listeners.get(type).delete(fn) }
  emit(type, data = {}) { for (const fn of this.listeners.get(type) ?? []) fn({ type, ...data }) }
  update(dt, input) {
    if (input) Object.assign(this.input, input)
    dt = Math.min(dt, 0.1)
    this.time += dt
    this.pose.reset()
    for (const layer of this.layers) layer.update(dt)
    this.pose.fk()
    return this.pose
  }
}
