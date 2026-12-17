// Xenofauna: procedural alien creatures for three.js.

export { createCreature, Creature, buildGeometry } from './runtime/creature.js'
export { resolveGenome, grow, CLADES, defineClade, gene, count, choice } from './genome/genome.js'
export { buildBody, QUALITY } from './body/build.js'
export { paint } from './skin/paint.js'
export { Motion } from './motion/index.js'
export { Pose, skinMesh } from './motion/pose.js'
export { resolveLook } from './materials/look.js'
export { stockMaterials, DRAWS } from './materials/stock.js'
export { glslMaterials } from './materials/glsl.js'
import './clades/index.js'
