// Fur without compute shaders, for WebGPURenderer on its WebGL2 backend. The same coat field and
// curve, drawn as instanced tufts: a few tens of thousands of strands chosen once, each standing
// for a lock and shaded as one, ordered so that drawing the first n of them spreads evenly over
// the body. Far away fewer are drawn and each widens; on the outline they stay as fins.

import { InstancedBufferGeometry, InstancedBufferAttribute, Mesh, DataTexture, RGBAFormat, FloatType, Group, Vector3 } from 'three/webgpu'
import { int, float, vec4, uniform, textureLoad, ivec2, attribute, normalize, texture, smoothstep, abs, dot, cameraPosition } from 'three/tsl'
import { strandAt } from './strand.js'
import { bitrev } from './hash.js'
import { ribbonGeometry, ribbonMaterial } from './ribbon.js'
import { coatLod } from './lod.js'

/** Tufts in level-of-detail order: by their bit-reversed rank inside their patch, so any prefix is even. */
export function tuftOrder(coat, count) {
  const share = Math.min(1, count / coat.strands), out = []
  for (const p of coat.patches) {
    const full = 1 << p.bits, n = Math.min(full, Math.ceil(share * full))
    for (let j = 0; j < n; j++) { const l = bitrev(j, p.bits); if (l < p.slots) out.push({ slot: p.slot0 + l, rank: (j + 0.5) / full }) }
  }
  out.sort((a, b) => a.rank - b.rank)
  return out.map(o => o.slot)
}

export class TuftSet {
  constructor(system, coat, plan, key) {
    this.system = system; this.coat = coat; this.plan = plan; this.key = key
    this.joints = plan.joints.length
    this.instances = []
    const o = system.options, spec = coat.spec
    const slots = tuftOrder(coat, o.tufts).filter(s => strandAt(coat, s).length > 0)
    const n = this.count = slots.length, share0 = n / coat.strands
    this.share0 = share0
    const A = Array.from({ length: 7 }, () => new Float32Array(n * 4))
    slots.forEach((slot, i) => {
      const st = strandAt(coat, slot), i4 = i * 4
      A[0].set([...st.root, st.length], i4)
      A[1].set([...st.normal, Math.min(st.width / share0, st.length * 0.3)], i4)
      A[2].set([...st.dir, st.lift], i4)
      A[3].set([...st.color, st.under ? -Math.max(st.ao, 0.02) : Math.max(st.ao, 0.02)], i4)
      A[4].set([...st.clump, st.phase / (Math.PI * 2) * 0.999], i4)
      // the four strongest bones of the twelve the root's triangle blends
      const w = new Map()
      st.skin.tri.forEach((v, q) => { for (let k = 0; k < 4; k++) { const j = coat.skin[v * 8 + k], x = coat.skin[v * 8 + 4 + k] * st.skin.bary[q]; if (x > 0) w.set(j, (w.get(j) ?? 0) + x) } })
      const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1
      A[5].set([0, 1, 2, 3].map(k => top[k]?.[0] ?? 0), i4); A[6].set([0, 1, 2, 3].map(k => (top[k]?.[1] ?? 0) / sum), i4)
    })
    const base = ribbonGeometry(o.points)
    this.geometry = new InstancedBufferGeometry()
    this.geometry.index = base.index
    this.geometry.setAttribute('position', base.attributes.position)
    A.forEach((a, k) => this.geometry.setAttribute('tuft' + k, new InstancedBufferAttribute(a, 4)))
    this.geometry.instanceCount = n
    // bone matrices of every animal, one row each: J * 4 texels of RGBA float
    this.bones = new DataTexture(new Float32Array(o.maxInstances * this.joints * 16), this.joints * 4, o.maxInstances, RGBAFormat, FloatType)
    this.bones.needsUpdate = true
    this.object = new Group()
    this.object.name = 'fur:' + (plan.clade ?? 'coat')
    this.material = this._material()
    this.mesh = this.object
  }

  _material() {
    const { system } = this, Pmax = system.options.points
    const row = uniform(0, 'int').onObjectUpdate(({ object }) => object.userData.furRow ?? 0)
    const sway = uniform(new Vector3()).onObjectUpdate(({ object }) => object.userData.furSway)
    const widen = uniform(1).onObjectUpdate(({ object }) => object.userData.furWiden ?? 1)
    const clumpM = uniform(1).onObjectUpdate(({ object }) => object.userData.furClump ?? 1)
    const pts = uniform(Pmax).onObjectUpdate(({ object }) => object.userData.furPoints ?? Pmax)
    const ws = uniform(1).onObjectUpdate(({ object }) => object.userData.furStrands ?? 1)
    const wf = uniform(0).onObjectUpdate(({ object }) => object.userData.furFins ?? 0)
    const tex = texture(this.bones)
    const at = k => attribute('tuft' + k, 'vec4')
    const fetch = () => {
      const a0 = at(0), a1 = at(1), a2 = at(2), a3 = at(3), a4 = at(4), ji = at(5), jw = at(6)
      let m0 = vec4(0), m1 = vec4(0), m2 = vec4(0), m3 = vec4(0)
      for (const c of ['x', 'y', 'z', 'w']) {
        const b = int(ji[c]).mul(4), w = jw[c]
        m0 = m0.add(textureLoad(tex, ivec2(b, row)).mul(w)); m1 = m1.add(textureLoad(tex, ivec2(b.add(1), row)).mul(w))
        m2 = m2.add(textureLoad(tex, ivec2(b.add(2), row)).mul(w)); m3 = m3.add(textureLoad(tex, ivec2(b.add(3), row)).mul(w))
      }
      const xf = p => m0.xyz.mul(p.x).add(m1.xyz.mul(p.y)).add(m2.xyz.mul(p.z))
      const root = xf(a0.xyz).add(m3.xyz), n = normalize(xf(a1.xyz))
      // far away the tufts thin out inside the outline and stay on it as fins
      const sil = float(1).sub(smoothstep(0.12, 0.45, abs(dot(n, normalize(cameraPosition.sub(root))))))
      const layer = ws.add(float(1).sub(ws).mul(sil).mul(wf))
      return {
        root, L: a0.w, n, width: a1.w.mul(widen).mul(layer), d: normalize(xf(a2.xyz)), lift: a2.w,
        color: a3.xyz, flag: a3.w, clump: xf(a4.xyz), pw: float(pts).add(a4.w), sway, m: clumpM
      }
    }
    return ribbonMaterial({ fetch, spec: this.coat.spec, uniforms: system.uniforms })
  }

  /** One frame: copy bones, choose each animal's tuft count, follow-through. */
  frame(ctx) {
    const { coat } = this, J = this.joints, data = this.bones.image.data
    let threads = 0
    for (const it of this.instances) {
      const c = it.creature
      if (!it.mesh) {
        it.mesh = new Mesh(this.geometry.clone(), this.material)
        // the clone shares every attribute with the coat's geometry; only its instance count differs
        for (const k in this.geometry.attributes) it.mesh.geometry.attributes[k] = this.geometry.attributes[k]
        it.mesh.geometry.index = this.geometry.index
        it.mesh.frustumCulled = false; it.mesh.castShadow = this.system.options.shadows; it.mesh.receiveShadow = true
        this.object.add(it.mesh)
      }
      data.set(c.skeleton.boneMatrices.subarray(0, J * 16), it.index * J * 16)
      const ud = it.mesh.userData
      ud.furRow = it.index; ud.furSway = it.sway
      const sphere = c.mesh.boundingSphere, centre = sphere.center.clone().applyMatrix4(c.mesh.matrixWorld)
      const dist = centre.distanceTo(ctx.cam), lod = coatLod(coat, ctx.K / Math.max(dist, 1e-3), { spacing: this.system.options.spacing, budget: ctx.scale, points: this.system.options.points })
      const share = Math.min(ctx.share ?? lod.share, this.share0) * Math.max(lod.strands, lod.fins * 0.3)
      const n = Math.max(0, Math.min(this.count, Math.round(share * coat.strands)))
      it.mesh.geometry.instanceCount = n
      it.mesh.visible = n > 0 && ctx.frustum.intersectsSphere({ center: centre, radius: sphere.radius * 1.3 })
      ud.furWiden = this.count / Math.max(1, n); ud.furClump = coat.strands / Math.max(1, n); ud.furPoints = lod.points
      ud.furStrands = ctx.share != null ? 1 : lod.strands; ud.furFins = ctx.share != null ? 0 : lod.fins
      if (it.mesh.visible) threads += n
    }
    this.bones.needsUpdate = true
    this.drawn = threads
    return { threads, entries: this.instances.length }
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); this.bones.dispose() }
}

