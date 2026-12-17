// Materials for WebGLRenderer. First pass: the stock set; shader detail is added through onBeforeCompile.
import { stockMaterials } from './stock.js'

/**
 * Four materials for WebGLRenderer, one per draw group.
 * @param {object} look  from resolveLook(plan)
 * @param {object} uniforms  shared { time, glow, blink, flush, breath } uniform objects
 */
export function glslMaterials(look, uniforms) {
  void uniforms
  return stockMaterials(look)
}
