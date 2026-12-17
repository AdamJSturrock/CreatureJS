// Size: one logarithmic control from 3 cm to 100 m, with something of known
// size standing beside the animal. Allometry rebuilds the body as it grows:
// big animals get thicker legs, smaller eyes, slower steps.

import { el, slider, h2, h3 } from '../ui.js'
import { CLADES } from '../../src/genome/genome.js'
import { measurePlan } from '../../src/genome/fieldGuide.js'
import { show, commit } from '../main.js'
import { fmtSize, fmtMass } from '../naming.js'
import { compare } from '../scale.js'

const LO = 0.03, HI = 100
const toSize = v => LO * (HI / LO) ** v
const toFrac = s => Math.log(s / LO) / Math.log(HI / LO)

export function open(app, root) {
  const clade = CLADES.get(app.genome.clade), range = clade.size
  app.figures.on = true
  app.still = true
  const big = el('div.big-number'), versus = el('div.versus')
  const a = toFrac(range.min) * 100, b = toFrac(range.max) * 100
  const live = () => structuredClone(app.genome)
  const size = slider({
    label: 'Size', value: toFrac(app.genome.size), step: 0.001, format: v => fmtSize(clamp(toSize(v))),
    oninput: v => { const g = live(); g.size = round(clamp(toSize(v))); text(g); show(g, { reason: 'drag' }) },
    onchange: v => { const g = live(); g.size = round(clamp(toSize(v))); commit(g, 'Size'); show(g, { reason: 'edit' }) }
  })
  // The clade's natural range is the bright part of the track.
  size.input.style.background = `linear-gradient(90deg, transparent ${a}%, rgba(215,178,124,0.16) ${a}%, rgba(215,178,124,0.16) ${b}%, transparent ${b}%)`
  size.input.style.borderRadius = '3px'
  const ticks = el('div.size-ruler', {}, el('div.ticks', {}, ...['3 cm', '30 cm', '3 m', '30 m', '100 m'].map(t => el('span', {}, t))))
  const age = slider({
    label: 'Age', value: app.genome.age, step: 0.01, format: v => v < 0.2 ? 'Newborn' : v < 0.45 ? 'Young' : v < 0.8 ? 'Adult' : 'Old',
    oninput: v => { const g = live(); g.age = Math.round(v * 100) / 100; show(g, { reason: 'drag' }) },
    onchange: v => { const g = live(); g.age = Math.round(v * 100) / 100; commit(g, 'Age'); show(g, { reason: 'edit' }) }
  })
  root.append(h2('Size'), big, versus, size, ticks, h3('Growth'), age)
  const text = g => {
    big.replaceChildren(fmtSize(g.size), el('small', {}, { length: 'long', height: 'tall', span: 'across' }[clade.measure ?? 'length'] ?? 'long'))
    let mass = ''
    try { if (app.plan && Math.abs(app.plan.size - g.size) / g.size < 0.01) mass = ' · ' + fmtMass(measurePlan(app.plan).mass) } catch { mass = '' }
    versus.textContent = compare(g.size) + mass
  }
  const clamp = s => Math.min(range.max, Math.max(range.min, s))
  const round = s => +s.toPrecision(3)
  text(app.genome)
  app.setSizeFraction = v => { const g = live(); g.size = round(clamp(toSize(v))); size.set(v); text(g); commit(g, 'Size'); return show(g, { reason: 'edit' }) }
  const off = app.on('creature', c => { text(c.genome); if (document.activeElement !== size.input) size.set(toFrac(c.genome.size)) })
  return { close: () => { off(); app.figures.on = false; app.still = false } }
}

