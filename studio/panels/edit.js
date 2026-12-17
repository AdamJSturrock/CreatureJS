// Edit: every part of a wild animal, with its job, and the edits that cannot be
// done by pulling the body: longer, thicker, bend, another kind, roll this part,
// keep it. Edits are src/editor commands, so each one keeps the animal able to live
// and can be undone, replayed or sent by an agent.

import { el, h2, h3, note } from '../ui.js'
import { apply, labelOf, partsOf, limbIndex, JOBS } from '../../src/editor/index.js'
import { wildGenome } from '../../src/wild/design.js'
import { show, commit, flash, freshSeed } from '../main.js'

const designOf = g => g?.skin?.design ?? null
const ORNAMENTS = ['horns', 'sail', 'plates', 'spines', 'crest', 'glow']
const JOB_LIST = ['leg', 'arm', 'wing', 'flipper', 'tentacle']

/**
 * Run an editor command on the animal on stage. Returns the result of apply().
 * @param {object} app
 * @param {object} cmd  { op, ...arguments } as in src/editor/ops.js COMMANDS
 */
export function edit(app, cmd) {
  const g = app.genome, d = designOf(g)
  if (!d) { flash('Only wild animals can be edited part by part.'); return null }
  const r = apply(d, cmd)
  if (r.error) { flash(r.error, 3200); return r }
  if (!r.changed) { flash('Nothing to change there.'); return r }
  const next = wildGenome(r.design, { name: g.name, age: g.age, sex: g.sex, axes: g.axes, genes: g.genes, temper: g.temper })
  if (cmd.op !== 'resize') next.size = g.size
  commit(next, labelOf(cmd, d))
  show(next, { reason: 'edit' })
  flash(r.notes[0] ?? labelOf(cmd, d), 2600)
  return r
}

export function open(app, root) {
  let open = null
  const render = () => {
    root.replaceChildren()
    const d = designOf(app.genome)
    root.append(h2('Edit'))
    if (!d) { root.append(note('This animal is one of the painted families. Press New animal for a wild one to edit part by part.')); return }
    const keep = new Set(d.keep ?? [])
    const list = el('div.partlist')
    for (const p of partsOf(d)) {
      if (p.kind === 'module') continue
      const kept = keep.has(p.key), isOpen = open === p.key
      const row = el('div.part' + (isOpen ? '.open' : ''))
      const head = el('button.part-head', { onclick: () => { open = isOpen ? null : p.key; render() } },
        el('span.part-name', {}, cap(p.label)),
        p.job ? el('span.badge', { title: JOBS[p.job]?.about ?? '' }, p.job) : null,
        kept ? el('span.badge.kept', {}, 'kept') : null)
      row.append(head)
      if (isOpen) row.append(tools(app, d, p, kept))
      list.append(row)
    }
    root.append(list)
    root.append(h3('Add'), el('div.actions',
      el('button.btn', { onclick: () => edit(app, { op: 'addLimbs', at: 0.55 }) }, 'Pair of legs'),
      el('button.btn', { onclick: () => edit(app, { op: 'addLimbs', at: 0.85, job: 'arm' }) }, 'Pair of arms'),
      el('button.btn', { onclick: () => edit(app, { op: 'addLimbs', at: 0.8, job: 'wing' }) }, 'Pair of wings'),
      el('button.btn', { onclick: () => edit(app, { op: 'addSegment', part: 'body', count: 1 }) }, 'Body segment')),
    el('div.chips', { style: { marginTop: '8px' } }, ...ORNAMENTS.filter(k => !(d.ornaments ?? []).some(o => o.kind === k))
      .map(k => el('button.chip', { onclick: () => edit(app, { op: 'addOrnament', kind: k }) }, '+ ' + k))))
    root.append(note(keep.size ? `Space rolls a new animal and keeps the ${[...keep].join(', ')}.` : 'Keep a part, then press Space: a new animal grows round it.'))
  }
  render()
  const off = app.on('genome', ({ reason }) => { if (reason !== 'drag') render() })
  return { close: off }
}

function tools(app, d, p, kept) {
  const part = p.key, box = el('div.part-tools')
  const pair = (a, b) => el('div.pair', {}, a, b)
  const step = (op, by, label) => el('button.btn', { onclick: () => edit(app, { op, part, by }) }, label)
  if (p.kind !== 'skin') {
    box.append(pair(step('setLength', 0.85, 'Shorter'), step('setLength', 1.18, 'Longer')))
    if (p.kind !== 'ornament' || part === 'horns') box.append(pair(step('setThickness', 0.85, 'Slimmer'), step('setThickness', 1.18, 'Thicker')))
    if (p.kind === 'limb' || p.kind === 'tail' || p.kind === 'neck' || part === 'horns') box.append(pair(step('bendJoint', -0.15, 'Straighter'), step('bendJoint', 0.15, 'More bent')))
  }
  if (p.kind === 'limb' && !['arms', 'tentacles', 'fins'].includes(part)) {
    box.append(el('div.chips', {}, ...JOB_LIST.map(j => el('button.chip' + (p.job === j ? '.on' : ''), { onclick: () => edit(app, { op: 'setJob', part, job: j }) }, j))))
    box.append(pair(
      el('button.btn', { onclick: () => edit(app, { op: 'moveLimb', part, at: Math.max(0, (limbAt(d, part) ?? 0.5) - 0.12) }) }, 'Move back'),
      el('button.btn', { onclick: () => edit(app, { op: 'moveLimb', part, at: Math.min(1, (limbAt(d, part) ?? 0.5) + 0.12) }) }, 'Move forward')))
    box.append(el('button.btn.wide', { onclick: () => edit(app, { op: 'removeLimbs', part }) }, 'Remove this pair'))
  }
  if (p.kind === 'ornament') box.append(el('button.btn.wide', { onclick: () => edit(app, { op: 'removeOrnament', kind: part }) }, 'Remove'))
  box.append(pair(
    el('button.btn', { onclick: () => edit(app, { op: 'randomize', part, seed: freshSeed() % 100000 }) }, 'Roll this part'),
    el('button.btn' + (kept ? '.primary' : ''), { onclick: () => edit(app, { op: 'keep', part, on: !kept }) }, kept ? 'Kept' : 'Keep')))
  return box
}

// Where a limb pair sits along the trunk, 0 rump to 1 shoulders.
function limbAt(d, key) {
  const l = d.limbs?.[limbIndex(d, key)]
  if (!l) return null
  return typeof l.at === 'number' ? l.at : { hind: 0.15, mid: 0.5, fore: 0.85 }[l.at] ?? 0.5
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
