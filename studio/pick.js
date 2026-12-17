// Hover and select parts of the animal as the editor names them (src/editor/anatomy.js): a hind leg
// lights with its mirror, toes and claws with their limb, eyes and horns with the head. Rays are
// tested against the creature's hit capsules and small spheres round each attached part, all in the
// current pose. The chosen part glows softly on the skin itself.
//
// app.pick.selected is a part key ('hind', 'fore', 'mid1', 'neck', 'head', 'tail', 'horns', 'body'...);
// app.emit('select', key) fires when it changes. Painted families (no design) fall back to body groups.

import * as THREE from 'three/webgpu'
import { attribute, uniform, float, mix, normalView, positionViewDirection, dot, sin, time } from 'three/tsl'
import { chainParts, partLabel, jobOf, limbIndex } from '../src/editor/anatomy.js'
import { BY_ID, groupOfRole, groupOfPart } from './parts.js'

const ray = new THREE.Ray(), v3 = new THREE.Vector3(), q = new THREE.Vector3()

/**
 * Hold the animal and the camera still while someone reaches for it: the walk stops (so the
 * heading, and the camera that follows it, stop turning) and the idle drift waits. Several holders
 * (the pointer over the body, a selected part) share one hold; the last to let go restores the walk.
 * @param {object} app
 * @param {string} who
 * @param {boolean} on
 */
export function holdStill(app, who, on) {
  const H = app.holding ??= { who: new Set(), was: false }
  if (on && !H.who.size) H.was = app.still
  if (on) H.who.add(who); else H.who.delete(who)
  if (on) { app.still = true; if (app.stage?.view) app.stage.view.idle = 0 }
  else if (!H.who.size) app.still = H.was
}
// attached parts that are an ornament of their own in the design
const KIND_KEY = { horn: 'horns', antler: 'horns', spine: 'spines', quill: 'spines', plate: 'plates', scute: 'plates', sail: 'sail', glow: 'glow', lure: 'glow' }

export class Picker {
  constructor(app) {
    this.app = app
    this.selected = null
    this.hovered = null
    this.tip = document.getElementById('tip')
    this.raycaster = new THREE.Raycaster()
    this.strength = uniform(1)
    const glow = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const hi = attribute('hi', 'float'), rim = float(1).sub(dot(normalView, positionViewDirection).abs().clamp(0, 1)).pow(1.6)
    const breathe = sin(time.mul(3)).mul(0.12).add(0.88)
    glow.colorNode = mix(uniform(new THREE.Color(0xd7b27c)), uniform(new THREE.Color(0xfff1d6)), rim).mul(hi.mul(rim.mul(0.85).add(0.12)).mul(breathe).mul(this.strength))
    this.material = glow
    app.on('creature', c => this.attach(c))
    if (app.creature) this.attach(app.creature)
  }

  /** The design of the animal on stage, or null for a painted family. */
  get design() { return this.c?.plan.info?.design ?? this.app.genome?.skin?.design ?? null }

  attach(c) {
    this.overlay?.removeFromParent()
    const g = c.mesh.geometry, plan = c.plan
    const info = g.userData.info, part = g.userData.part
    this.c = c
    const d = plan.info?.design ?? c.genome?.skin?.design ?? null
    // a key per chain and per attached part
    this.chainKey = d ? chainParts(plan, d) : plan.chains.map(ch => groupOfRole(ch.role))
    const ornaments = new Set((d?.ornaments ?? []).map(o => o.kind))
    this.partKey = plan.parts.map(p => {
      const own = KIND_KEY[String(p.kind).toLowerCase()]
      if (d && own && ornaments.has(own)) return own
      return d ? this.chainKey[p.chain] : groupOfPart(p.kind, plan.chains[p.chain]?.role)
    })
    this.keys = [...new Set([...this.chainKey, ...this.partKey])]
    if (this.selected && !this.keys.includes(this.selected)) this.selected = null
    // a key index per vertex, for the glow
    if (info && part) {
      const n = part.length, vk = this.vk = new Int16Array(n), ci = this.chainKey.map(k => this.keys.indexOf(k)), pi = this.partKey.map(k => this.keys.indexOf(k))
      for (let v = 0; v < n; v++) vk[v] = part[v] >= 0 ? pi[part[v]] ?? -1 : ci[info[v * 4]] ?? -1
    } else this.vk = null
    if (!g.attributes.hi) g.setAttribute('hi', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1))
    // An overlay that shares geometry and skeleton, drawn only when something is lit.
    const o = this.overlay = new THREE.SkinnedMesh(g, this.material)
    o.bind(c.skeleton, c.mesh.bindMatrix)
    o.bindMode = c.mesh.bindMode
    o.frustumCulled = false
    o.renderOrder = 2
    o.raycast = () => {}
    c.mesh.add(o)
    // A small sphere round each attached part, in bind space, tied to its main joint.
    this.parts = []
    if (part) {
      const pos = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, acc = new Map()
      for (let v = 0; v < part.length; v++) {
        const p = part[v]
        if (p < 0) continue
        let a = acc.get(p)
        if (!a) acc.set(p, a = { n: 0, c: [0, 0, 0], joint: si[v * 4], w: 0, verts: [] })
        a.n++; a.c[0] += pos[v * 3]; a.c[1] += pos[v * 3 + 1]; a.c[2] += pos[v * 3 + 2]
        if (sw[v * 4] > a.w) { a.w = sw[v * 4]; a.joint = si[v * 4] }
        if (a.verts.length < 64 || v % 7 === 0) a.verts.push(v)
      }
      for (const [p, a] of acc) {
        const c0 = a.c.map(x => x / a.n)
        let r = 0
        for (const v of a.verts) r = Math.max(r, Math.hypot(pos[v * 3] - c0[0], pos[v * 3 + 1] - c0[1], pos[v * 3 + 2] - c0[2]))
        this.parts.push({ part: p, kind: plan.parts[p]?.kind ?? '', key: this.partKey[p], joint: a.joint, at: c0, r: Math.max(r * 0.8, plan.size * 0.012) })
      }
    }
    this.paint()
  }

  /** A name for people: 'hind legs', 'neck', 'horns'. */
  label(key) {
    const d = this.design
    if (!key) return ''
    if (!d) return BY_ID[key]?.label ?? key
    const s = partLabel(d, key)
    return s.charAt(0).toUpperCase() + s.slice(1)
  }

  /** The job of a limb part, or null. */
  job(key) {
    const d = this.design, i = d ? limbIndex(d, key) : -1
    return i >= 0 ? jobOf(d.limbs[i]) : null
  }

  /** What is under a pointer: { part, group (the same key), point, t } or null. */
  hit(P) {
    const c = this.c, app = this.app
    if (!c || !P?.ndc || !c.parent || app.hideMain) return null
    this.raycaster.setFromCamera(P.ndc, app.stage.camera)
    ray.copy(this.raycaster.ray)
    let best = null
    const consider = (key, t, point) => { if (key && t > 0 && (!best || t < best.t)) best = { part: key, group: key, t, point } }
    for (const h of c.worldHitVolumes()) {
      const r = h.radius * 1.05, d2 = ray.distanceSqToSegment(h.a, h.b, v3, q)
      if (d2 > r * r) continue
      const t = v3.distanceTo(ray.origin) - Math.sqrt(r * r - d2)
      consider(this.chainKey[h.chain], t, v3.clone())
    }
    c.updateWorldMatrix(true, true)
    const bind = c.plan.joints
    for (const p of this.parts) {
      const b = c.bones[p.joint]
      if (!b) continue
      const j = bind[p.joint].pos
      v3.set(p.at[0] - j[0], p.at[1] - j[1], p.at[2] - j[2]).applyMatrix4(b.matrixWorld)
      const r = p.r * c.scale.x, toC = v3.clone().sub(ray.origin), along = toC.dot(ray.direction)
      const d2 = toC.lengthSq() - along * along
      // Parts sit on the surface; give them a small lead over the body behind them.
      if (d2 <= r * r) consider(p.key, along - Math.sqrt(r * r - d2) - r * 0.6, v3.clone())
    }
    return best
  }

  hover(P) {
    const other = P && this.app.planetTip ? this.app.planetTip(P) : null
    if (this.app.planetTip) {
      document.getElementById('stage').classList.toggle('pointing', !!other)
      this.tip.hidden = !other
      if (other) { this.tip.innerHTML = `<b>${other}</b>`; this.tip.style.left = P.x + 'px'; this.tip.style.top = P.y + 'px' }
      return
    }
    const handles = this.app.handles
    if (handles?.dragging || handles?.hot) return
    const h = P ? this.hit(P) : null, id = h?.part ?? null
    document.getElementById('stage').classList.toggle('pointing', !!id)
    // the pointer on the body holds it still; off it, the walk resumes after a moment
    clearTimeout(this.letGo)
    if (id) holdStill(this.app, 'pointer', true)
    else this.letGo = setTimeout(() => holdStill(this.app, 'pointer', false), 700)
    if (id !== this.hovered) { this.hovered = id; this.paint() }
    if (id && P) {
      const job = this.job(id)
      this.tip.hidden = false
      this.tip.innerHTML = `<b>${this.label(id)}</b>${job ? `<i>${job}</i>` : ''}`
      this.tip.style.left = P.x + 'px'; this.tip.style.top = P.y + 'px'
    } else this.tip.hidden = true
  }

  click() {
    const P = this.app.pointer, h = this.hit(P)
    this.select(h?.part ?? null)
  }

  /** Select a part by key, or null. */
  select(id) {
    if (id && !this.keys?.includes(id)) id = null
    if (id === this.selected) return
    this.selected = id
    this.paint()
    this.app.emit('select', id)
  }

  /** Light the hovered and selected parts on the overlay. */
  paint() {
    if (!this.overlay) return
    const a = this.overlay.geometry.attributes.hi, hi = a.array, vk = this.vk
    const sel = this.keys.indexOf(this.selected), hov = this.keys.indexOf(this.hovered)
    if (vk) for (let v = 0; v < hi.length; v++) hi[v] = vk[v] === sel && sel >= 0 ? 1 : vk[v] === hov && hov >= 0 ? 0.55 : 0
    a.needsUpdate = true
    this.overlay.visible = sel >= 0 || hov >= 0
  }
}
