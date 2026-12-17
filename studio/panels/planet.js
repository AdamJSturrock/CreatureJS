// Planet: choose or tune a world, and its species walk, swim and fly past in a
// line-up at true scale. Click one to take it into the Studio.

import * as THREE from 'three/webgpu'
import { el, h2, h3, slider, chips, note } from '../ui.js'
import { createBiosphere, WORLDS } from '../../src/genome/biosphere.js'
import { resolveWorld, makePlanet } from '../../src/genome/planet.js'
import { CLADES } from '../../src/genome/genome.js'
import { adopt, freshSeed, show, commit } from '../main.js'
import { edit } from './edit.js'
import { HOMES } from '../../src/wild/invent.js'
import { fmtSize, named } from '../naming.js'

const LABEL = { garden: 'Garden', heavy: 'Heavy', lowGravity: 'Low gravity', redDwarf: 'Red dwarf', ocean: 'Ocean', deepFreeze: 'Deep freeze', denseAir: 'Dense air', twilightRim: 'Twilight rim', scorch: 'Scorch' }
const STARS = [['M', 'Red dwarf'], ['K', 'Orange'], ['G', 'Yellow'], ['F', 'White'], ['A', 'Blue-white'], ['B', 'Blue giant']]
const COUNT = 7

// A planet's animals: wild species with one ancestor, adapted to the world in a worker.
// The painted families fill in if the wild generator is not available.
async function speciesOf(app, seed, world) {
  const name = makePlanet({ seed, world }).name
  try {
    const light = Math.min(1, world.light.flux / 1.5)
    const r = await app.builder.send({ type: 'planet', seed, world: { gravity: world.gravity, air: world.air, temperature: world.temperature, water: world.water, light }, count: COUNT, lane: 'planet' })
    if (r?.genomes?.length) return { name, species: r.genomes.map(g => named(g)) }
  } catch (e) { console.warn(e) }
  const b = createBiosphere({ seed, world, count: COUNT })
  return { name: b.name, species: b.species }
}

export function open(app, root) {
  let closed = false
  let world = resolveWorld(app.genome.planet?.world ?? 'garden'), seed = app.genome.planet?.seed ?? freshSeed() % 100000, bio = null, timer = 0
  const title = el('div.big-number'), sub = note('')
  const lineup = async () => {
    lineup.n ??= 0
    app.crowd.clear()
    const my = ++lineup.n
    sub.textContent = 'Evolving its animals…'
    try { bio = await speciesOf(app, seed, world) } catch (e) { console.warn(e); sub.textContent = 'This world grew no animals. Try another.'; return }
    if (my !== lineup.n || closed) return
    title.textContent = bio.name
    sub.textContent = `${bio.species.length} species · ${Math.round(world.temperature)} °C · ${world.gravity.toFixed(2)} g`
    app.hideMain = true
    app.frameCrowd = true
    const list = bio.species.map((g, i) => ({ g, i })).sort((a, b) => a.g.size - b.g.size)
    const big = list[list.length - 1].g.size
    app.stage.setHome({ scheme: world.temperature < -10 ? 'tundra' : world.water > 0.85 ? 'reef' : world.temperature > 35 ? 'desert' : world.light.star === 'M' ? 'dusk' : 'slate', medium: 'land', grounded: true, size: big * 0.6 })
    // Smallest at the front left, largest at the back right, each walking along the line.
    const cam = app.stage.camera, c0 = app.creature?.position.clone() ?? new THREE.Vector3()
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize()
    const back = cam.position.clone().sub(c0).setY(0).normalize().negate()
    let x = 0
    const span = list.reduce((s, it) => s + Math.max(it.g.size, big * 0.08) * 1.15, 0)
    for (const it of list) {
      const s = Math.max(it.g.size, big * 0.08), clade = CLADES.get(it.g.clade)
      const medium = it.g.domain ?? clade?.medium ?? 'land'
      x += s * 0.575
      const at = c0.clone().addScaledVector(right, x - span / 2).addScaledVector(back, it.g.size * 0.6)
      if (medium === 'air' || medium === 'sea') at.y = app.stage.terrain.height(at.x, at.z) + Math.max(it.g.size * 0.8, big * (medium === 'air' ? 0.45 : 0.12))
      x += s * 0.575
      const heading = Math.atan2(right.x, right.z)
      app.crowd.add(it.g, {
        at, heading, scale: 1, species: it.i,
        velocity: c => {
          const g = c.motion.gears, v = (g?.walk ?? c.genome.size * 0.3) * 0.7
          const y = c.plan.grounded ? 0 : (at.y - c.position.y) * 0.8
          return [right.x * v, y, right.z * v]
        },
        lookAt: () => cam.position
      }, { quality: 'herd', lane: 'lineup:' + it.i })
    }
    // Walkers that leave the frame come back in at the other end.
    clearInterval(timer)
    timer = setInterval(() => {
      for (const item of app.crowd.items) {
        const c = item.creature
        if (!c) continue
        const off = c.position.clone().sub(c0).dot(right)
        if (off > span * 0.62) { c.position.addScaledVector(right, -span * 1.2); c.update(0) }
      }
    }, 250)
  }
  const setWorld = (patch, label) => {
    world = resolveWorld({ ...world, ...patch, light: { ...world.light, ...(patch.light ?? {}) } })
    clearTimeout(lineup.t)
    lineup.t = setTimeout(lineup, label ? 0 : 350)
  }
  const sliders = () => [
    slider({ label: 'Gravity', value: world.gravity, min: 0.3, max: 3, step: 0.01, format: v => v.toFixed(2) + ' g', onchange: v => setWorld({ gravity: v }) }),
    slider({ label: 'Air', value: world.air, min: 0.2, max: 6, step: 0.05, format: v => v.toFixed(1) + ' atm', onchange: v => setWorld({ air: v }) }),
    slider({ label: 'Light', value: world.light.flux, min: 0.1, max: 3, step: 0.01, format: v => '×' + v.toFixed(2), onchange: v => setWorld({ light: { flux: v } }) }),
    slider({ label: 'Warmth', value: world.temperature, min: -60, max: 60, step: 1, format: v => `${v} °C`, onchange: v => setWorld({ temperature: v }) }),
    slider({ label: 'Water', value: world.water, min: 0, max: 1, step: 0.01, format: v => Math.round(v * 100) + '%', onchange: v => setWorld({ water: v }) })
  ]
  const box = el('div')
  const render = () => {
    box.replaceChildren(
      chips(Object.keys(WORLDS).map(k => ({ id: k, label: LABEL[k] ?? k })), Object.keys(WORLDS).find(k => JSON.stringify(resolveWorld(k)) === JSON.stringify(world)), id => { world = resolveWorld(id); render(); lineup() }),
      h3('Star'), chips(STARS.map(([id, label]) => ({ id, label })), world.light.star, id => setWorld({ light: { star: id } }, true)),
      h3('World'), ...sliders())
  }
  render()
  // Its own home on this planet: moving changes the body to suit (fur in the cold, webbing in the marsh).
  const d = app.genome.skin?.design
  const homes = d ? el('div', {}, h3('Its home'), chips(Object.keys(HOMES).map(k => ({ id: k, label: k.charAt(0).toUpperCase() + k.slice(1) })), d.home, id => { close(); import('../main.js').then(m => m.openTab(null)); edit(app, { op: 'setHome', home: id }) })) : ''
  root.append(h2('Planet'), homes, title, sub, box,
    el('div.actions', { style: { marginTop: '12px' } },
      el('button.btn', { onclick: () => { seed = freshSeed() % 100000; lineup() } }, 'Other species'),
      el('button.btn.primary', { onclick: () => { const g = structuredClone(app.genome); g.planet = { seed, world }; delete g.name; close(); commit(g, 'Move to planet'); show(g, { reason: 'edit' }) } }, 'Bring it here')),
    note('Click an animal in the line-up to study it.'))

  app.clickHook = P => {
    const it = app.crowd.hit(P)
    if (!it) return false
    const g = it.genome, from = it.creature
    app.crowd.items = app.crowd.items.filter(x => x !== it)
    close()
    adopt(g, from, 'From ' + (bio?.name ?? 'planet')).then(() => release(from))
    import('../main.js').then(m => m.openTab(null))
    return true
  }
  app.planetTip = P => { const it = app.crowd.hit(P); return it ? `${it.genome.name?.common ?? it.genome.clade}<i>${fmtSize(it.genome.size)}</i>` : null }
  const close = () => {
    closed = true; lineup.n++
    clearInterval(timer); clearTimeout(lineup.t)
    app.crowd.clear(); app.clickHook = null; app.planetTip = null; app.hideMain = false; app.frameCrowd = false
    const c = app.creature
    if (c) app.stage.setHome({ scheme: c.genome.skin?.design?.home ?? c.mesh.geometry.userData.painted?.palette?.scheme, medium: c.genome.domain ?? CLADES.get(c.genome.clade)?.medium ?? 'land', grounded: c.plan.grounded, size: c.genome.size })
  }
  lineup()
  return { close }
}

function release(c) { c.removeFromParent(); c.mesh.geometry.dispose(); c.skeleton.dispose() }
