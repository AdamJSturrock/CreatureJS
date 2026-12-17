// Animal fur shading for WebGPURenderer, in TSL. Not human hair: two shifted highlights (one white
// from the cuticle, one tinted by the hair), a soft scattering core from the medulla that keeps
// fur matte, light through the rim when lit from behind, and darkness deep in the coat.
// Strands carry their tangent, the skin normal at the root and how far along the hair they are.
//
// The two highlights tilted by the skin normal, the wrapped diffuse from the root's normal and the
// rim term follow the fur shading of FLOOF by SamG-Coder (MIT), kernels/appearance.cu.

import { float, vec3, max, clamp, sqrt, pow, dot, normalize, mix, positionViewDirection, diffuseColor } from 'three/tsl'
import { LightingModel } from 'three/webgpu'

/**
 * @param {object} v  varyings in view space: { tangent, normal, along, shade, clump }, and feather (true for vanes)
 * @param {object} u  uniforms: { gloss, sheen, rim, wetness }
 */
export class FurLighting extends LightingModel {
  constructor(v, u) { super(); this.v = v; this.u = u }

  direct({ lightDirection, lightColor, reflectedLight }) {
    const { v, u } = this, L = lightDirection, V = positionViewDirection
    const T = normalize(v.tangent), N = normalize(v.normal), c = diffuseColor.rgb
    if (v.feather) {
      // a vane: a soft matte surface along the skin, with a broad sheen across the barbs
      const nl = dot(N, L), wrap = clamp(nl.add(0.3).div(1.3), 0, 1)
      const H = normalize(L.add(V)), th = dot(T, H), sheen = pow(sqrt(max(float(1).sub(th.mul(th)), 0)), 24).mul(u.sheen).mul(wrap)
      const back = clamp(dot(V, L).negate(), 0, 1), tt = pow(back, 4).mul(u.rim).mul(0.5).mul(v.along)
      const lit = lightColor.mul(v.shade)
      reflectedLight.directDiffuse.addAssign(lit.mul(c).mul(wrap.mul(0.9).add(tt)))
      reflectedLight.directSpecular.addAssign(lit.mul(vec3(sheen).add(c.mul(sheen))))
      return
    }
    const tl = dot(T, L), sinTL = sqrt(max(float(1).sub(tl.mul(tl)), 0))
    // the skin under the hair decides how much light reaches it at all; wrap keeps the terminator soft
    const wrap = clamp(dot(N, L).add(0.45).div(1.45), 0, 1)
    // Kajiya diffuse plus the medulla's soft scattering core: matte, never plastic
    const diffuse = sinTL.mul(0.55).add(0.45).mul(wrap)
    // two highlights from tilted cuticle scales: R shifted towards the root, TRT towards the tip and tinted
    const H = normalize(L.add(V)), clumpy = clamp(v.clump.sub(1).mul(0.25), 0, 1)
    const wet = u.wetness, e1 = mix(mix(70, 22, clumpy), 160, wet), e2 = mix(mix(18, 9, clumpy), 40, wet)
    const T1 = normalize(T.add(N.mul(0.12))), T2 = normalize(T.sub(N.mul(0.2)))
    const h1 = dot(T1, H), h2 = dot(T2, H)
    const s1 = pow(sqrt(max(float(1).sub(h1.mul(h1)), 0)), e1).mul(mix(u.gloss, u.gloss.mul(3.5), wet))
    const s2 = pow(sqrt(max(float(1).sub(h2.mul(h2)), 0)), e2).mul(u.sheen)
    // light through the hair when the source is behind it: strongest in thin tips and loose hair
    const back = clamp(dot(V, L).negate(), 0, 1), tt = pow(back, 3).mul(u.rim).mul(v.along.mul(0.75).add(0.25))
    const shade = v.shade, lit = lightColor.mul(shade)
    reflectedLight.directDiffuse.addAssign(lit.mul(c).mul(diffuse.add(tt.mul(clamp(dot(N, L).negate().add(0.6), 0, 1)))))
    reflectedLight.directSpecular.addAssign(lit.mul(wrap).mul(vec3(s1).add(c.mul(s2).mul(2))))
  }

  indirect(builder) {
    const { irradiance, reflectedLight } = builder.context
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb).mul(this.v.shade).mul(1 / Math.PI))
  }
}
