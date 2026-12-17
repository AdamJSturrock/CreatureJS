// Skin: colour scheme, markings and covering. Each is a field of genome.skin.

import { el, h2, h3, slider, chips } from '../ui.js'
import { SCHEMES, schemesFor } from '../../src/skin/palette.js'
import { PRIMARY, PATTERNS } from '../../src/skin/patterns.js'
import { COVERINGS } from '../../src/skin/coverings.js'
import { oklch, toHex } from '../../src/skin/color.js'
import { mediumOf } from '../naming.js'
import { show, commit } from '../main.js'
import { edit } from './edit.js'

const nice = s => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase())
const hex = lch => '#' + toHex(oklch(...lch)).toString(16).padStart(6, '0')
// The swatch of a scheme: back, flank, belly and its one accent.
function swatch(name) {
  const S = SCHEMES[name], role = r => { const v = S[r]; return v ? [v[0], v[1], v[2] ?? S.hue] : [0.5, 0, 0] }
  return ['dorsal', 'flank', 'ventral', 'accent'].map(r => hex(role(r)))
}

export function open(app, root) {
  const render = () => {
    root.replaceChildren()
    const g = app.genome, painted = app.creature?.mesh.geometry.userData.painted
    const medium = mediumOf(g)
    const scheme = g.skin.design?.skin?.scheme ?? g.skin.scheme ?? painted?.palette?.scheme
    const d = g.skin?.design
    // A wild animal keeps its skin in its design: change it there, through the editor's commands.
    const OPS = { scheme: v => ({ op: 'paint', scheme: v }), pattern: v => ({ op: 'setPattern', pattern: v }), covering: v => ({ op: 'setCovering', covering: v }) }
    const set = (patch, label) => {
      const [k, v] = Object.entries(patch)[0]
      if (d && OPS[k]) { edit(app, OPS[k](v)); return }
      const n = structuredClone(app.genome); n.skin = { ...n.skin, ...patch }; commit(n, label); show(n, { reason: 'edit' })
    }
    root.append(h2('Skin'), h3('Colour'))
    const grid = el('div.thumbs', { style: { gridTemplateColumns: 'repeat(4, 1fr)' } })
    const names = [...schemesFor(medium), ...Object.keys(SCHEMES).filter(k => !schemesFor(medium).includes(k))]
    for (const name of names) {
      const sw = swatch(name)
      const b = el('button.thumb' + (name === scheme ? '.on' : ''), { title: SCHEMES[name].about, onclick: () => set({ scheme: name }, `Colour: ${name}`), style: { aspectRatio: '1.3', background: `linear-gradient(180deg, ${sw[0]} 0 38%, ${sw[1]} 38% 70%, ${sw[2]} 70%)` } },
        el('i', { style: { position: 'absolute', right: '6px', top: '6px', width: '7px', height: '7px', borderRadius: '50%', background: sw[3] } }), el('span', {}, nice(name)))
      grid.append(b)
    }
    root.append(grid)
    const layers = app.creature?.studio?.info?.layers ?? []
    const given = g.skin.design?.skin?.pattern ?? g.skin.pattern
    const pattern = typeof given === 'string' ? given : layers[0]?.kind ?? (layers.length ? null : 'none')
    root.append(h3('Markings'), chips([{ id: 'none', label: 'None' }, ...PRIMARY.filter(k => PATTERNS[k]).map(k => ({ id: k, label: nice(k) }))], pattern, id => set({ pattern: id }, `Markings: ${id}`)))
    const cv = g.skin.design?.skin?.covering ?? g.skin.covering
    const cover = typeof cv === 'string' ? cv : painted?.covering?.name
    root.append(h3('Covering'), chips(Object.keys(COVERINGS).map(k => ({ id: k, label: nice(k) })), cover, id => set({ covering: id }, `Covering: ${id}`)))
    // How alien the skin may be: 0 could live on Earth, 0.5 alien but believable, 1 impossible materials.
    const strange = g.skin.strange ?? g.strange ?? d?.strange ?? 0.5
    root.append(h3('Strangeness'), slider({ label: 'Earthly to impossible', value: strange, min: 0, max: 1, step: 0.05,
      format: v => v < 0.25 ? 'Earthly' : v < 0.6 ? 'Alien' : v < 0.85 ? 'Uncanny' : 'Impossible',
      onchange: v => { app.strange = v; const n = structuredClone(app.genome); n.skin = { ...n.skin, strange: v }; commit(n, 'Strangeness'); show(n, { reason: 'edit' }) } }))
    root.append(h3('Tint'), slider({ label: 'Hue shift', value: g.skin.hueShift ?? 0, min: -40, max: 40, step: 1, format: v => `${v > 0 ? '+' : ''}${v}°`,
      onchange: v => set({ hueShift: v }, 'Hue shift') }))
  }
  render()
  let last = app.genome
  const off = app.on('creature', () => { if (app.genome !== last) { last = app.genome; render() } })
  return { close: off }
}
