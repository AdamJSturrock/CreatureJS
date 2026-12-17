// Fur, manes and feathers for three.js creatures.
//
//   import { Fur } from 'creaturejs/fur/index'
//   const fur = new Fur(renderer)          // WebGPURenderer: compute on WebGPU, instanced tufts on WebGL2
//   scene.add(fur.object)
//   fur.add(creature)                      // any creature whose skin is fur or feather
//   fur.update(camera, dt)                 // every frame, before rendering
//
// The coat description, strand maths and exports have no three.js in them and run in node:
// coat.js, strand.js, lod.js, export.js.

export { Fur } from './gpu.js'
export { COATS, resolveCoat, coatField, skinFromMesh, skinFromGeometry, regionOf } from './coat.js'
export { strandAt, curvePoint, colorAt } from './strand.js'
export { coatLod, pxPerMetre, TimeBudget } from './lod.js'
export { strandCurves, strandRibbons, toUsda, furCards, lockAtlas, strandSlots } from './export.js'
