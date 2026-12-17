// The ribbon a strand is drawn with, in TSL, shared by the WebGPU path (records from the compute
// pass) and the WebGL2 path (instanced tufts). A strand's curve is solved per vertex from its
// root, normal, flow and a few numbers, the twin of shape() and curvePoint() in strand.js.
//
// Hair faces the camera. A ribbon that stands for several hairs (far away, or a tuft) is shaded as
// a clump: it shows that many fibres of slightly different lengths, which melt into their average
// once they are smaller than a pixel. Feathers lie in the skin's plane instead, with a vane, a
// rachis and barbs.

import { BufferGeometry, BufferAttribute, NodeMaterial, DoubleSide } from 'three/webgpu'
import {
  Fn, uint, float, vec3, vec4, uniform, vertexIndex, select, min, max, clamp, sin, cos, normalize, cross, dot, mix, smoothstep,
  abs, floor, fract, length, varyingProperty, cameraPosition, cameraViewMatrix, exp, fwidth, pow
} from 'three/tsl'
import { agoutiMean } from './strand.js'
import { FurLighting } from './shade.js'

const TAU = Math.PI * 2

/** Index buffer of a ribbon with `points` points: two vertices per point, (points - 1) quads. */
export function ribbonGeometry(points) {
  const g = new BufferGeometry(), idx = []
  for (let k = 0; k < points - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  g.setIndex(new BufferAttribute(new Uint16Array(idx), 1))
  g.setAttribute('position', new BufferAttribute(new Float32Array(points * 2 * 3), 3))
  return g
}

/**
 * A material that draws strands. `fetch()` returns the strand's TSL nodes, in world space:
 *   { root, L, n, width, d, lift, color, flag (ambient occlusion, negative for undercoat), clump (offset),
 *     pw (points + phase 0..1), sway, m (hairs this ribbon stands for) }
 * @param {object} o  { fetch, spec (resolved coat), uniforms (shared: pxScale, wet, gloss, sheen, rim), vertex: index node }
 */
export function ribbonMaterial({ fetch, spec, uniforms: U, vertex = vertexIndex }) {
  const feather = spec.kind === 'feather'
  const vT = varyingProperty('vec3', 'vFurT'), vN = varyingProperty('vec3', 'vFurN'), vS = varyingProperty('float', 'vFurS'), vC = varyingProperty('vec3', 'vFurC')
  const vShade = varyingProperty('float', 'vFurShade'), vCover = varyingProperty('float', 'vFurCover'), vClump = varyingProperty('float', 'vFurClump')
  const vU = varyingProperty('float', 'vFurU'), vSeed = varyingProperty('float', 'vFurSeed')
  const a = spec.agouti, mean = agoutiMean(a)
  const stiff = uniform(spec.stiffness), curlU = uniform(spec.curl), wavesU = uniform(spec.waves), pullU = uniform(spec.pull), taper = uniform(spec.taper)

  // the camera sees hair at least a pixel wide; the shadow map sees it at its true width
  const build = shadow => Fn(() => {
    const f = fetch()
    const root = f.root, L = f.L, n = f.n, d = f.d, under = f.flag.lessThan(0), ao = abs(f.flag)
    const P = floor(f.pw), phase = f.pw.sub(P).mul(TAU)
    const k = min(float(vertex.shiftRight(1)), P.sub(1)), side = float(vertex.bitAnd(uint(1))).mul(2).sub(1)
    const s = k.div(max(P.sub(1), 1))
    const wet = U.wet
    const lift = f.lift.mul(float(1).sub(wet.mul(0.7))), cl = cos(lift), sl = sin(lift)
    const v0 = d.mul(cl).add(n.mul(sl))
    const sideV = normalize(cross(n, d))
    const gdir = vec3(0, -1, 0), gp = gdir.sub(v0.mul(dot(gdir, v0)))
    const limp = float(1).sub(stiff.mul(select(under, float(0.6), float(1))).mul(float(1).sub(wet.mul(0.6))))
    const droop = limp.mul(0.9).add(wet.mul(0.6))
    const curl = curlU.mul(select(under, float(2.4), float(1))).mul(float(1).sub(wet.mul(0.8)))
    const waves = wavesU.mul(select(under, float(1.6), float(1))).mul(TAU)
    const pull = min(pullU.mul(select(under, float(0.3), float(1))).add(wet.mul(0.6)), 1)
    const sway = f.sway, clumpV = f.clump
    // the offset from the root at x, the twin of shape() in strand.js
    const shapeAt = x => {
      const ang = waves.mul(x).add(phase)
      return v0.mul(x).add(gp.mul(droop.mul(0.5).mul(x.mul(x)))).add(sideV.mul(sin(ang).mul(curl).mul(x))).add(n.mul(cos(ang).mul(curl).mul(x).mul(0.5)))
        .add(sway.mul(limp).mul(x.mul(x))).mul(L).add(clumpV.mul(pull).mul(x.mul(x)))
    }
    // bends, waves and the clump's pull must not make a hair longer than it is
    const tipOff = shapeAt(float(1)), reach = length(tipOff), fit = select(reach.greaterThan(L), L.div(reach), float(1))
    const off = shapeAt(s).mul(fit)
    const p = root.add(off).toVar()
    const h = dot(off, n), flo = L.mul(s).mul(select(under, float(0.16), float(0.1)))
    p.addAssign(n.mul(max(flo.sub(h), 0)))
    // tangent, analytically, without the floor
    const ang = waves.mul(s).add(phase)
    const dp = v0.add(gp.mul(droop.mul(s))).add(sideV.mul(curl.mul(sin(ang).add(s.mul(waves).mul(cos(ang)))))).add(n.mul(curl.mul(0.5).mul(cos(ang).sub(s.mul(waves).mul(sin(ang))))))
      .add(sway.mul(limp).mul(s.mul(2))).mul(L).add(clumpV.mul(pull).mul(s.mul(2)))
    const T = normalize(dp)
    const toCam = cameraPosition.sub(p), dist = length(toCam), px = U.pxScale.div(max(dist, 1e-4))
    let across, drawn, cover
    if (feather) {
      // a vane lying in the skin's plane: rounded tip, widest a third of the way out
      const w = f.width.mul(pow(clamp(sin(min(s.mul(1.12), 1).mul(Math.PI)), 0, 1), 0.55)).max(f.width.mul(0.12))
      across = normalize(cross(n, T)); drawn = w; cover = float(1)
    } else {
      // hair: taper over the last part, never thinner than a pixel; a thinner hair covers less of it.
      // A clump shows only part of its width as fibres, so it is drawn a little wider to cover the same.
      const tk = smoothstep(0.35, 1, s), m = f.m, fibres = smoothstep(1.5, 3, m)
      const w = f.width.mul(float(1).sub(taper.mul(tk))).mul(mix(1, 1.45, fibres)), wpx = w.mul(px)
      across = normalize(cross(T, toCam.div(dist))); drawn = shadow ? w : max(w, float(1).div(px)); cover = min(wpx, 1)
    }
    vT.assign(T); vN.assign(n); vS.assign(s); vU.assign(side); vClump.assign(f.m); vSeed.assign(f.pw.sub(P))
    vCover.assign(cover.mul(select(k.lessThan(P.sub(1)), float(1), float(0))))
    // agouti: dark root, a pale band, a darker tip; its mean over the hair is the skin colour
    const rootG = mix(float(a.root), 1, smoothstep(0, 0.35, s))
    const bd = s.sub(a.band).div(a.bandWidth), band = float(1).add(float(a.bandGain - 1).mul(exp(bd.mul(bd).negate())))
    const tip = float(1).sub(float(1 - a.tip).mul(smoothstep(0.78, 1, s)))
    const gain = rootG.mul(band).mul(tip).div(mean)
    const lum = dot(f.color, vec3(0.3, 0.6, 0.1))
    const base = select(under, mix(f.color, vec3(lum), 0.4).mul(1.15), f.color)
    vC.assign(base.mul(gain).mul(float(1).sub(wet.mul(0.35))))
    // deep in the coat it is dark: occlusion rises along the hair, from the body's own occlusion at the root
    const deep = feather ? float(0.55) : select(under, float(0.22), float(0.35))
    vShade.assign(mix(ao.mul(deep), ao.mul(0.4).add(0.6), smoothstep(0, 0.85, s)))
    return p.add(across.mul(drawn.mul(0.5).mul(side)))
  })()

  // Fibres of a clump, or the vane, rachis and barbs of a feather.
  const opacity = Fn(() => {
    const u = vU, s = vS
    if (feather) {
      const edge = smoothstep(1, 0.86, abs(u)), fray = fract(s.mul(23).add(abs(u).mul(4)).add(vSeed.mul(7)))
      return vCover.mul(max(edge, smoothstep(0.35, 0.6, fray).mul(0.8)))
    }
    const nf = clamp(vClump, 1, 12), x = u.mul(0.5).add(0.5).mul(nf).add(vSeed.mul(3.7)), id = floor(x), fr = fract(x)
    const dd = abs(fr.sub(0.5)).mul(2), aa = fwidth(x).mul(2).add(0.02)
    const fibre = float(1).sub(smoothstep(float(0.55).sub(aa), float(0.55).add(aa), dd))
    // each fibre ends at its own length
    const ends = fract(sin(id.mul(12.9898).add(vSeed.mul(78.233))).mul(43758.5453)).mul(0.3).add(0.7)
    const shaped = fibre.mul(float(1).sub(smoothstep(ends.sub(0.06), ends, s)))
    return vCover.mul(mix(float(1), shaped, smoothstep(1.5, 3, vClump)))
  })()

  const colour = Fn(() => {
    if (!feather) return vC
    // the rachis is pale, barbs angle out from it, the vane's edge is a shade darker
    const u = abs(vU), rachis = float(1).sub(smoothstep(0.03, 0.08, u)).mul(float(1).sub(smoothstep(0.85, 1, vS)))
    const barb = fract(vS.mul(30).sub(u.mul(6))).mul(0.12).add(0.94)
    return mix(vC.mul(barb).mul(mix(1, 0.8, smoothstep(0.7, 1, u))), vC.mul(1.5).add(0.04), rachis.mul(0.7))
  })()

  const m = new NodeMaterial()
  m.lights = true
  m.side = DoubleSide
  m.positionNode = build(false)
  m.castShadowPositionNode = build(true)
  m.colorNode = colour
  m.normalNode = cameraViewMatrix.mul(vec4(normalize(vN), 0)).xyz
  // thin hair covers part of a pixel: with multisampling the coverage becomes a stipple
  m.opacityNode = opacity
  m.alphaToCoverage = true
  const lighting = new FurLighting({
    tangent: cameraViewMatrix.mul(vec4(vT, 0)).xyz, normal: cameraViewMatrix.mul(vec4(vN, 0)).xyz,
    along: vS, shade: vShade, clump: vClump, feather
  }, { gloss: U.gloss, sheen: U.sheen, rim: U.rim, wetness: U.wet })
  m.setupLightingModel = () => lighting
  m.name = feather ? 'creature.feathers' : 'creature.fur'
  return m
}
