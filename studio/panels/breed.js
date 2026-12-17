// Breed: the animal on stage and a mate, and six living children between them.
// Click a child to carry the line on; the family line runs along the bottom.

import * as THREE from 'three/webgpu'
import { el, h2, h3, note } from '../ui.js'
import { CLADES, resolveGenome } from '../../src/genome/genome.js'
import { breed } from '../../src/genome/breed.js'
import { adopt, freshSeed, flash } from '../main.js'
import { named } from '../naming.js'
import { imageURL } from '../builder.js'

const BROOD = 6

export function open(app, root) {
  app.still = true
  app.frameCrowd = true
  let mate = null, cross = false, brood = 0, token = 0
  const status = note('')
  const wildOf = g => g?.skin?.design

  // A mate for a wild animal: a stranger from the generator, or a close relative of its own kind.
  const findMate = async a => {
    if (wildOf(a)) {
      const r = cross ? await app.builder.send({ type: 'invent', seed: freshSeed(), lane: 'mate' }) : await app.builder.send({ type: 'breed', a: wildOf(a), seed: freshSeed() % 100000, count: 1, lane: 'mate' })
      return named(r.genome ?? r.genomes[0])
    }
    const clades = [...CLADES.keys()].filter(k => k !== a.clade && k !== 'wild')
    return named(cross && clades.length ? { clade: clades[freshSeed() % clades.length], seed: freshSeed() } : { clade: a.clade, seed: freshSeed() })
  }
  const childrenOf = async (a, b, seed) => {
    if (wildOf(a) && wildOf(b)) {
      const r = await app.builder.send({ type: 'breed', a: wildOf(a), b: wildOf(b), seed: seed % 100000, count: BROOD, extra: { age: 0.28 }, lane: 'brood' })
      return r.genomes.map(named)
    }
    return Array.from({ length: BROOD }, (_, i) => named(breed(a, b, { seed: seed + i, age: 0.28 })))
  }

  const spawn = async () => {
    const my = ++token
    app.crowd.clear()
    const a = app.genome, cam = app.stage.camera, c = app.creature
    if (!c) return
    status.textContent = 'Growing the brood…'
    mate ??= await findMate(a)
    const seed = freshSeed(), kids = await childrenOf(a, mate, seed)
    if (my !== token) return
    const size = a.size
    // Lay the family out across the view: mate beside the parent, children in an arc in front.
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize()
    const toCam = cam.position.clone().sub(c.position).setY(0).normalize()
    const face = Math.atan2(toCam.x, toCam.z)
    const base = c.position.clone()
    const mateAt = base.clone().addScaledVector(right, size * 1.5 + mate.size * 0.5).addScaledVector(toCam, -size * 0.3)
    app.crowd.add(mate, { at: mateAt, heading: face - 0.5, scale: 1 }, { lane: 'mate' })
    const mid = base.clone().lerp(mateAt, 0.5).addScaledVector(toCam, size * 1.35)
    status.textContent = ''
    for (let i = 0; i < kids.length; i++) {
      const child = kids[i]
      const x = (i - (BROOD - 1) / 2) * size * 0.62, bend = Math.abs(i - (BROOD - 1) / 2) * size * 0.18
      const at = mid.clone().addScaledVector(right, x).addScaledVector(toCam, -bend)
      app.crowd.add(child, { at, heading: face + (i - 2.5) * 0.12, scale: 0.62, child: true }, { lane: 'brood:' + i, quality: 'herd' }).then(it => { if (it) brood++ })
    }
    drawMate()
  }

  const drawMate = () => {
    mateBox.replaceChildren()
    if (!mate) return
    const img = el('img', { alt: '' })
    mateBox.append(el('div.thumb', { style: { aspectRatio: '16 / 9' } }, img, el('span', {}, mate.name?.common ?? mate.clade)))
    app.builder.send({ type: 'thumb', genome: mate, quality: 'far', w: 240, h: 136, view: 'side', lane: 'thumb:mate' }).then(r => r?.image && imageURL(r.image)).then(u => { if (u) img.src = u })
  }

  const mateBox = el('div')
  root.append(h2('Breed'), h3('Mate'), mateBox,
    el('div.actions', { style: { marginTop: '8px' } },
      el('button.btn', { onclick: () => { mate = null; cross = false; spawn() } }, 'A relative'),
      el('button.btn', { onclick: () => { mate = null; cross = true; spawn() } }, 'A stranger'),
      el('button.btn.wide.primary', { onclick: () => spawn() }, 'New brood')),
    status,
    note('Click a child to carry the line on.'))

  app.clickHook = P => {
    const it = app.crowd.hit(P)
    if (!it) return false
    if (!it.place.child) { flash('That is the mate. Pick one of the young.'); return true }
    const adult = resolveGenome({ ...it.genome, age: 0.6, name: undefined })
    const from = it.creature
    // Keep the chosen child on stage while the adult grows there.
    app.crowd.items = app.crowd.items.filter(x => x !== it)
    recordLine(app, app.genome, adult, mate)
    adopt(adult, from, 'Breed').then(() => { from.removeFromParent(); spawn() })
    return true
  }
  spawn()
  return {
    close: () => { token++; app.crowd.clear(); app.clickHook = null; app.still = false; app.frameCrowd = false },
    get brood() { return brood }
  }
}

/** Add a generation to the family line strip. */
export function recordLine(app, parent, child, mate) {
  const line = app.lineage ??= []
  if (!line.length) line.push({ genome: parent })
  line.push({ genome: child, mate })
  drawLine(app)
}

function drawLine(app) {
  const box = document.getElementById('lineage'), line = app.lineage
  box.hidden = line.length < 2
  box.replaceChildren()
  line.forEach((g, i) => {
    const img = el('img', { alt: '' })
    const b = el('button.gen' + (i === line.length - 1 ? '.on' : ''), { title: g.genome.name?.common ?? g.genome.clade, onclick: () => {
      for (const x of box.children) x.classList.toggle('on', x === b)
      import('../main.js').then(m => { m.commit(g.genome, 'Family line'); m.show(g.genome, { reason: 'undo' }) })
    } }, img)
    box.append(b)
    g.url ??= app.builder.send({ type: 'thumb', genome: g.genome, quality: 'far', w: 116, h: 84, view: 'side', lane: 'thumb:line:' + i }).then(r => r?.image && imageURL(r.image))
    g.url.then(u => { if (u) img.src = u })
  })
  box.scrollLeft = box.scrollWidth
}
