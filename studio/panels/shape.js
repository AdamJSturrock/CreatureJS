// Shape: pick a body part, then its few genes as sliders and its choices
// (feet kinds, horn kinds, head families, tails) as pictures.

import { el, slider, h2, h3, note } from '../ui.js'
import { groupsOf, BY_ID } from '../parts.js'
import { Handles, fmt } from '../handles.js'
import { show, commit } from '../main.js'
import { imageURL } from '../builder.js'

const thumbs = new Map()

export function open(app, root) {
  let off = []
  const render = () => {
    root.replaceChildren()
    const c = app.creature
    if (!c) return
    const id = app.pick?.selected, groups = groupsOf(c.plan)
    root.append(h2(id ? BY_ID[id].label : 'Shape'))
    const parts = el('div.parts')
    for (const g of groups) {
      if (!Handles.genesOf(c.genome.clade, g.id).length) continue
      parts.append(el('button.chip' + (g.id === id ? '.on' : ''), { onclick: () => app.pick?.select(g.id === id ? null : g.id) }, g.label))
    }
    root.append(parts)
    if (!id) { root.append(note('Choose a part here or on the animal, then drag the beads on its body or the sliders below.')); return }
    const genes = Handles.genesOf(c.genome.clade, id)
    const nums = genes.filter(d => d.kind !== 'choice'), picks = genes.filter(d => d.kind === 'choice')
    for (const d of nums) {
      const live = structuredClone(app.genome)
      root.append(slider({
        label: d.label, value: app.genome.genes[d.id], step: d.kind === 'count' ? 1 / Math.max(1, d.max - d.min) / 2 : 0.001, format: v => fmt(d, v),
        oninput: v => { live.genes[d.id] = v; show(live, { reason: 'drag' }) },
        onchange: v => { const g = structuredClone(app.genome); g.genes[d.id] = v; commit(g, d.label); show(g, { reason: 'edit' }) }
      }))
    }
    for (const d of picks) {
      root.append(h3(d.label))
      const grid = el('div.thumbs')
      const n = d.options.length, cur = Math.min(n - 1, Math.floor(app.genome.genes[d.id] * n))
      d.options.forEach((opt, i) => {
        const img = el('img', { alt: String(opt) }), tile = el('button.thumb.wait' + (i === cur ? '.on' : ''), {
          title: String(opt),
          onclick: () => { const g = structuredClone(app.genome); g.genes[d.id] = (i + 0.5) / n; commit(g, `${d.label}: ${opt}`); show(g, { reason: 'edit' }) }
        }, img, el('span', {}, nice(opt)))
        grid.append(tile)
        picture(app, c, d.id, (i + 0.5) / n, groups.find(g => g.id === id)).then(url => { if (url) { img.src = url; tile.classList.remove('wait') } })
      })
      root.append(grid)
    }
  }
  render()
  off.push(app.on('select', render))
  let last = app.genome
  off.push(app.on('creature', () => { if (app.genome !== last) { last = app.genome; if (!app.handles?.dragging && !root.contains(document.activeElement)) render() } }))
  return { close: () => off.forEach(f => f()) }
}

const nice = s => String(s).replace(/[-_]/g, ' ')

// A small specimen picture of the animal with one choice changed, framed on the part.
async function picture(app, c, geneId, value, group) {
  const g = structuredClone(app.genome)
  g.genes[geneId] = value
  const key = JSON.stringify([g, group?.id])
  if (thumbs.has(key)) return thumbs.get(key)
  const focus = group ? { chains: [...group.chains, ...group.parts.map(p => c.plan.parts[p].chain)] } : null
  const p = app.builder.send({ type: 'thumb', genome: g, quality: 'far', w: 180, h: 124, view: 'quarter', focus, lane: 'thumb:' + key }).then(r => r?.image ? imageURL(r.image) : null)
  thumbs.set(key, p)
  return p
}
