// Authored species: named, sized and tagged records for every clade, to search
// and spawn from. Tags cover clade, domain, size class, niche, covering, biome
// and mood, so a game can ask for "a large menacing land hunter" and get one.

import { Rng, hash } from '../core/rng.js'
import { CLADES, resolveGenome } from './genome.js'
import { sizeClass } from './allometry.js'
import { ecologyOf, ECOLOGY } from './ecology.js'
import { individual } from './breed.js'

/** Moods a record may carry. */
export const MOODS = ['majestic', 'menacing', 'eerie', 'gentle', 'stoic', 'skittish', 'curious', 'regal']

// [clade, archetype, size m, common, binomial, niche, domain, scheme, biomes, moods, units?, extra?]
const R = [
  ['hexhorn', 'ploughback', 5, 'Ploughback Hexhorn', 'Dravoceras aratrum', 'grazer', 'land', 'savanna', 'plain steppe', 'stoic'],
  ['hexhorn', 'basaltbull', 8.5, 'Basalt Bull', 'Dravoceras basalticum', 'grazer', 'land', 'volcanic', 'volcanic steppe', 'menacing', { 'horns.form': 'fork' }],
  ['hexhorn', 'saltrunner', 2.6, 'Salt Runner', 'Kethoceras salinum', 'browser', 'land', 'desert', 'desert scrub', 'skittish'],
  ['hexhorn', 'cinderhorn', 4, 'Cinderhorn', 'Kethoceras cinereum', 'grazer', 'land', 'ash', 'volcanic', 'eerie', { 'vents.glow': 0.9 }],
  ['hexhorn', 'mossgrinder', 6.5, 'Moss Grinder', 'Dravoceras muscosum', 'browser', 'land', 'forest', 'forest marsh', 'gentle'],

  ['bellowsback', 'stonebellow', 28, 'Stone Bellows', 'Vaurophysa lapidea', 'grazer', 'land', 'slate', 'steppe highland', 'majestic'],
  ['bellowsback', 'emberback', 18, 'Emberback', 'Vaurophysa ignea', 'grazer', 'land', 'volcanic', 'volcanic', 'eerie', { 'domes.glow': 1 }],
  ['bellowsback', 'saltstrider', 36, 'Salt-flat Bellowsback', 'Vaurophysa salina', 'grazer', 'land', 'bone', 'desert', 'stoic'],
  ['bellowsback', 'mirewallow', 22, 'Mire Wallower', 'Vaurophysa palustris', 'grazer', 'land', 'marsh', 'marsh river', 'gentle'],
  ['bellowsback', 'tuskwarden', 52, 'Tusk Warden', 'Vaurophysa custos', 'grazer', 'land', 'savanna', 'plain steppe', 'majestic regal'],

  ['sicklecrest', 'redscythe', 2.6, 'Red Scythe', 'Vexidrepanus ruber', 'hunter', 'land', 'canyon', 'plain scrub', 'menacing'],
  ['sicklecrest', 'dunecutter', 2.1, 'Dune Cutter', 'Vexidrepanus arenarius', 'hunter', 'land', 'desert', 'desert', 'menacing'],
  ['sicklecrest', 'ironcrest', 3.8, 'Ironcrest', 'Vexidrepanus ferreus', 'hunter', 'land', 'rust', 'canyon highland', 'menacing regal'],
  ['sicklecrest', 'nightreaver', 2.3, 'Night Reaver', 'Skardrepanus umbratilis', 'ambusher', 'land', 'ash', 'forest cave', 'eerie menacing'],
  ['sicklecrest', 'fenstalker', 2.4, 'Fen Stalker', 'Skardrepanus palustris', 'ambusher', 'land', 'marsh', 'marsh', 'menacing'],

  ['gillmaw', 'mire', 3.4, 'Mire Gillmaw', 'Gauvostoma limosum', 'ambusher', 'amphibious', 'marsh', 'marsh river', 'menacing'],
  ['gillmaw', 'ventcrown', 2.6, 'Ventcrown', 'Gauvostoma vulcanicum', 'scavenger', 'amphibious', 'volcanic', 'volcanic river', 'eerie'],
  ['gillmaw', 'spadehead', 5.5, 'Spadehead', 'Kravostoma latum', 'ambusher', 'amphibious', 'canyon', 'river', 'menacing'],
  ['gillmaw', 'reedlash', 2.2, 'Reedlash', 'Gauvostoma calamarium', 'hunter', 'amphibious', 'lichen', 'marsh shore', 'skittish'],
  ['gillmaw', 'rafter', 4, 'Rafter Gillmaw', 'Kravostoma natans', 'hunter', 'sea', 'pelagic', 'shore open sea', 'curious'],

  ['shellwright', 'jewelback', 0.9, 'Jewelback', 'Ylmaspis gemmata', 'scavenger', 'land', 'oilslick', 'forest', 'curious'],
  ['shellwright', 'saltstilt', 1.1, 'Salt Stilt', 'Ylmaspis grallatrix', 'grazer', 'land', 'bone', 'desert shore', 'stoic'],
  ['shellwright', 'cindercrab', 1.6, 'Cinder Crab', 'Drassaspis carbonaria', 'engineer', 'land', 'volcanic', 'volcanic', 'menacing'],
  ['shellwright', 'stingwright', 0.4, 'Stingwright', 'Ylmaspis aculeata', 'grazer', 'land', 'warning', 'jungle forest', 'skittish'],
  ['shellwright', 'plumehorn', 0.6, 'Plumehorn', 'Drassaspis plumicornis', 'engineer', 'land', 'dusk', 'cave forest', 'eerie'],

  ['abyssarch', 'sovereign', 30, 'Sovereign Abyssarch', 'Vorabythus regalis', 'filterer', 'sea', 'pelagic', 'open sea deep', 'majestic regal'],
  ['abyssarch', 'lanternback', 15, 'Lanternback', 'Vorabythus lampadophorus', 'hunter', 'sea', 'abyss', 'deep', 'eerie'],
  ['abyssarch', 'shoalrunner', 19, 'Shoal Runner', 'Isabythus velox', 'hunter', 'sea', 'pelagic', 'open sea', 'majestic'],
  ['abyssarch', 'gravekeel', 62, 'Gravekeel', 'Vorabythus sepulcralis', 'filterer', 'sea', 'ash', 'deep', 'eerie majestic'],
  ['abyssarch', 'icekeel', 22, 'Icekeel', 'Isabythus glacialis', 'hunter', 'sea', 'glacier', 'ice open sea', 'stoic'],

  ['stiltweaver', 'saltmast', 30, 'Salt Mast', 'Thesobates altissimus', 'browser', 'land', 'bone', 'desert plain', 'majestic'],
  ['stiltweaver', 'veilstrider', 18, 'Veil Strider', 'Thesobates nebularis', 'filterer', 'land', 'savanna', 'plain', 'majestic gentle'],
  ['stiltweaver', 'mirelamp', 11, 'Mire Lamp', 'Thesobates lampadarius', 'filterer', 'land', 'marsh', 'marsh', 'eerie'],
  ['stiltweaver', 'spirecomb', 26, 'Spirecomb', 'Thesobates pectinatus', 'browser', 'land', 'forest', 'forest', 'majestic'],
  ['stiltweaver', 'ashwader', 14, 'Ash Wader', 'Thesobates cinereus', 'browser', 'land', 'ash', 'volcanic plain', 'stoic'],

  ['vaultknuckle', null, 2.8, 'Greyback Vaultknuckle', 'Grausocheirus canus', 'browser', 'land', 'slate', 'highland forest', 'stoic'],
  ['vaultknuckle', null, 3.6, 'Shieldmother', 'Grausocheirus scutatus', 'engineer', 'land', 'tundra', 'tundra', 'majestic'],
  ['vaultknuckle', null, 1.8, 'Ember Knuckler', 'Grausocheirus rufus', 'scavenger', 'land', 'canyon', 'canyon', 'curious'],
  ['vaultknuckle', null, 2.4, 'Lichen Vaultknuckle', 'Grausocheirus muscosus', 'browser', 'land', 'lichen', 'highland', 'gentle'],

  ['tuftling', 'emberwisp', 0.3, 'Ember Wisp', 'Pirrolagus igneus', 'grazer', 'land', 'volcanic', 'volcanic scrub', 'skittish'],
  ['tuftling', 'frostmote', 0.24, 'Frost Mote', 'Pirrolagus nivalis', 'grazer', 'land', 'tundra', 'tundra', 'gentle'],
  ['tuftling', 'duskhopper', 0.34, 'Dusk Hopper', 'Pirrolagus crepuscularis', 'browser', 'burrower', 'dusk', 'forest', 'skittish'],
  ['tuftling', 'sandleaf', 0.28, 'Sandleaf Tuftling', 'Pirrolagus auritus', 'browser', 'land', 'desert', 'desert scrub', 'curious'],
  ['tuftling', 'mossling', 0.4, 'Mossling', 'Pirrolagus muscosus', 'grazer', 'land', 'forest', 'forest steppe', 'gentle'],

  ['lashwalker', 'turretlash', 1.4, 'Turret Lashwalker', 'Vashteuthis turrita', 'hunter', 'amphibious', 'marsh', 'shore marsh', 'eerie'],
  ['lashwalker', 'reefhood', 1.1, 'Reef Hood', 'Vashteuthis reticulata', 'hunter', 'sea', 'reef', 'reef', 'eerie'],
  ['lashwalker', 'mudlash', 1, 'Mud Lashwalker', 'Vashteuthis limicola', 'ambusher', 'amphibious', 'marsh', 'shore river', 'menacing'],
  ['lashwalker', 'palecreep', 0.9, 'Pale Creeper', 'Orveuthis pallida', 'hunter', 'land', 'fungal', 'cave forest', 'eerie'],
  ['lashwalker', 'ventlash', 2.6, 'Vent Lashwalker', 'Orveuthis vulcania', 'hunter', 'sea', 'volcanic', 'deep', 'menacing'],

  ['ribbonfang', 'dunecaller', 3.2, 'Dune Caller', 'Sirrataenia arenaria', 'ambusher', 'land', 'desert', 'desert', 'menacing'],
  ['ribbonfang', 'reefribbon', 2.4, 'Silk Hoodwhip', 'Sirrataenia sericea', 'hunter', 'sea', 'reef', 'reef', 'eerie'],
  ['ribbonfang', 'veil', 5, 'Veiled Ribbonfang', 'Kelotaenia velata', 'hunter', 'land', 'jungle', 'jungle forest', 'majestic eerie'],
  ['ribbonfang', 'kingcrest', 7, 'Kingcrest', 'Sirrataenia regia', 'hunter', 'land', 'ash', 'volcanic scrub', 'menacing regal'],
  ['ribbonfang', 'hadalwhip', 9, 'Hadal Whip', 'Kelotaenia abyssalis', 'ambusher', 'sea', 'abyss', 'deep', 'eerie'],

  ['veilray', 'sunveil', 8, 'Sun Veil', 'Ondopteryx solaris', 'filterer', 'air', 'slate', 'sky', 'majestic'],
  ['veilray', 'lacewing', 2.6, 'Lace Veil', 'Ondopteryx fenestrata', 'filterer', 'air', 'glacier', 'sky ice', 'gentle'],
  ['veilray', 'stormkite', 9, 'Storm Kite', 'Ondopteryx procellaria', 'hunter', 'air', 'oilslick', 'sky cliff', 'menacing'],
  ['veilray', 'emberwing', 5, 'Emberwing', 'Ondopteryx ignita', 'hunter', 'air', 'canyon', 'sky canyon', 'majestic'],
  ['veilray', 'abyssbarge', 30, 'Abyss Barge', 'Thallopteryx abyssicola', 'filterer', 'sea', 'abyss', 'deep open sea', 'majestic eerie'],

  ['casquewing', 'helmkite', 1.6, 'Helm Kite', 'Vascorys galeata', 'hunter', 'air', 'slate', 'cliff highland', 'curious'],
  ['casquewing', 'sawbill', 1.2, 'Sawbill', 'Vascorys serrirostris', 'hunter', 'air', 'forest', 'forest', 'menacing'],
  ['casquewing', 'lanternhelm', 2.2, 'Lanternhelm', 'Vascorys lucerna', 'browser', 'air', 'dusk', 'forest', 'eerie'],
  ['casquewing', 'needlewing', 0.55, 'Needlewing', 'Vascorys acicularis', 'browser', 'air', 'oilslick', 'jungle', 'skittish'],
  ['casquewing', 'ashbaron', 4.2, 'Ash Baron', 'Vascorys baronialis', 'scavenger', 'air', 'ash', 'volcanic plain', 'regal menacing'],

  ['lanternbell', 'coilcrown', 2.4, 'Coilcrown', 'Phaolychnus coronatus', 'filterer', 'sea', 'reef', 'reef open sea', 'gentle'],
  ['lanternbell', 'drifthalo', 6, 'Drift Halo', 'Phaolychnus abyssalis', 'ambusher', 'sea', 'abyss', 'deep', 'eerie'],
  ['lanternbell', 'veilmonk', 1.2, 'Veil Monk', 'Phaolychnus crepuscularis', 'filterer', 'sea', 'dusk', 'open sea', 'eerie gentle'],
  ['lanternbell', 'stormbell', 14, 'Storm Bell', 'Phaolychnus aerius', 'filterer', 'air', 'glacier', 'sky', 'majestic eerie'],
  ['lanternbell', 'emberbell', 0.6, 'Ember Bell', 'Phaolychnus igneus', 'ambusher', 'sea', 'volcanic', 'deep', 'eerie']
]

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Every authored record, registered clade or not. */
export const SPECIES = R.map(([clade, archetype, size, common, binomial, niche, domain, scheme, biomes, moods, units]) => {
  const covering = ECOLOGY[clade]?.covering ?? 'hide', biome = biomes.split(' '), mood = moods.split(' ')
  return Object.freeze({
    id: `${clade}/${slug(common)}`, clade, archetype, size, name: { common, binomial }, niche, domain, covering, biome, mood,
    skin: { scheme, covering }, units: units ?? {},
    tags: [clade, domain, sizeClass(size), niche, covering, ...biome, ...mood]
  })
})

/**
 * Search the catalog.
 * tags        every tag must match          anyTags     at least one must match
 * excludeTags none may match                domain      'land', 'sea', 'air', 'amphibious', 'burrower'
 * size        a size class ('large') or [min, max] metres
 * clade       a clade id                    search      words to find in names and tags
 * sort        'size', '-size', 'name' or 'clade'
 * all         include records whose clade is not loaded (default false)
 */
export function findSpecies({ tags = [], anyTags = [], excludeTags = [], domain, size, clade, search, sort, all = false } = {}) {
  const words = search ? String(search).toLowerCase().split(/\s+/).filter(Boolean) : []
  let out = SPECIES.filter(s => {
    if (!all && !CLADES.has(s.clade)) return false
    if (clade && s.clade !== clade) return false
    if (domain && s.domain !== domain) return false
    if (typeof size === 'string' && sizeClass(s.size) !== size) return false
    if (Array.isArray(size) && (s.size < size[0] || s.size > size[1])) return false
    if (!tags.every(t => s.tags.includes(t))) return false
    if (anyTags.length && !anyTags.some(t => s.tags.includes(t))) return false
    if (excludeTags.some(t => s.tags.includes(t))) return false
    const text = `${s.name.common} ${s.name.binomial} ${s.tags.join(' ')}`.toLowerCase()
    return words.every(w => text.includes(w))
  })
  const by = { size: (a, b) => a.size - b.size, '-size': (a, b) => b.size - a.size, name: (a, b) => a.name.common < b.name.common ? -1 : 1, clade: (a, b) => a.clade < b.clade ? -1 : a.clade > b.clade ? 1 : 0 }
  if (sort) {
    if (!by[sort]) throw new RangeError(`sort is one of ${Object.keys(by).join(', ')}, got "${sort}"`)
    out = [...out].sort(by[sort])
  }
  return out
}

/** A record (or its id) as a genome. seed: which individual; 0 is the type specimen. */
export function speciesGenome(record, { seed = 0, planet } = {}) {
  const r = typeof record === 'string' ? SPECIES.find(s => s.id === record) : record
  if (!r) throw new RangeError(`No species "${record}" in the catalog`)
  const clade = CLADES.get(r.clade)
  if (!clade) throw new RangeError(`Species ${r.id} needs the ${r.clade} clade, which is not loaded`)
  const types = (clade.archetypes ?? []).map(a => a.name)
  const units = {}
  for (const [k, v] of Object.entries(r.units)) if (clade.genes[k] && (!clade.genes[k].options || clade.genes[k].options.includes(v))) units[k] = v
  const base = resolveGenome({
    clade: r.clade, archetype: types.includes(r.archetype) ? r.archetype : undefined, seed: hash('species/' + r.id), size: r.size,
    niche: r.niche, domain: r.domain, name: r.name, skin: r.skin, units, planet
  }, { strict: false })
  return seed ? individual(base, { seed }) : base
}

/**
 * Picks species that match a query, in a seeded order that never repeats a
 * species twice in a row. next() returns a genome for a new individual.
 */
export function createPicker(query = {}, seed = 1) {
  const records = findSpecies(query)
  if (!records.length) throw new RangeError('No species match this query' + (Object.keys(query).length ? ` (${JSON.stringify(query)})` : ''))
  const rng = new Rng(hash('picker/' + seed))
  let last = -1, n = 0
  return {
    records,
    next() {
      let i = rng.int(0, records.length - 1)
      if (records.length > 1 && i === last) i = (i + 1 + rng.int(0, records.length - 2)) % records.length
      last = i
      return speciesGenome(records[i], { seed: hash(`${seed}/${n++}`) })
    },
    take(count) { return Array.from({ length: count }, () => this.next()) }
  }
}

/** Ecology tags for any genome, in the same vocabulary as the catalog. */
export function tagsOf(genome) {
  const g = resolveGenome(genome), eco = ecologyOf(CLADES.get(g.clade))
  return [g.clade, g.domain ?? eco.domains[0], sizeClass(g.size), g.niche ?? eco.niches[0], g.skin?.covering ?? eco.covering]
}
