// Wild animals: a seed goes in, an animal nobody designed comes out.
//
//   import { wild, wildGenome, describeDesign } from 'creaturejs/src/wild/index.js'
//   const design = wild(7)                       // judged best of several inventions for seed 7
//   const beast = createCreature(wildGenome(design))
//   console.log(describeDesign(design))

import './wild.js'
export { invent, life, choose, HOMES, PLANS, DESIGN_VERSION } from './invent.js'
export { judge, sketch, descriptor, novelty, wild } from './judge.js'
export { validateDesign, describeDesign, wildGenome } from './design.js'
export { defineModule, MODULES, SLOTS, modulesFor, pickModule, rollParams, checkUse, fitOf } from './modules/index.js'
export { kin, breed, breed as breedWild, evolve, planet, worldFit } from './family.js'
