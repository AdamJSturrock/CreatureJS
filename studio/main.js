// CreatureJS Studio: one living creature on a patch of its home ground, and the
// tools to evolve, shape, size, breed and take it home.

import * as THREE from 'three/webgpu'
import { resolveGenome, CLADES } from '../src/genome/genome.js'
import '../src/clades/index.js'
import '../src/wild/index.js'
import { encodeGenome, decodeGenome } from '../src/genome/codec.js'
import { Stage, makeRenderer } from './stage.js'
import { Builder } from './builder.js'
import { assemble, release } from './live.js'
import { History } from './history.js'
import { named, factsOf, mediumOf } from './naming.js'
import { Bud } from './growth.js'
import { Figures } from './figures.js'
import { Crowd } from './crowd.js'
import { Voice } from './voice.js'

const $ = s => document.querySelector(s)
const app = window.studio = {
  genome: null, creature: null, seq: 0, applied: 0, evolving: 0, pace: 1, still: false, hideMain: false, quality: 'game',
  listeners: new Map(), tab: null, panel: null, pointer: { x: 0, y: 0, inside: false, moved: 0 }, scale: 1, scaleWant: 1,
  stats: { fps: 0, build: {} }
}
app.on = (type, fn) => { (app.listeners.get(type) ?? app.listeners.set(type, new Set()).get(type)).add(fn); return () => app.listeners.get(type).delete(fn) }
app.emit = (type, data) => { for (const fn of app.listeners.get(type) ?? []) fn(data) }

/** A fresh seed for a new species. The creature itself is fully seeded; only the choice of seed is new. */
export const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]

boot().catch(e => fail('Something went wrong while starting the Studio.', e))

async function boot() {
  const host = $('#stage')
  let renderer
  try { renderer = await makeRenderer({ forceWebGL: new URLSearchParams(location.search).has('webgl') }) } catch (e) {
    return fail('This browser cannot draw the Studio.', e, 'It needs WebGPU or WebGL 2. A recent Chrome, Edge, Safari or Firefox has both; if yours is recent, check that hardware acceleration is turned on.')
  }
  const stage = app.stage = new Stage(renderer, host)
  app.builder = new Builder()
  app.history = new History()
  app.bud = new Bud(stage.scene)
  app.figures = new Figures(stage)
  app.crowd = new Crowd(app)
  app.voice = new Voice(app)
  app.materialKind = await materialKind(stage)
  app.renderer = renderer
  app.THREE = THREE

  let genome = null
  try { genome = fromHash() } catch (e) { hint(e.message) }
  const linked = !!genome
  genome ??= await invent()
  // Lay out its home and start drawing at once: a new animal hatches from a bud while its body grows.
  stage.setHome({ scheme: genome.skin?.design?.home ?? 'slate', medium: mediumOf(genome), grounded: true, size: genome.size })
  wire()
  renderer.setAnimationLoop(safeFrame)
  await show(genome, { reason: linked ? 'load' : 'evolve' })
  app.history.push(app.genome, 'Start')
  syncButtons()
  hint(matchMedia('(pointer: coarse)').matches ? 'Tap a part to shape it, or New animal for another' : 'Click a part to shape it · Space for a new animal')
  setTimeout(() => { if (!app.touched) hint('') }, 9000)
  // Optional tools load after the first frame so the animal appears at once.
  import('./pick.js').then(m => { app.pick = new m.Picker(app) }).catch(e => console.error(e))
  import('./handles.js').then(m => { app.handles = new m.Handles(app) }).catch(e => console.error(e))
}

async function materialKind(stage) {
  try { await import('../src/materials/tsl.js'); return stage.renderer.isWebGPURenderer ? 'tsl' : 'stock' } catch { return 'stock' }
}

function fail(title, err, more = '') {
  console.error(err)
  const el = $('#fail')
  el.hidden = false
  el.innerHTML = `<div><h2></h2><p class="m"></p><p class="e"></p></div>`
  el.querySelector('h2').textContent = title
  el.querySelector('.m').textContent = more
  el.querySelector('.e').textContent = err?.message ? `(${err.message})` : ''
}

function fromHash() {
  const h = decodeURIComponent(location.hash.slice(1))
  if (!h) return null
  if (h.startsWith('x1.')) return named(decodeGenome(h))
  if (h.startsWith('{')) return named(JSON.parse(h))
  return null
}

/**
 * Show a genome. Builds in a worker; the newest request wins.
 * opts: reason 'load' | 'edit' | 'drag' | 'evolve' | 'undo', quality, lane
 * @returns {Promise<boolean>} true when this genome is now on stage
 */
export async function show(genome, { reason = 'edit', quality, lane } = {}) {
  genome = resolveGenome(genome)
  const seq = ++app.seq
  app.genome = genome
  if (reason !== 'drag') { writeHash(genome); setTitle(genome, reason === 'evolve' || reason === 'load') }
  app.emit('genome', { genome, reason })
  if (reason === 'evolve') return growIn(genome, seq)
  const q = quality ?? (reason === 'drag' ? dragQuality() : app.quality)
  let result
  try { result = await app.builder.send({ type: 'build', genome, quality: q, lane: lane ?? (reason === 'drag' ? 'drag' : 'main') }) } catch (e) { console.error(e); hint('That body could not be grown. Undo to go back.'); return false }
  if (!result || seq < app.applied) return false
  app.applied = seq
  put(genome, result, q, { keepWalk: reason !== 'load' })
  return true
}

/**
 * A new wild animal, invented and judged in a worker: a seed goes in, an animal nobody designed comes out.
 * wish holds parts or traits to keep (see src/wild/invent.js), e.g. from locked parts.
 */
export async function invent(seed = freshSeed(), wish = { ...(app.strange != null ? { strange: app.strange } : {}), ...app.wish?.() }) {
  const from = app.genome?.skin?.design
  try {
    const r = await app.builder.send({ type: 'invent', seed, wish, from: from?.keep?.length ? from : null, lane: 'invent' })
    if (r?.genome) return named(app.strange != null ? { ...r.genome, skin: { ...r.genome.skin, strange: app.strange } } : r.genome)
  } catch (e) { console.warn('The wild generator failed for this seed; showing a painted family instead.', e) }
  // Never an empty stage: one of the painted families stands in.
  const clades = [...CLADES.keys()].filter(k => k !== 'wild' && k !== 'stalker')
  return named({ clade: clades[seed % clades.length], seed })
}

/** While dragging, use the finest quality that rebuilds in about a fifth of a second here. */
function dragQuality() {
  const herd = app.builder.typical('herd')
  return herd == null || herd < 220 ? 'herd' : 'far'
}

function put(genome, result, quality, { keepWalk = true, scale } = {}) {
  const old = app.creature, stage = app.stage
  result.genome = genome
  stage.setHome({ scheme: genome.skin?.design?.home ?? result.info?.painted?.palette?.scheme, medium: mediumOf(genome), grounded: result.plan.grounded, size: genome.size })
  const c = assemble(result, { ground: (x, z) => stage.terrain.sample(x, z), from: keepWalk ? old : null, uniforms: old?.uniforms, material: app.materialKind })
  if (!keepWalk || !old) {
    // Start on the walking ring, facing along it.
    const R = stage.path
    c.position.set(R, stage.terrain.height(R, 0) + (c.plan.grounded ? 0 : genome.size * 1.2), 0)
    c.quaternion.identity()
    c.update(0)
    if (old == null) stage.view.snap = true
  }
  stage.scene.add(c)
  if (old) release(old)
  app.creature = c
  app.plan = c.plan
  app.stats.build = { quality, triangles: result.triangles, ms: result.ms }
  if (scale) { app.scale = scale; c.scale.setScalar(scale) } else c.scale.setScalar(app.scale)
  app.emit('creature', c)
  return c
}

// Bud to young animal to adult. The young one is grown small with a young body,
// then the adult replaces it while the scale eases up, so the change reads as growth.
async function growIn(genome, seq) {
  const stage = app.stage, old = app.creature, builder = app.builder
  $('#evolve').classList.add('busy')
  const young = resolveGenome({ ...genome, age: 0.1, size: genome.size * 0.4 })
  const pYoung = builder.send({ type: 'build', genome: young, quality: 'far', lane: 'young' })
  const pAdult = builder.send({ type: 'build', genome, quality: app.quality, lane: 'main' })
  const at = old ? old.position.clone() : new THREE.Vector3(stage.path, 0, 0)
  if (old) app.leaving = { c: old, t: 0 }
  const reduced = stage.reduced
  if (!reduced) {
    at.y = stage.terrain.height(at.x, at.z)
    app.bud.show(at, Math.min(genome.size, old?.genome.size ?? genome.size))
  }
  try {
    const [y] = await Promise.all([pYoung, wait(reduced ? 0 : 520)])
    if (seq !== app.seq || !y) return false
    finishLeaving()
    app.bud.open()
    app.applied = seq
    const c = put(young, y, 'far', { keepWalk: !!old, scale: 1 })
    c.scale.setScalar(0.35)
    app.scale = 0.35; app.scaleWant = 1
    app.growing = { t: 0 }
    const a = await Promise.all([pAdult, wait(reduced ? 0 : 900)]).then(r => r[0])
    if (seq !== app.seq || !a) return false
    // The adult takes over at the young one's apparent size and eases up to full size.
    const apparent = resolveGenome(young).size * app.scale / genome.size
    put(genome, a, app.quality, { keepWalk: true, scale: Math.max(0.2, apparent) })
    app.scaleWant = 1
    app.creature.uniforms.flush.value = 1
    return true
  } finally {
    if (seq === app.seq) $('#evolve').classList.remove('busy')
  }
}

/**
 * Make a creature already on stage (a child, a line-up species) the main one.
 * It grows from the size it shows to full size where it stands.
 */
export async function adopt(genome, from, label) {
  genome = named(genome)
  commit(genome, label)
  const seq = ++app.seq
  app.genome = genome
  writeHash(genome); setTitle(genome, true)
  app.emit('genome', { genome, reason: 'adopt' })
  const res = await app.builder.send({ type: 'build', genome, quality: app.quality, lane: 'main' }).catch(e => { console.error(e); return null })
  if (!res || seq < app.applied) return false
  app.applied = seq
  const scale = from ? from.scale.x * from.genome.size / genome.size : 1
  const c = put(genome, res, app.quality, { keepWalk: false, scale })
  if (from) {
    c.position.copy(from.position)
    c.quaternion.copy(from.quaternion)
    c.update(0)
  }
  app.scaleWant = 1
  c.uniforms.flush.value = 1
  return true
}

function finishLeaving() {
  if (!app.leaving) return
  const c = app.leaving.c
  if (c === app.creature) app.creature = null
  release(c)
  app.leaving = null
}

const wait = ms => new Promise(r => setTimeout(r, ms))

/** Record a change in the history and the address. */
export function commit(genome, label) {
  app.history.push(genome, label)
  syncButtons()
}

function writeHash(genome) {
  try { history.replaceState(null, '', '#' + encodeGenome(genome)) } catch (e) { console.warn('Could not encode genome for the address', e) }
}

function setTitle(genome, fresh) {
  const name = genome.name?.common ?? CLADES.get(genome.clade)?.name ?? genome.clade
  const n = $('#name')
  if (n.textContent !== name) {
    // Wrap between words only, never at a hyphen inside one.
    n.replaceChildren(...name.split(' ').flatMap((w, i) => [i ? ' ' : '', Object.assign(document.createElement('span'), { textContent: w, style: 'white-space: nowrap' })]))
    if (fresh) { n.classList.remove('fresh'); void n.offsetWidth; n.classList.add('fresh') }
  }
  $('#binomial').textContent = genome.name?.binomial ?? ''
  const f = $('#facts')
  f.replaceChildren(...factsOf(genome).map(t => Object.assign(document.createElement('span'), { textContent: t })))
  document.title = `${name} · CreatureJS Studio`
}

function syncButtons() {
  $('#undo').disabled = !app.history.canUndo
  $('#redo').disabled = !app.history.canRedo
}

/** A new animal: a fresh seed through the wild generator, keeping whatever is locked. */
export async function evolve() {
  app.touched = true
  hint('')
  const seq = ++app.evolving
  $('#evolve').classList.add('busy')
  let g
  try { g = await invent() } catch (e) { console.error(e); flash('No animal came out of that seed. Try again.'); $('#evolve').classList.remove('busy'); return }
  if (seq !== app.evolving) return
  commit(g, 'New animal')
  await show(g, { reason: 'evolve' })
}

export function undo() {
  const s = app.history.undo()
  if (!s) return
  syncButtons()
  show(s.genome, { reason: 'undo' })
  flash(`Undid ${s.label.toLowerCase()}`)
}
export function redo() {
  const s = app.history.redo()
  if (!s) return
  syncButtons()
  show(s.genome, { reason: 'undo' })
  flash(`Redid ${s.label.toLowerCase()}`)
}

let hintTimer = 0
export function hint(text) { $('#hint').textContent = text }
export function flash(text, ms = 1600) {
  hint(text)
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => { if ($('#hint').textContent === text) hint('') }, ms)
}

// ---------------------------------------------------------------------------------------------
// Input

function wire() {
  $('#evolve').onclick = () => evolve()
  $('#undo').onclick = () => undo()
  $('#redo').onclick = () => redo()
  addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range'
    if (typing) return
    const mod = e.metaKey || e.ctrlKey
    if (e.code === 'Space' && !mod) { e.preventDefault(); evolve() }
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
    else if (e.key === 'Escape') { if (app.pick?.selected) app.pick.select(null); else openTab(null) }
  })
  for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => openTab(app.tab === b.dataset.tab ? null : b.dataset.tab)
  addEventListener('hashchange', () => {
    try {
      const g = fromHash()
      if (g && JSON.stringify(g) !== JSON.stringify(app.genome)) { commit(g, 'Open link'); show(g, { reason: 'load' }) }
    } catch (e) { flash(e.message, 3000) }
  })

  const el = app.stage.renderer.domElement, P = app.pointer, touches = new Map()
  let down = null, pinch = 0
  el.addEventListener('pointerdown', e => {
    // The first touch wakes the sound, and the animal answers.
    if (!app.heard) { app.heard = true; app.voice.unlock(); setTimeout(() => import('./panels/motion.js').then(m => m.act(app, 'call')), 120) }
    app.touched = true
    el.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, [e.clientX, e.clientY])
    if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); down = null; return }
    setPointer(e)
    if (app.handles?.grab(e)) { down = { handle: true }; $('#stage').classList.add('grabbing'); return }
    down = { x: e.clientX, y: e.clientY, moved: 0, t: performance.now() }
  })
  el.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY])
    if (touches.size === 2) {
      const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (pinch) app.stage.view.dolly(pinch / d)
      pinch = d
      return
    }
    const dx = e.clientX - P.x, dy = e.clientY - P.y
    setPointer(e)
    if (down?.handle) { app.handles.drag(e); return }
    if (down) {
      down.moved += Math.abs(dx) + Math.abs(dy)
      if (down.moved > 5) { app.stage.view.orbit(dx, dy); $('#stage').classList.add('grabbing') }
      return
    }
    app.hoverDirty = true
  })
  const up = e => {
    touches.delete(e.pointerId)
    if (touches.size < 2) pinch = 0
    $('#stage').classList.remove('grabbing')
    if (down?.handle) { app.handles.release(e); down = null; return }
    if (down && down.moved <= 5) { if (!app.clickHook?.(app.pointer)) app.pick?.click(e) }
    down = null
  }
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('pointerleave', () => { P.inside = false; app.pick?.hover(null) })
  el.addEventListener('wheel', e => { e.preventDefault(); app.stage.view.dolly(Math.exp(e.deltaY * 0.0012)) }, { passive: false })
}

function setPointer(e) {
  const P = app.pointer, r = app.stage.renderer.domElement.getBoundingClientRect()
  P.x = e.clientX; P.y = e.clientY; P.inside = true; P.last = performance.now()
  P.ndc = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
}

/** Open a tool panel by name, or close the panel with null. */
export async function openTab(name) {
  if (name === 'shape') name = 'edit'
  app.panel?.close?.()
  app.panel = null
  // Whatever a tool changed on the stage goes back when it closes.
  app.crowd.clear(); app.hideMain = false; app.still = false; app.frameCrowd = false; app.clickHook = null; app.planetTip = null
  app.figures.on = false
  app.tab = name
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.tab === name)
  const el = $('#panel')
  el.replaceChildren()
  el.hidden = !name
  document.body.classList.toggle('panel-open', !!name)
  if (!name) return
  try {
    const m = await import(`./panels/${name}.js`)
    if (app.tab !== name) return
    app.panel = m.open(app, el) ?? {}
  } catch (e) { console.error(e); el.textContent = 'This tool is not ready yet.' }
}

// ---------------------------------------------------------------------------------------------
// The frame

const clock = { last: performance.now(), fps: 60 }
const stagePace = now => app.stage.pace.tick(now, app.growing || app.leaving)
const lookAt = new THREE.Vector3(), ray = new THREE.Raycaster(), plane = new THREE.Plane(), centre = new THREE.Vector3()

// One bad frame must not stop the loop: report it once and keep drawing.
function safeFrame() {
  app.frames = (app.frames ?? 0) + 1
  try { frame() } catch (e) { if (!app.frameError) { app.frameError = e; console.error('Studio frame failed:', e) } }
}

function frame() {
  // Motion steps at most 50 ms; the camera eases on real time, so slow machines still frame well.
  const now = performance.now(), real = Math.min(1, (now - clock.last) / 1000), dt = Math.min(0.05, real)
  clock.last = now
  clock.fps += ((1 / Math.max(real, 1e-3)) - clock.fps) * 0.05
  app.stats.fps = clock.fps
  stagePace(now)
  const c = app.creature, stage = app.stage
  const t0 = performance.now()
  if (app.leaving) {
    const L = app.leaving
    L.t += dt
    const k = Math.max(0, 1 - L.t / 0.4)
    L.c.scale.setScalar(app.scale * k * k)
    L.c.update(dt, { velocity: [0, 0, 0] })
    if (k <= 0) finishLeaving()
  }
  if (c) {
    if (Math.abs(app.scale - app.scaleWant) > 1e-4) {
      app.scale += (app.scaleWant - app.scale) * (1 - Math.exp(-dt * (app.growing ? 2.2 : 5)))
      c.scale.setScalar(app.scale)
    }
    c.visible = !app.hideMain
    c.update(dt, { velocity: steer(c), lookAt: gaze(c) })
    if (c.uniforms.flush.value > 0) c.uniforms.flush.value = Math.max(0, c.uniforms.flush.value - dt * 1.2)
  }
  app.stats.motionMs = performance.now() - t0
  app.bud.update(dt)
  app.crowd.update(dt)
  app.emit('frame', dt)
  if (c) {
    // Frame the whole body as built, legs and horns included, in its bind pose.
    const g = c.mesh.geometry, s = app.scale
    if (!g.boundingBox) g.computeBoundingBox()
    const b = g.boundingBox
    // Aim at the body as it is posed now (a coiling serpent is not where its straight bind pose is).
    const bs = c.mesh.boundingSphere
    if (bs && bs.radius > 0) c.localToWorld(centre.copy(bs.center))
    else centre.copy(b.min).add(b.max).multiplyScalar(0.5 * s).applyQuaternion(c.quaternion).add(c.position)
    const dx = b.max.x - b.min.x, dy = b.max.y - b.min.y, dz = b.max.z - b.min.z
    const view = app.view ??= {}
    view.position = c.position; view.centre = centre; view.heading = c.motion.state.heading; view.grounded = c.plan.grounded
    view.radius = Math.max(0.5 * Math.hypot(dx, dy * 1.15, dz) * 0.9 * s, app.extraRadius ?? 0)
    view.footprint = [Math.max(dx, dz * 0.2) * s, dz * s]
    view.groundAt = (x, z) => stage.terrain.height(x, z)
    frameFigure(view)
    frameCrowd(view)
    stage.update(real, view)
  } else {
    // Before the first animal: frame the bud it grows from.
    const size = app.genome?.size ?? 1, at = app.bud.mesh.visible ? app.bud.mesh.position : new THREE.Vector3(stage.path, 0, 0)
    stage.update(real, { position: at, centre: at.clone().setY(at.y + size * 0.25), heading: 0, grounded: true, radius: size * 0.7, footprint: [size * 0.3, size * 0.3], groundAt: (x, z) => stage.terrain.height(x, z) })
  }
  if (app.hoverDirty && app.pick) { app.hoverDirty = false; app.pick.hover(app.pointer) }
  stage.render()
}

// When others share the stage (a brood, a line-up), frame them all.
function frameCrowd(view) {
  if (!app.crowd.items.length || !app.frameCrowd) return
  const { pts, r } = app.crowd.bounds()
  if (!app.hideMain) pts.push(view.centre.clone())
  if (!pts.length) return
  const box = new THREE.Box3().setFromPoints(pts), c = box.getCenter(new THREE.Vector3())
  view.centre = c
  view.radius = box.getSize(new THREE.Vector3()).length() * 0.5 + Math.max(r, app.hideMain ? 0 : view.radius) * 0.9
}

// A figure of known size stands beside the animal, on the camera's right, and the camera frames both.
const right = new THREE.Vector3(), figAt = new THREE.Vector3(), mid = new THREE.Vector3()
function frameFigure(view) {
  const F = app.figures
  if (!F.on) { F.group.visible = false; return }
  const cam = app.stage.camera, f = F.pick(app.genome.size)
  right.setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize()
  figAt.copy(view.centre).addScaledVector(right, view.radius * 0.95 + f.size * 0.45)
  F.place(f, figAt, Math.atan2(cam.position.x - figAt.x, cam.position.z - figAt.z))
  const fh = f.size * (f.id === 'bus' ? 0.25 : f.id === 'coin' ? 1 : 1)
  mid.copy(view.centre).lerp(figAt.setY(figAt.y + fh * 0.5), 0.5)
  const span = view.centre.distanceTo(figAt) * 0.5
  view.centre = mid
  view.radius = Math.max(view.radius, span + Math.max(view.radius, fh * 0.5) * 0.8)
}

// Walk a wide ring round the origin, so the ground and props pass under the animal.
function steer(c) {
  const st = c.motion.state, g = c.motion.gears, R = app.stage.path, size = c.genome.size
  if (app.still || app.hideMain || app.pace < 0.05) return [0, 0, 0]
  const walk = g?.walk ?? size * 0.4, trot = g?.trot ?? walk * 2, run = g?.run ?? trot * 1.8, v = app.pace
  const speed = (v <= 1 ? walk * v : v <= 2 ? walk + (trot - walk) * (v - 1) : trot + (run - trot) * (v - 2)) * (app.growing ? 0.8 : 1)
  const p = st.pos, a = Math.atan2(p[2], p[0]), ahead = a - Math.max(size * 1.2, 0.2) / R
  const tx = Math.cos(ahead) * R, tz = Math.sin(ahead) * R
  let vx = tx - p[0], vz = tz - p[2]
  const l = Math.hypot(vx, vz) || 1
  vx = vx / l * speed; vz = vz / l * speed
  let vy = 0
  if (!c.plan.grounded) {
    const want = app.stage.terrain.height(p[0], p[2]) + size * (1.1 + 0.25 * Math.sin(c.motion.time * 0.3))
    vy = (want - p[1]) * 0.8
  }
  return [vx, vy, vz]
}

// The animal looks at the pointer when it is near, else at the camera now and then.
function gaze(c) {
  const P = app.pointer, cam = app.stage.camera
  if (P.inside && P.ndc && performance.now() - (P.last ?? 0) < 5000 && !app.handles?.dragging) {
    ray.setFromCamera(P.ndc, cam)
    const head = c.plan.sockets.eyes ?? c.plan.sockets.mouth
    const y = head ? c.position.y + head.pos[1] * app.scale : centre.y
    plane.setFromNormalAndCoplanarPoint(cam.getWorldDirection(new THREE.Vector3()).negate(), new THREE.Vector3(centre.x, y, centre.z))
    if (ray.ray.intersectPlane(plane, lookAt)) return lookAt
  }
  return cam.position
}

export { app }
