// Drag handles on the creature itself. For the selected part the worker measures
// how each gene moves the body; each handle sits where its gene moves the body
// most and slides along that direction, so the bead stays under the finger.

import * as THREE from 'three/webgpu'
import { describeGenes, readGene } from '../src/genome/genome.js'
import { groupOfGene, isSkinGene, groupsOf } from './parts.js'
import { show, commit, flash } from './main.js'

const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion()
const MAX = 4

export class Handles {
  constructor(app) {
    this.app = app
    this.list = []
    this.group = new THREE.Group()
    this.group.renderOrder = 10
    app.stage.scene.add(this.group)
    this.dragging = null
    this.beadGeo = new THREE.SphereGeometry(1, 20, 14)
    this.ringGeo = new THREE.RingGeometry(1.35, 1.75, 32)
    this.beadMat = new THREE.MeshBasicNodeMaterial({ color: 0xf3ead8, depthTest: false, transparent: true })
    this.ringMat = new THREE.MeshBasicNodeMaterial({ color: 0xd7b27c, depthTest: false, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    this.lineMat = new THREE.LineBasicNodeMaterial({ color: 0xd7b27c, depthTest: false, transparent: true, opacity: 0.45 })
    this.tip = document.getElementById('tip')
    this.token = 0
    app.on('select', () => this.refresh())
    app.on('creature', () => { if (!this.dragging) this.refresh() })
    app.on('frame', () => this.place())
  }

  /** Genes of a group that the drag handles and sliders edit. */
  static genesOf(clade, groupId) {
    return describeGenes(clade).filter(d => !isSkinGene(d.id) && groupOfGene(d.id, d.group) === groupId)
  }

  async refresh() {
    const app = this.app, id = app.pick?.selected, c = app.creature
    const token = ++this.token
    if (!id || !c) { this.clear(); return }
    const genes = Handles.genesOf(c.genome.clade, id).filter(d => d.kind === 'number')
    const g = groupsOf(c.plan).find(x => x.id === id)
    if (!g || !genes.length) { this.clear(); return }
    // Parts (eyes, horns) live on chains of other groups; measure there too.
    const chains = new Set(g.chains.map(i => c.plan.chains[i].name))
    for (const p of g.parts) chains.add(c.plan.chains[c.plan.parts[p].chain].name)
    let res
    try { res = await app.builder.send({ type: 'probe', genome: c.genome, genes: genes.map(d => d.id), chains: [...chains], lane: 'probe' }) } catch (e) { console.warn(e); return }
    if (!res || token !== this.token || app.creature !== c) return
    this.build(c, res.probes, genes, res.size)
  }

  clear() {
    for (const h of this.list) this.group.remove(h.obj)
    this.list = []
  }

  build(c, probes, genes, size) {
    this.clear()
    // The side of the body facing the camera, so handles are never behind it.
    const cam = this.app.stage.camera.position.clone(), local = c.worldToLocal(cam)
    const facing = local.x >= 0 ? 1 : -1
    const chosen = []
    const sorted = probes.filter(p => p.places?.length).map(p => ({ ...p, top: p.places[0].mag })).sort((a, b) => b.top - a.top)
    for (const p of sorted) {
      if (chosen.length >= MAX) break
      if (p.top * 0.5 < size * 0.02) continue
      const place = p.places.find(pl => (pl.side === 0 || pl.side === facing) && pl.mag > p.top * 0.55 &&
        chosen.every(o => Math.hypot(o.at[0] - pl.at[0], o.at[1] - pl.at[1], o.at[2] - pl.at[2]) > size * 0.06))
      if (place) chosen.push({ ...place, id: p.id })
    }
    for (const h of chosen) {
      const d = genes.find(x => x.id === h.id)
      const obj = new THREE.Group()
      const bead = new THREE.Mesh(this.beadGeo, this.beadMat), ring = new THREE.Mesh(this.ringGeo, this.ringMat)
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), this.lineMat)
      bead.renderOrder = ring.renderOrder = line.renderOrder = 20
      obj.add(line, bead, ring)
      this.group.add(obj)
      this.list.push({ ...h, def: d, obj, bead, ring, line, world: new THREE.Vector3(), dir: new THREE.Vector3() })
    }
    this.place()
  }

  /** Follow the posed body every frame. */
  place() {
    const c = this.app.creature, cam = this.app.stage.camera
    if (!c || !this.list.length) return
    const bind = c.plan.joints, x = c.genome.genes
    for (const h of this.list) {
      const b = c.bones[h.joint]
      if (!b) continue
      const j = bind[h.joint].pos
      h.world.set(h.at[0] - j[0], h.at[1] - j[1], h.at[2] - j[2]).applyMatrix4(b.matrixWorld)
      b.getWorldQuaternion(q)
      h.dir.set(h.move[0], h.move[1], h.move[2]).applyQuaternion(q).multiplyScalar(c.scale.x)
      const s = h.world.distanceTo(cam.position) * 0.0085 * (h === this.hot || h === this.dragging ? 1.35 : 1)
      h.bead.position.copy(h.world); h.bead.scale.setScalar(s)
      h.ring.position.copy(h.world); h.ring.scale.setScalar(s); h.ring.quaternion.copy(cam.quaternion)
      h.ring.visible = h === this.hot || h === this.dragging
      // The track: where this place would be at gene 0 and at gene 1.
      const g = x[h.id] ?? 0.5, pa = v.copy(h.world).addScaledVector(h.dir, -g), pb = w.copy(h.world).addScaledVector(h.dir, 1 - g)
      const pos = h.line.geometry.attributes.position
      pos.setXYZ(0, pa.x, pa.y, pa.z); pos.setXYZ(1, pb.x, pb.y, pb.z); pos.needsUpdate = true
      h.line.geometry.computeBoundingSphere()
    }
  }

  /** Screen positions and drag directions of the handles, for tests. */
  screen() {
    const r = this.app.stage.renderer.domElement.getBoundingClientRect(), cam = this.app.stage.camera
    return this.list.map(h => {
      const a = h.world.clone().project(cam), b = h.world.clone().add(h.dir.clone().multiplyScalar(0.2)).project(cam)
      const ax = r.left + (a.x + 1) / 2 * r.width, ay = r.top + (1 - a.y) / 2 * r.height, bx = r.left + (b.x + 1) / 2 * r.width, by = r.top + (1 - b.y) / 2 * r.height
      const l = Math.hypot(bx - ax, by - ay) || 1
      return { id: h.id, x: ax, y: ay, dx: (bx - ax) / l, dy: (by - ay) / l }
    })
  }

  _under(e) {
    let best = null, bd = 22 * (matchMedia('(pointer: coarse)').matches ? 1.6 : 1)
    for (const s of this.screen()) {
      const d = Math.hypot(s.x - e.clientX, s.y - e.clientY)
      if (d < bd) { bd = d; best = this.list.find(h => h.id === s.id) }
    }
    return best
  }

  /** Pointer down: start a drag if it is on a handle. */
  grab(e) {
    const h = this._under(e)
    if (!h) return false
    const s = this.screen().find(x => x.id === h.id), r = this.app.stage.renderer.domElement.getBoundingClientRect(), cam = this.app.stage.camera
    // Pixels per unit of gene along the handle's screen direction.
    const a = h.world.clone().project(cam), b = h.world.clone().add(h.dir).project(cam)
    const px = Math.hypot((b.x - a.x) / 2 * r.width, (b.y - a.y) / 2 * r.height)
    this.dragging = h
    this.start = { x: e.clientX, y: e.clientY, gene: this.app.creature.genome.genes[h.id], dx: s.dx, dy: s.dy, px: Math.max(px, 30) }
    this.genome = structuredClone(this.app.genome)
    this.showTip(e, h)
    return true
  }

  drag(e) {
    const h = this.dragging, s = this.start
    if (!h) return
    const along = (e.clientX - s.x) * s.dx + (e.clientY - s.y) * s.dy
    const x = Math.min(1, Math.max(0, s.gene + along / s.px))
    if (Math.abs(x - this.genome.genes[h.id]) < 0.002) { this.showTip(e, h); return }
    this.genome.genes[h.id] = Math.round(x * 10000) / 10000
    this.showTip(e, h)
    show(this.genome, { reason: 'drag' })
  }

  release() {
    const h = this.dragging
    this.dragging = null
    this.tip.hidden = true
    if (!h) return
    const g = this.genome
    commit(g, h.def?.label ?? h.id)
    show(g, { reason: 'edit' }).then(() => this.refresh())
    flash(`${h.def?.label ?? h.id} ${fmt(h.def, g.genes[h.id])}`)
  }

  showTip(e, h) {
    this.tip.hidden = false
    this.tip.innerHTML = `<b>${h.def?.label ?? h.id}</b><i>${fmt(h.def, (this.genome ?? this.app.genome).genes[h.id])}</i>`
    this.tip.style.left = e.clientX + 'px'; this.tip.style.top = e.clientY - 24 + 'px'
  }
}

/** A gene value for people, in the clade's own units. */
export function fmt(def, x) {
  if (!def) return x.toFixed(2)
  if (def.kind === 'choice') return String(readGene(def, x))
  const val = readGene(def, x)
  return def.kind === 'count' ? String(Math.round(val)) : Math.abs(val) >= 10 ? val.toFixed(0) : val.toFixed(2)
}

