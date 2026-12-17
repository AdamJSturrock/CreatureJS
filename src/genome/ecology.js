// Where each clade lives and how it feeds. A clade may also carry its own
// `ecology` field in the same shape; that wins over this table.
//
// { domains, niches, covering, biomes, trophic (1 eats producers, 2 eats animals, 1.5 either) }

export const ECOLOGY = {
  stiltweaver: { domains: ['land'], niches: ['browser', 'filterer'], covering: 'hide', biomes: ['plain', 'marsh', 'forest'], trophic: 1 },
  bellowsback: { domains: ['land'], niches: ['grazer'], covering: 'hide', biomes: ['plain', 'steppe', 'tundra'], trophic: 1 },
  sicklecrest: { domains: ['land'], niches: ['hunter', 'ambusher'], covering: 'scale', biomes: ['plain', 'forest', 'desert', 'scrub'], trophic: 2 },
  vaultknuckle: { domains: ['land'], niches: ['browser', 'engineer', 'scavenger'], covering: 'fur', biomes: ['forest', 'highland', 'tundra'], trophic: 1.5 },
  hexhorn: { domains: ['land'], niches: ['grazer', 'browser'], covering: 'plate', biomes: ['plain', 'steppe', 'scrub', 'desert'], trophic: 1 },
  tuftling: { domains: ['land', 'burrower'], niches: ['grazer', 'browser'], covering: 'fur', biomes: ['plain', 'tundra', 'forest', 'steppe'], trophic: 1 },
  gillmaw: { domains: ['amphibious', 'sea'], niches: ['ambusher', 'hunter', 'scavenger'], covering: 'slick', biomes: ['marsh', 'river', 'shore'], trophic: 2 },
  shellwright: { domains: ['land', 'amphibious'], niches: ['scavenger', 'engineer', 'grazer'], covering: 'chitin', biomes: ['shore', 'forest', 'desert', 'cave'], trophic: 1.5 },
  lashwalker: { domains: ['amphibious', 'sea', 'land'], niches: ['hunter', 'ambusher'], covering: 'slick', biomes: ['shore', 'reef', 'forest'], trophic: 2 },
  ribbonfang: { domains: ['land', 'sea', 'air'], niches: ['hunter', 'ambusher'], covering: 'scale', biomes: ['desert', 'reef', 'forest', 'sky'], trophic: 2, airNeeds: 2.5 },
  veilray: { domains: ['air', 'sea'], niches: ['filterer', 'hunter'], covering: 'slick', biomes: ['sky', 'open sea'], trophic: 1.5 },
  casquewing: { domains: ['air'], niches: ['hunter', 'browser', 'scavenger'], covering: 'feather', biomes: ['sky', 'forest', 'cliff'], trophic: 2 },
  lanternbell: { domains: ['sea', 'air'], niches: ['filterer', 'ambusher'], covering: 'gel', biomes: ['open sea', 'deep', 'sky'], trophic: 1.5, airNeeds: 2.5 },
  abyssarch: { domains: ['sea'], niches: ['filterer', 'hunter'], covering: 'slick', biomes: ['deep', 'open sea'], trophic: 2 },
  // A placeholder used in tests; a biosphere includes it only when asked by name.
  stalker: { domains: ['land'], niches: ['hunter'], covering: 'hide', biomes: ['plain', 'forest'], trophic: 2, placeholder: true }
}

const FROM_MEDIUM = { land: ['land'], sea: ['sea'], air: ['air'], amphibious: ['amphibious'], burrower: ['burrower', 'land'] }

/** Ecology for a registered clade, from the clade, the table or its medium. */
export function ecologyOf(clade) {
  const e = clade.ecology ?? ECOLOGY[clade.id] ?? {}
  return {
    domains: e.domains ?? FROM_MEDIUM[clade.medium ?? 'land'] ?? ['land'],
    niches: e.niches ?? ['grazer'],
    covering: e.covering ?? clade.covering ?? 'hide',
    biomes: e.biomes ?? [],
    trophic: e.trophic ?? 1,
    airNeeds: e.airNeeds ?? 0,
    placeholder: !!e.placeholder
  }
}

/** Producers at the bottom of each domain's food web. */
export const PRODUCERS = {
  land: ['ground cover', 'shrubs', 'tree crowns'], sea: ['plankton', 'kelp', 'vent mats'], air: ['air plankton', 'spore clouds'],
  amphibious: ['reed beds', 'algal mats'], burrower: ['roots', 'tubers']
}
export const PLANT_FOOD = { grazer: 0, browser: 1, filterer: 0 }
