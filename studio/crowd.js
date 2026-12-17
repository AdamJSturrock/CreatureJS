// Extra living creatures on stage: a brood of children, a mate, a planet's
// line-up. Built in the workers at herd quality, each with its own motion.

import * as THREE from 'three/webgpu'
import { resolveGenome } from '../src/genome/genome.js'
import { assemble, release } from './live.js'

const UP = new THREE.Vector3(0, 1, 0), ray = new THREE.Ray(), v3 = new THREE.Vector3(), q3 = new THREE.Vector3(), rc = new THREE.Raycaster()

export class Crowd {
  constructor(app) {
    this.app = app
    this.items = []
    this.token = 0
  }

  /**
   * Grow a creature and put it on stage.
   * place: { at: Vector3, heading, scale, still, velocity: () => [x, y, z], lookAt: () => Vector3 }
   * @returns {Promise<object|null>} the item, or null when cleared meanwhile
   */
  async add(genome, place = {}, { quality = 'herd', lane } = {}) {
    const token = this.token, app = this.app, g = resolveGenome(genome)
    const item = { genome: g, place, creature: null, ready: false }
    this.items.push(item)
    const res = await app.builder.send({ type: 'build', genome: g, quality, lane: lane ?? 'crowd:' + this.items.length + ':' + g.seed }).catch(e => { console.warn(e); return null })
    if (!res || token !== this.token) return null
    const stage = app.stage
    res.genome = g
    const c = assemble(res, { ground: (x, z) => stage.terrain.sample(x, z), material: app.materialKind })
    // Moving and turning the object makes the creature start its motion afresh there.
    const at = place.at ?? new THREE.Vector3()
    c.position.set(at.x, c.plan.grounded ? stage.terrain.height(at.x, at.z) : at.y, at.z)
    c.quaternion.setFromAxisAngle(UP, place.heading ?? 0)
    c.scale.setScalar(place.scale ?? 1)
    c.update(0)
    stage.scene.add(c)
    item.creature = c
    item.ready = true
    item.born = performance.now()
    return item
  }

  update(dt) {
    const app = this.app, cam = app.stage.camera
    for (const it of this.items) {
      const c = it.creature
      if (!c) continue
      const p = it.place, age = (performance.now() - it.born) / 1000
      // Pop in: a quick ease up to full scale.
      const k = Math.min(1, age / 0.5), s = (p.scale ?? 1) * (1 - (1 - k) ** 3)
      c.scale.setScalar(Math.max(1e-3, s))
      c.update(dt, { velocity: p.velocity?.(c) ?? [0, 0, 0], heading: p.velocity ? null : p.heading, lookAt: p.lookAt?.(c) ?? cam.position })
    }
  }

  /** The item under a pointer, from its hit capsules. */
  hit(P) {
    if (!P?.ndc) return null
    rc.setFromCamera(P.ndc, this.app.stage.camera)
    ray.copy(rc.ray)
    let best = null, bt = Infinity
    for (const it of this.items) {
      if (!it.creature) continue
      for (const h of it.creature.worldHitVolumes()) {
        const r = h.radius * 1.15, d2 = ray.distanceSqToSegment(h.a, h.b, v3, q3)
        if (d2 > r * r) continue
        const t = v3.distanceTo(ray.origin)
        if (t < bt) { bt = t; best = it }
      }
    }
    return best
  }

  /** Centres and radius covering every ready creature, for framing. */
  bounds() {
    const pts = []
    let r = 0
    for (const it of this.items) if (it.creature) {
      const c = it.creature, b = c.plan.bounds, s = c.scale.x
      pts.push(c.position.clone().setY(c.position.y + (b.max[1] - b.min[1]) * 0.5 * s))
      r = Math.max(r, 0.5 * Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) * s)
    }
    return { pts, r }
  }

  clear() {
    this.token++
    for (const it of this.items) if (it.creature) release(it.creature)
    this.items = []
  }
}
