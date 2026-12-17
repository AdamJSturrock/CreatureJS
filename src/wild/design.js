// The design as data: what the Studio edits and the MCP tools speak. Stable ids, a check with
// helpful messages, a plain description with the reasons for what the animal looks like, and the
// genome that grows it.

import { HOMES, PLANS, DESIGN_VERSION } from './invent.js'
import { checkUse, SLOTS } from './modules/index.js'
import { LIMBS } from '../clades/kit/limbs.js'
import { TAILS } from '../clades/kit/tails.js'
import { TORSOS } from '../clades/kit/torso.js'

const DOMAINS = ['land', 'marsh', 'sea', 'air', 'burrow']
const DIETS = ['plant', 'meat', 'omni', 'insect', 'filter', 'carrion']
const FORMS = { upright: ['ape', 'bear', 'bird', 'lizard', 'insect', 'fourarm'], shelled: ['tortoise', 'snail'], serpent: ['snake', 'worm'], swimmer: ['fluke', 'eel', 'ray', 'flipper'], flier: ['membrane', 'tandem', 'glider'], radial: ['radial'], bell: ['bell'] }
const TAIL_TYPES = [...Object.keys(TAILS), 'fluke']

/**
 * Check a design. Returns a list of problems in plain words, empty when the design is good.
 * @param {object} d
 * @returns {string[]}
 */
export function validateDesign(d) {
  const out = [], is = (ok, msg) => { if (!ok) out.push(msg) }
  if (!d || typeof d !== 'object') return ['a design is an object, such as the one wild(7) returns']
  is(d.v === undefined || d.v <= DESIGN_VERSION, `design format ${d.v} is newer than this library (${DESIGN_VERSION})`)
  is(PLANS.includes(d.plan), `plan "${d.plan}" is not one of ${PLANS.join(', ')}`)
  is(DOMAINS.includes(d.domain), `domain "${d.domain}" is not one of ${DOMAINS.join(', ')}`)
  is(typeof d.size === 'number' && d.size >= 0.03 && d.size <= 60, `size is ${d.size}; it is the body length in metres, 0.03 to 60`)
  is(DIETS.includes(d.diet), `diet "${d.diet}" is not one of ${DIETS.join(', ')}`)
  if (d.life) is(HOMES[d.life.home], `life.home "${d.life.home}" is not one of ${Object.keys(HOMES).join(', ')}`)
  if (FORMS[d.plan]) is(d.body && FORMS[d.plan].includes(d.body.form), `a ${d.plan} needs body.form, one of ${FORMS[d.plan].join(', ')}`)
  const walks = ['quadruped', 'biped', 'hexapod', 'octopod', 'centaur', 'segmented'].includes(d.plan) || (d.plan === 'flier')
  if (walks) {
    is(Array.isArray(d.limbs) && d.limbs.length, `a ${d.plan} needs limbs: [{ job, type, at }]`)
    is(d.torso && TORSOS[d.torso.type], `torso.type "${d.torso?.type}" is not one of ${Object.keys(TORSOS).join(', ')}`)
    is(typeof d.legLength === 'number' && d.legLength >= 0.25 && d.legLength <= 2.5, `legLength is ${d.legLength}; hip height in trunk lengths, 0.25 to 2.5`)
    for (const [i, l] of (d.limbs ?? []).entries()) {
      is(LIMBS[l.type], `limbs[${i}].type "${l.type}" is not one of ${Object.keys(LIMBS).join(', ')}`)
      is(['hind', 'fore', 'arms'].includes(l.at) || (typeof l.at === 'number' && l.at > 0 && l.at < 1), `limbs[${i}].at is ${JSON.stringify(l.at)}; use 'hind', 'fore', 'arms' or a place along the trunk from 0 to 1`)
    }
    is(d.limbs?.some(l => l.at === 'hind'), 'a walking animal needs a hind pair (at: "hind")')
  }
  if (d.tail) is(TAIL_TYPES.includes(d.tail.type), `tail.type "${d.tail.type}" is not one of ${TAIL_TYPES.join(', ')}`)
  is(d.head && typeof d.head.family === 'string', 'head.family is needed (predator, grazer, shovel, serpent, flat, casque, round, insect, turret, dome)')
  for (const [i, u] of (d.modules ?? []).entries()) {
    is(SLOTS.includes(u.slot), `modules[${i}].slot "${u.slot}" is not one of ${SLOTS.join(', ')}`)
    for (const p of checkUse(u)) out.push(`modules[${i}]: ${p}`)
  }
  return out
}

const AN = w => /^[aeiou]/.test(w) ? 'an' : 'a'
const SIZE = s => s < 0.05 ? 'a tiny' : s < 0.5 ? 'a small' : s < 2 ? 'a medium-sized' : s < 6 ? 'a large' : s < 20 ? 'a huge' : 'a colossal'
const METRES = s => s < 1 ? `${Math.round(s * 100)} cm` : `${s < 10 ? s.toFixed(1) : Math.round(s)} m`
const PLAN_WORDS = {
  quadruped: 'four-legged walker', biped: 'two-legged runner', upright: 'upright walker with free hands', shelled: 'shelled animal', hexapod: 'six-legged walker', octopod: 'eight-legged crawler', centaur: 'four-legged walker with two free arms',
  serpent: 'legless crawler', segmented: 'many-legged crawler', swimmer: 'swimmer', flier: 'flier', radial: 'radial animal', bell: 'bell'
}
const DIET_WORDS = { plant: 'eats plants', meat: 'hunts other animals', omni: 'eats what it finds', insect: 'eats small crawling things', filter: 'filters food from the water', carrion: 'eats the dead' }
const HUNT_WORDS = { graze: 'grazes low and wide', browse: 'browses high', dig: 'digs for food', chase: 'runs prey down', ambush: 'waits in ambush', stalk: 'stalks close before it strikes', strike: 'strikes from a coil', snare: 'snares prey in its arms', forage: 'forages as it goes', probe: 'probes crevices', snap: 'snaps prey from the air', filter: 'sieves the water', scavenge: 'follows hunters for scraps' }
const DEFEND_WORDS = { flee: 'flees when threatened', armour: 'relies on armour', spines: 'bristles with spines', size: 'is too big to attack', camouflage: 'hides in plain sight', warning: 'is poisonous and shows it', bluff: 'bluffs, making itself look bigger', burrow: 'dives into its burrow' }
const SOCIAL_WORDS = { solitary: 'lives alone', pair: 'lives in pairs', herd: 'lives in herds', pack: 'hunts in packs', swarm: 'gathers in swarms', school: 'travels in schools' }

/**
 * Describe a design in plain words, with the reason for each visible choice.
 * @param {object} d
 * @returns {string}
 */
export function describeDesign(d) {
  const L = d.life ?? {}, H = HOMES[L.home] ?? { about: d.domain }, why = d.why ?? {}
  const kind = PLAN_WORDS[d.plan] ?? d.plan, form = d.body?.form && !['radial', 'bell', 'snake'].includes(d.body.form) ? ` (${d.body.form})` : ''
  const lines = [`${SIZE(d.size).replace(/^a /, AN(SIZE(d.size).slice(2)) + ' ')} ${kind}${form}, ${METRES(d.size)} long, from ${H.about}.`]
  const life = [DIET_WORDS[d.diet], HUNT_WORDS[L.hunt], DEFEND_WORDS[L.defend], SOCIAL_WORDS[L.social]].filter(Boolean)
  if (life.length) lines.push(`It ${life.join(', ')}${L.active && L.active !== 'always' ? `, and is out by ${L.active === 'day' ? 'day' : L.active === 'night' ? 'night' : 'dusk'}` : ''}.`)
  const reasons = ['body', 'legs', 'arms', 'asym', 'hero', 'eyes', 'heads', 'trunk', 'tail', 'skin', 'colour', 'ancestry'].map(k => why[k]).filter(Boolean)
  if (d.lineage?.changes?.length) reasons.push(`over ${d.lineage.generations} generations it evolved ${d.lineage.changes.join(', ')}`)
  for (const r of reasons) lines.push(r.charAt(0).toUpperCase() + r.slice(1) + '.')
  return lines.join(' ')
}

/**
 * The genome that grows a design: { clade: 'wild', seed, size, skin: { design } }.
 * @param {object} d
 * @param {object} [extra]  more genome fields (age, variation, genes, ...)
 */
export function wildGenome(d, extra = {}) {
  const seed = typeof d.seed === 'number' ? d.seed : undefined
  const out = { clade: 'wild', seed: seed ?? String(d.seed ?? d.id), size: Math.min(60, Math.max(0.03, d.size)), ...extra, skin: { ...extra.skin, design: d } }
  if ((d.sex === 0 || d.sex === 1) && extra.sex === undefined) out.sex = d.sex
  return out
}
