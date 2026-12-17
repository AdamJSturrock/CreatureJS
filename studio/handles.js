// Hands on the living animal. Select a part and beads appear on it; pull a bead and the design
// changes through the editor's commands (src/editor/ops.js), so the body stays able to live while it
// moves. Each bead knows two or three directions: the first few pixels of a drag choose one.
//
//   a foot     down: longer legs.  up on a hind foot: shorter legs.  up on a front or middle foot:
//              it holds the ground, then lifts off and becomes a hand.  along the body: slides a middle pair
//   a knee     forward and back: bend the legs
//   a hand     out: longer reach.  down to the floor: it resists, then plants and becomes a foot
//   any limb   across: thicker or slimmer.   neck, head, tail: along to lengthen, across to bend or widen
//   the rump   along the spine: add or remove segments, one at a time.  the back: up and down, deeper body
//   horns      out: bigger.  across: twist.  up: curve
//   two fingers on a selected part pinch it thicker or slimmer
//
// While pulling the animal rebuilds at herd quality in the worker; on release at game quality, and
// the step joins the history. A badge on a selected limb shows its job and changes it, a pin keeps a
// part for the next roll (Space), and a shelf offers parts grown in this animal's own style.

import * as THREE from 'three/webgpu'
import { apply, labelOf, shelf, dropCommand, jobOf, limbIndex, limbKeys, JOBS, chainParts, partLabel, explain, remedy } from '../src/editor/index.js'
import { wildGenome } from '../src/wild/design.js'
import { show, commit, flash } from './main.js'
import { holdStill } from './pick.js'

const designOf = g => g?.skin?.design ?? null
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion()
const UP = [0, 1, 0], DOWN = [0, -1, 0], FWD = [0, 0, 1], BACK = [0, 0, -1]
const JOB_LIST = ['leg', 'arm', 'wing', 'flipper', 'tentacle']
const RESIST = 40   // pixels a planted foot holds before it gives

export class Handles {
  constructor(app) {
    this.app = app
    this.list = []
    this.group = new THREE.Group()
    this.group.renderOrder = 10
    app.stage.scene.add(this.group)
    this.dragging = null
    this.hot = null
    this.beadGeo = new THREE.SphereGeometry(1, 20, 14)
    this.ringGeo = new THREE.RingGeometry(1.35, 1.75, 32)
    this.beadMat = new THREE.MeshBasicNodeMaterial({ color: 0xf3ead8, depthTest: false, transparent: true })
    this.beadHot = new THREE.MeshBasicNodeMaterial({ color: 0xffd79a, depthTest: false, transparent: true })
    this.ringMat = new THREE.MeshBasicNodeMaterial({ color: 0xd7b27c, depthTest: false, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    this.lineMat = new THREE.LineBasicNodeMaterial({ color: 0xd7b27c, depthTest: false, transparent: true, opacity: 0.5 })
    this.tip = document.getElementById('tip')
    this.ui = new Overlay(this)
    app.editor = this
    app.on('select', () => this.refresh())
    app.on('creature', () => { if (!this.dragging) { this.check(); this.refresh() } })
    app.on('frame', () => this.place())
    this.listen()
    this.watchEdits()
  }

  // --- the editor API other tools use ------------------------------------------

  /** The design of the animal on stage, or null for a painted family. */
  get design() { return designOf(this.app.genome) ?? this.app.creature?.plan.info?.design ?? null }

  /**
   * Run an editor command on the animal on stage, record it and show it.
   * @param {object} cmd  see src/editor/ops.js COMMANDS
   * @param {object} [o]  { quiet: no flash }
   */
  run(cmd, o = {}) {
    const d = this.design
    if (!d) { flash('Only wild animals can be edited part by part.'); return null }
    const r = apply(d, cmd)
    if (r.error) { flash(r.error, 3600); return r }
    if (!r.changed) return r
    const g = this.genomeOf(r.design)
    this.lastCmd = cmd
    commit(g, labelOf(cmd, d))
    show(g, { reason: 'edit' })
    if (r.part && this.app.pick?.selected === cmd.part && r.part !== cmd.part) this.app.pick.selected = r.part
    if (!o.quiet) flash(r.notes[0] ?? labelOf(cmd, d), 3000)
    return r
  }

  // Every edit, from a bead, the bar or the Edit panel, is checked once its body has grown: if nothing
  // visible changed, say why in one line and what would work instead.
  watchEdits() {
    this.app.on('genome', ({ genome, reason }) => {
      const c = this.app.creature, next = genome?.skin?.design
      if (reason !== 'edit' || !c || !next) { if (reason !== 'drag') this.watching = null; return }
      const prev = c.plan.info?.design
      if (shapeKey(prev) === shapeKey(next)) { this.watching = null; this.lastCmd = null; return }
      // an edit from the Edit panel comes without its command: an ornament it added is read from the design
      const added = (next.ornaments ?? []).find(o => !(prev?.ornaments ?? []).some(p => p.kind === o.kind))
      const cmd = this.lastCmd ?? (added ? { op: 'addOrnament', kind: added.kind } : {})
      // a retry to make room compares with the body before the first try
      const first = this.tries ? this.firstPlan : c.plan
      this.watching = JSON.stringify(prev) === JSON.stringify(next) ? null : { plan: first, next: JSON.stringify(next), cmd, tries: this.tries ?? 0 }
      this.firstPlan = first
      this.lastCmd = null; this.tries = 0
    })
  }

  check() {
    const w = this.watching, c = this.app.creature
    if (!w || !c || JSON.stringify(c.plan.info?.design) !== w.next) return
    this.watching = null
    const d = c.plan.info.design, why = explain(d, w.plan, c.plan, w.cmd)
    this.stuck = why && d.modules?.some(u => u.slot === 'whole') ? 'whole' : null
    if (!why) return
    // an edit with no room on the body: take off the heaviest dressing module and grow again, at
    // most three times, saying so
    const fix = remedy(d, c.plan), tries = w.tries ?? 0
    if (fix && tries < 3) {
      const r = apply(d, { op: 'swapModule', slot: fix.slot, id: null })
      if (!r.error) {
        const g = this.genomeOf(r.design)
        this.lastCmd = w.cmd; this.tries = tries + 1
        commit(g, labelOf(w.cmd, d))
        show(g, { reason: 'edit' })
        flash(`Took off the ${fix.id.replace(/-/g, ' ')} to make room${w.cmd.kind ? ` for the ${w.cmd.kind}` : ''}.`, 4000)
        return
      }
    }
    flash(why, 5000)
  }

  genomeOf(d) {
    const g = this.app.genome
    return wildGenome(d, { name: g.name, age: g.age, sex: g.sex, axes: g.axes, genes: g.genes, temper: g.temper })
  }

  // --- beads -------------------------------------------------------------------

  refresh() {
    this.clear()
    const c = this.app.creature, d = this.design, key = this.app.pick?.selected
    this.ui.sync(key)
    this.hold(!!(c && d && key))
    if (!c || !d || !key) return
    const defs = beadsFor(c.plan, d, key, this.app.stage.camera, c)
    for (const def of defs) {
      const obj = new THREE.Group()
      const bead = new THREE.Mesh(this.beadGeo, this.beadMat), ring = new THREE.Mesh(this.ringGeo, this.ringMat)
      const lines = def.axes.map(() => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), this.lineMat); l.renderOrder = 20; return l })
      bead.renderOrder = ring.renderOrder = 21
      obj.add(bead, ring, ...lines)
      this.group.add(obj)
      this.list.push({ ...def, obj, bead, ring, lines, world: new THREE.Vector3(), dirs: def.axes.map(() => new THREE.Vector3()), shift: new THREE.Vector3() })
    }
    this.place()
  }

  // The animal stands still while a part is held in the hand, so a knee stays where you reach for it.
  hold(on) { holdStill(this.app, 'selection', on) }

  clear() {
    for (const h of this.list) { this.group.remove(h.obj); for (const l of h.lines) l.geometry.dispose() }
    this.list = []
  }

  /** Follow the posed body every frame. */
  place() {
    this.ui.place()
    // a held animal stays held, even when a tool panel opens and resets the walk
    if (this.app.holding?.who.size) { this.app.still = true; if (this.app.stage?.view) this.app.stage.view.idle = 0 }
    const c = this.app.creature, cam = this.app.stage.camera
    if (!c || !this.list.length) return
    const bind = c.plan.joints, s = c.scale.x
    c.updateWorldMatrix(true, true)
    for (const h of this.list) {
      const b = c.bones[h.joint]
      if (!b) continue
      const j = bind[h.joint].pos
      h.world.set(h.at[0] - j[0], h.at[1] - j[1], h.at[2] - j[2]).applyMatrix4(b.matrixWorld)
      c.getWorldQuaternion(q)
      h.axes.forEach((a, i) => h.dirs[i].set(a.dir[0], a.dir[1], a.dir[2]).applyQuaternion(q))
      const at = v.copy(h === this.dragging ? h.from : h.world).add(h.shift)
      const size = at.distanceTo(cam.position) * 0.0085 * (h === this.hot || h === this.dragging ? 1.4 : 1)
      h.bead.position.copy(at); h.bead.scale.setScalar(size)
      h.bead.material = h === this.hot || h === this.dragging ? this.beadHot : this.beadMat
      h.ring.position.copy(at); h.ring.scale.setScalar(size); h.ring.quaternion.copy(cam.quaternion)
      h.ring.visible = h === this.hot || h === this.dragging
      const reach = c.plan.bodyLength * s * 0.22
      h.lines.forEach((l, i) => {
        const shown = h === this.hot || (h === this.dragging && (this.axis == null || this.axis === i))
        l.visible = shown
        if (!shown) return
        const p = l.geometry.attributes.position, a = w.copy(at).addScaledVector(h.dirs[i], -reach * (h.axes[i].both ? 1 : 0)), e = v.copy(at).addScaledVector(h.dirs[i], reach)
        p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, e.x, e.y, e.z); p.needsUpdate = true
        l.geometry.computeBoundingSphere()
      })
    }
  }

  // Screen position of a bead, and pixels per metre along each of its axes.
  screen(h) {
    const r = this.app.stage.renderer.domElement.getBoundingClientRect(), cam = this.app.stage.camera
    const at = v.copy(h === this.dragging ? h.from : h.world).add(h.shift), a = at.clone().project(cam)
    const x = r.left + (a.x + 1) / 2 * r.width, y = r.top + (1 - a.y) / 2 * r.height
    const axes = h.dirs.map(d => {
      const b = at.clone().addScaledVector(d, 0.1).project(cam)
      const dx = (b.x - a.x) / 2 * r.width / 0.1, dy = -(b.y - a.y) / 2 * r.height / 0.1, l = Math.hypot(dx, dy) || 1
      return { dx: dx / l, dy: dy / l, pxPerM: l }
    })
    return { x, y, axes, z: a.z }
  }

  /** Handles under the pointer, for tests: [{ id, x, y }] */
  positions() { return this.list.map(h => { const s = this.screen(h); return { id: h.id, x: s.x, y: s.y, axes: s.axes.map((a, i) => ({ dx: a.dx, dy: a.dy, name: h.axes[i].name })) } }) }

  _under(e) {
    let best = null, bd = 22 * (matchMedia('(pointer: coarse)').matches ? 1.7 : 1)
    for (const h of this.list) {
      const s = this.screen(h), d = Math.hypot(s.x - e.clientX, s.y - e.clientY)
      if (s.z < 1 && d < bd) { bd = d; best = h }
    }
    return best
  }

  /** Pointer down: start a drag if it is on a bead. */
  grab(e) {
    const h = this._under(e)
    if (!h) return false
    const c = this.app.creature
    h.from = h.world.clone()
    this.dragging = h
    this.axis = null
    this.moved = 0
    this.start = { x: e.clientX, y: e.clientY, design: this.design, metres: c.plan.bodyLength * c.scale.x, screen: this.screen(h) }
    this.last = null
    this.showTip(e, h, h.hint)
    return true
  }

  drag(e) {
    const h = this.dragging, s = this.start
    if (!h) return
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    if (this.axis == null) {
      if (Math.hypot(dx, dy) < 6) return
      // the direction the finger first moves picks the axis
      let best = 0, bd = -1
      s.screen.axes.forEach((a, i) => { const along = Math.abs(dx * a.dx + dy * a.dy); if (along > bd) { bd = along; best = i } })
      this.axis = best
    }
    const ax = h.axes[this.axis], sa = s.screen.axes[this.axis]
    let px = dx * sa.dx + dy * sa.dy
    if (!ax.both) px = Math.max(px, 0)
    // a: trunk lengths along the axis, for things that follow the finger; px for things that do not
    const a = px / sa.pxPerM / s.metres
    const out = ax.make(a, px)
    const cmd = out?.cmd, r = cmd ? apply(s.design, cmd) : null
    const key = r && !r.error && r.changed ? JSON.stringify(r.design) : null
    // Past a limit the design stops changing: the bead stops too, stretching a little, as a body resists
    if (key && key !== this.last?.key) this.moved = a
    const stuck = !out?.held && cmd && (!key || key === this.last?.key) && Math.abs(a) > Math.abs(this.moved ?? 0) ? a - (this.moved ?? 0) : 0
    const held = out?.held ?? stuck
    h.shift.copy(h.dirs[this.axis]).multiplyScalar((a - held * 0.8) * s.metres)
    if (!cmd) { this.showTip(e, h, out?.say ?? ax.say); return }
    this.showTip(e, h, r.error ? r.error : stuck ? `${labelOf(cmd, s.design)} · as far as it goes` : `${labelOf(cmd, s.design)}${out.say ? ' · ' + out.say : ''}`)
    if (!key || key === this.last?.key) return
    this.last = { key, design: r.design, cmd, notes: r.notes, part: r.part }
    show(this.genomeOf(r.design), { reason: 'drag' })
  }

  release() {
    const h = this.dragging, last = this.last
    this.dragging = null
    this.axis = null
    this.tip.hidden = true
    if (h) h.shift.set(0, 0, 0)
    if (!h || !last) { this.place(); return }
    const g = this.genomeOf(last.design)
    this.lastCmd = last.cmd
    commit(g, labelOf(last.cmd, this.start.design))
    if (last.part && this.app.pick) this.app.pick.selected = last.part
    // a limb that gave way (lifted off the ground, or planted) startles the animal
    show(g, { reason: 'edit' }).then(ok => { this.refresh(); if (ok && last.cmd.op === 'setJob') this.app.creature?.play('startle').catch(() => {}) })
    flash(last.notes[0] ?? labelOf(last.cmd, this.start.design), 3000)
  }

  showTip(e, h, text) {
    this.tip.hidden = false
    this.tip.innerHTML = `<b>${h.label}</b><i></i>`
    this.tip.querySelector('i').textContent = text ?? ''
    this.tip.style.left = e.clientX + 'px'; this.tip.style.top = e.clientY - 28 + 'px'
  }

  // --- keys, hover and pinch ----------------------------------------------------

  listen() {
    const app = this.app
    const el = app.stage.renderer.domElement, touches = new Map()
    let pinch = null
    el.addEventListener('pointermove', e => {
      if (this.dragging || touches.size) return
      const h = this._under(e)
      if (h !== this.hot) {
        this.hot = h
        if (h) { app.pick?.hover(null); this.showTip(e, h, h.hint) } else this.tip.hidden = true
        this.place()
      } else if (h) this.showTip(e, h, h.hint)
    })
    // two fingers on a selected part pinch it thicker or slimmer, instead of zooming
    el.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return
      touches.set(e.pointerId, [e.clientX, e.clientY])
      const key = app.pick?.selected
      if (touches.size === 2 && key && this.design) {
        const [a, b] = [...touches.values()]
        pinch = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]), design: this.design, key, last: null }
        e.stopImmediatePropagation()
      }
    }, true)
    el.addEventListener('pointermove', e => {
      if (!touches.has(e.pointerId)) return
      touches.set(e.pointerId, [e.clientX, e.clientY])
      if (!pinch || touches.size !== 2) return
      e.stopImmediatePropagation()
      const [a, b] = [...touches.values()], by = Math.max(0.5, Math.min(2, Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d0))
      const r = apply(pinch.design, { op: 'setThickness', part: pinch.key, by })
      if (!r.error && r.changed) { pinch.last = r; show(this.genomeOf(r.design), { reason: 'drag' }) }
    }, true)
    const end = e => {
      touches.delete(e.pointerId)
      if (!pinch || touches.size) return
      const r = pinch.last
      if (r) { const g = this.genomeOf(r.design); commit(g, labelOf({ op: 'setThickness', part: pinch.key, by: 1.1 }, pinch.design)); show(g, { reason: 'edit' }) }
      pinch = null
    }
    el.addEventListener('pointerup', end, true)
    el.addEventListener('pointercancel', end, true)
  }
}

// --- which beads a part has ------------------------------------------------------

// Beads for one part: [{ id, label, hint, joint, at (bind position), axes: [{ name, dir, both, make(a, design) }] }].
// make() turns a pull of `a` body lengths along the axis into { cmd, held, say }: held is how far the
// body resists (the bead lags the finger by that much), say a word for the tip.
function beadsFor(plan, d, key, cam, c) {
  const keys = chainParts(plan, d), mine = plan.chains.filter((ch, i) => keys[i] === key)
  if (!mine.length) return []
  const J = i => plan.joints[i].pos
  // the main chain of the part: rooted outside it, on the side nearer the camera
  const camLocal = c.worldToLocal(cam.position.clone()), side = camLocal.x >= 0 ? 1 : -1
  const roots = mine.filter(ch => !mine.some(o => o.id === ch.parent))
  const main = roots.find(ch => ch.side === side) ?? roots.find(ch => ch.side === 0) ?? roots[0]
  const n = main.joints.length, tip = main.joints[n - 1], mid = main.joints[Math.floor(n / 2)], base = main.joints[0]
  const along = norm3(sub3(J(tip), J(base))), out = []
  const label = cap(partLabel(d, key))
  const i = limbIndex(d, key), l = i >= 0 ? d.limbs[i] : null
  const s = main.side || side
  const across = [s, 0, 0]
  const thick = (k = 1) => ({ name: 'thickness', dir: across, both: true, make: (a, px) => ({ cmd: { op: 'setThickness', part: key, by: Math.exp(px / 160 * k) } }) })
  if (d.plan === 'upright' && ['legs', 'arms', 'arms2'].includes(key)) {
    const leg = key === 'legs'
    return [
      { id: key + ':end', label, joint: tip, at: J(tip), hint: leg ? 'Pull down for longer legs' : 'Pull out for longer arms', axes: [
        { name: 'length', dir: leg ? DOWN : along, both: true, make: a => ({ cmd: { op: 'setLength', part: key, by: Math.exp(a * 0.6) } }) }
      ] },
      { id: key + ':mid', label, joint: mid, at: J(mid), hint: leg ? 'Forward to lean; across to thicken' : 'Across to thicken', axes: [
        ...(leg ? [{ name: 'lean', dir: FWD, both: true, make: (a, px) => ({ cmd: { op: 'bendJoint', part: 'body', by: px / 600 } }) }] : []),
        thick(0.7)
      ] }
    ]
  }
  if (l || ['arms', 'tentacles', 'fins'].includes(key)) {
    const job = l ? jobOf(l) : 'tentacle'
    if (job === 'leg') {
      const named = typeof l.at !== 'number'
      out.push({
        id: key + ':foot', label, joint: tip, at: J(tip), hint: l.at === 'hind' ? 'Pull down for longer legs, up for shorter' : 'Pull down for longer legs; lift to make hands',
        axes: [
          { name: 'height', dir: DOWN, both: true, make: (a, px) => {
            if (a >= 0 || l.at === 'hind') return { cmd: { op: 'setLength', part: key, value: d.legLength + a * 0.35 } }
            // a planted foot holds the ground, then gives: the pair lifts and becomes hands
            if (-px < RESIST) return { held: a, say: 'the foot holds the ground' }
            return { cmd: { op: 'setJob', part: key, job: 'arm' }, say: 'lifted' }
          } },
          { name: 'slide', dir: FWD, both: true, make: a => named ? { held: a, say: l.at === 'hind' ? 'the hind legs sit at the hips' : 'the front legs sit at the shoulders' } : { cmd: { op: 'moveLimb', part: key, at: l.at + a * 0.9 } } }
        ]
      })
      out.push({ id: key + ':knee', label, joint: mid, at: J(mid), hint: 'Pull forward or back to bend; across to thicken', axes: [
        { name: 'bend', dir: l.at === 'fore' ? BACK : FWD, both: true, make: (a, px) => ({ cmd: { op: 'bendJoint', part: key, by: px / 220 } }) },
        thick()
      ] })
    } else {
      const ground = J(tip)[1]
      out.push({ id: key + ':hand', label, joint: tip, at: J(tip), hint: job === 'arm' ? 'Pull out for a longer reach; down to the floor to stand on it' : 'Pull out for a longer reach',
        axes: [
          { name: 'reach', dir: along, both: true, make: a => ['arms', 'tentacles', 'fins'].includes(key) ? { cmd: { op: 'setLength', part: key, by: Math.exp(a * 0.8) } } : { cmd: { op: 'setLength', part: key, value: (l.reach ?? 0.8) + a * 0.5 } } },
          ...(l && l.at !== 'arms' && ['arm', 'wing', 'tentacle', 'flipper'].includes(job) ? [{ name: 'plant', dir: DOWN, make: (a, px) => {
            // reach the floor, push past it a little, and the hand becomes a foot
            const toFloor = ground / plan.bodyLength, past = px - toFloor * px / Math.max(a, 1e-6)
            if (a < toFloor) return { say: 'down to the floor to walk on it' }
            if (past < RESIST * 0.75) return { held: a - toFloor, say: 'touching the ground' }
            return { cmd: { op: 'setJob', part: key, job: 'leg' }, say: 'planted' }
          } }] : [])
        ] })
      out.push({ id: key + ':mid', label, joint: mid, at: J(mid), hint: 'Across to thicken', axes: [thick()] })
    }
    return out
  }
  if (key === 'neck') return [{ id: 'neck', label, joint: tip, at: J(tip), hint: 'Along to lengthen; up or down to curve', axes: [
    { name: 'length', dir: along, both: true, make: a => ({ cmd: d.neck ? { op: 'setLength', part: 'neck', value: d.neck.length + a * 0.3 } : { op: 'setLength', part: 'neck', by: Math.exp(a) } }) },
    { name: 'curve', dir: UP, both: true, make: (a, px) => ({ cmd: { op: 'bendJoint', part: 'neck', by: px / 200 } }) },
    thick()
  ] }]
  if (key === 'head') return [{ id: 'head', label, joint: tip, at: J(tip), hint: 'Along for a longer head; across for a broader one', axes: [
    { name: 'length', dir: along, both: true, make: a => ({ cmd: { op: 'setLength', part: 'head', value: d.head.length + a * 0.15 } }) },
    thick(0.7)
  ] }]
  if (key === 'tail') return [{ id: 'tail', label, joint: tip, at: J(tip), hint: 'Along to lengthen; up or down to curl', axes: [
    { name: 'length', dir: along, both: true, make: a => ({ cmd: { op: 'setLength', part: 'tail', by: Math.exp(a * 0.4) } }) },
    { name: 'lift', dir: UP, both: true, make: (a, px) => ({ cmd: { op: 'bendJoint', part: 'tail', axis: 'lift', by: px / 100 } }) },
    thick()
  ] }]
  if (key === 'body') {
    const sp = plan.chains.find(ch => ch.role === 'spine') ?? main, m = sp.joints[Math.floor(sp.joints.length / 2)], r = sp.radiusAt(0.5) * sp.heightAt(0.5)
    const top = add3(J(m), [0, r, 0])
    return [
      { id: 'body:rump', label, joint: sp.joints[0], at: J(sp.joints[0]), hint: 'Along the spine to add or take away segments', axes: [
        { name: 'segments', dir: BACK, both: true, make: (a, px) => { const k = Math.round(px / 45); return k ? { cmd: { op: 'addSegment', part: 'body', count: k }, held: a * (px - k * 45) / (px || 1) } : { held: a, say: 'pull further for a segment' } } }
      ] },
      { id: 'body:back', label, joint: m, at: top, hint: 'Up and down for a deeper or slimmer body; forward to arch', axes: [
        { name: 'depth', dir: UP, both: true, make: (a, px) => ({ cmd: { op: 'setThickness', part: 'body', by: Math.exp(px / 200) } }) },
        { name: 'arch', dir: FWD, both: true, make: (a, px) => ({ cmd: { op: 'bendJoint', part: 'body', by: px / 1500 } }) }
      ] }
    ]
  }
  if (key === 'horns') {
    const hp = plan.parts.findIndex(p => /horn|antler/.test(p.kind) && (plan.chains[p.chain]?.side ?? 0) * s >= 0)
    const p = plan.parts[hp] ?? null, at = p?.at ?? J(tip), joint = main.boneAt?.(p?.t ?? 1) ?? tip
    return [{ id: 'horns', label, joint, at, hint: 'Out for bigger horns; across to twist; up to curve', axes: [
      { name: 'size', dir: UP, both: true, make: (a, px) => ({ cmd: { op: 'setLength', part: 'horns', by: Math.exp(px / 150) } }) },
      { name: 'twist', dir: across, both: true, make: (a, px) => ({ cmd: { op: 'bendJoint', part: 'horns', axis: 'twist', by: px / 80 } }) },
      { name: 'curve', dir: FWD, both: true, make: (a, px) => ({ cmd: { op: 'bendJoint', part: 'horns', by: px / 80 } }) }
    ] }]
  }
  if ((d.ornaments ?? []).some(o => o.kind === key) || key.startsWith('module:')) {
    return [{ id: key, label, joint: tip, at: J(tip), hint: 'Up and down to make it bigger or smaller', axes: [
      { name: 'size', dir: UP, both: true, make: (a, px) => ({ cmd: { op: 'setLength', part: key, by: Math.exp(px / 150) } }) }
    ] }]
  }
  return []
}

// --- the badge, the pin and the shelf ----------------------------------------------

class Overlay {
  constructor(h) {
    this.h = h
    const css = document.createElement('style')
    css.textContent = `
#xf-badge { position: fixed; z-index: 6; left: 50%; bottom: calc(150px + var(--safe-b)); transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; user-select: none; gap: 4px; align-items: center; font: 12px/1 var(--sans); max-width: 94vw }
#xf-badge .name { color: var(--ink); font: italic 15px/1 var(--serif); margin-right: 6px; text-shadow: 0 1px 8px #000 }
#xf-badge button { font: inherit; color: var(--ink); background: rgba(10, 11, 13, 0.82); border: 1px solid var(--line); border-radius: 999px; padding: 6px 10px; cursor: pointer }
#xf-badge button:hover { border-color: var(--brass) }
#xf-badge button.on { color: #16140f; background: var(--brass); border-color: var(--brass) }
#xf-badge .jobs { display: flex; gap: 3px }
#xf-badge .jobs[hidden] { display: none }
#xf-shelf { position: fixed; z-index: 6; left: 14px; top: 118px; display: grid; grid-template-columns: repeat(2, 84px); gap: 6px; padding: 6px; max-height: calc(100vh - 330px); overflow-y: auto; background: rgba(10, 11, 13, 0.55); border: 1px solid var(--line); border-radius: 12px; backdrop-filter: blur(6px); user-select: none }
#xf-shelf .item { width: 84px; display: grid; gap: 2px; justify-items: center; color: var(--mute); font-size: 10.5px; line-height: 1.15; text-align: center; cursor: grab; user-select: none; touch-action: none }
#xf-shelf .item:hover { color: var(--ink) }
#xf-shelf canvas { width: 84px; height: 60px; border-radius: 7px; background: rgba(255, 255, 255, 0.03) }
@media (max-height: 520px) { #xf-shelf { grid-template-columns: repeat(3, 84px) } }
@media (max-width: 700px) { #xf-shelf { top: auto; bottom: calc(96px + var(--safe-b)); left: 50%; transform: translateX(-50%); grid-template-columns: none; grid-auto-flow: column; max-width: 94vw; max-height: none; overflow-x: auto } }
#xf-ghost { position: fixed; z-index: 9; pointer-events: none; opacity: 0.85; transform: translate(-50%, -50%) }
`
    document.head.append(css)
    this.badge = el('div', { id: 'xf-badge', hidden: true })
    this.shelf = el('div', { id: 'xf-shelf', hidden: true })
    document.body.append(this.badge, this.shelf)
    this.token = 0
  }

  /** Rebuild the badge and the shelf for the selected part. */
  sync(key) {
    const d = this.h.design
    this.key = key
    this.badge.replaceChildren()
    this.badge.hidden = !key || !d
    if (!key || !d) { this.shelf.hidden = true; this.shelf.replaceChildren(); this.shelfKey = null; return }
    const i = limbIndex(d, key), job = i >= 0 ? jobOf(d.limbs[i]) : null, kept = (d.keep ?? []).includes(key)
    this.badge.append(el('span', { className: 'name', textContent: cap(partLabel(d, key)) }))
    if (job) {
      const jobs = el('span', { className: 'jobs', hidden: true })
      for (const j of JOB_LIST) jobs.append(el('button', { textContent: j, className: j === job ? 'on' : '', title: JOBS[j], onclick: () => this.h.run({ op: 'setJob', part: key, job: j }) }))
      this.badge.append(el('button', { textContent: job + ' ▾', title: JOBS[job], className: d.limbs[i].as ? 'on' : '', onclick: () => { jobs.hidden = !jobs.hidden } }), jobs)
    }
    const W = d.modules?.find(u => u.slot === 'whole')?.id
    if (W) this.badge.append(el('button', { textContent: 'free body', className: this.h.stuck ? 'on' : '', title: `Grow the body from its parts instead of the ${W.replace(/-/g, ' ')} body, so every part can be pulled`, onclick: () => { this.h.stuck = null; this.h.run({ op: 'freeBody' }) } }))
    this.badge.append(
      el('button', { textContent: kept ? 'kept' : 'keep', className: kept ? 'on' : '', title: 'Keep this part when Space rolls a new animal', onclick: () => this.h.run({ op: 'keep', part: key, on: !kept }) }),
      el('button', { textContent: 'roll', title: 'A new one of these, in this animal\'s style', onclick: () => this.h.run({ op: 'randomize', part: key, seed: Math.floor(Math.random() * 1e6) }) }))
    this.fillShelf(d, key)
  }

  fillShelf(d, key) {
    const root = key === 'head' || key === 'horns' || key === 'crest' ? 'head' : key === 'tail' ? 'rump' : key === 'body' ? 'back' : limbIndex(d, key) >= 0 ? 'trunk' : null
    const sig = root + JSON.stringify(d)
    if (sig === this.shelfKey) return
    this.shelfKey = sig
    this.shelf.replaceChildren()
    const items = root ? shelf(d, { only: root, limit: 7 }) : []
    this.shelf.hidden = !items.length
    const token = ++this.token, app = this.h.app, canvases = []
    for (const it of items) {
      const cv = el('canvas', { width: 104, height: 72 })
      cv.draggable = false
      const box = el('div', { className: 'item', title: `Click to add ${it.label}, or drag it on to the animal` }, cv, el('span', { textContent: it.label }))
      box.addEventListener('pointerdown', e => this.drag(e, it, cv))
      this.shelf.append(box)
      canvases.push([it, cv])
    }
    // Thumbnails of this animal wearing each part, grown in the worker once editing pauses, so they
    // never hold up the bodies a drag is waiting for.
    // head and tail parts are framed on that end of the body (chain order is the same in each variant)
    const plan = app.creature?.plan, ck = plan ? chainParts(plan, d) : [], on = { head: 'head', rump: 'tail' }[root]
    const ids = on ? ck.map((k, i) => k === on ? i : -1).filter(i => i >= 0) : []
    const focus = ids.length ? { chains: ids } : undefined, view = root === 'head' ? 'head' : 'quarter'
    clearTimeout(this.later)
    this.later = setTimeout(() => {
      if (token !== this.token) return
      canvases.forEach(([it, cv], i) => app.builder.send({ type: 'thumb', genome: this.h.genomeOf(it.design), quality: 'far', w: 104, h: 72, view, focus, lane: 'shelf' + i })
        .then(r => { if (token === this.token && r?.image) paintImage(cv, r.image) }).catch(() => {}))
    }, 900)
  }

  // Drag a shelf item on to the animal; it roots where it lands.
  drag(e, it, cv) {
    e.preventDefault(); e.stopPropagation()
    const ghost = el('canvas', { id: 'xf-ghost', width: 104, height: 72 })
    ghost.getContext('2d').drawImage(cv, 0, 0)
    document.body.append(ghost)
    const move = m => { ghost.style.left = m.clientX + 'px'; ghost.style.top = m.clientY + 'px' }
    move(e)
    const up = u => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up)
      ghost.remove()
      const app = this.h.app, canvas = app.stage.renderer.domElement
      // a click without a drag puts the part on where it grows by itself
      if (Math.hypot(u.clientX - e.clientX, u.clientY - e.clientY) < 6) { this.h.run(it.cmd); return }
      if (document.elementFromPoint(u.clientX, u.clientY) !== canvas) return
      const r = canvas.getBoundingClientRect(), P = { ...app.pointer, ndc: new THREE.Vector2((u.clientX - r.left) / r.width * 2 - 1, -((u.clientY - r.top) / r.height) * 2 + 1) }
      const hit = app.pick?.hit(P)
      if (!hit) { flash('Drop it on the animal.'); return }
      this.h.run(dropCommand(it, { at: trunkAt(app.creature, hit.point) }))
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }

  place() {}
}

// Where a point on the body lies along the trunk: 0 at the hips, 1 at the shoulders.
function trunkAt(c, point) {
  if (!c) return 0.5
  const p = c.worldToLocal(point.clone()).divideScalar(1), plan = c.plan
  const hip = plan.chains.find(ch => ch.name === 'hind.L'), fore = plan.chains.find(ch => ch.name === 'fore.L')
  const z0 = hip ? plan.joints[hip.joints[0]].pos[2] : plan.bounds.min[2], z1 = fore ? plan.joints[fore.joints[0]].pos[2] : plan.bounds.max[2]
  return (p.z - z0) / ((z1 - z0) || 1)
}

// The parts of a design that change the body's shape (not its colours, keeps, life or reasons).
function shapeKey(d) {
  if (!d) return ''
  const { keep, skin, life, why, id, name, seed, pick, ...rest } = d
  return JSON.stringify({ ...rest, head: rest.head && { ...rest.head, temper: 0 } })
}

function paintImage(cv, img) {
  const ctx = cv.getContext('2d'), data = new ImageData(new Uint8ClampedArray(img.rgba.buffer ?? img.rgba), img.w, img.h)
  ctx.putImageData(data, 0, 0)
}

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, val] of Object.entries(props)) { if (k === 'hidden') e.hidden = val; else e[k] = val }
  e.append(...kids)
  return e
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const norm3 = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

