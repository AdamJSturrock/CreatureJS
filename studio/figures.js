// Things of known size that stand beside the animal: a coin, a person, a bus,
// a tower. Plain grey maquettes, like the scale models in a museum case.

import * as THREE from 'three/webgpu'
import { SIZES, nearestFigure as nearestSize, compare } from './scale.js'

const grey = () => new THREE.MeshStandardNodeMaterial({ color: 0x8d8a84, roughness: 0.62, metalness: 0 })

function person() {
  const g = new THREE.Group(), m = grey()
  const add = (geo, x, y, z, rz = 0, sx = 1) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.z = rz; o.scale.x = sx; g.add(o) }
  const limb = (r0, r1, l) => { const c = new THREE.CylinderGeometry(r1, r0, l, 10, 1); c.translate(0, -l / 2, 0); return c }
  // Legs, hips, torso, arms, neck, head: 1.75 m.
  add(limb(0.075, 0.05, 0.44), 0.09, 0.9, 0); add(limb(0.052, 0.04, 0.42), 0.09, 0.47, 0)
  add(limb(0.075, 0.05, 0.44), -0.09, 0.9, 0); add(limb(0.052, 0.04, 0.42), -0.09, 0.47, 0)
  add(new THREE.BoxGeometry(0.12, 0.05, 0.25), 0.09, 0.03, 0.05); add(new THREE.BoxGeometry(0.12, 0.05, 0.25), -0.09, 0.03, 0.05)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.36, 6, 14), m); torso.position.set(0, 1.18, 0); torso.scale.set(1.15, 1, 0.68); g.add(torso)
  add(limb(0.05, 0.04, 0.3), 0.23, 1.42, 0, 0.12); add(limb(0.04, 0.032, 0.28), 0.265, 1.12, 0.02, 0.05)
  add(limb(0.05, 0.04, 0.3), -0.23, 1.42, 0, -0.12); add(limb(0.04, 0.032, 0.28), -0.265, 1.12, 0.02, -0.05)
  add(limb(0.045, 0.05, 0.1), 0, 1.6, 0)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), m); head.position.set(0, 1.645, 0.005); head.scale.set(0.86, 1.08, 0.98); g.add(head)
  return g
}

function coin() {
  const g = new THREE.Group(), m = new THREE.MeshStandardNodeMaterial({ color: 0xb09060, roughness: 0.35, metalness: 0.9 })
  // 24 mm coin standing on its edge.
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.0022, 40), m)
  c.rotation.x = Math.PI / 2; c.position.y = 0.012
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.0006, 6, 40), m)
  rim.position.y = 0.012
  g.add(c, rim)
  return g
}

function bus() {
  const g = new THREE.Group(), m = grey(), dark = new THREE.MeshStandardNodeMaterial({ color: 0x2a2b2d, roughness: 0.3, metalness: 0.2 })
  // 12 m single-deck bus.
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.6, 12), m); body.position.y = 1.65; g.add(body)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.9, 11.2), dark); glass.position.set(0, 2.15, 0.2); g.add(glass)
  for (const z of [-4, 3.6]) for (const x of [-1.15, 1.15]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.32, 20), dark); w.rotation.z = Math.PI / 2; w.position.set(x, 0.5, z); g.add(w)
  }
  return g
}

function tower() {
  const g = new THREE.Group(), m = grey()
  // A 120 m tower: tapering shaft, a gallery and a mast.
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 6.5, 96, 24, 1), m); shaft.position.y = 48; g.add(shaft)
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(8, 6, 6, 28), m); pod.position.y = 92; g.add(pod)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.4, 24, 10), m); mast.position.y = 107; g.add(mast)
  return g
}

const MAKERS = { coin, person, bus, tower }
export const FIGURES = SIZES.map(f => ({ ...f, make: MAKERS[f.id] }))

/** The figure nearest in size on a log scale. */
export const nearestFigure = size => FIGURES.find(f => f.id === nearestSize(size).id)
export { compare }

export class Figures {
  constructor(stage) {
    this.stage = stage
    this.group = new THREE.Group()
    this.group.name = 'scale figures'
    stage.scene.add(this.group)
    this.made = new Map()
    this.on = false
  }
  /** The figure for an animal of `size` metres, made on first use. */
  pick(size) {
    const f = nearestFigure(size)
    if (!this.made.has(f.id)) {
      const o = f.make()
      o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })
      this.made.set(f.id, o); this.group.add(o)
    }
    return f
  }
  /** Stand a figure at a place on the ground, turned to face `facing` (radians about Y). */
  place(f, at, facing) {
    this.group.visible = true
    for (const [id, o] of this.made) o.visible = id === f.id
    const o = this.made.get(f.id)
    o.position.set(at.x, this.stage.terrain.height(at.x, at.z), at.z)
    o.rotation.y = facing + (f.id === 'bus' ? Math.PI * 0.3 : -0.35)
  }
}
