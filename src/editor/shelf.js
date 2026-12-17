// The parts shelf: parts a person can drop on this animal, each one already grown in the animal's
// own style and colours, because each is a command on this design (the thumbnail is the whole
// animal wearing it, framed on the part). Where a part lands decides where it roots.

import { MODULES, modulesFor, fitOf } from '../wild/modules/index.js'
import { TAILS } from '../clades/kit/tails.js'
import { HORN_SETS } from '../clades/kit/ornaments.js'
import { apply } from './ops.js'
import { jobOf, limbKeys } from './anatomy.js'

const WALKERS = ['quadruped', 'biped', 'hexapod', 'octopod', 'centaur', 'segmented', 'flier']
const HEADS = ['predator', 'grazer', 'shovel', 'serpent', 'flat', 'casque', 'round', 'insect', 'turret', 'dome']

/**
 * Shelf items for a design, grouped by where they root.
 * Each item: { id, label, root: 'head'|'back'|'rump'|'trunk'|'body', cmd, design } where design is the
 * animal wearing it, ready to grow for a thumbnail. Items that would not grow are left out.
 * @param {object} d
 * @param {object} [o]  { only: a root to list, limit per root }
 */
export function shelf(d, { only, limit = 8 } = {}) {
  const out = [], add = (root, id, label, cmd) => {
    if (only && root !== only) return
    if (out.filter(x => x.root === root).length >= limit) return
    const r = apply(d, cmd)
    if (!r.error && r.changed) out.push({ id, label, root, cmd, design: r.design })
  }
  // on the head
  const horns = (d.ornaments ?? []).find(o => o.kind === 'horns')
  if (d.head) for (const t of Object.keys(HORN_SETS)) if (horns?.type !== t) add('head', 'horns:' + t, `${t} horns`, horns ? { op: 'setType', part: 'horns', type: t } : { op: 'addOrnament', kind: 'horns', type: t })
  if (d.head && !(d.ornaments ?? []).some(o => o.kind === 'crest')) add('head', 'crest', 'crest', { op: 'addOrnament', kind: 'crest' })
  if (d.head) for (const f of HEADS) if (f !== d.head.family) add('head', 'head:' + f, `${f} head`, { op: 'setType', part: 'head', type: f })
  // along the back
  for (const k of ['sail', 'plates', 'spines', 'glow']) if (!(d.ornaments ?? []).some(o => o.kind === k)) add('back', k, k === 'plates' ? 'back plates' : k, { op: 'addOrnament', kind: k })
  // at the rump
  if (d.tail || WALKERS.includes(d.plan)) for (const t of Object.keys(TAILS)) if (d.tail?.type !== t && !(d.plan === 'biped' && t === 'stinger')) add('rump', 'tail:' + t, `${t} tail`, { op: 'setType', part: 'tail', type: t })
  // on the trunk: limb pairs, rooted where they are dropped
  if (WALKERS.includes(d.plan)) for (const job of ['leg', 'arm', 'wing', 'tentacle', 'flipper']) add('trunk', 'limbs:' + job, `pair of ${job}s`, { op: 'addLimbs', job })
  // whole kinds of anatomy from the module library, those that suit this animal
  for (const slot of ['armour', 'crest', 'organ', 'covering', 'head', 'tail', 'torso']) {
    for (const m of modulesFor(slot)) {
      if (d.modules?.some(u => u.id === m.id)) continue
      if (fitOf(m, d) < 0.15) continue
      add(slot === 'head' || slot === 'crest' ? 'head' : slot === 'tail' ? 'rump' : 'body', 'module:' + m.id, m.id.replace(/-/g, ' '), { op: 'swapModule', slot, id: m.id })
    }
  }
  return out
}

/**
 * The command for dropping a shelf item at a place on the body. `at` is where it landed along the
 * trunk, 0 at the rump to 1 at the shoulders (for limb pairs); other items root at their own place.
 * @param {object} item  a shelf item
 * @param {object} [where]  { at }
 */
export function dropCommand(item, where = {}) {
  if (item.cmd.op === 'addLimbs' && Number.isFinite(where.at)) return { ...item.cmd, at: Math.min(0.88, Math.max(0.12, where.at)) }
  return item.cmd
}

/** The limb keys of a design whose job is `job`, for badges and menus. */
export function limbsWithJob(d, job) {
  return limbKeys(d).filter((k, i) => jobOf(d.limbs[i]) === job)
}

export { MODULES }
