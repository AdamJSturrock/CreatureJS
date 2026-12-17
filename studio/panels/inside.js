// See inside: skeleton, foot targets, joint limits, skin weights, wireframe,
// flesh and pattern fields, detail levels and timings.

import * as THREE from 'three/webgpu'
import { attribute, vec3, float, mix, smoothstep, abs, fwidth, uniform, clamp } from 'three/tsl'
import { el, h2, h3, chips } from '../ui.js'
import { show } from '../main.js'

const VIEWS = [
  { id: 'skin', label: 'Skin' }, { id: 'wire', label: 'Wireframe' }, { id: 'weights', label: 'Weights' },
  { id: 'ao', label: 'Occlusion' }, { id: 'curve', label: 'Curvature' }, { id: 'thick', label: 'Thickness' }, { id: 'pattern', label: 'Pattern field' }
]

function viewMaterial(id, joint) {
  const m = new THREE.MeshBasicNodeMaterial()
  const f = attribute('field', 'vec4')
  if (id === 'ao') m.colorNode = vec3(f.x.pow(1.5))
  else if (id === 'curve') m.colorNode = mix(vec3(0.15, 0.35, 0.9), vec3(0.95, 0.45, 0.15), f.y.mul(0.5).add(0.5))
  else if (id === 'thick') m.colorNode = mix(vec3(0.05, 0.05, 0.08), vec3(1, 0.85, 0.5), f.z)
  else if (id === 'pattern') {
    const p = attribute('pattern', 'float'), w = fwidth(p).max(1e-4)
    const edge = float(1).sub(smoothstep(0, w.mul(1.5), abs(p)))
    m.colorNode = mix(mix(vec3(0.85, 0.6, 0.25), vec3(0.2, 0.45, 0.8), smoothstep(-0.02, 0.02, p)).mul(abs(p).mul(3).clamp(0.25, 1)), vec3(1), edge)
  } else if (id === 'weights') {
    // Heat of the joint under the pointer's part: from blue (none) to warm (all).
    const si = attribute('skinIndex', 'vec4'), sw = attribute('skinWeight', 'vec4'), j = joint
    const w = sw.x.mul(si.x.equal(j).select(1, 0)).add(sw.y.mul(si.y.equal(j).select(1, 0))).add(sw.z.mul(si.z.equal(j).select(1, 0))).add(sw.w.mul(si.w.equal(j).select(1, 0)))
    m.colorNode = mix(vec3(0.06, 0.09, 0.2), mix(vec3(0.95, 0.3, 0.1), vec3(1, 0.95, 0.6), w.pow(2)), clamp(w.mul(1.4), 0, 1))
  }
  return m
}

export function open(app, root) {
  const helpers = new THREE.Group()
  app.stage.scene.add(helpers)
  const joint = uniform(0)
  let view = 'skin', skeleton = null, feet = [], limits = null, saved = null, raf = 0
  const stats = el('pre', { style: { font: '11px/1.5 ui-monospace, Menlo, monospace', color: 'var(--mute)', margin: '6px 0 0', whiteSpace: 'pre-wrap' } })
  const toggles = { skeleton: false, feet: false, limits: false }

  const restore = () => {
    const c = app.creature
    if (saved && c) c.mesh.material = saved
    saved = null
  }
  const apply = () => {
    const c = app.creature
    if (!c) return
    restore()
    if (view === 'wire') {
      saved = c.mesh.material
      const wire = new THREE.MeshBasicNodeMaterial({ color: 0xd7b27c, wireframe: true, transparent: true, opacity: 0.55 })
      c.mesh.material = saved.map(() => wire)
    } else if (view !== 'skin') {
      saved = c.mesh.material
      const m = viewMaterial(view, joint)
      c.mesh.material = saved.map(() => m)
    }
    helpers.clear()
    skeleton = toggles.skeleton ? new THREE.SkeletonHelper(c.mesh) : null
    if (skeleton) { skeleton.material.depthTest = false; skeleton.material.transparent = true; skeleton.renderOrder = 30; helpers.add(skeleton) }
    feet = []
    if (toggles.feet) for (const f of c.plan.contacts) {
      const r = Math.max(f.radius * 2.2, c.genome.size * 0.025)
      const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.75, r, 28), new THREE.MeshBasicNodeMaterial({ color: 0x7fe0c8, depthTest: false, transparent: true, opacity: 0.8, side: THREE.DoubleSide }))
      ring.rotation.x = -Math.PI / 2; ring.renderOrder = 30
      helpers.add(ring); feet.push({ ring, joint: f.joint })
    }
    limits = null
    if (toggles.limits) {
      // A bead on every joint that carries a limit.
      limits = { joints: c.plan.joints.filter(j => j.limit).map(j => j.id), mesh: null }
      const g = new THREE.SphereGeometry(1, 8, 6)
      const m = new THREE.MeshBasicNodeMaterial({ color: 0xff8f5a, depthTest: false, transparent: true, opacity: 0.85 })
      limits.mesh = new THREE.InstancedMesh(g, m, Math.max(1, limits.joints.length))
      limits.mesh.renderOrder = 30; limits.mesh.frustumCulled = false
      helpers.add(limits.mesh)
    }
  }
  const tick = () => {
    raf = requestAnimationFrame(tick)
    const c = app.creature
    if (!c) return
    for (const f of feet) {
      const b = c.bones[f.joint]
      if (!b) continue
      const p = b.getWorldPosition(new THREE.Vector3())
      f.ring.position.set(p.x, app.stage.terrain.height(p.x, p.z) + c.genome.size * 0.003, p.z)
    }
    if (limits?.mesh) {
      const m4 = new THREE.Matrix4(), s = c.genome.size * 0.012 * c.scale.x
      limits.joints.forEach((j, i) => { const p = c.bones[j]?.getWorldPosition(new THREE.Vector3()); if (p) limits.mesh.setMatrixAt(i, m4.compose(p, new THREE.Quaternion(), new THREE.Vector3(s, s, s))) })
      limits.mesh.instanceMatrix.needsUpdate = true
    }
    if (view === 'weights' && app.pick?.c) {
      // The joint nearest the pointer's hit, so weights follow the hand.
      const h = app.pick.hit(app.pointer)
      if (h) {
        let best = 0, bd = Infinity
        c.bones.forEach((b, i) => { const d = b.getWorldPosition(new THREE.Vector3()).distanceToSquared(h.point); if (d < bd) { bd = d; best = i } })
        joint.value = best
      }
    }
    const b = app.stats.build, info = app.stage.renderer.info.render
    stats.textContent = [
      `${app.stage.backend} · ${Math.round(app.stats.fps)} fps · ${info.drawCalls ?? info.calls ?? 0} draws`,
      `${(b.triangles ?? 0).toLocaleString('en')} triangles at ${b.quality}`,
      `${c.plan.joints.length} joints · ${c.plan.chains.length} chains · ${c.plan.parts.length} parts`,
      b.ms ? `grow ${b.ms.grow.toFixed(1)} ms · mesh ${b.ms.mesh.toFixed(0)} ms · paint ${b.ms.paint.toFixed(0)} ms` : '',
      `motion ${(app.stats.motionMs ?? 0).toFixed(2)} ms a frame · gait ${c.motion.state.gait}`
    ].filter(Boolean).join('\n')
  }
  const box = el('div')
  const render = () => {
    box.replaceChildren(
      h3('Surface'), chips(VIEWS, view, id => { view = id; apply() }),
      h3('Rig'), chips([{ id: 'skeleton', label: 'Skeleton' }, { id: 'feet', label: 'Foot targets' }, { id: 'limits', label: 'Limited joints' }].map(t => ({ ...t, label: t.label })), null, id => { toggles[id] = !toggles[id]; apply(); render() }),
      h3('Detail'), chips(['hero', 'game', 'herd', 'far'].map(q => ({ id: q, label: q[0].toUpperCase() + q.slice(1) })), app.quality, q => { app.quality = q; show(app.genome, { reason: 'edit', quality: q }) }),
      h3('Timings'), stats)
    for (const b of box.querySelectorAll('.chips')[1].children) b.classList.toggle('on', toggles[{ Skeleton: 'skeleton', 'Foot targets': 'feet', 'Limited joints': 'limits' }[b.textContent]])
  }
  render()
  root.append(h2('Inside'), box)
  apply()
  tick()
  const off = app.on('creature', () => { saved = null; apply() })
  return { close: () => { cancelAnimationFrame(raf); off(); restore(); helpers.removeFromParent(); app.quality = 'game' } }
}
