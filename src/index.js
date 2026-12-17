// CreatureJS: procedural alien creatures for three.js.

export { createCreature, Creature, buildGeometry } from './runtime/creature.js'
export * from './genome/index.js'
export { buildBody, QUALITY } from './body/build.js'
export { paint, bakeColor } from './skin/paint.js'
export { palette, SCHEMES } from './skin/palette.js'
export { Motion, LAYERS } from './motion/index.js'
export { Pose, skinMesh } from './motion/pose.js'
export { bakeClip } from './motion/clips.js'
export { createVoice, KINDS as VOICE_KINDS, encodeWav } from './voice/index.js'
export { createVoicePlayer } from './voice/player.js'
export { resolveLook } from './materials/look.js'
export { stockMaterials, DRAWS } from './materials/stock.js'
export { glslMaterials } from './materials/glsl.js'
import './clades/index.js'
// Wild animals: createCreature() with no clade grows one, invented from its seed.
export { wild, invent, judge, describeDesign, validateDesign, wildGenome, kin, breedWild, evolve, planet, defineModule, HOMES, PLANS } from './wild/index.js'
export { summarize, SUMMARY_VERSION } from './genome/summary.js'
