// Roll a new animal round the parts a person keeps. This joins the random generator and the editor:
// roll, keep what you love, roll again. The kept parts fix what they need (kept legs keep the body
// plan, a kept head keeps its face), the inventor makes the rest from the seed, and the kept parts
// are grafted on.

import { wild } from '../wild/judge.js'
import { validateDesign } from '../wild/design.js'
import { MODULES, fitOf } from '../wild/modules/index.js'
import { TAILS } from '../clades/kit/tails.js'
import { limbKeys, limbIndex, partLabel } from './anatomy.js'
import { apply } from './ops.js'

const copy = x => JSON.parse(JSON.stringify(x))
const WALKERS = ['quadruped', 'biped', 'hexapod', 'octopod', 'centaur', 'segmented', 'flier']

/**
 * A new wild animal for `seed` that keeps the parts listed in design.keep.
 * @param {object} d  the current design; d.keep lists part keys (see anatomy.partsOf), plus 'life'
 * @param {number|string} seed
 * @returns {{ design: object, notes: string[] }}
 */
export function rollKept(d, seed) {
  const keep = d.keep ?? []
  if (!keep.length) return { design: wild(seed), notes: [] }
  // a kept part keeps the module that shapes it
  const also = { head: 'module:head', tail: 'module:tail', body: 'module:torso', skin: 'module:covering' }
  const all = [...keep]
  for (const k of keep) if (also[k] && d.modules?.some(u => 'module:' + u.slot === also[k]) && !all.includes(also[k])) all.push(also[k])
  const wish = {}, notes = []
  const limbs = keep.filter(k => limbIndex(d, k) >= 0 || ['arms', 'tentacles', 'fins'].includes(k))
  if (keep.includes('life')) Object.assign(wish, { home: d.life?.home, domain: d.domain, diet: d.diet, hunt: d.life?.hunt, defend: d.life?.defend, sense: d.life?.sense, social: d.life?.social, active: d.life?.active })
  // kept limbs or a kept body hold the body plan, so the rest can grow round them
  if (limbs.length || keep.includes('body')) {
    Object.assign(wish, { plan: d.plan, domain: d.domain })
    if (WALKERS.includes(d.plan)) wish.legs = d.legs
  }
  if (keep.includes('body')) wish.size = d.size
  if (keep.includes('skin')) wish.covering = d.skin?.covering
  const n = wild(seed, clean(wish))
  const graft = (label, fn) => {
    const before = copy(n)
    try { fn() } catch { /* a part that cannot go on is left off */ }
    if (validateDesign(n).length) { Object.assign(n, before); for (const k of Object.keys(n)) if (!(k in before)) delete n[k]; notes.push(`The ${label} could not go on this body.`) }
  }
  for (const k of all) {
    const label = partLabel(d, k)
    if (k === 'head') graft(label, () => { n.head = copy(d.head) })
    else if (k === 'neck') graft(label, () => { if (n.neck) n.neck = copy(d.neck) })
    else if (k === 'tail') graft(label, () => {
      if (!d.tail) { n.tail = null; return }
      if (!(TAILS[d.tail.type] || n.plan === d.plan)) throw new Error('tail does not fit')
      n.tail = copy(d.tail)
    })
    else if (k === 'body') graft(label, () => {
      if (d.torso) n.torso = copy(d.torso)
      if (d.body) n.body = copy(d.body)
      n.size = d.size
    })
    else if (k === 'skin') graft(label, () => { n.skin = copy(d.skin) })
    else if (limbIndex(d, k) >= 0) graft(label, () => {
      const i = limbIndex(d, k), l = d.limbs[i], at = l.at
      const j = n.limbs.findIndex(o => o.at === at || (typeof at === 'number' && typeof o.at === 'number' && Math.abs(o.at - at) < 0.12))
      if (j >= 0) n.limbs[j] = copy(l)
      else n.limbs.push(copy(l))
      // standing legs share the body's height
      if (l.job === 'leg') { n.legLength = d.legLength; n.crouch = d.crouch }
    })
    else if (k === 'arms' || k === 'tentacles' || k === 'fins') graft(label, () => { n.body = copy(d.body) })
    else if (k.startsWith('module:')) graft(label, () => {
      const u = d.modules?.find(x => x.slot === k.slice(7))
      if (!u) return
      const m = MODULES.get(u.id)
      if (!m || fitOf(m, n) <= 0) throw new Error('module does not fit')
      n.modules = (n.modules ?? []).filter(x => x.slot !== u.slot && !(u.hero && x.hero))
      n.modules.push(copy(u))
      if (u.hero) n.hero = u.id
    })
    else if (d.ornaments?.some(o => o.kind === k)) graft(label, () => {
      n.ornaments = [copy(d.ornaments.find(o => o.kind === k)), ...(n.ornaments ?? []).filter(o => o.kind !== k)].slice(0, 3)
      if (!n.modules?.some(u => u.hero)) n.hero = k
    })
  }
  n.keep = keep.slice()
  // let the editor's rules settle the grafted body (biped balance, leg strength, plan)
  const settled = apply(n, { op: 'resize', size: n.size })
  const out = settled.error ? n : settled.design
  return { design: out, notes: [...notes, ...settled.notes] }
}

const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))

export { limbKeys }
