// A small, stable account of what an animal is and can do, for code outside CreatureJS:
// games, city and vehicle builders, AI agents. Plain JSON in, plain JSON out, no three.js.
// The fields below are a promise: they may gain siblings but keep their names and meanings.
// Version 1.

import { resolveGenome, grow } from './genome.js'
import { resolvePlanet } from './planet.js'
import '../clades/index.js'

export const SUMMARY_VERSION = 1
const ROLE = { leg: 'legs', arm: 'arms', wing: 'wings', fin: 'fins', tentacle: 'tentacles' }
const r2 = x => Math.round(x * 100) / 100

/**
 * @param {object} genome  any genome createCreature accepts (resolved or not)
 * @param {object} [plan]  its grown plan, if you have it already
 * @returns {{
 *   v: number, name: string|null, clade: string,
 *   size: { length: number, height: number, width: number, mass: number },   metres and kilograms, standing at rest
 *   medium: 'land'|'sea'|'air'|'amphibious'|'burrower', moves: string[],     'walk' 'run' 'hop' 'climb' 'swim' 'fly' 'glide' 'slither' 'crawl' 'float' 'dig'
 *   posture: 'upright'|'level'|'sprawled'|'none',
 *   limbs: { legs: number, arms: number, wings: number, fins: number, tentacles: number },
 *   hands: 'none'|'hooks'|'grasp'|'grasp-thumb',
 *   diet: string|null, niche: string|null, social: 'solitary'|'pair'|'group'|'colony',
 *   senses: { main: string|null, eyes: number },
 *   active: 'day'|'night'|'dusk'|'always',
 *   temper: { bold: number, calm: number, curious: number, social: number },   0 to 1
 *   home: string|null,
 *   planet: { gravity: number, air: number, light: { flux: number, star: string }, temperature: number, water: number }
 * }}
 */
export function summarize(genome, plan) {
  const g = resolveGenome(genome), p = plan ?? grow(g), d = p.info?.design ?? g.skin?.design ?? {}, life = d.life ?? {}
  const lo = p.bounds?.min ?? [0, 0, 0], hi = p.bounds?.max ?? [0, 0, 0]
  const length = r2(hi[2] - lo[2]), height = r2(hi[1] - Math.min(0, lo[1])), width = r2(hi[0] - lo[0])
  const limbs = { legs: 0, arms: 0, wings: 0, fins: 0, tentacles: 0 }
  for (const c of p.chains) { const k = ROLE[c.role]; if (k) limbs[k]++ }
  // A limb used as an arm (a job the editor gives) counts as an arm, not a leg.
  for (const c of p.chains) if (c.role === 'leg' && c.style?.job === 'arm') { limbs.legs--; limbs.arms++ }
  const feet = p.contacts?.length ?? 0, upright = d.plan === 'upright' || (limbs.arms > 0 && feet === 2)
  const medium = g.domain ?? d.domain ?? (p.grounded ? 'land' : 'sea')
  const moves = new Set()
  if (feet) { moves.add('walk'); if (feet >= 2 && (p.info?.gears?.run ?? 1)) moves.add('run') }
  for (const dr of p.drives ?? []) moves.add({ undulate: 'swim', jet: 'swim', row: 'swim', flap: 'fly', glide: 'glide', slither: 'slither', roll: 'roll', drift: 'float', hop: 'hop', climb: 'climb', crawl: 'crawl', dig: 'dig' }[dr.type] ?? dr.type)
  if (limbs.wings && !moves.has('fly')) moves.add(p.info?.flies === false ? 'glide' : 'fly')
  if (medium === 'sea' || limbs.fins) moves.add('swim')
  if (medium === 'burrower') moves.add('dig')
  const hand = p.chains.find(c => c.role === 'arm' || c.style?.job === 'arm'), digits = p.chains.filter(c => c.role === 'digit').length
  const hands = !limbs.arms ? 'none' : hand?.style?.thumb || d.hands === 'thumb' ? 'grasp-thumb' : digits ? 'grasp' : 'hooks'
  const social = { solitary: 'solitary', pair: 'pair', herd: 'group', pack: 'group', school: 'group', flock: 'group', troop: 'group', swarm: 'colony', colony: 'colony', hive: 'colony' }[life.social] ?? ((g.temper?.social ?? 0.5) > 0.7 ? 'group' : 'solitary')
  const eyes = p.parts?.filter(x => x.kind === 'eye').length ?? 0
  const mass = r2(1000 * (p.info?.volume ?? length * Math.max(0.05, height * 0.45) * Math.max(0.05, width * 0.7) * 0.5))
  const pl = resolvePlanet(g.planet ?? null), w = pl?.world ?? pl ?? {}
  return {
    v: SUMMARY_VERSION, name: typeof g.name === 'string' ? g.name : g.name?.common ?? null, clade: g.clade,
    size: { length, height, width, mass },
    medium, moves: [...moves], posture: upright ? 'upright' : !feet ? 'none' : d.plan === 'serpent' ? 'none' : (p.info?.sprawl ?? 0) > 0.5 ? 'sprawled' : 'level',
    limbs, hands, diet: d.diet ?? null, niche: g.niche ?? null, social,
    senses: { main: life.sense ?? null, eyes }, active: life.active ?? 'day',
    temper: { bold: 0.5, calm: 0.5, curious: 0.5, social: 0.5, ...g.temper }, home: life.home ?? null,
    planet: { gravity: w.gravity ?? 1, air: w.air ?? 1, light: { flux: w.light?.flux ?? 1, star: w.light?.star ?? 'G' }, temperature: w.temperature ?? 18, water: w.water ?? 0.6 }
  }
}
