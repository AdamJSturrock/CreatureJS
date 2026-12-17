// Everything about genomes, planets and species, in one import.
export { CLADES, GENOME_VERSION, AXES, NICHES, DOMAINS, TEMPER, gene, count, choice, defineClade, readGene, writeGene,
  resolveGenome, grow, describeGenes, geneGroups, geneValues, geneLoadings } from './genome.js'
export { encodeGenome, decodeGenome } from './codec.js'
export { breed, mutate, distance, individual, herd } from './breed.js'
export { allometry, sizeClass, SIZE_CLASSES } from './allometry.js'
export { WORLDS, resolveWorld, worldModifiers, makePlanet, makeAncestry } from './planet.js'
export { createBiosphere, resolveSpecies } from './biosphere.js'
export { ECOLOGY, ecologyOf } from './ecology.js'
export { nameSpecies, nameTraits, NameBook } from './names.js'
export { fieldGuide, measurePlan, voiceOf } from './fieldGuide.js'
export { SPECIES, MOODS, findSpecies, speciesGenome, createPicker, tagsOf } from './catalog.js'
