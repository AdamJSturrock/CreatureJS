// Did an edit show? Some bodies are grown whole by one module that shapes a part itself, and a body
// has room for only so many added shapes, so a valid edit can grow the same animal. Comparing the
// plans grown before and after it tells, and says why in one line, with what would work instead.

import { partLabel } from './anatomy.js'
import { apply } from './ops.js'

const r = (v, p) => Math.round(v / p.size * 400)

/**
 * A fingerprint of everything visible in a plan, relative to its size: joints, chains, masses,
 * carves and parts. Equal fingerprints grow the same animal.
 * @param {object} plan
 * @returns {string}
 */
export function shapeSig(plan) {
  let s = `${plan.joints.length}:${plan.chains.length}:${plan.parts.length}:${plan.masses.length}:${plan.carves.length};`
  for (const j of plan.joints) s += r(j.pos[0], plan) + ',' + r(j.pos[1], plan) + ',' + r(j.pos[2], plan) + ';'
  for (const m of [...plan.masses, ...plan.carves]) s += r(m.c[0], plan) + ',' + r(m.c[1], plan) + ',' + r(m.c[2], plan) + ',' + r(m.r[0], plan) + ';'
  for (const p of plan.parts) s += p.kind + (p.at ? r(p.at[1], plan) : '') + ';'
  return s
}

/**
 * Why an edit did not show, or null when it did.
 * @param {object} design  the design after the edit
 * @param {object} before  the plan grown before it
 * @param {object} after   the plan grown after it
 * @param {object} [cmd]   the command, for the part's name
 * @returns {string|null}
 */
export function explain(design, before, after, cmd = {}) {
  if (shapeSig(before) !== shapeSig(after)) return null
  const shapes = after.info?.shapes ?? [], dropped = shapes.filter(s => s.dropped)
  const what = cmd.kind ?? (cmd.part ? partLabel(design, cmd.part) : null)
  const fix = remedy(design, after)
  const takeOff = fix ? `take off the ${fix.id.replace(/-/g, ' ')} to make room` : 'take an ornament off to make room'
  if (dropped.some(s => s.by === 'ornaments')) return `No room on this body for its ornaments${what ? ` and ${what}` : ''}; ${takeOff}`
  const mod = dropped.find(s => s.by.startsWith('module:'))
  if (mod) return `No room on this body for the ${mod.by.slice(7).replace(/-/g, ' ')}; ${takeOff}`
  const whole = design.modules?.find(u => u.slot === 'whole')?.id
  if (whole) return `The ${whole.replace(/-/g, ' ')} body shapes ${what ? `its ${what}` : 'that'} itself; choose Free body to change it`
  return 'Too small a change to see at this size; pull further'
}

// Slots whose modules dress a body rather than build it, most easily spared first.
const SPARE = ['covering', 'organ', 'armour', 'crest', 'foot']

/**
 * When an edit found no room on the body, the module to take off to make room: the one in a
 * dressing slot (covering, organ, armour, crest, foot) that spends the most added shapes.
 * @param {object} design
 * @param {object} plan  the plan grown with the edit
 * @returns {{ op: 'swapModule', slot: string, id: string }|null} the command that takes it off (id is the module going)
 */
export function remedy(design, plan) {
  const shapes = plan.info?.shapes ?? []
  if (!shapes.some(s => s.dropped)) return null
  let best = null
  for (const s of shapes) {
    if (!s.by.startsWith('module:') || s.dropped) continue
    const u = design.modules?.find(x => 'module:' + x.id === s.by)
    if (!u || !SPARE.includes(u.slot)) continue
    const cost = s.masses + s.carves
    if (!best || cost > best.cost) best = { cost, slot: u.slot, id: u.id }
  }
  return best && { op: 'swapModule', slot: best.slot, id: best.id }
}

/**
 * Grow an edited design, and when the edit found no room on the body, take off the heaviest
 * dressing modules one at a time (at most three) until it fits.
 * @param {object} design  the edited design
 * @param {(d: object) => object} grow  grows a design into a plan
 * @returns {{ design: object, plan: object, notes: string[] }}
 */
export function makeRoom(design, grow) {
  let d = design, plan = grow(d)
  const notes = []
  for (let k = 0; k < 3; k++) {
    const fix = remedy(d, plan)
    if (!fix) break
    const r = apply(d, { op: 'swapModule', slot: fix.slot, id: null })
    if (r.error) break
    d = r.design; plan = grow(d)
    notes.push(`Took off the ${fix.id.replace(/-/g, ' ')} to make room.`)
  }
  return { design: d, plan, notes }
}
