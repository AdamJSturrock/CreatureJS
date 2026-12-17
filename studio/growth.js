// The bud a new species grows from: a translucent seed pod with veins and a
// slow inner pulse, sized to the animal that will hatch from it.

import * as THREE from 'three/webgpu'
import { mix, uniform, float, positionLocal, mx_worley_noise_float, mx_noise_float, smoothstep, normalView, positionViewDirection, dot, sin, time } from 'three/tsl'

function budGeometry() {
  const pts = []
  for (let i = 0; i <= 32; i++) {
    const t = i / 32, a = t * Math.PI
    // Egg profile: fuller at the base, a little pointed at the top.
    const r = Math.sin(a) * (0.42 - 0.08 * t) * (1 + 0.05 * Math.sin(a * 3)), y = (1 - Math.cos(a)) * 0.5
    pts.push(new THREE.Vector2(Math.max(r, 1e-4), y))
  }
  const g = new THREE.LatheGeometry(pts, 48)
  return g
}

export class Bud {
  constructor(scene) {
    this.pulse = uniform(0)
    this.tint = uniform(new THREE.Color(0xd9a35f))
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.15 })
    const p = positionLocal.mul(6)
    const veins = smoothstep(0.0, 0.09, mx_worley_noise_float(p.add(mx_noise_float(p.mul(0.7)).mul(0.6))).sub(0.02))
    const rim = float(1).sub(dot(normalView, positionViewDirection).abs()).pow(2.2)
    const base = mix(this.tint.mul(0.18), this.tint.mul(0.42), positionLocal.y)
    m.colorNode = mix(this.tint.mul(0.9), base, veins)
    m.emissiveNode = this.tint.mul(rim.mul(0.9).add(veins.oneMinus().mul(0.35))).mul(this.pulse.mul(0.8).add(sin(time.mul(2.4)).mul(0.15).add(0.35)))
    this.mesh = new THREE.Mesh(budGeometry(), m)
    this.mesh.castShadow = true
    this.mesh.visible = false
    scene.add(this.mesh)
    this.t = 0
    this.state = 'hidden'
  }
  /** Show the bud at a place on the ground, sized for an animal of `size` metres. */
  show(pos, size, color) {
    this.mesh.position.copy(pos)
    this.size = size * 0.3
    if (color) this.tint.value.copy(color)
    this.mesh.visible = true
    this.state = 'rising'
    this.t = 0
  }
  /** Burst open: the animal is ready. */
  open() { if (this.state !== 'hidden') { this.state = 'opening'; this.t = 0 } }
  update(dt) {
    if (this.state === 'hidden') return
    this.t += dt
    const s = this.size
    if (this.state === 'rising') {
      const k = Math.min(1, this.t / 0.45), e = 1 - (1 - k) ** 3
      this.mesh.scale.set(s * e, s * e * (1 + 0.04 * Math.sin(this.t * 5)), s * e)
      this.pulse.value = 0.5 + 0.5 * Math.sin(this.t * 6)
    } else if (this.state === 'opening') {
      const k = Math.min(1, this.t / 0.35)
      this.mesh.scale.set(s * (1 + k * 0.5), s * (1 - k), s * (1 + k * 0.5))
      this.pulse.value = 1 + k
      if (k >= 1) { this.state = 'hidden'; this.mesh.visible = false }
    }
  }
}
