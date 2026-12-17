// Did an edit show? Some bodies are grown whole by one module that shapes a part itself, and a body
// has room for only so many added shapes, so a valid edit can grow the same animal. Comparing the
// plans grown before and after it tells, and says why in one line, with what would work instead.

import { partLabel } from './anatomy.js'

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
  const dropped = (after.info?.shapes ?? []).filter(s => s.dropped)
  const what = cmd.kind ?? (cmd.part ? partLabel(design, cmd.part) : 'that')
  if (dropped.some(s => s.by === 'ornaments')) return `This body has no room for more ornaments; take one off to add ${what}`
  const mod = dropped.find(s => s.by.startsWith('module:'))
  if (mod) return `This body has no room for the ${mod.by.slice(7).replace(/-/g, ' ')}; take an ornament off first`
  const whole = design.modules?.find(u => u.slot === 'whole')?.id
  if (whole) return `The ${whole.replace(/-/g, ' ')} body shapes the ${what} itself; choose Free body to change it`
  return 'Too small a change to see at this size; pull further'
}
