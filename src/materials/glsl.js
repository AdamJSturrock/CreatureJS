// Materials for WebGLRenderer: MeshPhysicalMaterial extended through onBeforeCompile.
// Skin follows docs/SURFACE.md: up to three relief maps sampled per pixel in the body charts
// (two charts per vertex, blended by their share), each perturbing the normal in its chart's
// derivative frame; relief smaller than a pixel turns into roughness. Pattern edges are found
// per pixel after a break-up map moves them. Thin flesh lets light through, wet skin carries a
// clear film, glow pulses above 1.0 and spills on to the skin round it, and eyes are seen
// through a refracting cornea. tsl.js does the same for WebGPURenderer: keep the two in step.
//
// The iris model (fibres, collarette, limbal ring, refraction to a recessed iris) follows
// the eye shader of threejs-procedural-animals by Majid Manzarpour (MIT).

import { MeshPhysicalMaterial, DoubleSide, Color, Vector3 } from 'three'
import { DETAIL_KINDS, thinFilm } from './look.js'
import { reliefTextures, breakupTexture } from './detail.js'

/** Shared GLSL: hashes, value noise, cells and the micro-relief kinds. Also used as the reference for the TSL port. */
export const NOISE = /* glsl */`
float xh3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 xh33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float xn3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(xh3(i), xh3(i + vec3(1, 0, 0)), f.x), mix(xh3(i + vec3(0, 1, 0)), xh3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(xh3(i + vec3(0, 0, 1)), xh3(i + vec3(1, 0, 1)), f.x), mix(xh3(i + vec3(0, 1, 1)), xh3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float xfbm(vec3 p) { return xn3(p) * 0.5 + xn3(p * 2.03 + 7.1) * 0.3 + xn3(p * 4.1 + 3.3) * 0.2; }
// Distance to the nearest and second nearest cell point.
vec2 xcell(vec3 p) {
  vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(x, y, z), r = o + 0.15 + 0.7 * xh33(i + o) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}
// Height of the micro-relief, 0 in the deepest crease to 1 on top. q is bind position over detail spacing.
float xrelief(vec3 q, int kind) {
  if (kind == 1) { vec2 c = xcell(q); return smoothstep(0.0, 0.32, c.y - c.x) * (1.0 - 0.35 * c.x * c.x); }                        // pebble scales
  if (kind == 2) { vec3 s = q * vec3(1.0, 1.0, 0.75); vec2 c = xcell(s); float e = smoothstep(0.0, 0.22, c.y - c.x); return e * (0.55 + 0.45 * fract(s.z + c.x * 0.6)); } // overlapping plates
  if (kind == 3) { vec3 w = q + (vec3(xn3(q * 0.7), xn3(q * 0.7 + 5.2), xn3(q * 0.7 + 9.1)) - 0.5) * 0.9; vec2 c = xcell(w); vec2 d = xcell(w * 2.7 + 3.0);
                   return 0.15 + 0.6 * smoothstep(0.0, 0.16, c.y - c.x) + 0.25 * smoothstep(0.0, 0.12, d.y - d.x); }                       // wrinkled hide
  if (kind == 4) { float n = xn3(q * vec3(5.0, 0.6, 5.0)) * 0.6 + xn3(q * vec3(11.0, 1.3, 11.0)) * 0.4; return n; }                    // fur grain
  if (kind == 5) { float n = xn3(q * vec3(7.0, 0.5, 2.0)) * 0.7 + xn3(q * vec3(1.0, 1.0, 9.0)) * 0.3; return n; }                     // feather barbs
  if (kind == 6) { vec2 c = xcell(q * 1.6); return 0.35 + 0.65 * smoothstep(0.05, 0.3, c.x) + 0.08 * xn3(q * 4.0); }                   // pores
  if (kind == 7) { vec2 c = xcell(q); vec2 d = xcell(q * 3.1); return 0.6 * smoothstep(0.0, 0.07, c.y - c.x) + 0.25 * smoothstep(0.0, 0.05, d.y - d.x) + 0.15 * xn3(q * 6.0); } // cracked stone
  if (kind == 8) { vec2 c = xcell(q * 2.2); return 0.7 + 0.3 * smoothstep(0.08, 0.25, c.x) - 0.15 * xn3(q * 0.8); }                      // chitin pits
  return 0.5 + 0.5 * xfbm(q);
}
`

/** Pupil shapes, kept in step with pupilShape() in src/body/parts/eyes.js. */
export const PUPIL = /* glsl */`
float xell(vec2 p, float a, float b) { return (length(p / vec2(a, b)) - 1.0) * min(a, b); }
float xpupil(int kind, vec2 p, float size) {
  if (kind == 1) return xell(p, size * 0.22, min(0.92, size * 2.3));
  if (kind == 2) return max(abs(p.x) - min(0.85, size * 2.0), abs(p.y) - size * 0.32 * (1.0 - 0.35 * p.x * p.x));
  if (kind == 3) { float c = 0.22 * cos(p.x * 3.6) - 0.05; return max(abs(p.y - c) - size * 0.28, abs(p.x) - 0.8); }
  if (kind == 4) return abs(length(p) - 0.5) - size * 0.16;
  if (kind == 5) return min(xell(p, size * 0.2, 0.85), xell(p, 0.85, size * 0.2));
  if (kind == 6) return length(p) - size * 0.35;
  if (kind == 7) return 1.0;
  return length(p) - size;
}
`

const VERT_PARS = /* glsl */`
attribute vec3 groundColor;
attribute vec3 patternColor;
attribute vec4 surface;
attribute vec4 field;
attribute vec4 chart;
attribute vec4 relief;
attribute vec4 xtra;
varying vec3 xGround; varying vec3 xMark; varying vec4 xSurface; varying vec4 xField;
varying vec4 xChart; varying vec4 xRelief; varying vec4 xXtra; varying vec3 xBind; varying vec3 xBindN;
`
const VERT_MAIN = /* glsl */`
xGround = groundColor; xMark = patternColor; xSurface = surface; xField = field;
xChart = chart; xRelief = relief; xXtra = xtra; xBind = position; xBindN = normal;
`

const FRAG_PARS = /* glsl */`
uniform float uTime, uGlow, uGlowDriven, uGlowMode, uGlowSpeed, uGlowStrength, uFlush, uTransl, uWrap, uWetMax, uHardDetail, uHardRepeat;
uniform vec3 uGlowColor, uScatter, uBreak;
#if RELIEFS > 0
uniform sampler2D uRelN0, uRelE0;
#endif
#if RELIEFS > 1
uniform sampler2D uRelN1, uRelE1;
#endif
#if RELIEFS > 2
uniform sampler2D uRelN2, uRelE2;
#endif
uniform vec3 uRepeat, uDepth, uMapSize, uMask0, uMask1, uMask2;
#ifdef BREAKUP
uniform sampler2D uBreakMap;
#endif
varying vec3 xGround; varying vec3 xMark; varying vec4 xSurface; varying vec4 xField;
varying vec4 xChart; varying vec4 xRelief; varying vec4 xXtra; varying vec3 xBind; varying vec3 xBindN;
vec3 xDN = vec3(0.0);
float xRough = 0.0, xVar = 0.0, xShade = 1.0, xTint = 1.0, xTrans = 0.0, xThin = 0.0, xWet = 0.0, xFine = 0.0, xAO = 1.0;
${NOISE}
// Cotangent frame of a chart at this pixel, in view space. Returns how evenly the chart covers the skin here:
// 1 where its cells are square, falling to 0 where they are stretched (as charts pinch towards a chain's tip).
float xFrame(vec3 dp1, vec3 dp2, vec2 c, vec3 N, out vec3 T, out vec3 B) {
  vec2 du1 = dFdx(c), du2 = dFdy(c);
  vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1);
  T = dp2p * du1.x + dp1p * du2.x;
  B = dp2p * du1.y + dp1p * du2.y;
  float t2 = dot(T, T), b2 = dot(B, B), im = inversesqrt(max(max(t2, b2), 1e-24));
  T *= im; B *= im;
  float ratio = sqrt(max(t2, b2) / max(min(t2, b2), 1e-24));
  return 1.0 - smoothstep(2.5, 5.0, ratio);
}
// One relief layer, sampled in chart A and chart B and blended by B's share.
float xEvenA = 1.0, xEvenB = 1.0;
void xLayer(sampler2D nm, sampler2D em, float rep, float depth, float mask, float size, vec3 TA, vec3 BA, vec3 TB, vec3 BB) {
  // No early exit: derivatives and mip selection need every pixel of a quad to run the same code.
  float amt = depth * mask;
  float m = xXtra.z;
  vec2 ca = xChart.xy * rep, cb = xChart.zw * rep;
  vec4 na = texture2D(nm, ca), nb = texture2D(nm, cb), ea = texture2D(em, ca), eb = texture2D(em, cb);
  // Texels under one pixel. Mipmaps already average the relief as it shrinks; the slope variance they average away
  // widens the highlight, and only where whole features are far below a pixel does the relief fade out.
  float fp = max(length(fwidth(ca)), length(fwidth(cb))) * size;
  float keep = 1.0 - smoothstep(24.0, 160.0, fp), lost = smoothstep(1.0, 24.0, fp);
  vec2 ta = na.xy * 2.0 - 1.0, tb = nb.xy * 2.0 - 1.0;
  xDN += mix((ta.x * TA + ta.y * BA) * xEvenA, (tb.x * TB + tb.y * BB) * xEvenB, m) * amt * keep;
  vec4 n = mix(na, nb, m), e = mix(ea, eb, m);
  xShade *= mix(1.0, 0.3 + 0.7 * n.w, amt);
  xTint *= 1.0 + (e.g - 0.5) * 0.6 * amt;
  xRough += (e.r - 0.5) * 0.5 * amt;
  // The slope variance the pixel no longer resolves widens the highlight (on alpha = roughness squared).
  xVar += amt * lost * 0.06;
  xTrans += e.a * amt;
  xFine += amt * keep;
}
`

// Light through thin flesh and membranes, and a little wrapped diffuse for soft skin.
// The scattering term matches MeshSSSNodeMaterial with the settings tsl.js gives it.
const DIRECT = /* glsl */`
void RE_Direct_Creature(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float ndl = dot(geometryNormal, directLight.direction);
  float wrap = max(0.0, (ndl + uWrap) / (1.0 + uWrap) - max(ndl, 0.0));
  // Waxy scattering: a lobe through the flesh towards the viewer, plus light held inside that reaches the unlit side.
  vec3 lt = normalize(directLight.direction + geometryNormal * 0.4);
  float back = (pow(saturate(dot(geometryViewDir, -lt)), 2.5) * 2.2 + 0.18) * 0.4;
  reflectedLight.directDiffuse += directLight.color * (wrap * 0.6 * BRDF_Lambert(material.diffuseContribution) + back * xThin * uTransl * uScatter);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Creature
`

const FRAG_COLOR = /* glsl */`
{
  vec3 N0 = normalize(vNormal);
  #ifdef DOUBLE_SIDED
    N0 *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  xWet = xRelief.w;
#if RELIEFS > 0
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition), TA, BA, TB, BB;
  xEvenA = xFrame(dp1, dp2, xChart.xy, N0, TA, BA);
  xEvenB = xFrame(dp1, dp2, xChart.zw, N0, TB, BB);
  xLayer(uRelN0, uRelE0, uRepeat.x, uDepth.x, dot(xRelief.xyz, uMask0), uMapSize.x, TA, BA, TB, BB);
#endif
#if RELIEFS > 1
  xLayer(uRelN1, uRelE1, uRepeat.y, uDepth.y, dot(xRelief.xyz, uMask1), uMapSize.y, TA, BA, TB, BB);
#endif
#if RELIEFS > 2
  xLayer(uRelN2, uRelE2, uRepeat.z, uDepth.z, dot(xRelief.xyz, uMask2), uMapSize.z, TA, BA, TB, BB);
#endif
#if defined( HARD_TRI ) && RELIEFS > 0
  // Hard parts without a chart of their own (plates, shells, beaks): the hard relief projected three ways in bind space,
  // its bind-space slope carried to the screen by the chain rule, then Mikkelsen's surface gradient. Same in tsl.js.
  {
    vec3 nb = normalize(xBindN), p = xBind * uHardRepeat;
    vec3 tw = pow(abs(nb), vec3(4.0)); tw /= tw.x + tw.y + tw.z;
    vec4 tx = texture2D(uRelN0, p.zy), ty = texture2D(uRelN0, p.xz + 0.37), tz = texture2D(uRelN0, p.xy + 0.71);
    vec2 ax = tx.xy * 2.0 - 1.0, ay = ty.xy * 2.0 - 1.0, az = tz.xy * 2.0 - 1.0;
    float amt = uDepth.x * (1.0 - xRelief.x) * xSurface.z;
    vec3 grad = -(tw.x * vec3(0.0, ax.y, ax.x) + tw.y * vec3(ay.x, 0.0, ay.y) + tw.z * vec3(az.x, az.y, 0.0)) * amt * 1.5;
    float dHx = dot(grad, dFdx(xBind)), dHy = dot(grad, dFdy(xBind));
    vec3 R1 = cross(dp2, N0), R2 = cross(N0, dp1);
    float det = dot(dp1, R1);
    xDN += normalize(abs(det) * N0 - sign(det) * (dHx * R1 + dHy * R2)) - N0;
    vec4 t = tw.x * tx + tw.y * ty + tw.z * tz;
    xShade *= mix(1.0, 0.3 + 0.7 * t.w, amt);
    xVar += amt * smoothstep(1.0, 24.0, length(fwidth(p)) * uMapSize.x) * 0.06;
  }
#endif
#if DETAIL_KIND > 0
  // Hard parts with no relief map at all: a fine procedural relief in bind space instead.
  {
    vec3 q = xBind * uHardDetail;
    float fade = (1.0 - smoothstep(0.25, 0.7, length(fwidth(q)))) * (1.0 - xRelief.x);
    float h0 = xrelief(q, DETAIL_KIND), e = 0.08;
    vec3 g = (vec3(xrelief(q + vec3(e, 0, 0), DETAIL_KIND), xrelief(q + vec3(0, e, 0), DETAIL_KIND), xrelief(q + vec3(0, 0, e), DETAIL_KIND)) - h0) / e;
    vec3 gv = (viewMatrix * vec4(g, 0.0)).xyz;
    xDN -= (gv - N0 * dot(gv, N0)) * 0.05 * fade * xSurface.z;
    xShade *= mix(1.0, 0.7 + 0.3 * h0, fade * xSurface.z);
    xVar += smoothstep(0.25, 0.7, length(fwidth(q))) * xSurface.z * 0.02;
  }
#endif
  // Pattern: the smooth field moved by the break-up map, then its edge found per pixel.
  float f = xXtra.x;
#ifdef BREAKUP
  vec4 br = mix(texture2D(uBreakMap, xChart.xy * uBreak.x), texture2D(uBreakMap, xChart.zw * uBreak.x), xXtra.z);
  f += (br.r - 0.5) * uBreak.y;
  float w = fwidth(f) * 0.9 + uBreak.z;
#else
  f += ((xn3(xBind * 38.0) - 0.5) * 0.08 + (xn3(xBind * 97.0) - 0.5) * 0.035) * xSurface.w;
  float w = max(fwidth(f) * 0.9, 0.004);
#endif
  float k = xSurface.w * (1.0 - smoothstep(-w, w, f));
  diffuseColor.rgb = mix(xGround, xMark, k) * xShade * clamp(xTint, 0.5, 1.5);
  // Wet skin is a little darker under its film.
  diffuseColor.rgb *= 1.0 - 0.12 * xWet;
  xThin = clamp(max(1.0 - smoothstep(0.05, 0.6, xField.z), xTrans), 0.0, 1.0);
  // Flush: blood rising into thin skin when the pose asks for it (threat, effort).
  diffuseColor.rgb = mix(diffuseColor.rgb, uScatter * 0.7, uFlush * xThin * 0.4);
#ifdef GLASS
  // Glassy gel: clear where it faces the eye, cloudier at the rim. Same in tsl.js.
  diffuseColor.a = mix(0.3, 0.92, pow(1.0 - abs(dot(N0, normalize(vViewPosition))), 2.0));
#endif
  // Occlusion for the indirect light, from the baked occlusion and the relief cavities. Same in tsl.js.
  xAO = mix(0.45, 1.0, smoothstep(0.1, 0.85, xField.x)) * mix(0.7, 1.0, xShade);
}
`

// Roughness: paint's value, the relief offsets and the relief lost below a pixel, then the wet film. Same in tsl.js.
const FRAG_ROUGH = /* glsl */`
roughnessFactor = clamp(xSurface.x + xRough, 0.03, 1.0);
roughnessFactor = mix(roughnessFactor, 0.12, xWet * 0.6);
roughnessFactor = min(1.0, pow(pow(roughnessFactor, 4.0) + xVar, 0.25));
`

const FRAG_NORMAL = /* glsl */`
normal = normalize(normal + xDN);
`

// Chitin: the thin film shows most where the skin faces up (the carapace), little on the limbs. Same in tsl.js.
const FRAG_FILM = /* glsl */`
#if defined( USE_IRIDESCENCE ) && defined( DORSAL_FILM )
  material.iridescence *= mix(0.15, 1.0, smoothstep(-0.1, 0.6, normalize(xBindN).y));
#endif
`

const FRAG_COAT = /* glsl */`
#if defined( USE_CLEARCOAT ) && defined( WET_COAT )
  material.clearcoat = clamp(uWetMax * 0.5 * smoothstep(0.3, 1.0, xWet), 0.0, 1.0);
  material.clearcoatRoughness = clamp(0.12 + xFine * 0.15, 0.045, 1.0);
#endif
`

// The wet film lies on the relief, so its highlights break up over scales and folds.
const FRAG_COAT_NORMAL = /* glsl */`
#if defined( USE_CLEARCOAT ) && defined( WET_COAT )
  clearcoatNormal = normal;
#endif
`

const FRAG_EMISSIVE = /* glsl */`
{
  float lvl = 1.0;
  if (uGlowMode > 1.5) lvl = 0.6 + 0.4 * sin(uTime * uGlowSpeed * 6.2832 - xChart.y * 3.0);
  else if (uGlowMode > 0.5) lvl = 0.75 + 0.25 * sin(uTime * uGlowSpeed * 6.2832 + xBind.y * 2.0);
  lvl = mix(lvl, 0.45 + 0.55 * uGlow, uGlowDriven);
  float w = max(fwidth(xXtra.x) * 0.9, 0.004);
  float mk = 1.0 - smoothstep(-w, w, xXtra.x);
  totalEmissiveRadiance += uGlowColor * uGlowStrength * lvl * (xSurface.y + xXtra.y * mk);
  // Light from the room carried through thin flesh.
  totalEmissiveRadiance += uScatter * xThin * uTransl * 0.06;
  // Light from nearby organs falling on the skin.
  totalEmissiveRadiance += uGlowColor * uGlowStrength * lvl * xXtra.w * 0.12 * (diffuseColor.rgb + 0.04);
}
`

const FRAG_AO = /* glsl */`
reflectedLight.indirectDiffuse *= xAO;
reflectedLight.indirectSpecular *= xAO;
`

const ONE_HOT = i => new Vector3(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0)

function common(look, uniforms, kind) {
  const layers = (kind === 'hard' ? look.hardReliefs ?? [] : look.reliefs).map(r => ({ ...r, tex: reliefTextures(r.map) })).filter(r => r.tex)
  const pad = i => layers[i] ?? layers[0]
  const u = {
    uTime: uniforms.time, uGlow: uniforms.glow, uFlush: uniforms.flush ?? { value: 0 }, uGlowDriven: uniforms.glowDriven ?? { value: 0 },
    uGlowMode: { value: { steady: 0, pulse: 1, wave: 2 }[look.glow.mode] ?? 1 }, uGlowSpeed: { value: look.glow.speed }, uGlowStrength: { value: look.glow.strength },
    uGlowColor: { value: new Color(...look.glow.color) }, uScatter: { value: new Color(...look.scatter) },
    uTransl: { value: kind === 'clear' ? 1.6 : kind === 'hard' ? look.body.translucency * 0.3 : look.body.translucency },
    uWrap: { value: kind === 'hard' ? 0.05 : look.covering === 'fur' ? 0.45 : 0.25 },
    uWetMax: { value: look.wet }, uHardDetail: { value: look.body.detailScale * 1.8 }, uHardRepeat: { value: 1 },
    uRepeat: { value: new Vector3(...[0, 1, 2].map(i => pad(i)?.repeat ?? 1)) },
    uDepth: { value: new Vector3(...[0, 1, 2].map(i => layers[i]?.depth ?? 0)) },
    uMapSize: { value: new Vector3(...[0, 1, 2].map(i => pad(i)?.tex.size ?? 256)) },
    uMask0: { value: ONE_HOT(layers[0]?.mask ?? 0) }, uMask1: { value: ONE_HOT(layers[1]?.mask ?? 1) }, uMask2: { value: ONE_HOT(layers[2]?.mask ?? 2) },
    uBreak: { value: new Vector3(look.patternMap.repeat, look.patternMap.amount, look.patternMap.softness) }
  }
  layers.forEach((l, i) => { u['uRelN' + i] = { value: l.tex.normal }; u['uRelE' + i] = { value: l.tex.extra } })
  const breakup = kind === 'hard' ? null : breakupTexture()
  if (breakup) u.uBreakMap = { value: breakup }
  const detail = kind === 'hard' && !layers.length ? DETAIL_KINDS.pores : 0
  if (kind === 'hard' && layers.length) u.uHardRepeat = { value: 1 / Math.max(1e-4, layers[0].tile ?? 0.1) }
  const glass = kind === 'body' && look.glass
  return { u, defines: { RELIEFS: layers.length, DETAIL_KIND: detail, ...(breakup ? { BREAKUP: '' } : {}), ...(kind === 'hard' ? {} : { WET_COAT: '' }), ...(glass ? { GLASS: '' } : {}), ...(kind === 'hard' && layers.length ? { HARD_TRI: '' } : {}), ...(kind === 'body' && look.dorsalFilm ? { DORSAL_FILM: '' } : {}) }, key: `${kind}-${layers.length}-${detail}-${breakup ? 1 : 0}-${glass ? 1 : 0}-${look.dorsalFilm ? 1 : 0}` }
}

function extend(mat, look, uniforms, kind) {
  const { u, defines, key } = common(look, uniforms, kind)
  mat.userData.uniforms = u
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    sh.defines = { ...sh.defines, ...defines }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + DIRECT)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + FRAG_COAT + FRAG_FILM)
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\n' + FRAG_COAT_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMISSIVE)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + FRAG_AO)
  }
  mat.customProgramCacheKey = () => 'creature-' + key
  return mat
}

// ---- Eyes

const EYE_VERT_PARS = /* glsl */`
attribute vec4 chainT;
attribute vec4 field;
varying vec4 xEye; varying vec4 xField;
`
const EYE_FRAG_PARS = /* glsl */`
uniform vec3 uIris, uIrisDark, uSclera;
uniform float uTime, uBlink;
varying vec4 xEye; varying vec4 xField;
${NOISE}
${PUPIL}
vec3 xIris(vec2 q, float iris, int kind, float size) {
  vec2 p = q / iris; float r = length(p), a = atan(p.y, p.x);
  float f1 = xn3(vec3(cos(a) * 24.0, sin(a) * 24.0, r * 2.5));
  float f2 = xn3(vec3(cos(a) * 9.0 + 7.3, sin(a) * 9.0 - 7.3, r * 1.2));
  float f3 = xn3(vec3(cos(a) * 55.0 + 3.1, sin(a) * 55.0 - 3.1, r * 5.0));
  float fib = f1 * 0.5 + f2 * 0.3 + f3 * 0.2;
  float cr = 0.5 + 0.06 * (xn3(vec3(cos(a) * 3.0 + 1.7, sin(a) * 3.0, 0.0)) - 0.5);
  float coll = smoothstep(0.05, 0.0, abs(r - cr));
  float crypt = smoothstep(0.62, 0.8, xn3(vec3(cos(a) * 14.0 + 9.1, sin(a) * 14.0, r * 7.0))) * smoothstep(0.5, 0.62, r) * (1.0 - smoothstep(0.84, 0.93, r));
  vec3 hi = uIris * 1.35 + 0.02;
  vec3 col = mix(uIrisDark, uIris, smoothstep(0.3, 0.62, r));
  col = mix(col, hi, fib * 0.6 * smoothstep(0.4, 0.66, r) * (1.0 - smoothstep(0.8, 0.94, r)));
  col *= 0.7 + 0.6 * fib;
  col = mix(col, col * 1.35 + 0.01, coll * 0.6);
  col *= 1.0 - crypt * 0.5;
  col *= mix(1.0, 0.12, smoothstep(0.84, 1.0, r));
  float pd = kind == 7 ? 1.0 : xpupil(kind, p, size);
  col = mix(col, uIrisDark * 0.35, smoothstep(0.1, 0.0, pd));
  float pw = fwidth(pd) + 0.006;
  col = mix(col, vec3(0.0025), smoothstep(pw, -pw, pd));
  return col;
}
`
const EYE_FRAG_COLOR = /* glsl */`
{
  int kind = int(xEye.x + 0.5), form = int(xEye.w + 0.5);
  float iris = max(xEye.y, 0.05), size = xEye.z;
  vec3 N = normalize(vNormal), V = normalize(vViewPosition);
  // Tangent frame of the uv disc from screen derivatives.
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
  vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1);
  vec3 T = dp2p * du1.x + dp1p * du2.x, B = dp2p * du1.y + dp1p * du2.y;
  float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  T *= im; B *= im;
  vec3 vt = vec3(dot(V, T), dot(V, B), dot(V, N));
  vec3 col;
  if (form == 1) {
    // Compound eye: hex facets, each a small lens with a dark rim.
    vec2 g = vUv * 22.0 * vec2(1.0, 1.1547);
    vec2 a = g - floor(g + 0.5), b = g - floor(g) - 0.5;
    float d = min(length(a), length(b));
    float fw = fwidth(d) + 0.02;
    col = mix(uIris * 0.9, uIrisDark * 0.15, smoothstep(0.33 - fw, 0.5, d));
    col *= 0.75 + 0.5 * xn3(vec3(floor(g + 0.5), 1.0));
  } else if (form == 2) {
    col = uIrisDark * 0.2 + 0.004;
  } else {
    // Iris seen through the cornea: refract towards a recessed plane.
    float r0 = length(vUv);
    vec3 rr = refract(-vt, vec3(0.0, 0.0, 1.0), 1.0 / 1.376);
    float depth = iris * 0.28 * smoothstep(iris * 1.05, iris * 0.6, r0);
    vec2 q = vUv + rr.xy / max(-rr.z, 0.25) * depth;
    vec3 ic = xIris(q, iris, kind, size);
    float limb = smoothstep(iris * 0.99, iris * 1.06, r0);
    vec3 sc = mix(uIrisDark * 0.5, uSclera, smoothstep(iris * 1.02, iris * 1.35, r0));
    col = mix(ic, sc, limb);
  }
  diffuseColor.rgb = col * mix(0.2, 1.0, smoothstep(0.1, 0.75, xField.x));
}
`

function eyeMaterial(look, uniforms) {
  const m = new MeshPhysicalMaterial({ roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035, ior: 1.376, specularIntensity: 0.4 })
  m.name = 'creature.eye'
  const u = { uIris: { value: new Color(...look.iris) }, uIrisDark: { value: new Color(...look.irisDark) }, uSclera: { value: new Color(...look.sclera) }, uTime: uniforms.time, uBlink: uniforms.blink }
  m.userData.uniforms = u
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    sh.defines = { ...sh.defines, USE_UV: '' }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + EYE_VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nxEye = chainT; xField = field;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + EYE_FRAG_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + EYE_FRAG_COLOR)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= mix(0.15, 1.0, xField.x);')
  }
  m.customProgramCacheKey = () => 'creature-eye'
  return m
}

/**
 * Four materials for WebGLRenderer, one per draw group (see DRAWS in stock.js).
 * @param {object} look  from resolveLook(plan, painted)
 * @param {object} uniforms  shared { time, glow, blink, flush, breath, glowDriven } uniform objects
 */
export function glslMaterials(look, uniforms) {
  const b = look.body, h = look.hard, g = look.glass
  const body = extend(thinFilm(new MeshPhysicalMaterial({
    roughness: b.roughness, metalness: 0, sheen: b.sheen, sheenColor: new Color(...look.sheenColor), sheenRoughness: 0.55,
    clearcoat: look.wet > 0 ? 1 : 0, clearcoatRoughness: 0.08, iridescence: b.iridescence, iridescenceIOR: 1.5, specularIntensity: 0.55,
    // Glassy gel is blended, not transmitted: the organs inside show through and the draw call budget holds.
    ...(g ? { transparent: true } : {})
  }), 300, 600), look, uniforms, 'body')
  const hard = extend(thinFilm(new MeshPhysicalMaterial({
    roughness: h.roughness, metalness: 0, clearcoat: h.clearcoat, clearcoatRoughness: 0.2, iridescence: h.iridescence, iridescenceIOR: 1.6, specularIntensity: 0.6
  }), 320, 640), look, uniforms, 'hard')
  const clear = extend(new MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.15, specularIntensity: 0.5 }), look, uniforms, 'clear')
  const eye = eyeMaterial(look, uniforms)
  body.name = 'creature.body'; hard.name = 'creature.hard'; clear.name = 'creature.clear'
  return [body, hard, clear, eye]
}
