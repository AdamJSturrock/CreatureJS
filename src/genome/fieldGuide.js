// Field-guide entries written from measured facts of the grown body: size from
// the plan's bounds, weight from the volume of its flesh, legs, wings, arms and
// eyes counted from its chains and parts, gait from its feet and drives, diet
// from its niche and a voice estimated from its size and neck.

import { Rng, hash } from '../core/rng.js'
import { CLADES, grow, resolveGenome } from './genome.js'
import { ecologyOf } from './ecology.js'
import { sizeClass } from './allometry.js'

const DENSITY = { land: 1000, burrower: 1050, amphibious: 1010, sea: 1025, air: 650 }

/**
 * Measure a plan: { length, height, shoulder, span, volume, mass, legs, arms, wings, fins, tentacles,
 * eyes, horns, tail, glow, drives, medium }. Lengths in metres, volume in m3, mass in kg.
 */
export function measurePlan(plan) {
  const b = plan.bounds, clade = CLADES.get(plan.clade)
  const medium = plan.genome?.domain ?? clade?.medium ?? 'land'
  let volume = 0
  // A chain's root sits inside its parent; samples there are not counted twice.
  const inside = (c, p) => {
    const P = plan.chains[c.parent]
    if (!P || P.build === 'bones') return false
    for (let k = 0; k <= 16; k++) {
      const q = P.point(k / 16), r = P.radiusAt(k / 16) * Math.min(P.widthAt(k / 16), P.heightAt(k / 16))
      if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < r) return true
    }
    return false
  }
  for (const c of plan.chains) {
    if (c.build === 'bones') continue
    const n = 24
    let prev = c.point(0)
    for (let i = 1; i <= n; i++) {
      const t = i / n, p = c.point(t), tm = (i - 0.5) / n, r = c.radiusAt(tm), mid = c.point(tm)
      if (!inside(c, mid)) volume += Math.PI * r * r * c.widthAt(tm) * c.heightAt(tm) * Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2])
      prev = p
    }
  }
  // Masses overlap the chains they sit on; count about half of each.
  for (const m of plan.masses) if (!m.shape || m.shape === 'ellipsoid') volume += (4 / 3) * Math.PI * m.r[0] * m.r[1] * m.r[2] * 0.5
  const kinds = {}
  for (const p of plan.parts) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1
  const roles = {}
  for (const c of plan.chains) if (c.build !== 'bones') roles[c.role] = (roles[c.role] ?? 0) + 1
  const legChains = new Set(plan.contacts.map(f => plan.chains[f.chain].role))
  // Arms that walk may carry the 'leg' role for the motion system; their names still say what they are.
  const armlike = plan.contacts.length && plan.contacts.every(f => /^(arm|tentacle)/i.test(plan.chains[f.chain].name) && !roles.arm)
  const walksOn = legChains.has('tentacle') || armlike ? 'tentacle' : legChains.has('leg') || !legChains.size ? 'leg' : [...legChains][0]
  const spines = plan.chains.filter(c => c.role === 'spine')
  let shoulder = 0
  for (const c of spines) for (let i = 0; i <= 8; i++) shoulder = Math.max(shoulder, c.point(i / 8)[1] + c.radiusAt(i / 8) * c.heightAt(i / 8))
  // Horns worth naming grow from the head; ridges and knobs elsewhere use the same part.
  const horns = plan.parts.filter(p => (p.kind === 'horn' || p.kind === 'tusk') && ['head', 'jaw'].includes(plan.chains[p.chain]?.role)).length
  const length = b.max[2] - b.min[2]
  // Big fliers cannot be solid: gas cells and hollow bones carry them, so density falls with size.
  const density = medium === 'air' ? Math.max(60, Math.min(DENSITY.air, DENSITY.air * (Math.max(length, b.max[0] - b.min[0]) / 2) ** -0.6)) : DENSITY[medium] ?? 1000
  const row = plan.drives.find(d => d.type === 'row')
  return {
    length, height: b.max[1] - Math.max(0, b.min[1]), span: b.max[0] - b.min[0], shoulder: shoulder || b.max[1],
    volume, mass: volume * density, density, medium, flippers: row?.chains?.length ?? (row?.chain ? 1 : 0),
    legs: plan.contacts.length, walksOnArms: legChains.has('arm') && legChains.has('leg'), walksOn, bell: !!roles.bell,
    arms: roles.arm ?? 0, wings: (roles.wing ?? 0) + (kinds.wing ?? 0), fins: (roles.fin ?? 0) + (kinds.fin ?? 0), tentacles: roles.tentacle ?? 0,
    eyes: kinds.eye ?? 0, horns, tail: !!roles.tail, neck: plan.chains.find(c => c.role === 'neck'),
    glow: (kinds.lure ?? 0) + (kinds.glow ?? 0) + (kinds.photophore ?? 0), domes: plan.drives.find(d => d.type === 'pulse')?.parts?.length ?? 0,
    drives: plan.drives.map(d => d.type)
  }
}

const fmtLen = m => m < 0.1 ? `${Math.round(m * 100)} cm` : m < 1 ? `${Math.round(m * 100)} cm` : m < 10 ? `${(Math.round(m * 10) / 10).toFixed(1).replace(/\.0$/, '')} m` : `${Math.round(m)} m`
function fmtMass(kg) {
  if (kg < 1) return `${Math.max(1, Math.round(kg * 1000 / (kg < 0.1 ? 1 : 10)) * (kg < 0.1 ? 1 : 10))} g`
  if (kg < 100) return `${Math.round(kg)} kg`
  if (kg < 1000) return `${Math.round(kg / 10) * 10} kg`
  const t = kg / 1000
  if (t < 10) return `${(Math.round(t * 10) / 10).toString()} tonnes`
  if (t < 1000) return `${Math.round(t)} tonnes`
  const k = 10 ** (Math.floor(Math.log10(t)) - 1)
  return `${(Math.round(t / k) * k).toLocaleString('en-GB')} tonnes`
}
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const num = n => NUM[n] ?? String(n)
const cap = s => s.charAt(0).toUpperCase() + s.slice(1)

/** Estimated call: fundamental in Hz from body length, and a plain description. */
export function voiceOf(facts, genome) {
  const L = Math.max(0.02, facts.length), neck = facts.neck ? 1.15 : 1
  const f0 = Math.round(300 * L ** -1.3 / neck)
  const cov = genome?.skin?.covering, temper = genome?.temper ?? {}
  const sea = facts.medium === 'sea'
  let kind
  if (f0 < 20) kind = sea ? 'a slow song pitched mostly below human hearing, felt as a pressure in the chest when close' : 'a rumble mostly below human hearing; what reaches the ear is a slow, dry rattle of overtones'
  else if (f0 < 90) kind = sea ? 'a low moan that carries a long way through water' : facts.domes ? 'a deep, doubled hoot that swells as the domes on its back fill' : 'a low booming call'
  else if (f0 < 400) kind = cov === 'chitin' || cov === 'plate' ? 'a hard ticking that runs into a rattle' : (temper.bold ?? 0.5) > 0.65 ? 'a short barking growl' : 'a hoarse hoot, often repeated'
  else if (f0 < 2000) kind = cov === 'chitin' ? 'a train of dry clicks' : 'a reedy two-note whistle'
  else kind = 'a thin, high trill near the top of human hearing'
  return { f0, kind }
}

const DIET = {
  grazer: ['crops low growth for most of the day', 'feeds with its head down and its eyes up'],
  browser: ['strips growth from well above the ground', 'feeds selectively, a mouthful here and there'],
  hunter: ['runs its prey down in the open', 'hunts by pursuit and gives up quickly when it fails'],
  ambusher: ['waits for prey to come to it', 'can keep still for longer than most observers'],
  scavenger: ['eats what others leave', 'follows larger animals for what they leave behind'],
  filterer: ['strains small food from the MEDIUM', 'feeds by sieving and never seems to hurry'],
  engineer: ['digs and builds, and other animals use what it makes', 'reshapes the ground it lives on']
}
const PLACE = { land: 'open ground', sea: 'open water', air: 'the air', amphibious: 'the shallows', burrower: 'loose soil' }

/**
 * A short field-guide entry. input: a genome or a grown plan. Every fact in the
 * text is measured from the body. Returns { title, binomial, facts, text }.
 */
export function fieldGuide(input, { planet } = {}) {
  const plan = input && input.joints && input.chains ? input : grow(input)
  const g = plan.genome ? resolveGenome(plan.genome) : null
  const clade = CLADES.get(plan.clade), f = measurePlan(plan), rng = new Rng(hash(`guide/${g?.seed ?? 1}`))
  const eco = clade ? ecologyOf(clade) : null
  const niche = g?.niche ?? eco?.niches[0] ?? 'grazer', domain = g?.domain ?? f.medium
  const title = g?.name?.common ?? clade?.name ?? 'Unnamed animal', binomial = g?.name?.binomial ?? ''
  const where = planet ?? g?.planet?.name
  const s = []

  // Size and weight.
  const cls = sizeClass(g?.size ?? f.length)
  const article = /^[aeiou]/.test(cls) ? 'An' : 'A'
  const flier = f.wings > 0 && domain === 'air', tall = f.height > f.length * 1.1
  const dims = flier ? `${fmtLen(f.span)} across the wings and ${fmtLen(f.length)} long`
    : tall ? `${fmtLen(f.height)} tall and ${fmtLen(f.length)} long`
    : f.legs >= 2 && f.walksOn === 'leg' ? `about ${fmtLen(f.length)} long and ${fmtLen(f.shoulder)} at the shoulder`
    : f.legs >= 2 ? `about ${fmtLen(f.length)} across and ${fmtLen(f.height)} tall` : `about ${fmtLen(f.length)} long`
  s.push(`${article} ${cls} ${clade?.name.toLowerCase() ?? 'animal'} of ${PLACE[domain] ?? 'open ground'}${where ? ` on ${where}` : ''}, ${dims}. A grown animal weighs about ${fmtMass(f.mass)}.`)

  // How it moves.
  const moves = []
  if (f.legs) {
    if (f.walksOn === 'tentacle' || (f.walksOn === 'arm' && !f.walksOnArms)) moves.push(`walks on ${num(f.legs)} of its arms`)
    else if (f.walksOnArms) moves.push(`walks on its knuckles${f.legs > 2 ? ` and ${f.legs - 2 > 0 ? 'hind feet' : ''}` : ''}`.replace(/ and $/, ''))
    else if (f.legs === 2) moves.push(f.tail ? 'runs on two legs, balanced by its tail' : 'walks upright on two legs')
    else moves.push(`walks on ${num(f.legs)} legs`)
  }
  if (f.drives.includes('flap')) moves.push(`flies on ${num(f.wings)} wings`)
  if (f.drives.includes('ray')) moves.push(`rows through the ${domain === 'air' ? 'air' : 'water'} on waves along its wing`)
  const slithers = f.drives.includes('slither') && domain !== 'sea'
  if (f.drives.includes('undulate') && !slithers && (domain === 'sea' || domain === 'amphibious' || !f.legs)) moves.push(f.legs ? 'swims with its body and tail' : 'swims by long waves of the body')
  if (f.drives.includes('row') && !f.legs) moves.push(f.flippers > 1 ? `rows with ${num(f.flippers)} flippers` : 'drives itself with its tail')
  if (f.drives.includes('jet')) moves.push(f.bell ? 'travels by slow pulses of its bell' : 'jets backwards by squeezing water from its mantle')
  if (slithers) moves.push('travels on a wave of its body')
  if (f.drives.includes('arms')) moves.push('pulls itself along on its arms')
  if (f.drives.includes('drift')) moves.push('drifts with the current')
  if (moves.length) {
    const heavy = f.mass > 5000 && f.legs
    s.push(`It ${moves.slice(0, 2).join(' and ')}${heavy && rng.chance(0.6) ? ', and each step can be felt before it is heard' : ''}.`)
  }

  // Diet and temperament.
  const d = DIET[niche] ?? DIET.grazer, t = plan.temper ?? g?.temper ?? {}
  const pursuit = niche === 'hunter' && (domain === 'sea' || !f.legs) ? 1 : rng.int(0, d.length - 1)
  let diet = `${/^[aeiou]/.test(niche) ? 'An' : 'A'} ${niche}, it ${d[pursuit].replace('MEDIUM', domain === 'air' ? 'air' : domain === 'land' || domain === 'burrower' ? 'soil and leaf litter' : 'water')}`
  if ((t.social ?? 0.5) > 0.7 && !['hunter', 'ambusher'].includes(niche)) diet += ', and is seldom seen alone'
  else if ((t.social ?? 0.5) < 0.3) diet += ', and keeps to itself'
  s.push(diet + '.')

  // Notable body features.
  const notes = []
  if (f.eyes >= 4) notes.push(`${cap(num(f.eyes / 2 | 0))} pairs of eyes give it an unusually wide view`)
  if (f.horns >= 2 && f.horns <= 6) notes.push(`its ${num(f.horns)} horns ${rng.chance() ? 'keep growing through life, so the oldest animals carry the longest' : 'are used more for shoving than for show'}`)
  if (f.domes >= 2) notes.push(`the ${num(f.domes)} domes along its back are resonators, not armour`)
  if (f.arms && !f.walksOnArms && f.legs >= 6) notes.push(`it carries ${num(f.arms)} claws ahead of its legs, and uses them for everything`)
  else if (f.arms && !f.walksOnArms && f.legs) notes.push(`it keeps ${num(f.arms)} arms folded against the chest until they are needed`)
  if (f.tentacles >= 4) notes.push(`it has ${num(f.tentacles)} arms, each with a mind of its own as far as an observer can tell`)
  if (f.glow) notes.push('its lights are worth waiting for after dark')
  if (f.density < 300) notes.push('gas cells in its body carry most of its weight')
  const blood = g?.planet?.ancestry?.blood?.id
  const BLOODWORD = { haem: 'crimson', cyanin: 'blue', erythrin: 'violet', chloro: 'green', vanadin: 'yellow' }
  if (blood && rng.chance(0.5)) notes.push(`the inside of its mouth shows the ${BLOODWORD[blood] ?? blood} of its blood`)
  if (notes.length) s.push(cap(notes.slice(0, 2).join('; ')) + '.')

  // Voice.
  const v = voiceOf(f, { ...g, temper: t })
  s.push(`Its call is ${v.kind}${v.f0 >= 20 && v.f0 < 4000 ? `, near ${v.f0 < 100 ? v.f0 : Math.round(v.f0 / 10) * 10} Hz` : ''}.`)

  // A dry closing remark, chosen to fit.
  const close = []
  if (['hunter', 'ambusher'].includes(niche) && f.mass > 60) close.push('Best watched from a distance.', 'Observers are advised to stay downwind.')
  if (niche === 'ambusher') close.push('Easily mistaken for part of the landscape until it moves.')
  if (f.mass > 20000) close.push('It is not interested in you, which is to its credit.', 'The ground around a resting herd is worth avoiding for a day or two.')
  if (f.mass < 2) close.push('Common, but rarely seen for long.', 'Patience is rewarded; sudden movement is not.')
  if ((t.curious ?? 0.5) > 0.7) close.push('It will often come closer to look at an observer who sits still.')
  if ((t.bold ?? 0.5) < 0.3) close.push('It is usually gone before you know it was there.')
  if (close.length) s.push(close[rng.int(0, close.length - 1)])

  return { title, binomial, facts: { ...f, neck: !!f.neck, voice: v }, text: s.join(' ').replace(/\s+/g, ' ').replace(/ ,/g, ',') }
}
