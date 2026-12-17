# Genomes, planets and species

Everything here is plain JSON and runs in node, workers and browsers without three.js.

```js
import { resolveGenome, encodeGenome, decodeGenome, breed, mutate, herd,
  createBiosphere, fieldGuide, findSpecies, createPicker, describeGenes } from 'creaturejs/genome/index'
```

## The genome

```js
{
  v: 1,                       // format version
  clade: 'hexhorn',
  archetype: 'basaltbull',
  seed: 7,                    // any number or string; strings are hashed
  size: 8.5,                  // metres, four significant digits
  age: 0.6,                   // 0 newborn, 0.6 adult, 1 elder
  sex: 0,                     // 0 or 1
  axes: { robust: 0.3, ornate: -0.2 },
  genes: { 'body.bulk': 0.62, 'horns.form': 0.375, ... },   // 0 to 1, three decimals
  skin: { scheme: 'volcanic', pattern: ['bands'], covering: 'plate' },
  temper: { bold: 0.7, calm: 0.55, curious: 0.35, social: 0.6 },
  niche: 'grazer', domain: 'land',                  // optional
  name: { common: 'Basalt Bull', binomial: 'Dravoceras basalticum' },   // optional
  planet: null                                      // or a planet record, see below
}
```

`resolveGenome(partial)` fills in everything that is missing. The same partial gives the same genome on every machine, a resolved genome resolves to itself, and `JSON.parse(JSON.stringify(g))` grows the same creature.

Genes are normalised: 0 is the clade's minimum, 0.5 its typical value and 1 its maximum, so sliders, breeding and mutation never leave the clade's range. To give values in real units use `units`:

```js
resolveGenome({ clade: 'hexhorn', seed: 3, units: { 'legs.length': 1.1, 'horns.form': 'fork' } })
```

Mistakes are explained: an unknown clade, gene, archetype, niche or field gets the nearest correct name (`stalker has no gene "leg.length". Did you mean "legs.length"?`), and an out-of-range gene says how genes are scaled. Pass `{ strict: false }` as the second argument to drop unknown genes and archetypes instead, for example when reading genomes saved by an older version of a clade.

`variation` (default 1) scales how far an individual strays from its archetype. 0 gives the archetype exactly.

### Hidden axes

A herd should look related but different, never random. Each individual gets two hidden axes, and its age acts as a third. Each axis moves many genes together:

| Axis | -1 | +1 | Genes it moves (by name) |
| --- | --- | --- | --- |
| `robust` | gracile: slender, long limbed | robust: heavy, thick, short limbed | bulk, girth, width, depth, jaw, brow, shoulder, plate up; limb, neck and tail lengths down |
| `ornate` | plain | ornate | horns, crests, frills, fins, sails, spines, quills, lures, domes, gills, manes |
| age | young | old | ornament and girth grow a little with age |

A clade can set the response of any gene itself:

```js
gene(0.8, 1.3, 1, { label: 'Shoulder hump', group: 'body', axes: { robust: 0.6, ornate: 0.3, mature: 0.4 } })
```

Archetypes may carry `axes` too (`{ name: 'bruiser', axes: { robust: 0.5 }, genes: {...} }`) to lean the whole archetype one way.

### Sliders

`describeGenes(cladeId)` returns one entry per gene: `{ id, label, group, kind: 'number' | 'count' | 'choice', min, max, typical, step, options, axes }`. `geneValues(genome)` gives every gene in real units.

### Codes

```js
const code = encodeGenome(genome)   // 'x1.hexhorn.dJAAAABSV9vIUp6kXFxoVoFoFQhWQTs0jtck'
decodeGenome(code)                  // the same genome, exactly
```

The core packs seed, size, age, sex, archetype, axes and every gene into bits, then base64url. Anything that differs from what the core resolves to (a custom skin, temperament, a name, a planet) follows as a fourth part. A plain genome is 40 to 70 characters. A code made before a clade's genes changed is refused with a clear message rather than decoded wrongly.

## Breeding

```js
const child = breed(mother, father, { seed: 1, mutation: 0.03, rate: 0.25, age: 0.1 })
```

Genes are inherited in linked groups: by default everything before the dot (`head.size`, `head.drop` and `head.width` go together). A clade can set `group` on a gene. Each group is either blended with one weight for the whole group, or taken nearly whole from one parent. Choice genes are always taken from one parent. The result is a child with recognisable features from each side rather than an average of both.

Between clades the child takes the mother's clade. Genes whose names both clades have are inherited as usual. The father's skin, temperament, head genes and ornament genes win where the names match. His size is carried over to the same place in the mother's clade range.

`mutate(genome, { rate, strength, seed })` changes a share of genes by a small amount. `individual(species, { seed })` and `herd(species, count, { seed, young })` make varied members of one species, with juveniles at the given share.

## Planets

```js
const world = createBiosphere({ seed: 'kepler', world: 'denseAir', count: 12 })
world.species.forEach(s => scene.add(createCreature(s)))
```

`world` is a preset or `{ gravity (g), air (atm), light: { flux, star }, temperature (C), water (0..1) }`. Presets: `garden`, `heavy`, `lowGravity`, `redDwarf`, `ocean`, `deepFreeze`, `denseAir`, `twilightRim`, `scorch`. Stars are spectral classes from `M` (red dwarf) to `B` (blue giant).

### World to body

All rules are clamped so no world breaks a clade.

| Modifier | Rule | Clamp |
| --- | --- | --- |
| `sizeLimit` largest land animal | g^-0.65 | 0.4 to 2.2 |
| `limbRadius` leg thickness | g^0.45 | 0.7 to 1.5 |
| `limbLength` leg length | g^-0.38 | 0.72 to 1.35 |
| `wingArea` wing area needed | air^-0.42 | 0.5 to 1.6 |
| `maxFlier` largest flier | (air/g)^0.55 | 0.3 to 3 |
| `eye` eye size | flux^-0.28 | 0.8 to 1.5 |
| `bulk` girth (Bergmann) | 1 - 0.004 per degree above 18 C | 0.86 to 1.18 |
| `appendage` ears, sails, frills (Allen) | 1 + 0.006 per degree above 18 C | 0.78 to 1.25 |
| `dark` skin value from the star | M 0.65 ... B -0.55, plus dim light | -1 to 1 |
| `glow` reliance on bioluminescence | dim light and water | 0 to 1 |

These reach every clade through `allometry()`, which reads `genome.planet`: `allo.limb`, `allo.eye` and `allo.cadence` already include them, and `allo.limbLength`, `allo.bulk`, `allo.appendage`, `allo.wing`, `allo.dark` and `allo.glow` are there for clades to use. When a clade does not read one of `limbLength`, `bulk`, `appendage` or `wing`, `grow()` scales its genes whose names match (`legs.length`, `body.bulk`, `ears.size`, `wings.span` and the like) instead, so every clade reacts and none twice. Land sizes are capped by `sizeLimit` and fliers by `maxFlier` when the size is not given.

### The planet record

`genome.planet` is plain JSON, made by `makePlanet({ seed, world })`, and reaches clades and skin as `ctx.planet`:

```js
{
  v: 1, seed: 'kepler', name: 'Sulasvos',
  world: { gravity, air, light: { flux, star }, temperature, water },
  mods: { sizeLimit, limbRadius, limbLength, wingArea, maxFlier, eye, bulk, appendage, dark, glow },
  ancestry: {
    blood: { id: 'cyanin', hue: 235, hex: 0x24468f },     // haem, cyanin, erythrin, chloro, vanadin
    eyes: { pairs: 2, pupil: 'bar' },                     // slit, round, bar, w, ring, cross, pinhole
    breath: 'spiracles',                                  // nostrils, spiracles, slits, vents
    pattern: { family: 'ocelli', second: 'reticulated' },
    glow: { hue: 190, mode: 'flicker', place: 'spots', amount: 0.36 },
    tone: { dark: 0.01, hueShift: 3 },
    soil: 58
  },
  glow: 190, soil: 58                                     // hues in OKLCH degrees for the skin palette
}
```

`genome.planet` also accepts a preset name (`planet: 'heavy'`) or a bare world, and is filled in.

### Ancestry

Every species of a planet shares its ancestry. The biosphere writes it into genes whose names match (`eyes.pairs`, `eyes.count`, a `pupil` or `breath` choice, glow and lure genes) and into each skin (pattern family, hue shift). Blood colours mouths, gills and membranes through the skin palette.

### The fauna

`createBiosphere` splits the species between land, sea, air, the shallows and burrows by the world's water, air density and gravity. In each domain about half are grazers, browsers or filterers, about a third hunters or ambushers, and the rest scavengers and engineers. Plant eaters spread over the domain's size range; predators are sized on a chosen prey. Sister species of one clade take different archetypes and builds. Skin schemes follow the climate (temperature, water, light) and no scheme is used too often.

It returns `{ name, seed, world, modifiers, ancestry, planet, species, ecology, web }`. `species` are genomes with a name, niche and domain. `ecology[i]` is `{ trophic, domain, niche, sizeClass, diet, prey, predators, abundance }`. `web` lists `{ eater, food }` edges, where food is a species index, a producer (`'shrubs'`, `'plankton'`) or `'carrion'`.

A clade may declare its own ecology: `ecology: { domains, niches, covering, biomes, trophic }`. Otherwise the table in `ecology.js` is used.

## Names

`nameSpecies(genome, book)` builds a common name and a binomial from the creature's real traits: its most extreme proportions (`Long-legged`, `Many-horned`, `Stub-tailed`), size within its clade (`Greater`, `Pygmy`), colour scheme, pattern, blood (`Blue-throated`), eye plan (`Four-eyed`), covering, niche and habitat. Species of one clade on one planet share a genus. Latin epithets agree with the genus in gender (`Dravoceras basalticum`, `Vaurophysa lapidea`). A `NameBook` keeps names unique on a planet. Every name passes a screen for rude words and well-known real genera.

## Field guide

```js
const { title, binomial, text, facts } = fieldGuide(genome)
```

The entry is written from the grown body: length, shoulder height and wingspan from the plan's bounds; weight from the volume of its flesh (each chain's cross section integrated along its length, masses added, overlaps with the parent skipped) times a density for its medium; legs, arms, wings, eyes, horns and glowing parts counted from chains and parts; gait from its feet and drives; diet from its niche; and a call estimated from its length and neck. `measurePlan(plan)` returns those facts alone.

## Catalog

```js
findSpecies({ tags: ['menacing'], domain: 'land', size: 'large', sort: '-size' })
findSpecies({ anyTags: ['colossal', 'huge'], excludeTags: ['sea'] })
findSpecies({ search: 'salt' })
const pick = createPicker({ tags: ['grazer'] }, 7)
pick.next()      // a genome for a new individual of a matching species
pick.take(5)
```

Every record has `id`, `clade`, `archetype`, `size`, `name`, `niche`, `domain`, `covering`, `biome`, `mood` and `tags` (all of those as words). Moods: majestic, menacing, eerie, gentle, stoic, skittish, curious, regal. Records whose clade is not loaded are skipped unless `all: true`. `speciesGenome(record, { seed, planet })` turns a record into a genome.

## Allometry

`allometry(size, { medium, age, planet })` gives multipliers relative to a 1.5 m animal in 1 g:

| Field | Meaning |
| --- | --- |
| `limb` | load-bearing leg radius, size^(0.13 x load), with gravity |
| `limbLength` | leg length from gravity |
| `head`, `eye` | smaller with size, larger when young |
| `neck` | big land animals carry shorter necks |
| `bulk` | girth: a little more when big, more in the cold |
| `appendage` | ears, sails, frills: larger in the heat, smaller when young |
| `wing` | wing area for the air density |
| `upright` | 0 sprawled, 1 pillar legs |
| `detail` | scales and wrinkles across the body |
| `fold` | 0 smooth to 1 deep folds, big and old |
| `cadence`, `lag` | step rate and how slowly loose parts settle |
| `terrain` | 0 to 1, colossal backs |
| `ornament`, `young`, `elder` | age |
| `dark`, `glow`, `gravity` | from the planet |

`medium` is the clade's: `land` and `burrower` carry full weight, `amphibious` half, `air` a quarter, `sea` almost none.
