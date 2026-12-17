// Materials for WebGPURenderer (WebGPU and its WebGL2 backend), written in TSL.
// The same look as glsl.js: per-pixel pattern edges, micro-relief grown in bind space,
// light through thin flesh and membranes, pulsing glow, and eyes seen through a cornea.
//
// The iris model (fibres, collarette, limbal ring, refraction to a recessed iris) follows
// the eye shader of threejs-procedural-animals by Majid Manzarpour (MIT).

import {
  Fn, float, vec2, vec3, int, attribute, positionGeometry, normalView, normalViewGeometry, positionView, positionViewDirection, faceDirection,
  uniform, fwidth, smoothstep, mix, sin, cos, atan, floor, dot, cross, normalize, length, abs, max, min, select,
  dFdx, dFdy, refract, uv, texture, mx_worley_noise_vec3, mx_noise_float, mx_cell_noise_float, varying
} from 'three/tsl'
import { MeshPhysicalNodeMaterial, MeshSSSNodeMaterial, DoubleSide, Color } from 'three/webgpu'
import { DETAIL_KINDS, thinFilm } from './look.js'
import { reliefTextures, breakupTexture } from './detail.js'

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

const ONE_HOT = i => vec3(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0)

/**
 * Cotangent frame of a chart at this pixel, in view space, and how evenly the chart covers the skin here:
 * 1 where its cells are square, falling to 0 where they are stretched (as charts pinch towards a chain's tip). Same in glsl.js.
 */
function chartFrame(c, N) {
  const du1 = dFdx(c), du2 = dFdy(c), dp1 = dFdx(positionView), dp2 = dFdy(positionView)
  const dp2p = cross(dp2, N), dp1p = cross(N, dp1)
  const T = dp2p.mul(du1.x).add(dp1p.mul(du2.x)), B = dp2p.mul(du1.y).add(dp1p.mul(du2.y))
  const t2 = dot(T, T), b2 = dot(B, B), im = max(max(t2, b2), 1e-24).inverseSqrt()
  const ratio = max(t2, b2).div(max(min(t2, b2), 1e-24)).sqrt()
  return [T.mul(im), B.mul(im), float(1).sub(smoothstep(2.5, 5, ratio))]
}

// The same surface as glsl.js (docs/SURFACE.md): relief layers in the body charts, break-up pattern edges,
// relief below a pixel turned into roughness, wet film, occlusion, thin-skin scattering and glow with spill.
function surfaceNodes(mat, look, u, kind) {
  const ground = attribute('groundColor', 'vec3'), mark = attribute('patternColor', 'vec3'), surface = attribute('surface', 'vec4'), field = attribute('field', 'vec4')
  const chart = attribute('chart', 'vec4'), relief = attribute('relief', 'vec4'), xtra = attribute('xtra', 'vec4')
  const pb = varying(positionGeometry), share = xtra.z, wet = relief.w
  const N0 = normalViewGeometry.normalize().mul(faceDirection).toVar('xN0')
  const layers = (kind === 'hard' ? look.hardReliefs ?? [] : look.reliefs).map(r => ({ ...r, tex: reliefTextures(r.map) })).filter(r => r.tex)
  let dn = vec3(0), shade = float(1), tint = float(1), rough = float(0), vari = float(0), trans = float(0), fine = float(0)
  if (layers.length) {
    const [TA, BA, evenA] = chartFrame(chart.xy, N0), [TB, BB, evenB] = chartFrame(chart.zw, N0)
    for (const l of layers) {
      const amt = float(l.depth).mul(dot(relief.xyz, ONE_HOT(l.mask)))
      const ca = chart.xy.mul(l.repeat), cb = chart.zw.mul(l.repeat)
      const na = texture(l.tex.normal, ca), nb = texture(l.tex.normal, cb), ea = texture(l.tex.extra, ca), eb = texture(l.tex.extra, cb)
      // Texels under one pixel. Mipmaps already average the relief as it shrinks; the slope variance they average away
      // widens the highlight, and only where whole features are far below a pixel does the relief fade out. Same in glsl.js.
      const fp = max(length(fwidth(ca)), length(fwidth(cb))).mul(l.tex.size)
      const keep = float(1).sub(smoothstep(24, 160, fp)), lost = smoothstep(1, 24, fp)
      const ta = na.xy.mul(2).sub(1), tb = nb.xy.mul(2).sub(1)
      dn = dn.add(mix(TA.mul(ta.x).add(BA.mul(ta.y)).mul(evenA), TB.mul(tb.x).add(BB.mul(tb.y)).mul(evenB), share).mul(amt.mul(keep)))
      const n = mix(na, nb, share), e = mix(ea, eb, share)
      shade = shade.mul(mix(float(1), n.w.mul(0.7).add(0.3), amt))
      tint = tint.mul(e.y.sub(0.5).mul(0.6).mul(amt).add(1))
      rough = rough.add(e.x.sub(0.5).mul(0.5).mul(amt))
      // The slope variance the pixel no longer resolves widens the highlight (on alpha = roughness squared).
      vari = vari.add(amt.mul(lost).mul(0.06))
      trans = trans.add(e.w.mul(amt))
      fine = fine.add(amt.mul(keep))
    }
  }
  if (kind === 'hard' && layers.length) {
    // Hard parts without a chart of their own (plates, shells, beaks): the hard relief projected three ways in bind space,
    // its bind-space slope carried to the screen by the chain rule, then Mikkelsen's surface gradient. Same in glsl.js.
    const map = layers[0].tex.normal, nb = normalize(varying(attribute('normal', 'vec3'))), p = pb.mul(1 / Math.max(1e-4, layers[0].tile ?? 0.1))
    const t0 = abs(nb).pow(4), tw = t0.div(t0.x.add(t0.y).add(t0.z))
    const tx = texture(map, p.zy), ty = texture(map, p.xz.add(0.37)), tz = texture(map, p.xy.add(0.71))
    const ax = tx.xy.mul(2).sub(1), ay = ty.xy.mul(2).sub(1), az = tz.xy.mul(2).sub(1)
    const amt = float(layers[0].depth).mul(float(1).sub(relief.x)).mul(surface.z)
    const grad = vec3(0, ax.y, ax.x).mul(tw.x).add(vec3(ay.x, 0, ay.y).mul(tw.y)).add(vec3(az.x, az.y, 0).mul(tw.z)).mul(amt.mul(-1.5))
    const dHx = dot(grad, dFdx(pb)), dHy = dot(grad, dFdy(pb)), dp1 = dFdx(positionView), dp2 = dFdy(positionView)
    const R1 = cross(dp2, N0), R2 = cross(N0, dp1), det = dot(dp1, R1)
    dn = dn.add(normalize(det.abs().mul(N0).sub(det.sign().mul(dHx.mul(R1).add(dHy.mul(R2))))).sub(N0))
    const t = tx.mul(tw.x).add(ty.mul(tw.y)).add(tz.mul(tw.z))
    shade = shade.mul(mix(float(1), t.w.mul(0.7).add(0.3), amt))
    vari = vari.add(amt.mul(smoothstep(1, 24, length(fwidth(p)).mul(layers[0].tex.size))).mul(0.06))
  } else if (kind === 'hard') {
    // Hard parts with no relief map at all: a fine procedural relief in bind space, carried to screen space by the chain rule.
    const relief3 = RELIEF[DETAIL_KINDS.pores], q = pb.mul(look.body.detailScale * 1.8)
    const fade = float(1).sub(smoothstep(0.25, 0.7, length(fwidth(q)))).mul(surface.z).mul(float(1).sub(relief.x)), h0 = relief3(q), e = 0.08
    const g = vec3(relief3(q.add(vec3(e, 0, 0))), relief3(q.add(vec3(0, e, 0))), relief3(q.add(vec3(0, 0, e)))).sub(h0).div(e).mul(fade.mul(0.05))
    const dHx = dot(g, normalize(dFdx(pb))), dHy = dot(g, normalize(dFdy(pb)))
    const sX = normalize(dFdx(positionView)), sY = normalize(dFdy(positionView)), R1 = cross(sY, N0), R2 = cross(N0, sX)
    dn = dn.add(dHx.mul(R1).add(dHy.mul(R2)).negate().mul(dot(sX, R1).mul(faceDirection).sign()))
    shade = shade.mul(mix(float(1), h0.mul(0.3).add(0.7), fade))
    vari = vari.add(smoothstep(0.25, 0.7, length(fwidth(q))).mul(surface.z).mul(0.02))
  }
  shade = shade.toVar('xShade'); rough = rough.toVar('xRough'); fine = fine.toVar('xFine')

  // Pattern: the smooth field moved by the break-up map, then its edge found per pixel.
  const pm = look.patternMap, breakup = kind === 'hard' ? null : breakupTexture()
  let f = xtra.x, w
  if (breakup) {
    const br = mix(texture(breakup, chart.xy.mul(pm.repeat)), texture(breakup, chart.zw.mul(pm.repeat)), share)
    f = f.add(br.x.sub(0.5).mul(pm.amount))
    w = fwidth(f).mul(0.9).add(pm.softness)
  } else {
    f = f.add(n01(pb.mul(38)).sub(0.5).mul(0.08).add(n01(pb.mul(97)).sub(0.5).mul(0.035)).mul(surface.w))
    w = max(fwidth(f).mul(0.9), 0.004)
  }
  const k = surface.w.mul(float(1).sub(smoothstep(w.negate(), w, f)))
  const thin = max(float(1).sub(smoothstep(0.05, 0.6, field.z)), trans).clamp(0, 1).toVar('xThin')
  const albedo = mix(ground, mark, k).mul(shade).mul(tint.clamp(0.5, 1.5)).mul(float(1).sub(wet.mul(0.12)))
  // Flush: blood rising into thin skin when the pose asks for it.
  const color = mix(albedo, vec3(...look.scatter).mul(0.7), u.flush.mul(thin).mul(0.4)).toVar('xAlbedo')
  mat.colorNode = color
  if (kind === 'body' && look.glass) {
    // Glassy gel: clear where it faces the eye, cloudier at the rim. Same in glsl.js.
    mat.opacityNode = mix(float(0.3), float(0.92), float(1).sub(abs(dot(N0, positionViewDirection))).pow(2))
  }
  // Roughness and occlusion: the same formulas as glsl.js.
  const r0 = surface.x.add(rough).clamp(0.03, 1)
  const r1 = mix(r0, float(0.12), wet.mul(0.6))
  mat.roughnessNode = min(r1.pow(4).add(vari).pow(0.25), 1)
  mat.aoNode = mix(float(0.45), float(1), smoothstep(0.1, 0.85, field.x)).mul(mix(float(0.7), float(1), shade))
  const normal = normalize(N0.add(dn)).toVar('xNormal')
  mat.normalNode = normal
  if (kind !== 'hard' && mat.clearcoat > 0) {
    // The wet film lies on the relief, so its highlights break up over scales and folds. Same in glsl.js.
    mat.clearcoatNode = smoothstep(0.3, 1, wet).mul(look.wet * 0.5).clamp(0, 1)
    mat.clearcoatRoughnessNode = fine.mul(0.15).add(0.12).clamp(0.045, 1)
    mat.clearcoatNormalNode = normal
  }

  // Chitin: the thin film shows most where the skin faces up (the carapace), little on the limbs. Same in glsl.js.
  if (kind === 'body' && look.dorsalFilm && mat.iridescence > 0) mat.iridescenceNode = float(mat.iridescence).mul(mix(float(0.15), float(1), smoothstep(-0.1, 0.6, normalize(varying(attribute('normal', 'vec3'))).y)))

  // Glow: steady, pulse or a wave running down the chains; the pose's glow channel takes over when it is driven.
  const mode = { steady: 0, pulse: 1, wave: 2 }[look.glow.mode] ?? 1, speed = look.glow.speed * Math.PI * 2
  let lvl = float(1)
  if (mode === 2) lvl = sin(u.time.mul(speed).sub(chart.y.mul(3))).mul(0.4).add(0.6)
  else if (mode === 1) lvl = sin(u.time.mul(speed).add(pb.y.mul(2))).mul(0.25).add(0.75)
  lvl = mix(lvl, u.glow.mul(0.55).add(0.45), u.glowDriven)
  const pw = max(fwidth(xtra.x).mul(0.9), 0.004), pk = float(1).sub(smoothstep(pw.negate(), pw, xtra.x))
  const glow = vec3(...look.glow.color).mul(look.glow.strength).mul(lvl)
  const strength = kind === 'clear' ? 1.6 : kind === 'hard' ? look.body.translucency * 0.3 : look.body.translucency
  // Glow, light from nearby organs falling on the skin, and light from the room carried through thin flesh.
  mat.emissiveNode = glow.mul(surface.y.add(xtra.y.mul(pk))).add(glow.mul(xtra.w).mul(0.12).mul(color.add(0.04))).add(vec3(...look.scatter).mul(thin.mul(strength * 0.06)))

  // Light through thin flesh: MeshSSSNodeMaterial scatters each light; glsl.js has the same term.
  if (mat.type === 'MeshSSSNodeMaterial') {
    mat.thicknessColorNode = vec3(...look.scatter).mul(thin.mul(strength))
    mat.thicknessDistortionNode = float(0.4)
    mat.thicknessAmbientNode = float(0.18)
    mat.thicknessAttenuationNode = float(0.4)
    mat.thicknessPowerNode = float(2.5)
    mat.thicknessScaleNode = float(2.2)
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
  m.name = 'creature.eye'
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
    return out.mul(mix(float(0.2), float(1), smoothstep(0.1, 0.75, field.x)))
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
  const u = live(uniforms), b = look.body, h = look.hard, g = look.glass
  const body = new MeshSSSNodeMaterial({
    roughness: b.roughness, metalness: 0, sheen: b.sheen, sheenColor: new Color(...look.sheenColor), sheenRoughness: 0.55,
    clearcoat: look.wet > 0 ? 1 : 0, clearcoatRoughness: 0.08, iridescence: b.iridescence, iridescenceIOR: 1.5, specularIntensity: 0.55,
    // Glassy gel is blended, not transmitted: the organs inside show through and the draw call budget holds.
    ...(g ? { transparent: true } : {})
  })
  thinFilm(body, 300, 600)
  surfaceNodes(body, look, u, 'body')
  const hard = new MeshPhysicalNodeMaterial({ roughness: h.roughness, metalness: 0, clearcoat: h.clearcoat, clearcoatRoughness: 0.2, iridescence: h.iridescence, iridescenceIOR: 1.6, specularIntensity: 0.6 })
  thinFilm(hard, 320, 640)
  surfaceNodes(hard, look, u, 'hard')
  const clear = new MeshSSSNodeMaterial({ roughness: 0.42, metalness: 0, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.15, specularIntensity: 0.5 })
  surfaceNodes(clear, look, u, 'clear')
  const eye = eyeMaterial(look)
  body.name = 'creature.body'; hard.name = 'creature.hard'; clear.name = 'creature.clear'
  return [body, hard, clear, eye]
}
