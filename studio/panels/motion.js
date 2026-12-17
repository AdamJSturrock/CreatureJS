// Motion: how fast it goes, what it does, and its voice.

import { el, h2, h3, slider, note } from '../ui.js'
import { edit } from './edit.js'

const GEARS = ['Standing', 'Walking', 'Trotting', 'Running']
const NICE = { call: 'Call', bite: 'Bite', strike: 'Strike', startle: 'Startle', threat: 'Threat', eat: 'Graze', drink: 'Drink', sniff: 'Sniff', sleep: 'Sleep', wake: 'Wake', hurt: 'Flinch', die: 'Collapse', signature: 'Display' }

export function open(app, root) {
  const render = () => {
    root.replaceChildren()
    const c = app.creature
    if (!c) return
    root.append(h2('Motion'))
    root.append(slider({ label: 'Pace', value: app.pace ?? 1, min: 0, max: 3, step: 0.01, format: v => GEARS[Math.round(v)] ?? GEARS[1], oninput: v => setPace(app, v) }))
    const acts = c.motion.actions ?? []
    if (acts.length) {
      root.append(h3('Actions'))
      const grid = el('div.actions')
      for (const a of acts) grid.append(el('button.btn', { onclick: () => act(app, a) }, NICE[a] ?? a.replace(/^./, s => s.toUpperCase())))
      root.append(grid)
    } else root.append(note('This body has no actions yet.'))
    const d = app.genome.skin?.design
    if (d) root.append(h3('Temper'), slider({ label: 'Calm to fierce', value: d.temper ?? d.head?.temper ?? 0.5, min: 0, max: 1, step: 0.01,
      format: v => v < 0.3 ? 'Calm' : v < 0.7 ? 'Wary' : 'Fierce', onchange: v => edit(app, { op: 'setTemper', value: v }) }))
    root.append(h3('Voice'))
    const kinds = ['call', 'threat', 'chirp', 'hurt']
    const grid = el('div.actions')
    for (const k of kinds) grid.append(el('button.btn', { onclick: () => { app.voice.unlock(); app.voice.play(k) } }, { call: 'Call', threat: 'Warning', chirp: 'Chirp', hurt: 'Cry' }[k]))
    root.append(grid)
  }
  render()
  const off = app.on('creature', c => { if (c.motion.actions?.length !== root.querySelectorAll('.actions')[0]?.children.length) render() })
  return { close: off }
}

/** Pace from 0 standing to 3 running, as a speed between the body's own gears. */
export function setPace(app, v) {
  app.pace = v
  app.still = v < 0.05
  app.speed = v <= 1 ? v : v <= 2 ? 1 + (v - 1) * 1.6 : 2.6 + (v - 2) * 2.4
}

/** Play an action, with its sound when it has one. */
export function act(app, name) {
  const c = app.creature
  if (!c) return
  app.voice.unlock()
  c.play(name).catch(() => {})
  const sound = { call: 'call', threat: 'threat', hurt: 'hurt', startle: 'chirp', die: 'hurt', bite: 'threat', strike: 'threat' }[name]
  if (sound) setTimeout(() => app.voice.play(sound), name === 'call' ? 350 : 120)
}
