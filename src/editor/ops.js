// Edits to a wild design as small commands. A command is plain JSON, { op: 'setLength', part: 'hind',
// value: 1.1 }, so a hand on the creature, a typed sentence or an AI agent can send the same thing,
// and a list of them replays an animal from any start. Every command returns a design that still
// grows and lives, and says in plain words what it changed to keep it so ("moved the hips under its
// weight so it can stand on two legs").
//
//   import { apply } from 'creaturejs/src/editor/ops.js'
//   const { design, notes } = apply(wild(7), { op: 'setJob', part: 'fore', job: 'arm' })
//
// Parts are named by src/editor/anatomy.js: body, head, neck, tail, skin, a limb key (hind, fore,
// arms, mid, mid1...), an ornament kind (horns, sail, plates, spines, crest, glow) or 'module:<slot>'.

import { validateDesign } from '../wild/design.js'
import { invent, HOMES } from '../wild/invent.js'
import { MODULES, fitOf, rollParams, pickModule, modulesFor } from '../wild/modules/index.js'
import { LIMBS, LIMB_RANGES } from '../clades/kit/limbs.js'
import { TAILS, TAIL_RANGES } from '../clades/kit/tails.js'
import { TORSOS, TORSO_RANGES } from '../clades/kit/torso.js'
import { HORN_SETS } from '../clades/kit/ornaments.js'
import { Rng, hash } from '../core/rng.js'
import { clamp } from '../core/math.js'
import { jobOf, limbKeys, limbIndex, partLabel, walks, JOBS } from './anatomy.js'

const copy = x => JSON.parse(JSON.stringify(x))
const r3 = x => Math.round(x * 1000) / 1000
const WALKERS = ['quadruped', 'biped', 'hexapod', 'octopod', 'centaur', 'segmented', 'flier']
const LOUD = ['armour', 'crest', 'organ']
const COVERINGS = ['fur', 'hide', 'scale', 'plate', 'feather', 'slick', 'gel', 'stone', 'chitin']
const PATTERNS = ['none', 'bands', 'stripes', 'saddle', 'spots', 'rosettes', 'marbling', 'reticulated', 'ocelli', 'speckle', 'flankStripe', 'veins', 'bellyLine', 'mask', 'socks', 'tailRings']
const SCHEMES = ['forest', 'jungle', 'savanna', 'desert', 'canyon', 'tundra', 'slate', 'abyss', 'pelagic', 'reef', 'volcanic', 'marsh', 'dusk', 'warning', 'bone', 'oilslick', 'ochre', 'glacier', 'fungal', 'ash', 'rust', 'lichen', 'scythe', 'bellows', 'mudlash', 'jewel', 'kestrel', 'barnacle']
const ORNAMENT_KINDS = ['horns', 'sail', 'plates', 'spines', 'crest', 'glow']
// a stout limb carries more than a slender one of the same length (as the judge reads it)
const STOUT = { pillar: 1.6, plantigrade: 1.1, digitigrade: 1, unguligrade: 0.9, stilt: 0.7, arched: 0.45, sprawled: 1, hopper: 1, knuckle: 1.2 }
const MAX_PAIRS = 9

/** Every command, with its arguments, for menus, agents and documentation. */
export const COMMANDS = {
  addLimbs: 'add a pair of limbs: { at?: 0..1 along the trunk, rump to shoulders, job?: leg|arm|wing|flipper|tentacle }',
  removeLimbs: 'remove a pair: { part }',
  moveLimb: 'slide a pair along the body: { part, at: 0..1 }',
  bendJoint: 'bend a part, 0 straight to 1 deeply bent: { part, value | by (added), axis?: "twist" for horns, "lift" for tails }',
  setLength: 'make a part longer or shorter: { part, value | by }',
  setThickness: 'make a part thicker or slimmer: { part, value | by }',
  setJob: 'give a limb a job: { part, job: leg|arm|wing|flipper|tentacle, auto?: true to clear an override }',
  setType: 'choose a kind of part: { part, type } (a limb, tail, head family, torso, horn set or body form)',
  swapModule: 'put a module in a slot, or take it out: { slot, id | null, params? }',
  freeBody: 'grow the body from its parts instead of one whole-body module, so every part can be edited: {}',
  addSegment: 'add body segments (or remove with a negative count): { part?: body|neck|tail, count = 1 }',
  addOrnament: 'add an ornament: { kind: horns|sail|plates|spines|crest|glow, type?, size? }',
  removeOrnament: 'remove an ornament: { kind }',
  resize: 'change the body length in metres: { size | by }',
  setCovering: 'change the covering: { covering }',
  setPattern: 'change the pattern: { pattern }',
  paint: 'change the colours: { scheme }',
  setTemper: 'make it calmer or fiercer, 0 to 1: { value }',
  setHome: 'move it to another home: { home }',
  mirror: 'edit both sides together, or one side alone: { part, on }',
  randomize: 'roll one part anew in this animal\'s style: { part, seed? }',
  keep: 'keep a part when the rest is rolled again: { part, on = true }'
}

/**
 * Apply one command to a design. Never changes the design it is given.
 * @param {object} design
 * @param {object} cmd  { op, ...arguments } (see COMMANDS)
 * @returns {{ design: object, notes: string[], changed: boolean, part?: string, error?: string }}
 *   notes say in plain words what changed and what was adjusted so the animal can still live.
 *   part is the key of the part the command acted on (a moved limb pair gets a new key).
 */
export function apply(design, cmd) {
  const fn = OPS[cmd?.op]
  if (!fn) return fail(design, `There is no edit called "${cmd?.op}". Edits: ${Object.keys(OPS).join(', ')}`)
  const d = copy(design), notes = []
  let part
  try { part = (d.plan === 'upright' && d.body ? upright(d, cmd, notes) : undefined) ?? fn(d, cmd, notes) } catch (e) { if (e instanceof EditError) return fail(design, e.message); throw e }
  if (cmd.op !== 'keep' && cmd.op !== 'mirror') settle(d, notes)
  const problems = validateDesign(d)
  if (problems.length) return fail(design, `That edit would leave an animal that cannot grow: ${problems[0]}`)
  const changed = JSON.stringify(d) !== JSON.stringify(design)
  return { design: d, notes, changed, part: typeof part === 'string' ? part : cmd.part }
}

/**
 * Apply a list of commands in order. Commands that fail are skipped and reported.
 * @returns {{ design, notes: string[], errors: string[] }}
 */
export function replay(design, cmds) {
  let d = design
  const notes = [], errors = []
  for (const c of cmds) {
    const r = apply(d, c)
    if (r.error) errors.push(r.error)
    else { d = r.design; notes.push(...r.notes) }
  }
  return { design: d, notes, errors }
}

/** A short label for a command, for undo history: 'Longer neck', 'Front legs become arms'. */
export function labelOf(cmd, design) {
  const p = cmd.part && design ? partLabel(design, cmd.part) : cmd.part ?? ''
  const was = cmd.was ?? (design ? sizeOf(design, cmd) : undefined)
  const more = cmd.by !== undefined ? cmd.by > 1 : cmd.value !== undefined && was !== undefined && cmd.value > was
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
  switch (cmd.op) {
    case 'setLength': return cap(`${cmd.by === undefined && was === undefined ? 'resize' : more ? 'longer' : 'shorter'} ${p}`)
    case 'setThickness': return cap(`${cmd.by === undefined && was === undefined ? 'reshape' : more ? 'thicker' : 'slimmer'} ${p}`)
    case 'bendJoint': return cap(`${cmd.axis === 'twist' ? 'twist' : (cmd.by ?? 0) < 0 ? 'straighten' : 'bend'} ${p}`)
    case 'setJob': return cap(`${p} become ${cmd.job}s`)
    case 'moveLimb': return cap(`move ${p}`)
    case 'addLimbs': return 'Add a pair of limbs'
    case 'removeLimbs': return cap(`remove ${p}`)
    case 'swapModule': return cmd.id ? `Use ${cmd.id.replace(/-/g, ' ')}` : `Remove ${cmd.slot} module`
    case 'addSegment': return (cmd.count ?? 1) > 0 ? 'Add segments' : 'Remove segments'
    case 'addOrnament': return `Add ${cmd.kind}`
    case 'removeOrnament': return `Remove ${cmd.kind}`
    case 'resize': return 'Resize'
    case 'setCovering': return cap(`${cmd.covering}`)
    case 'setPattern': return cap(`${cmd.pattern} pattern`)
    case 'paint': return cap(`${cmd.scheme} colours`)
    case 'setTemper': return 'Temper'
    case 'setHome': return cap(`move to ${cmd.home}`)
    case 'mirror': return cmd.on === false ? cap(`${p}: one side`) : cap(`${p}: both sides`)
    case 'randomize': return cap(`new ${p}`)
    case 'freeBody': return 'Free the body'
    case 'keep': return cmd.on === false ? cap(`let go of ${p}`) : cap(`keep ${p}`)
    default: return cap(cmd.op)
  }
}

// The value a { value } command replaces, so a label can say longer or shorter.
function sizeOf(d, cmd) {
  const p = cmd.part, i = limbIndex(d, p)
  if (cmd.op === 'setLength') {
    if (i >= 0) return jobOf(d.limbs[i]) === 'leg' ? d.legLength : d.limbs[i].reach
    return { neck: d.neck?.length, head: d.head?.length, tail: d.tail?.length }[p]
  }
  if (cmd.op === 'setThickness' && i >= 0) return d.limbs[i].thick
  return undefined
}

class EditError extends Error {}
const no = msg => { throw new EditError(msg) }
const fail = (design, error) => ({ design, notes: [error], changed: false, error })

// A new value from { value } or { by } (a multiplier), kept in [lo, hi].
// A bend from { value } or { by } (added, since multiplying a straight joint would never bend it).
function bend(cmd, was, lo, hi) {
  const v = cmd.value !== undefined ? +cmd.value : cmd.by !== undefined ? (was ?? 0) + +cmd.by : NaN
  if (!Number.isFinite(v)) no('Give a value, or by (an amount to add, such as 0.15 or -0.15)')
  return r3(clamp(v, lo, hi))
}

function amount(cmd, was, lo, hi) {
  const v = cmd.value !== undefined ? +cmd.value : cmd.by !== undefined ? (was ?? 1) * +cmd.by : NaN
  if (!Number.isFinite(v)) no('Give a value, or by (a multiplier such as 1.1)')
  return r3(clamp(v, lo, hi))
}

// The limbs a command acts on: the pair, or one side of it when mirroring is off.
function limbsOf(d, key) {
  const i = limbIndex(d, key)
  if (i < 0) no(`No limb "${key}". Limbs: ${limbKeys(d).join(', ') || 'none'}`)
  const l = d.limbs[i]
  if (!l.side || l.mirror === false) return [l]
  // a split pair still moves together while mirroring is on for it
  return d.limbs.filter(o => o.at === l.at && o.side)
}

const isLimb = (d, key) => limbIndex(d, key) >= 0
const ornament = (d, kind) => (d.ornaments ?? []).find(o => o.kind === kind)

// --- the commands ------------------------------------------------------------

// Upright animals keep their proportions in body: legs, arms, girth, shoulders, lean, neck.
const UPRIGHT = { legs: ['legs', 0.6, 1.4], arms: ['arms', 0.55, 1.45], arms2: ['arms', 0.55, 1.45], neck: ['neck', 0.12, 0.42] }
function upright(d, cmd, notes) {
  const p = cmd.part, B = d.body
  if (cmd.op === 'setLength' && UPRIGHT[p]) { const [k, lo, hi] = UPRIGHT[p]; B[k] = amount(cmd, B[k], lo, hi); return p }
  if (cmd.op === 'setLength' && p === 'body') { B.legs = amount(cmd, B.legs, 0.6, 1.4); notes.push('A taller frame on longer legs.'); return p }
  if (cmd.op === 'setThickness' && (p === 'body' || UPRIGHT[p])) {
    B.girth = amount(cmd, B.girth, 0.65, 1.5)
    if (p === 'arms' || p === 'body') B.shoulders = r3(clamp(B.shoulders * Math.sqrt(B.girth / (B.girth / (cmd.by ?? 1))), 0.95, 1.5))
    return p
  }
  if (cmd.op === 'bendJoint' && (p === 'body' || p === 'legs')) { const was = B.lean; B.lean = bend(cmd, B.lean, 0, 0.4); notes.push(B.lean > was ? 'It leans further forward over its hips.' : 'It stands more upright.'); return p }
  if (cmd.op === 'addLimbs' && (cmd.job ?? 'leg') === 'wing') no('An upright animal keeps its hands free; press New animal for a flier')
  if (cmd.op === 'addLimbs' && (cmd.job ?? 'leg') === 'leg') no('An upright animal walks on two legs; add a pair of arms for four to work with')
  if (cmd.op === 'addLimbs' && cmd.job !== 'arm') no('An upright animal grows only arms; add a pair of arms')
  if (cmd.op === 'addLimbs') { if (B.arms2) no('It already has four arms; drag a hand to make them longer'); B.arms2 = true; notes.push('A second pair of arms under the first: two to walk, four to work.'); return 'arms2' }
  if (cmd.op === 'removeLimbs' && p === 'arms2') { B.arms2 = false; notes.push('Back to one pair of arms.'); return 'arms' }
  if ((cmd.op === 'setJob' || cmd.op === 'moveLimb' || cmd.op === 'removeLimbs') && (UPRIGHT[p] || p === 'legs')) no('An upright animal stands on its legs and works with its arms; roll a new body to change that')
  return undefined
}

const OPS = {
  addLimbs(d, cmd, notes) {
    if (d.plan === 'radial') {
      const n = d.body.arms
      if (n >= 8) no('Eight arms is the most a radial body carries')
      d.body.arms = n + 1; d.legs = n + 1
      notes.push(`It has ${n + 1} arms now.`)
      return 'arms'
    }
    if (d.plan === 'bell') {
      d.body.tentacles = Math.min(18, d.body.tentacles + 2)
      notes.push(`It trails ${d.body.tentacles} tentacles now.`)
      return 'tentacles'
    }
    if (d.plan === 'swimmer') {
      if (d.body.form === 'fluke') { d.body.form = 'flipper'; notes.push('A second pair of flippers: it rows with four now, like a plesiosaur.'); if (d.tail) d.tail.type = 'rudder'; return 'fins' }
      no('It already rows with all the fins it has room for; drag a fin to make them bigger')
    }
    const job = cmd.job ?? 'leg'
    if (!JOBS[job]) no(`A limb's job is one of ${Object.keys(JOBS).join(', ')}`)
    if (d.plan === 'serpent') no(job === 'wing' ? 'A serpent has no shoulders to carry wings; press New animal for a flier' : 'A serpent moves with its whole body; press New animal for something with legs')
    if (!WALKERS.includes(d.plan)) no(`${cap(aPlan(d))} grows no ${job}s; press New animal for a walker`)
    if (job === 'wing') return addWings(d, notes)
    if (job === 'arm' && cmd.at !== 'arms') return addArms(d, notes)
    if (job === 'arm') {
      if (d.limbs.some(l => l.at === 'arms')) no('It already has a pair of arms on its chest; drag a hand to make them longer')
      if (whole(d)) free(d, notes, 'a chest with arms')
      d.limbs.push({ job: armJob(d), type: 'hopper', at: 'arms', thick: 0.85, reach: ARM_REACH })
      notes.push('Raised a chest over its front legs with a pair of arms.')
      return 'arms'
    }
    const W = whole(d)
    if (W && FLIES.has(W)) no('A flier lands on one pair of legs; set its wings\' job to leg to walk on four')
    if (d.limbs.length >= MAX_PAIRS) no(`${MAX_PAIRS} pairs is the most one trunk can carry and still move`)
    if (W && !LEGS_OK.has(W)) free(d, notes, 'a new pair of legs')
    // a two-legged animal without arms gets its front legs first, then middle pairs
    const fore = d.limbs.find(l => l.at === 'fore')
    if (!fore && d.plan === 'biped' && job === 'leg' && cmd.at === undefined) {
      const hind = d.limbs.find(l => l.at === 'hind')
      d.limbs.push({ job: 'leg', type: hind?.type === 'hopper' ? 'plantigrade' : hind?.type ?? 'digitigrade', at: 'fore', thick: r3((hind?.thick ?? 1) * 0.92) })
      notes.push('Added front legs: it walks on four now.')
      return 'fore'
    }
    // the widest gap along the trunk, unless a place is asked for
    const at = cmd.at !== undefined ? clamp(+cmd.at, 0.12, 0.88) : widestGap(d)
    const hind = d.limbs.find(l => l.at === 'hind')
    const l = { job: 'leg', type: midType(d, hind), at: r3(at), thick: r3((hind?.thick ?? 1) * 0.9) }
    d.limbs.push(l)
    spaceOut(d, l)
    if (job !== 'leg') setJob(d, l, job, notes)
    sortMids(d)
    notes.push(`Added a pair of ${job}s ${placeWords(l.at)}.`)
    return limbKeys(d)[d.limbs.indexOf(l)]
  },

  removeLimbs(d, cmd, notes) {
    if (d.plan === 'radial' && cmd.part === 'arms') {
      if (d.body.arms <= 3) no('Three arms is the fewest a radial body can walk on')
      d.body.arms--; d.legs = d.body.arms
      notes.push(`It has ${d.body.arms} arms now.`)
      return 'arms'
    }
    if (d.plan === 'bell' && cmd.part === 'tentacles') {
      d.body.tentacles = Math.max(4, d.body.tentacles - 2)
      notes.push(`It trails ${d.body.tentacles} tentacles now.`)
      return 'tentacles'
    }
    if (d.plan === 'swimmer' && cmd.part === 'fins') {
      if (d.body.form !== 'flipper') no('This swimmer steers with its last pair of fins')
      d.body.form = 'fluke'; if (d.tail) d.tail.type = 'fluke'
      notes.push('It lost its hind flippers; a whale\'s fluke drives it now.')
      return 'fins'
    }
    const list = limbsOf(d, cmd.part), at = list[0].at
    if (at === 'hind') {
      // the rearmost middle pair takes over as the hind legs
      const mids = d.limbs.filter(l => typeof l.at === 'number' && jobOf(l) === 'leg').sort((a, b) => a.at - b.at)
      if (!mids.length) no('The hind legs carry the weight. Give it another pair of legs first, or make it a swimmer or a serpent')
      for (const l of list) d.limbs.splice(d.limbs.indexOf(l), 1)
      const next = d.limbs.filter(l => l.at === mids[0].at)
      for (const l of next) l.at = 'hind'
      notes.push('Removed the hind legs; the pair in front of them took their place at the hips.')
      return 'hind'
    }
    for (const l of list) d.limbs.splice(d.limbs.indexOf(l), 1)
    notes.push(`Removed the ${partLabel({ limbs: list }, limbKeys({ limbs: list })[0])}.`)
    return 'body'
  },

  moveLimb(d, cmd, notes) {
    const list = limbsOf(d, cmd.part), l = list[0]
    if (typeof l.at !== 'number') no(`The ${l.at === 'hind' ? 'hind legs sit at the hips' : l.at === 'fore' ? 'front limbs sit at the shoulders' : 'chest arms sit on the chest'}; slide a middle pair, or make the body longer`)
    const was = l.at
    let at = clamp(+cmd.at, 0.12, 0.88)
    for (const o of list) o.at = r3(at)
    const moved = spaceOut(d, l)
    if (moved) notes.push('Kept it clear of the next pair so the legs do not cross.')
    sortMids(d)
    if (Math.abs(l.at - was) > 0.005) notes.push(`Moved the ${partLabel(d, limbKeys(d)[d.limbs.indexOf(l)])} ${l.at > was ? 'forward' : 'back'}.`)
    return limbKeys(d)[d.limbs.indexOf(l)]
  },

  bendJoint(d, cmd, notes) {
    const p = cmd.part
    if (isLimb(d, p)) {
      const l = limbsOf(d, p)[0]
      if (jobOf(l) === 'leg') {
        // every leg bends together, or the back would tip
        // the bones keep their length, so a deeper bend brings the body down
        const was = d.crouch ?? 0.3
        d.crouch = bend(cmd, was, 0, 1)
        d.legLength = r3(clamp(d.legLength * (1 - 0.35 * (d.crouch - was)) / 1, 0.25, 2.5))
        notes.push(d.crouch > 0.6 ? 'It crouches low, ready to spring; all its legs bend together so its back stays level.' : 'All its legs bend together so its back stays level.')
        return p
      }
      for (const o of limbsOf(d, p)) o.curl = bend(cmd, o.curl ?? 0.5, 0, 1.5)
      return p
    }
    if (p === 'neck') { d.neck.curve = bend(cmd, d.neck.curve ?? 0.5, 0, 1); return p }
    if (p === 'tail') {
      if (!d.tail) no('It has no tail to bend')
      if (d.plan === 'serpent') { d.body.curve = bend(cmd, d.body.curve, 0.3, 1.6); return p }
      const k = cmd.axis === 'lift' ? 'lift' : 'curl'
      d.tail[k] = bend(cmd, d.tail[k] ?? TAILS[d.tail.type]?.[k] ?? 0.3, ...TAIL_RANGES[k])
      return p
    }
    if (p === 'body') {
      if (d.plan === 'serpent') { d.body.curve = bend(cmd, d.body.curve, 0.3, 1.6); return p }
      if (!d.torso) no('This body has no back to arch')
      d.torso.arch = bend(cmd, d.torso.arch ?? 0.05, ...TORSO_RANGES.arch)
      return p
    }
    if (p === 'horns') {
      const o = ornament(d, 'horns') ?? no('It has no horns')
      const set = HORN_SETS[o.type] ?? HORN_SETS.swept
      if (cmd.axis === 'twist') o.twist = bend(cmd, o.twist ?? set.twist ?? 0, -2, 2)
      else o.curve = bend(cmd, o.curve ?? set.curve ?? 0.8, -1, 4)
      return p
    }
    no(`The ${partLabel(d, p)} does not bend`)
  },

  setLength(d, cmd, notes) {
    const p = cmd.part
    if (isLimb(d, p)) {
      const list = limbsOf(d, p), l = list[0], job = jobOf(l)
      if (job === 'leg') {
        // legs that stand share the body's height: longer legs lift the whole animal
        d.legLength = amount(cmd, d.legLength, 0.25, 2.5)
        notes.push('All its legs grew together, so the body stays level.')
        return p
      }
      for (const o of list) o.reach = amount(cmd, o.reach ?? (job === 'wing' ? 1.4 : 0.8), ...LIMB_RANGES.reach)
      return p
    }
    if (p === 'arms' && d.plan === 'radial') { d.body.reach = amount(cmd, d.body.reach, 1, 2.6); return p }
    if (p === 'tentacles' && d.plan === 'bell') { d.body.trail = amount(cmd, d.body.trail, 0.6, 3.5); return p }
    if (p === 'fins' && d.plan === 'swimmer') { d.body.span = amount(cmd, d.body.span, 0.4, 2); return p }
    if (p === 'neck') { d.neck.length = amount(cmd, d.neck.length, 0.1, 1.5); return p }
    if (p === 'head') { d.head.length = amount(cmd, d.head.length, 0.15, 0.7); return p }
    if (p === 'tail') {
      if (!d.tail) no('It has no tail; add one by choosing a tail type')
      d.tail.length = amount(cmd, d.tail.length, ...TAIL_RANGES.length)
      return p
    }
    if (p === 'body') {
      if (d.torso && WALKERS.includes(d.plan)) longerTrunk(d, amount(cmd, d.trunk ?? 1, 0.6, 1.8) / (d.trunk ?? 1))
      else if (d.plan === 'serpent') d.body.length = amount(cmd, d.body.length, 5, 16)
      else if (d.plan === 'swimmer') d.body.length = amount(cmd, d.body.length, 0.7, 1.6)
      else if (d.plan === 'bell' || d.plan === 'radial') d.body.dome = amount(cmd, d.body.dome, 0.6, 1.4)
      return p
    }
    const o = ornament(d, p)
    if (o) {
      if (p === 'horns') o.size = amount(cmd, o.size ?? 1, 0.3, 2.2)
      else if (p === 'sail' || p === 'crest') o.height = amount(cmd, o.height ?? 0.4, 0.15, p === 'crest' ? 2.4 : 0.8)
      else if (p === 'spines') o.length = amount(cmd, o.length ?? 0.1, 0.04, 0.32)
      else if (p === 'plates') o.size = amount(cmd, o.size ?? 0.2, 0.08, 0.3)
      return p
    }
    if (p?.startsWith('module:')) return moduleParam(d, p, ['length', 'size', 'reach', 'span', 'height'], cmd, notes)
    no(`The ${partLabel(d, p)} has no length to change`)
  },

  setThickness(d, cmd, notes) {
    const p = cmd.part
    if (isLimb(d, p)) { for (const l of limbsOf(d, p)) l.thick = amount(cmd, l.thick ?? 1, ...LIMB_RANGES.thick); return p }
    if (p === 'arms' && d.plan === 'radial') { d.body.dome = amount(cmd, d.body.dome, 0.6, 1.3); return p }
    if (p === 'neck') { d.neck.thick = amount(cmd, d.neck.thick ?? 1, 0.6, 1.6); return p }
    if (p === 'head') { d.head.width = amount(cmd, d.head.width ?? 1, 0.7, 1.4); return p }
    if (p === 'tail') {
      if (!d.tail) no('It has no tail')
      d.tail.thick = amount(cmd, d.tail.thick ?? TAILS[d.tail.type]?.thick ?? 1, ...TAIL_RANGES.thick)
      return p
    }
    if (p === 'body') {
      if (d.torso && WALKERS.includes(d.plan)) {
        const preset = TORSOS[d.torso.type] ?? TORSOS.cursorial
        d.torso.breadth = amount(cmd, d.torso.breadth ?? preset.breadth, ...TORSO_RANGES.breadth)
        if (cmd.by !== undefined) d.torso.depth = r3(clamp((d.torso.depth ?? preset.depth) * Math.sqrt(+cmd.by), ...TORSO_RANGES.depth))
      } else if (d.body?.girth !== undefined) d.body.girth = amount(cmd, d.body.girth, 0.4, 1.6)
      else if (d.body?.dome !== undefined) d.body.dome = amount(cmd, d.body.dome, 0.6, 1.4)
      return p
    }
    if (p === 'horns') { const o = ornament(d, 'horns') ?? no('It has no horns'); o.radius = amount(cmd, o.radius ?? HORN_SETS[o.type ?? 'swept']?.radius ?? 0.08, 0.02, 0.2); return p }
    if (p?.startsWith('module:')) return moduleParam(d, p, ['thick', 'girth', 'bulk', 'width', 'mass'], cmd, notes)
    no(`The ${partLabel(d, p)} has no thickness to change`)
  },

  setJob(d, cmd, notes) {
    const list = limbsOf(d, cmd.part)
    if (cmd.auto) { for (const l of list) delete l.as; notes.push('Its job is read from how it is used again.'); return cmd.part }
    if (!JOBS[cmd.job]) no(`A limb's job is one of ${Object.keys(JOBS).join(', ')}`)
    for (const l of list) setJob(d, l, cmd.job, notes)
    return limbKeys(d)[d.limbs.indexOf(list[0])]
  },

  setType(d, cmd, notes) {
    const p = cmd.part, t = cmd.type
    if (isLimb(d, p)) {
      if (!LIMBS[t]) no(`Limb types: ${Object.keys(LIMBS).join(', ')}`)
      const list = limbsOf(d, p), job = { wing: 'wing', flipper: 'flipper', tentacle: 'tentacle', raptorial: 'arm' }[t] ?? 'leg'
      if (job !== jobOf(list[0])) for (const l of list) setJob(d, l, job, notes)
      for (const l of list) l.type = t
      return limbKeys(d)[d.limbs.indexOf(list[0])]
    }
    if (p === 'tail') {
      if (t === null || t === 'none') { if (d.plan === 'biped') no('A two-legged runner needs its tail to balance'); d.tail = null; notes.push('Removed the tail.'); return p }
      if (!TAILS[t] && t !== 'fluke') no(`Tail types: ${Object.keys(TAILS).join(', ')}`)
      d.tail = { ...(d.tail ?? { length: 0.8 }), type: t }
      for (const k of ['droop', 'lift', 'curl']) delete d.tail[k]
      return p
    }
    if (p === 'head') { d.head.family = t; return p }
    if (p === 'body') {
      if (d.torso) { if (!TORSOS[t]) no(`Body types: ${Object.keys(TORSOS).join(', ')}`); d.torso = { type: t, arch: d.torso.arch, ridge: d.torso.ridge, ribs: d.torso.ribs, segments: t === 'segmented' ? d.torso.segments ?? 3 : undefined }; return p }
      if (d.body?.form) {
        const forms = { serpent: ['snake', 'worm'], swimmer: ['fluke', 'eel', 'ray', 'flipper'], flier: ['membrane', 'tandem', 'glider'] }[d.plan] ?? []
        if (!forms.includes(t)) no(`Body forms for a ${d.plan}: ${forms.join(', ') || 'none'}`)
        d.body.form = t
        return p
      }
    }
    if (p === 'horns') { const o = ornament(d, 'horns') ?? no('It has no horns'); if (!HORN_SETS[t]) no(`Horn sets: ${Object.keys(HORN_SETS).join(', ')}`); o.type = t; for (const k of ['curve', 'twist', 'radius']) delete o[k]; return p }
    no(`The ${partLabel(d, p)} has no types to choose from`)
  },

  swapModule(d, cmd, notes) {
    const slot = cmd.slot ?? cmd.part?.replace(/^module:/, '')
    d.modules ??= []
    const at = d.modules.findIndex(u => u.slot === slot)
    if (!cmd.id) {
      if (at < 0) no(`It has no ${slot} module`)
      const [gone] = d.modules.splice(at, 1)
      notes.push(`Took out ${gone.id.replace(/-/g, ' ')}.`)
      if (gone.hero) d.hero = heroOf(d)
      return 'body'
    }
    const m = MODULES.get(cmd.id) ?? no(`No module "${cmd.id}"`)
    if (slot && m.slot !== slot) no(`${m.id} fills the ${m.slot} slot, not ${slot}`)
    const fit = fitOf(m, d)
    if (fit <= 0) no(`${m.id.replace(/-/g, ' ')} does not suit ${aPlan(d)}`)
    const use = { slot: m.slot, id: m.id, params: rollParams(m, new Rng(hash(`${d.id}/${m.id}`)), { ...(at >= 0 && d.modules[at].id === m.id ? d.modules[at].params : {}), ...cmd.params }) }
    if (LOUD.includes(m.slot)) {
      // one loud feature: it becomes the hero and any other steps down
      const other = d.modules.findIndex(u => LOUD.includes(u.slot) && u.slot !== m.slot)
      if (other >= 0) { notes.push(`${d.modules[other].id.replace(/-/g, ' ')} stepped down so one feature leads.`); d.modules.splice(other, 1) }
      use.hero = true; d.hero = m.id
    }
    const i = d.modules.findIndex(u => u.slot === m.slot)
    if (i >= 0) d.modules[i] = use
    else d.modules.push(use)
    if (fit < 0.3) notes.push(`${m.id.replace(/-/g, ' ')} is an odd fit for ${aPlan(d)}, but it grows.`)
    return 'module:' + m.slot
  },

  freeBody(d, cmd, notes) {
    if (!whole(d)) no('Its body already grows from its parts')
    free(d, notes, 'any edit')
    return cmd.part ?? 'body'
  },

  addSegment(d, cmd, notes) {
    const n = Math.round(cmd.count ?? 1), p = cmd.part ?? 'body'
    if (!n) return p
    if (p === 'neck') { d.neck.length = r3(clamp(d.neck.length + n * 0.08, 0.1, 1.5)); return p }
    if (p === 'tail') { if (!d.tail) no('It has no tail'); d.tail.length = r3(clamp(d.tail.length + n * 0.12, ...TAIL_RANGES.length)); return p }
    const W = whole(d)
    if (W === 'arthropod' && d.plan !== 'segmented') no('Its shell has a set number of plates; add a pair of legs to make it longer')
    if (W === 'serpent-coil' || W === 'eelfish') no('Its length is set by its coils; drag its tail to make it longer')
    if (d.plan === 'serpent') { d.body.length = r3(clamp(d.body.length + n * 0.8, 5, 16)); notes.push(n > 0 ? 'A longer body with more vertebrae.' : 'A shorter body.'); return p }
    if (d.plan === 'segmented') {
      // each segment of a centipede carries a pair of legs
      for (let k = 0; k < Math.abs(n); k++) {
        if (n > 0) { if (d.limbs.length >= MAX_PAIRS) { if (!k) no(`${MAX_PAIRS} segments is the most it can carry and still move; take one away first`); break } OPS.addLimbs(d, { job: 'leg' }, []) }
        else {
          const mids = d.limbs.filter(l => typeof l.at === 'number')
          if (mids.length <= 1) { if (!k) no('It keeps at least three pairs of legs; press New animal for a shorter body'); break }
          d.limbs.splice(d.limbs.indexOf(mids[Math.floor(mids.length / 2)]), 1)
        }
      }
      // spread the legs evenly again, one pair a segment
      const mids = d.limbs.filter(l => typeof l.at === 'number').sort((a, b) => a.at - b.at)
      mids.forEach((l, i) => { l.at = r3((i + 1) / (mids.length + 1)) })
      d.legs = d.limbs.filter(l => jobOf(l) === 'leg').length * 2
      notes.push(`It has ${d.limbs.length} segments with legs now.`)
      return p
    }
    if (d.torso?.type === 'segmented') { d.torso.segments = clamp((d.torso.segments ?? 3) + n, 2, 4); return p }
    if (d.torso) { longerTrunk(d, clamp((d.trunk ?? 1) + n * 0.12, 0.6, 1.8) / (d.trunk ?? 1)); notes.push(n > 0 ? 'A longer trunk.' : 'A shorter trunk.'); return p }
    no({ swimmer: 'A swimmer\'s body is one streamlined piece; drag its tail to make it longer', radial: 'A radial body has no segments; add an arm instead', bell: 'A bell has no segments; add tentacles instead' }[d.plan] ?? 'This body has no segments; drag the rump to make it longer')
  },

  addOrnament(d, cmd, notes) {
    const k = cmd.kind
    if (!ORNAMENT_KINDS.includes(k)) no(`Ornaments: ${ORNAMENT_KINDS.join(', ')}`)
    d.ornaments ??= []
    const W = whole(d), own = HERO_KINDS[W === 'arthropod' && (d.plan === 'segmented' || d.legs >= 10) ? 'centipede' : W]
    if (own) {
      // a body that dresses itself grows the ornaments it knows when they are its hero
      if (!own.includes(k)) no(`The ${W.replace(/-/g, ' ')} body grows its own ${DRESSES.get(W)}; it can take ${own.join(' or ')}`)
      if (d.hero === k) no(`Its ${k} are already its hero; drag them to make them bigger`)
      d.ornaments = [{ kind: k, on: k === 'horns' || k === 'crest' ? 'head' : 'spine', size: 1.1 }, ...d.ornaments.filter(o => o.kind !== k)]
      d.hero = k
      notes.push(`It grows ${k} in its own way now.`)
      return k
    }
    if (d.ornaments.some(o => o.kind === k) && !(k === 'horns' && cmd.type && cmd.type !== ornament(d, 'horns').type)) no(`It already has ${k === 'glow' ? 'glow' : k}; drag them to make them bigger, or roll them`)
    const headless = !d.head || d.plan === 'bell' || (d.plan === 'shelled' && d.body?.form === 'snail')
    if ((k === 'horns' || k === 'crest') && headless) no(`${cap(aPlan(d))} has no head to wear ${k}; add glow or spines instead`)
    if (k === 'glow' && d.plan === 'bell') no('It glows already; choose another ornament')
    if ((k === 'sail' || k === 'plates') && (d.plan === 'radial' || d.plan === 'bell')) no(`${cap(aPlan(d))} has no back to carry ${k}; add glow instead`)
    const on = k === 'horns' || k === 'crest' ? 'head' : 'spine'
    const fresh = { horns: { type: cmd.type ?? 'swept', size: cmd.size ?? 1.1 }, sail: { height: cmd.size ?? 0.45 }, plates: { size: cmd.size ?? 0.2 }, spines: { length: cmd.size ?? 0.18, count: 11 }, crest: { height: cmd.size ?? 1.6 }, glow: {} }[k]
    if (k === 'horns' && !HORN_SETS[fresh.type]) no(`Horn sets: ${Object.keys(HORN_SETS).join(', ')}`)
    const i = d.ornaments.findIndex(o => o.kind === k)
    const o = { kind: k, on, ...fresh }
    // the newest ornament leads; the grower dresses the first one loudest
    if (i >= 0) d.ornaments.splice(i, 1)
    d.ornaments.unshift(o)
    const loud = d.ornaments.filter(x => x.kind !== 'glow')
    if (loud.length > 2) {
      const gone = loud[loud.length - 1]
      d.ornaments.splice(d.ornaments.indexOf(gone), 1)
      notes.push(`Took off the ${gone.kind} so one feature leads and one follows.`)
    }
    if (!d.modules?.some(u => u.hero)) d.hero = { frill: 'crest' }[k] ?? k
    return k
  },

  removeOrnament(d, cmd, notes) {
    const i = (d.ornaments ?? []).findIndex(o => o.kind === (cmd.kind ?? cmd.part))
    if (i < 0) no(`It has no ${cmd.kind ?? cmd.part}`)
    d.ornaments.splice(i, 1)
    if (d.hero === (cmd.kind ?? cmd.part)) d.hero = heroOf(d)
    return 'body'
  },

  resize(d, cmd, notes) {
    d.size = amount({ ...cmd, value: cmd.size ?? cmd.value }, d.size, 0.03, 60)
    return 'body'
  },

  setCovering(d, cmd, notes) {
    if (!COVERINGS.includes(cmd.covering)) no(`Coverings: ${COVERINGS.join(', ')}`)
    d.skin = { ...d.skin, covering: cmd.covering }
    if (cmd.covering === 'fur' && d.domain === 'sea') notes.push('Fur under water: it will read as a sleek pelt, like an otter\'s.')
    return 'skin'
  },

  setPattern(d, cmd, notes) {
    if (!PATTERNS.includes(cmd.pattern)) no(`Patterns: ${PATTERNS.join(', ')}`)
    d.skin = { ...d.skin, pattern: cmd.pattern }
    return 'skin'
  },

  paint(d, cmd, notes) {
    if (!SCHEMES.includes(cmd.scheme)) no(`Colour schemes: ${SCHEMES.join(', ')}`)
    d.skin = { ...d.skin, scheme: cmd.scheme }
    return 'skin'
  },

  setTemper(d, cmd, notes) {
    d.head.temper = amount(cmd, d.head.temper ?? 0.5, 0, 1)
    return 'head'
  },

  setHome(d, cmd, notes) {
    const H = HOMES[cmd.home] ?? no(`Homes: ${Object.keys(HOMES).join(', ')}`)
    if (!H.domains[d.domain]) {
      const fits = Object.entries(HOMES).filter(([, h]) => h.domains[d.domain]).map(([k]) => k)
      no(`${aPlan(d)[0].toUpperCase() + aPlan(d).slice(1)} that lives on ${d.domain === 'land' ? 'land' : `in the ${d.domain}`} cannot live in ${H.about}. Homes that suit it: ${fits.join(', ')}`)
    }
    d.life = { ...d.life, home: cmd.home }
    d.why = { ...d.why, home: `lives in ${H.about}` }
    if (!H.schemes.includes(d.skin?.scheme) && !(d.keep ?? []).includes('skin') && d.skin?.scheme !== 'warning') {
      d.skin = { ...d.skin, scheme: H.schemes[0] }
      notes.push(`It took on the colours of ${H.about}.`)
    }
    return 'life'
  },

  mirror(d, cmd, notes) {
    const i = limbIndex(d, cmd.part)
    if (i < 0) no('Only limb pairs can be split; heads, tails and bodies sit on the midline')
    const l = d.limbs[i]
    if (cmd.on === false) {
      if (l.side) { l.mirror = false; return cmd.part }
      const right = { ...copy(l), side: -1, mirror: false }
      Object.assign(l, { side: 1, mirror: false })
      d.limbs.splice(i + 1, 0, right)
      notes.push('Each side of this pair can be shaped on its own now.')
      return limbKeys(d)[i]
    }
    // join a split pair again, taking the side that was touched
    if (!l.side) return cmd.part
    const pair = d.limbs.filter(o => o.at === l.at && o.side)
    for (const o of pair) if (o !== l) d.limbs.splice(d.limbs.indexOf(o), 1)
    delete l.side; delete l.mirror
    notes.push('Both sides match again.')
    return limbKeys(d)[d.limbs.indexOf(l)]
  },

  randomize(d, cmd, notes) {
    // roll until the part comes up different, so a roll always shows
    const was = JSON.stringify(d)
    for (let k = 0; k < 8; k++) {
      const t = copy(d)
      try { rollPart(t, { ...cmd, seed: `${cmd.seed ?? 1}/${k}` }, notes) } catch (e) { if (k === 7) throw e; continue }
      if (JSON.stringify(t) !== was) { for (const key of Object.keys(d)) delete d[key]; Object.assign(d, t); return cmd.part }
    }
    no(`Nothing else came up for the ${partLabel(d, cmd.part)}; try another part`)
  },

  rollPart(d, cmd, notes) {
    const p = cmd.part, r = new Rng(hash(`${d.id ?? d.seed}/roll/${p}/${cmd.seed ?? 1}`))
    const wish = { ...lifeOf(d) }
    if (WALKERS.includes(d.plan)) wish.legs = d.legs
    const other = invent(`${d.seed ?? d.id}/${p}/${cmd.seed ?? 1}`, wish)
    if (isLimb(d, p)) {
      const list = limbsOf(d, p), job = jobOf(list[0])
      const like = (other.limbs ?? []).find(l => jobOf(l) === job && l.at === list[0].at) ?? (other.limbs ?? []).find(l => jobOf(l) === job)
      const type = like?.type ?? r.pick(job === 'leg' ? ['digitigrade', 'plantigrade', 'unguligrade'] : ['raptorial'])
      for (const l of list) { l.type = type; l.thick = r3(clamp((like?.thick ?? 1) * (list[0].at === 'hind' ? 1 : 0.95), ...LIMB_RANGES.thick)) }
      return p
    }
    if (p === 'head') { d.head = { ...other.head, temper: d.head.temper, diet: d.head.diet }; return p }
    if (p === 'neck') { d.neck = other.neck; return p }
    if (p === 'tail') { if (!other.tail) no('Nothing came up for a tail; try again'); d.tail = other.tail; return p }
    if (p === 'skin') { d.skin = { ...other.skin }; return p }
    if (p === 'body') { if (d.torso && other.torso) d.torso = other.torso; else if (d.body && other.body) d.body = { ...other.body, form: d.body.form }; return p }
    if (p === 'horns') { const o = ornament(d, 'horns') ?? no('It has no horns'); o.type = r.pick(Object.keys(HORN_SETS)); o.size = r3(r.range(0.8, 1.5)); for (const k of ['curve', 'twist', 'radius']) delete o[k]; return p }
    if (p?.startsWith('module:')) {
      const slot = p.slice(7), u = d.modules.find(x => x.slot === slot) ?? no(`It has no ${slot} module`)
      const wingy = MODULES.get(u.id)?.tags.includes('wing')
      const m = wingy ? r.pick(modulesFor('limb').filter(x => x.tags.includes('wing') && x.id !== u.id && fitOf(x, d) > 0)) ?? MODULES.get(u.id) : pickModule(slot, d, r) ?? MODULES.get(u.id)
      Object.assign(u, { id: m.id, params: rollParams(m, r) })
      if (u.hero) d.hero = m.id
      return p
    }
    const o = ornament(d, p)
    if (o) { for (const k of ['size', 'height', 'length']) if (typeof o[k] === 'number') o[k] = r3(o[k] * r.range(0.75, 1.3)); return p }
    no(`Nothing to roll for the ${partLabel(d, p)}`)
  },

  keep(d, cmd, notes) {
    const p = cmd.part
    d.keep = (d.keep ?? []).filter(k => k !== p)
    if (cmd.on !== false) d.keep.push(p)
    if (!d.keep.length) delete d.keep
    notes.push(cmd.on === false ? `The ${partLabel(d, p)} will change with the next roll.` : `The ${partLabel(d, p)} stays when you roll a new animal.`)
    return p
  }
}

// --- bodies grown whole by one module ---------------------------------------------

// Whole modules that are fliers, and those that can show more leg pairs or claws on their own.
const FLIES = new Set(['skin-wing', 'four-wing', 'glider', 'living-wing'])
const LEGS_OK = new Set(['arthropod', 'charger'])
// what each of them grows when the design's hero names it
const HERO_KINDS = { arthropod: ['horns', 'spines', 'glow'], centipede: ['spines', 'glow'], manta: ['glow', 'spines'], eelfish: ['crest', 'sail', 'spines', 'glow'], medusa: ['glow'], turret: ['glow'], leviathan: ['crest', 'spines', 'plates', 'glow'] }
// whole modules that dress themselves, so the design's ornaments are not put on them
const DRESSES = new Map([['arthropod', 'armour'], ['manta', 'skin and lobes'], ['medusa', 'frills and lights'], ['turret', 'warts and hood'], ['leviathan', 'crust and lures'], ['eelfish', 'fins and crest']])
const whole = d => d.modules?.find(u => u.slot === 'whole')?.id ?? null
// a limb-slot module that grows wings of its own on the back
const wingModule = d => d.modules?.find(u => u.slot === 'limb' && MODULES.get(u.id)?.tags.includes('wing'))?.id ?? null

// Take off a whole-body module so the body grows from its parts and can show the edit.
function free(d, notes, what) {
  const W = whole(d)
  if (!W) return
  d.modules = d.modules.filter(u => u.slot !== 'whole')
  if (d.hero === W) d.hero = heroOf(d)
  if (d.plan === 'flier' && !d.body?.form) d.body = { form: 'membrane', span: 1.5 }
  notes.push(`Grew its body from its parts, in place of the ${W.replace(/-/g, ' ')} body, so it can take ${what}.`)
}

// Wings grow at the shoulders: the front limbs become wings and a flier's body carries them.
function addWings(d, notes) {
  if (d.plan === 'upright') no('An upright animal keeps its hands; press New animal for a flier')
  if (d.plan === 'centaur') no('A centaur\'s shoulders carry its arms; set the arms\' job to wing')
  const fore = d.limbs.find(l => l.at === 'fore')
  if ((fore && jobOf(fore) === 'wing') || wingModule(d)) no('It already has wings; drag a wing tip to make them bigger')
  // wings of their own on the back, every leg kept: a four-legged dragon, a winged six-legged walker
  const W = whole(d), insect = W === 'arthropod' || d.skin?.covering === 'chitin' || d.limbs.some(o => o.type === 'arched')
  if (!(W === 'arthropod')) {
    const t = copy(d)
    if (W) t.modules = t.modules.filter(u => u.slot !== 'whole')
    t.plan = 'flier'; t.body = { form: insect ? 'tandem' : 'membrane', span: 1.5 }
    const best = modulesFor('limb').filter(m => m.tags.includes('wing')).map(m => [m, fitOf(m, t)]).sort((a, b) => b[1] - a[1])[0]
    if (best && best[1] > 0) {
      if (W) free(d, notes, 'wings')
      d.plan = 'flier'; d.body = t.body
      const gone = d.modules.find(u => u.slot === 'limb')
      d.modules = d.modules.filter(u => u.slot !== 'limb')
      d.modules.push({ slot: 'limb', id: best[0].id, params: rollParams(best[0], new Rng(hash(`${d.id}/${best[0].id}`))) })
      if (gone) notes.push(`The ${gone.id.replace(/-/g, ' ')} made way for the wings.`)
      notes.push(`Grew ${best[0].id.replace(/-/g, ' ')} on its back; it keeps all its legs.`)
      return 'module:limb'
    }
  }
  if (fore) { for (const l of d.limbs.filter(o => o.at === 'fore')) setJob(d, l, 'wing', notes); return 'fore' }
  const l = { job: 'leg', type: 'wing', at: 'fore', thick: 0.9 }
  d.limbs.push(l)
  setJob(d, l, 'wing', notes)
  return 'fore'
}

// A pair of arms: the chest of a four-legged walker rises into a centaur's; a six- or eight-legged
// one lifts its front pair; a two-legged one grows arms at the shoulders.
function addArms(d, notes) {
  if (d.plan === 'upright') return upright(d, { op: 'addLimbs', job: 'arm' }, notes)
  const W = whole(d), fore = d.limbs.find(l => l.at === 'fore')
  if (W && FLIES.has(W)) no('A flier\'s hands are its wings; set the wings\' job to arm to get hands back')
  if (d.limbs.some(l => l.at === 'arms')) no('It already has a pair of arms on its chest; drag a hand to make them longer')
  if (d.plan === 'biped' || d.plan === 'flier') {
    if (fore && jobOf(fore) === 'arm') no('It already has a pair of arms; drag a hand to make them longer')
    if (fore && jobOf(fore) === 'wing') no('Its arms are its wings; set the wings\' job to arm to get hands back')
    if (W && W !== 'runner-frame') free(d, notes, 'arms')
    d.limbs.push({ job: armJob(d), type: 'hopper', at: 'fore', thick: 0.85, reach: ARM_REACH })
    notes.push('Grew a pair of arms at the shoulders.')
    return 'fore'
  }
  if (['hexapod', 'octopod', 'segmented'].includes(d.plan)) {
    if (fore && jobOf(fore) === 'arm') no('Its front pair are already arms; drag a hand to make them longer')
    for (const l of d.limbs.filter(o => o.at === 'fore')) setJob(d, l, 'arm', notes)
    return 'fore'
  }
  // a four-legged walker stands up on its hind legs and its front legs become arms; a centaur's
  // chest is asked for by name ({ op: 'addLimbs', at: 'arms' })
  if (d.plan === 'quadruped' && fore) { for (const l of d.limbs.filter(o => o.at === 'fore')) setJob(d, l, 'arm', notes); return 'fore' }
  if (W) free(d, notes, 'a chest with arms')
  d.limbs.push({ job: armJob(d), type: 'hopper', at: 'arms', thick: 0.85, reach: ARM_REACH })
  notes.push('Raised a chest over its front legs with a pair of arms.')
  return 'arms'
}
const ARM_REACH = 0.4
const armJob = d => d.diet === 'meat' || d.diet === 'insect' ? 'strike' : 'grasp'

// --- jobs --------------------------------------------------------------------

// Give one limb a job. The limb's type follows the job: a foot on the ground walks, a free end
// grasps, skin spans a wing, a blade rows, soft joints coil.
function setJob(d, l, job, notes) {
  if (jobOf(l) === job && !l.as) return
  const was = jobOf(l), where = l.at, W = whole(d)
  if (where === 'hind' && job !== 'leg' && WALKERS.includes(d.plan)) no('The hind legs carry its weight; change the front pair instead')
  if (where === 'arms' && job === 'leg') no('Its chest arms cannot reach the ground; remove them for a four-legged walker')
  if (W === 'arthropod' && job === 'arm' && where !== 'fore') no('Only the front pair of a jointed body can become claws; set the front pair\'s job to arm')
  delete l.as
  // a body grown whole by one module that cannot show the change grows from its parts instead
  const keeps = W === 'arthropod' && (job === 'arm' || job === 'leg') || (W && FLIES.has(W) && job === 'wing')
  if (W && !keeps && job !== 'wing' && !(was === 'wing' && FLIES.has(W))) free(d, notes, job === 'leg' ? 'the new legs' : `${job}s`)
  if (was === 'wing' && job !== 'wing') d.modules = (d.modules ?? []).filter(u => !(u.slot === 'whole' && FLIES.has(u.id)))
  if (job === 'leg') {
    const hind = d.limbs.find(o => o.at === 'hind')
    l.job = 'leg'
    l.type = walks(l.type) && l.type !== 'hopper' ? l.type : where === 'fore' || where === 'arms' ? (hind?.type === 'hopper' ? 'plantigrade' : hind?.type ?? 'digitigrade') : midType(d, hind)
    delete l.reach
  } else if (job === 'arm') {
    l.job = W === 'arthropod' ? 'strike' : armJob(d)
    // arms end in hands: small clawed hands at the shoulders or chest, hooked arms along the trunk
    l.type = where === 'fore' || where === 'arms' ? 'hopper' : 'raptorial'
    l.reach = where === 'fore' || where === 'arms' ? ARM_REACH : l.reach ?? 0.8
  } else if (job === 'wing') {
    if (where !== 'fore' && WALKERS.includes(d.plan)) no('Wings grow at the shoulders: set the front pair\'s job to wing')
    l.job = 'fly'; l.type = 'wing'; l.reach = Math.max(l.reach ?? 0, 1.4)
    // a bare arm bone is no wing: a flier's body stretches skin or veined blades between long fingers
    if (!(W && FLIES.has(W) && W !== 'glider')) {
      // a jointed, shelled body flies on veined blades like an insect; anything else on skin
      const shelled = W === 'arthropod' || d.skin?.covering === 'chitin' || d.limbs.some(o => o.type === 'arched')
      const id = shelled && MODULES.has('four-wing') ? 'four-wing' : MODULES.has('skin-wing') ? 'skin-wing' : null
      if (id && fitOf(MODULES.get(id), d) > 0) {
        d.modules = (d.modules ?? []).filter(u => u.slot !== 'whole')
        d.modules.push({ slot: 'whole', id, params: rollParams(MODULES.get(id), new Rng(hash(`${d.id}/${id}`))) })
        notes.push(id === 'four-wing' ? 'It became a flier: two pairs of veined wings on a light body.' : 'It became a flier: skin wings on long fingers, on a light body.')
      }
    }
  } else if (job === 'flipper') {
    l.job = 'swim'; l.type = 'flipper'; l.reach = clamp(l.reach ?? 0.6, 0.4, 1)
  } else if (job === 'tentacle') {
    l.job = 'grasp'; l.type = 'tentacle'; l.reach = Math.max(l.reach ?? 0, 1)
  }
  // when the type cannot show the job, the badge still says what the person chose
  if (jobOf(l) !== job) l.as = job
  if (was === 'leg' && job !== 'leg') notes.push(`Lifted the ${LIMB_PLACE[where] ?? 'middle'} ${job === 'arm' ? 'feet off the ground: they are hands now' : `limbs off the ground: they are ${job}s now`}.`)
  else if (was !== 'leg' && job === 'leg') notes.push(`Put the ${LIMB_PLACE[where] ?? 'middle'} ${was}s down: they are feet now and it walks on them.`)
  else notes.push(`The ${LIMB_PLACE[where] ?? 'middle'} ${was}s are ${job}s now.`)
}
const LIMB_PLACE = { hind: 'hind', fore: 'front', arms: 'chest' }

// --- keeping the animal able to live ------------------------------------------

// After any edit: plan and leg count follow the limbs, two-leggers balance, legs carry the weight.
function settle(d, notes) {
  if (!WALKERS.includes(d.plan) || !d.limbs) return
  sortMids(d)
  const walking = d.limbs.filter(l => jobOf(l) === 'leg' && l.job === 'leg')
  const pairs = new Set(walking.map(l => String(l.at))).size, legs = pairs * 2
  const arms = d.limbs.some(l => l.at === 'arms' && jobOf(l) !== 'leg')
  const crawler = d.limbs.some(l => l.type === 'arched')
  const wings = d.limbs.some(l => jobOf(l) === 'wing')
  let plan = d.plan
  if (wingModule(d)) plan = 'flier'
  else if (d.plan === 'flier' && wings && legs <= 4) plan = 'flier'
  else if (legs <= 2) plan = 'biped'
  else if (legs === 4) plan = arms ? 'centaur' : 'quadruped'
  else if (legs === 6) plan = d.plan === 'segmented' ? 'segmented' : 'hexapod'
  else if (legs === 8) plan = d.plan === 'segmented' ? 'segmented' : 'octopod'
  else plan = 'segmented'
  if (d.plan === 'flier' && plan !== 'flier') delete d.body
  if (plan === 'flier' && !d.body?.form) d.body = { form: 'membrane', span: 1.5 }
  if (plan !== d.plan) {
    notes.push({ biped: 'It walks on two legs now; its hips moved under its weight so it can stand.', quadruped: 'It walks on four legs now.', centaur: 'It walks on four legs and keeps two arms free.', hexapod: 'It walks on six legs now.', octopod: 'It walks on eight legs now.', segmented: `It crawls on ${legs} legs now.` }[plan])
    d.plan = plan
  }
  d.legs = legs
  const hind = d.limbs.find(l => l.at === 'hind')
  if (plan === 'biped' || (plan === 'flier' && legs === 2)) {
    // On two legs the hips go under the weight (the grower does that) and a tail balances the head
    if (hind && ['pillar', 'sprawled', 'arched'].includes(hind.type) && !crawler) {
      hind.type = 'digitigrade'
      notes.push('Gave it running legs: pillars and sprawling legs cannot balance a body on two feet.')
    }
    if (plan === 'biped') {
      if (!d.tail) { d.tail = { type: 'rudder', length: 0.8 }; notes.push('Grew a tail to balance its head over its hips.') }
      else if (d.tail.length < 0.6) { d.tail.length = 0.7; notes.push('Lengthened its tail to balance it on two legs.') }
      if (['whip', 'plume', 'prehensile', 'split'].includes(d.tail.type) && d.neck.length > 0.35) { d.tail.type = 'rudder'; d.tail.length = Math.max(d.tail.length, 0.9); notes.push('Gave it a heavy tail to balance its head over its hips.') }
      if (d.legLength < 0.6) { d.legLength = 0.6; notes.push('Lengthened its legs so it can stride upright.') }
      if (d.torso && ['heavy', 'sprawled'].includes(d.torso.type)) { d.torso = { ...d.torso, type: 'cursorial', belly: undefined, sag: undefined }; for (const k in d.torso) if (d.torso[k] === undefined) delete d.torso[k]; notes.push('Made its trunk a lean beam it can carry level over its hips.') }
    }
  }
  // the slenderest legs an animal can stand on fall with its size (as the judge reads bones)
  const most = 1.6 * d.size ** -0.3
  for (const l of walking) {
    const slender = d.legLength / ((STOUT[l.type] ?? 1) * (l.thick ?? 1))
    if (slender > most) {
      const need = r3(clamp(d.legLength / (most * (STOUT[l.type] ?? 1)), LIMB_RANGES.thick[0], LIMB_RANGES.thick[1]))
      if (need > (l.thick ?? 1)) { l.thick = need; if (!notes.thickened) { notes.push(`Thickened its legs so they can carry ${fmtSize(d.size)} of animal.`); notes.thickened = true } }
    }
  }
  delete notes.thickened
  if (d.legLength > 2.2 && d.size > 12) { d.legLength = 2.2; notes.push('Shortened its legs: at this size longer ones would snap.') }
}

// The grower measures neck, head, tail and legs in trunk lengths, so a longer trunk is everything
// else a little shorter against it. d.trunk remembers how far it has been stretched.
function longerTrunk(d, k) {
  if (!Number.isFinite(k) || Math.abs(k - 1) < 1e-4) return
  d.trunk = r3((d.trunk ?? 1) * k)
  d.neck.length = r3(clamp(d.neck.length / k, 0.1, 1.5))
  d.head.length = r3(clamp(d.head.length / k, 0.15, 0.7))
  if (d.tail) d.tail.length = r3(clamp(d.tail.length / k, ...TAIL_RANGES.length))
  d.legLength = r3(clamp(d.legLength / k, 0.25, 2.5))
  for (const l of d.limbs ?? []) if (l.reach !== undefined) l.reach = r3(clamp(l.reach / k, ...LIMB_RANGES.reach))
}

const fmtSize = s => s < 1 ? `${Math.round(s * 100)} cm` : `${s < 10 ? s.toFixed(1) : Math.round(s)} m`

// a middle pair takes the walking type of the body, or crawls when the body crawls
function midType(d, hind) {
  if (d.limbs?.some(l => l.type === 'arched') || d.plan === 'segmented' || d.plan === 'octopod') return 'arched'
  const t = hind?.type ?? 'digitigrade'
  return ['hopper', 'stilt'].includes(t) ? 'digitigrade' : t
}

// Middle pairs sit in design order from back to front, so their keys (mid, mid1...) run that way.
function sortMids(d) {
  const mids = d.limbs.filter(l => typeof l.at === 'number').sort((a, b) => a.at - b.at || (b.side ?? 0) - (a.side ?? 0))
  let k = 0
  d.limbs = d.limbs.map(l => typeof l.at === 'number' ? mids[k++] : l)
}

// Push the moved pair clear of its neighbours; legs closer than this cross when they swing.
const GAP = 0.14
function spaceOut(d, l) {
  const others = d.limbs.filter(o => o.at !== l.at && !(o.side && l.side && o.at === l.at)).map(o => o.at === 'hind' ? 0 : o.at === 'fore' ? 1 : o.at === 'arms' ? null : +o.at).filter(x => x !== null)
  const want = l.at
  let at = want
  for (let pass = 0; pass < 4; pass++) for (const o of others) if (Math.abs(at - o) < GAP) at = at >= o ? o + GAP : o - GAP
  at = clamp(at, GAP, 1 - GAP)
  if (others.some(o => Math.abs(at - o) < GAP - 1e-6)) at = want
  for (const o of d.limbs) if (o.at === want) o.at = r3(at)
  return Math.abs(at - want) > 0.005
}

function widestGap(d) {
  const at = [0, 1, ...d.limbs.filter(l => typeof l.at === 'number').map(l => l.at)].sort((a, b) => a - b)
  let best = 0.5, gap = 0
  for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > gap) { gap = at[i] - at[i - 1]; best = (at[i] + at[i - 1]) / 2 }
  if (gap < GAP * 2) no('There is no room left along the trunk for another pair; make the body longer first')
  return best
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
const placeWords = at => at < 0.35 ? 'near the hips' : at > 0.65 ? 'near the shoulders' : 'in the middle of the trunk'
const aPlan = d => d.plan === 'shelled' ? (d.body?.form === 'snail' ? 'a snail' : 'a tortoise') : ({ quadruped: 'a four-legged walker', biped: 'a two-legged runner', hexapod: 'a six-legged walker', octopod: 'an eight-legged crawler', centaur: 'a centaur', serpent: 'a serpent', segmented: 'a many-legged crawler', swimmer: 'a swimmer', flier: 'a flier', radial: 'a radial animal', bell: 'a bell' }[d.plan] ?? `a ${d.plan}`)

function heroOf(d) {
  const star = d.modules?.find(u => u.hero)
  return star?.id ?? d.ornaments?.find(o => o.kind !== 'glow')?.kind ?? d.ornaments?.[0]?.kind ?? 'none'
}

const lifeOf = d => ({ home: d.life?.home, domain: d.domain, plan: d.plan, size: d.size, diet: d.diet, hunt: d.life?.hunt, defend: d.life?.defend, sense: d.life?.sense, social: d.life?.social, active: d.life?.active })

// A module's own numbers: the first parameter whose name matches, moved within its range.
function moduleParam(d, p, names, cmd, notes) {
  const slot = p.slice(7), u = d.modules?.find(x => x.slot === slot) ?? no(`It has no ${slot} module`)
  const m = MODULES.get(u.id), key = Object.keys(m?.params ?? {}).find(k => names.some(n => k.toLowerCase().includes(n)) && Array.isArray(m.params[k]))
  if (!key) no(`${u.id.replace(/-/g, ' ')} has nothing like that to change`)
  const [lo, hi] = m.params[key]
  u.params = { ...u.params, [key]: amount(cmd, u.params?.[key] ?? (lo + hi) / 2, lo, hi) }
  return p
}

// rolling one part is a helper of randomize, not a command of its own
const rollPart = OPS.rollPart
delete OPS.rollPart

export { OPS }
