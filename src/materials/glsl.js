// Materials for WebGLRenderer: MeshPhysicalMaterial extended through onBeforeCompile.
// Patterns are sharpened per pixel, micro-relief is grown in bind space so it sticks to
// the skin as it moves, thin flesh and membranes glow when lit from behind, glow pulses,
// and eyes are seen through a refracting cornea.
//
// The iris model (fibres, collarette, limbal ring, refraction to a recessed iris) follows
// the eye shader of threejs-procedural-animals by Majid Manzarpour (MIT).

import { MeshPhysicalMaterial, DoubleSide, Color } from 'three'
import { DETAIL_KINDS, thinFilm } from './look.js'
import { detailTexture, detailRepeat } from './detail.js'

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
attribute float pattern;
attribute float patternGlow;
attribute vec4 surface;
attribute vec4 field;
attribute vec4 chainT;
varying vec3 xGround; varying vec3 xMark; varying float xPattern; varying float xPatGlow;
varying vec4 xSurface; varying vec4 xField; varying vec4 xChain; varying vec3 xBind; varying vec3 xBindN;
varying vec3 xToViewX; varying vec3 xToViewY; varying vec3 xToViewZ;
`
const VERT_MAIN = /* glsl */`
xGround = groundColor; xMark = patternColor; xPattern = pattern; xPatGlow = patternGlow;
xSurface = surface; xField = field; xChain = chainT; xBind = position; xBindN = normal;
#ifdef USE_SKINNING
  mat3 xBindToView = normalMatrix * mat3(skinMatrix);
#else
  mat3 xBindToView = normalMatrix;
#endif
xToViewX = xBindToView[0]; xToViewY = xBindToView[1]; xToViewZ = xBindToView[2];
`

const FRAG_PARS = /* glsl */`
uniform float uTime, uGlow, uGlowDriven, uGlowMode, uGlowSpeed, uGlowStrength, uFlush;
uniform float uDetailScale, uDetailDepth, uTransl, uWrap;
uniform vec3 uGlowColor, uScatter;
varying vec3 xGround; varying vec3 xMark; varying float xPattern; varying float xPatGlow;
varying vec4 xSurface; varying vec4 xField; varying vec4 xChain; varying vec3 xBind; varying vec3 xBindN;
varying vec3 xToViewX; varying vec3 xToViewY; varying vec3 xToViewZ;
float xHeight = 1.0, xThin = 0.0;
#ifdef DETAIL_TEX
uniform sampler2D uDetailMap;
uniform float uDetailRepeat;
#endif
${NOISE}
`

// Light through thin flesh and membranes, and a little wrapped diffuse for soft skin.
const DIRECT = /* glsl */`
void RE_Direct_Xeno(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float ndl = dot(geometryNormal, directLight.direction);
  float wrap = max(0.0, (ndl + uWrap) / (1.0 + uWrap) - max(ndl, 0.0));
  vec3 lt = normalize(directLight.direction + geometryNormal * 0.35);
  float back = pow(saturate(dot(geometryViewDir, -lt)), 3.0) * 1.6 + saturate(-ndl) * 0.25;
  reflectedLight.directDiffuse += directLight.color * (wrap * 0.6 * BRDF_Lambert(material.diffuseContribution) + back * xThin * uTransl * uScatter);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Xeno
`

const FRAG_COLOR = /* glsl */`
{
  // Pattern: sharpen the interpolated field per pixel, with a little organic wander at the edge.
  float wob = (xn3(xBind * 38.0) - 0.5) * 0.08 + (xn3(xBind * 97.0) - 0.5) * 0.035;
  float f = xPattern + wob * xSurface.w;
  float w = max(fwidth(f) * 0.9, 0.004);
  float k = xSurface.w * (1.0 - smoothstep(-w, w, f));
  diffuseColor.rgb = mix(xGround, xMark, k);
#ifdef DETAIL_TEX
  // Micro-relief from a tiling detail map, projected three ways in bind space so it moves with the skin.
  float amt = uDetailDepth * xSurface.z;
  if (amt > 0.002) {
    vec3 nb = normalize(xBindN), p = xBind * uDetailRepeat;
    vec3 wt = pow(abs(nb), vec3(4.0)); wt /= wt.x + wt.y + wt.z;
    vec4 tx = texture2D(uDetailMap, p.zy), ty = texture2D(uDetailMap, p.xz + 0.37), tz = texture2D(uDetailMap, p.xy + 0.71);
    vec2 dx = tx.xy * 2.0 - 1.0, dy = ty.xy * 2.0 - 1.0, dz = tz.xy * 2.0 - 1.0;
    vec3 delta = wt.x * vec3(0.0, dx.y, dx.x) + wt.y * vec3(dy.x, 0.0, dy.y) + wt.z * vec3(dz.x, dz.y, 0.0);
    vec4 t = wt.x * tx + wt.y * ty + wt.z * tz;
    vec3 nt = normalize(nb + delta * amt * 1.2);
    xDetailN = normalize(mat3(xToViewX, xToViewY, xToViewZ) * nt);
    xHeight = mix(1.0, t.z, amt);
    diffuseColor.rgb *= mix(1.0, 0.4 + 0.6 * t.w, amt);
  }
#else
  // Micro-relief, grown in bind space. Fades out where it would be smaller than a pixel.
  vec3 q = xBind * uDetailScale;
  float fade = 1.0 - smoothstep(0.25, 0.7, length(fwidth(q)));
  float amt = uDetailDepth * xSurface.z * fade;
  if (amt > 0.002) {
    float e = 0.08;
    float h0 = xrelief(q, DETAIL_KIND);
    vec3 g = vec3(xrelief(q + vec3(e, 0, 0), DETAIL_KIND), xrelief(q + vec3(0, e, 0), DETAIL_KIND), xrelief(q + vec3(0, 0, e), DETAIL_KIND)) - h0;
    g /= e;
    vec3 nb = normalize(xBindN);
    vec3 nt = normalize(nb - (g - nb * dot(g, nb)) * amt * 0.22);
    xDetailN = normalize(mat3(xToViewX, xToViewY, xToViewZ) * nt);
    xHeight = mix(1.0, h0, amt);
    diffuseColor.rgb *= mix(1.0, 0.55 + 0.45 * h0, amt * 0.9);
  }
#endif
  xThin = 1.0 - smoothstep(0.05, 0.6, xField.z);
  // Flush: blood rising into thin skin when the pose asks for it (threat, effort).
  diffuseColor.rgb = mix(diffuseColor.rgb, uScatter * 0.7, uFlush * xThin * 0.4);
}
`

const FRAG_ROUGH = /* glsl */`
roughnessFactor = clamp(xSurface.x * (0.88 + 0.24 * xn3(xBind * 23.0)) + (1.0 - xHeight) * 0.18, 0.03, 1.0);
`

const FRAG_NORMAL = /* glsl */`
if (xHasDetail) {
  #ifdef DOUBLE_SIDED
    normal = xDetailN * faceDirection;
  #else
    normal = xDetailN;
  #endif
}
`

const FRAG_EMISSIVE = /* glsl */`
{
  float lvl = 1.0;
  if (uGlowMode > 1.5) lvl = 0.5 + 0.5 * sin(uTime * uGlowSpeed * 6.2832 - xChain.x * 9.0);
  else if (uGlowMode > 0.5) lvl = 0.62 + 0.38 * sin(uTime * uGlowSpeed * 6.2832 + xBind.y * 2.0);
  lvl = mix(lvl, 0.25 + 0.75 * uGlow, uGlowDriven);
  float w = max(fwidth(xPattern) * 0.9, 0.004);
  float mk = 1.0 - smoothstep(-w, w, xPattern);
  totalEmissiveRadiance += uGlowColor * uGlowStrength * lvl * (xSurface.y + xPatGlow * mk);
}
`

// Occlusion is already in the albedo; creases also must not mirror the sky.
const FRAG_AO = /* glsl */`
reflectedLight.indirectSpecular *= mix(0.12, 1.0, smoothstep(0.15, 0.85, xField.x)) * mix(0.6, 1.0, xHeight);
`

function common(look, uniforms, kind) {
  const u = {
    uTime: uniforms.time, uGlow: uniforms.glow, uFlush: uniforms.flush ?? { value: 0 }, uGlowDriven: uniforms.glowDriven ?? { value: 0 },
    uGlowMode: { value: { steady: 0, pulse: 1, wave: 2 }[look.glow.mode] ?? 1 }, uGlowSpeed: { value: look.glow.speed }, uGlowStrength: { value: look.glow.strength },
    uGlowColor: { value: new Color(...look.glow.color) }, uScatter: { value: new Color(...look.scatter) },
    uDetailScale: { value: kind === 'hard' ? look.body.detailScale * 1.8 : look.body.detailScale },
    uDetailDepth: { value: kind === 'hard' ? 0.25 : kind === 'clear' ? 0.2 : look.body.detailStrength },
    uTransl: { value: kind === 'clear' ? 1.6 : kind === 'hard' ? look.body.translucency * 0.3 : look.body.translucency },
    uWrap: { value: kind === 'hard' ? 0.05 : look.body.covering === 'fur' ? 0.45 : 0.25 }
  }
  const detail = kind === 'hard' ? DETAIL_KINDS.pores : kind === 'clear' ? DETAIL_KINDS.pores : DETAIL_KINDS[look.body.detail] ?? 0
  const map = kind === 'body' ? detailTexture(look.body.detail) : null
  if (map) { u.uDetailMap = { value: map }; u.uDetailRepeat = { value: detailRepeat(look, look.body.detail) } }
  return { u, detail, map }
}

function extend(mat, look, uniforms, kind) {
  const { u, detail, map } = common(look, uniforms, kind)
  mat.userData.uniforms = u
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    sh.defines = { ...sh.defines, DETAIL_KIND: detail, ...(map ? { DETAIL_TEX: '' } : {}) }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n' + VERT_MAIN)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + '\nvec3 xDetailN = vec3(0.0);\n')
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + DIRECT)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nbool xHasDetail = dot(xDetailN, xDetailN) > 0.5;\n' + FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMISSIVE)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + FRAG_AO)
  }
  mat.customProgramCacheKey = () => 'xeno-' + kind + '-' + detail + (map ? '-tex' : '')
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
  diffuseColor.rgb = col * mix(0.25, 1.0, xField.x);
}
`

function eyeMaterial(look, uniforms) {
  const m = new MeshPhysicalMaterial({ roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035, ior: 1.376, specularIntensity: 0.4 })
  m.name = 'xeno.eye'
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
  m.customProgramCacheKey = () => 'xeno-eye'
  return m
}

/**
 * Four materials for WebGLRenderer, one per draw group (see DRAWS in stock.js).
 * @param {object} look  from resolveLook(plan, painted)
 * @param {object} uniforms  shared { time, glow, blink, flush, breath, glowDriven } uniform objects
 */
export function glslMaterials(look, uniforms) {
  const b = look.body, h = look.hard
  const body = extend(thinFilm(new MeshPhysicalMaterial({
    roughness: b.roughness, metalness: 0, sheen: b.sheen, sheenColor: new Color(...look.sheenColor), sheenRoughness: 0.55,
    clearcoat: b.clearcoat, clearcoatRoughness: 0.25, iridescence: b.iridescence, iridescenceIOR: 1.5, specularIntensity: 0.6
  }), 180, 520), look, uniforms, 'body')
  const hard = extend(thinFilm(new MeshPhysicalMaterial({
    roughness: h.roughness, metalness: 0, clearcoat: h.clearcoat, clearcoatRoughness: 0.18, iridescence: h.iridescence, iridescenceIOR: 1.6, specularIntensity: 0.7
  }), 220, 600), look, uniforms, 'hard')
  const clear = extend(new MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, side: DoubleSide, clearcoat: 0.3, clearcoatRoughness: 0.3, specularIntensity: 0.5 }), look, uniforms, 'clear')
  const eye = eyeMaterial(look, uniforms)
  body.name = 'xeno.body'; hard.name = 'xeno.hard'; clear.name = 'xeno.clear'
  return [body, hard, clear, eye]
}
