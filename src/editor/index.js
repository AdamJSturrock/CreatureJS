// The creature editor's model: edits to a wild design as commands, limbs read by their jobs, rolls
// that keep chosen parts, and a shelf of parts grown in the animal's own style. No three.js here,
// so it runs in node, in workers and behind the MCP tools.
//
//   import { apply, rollKept, partsOf } from 'creaturejs/src/editor/index.js'

export { apply, replay, labelOf, COMMANDS } from './ops.js'
export { JOBS, jobOf, limbKeys, limbIndex, partLabel, partsOf, chainParts, walks } from './anatomy.js'
export { rollKept } from './roll.js'
export { shelf, dropCommand, limbsWithJob } from './shelf.js'
export { explain, shapeSig, remedy, makeRoom } from './verify.js'
export { surveyEdits, surveyTable, ADDS } from './survey.js'
