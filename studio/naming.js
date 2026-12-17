// Names, sizes and the short facts line under the species name.
// Wild animals are named from how they live: their showiest feature, body plan and home.

import { CLADES, resolveGenome } from '../src/genome/genome.js'
import { nameSpecies } from '../src/genome/names.js'
import { inventStem, inventWord, capital, cleanWord } from '../src/genome/words.js'
import { Rng, hash } from '../src/core/rng.js'

const HERO = {
  frill: 'Frilled', horns: 'Horned', crest: 'Crested', plates: 'Plated', spines: 'Spined', glow: 'Lantern', drapes: 'Shaggy',
  'shingle-armour': 'Shingled', 'leaf-ears': 'Leaf-eared', tail: 'Whip-tailed', 'tendril-veil': 'Veiled', 'gill-plumes': 'Plumed',
  'fin-curtains': 'Fringed', sail: 'Sail-backed', hood: 'Hooded', arms: 'Long-armed', neck: 'Long-necked', head: 'Great-headed',
  tusks: 'Tusked', claws: 'Sickle-clawed', wings: 'Broad-winged', eyes: 'Many-eyed', armour: 'Armoured', mane: 'Maned', ears: 'Long-eared'
}
const NOUN = {
  quadruped: { meat: ['Stalker', 'Prowler'], plant: ['Grazer', 'Browser'], filter: ['Sifter'], insect: ['Forager'], carrion: ['Scavenger'], omni: ['Rover', 'Forager'] },
  biped: { meat: ['Strider', 'Runner'], plant: ['Strider', 'Wader'], any: ['Strider'] },
  hexapod: { any: ['Skitter', 'Sixfoot', 'Trundler'] },
  octopod: { any: ['Creeper', 'Spinner', 'Weaver'] },
  centaur: { any: ['Reacher', 'Sentinel'] },
  serpent: { any: ['Coil', 'Slider', 'Glider'] },
  segmented: { any: ['Crawler', 'Delver', 'Borer'] },
  swimmer: { any: ['Swimmer', 'Cruiser'], ray: ['Ray', 'Skimmer'], eel: ['Eel', 'Lasher'], flipper: ['Paddler', 'Diver'] },
  flier: { any: ['Wing', 'Flitter', 'Soarer'], glider: ['Glider'], membrane: ['Flitter', 'Wing'] },
  radial: { any: ['Star', 'Crown', 'Wheel'] },
  bell: { any: ['Bell', 'Drifter', 'Lantern'] }
}
const GENUS = { quadruped: 'therium', biped: 'dromus', hexapod: 'podus', octopod: 'arachnus', centaur: 'taurus', serpent: 'ophis', segmented: 'scolex',
  swimmer: 'ichthys', flier: 'pteryx', radial: 'aster', bell: 'nema' }
const DIET = { meat: 'Hunter', plant: 'Grazer', filter: 'Filter feeder', insect: 'Insect eater', carrion: 'Scavenger', omni: 'Omnivore' }
const HOME = s => s ? capital(String(s).replace(/[-_]/g, ' ')) : null

/** A common name and binomial for a wild design, seeded by the design. */
export function wildName(d) {
  const r = new Rng(hash(`studio-name/${d.seed ?? d.id}`))
  const nouns = NOUN[d.plan] ?? NOUN.quadruped, list = nouns[d.body?.form] ?? nouns[d.diet] ?? nouns.any ?? Object.values(nouns)[0]
  const noun = r.pick(list), hero = HERO[d.hero] ?? null, home = HOME(d.home)
  let common = hero && r.chance(0.75) ? `${hero} ${noun}` : home ? `${home} ${noun}` : noun
  if (hero && home && r.chance(0.25)) common = `${home} ${hero} ${noun}`
  let genus = ''
  for (let i = 0; i < 20 && (!genus || !cleanWord(genus)); i++) genus = capital(inventStem(r) + (GENUS[d.plan] ?? 'zoon'))
  let species = ''
  for (let i = 0; i < 20 && (!species || !cleanWord(species)); i++) species = inventWord(r, { syllables: r.int(2, 3) }).toLowerCase()
  return { common, binomial: `${genus} ${species}` }
}

const designOf = g => g.skin?.design ?? g.design ?? null

/** A genome with a name, keeping one it already has. */
export function named(genome) {
  const g = resolveGenome(genome)
  if (g.name) return g
  try {
    const d = designOf(g)
    return resolveGenome({ ...g, name: d ? wildName(d) : nameSpecies(g) })
  } catch { return g }
}

/** A length for people: 3.2 cm, 45 cm, 2.7 m, 34 m. */
export function fmtSize(m) {
  if (m < 0.1) return `${(m * 100).toFixed(1).replace(/\.0$/, '')} cm`
  if (m < 1) return `${Math.round(m * 100)} cm`
  if (m < 10) return `${m.toFixed(1).replace(/\.0$/, '')} m`
  return `${Math.round(m)} m`
}

/** A mass for people: 40 g, 12 kg, 3.4 tonnes. */
export function fmtMass(kg) {
  if (kg < 1) return `${Math.max(1, Math.round(kg * 1000))} g`
  if (kg < 1000) return `${Math.round(kg)} kg`
  const t = kg / 1000
  return t < 10 ? `${t.toFixed(1).replace(/\.0$/, '')} tonnes` : `${Math.round(t).toLocaleString('en')} tonnes`
}

const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s
const LEGS = n => ({ 0: 'Legless', 2: 'Two-legged', 4: 'Four-legged', 6: 'Six-legged', 8: 'Eight-legged' }[n] ?? `${n}-legged`)

/** The facts line: body, size, diet and home for wild animals; clade, size and archetype otherwise. */
export function factsOf(genome) {
  const d = designOf(genome)
  if (d) {
    const out = []
    if (d.domain === 'sea') out.push('Swimmer')
    else if (d.domain === 'air') out.push('Flier')
    else out.push(LEGS(d.legs ?? 4))
    out.push(`${fmtSize(genome.size)} long`)
    if (DIET[d.diet]) out.push(DIET[d.diet])
    if (d.home) out.push(HOME(d.home))
    return out
  }
  const clade = CLADES.get(genome.clade), measure = { length: 'long', height: 'tall', span: 'across' }[clade?.measure ?? 'length'] ?? 'long'
  const out = [clade?.name ?? cap(genome.clade), `${fmtSize(genome.size)} ${measure}`]
  if (genome.niche) out.push(cap(genome.niche))
  else if (genome.archetype && genome.archetype !== 'typical') out.push(cap(genome.archetype))
  return out
}

/** Where an animal lives: 'land', 'sea' or 'air', from its design or its clade. */
export function mediumOf(genome) {
  const d = designOf(genome)
  if (d) return d.domain === 'sea' ? 'sea' : d.domain === 'air' ? 'air' : d.domain === 'marsh' ? 'amphibious' : 'land'
  return genome.domain ?? CLADES.get(genome.clade)?.medium ?? 'land'
}
