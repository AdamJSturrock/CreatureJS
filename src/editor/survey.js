// Every Add button and every job change on animals of every body plan, grown and compared: does each
// edit show on the body, or say in one line why not? The answer for each is 'works', 'says' (refused
// with a reason, before or after growing) or 'broken' (the body did not change and nothing was said).
//
//   import { surveyEdits } from 'creaturejs/src/editor/survey.js'
//   const rows = surveyEdits(designs, grow)   // grow(design) -> plan

import { apply } from './ops.js'
import { limbKeys, jobOf } from './anatomy.js'
import { explain, shapeSig, makeRoom } from './verify.js'

/** The Add buttons of the Studio's Edit panel, as commands. */
export const ADDS = [
  ['Pair of legs', { op: 'addLimbs', at: 0.55 }], ['Pair of arms', { op: 'addLimbs', at: 0.85, job: 'arm' }],
  ['Pair of wings', { op: 'addLimbs', at: 0.8, job: 'wing' }], ['Body segment', { op: 'addSegment', part: 'body', count: 1 }],
  ...['horns', 'sail', 'plates', 'spines', 'crest', 'glow'].map(k => ['+ ' + k, { op: 'addOrnament', kind: k }])
]
const JOBS = ['leg', 'arm', 'wing', 'flipper', 'tentacle']

/**
 * Survey edits on designs.
 * @param {object[]} designs
 * @param {(d: object) => object} grow  grows a design into a plan
 * @param {object} [o]  { jobs: true to try every job on every limb too }
 * @returns {Array<{ animal, action, result: 'works'|'says'|'broken', message }>}
 */
export function surveyEdits(designs, grow, { jobs = true } = {}) {
  const rows = []
  for (const d of designs) {
    const plan0 = grow(d), base = shapeSig(plan0), animal = `${d.plan} ${d.seed ?? d.id}`
    const acts = [...ADDS]
    if (jobs) for (const k of limbKeys(d)) for (const j of JOBS) if (jobOf(d.limbs[limbKeys(d).indexOf(k)]) !== j) acts.push([`${k} → ${j}`, { op: 'setJob', part: k, job: j }])
    for (const [action, cmd] of acts) {
      const r = apply(d, cmd)
      if (r.error) { rows.push({ animal, action, result: r.error.length < 160 ? 'says' : 'broken', message: r.error }); continue }
      if (!r.changed) { rows.push({ animal, action, result: 'broken', message: 'nothing changed and nothing was said' }); continue }
      // as the Studio does: an edit with no room on the body takes off dressing until it fits
      const { design: fitted, plan, notes } = makeRoom(r.design, grow)
      if (shapeSig(plan) !== base) { rows.push({ animal, action, result: 'works', message: [...r.notes, ...notes].join(' ') }); continue }
      const why = explain(fitted, plan0, plan, cmd)
      rows.push({ animal, action, result: why && !/Too small/.test(why) ? 'says' : 'broken', message: why ?? '' })
    }
  }
  return rows
}

/** The survey as a Markdown table, with a count of each result on top. */
export function surveyTable(rows) {
  const n = k => rows.filter(r => r.result === k).length
  return `works ${n('works')}, says why not ${n('says')}, broken ${n('broken')}\n\n| animal | action | result | message |\n| --- | --- | --- | --- |\n` +
    rows.map(r => `| ${r.animal} | ${r.action} | ${r.result} | ${r.message.replace(/\|/g, '/')} |`).join('\n')
}
