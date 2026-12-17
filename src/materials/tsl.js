// Materials for WebGPURenderer (WebGPU and its WebGL2 backend), written in TSL.
// The same look as glsl.js: per-pixel pattern edges, micro-relief grown in bind space,
// light through thin flesh and membranes, pulsing glow, and eyes seen through a cornea.
//
// The iris model (fibres, collarette, limbal ring, refraction to a recessed iris) follows
// the eye shader of threejs-procedural-animals by Majid Manzarpour (MIT).

import {
  Fn, float, vec2, vec3, int, attribute, positionGeometry, normalView, positionView, positionViewDirection, faceDirection,
  uniform, fwidth, smoothstep, mix, sin, cos, atan, floor, dot, cross, normalize, length, abs, max, min, select,
  dFdx, dFdy, refract, uv, texture, mx_worley_noise_vec3, mx_noise_float, mx_cell_noise_float, If, varying
} from 'three/tsl'
import { MeshPhysicalNodeMaterial, MeshSSSNodeMaterial, DoubleSide, Color } from 'three/webgpu'
import { DETAIL_KINDS, thinFilm } from './look.js'
import { detailTexture, detailRepeat } from './detail.js'

const n01 = p => mx_noise_float(p).mul(0.5).add(0.5)
const cell = (p, j = 0.7) => mx_worley_noise_vec3(p, float(j), int(0)).xy
const edge = (c, w) => smoothstep(0, w, c.y.sub(c.x))

/** Micro-relief kinds: height 0 in the deepest crease to 1 on top, from q = bind position over detail spacing. */
const RELIEF = {
  0: q => n01(q).mul(0.6).add(n01(q.mul(2.03)).mul(0.4)),
  1: q => { const c = cell(q); return edge(c, 0.32).mul(float(1).sub(c.x.mul(c.x).mul(0.35))) },
  2: q => { const s = q.mul(vec3(1, 1, 0.75)), c = cell(s); return edge(c, 0.22).mul(s.z.add(c.x.mul(0.6)).fract().mul(0.45).add(0.55)) },
  3: q => {
    const w = q.add(vec3(n01(q.mul(0.7)), n01(q.mul(0.7).add(5.2)), n01(q.mul(0.7).add(9.1))).sub(0.5).mul(0.9))
    return edge(cell(w), 0.16).mul(0.6).add(edge(cell(w.mul(2.7).add(3)), 0.12).mul(0.25)).add(0.15)
  },
  4: q => n01(q.mul(vec3(5, 0.6, 5))).mul(0.6).add(n01(q.mul(vec3(11, 1.3, 11))).mul(0.4)),
  5: q => n01(q.mul(vec3(7, 0.5, 2))).mul(0.7).add(n01(q.mul(vec3(1, 1, 9))).mul(0.3)),
  6: q => smoothstep(0.05, 0.3, cell(q.mul(1.6)).x).mul(0.65).add(0.35).add(n01(q.mul(4)).mul(0.08)),
  7: q => edge(cell(q), 0.07).mul(0.6).add(edge(cell(q.mul(3.1)), 0.05).mul(0.25)).add(n01(q.mul(6)).mul(0.15)),
  8: q => smoothstep(0.08, 0.25, cell(q.mul(2.2)).x).mul(0.3).add(0.7).sub(n01(q.mul(0.8)).mul(0.15))
}

/** Shared uniforms as TSL nodes that read the creature's plain { value } objects every frame. */
function live(uniforms) {
  const u = {}
  for (const k of ['time', 'glow', 'glowDriven', 'blink', 'flush']) {
    const src = uniforms[k] ?? { value: 0 }
    u[k] = uniform(src.value).onRenderUpdate(() => src.value)
  }
  return u
}

function surfaceNodes(mat, look, u, kind) {
  const ground = attribute('groundColor', 'vec3'), mark = attribute('patternColor', 'vec3'), pattern = attribute('pattern', 'float')
  const surface = attribute('surface', 'vec4'), field = attribute('field', 'vec4'), patGlow = attribute('patternGlow', 'float'), chainT = attribute('chainT', 'vec4')
  const pb = varying(positionGeometry), nb = varying(attribute('normal', 'vec3'))
  const relief = RELIEF[kind === 'body' ? DETAIL_KINDS[look.body.detail] ?? 0 : DETAIL_KINDS.pores] ?? RELIEF[0]
  const scale = float(kind === 'hard' ? look.body.detailScale * 1.8 : look.body.detailScale)
  const depth = float(kind === 'hard' ? 0.25 : kind === 'clear' ? 0.2 : look.body.detailStrength)
  const q = pb.mul(scale), map = kind === 'body' ? detailTexture(look.body.detail) : null
  let amt, height, shade, gradient
  if (map) {
    // Micro-relief from a tiling detail map, projected three ways in bind space so it moves with the skin.
    amt = depth.mul(surface.z).toVar('xAmt')
    const p = pb.mul(detailRepeat(look, look.body.detail)), n = normalize(nb), w0 = abs(n).pow(4), w = w0.div(w0.x.add(w0.y).add(w0.z))
    const tx = texture(map, p.zy), ty = texture(map, p.xz.add(0.37)), tz = texture(map, p.xy.add(0.71))
    const dx = tx.xy.mul(2).sub(1), dy = ty.xy.mul(2).sub(1), dz = tz.xy.mul(2).sub(1)
    const delta = vec3(0, dx.y, dx.x).mul(w.x).add(vec3(dy.x, 0, dy.y).mul(w.y)).add(vec3(dz.x, dz.y, 0).mul(w.z)).toVar('xDelta')
    const t = tx.mul(w.x).add(ty.mul(w.y)).add(tz.mul(w.z)).toVar('xTex')
    height = t.z
    shade = mix(float(1), t.w.mul(0.6).add(0.4), amt)
    gradient = () => delta.negate().mul(amt.mul(1.2))
  } else {
    // Micro-relief grown in bind space. Fades out where it would be smaller than a pixel.
    const fade = float(1).sub(smoothstep(0.25, 0.7, length(fwidth(q))))
    amt = depth.mul(surface.z).mul(fade).toVar('xAmt')
    const h0 = relief(q).toVar('xH0')
    height = h0
    shade = mix(float(1), h0.mul(0.45).add(0.55), amt.mul(0.9))
    gradient = () => { const e = 0.08; return vec3(relief(q.add(vec3(e, 0, 0))), relief(q.add(vec3(0, e, 0))), relief(q.add(vec3(0, 0, e)))).sub(h0).div(e).mul(amt.mul(0.22)) }
  }

  // Mark: sharpen the interpolated field per pixel, with a little organic wander at the edge.
  const markK = Fn(() => {
    const wob = n01(pb.mul(38)).sub(0.5).mul(0.08).add(n01(pb.mul(97)).sub(0.5).mul(0.035))
    const f = pattern.add(wob.mul(surface.w)), w = max(fwidth(f).mul(0.9), 0.004)
    return surface.w.mul(float(1).sub(smoothstep(w.negate(), w, f)))
  })().toVar('xMark')
  // Flush: blood rising into thin skin when the pose asks for it.
  const thinSkin = float(1).sub(smoothstep(0.05, 0.6, field.z))
  mat.colorNode = mix(mix(ground, mark, markK).mul(shade), vec3(...look.scatter).mul(0.7), u.flush.mul(thinSkin).mul(0.4))
  mat.roughnessNode = surface.x.mul(n01(pb.mul(23)).mul(0.24).add(0.88)).add(float(1).sub(height).mul(amt).mul(0.18)).clamp(0.03, 1)

  // Occlusion is already in the albedo; this keeps creases from mirroring the sky.
  mat.aoNode = smoothstep(0.15, 0.85, field.x).mul(0.5).add(0.5)

  // Relief normal: the bind-space height gradient, carried to screen space by the chain rule, then Mikkelsen's surface gradient.
  mat.normalNode = Fn(() => {
    const N = normalView.toVar()
    If(amt.greaterThan(0.002), () => {
      const g = gradient()
      const dHx = dot(g, normalize(dFdx(pb))), dHy = dot(g, normalize(dFdy(pb)))
      const sX = normalize(dFdx(positionView)), sY = normalize(dFdy(positionView))
      const R1 = cross(sY, N), R2 = cross(N, sX), det = dot(sX, R1).mul(faceDirection)
      const grad = det.sign().mul(dHx.mul(R1).add(dHy.mul(R2)))
      N.assign(normalize(det.abs().mul(N).sub(grad)))
    })
    return N
  })()

  // Glow: steady, pulse or a wave running down the chains; the pose's glow channel takes over when it is driven.
  const mode = { steady: 0, pulse: 1, wave: 2 }[look.glow.mode] ?? 1, speed = look.glow.speed * Math.PI * 2
  let lvl = float(1)
  if (mode === 2) lvl = sin(u.time.mul(speed).sub(chainT.x.mul(9))).mul(0.5).add(0.5)
  else if (mode === 1) lvl = sin(u.time.mul(speed).add(pb.y.mul(2))).mul(0.38).add(0.62)
  lvl = mix(lvl, u.glow.mul(0.75).add(0.25), u.glowDriven)
  const pw = max(fwidth(pattern).mul(0.9), 0.004), pk = float(1).sub(smoothstep(pw.negate(), pw, pattern))
  mat.emissiveNode = vec3(...look.glow.color).mul(look.glow.strength).mul(lvl).mul(surface.y.add(patGlow.mul(pk)))

  // Light through thin flesh: MeshSSSNodeMaterial scatters each light through `thickness`.
  if (mat.type === 'MeshSSSNodeMaterial') {
    const thin = float(1).sub(smoothstep(0.05, 0.6, field.z))
    const strength = kind === 'clear' ? 1.6 : kind === 'hard' ? look.body.translucency * 0.3 : look.body.translucency
    mat.thicknessColorNode = vec3(...look.scatter).mul(thin.mul(strength))
    mat.thicknessDistortionNode = float(0.35)
    mat.thicknessAmbientNode = float(0)
    mat.thicknessAttenuationNode = float(1)
    mat.thicknessPowerNode = float(3)
    mat.thicknessScaleNode = float(1.6)
  }
}

// ---- Eyes

/** Pupil shapes, kept in step with pupilShape() in src/body/parts/eyes.js. */
function pupilSD(kind, p, size) {
  const ell = (a, b) => length(p.div(vec2(a, b))).sub(1).mul(min(a, b))
  const sz = float(size)
  const shapes = [
    () => length(p).sub(sz),
    () => ell(sz.mul(0.22), min(0.92, sz.mul(2.3))),
    () => max(abs(p.x).sub(min(0.85, sz.mul(2))), abs(p.y).sub(sz.mul(0.32).mul(float(1).sub(p.x.mul(p.x).mul(0.35))))),
    () => max(abs(p.y.sub(cos(p.x.mul(3.6)).mul(0.22).sub(0.05))).sub(sz.mul(0.28)), abs(p.x).sub(0.8)),
    () => abs(length(p).sub(0.5)).sub(sz.mul(0.16)),
    () => min(ell(sz.mul(0.2), float(0.85)), ell(float(0.85), sz.mul(0.2))),
    () => length(p).sub(sz.mul(0.35)),
    () => float(1)
  ]
  // A creature's eyes share a pupil in practice, but the code is per vertex, so pick per pixel.
  let d = shapes[0]()
  for (let i = 1; i < shapes.length; i++) d = select(kind.equal(i), shapes[i](), d)
  return d
}

function eyeMaterial(look) {
  const m = new MeshPhysicalNodeMaterial({ roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035, ior: 1.376, specularIntensity: 0.4 })
  m.name = 'xeno.eye'
  const code = attribute('chainT', 'vec4'), field = attribute('field', 'vec4')
  const iris = vec3(...look.iris), dark = vec3(...look.irisDark), sclera = vec3(...look.sclera)
  m.colorNode = Fn(() => {
    const kind = int(code.x.add(0.5)), form = int(code.w.add(0.5)), R = max(code.y, 0.05), size = code.z
    const vUv = uv(), N = normalView, V = positionViewDirection
    // Tangent frame of the uv disc from screen derivatives.
    const dp1 = dFdx(positionView), dp2 = dFdy(positionView), du1 = dFdx(vUv), du2 = dFdy(vUv)
    const dp2p = cross(dp2, N), dp1p = cross(N, dp1)
    const T0 = dp2p.mul(du1.x).add(dp1p.mul(du2.x)), B0 = dp2p.mul(du1.y).add(dp1p.mul(du2.y))
    const im = max(max(dot(T0, T0), dot(B0, B0)), 1e-20).inverseSqrt()
    const vt = vec3(dot(V, T0.mul(im)), dot(V, B0.mul(im)), dot(V, N))
    const r0 = length(vUv)
    const rr = refract(vt.negate(), vec3(0, 0, 1), 1 / 1.376)
    const depth = R.mul(0.28).mul(smoothstep(R.mul(1.05), R.mul(0.6), r0))
    const q = vUv.add(rr.xy.div(max(rr.z.negate(), 0.25)).mul(depth))
    // Iris: fibres at three scales, collarette, crypts, limbal ring, pupil.
    const p = q.div(R), r = length(p), a = atan(p.y, p.x), ca = cos(a), sa = sin(a)
    const f1 = n01(vec3(ca.mul(24), sa.mul(24), r.mul(2.5))), f2 = n01(vec3(ca.mul(9).add(7.3), sa.mul(9).sub(7.3), r.mul(1.2))), f3 = n01(vec3(ca.mul(55).add(3.1), sa.mul(55).sub(3.1), r.mul(5)))
    const fib = f1.mul(0.5).add(f2.mul(0.3)).add(f3.mul(0.2))
    const cr = n01(vec3(ca.mul(3).add(1.7), sa.mul(3), 0)).sub(0.5).mul(0.06).add(0.5)
    const coll = smoothstep(0.05, 0, abs(r.sub(cr)))
    const crypt = smoothstep(0.62, 0.8, n01(vec3(ca.mul(14).add(9.1), sa.mul(14), r.mul(7)))).mul(smoothstep(0.5, 0.62, r)).mul(float(1).sub(smoothstep(0.84, 0.93, r)))
    const col = mix(dark, iris, smoothstep(0.3, 0.62, r)).toVar()
    col.assign(mix(col, iris.mul(1.35).add(0.02), fib.mul(0.6).mul(smoothstep(0.4, 0.66, r)).mul(float(1).sub(smoothstep(0.8, 0.94, r)))))
    col.mulAssign(fib.mul(0.6).add(0.7))
    col.assign(mix(col, col.mul(1.35).add(0.01), coll.mul(0.6)))
    col.mulAssign(float(1).sub(crypt.mul(0.5)))
    col.mulAssign(mix(float(1), float(0.12), smoothstep(0.84, 1, r)))
    const pd = pupilSD(kind, p, size)
    col.assign(mix(col, dark.mul(0.35), smoothstep(0.1, 0, pd)))
    const pw = fwidth(pd).add(0.006)
    col.assign(mix(col, vec3(0.0025), smoothstep(pw, pw.negate(), pd)))
    const limb = smoothstep(R.mul(0.99), R.mul(1.06), r0)
    const camera = mix(col, mix(dark.mul(0.5), sclera, smoothstep(R.mul(1.02), R.mul(1.35), r0)), limb)
    // Compound eye: hex facets with dark rims. Ocellus: a glossy dark dome.
    const g = vUv.mul(22).mul(vec2(1, 1.1547)), fa = g.sub(floor(g.add(0.5))), fb = g.sub(floor(g)).sub(0.5)
    const fd = min(length(fa), length(fb)), fw = fwidth(fd).add(0.02)
    const compound = mix(iris.mul(0.9), dark.mul(0.15), smoothstep(float(0.33).sub(fw), 0.5, fd)).mul(mx_cell_noise_float(vec3(floor(g.add(0.5)), 1)).mul(0.5).add(0.75))
    const out = select(form.equal(1), compound, select(form.equal(2), dark.mul(0.2).add(0.004), camera))
    return out.mul(mix(float(0.25), float(1), field.x))
  })()
  m.clearcoatNode = mix(float(0.15), float(1), field.x)
  return m
}

/**
 * Four node materials for WebGPURenderer, one per draw group (see DRAWS in stock.js).
 * @param {object} look  from resolveLook(plan, painted)
 * @param {object} uniforms  the creature's { time, glow, glowDriven, blink } uniform objects
 */
export function tslMaterials(look, uniforms) {
  const u = live(uniforms), b = look.body, h = look.hard
  const body = new MeshSSSNodeMaterial({
    roughness: b.roughness, metalness: 0, sheen: b.sheen, sheenColor: new Color(...look.sheenColor), sheenRoughness: 0.55,
    clearcoat: b.clearcoat, clearcoatRoughness: 0.25, iridescence: b.iridescence, iridescenceIOR: 1.5, specularIntensity: 0.6
  })
  thinFilm(body, 180, 520)
  surfaceNodes(body, look, u, 'body')
  const hard = new MeshPhysicalNodeMaterial({ roughness: h.roughness, metalness: 0, clearcoat: h.clearcoat, clearcoatRoughness: 0.18, iridescence: h.iridescence, iridescenceIOR: 1.6, specularIntensity: 0.7 })
  thinFilm(hard, 220, 600)
  surfaceNodes(hard, look, u, 'hard')
  const clear = new MeshSSSNodeMaterial({ roughness: 0.42, metalness: 0, side: DoubleSide, clearcoat: 0.3, clearcoatRoughness: 0.3, specularIntensity: 0.5 })
  surfaceNodes(clear, look, u, 'clear')
  const eye = eyeMaterial(look)
  body.name = 'xeno.body'; hard.name = 'xeno.hard'; clear.name = 'xeno.clear'
  return [body, hard, clear, eye]
}
