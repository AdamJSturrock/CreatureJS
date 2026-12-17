// Stock materials: plain MeshStandardMaterial and MeshPhysicalMaterial with
// vertex colours. They work in every renderer and export to glTF as they are.

import { MeshStandardMaterial, MeshPhysicalMaterial, DoubleSide } from 'three'

/**
 * The four draw groups of a creature, in material index order.
 * Sink slots (src/body/sink.js) are merged so a creature never needs more than four draw calls.
 */
export const DRAWS = [
  { name: 'body', slots: ['flesh', 'strand'] },
  { name: 'hard', slots: ['hard'] },
  { name: 'clear', slots: ['membrane', 'gel'] },
  { name: 'eye', slots: ['eye'] }
]

/**
 * Four stock materials for a creature, one per entry in DRAWS.
 * @param {object} look  resolved look from src/materials/look.js
 * @returns {import('three').Material[]}
 */
export function stockMaterials(look) {
  const body = new MeshStandardMaterial({ vertexColors: true, roughness: look.body.roughness, metalness: 0 })
  const hard = new MeshPhysicalMaterial({ vertexColors: true, roughness: look.hard.roughness, metalness: 0, clearcoat: look.hard.clearcoat, clearcoatRoughness: 0.3 })
  const clear = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0, side: DoubleSide, transparent: false })
  const eye = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 })
  body.name = 'creature.body'; hard.name = 'creature.hard'; clear.name = 'creature.clear'; eye.name = 'creature.eye'
  return [body, hard, clear, eye]
}
