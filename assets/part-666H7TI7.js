import{d as be}from"./part-X2B4IN3C.js";import{b as q}from"./part-YA6GOCIY.js";import{$a as he,Aa as ae,Ba as oe,Ca as se,Ga as ne,Ha as le,Ja as ce,Pa as I,Qa as M,ab as ue,bb as de,cb as fe,db as pe,eb as me,f as F,fb as xe,gb as ve,hb as ge,ia as Y,ib as ye,ja as w,jb as we,kb as N,qa as C,ra as Z,sa as J,ta as D,va as ee,wa as te,xa as re,za as ie}from"./part-RSOR4GD7.js";import{c as Q}from"./part-LPTWOGX6.js";import"./part-644I77V7.js";import"./part-MFX5TJEN.js";import{g as H,h as K}from"./part-34C6LWIF.js";import{d as X}from"./part-HNNGWA5W.js";import{b as $}from"./part-S62UVP33.js";import"./part-RPWZ3MDW.js";import"./part-FHELC66L.js";import"./part-XL67AKGS.js";import{B as U,v as V,x as W}from"./part-UGE2NOY3.js";import"./part-AJJ3ULMT.js";function Re(...i){let t=X(...i);return self.__studioKeep?.(t),t}var _e=[{name:"body",slots:["flesh","strand"]},{name:"hard",slots:["hard"]},{name:"clear",slots:["membrane","gel"]},{name:"eye",slots:["eye"]}];function L(i){let t=new I({vertexColors:!0,roughness:i.body.roughness,metalness:0}),e=new M({vertexColors:!0,roughness:i.hard.roughness,metalness:0,clearcoat:i.hard.clearcoat,clearcoatRoughness:.3}),r=new I({vertexColors:!0,roughness:.45,metalness:0,side:F,transparent:!1}),a=new M({vertexColors:!0,roughness:.05,metalness:0,clearcoat:1,clearcoatRoughness:.02});return t.name="creature.body",e.name="creature.hard",r.name="creature.clear",a.name="creature.eye",[t,e,r,a]}var Se=`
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
`,Ee=`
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
`,Te=`
attribute vec3 groundColor;
attribute vec3 patternColor;
attribute vec4 surface;
attribute vec4 field;
attribute vec4 chart;
attribute vec4 relief;
attribute vec4 xtra;
varying vec3 xGround; varying vec3 xMark; varying vec4 xSurface; varying vec4 xField;
varying vec4 xChart; varying vec4 xRelief; varying vec4 xXtra; varying vec3 xBind; varying vec3 xBindN;
`,ze=`
xGround = groundColor; xMark = patternColor; xSurface = surface; xField = field;
xChart = chart; xRelief = relief; xXtra = xtra; xBind = position; xBindN = normal;
`,Fe=`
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
${Se}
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
`,Ce=`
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
`,Ie=`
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
`,qe=`
roughnessFactor = clamp(xSurface.x + xRough, 0.03, 1.0);
roughnessFactor = mix(roughnessFactor, 0.12, xWet * 0.6);
roughnessFactor = min(1.0, pow(pow(roughnessFactor, 4.0) + xVar, 0.25));
`,Ne=`
normal = normalize(normal + xDN);
`,Le=`
#if defined( USE_IRIDESCENCE ) && defined( DORSAL_FILM )
  material.iridescence *= mix(0.15, 1.0, smoothstep(-0.1, 0.6, normalize(xBindN).y));
#endif
`,Ge=`
#if defined( USE_CLEARCOAT ) && defined( WET_COAT )
  material.clearcoat = clamp(uWetMax * 0.5 * smoothstep(0.3, 1.0, xWet), 0.0, 1.0);
  material.clearcoatRoughness = clamp(0.12 + xFine * 0.15, 0.045, 1.0);
#endif
`,Pe=`
#if defined( USE_CLEARCOAT ) && defined( WET_COAT )
  clearcoatNormal = normal;
#endif
`,Oe=`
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
`,je=`
reflectedLight.indirectDiffuse *= xAO;
reflectedLight.indirectSpecular *= xAO;
`,G=i=>new w(i===0?1:0,i===1?1:0,i===2?1:0);function Ve(i,t,e){let r=(e==="hard"?i.hardReliefs??[]:i.reliefs).map(h=>({...h,tex:xe(h.map)})).filter(h=>h.tex),a=h=>r[h]??r[0],o={uTime:t.time,uGlow:t.glow,uFlush:t.flush??{value:0},uGlowDriven:t.glowDriven??{value:0},uGlowMode:{value:{steady:0,pulse:1,wave:2}[i.glow.mode]??1},uGlowSpeed:{value:i.glow.speed},uGlowStrength:{value:i.glow.strength},uGlowColor:{value:new D(...i.glow.color)},uScatter:{value:new D(...i.scatter)},uTransl:{value:e==="clear"?1.6:e==="hard"?i.body.translucency*.3:i.body.translucency},uWrap:{value:e==="hard"?.05:i.covering==="fur"?.45:.25},uWetMax:{value:i.wet},uHardDetail:{value:i.body.detailScale*1.8},uHardRepeat:{value:1},uRepeat:{value:new w(...[0,1,2].map(h=>a(h)?.repeat??1))},uDepth:{value:new w(...[0,1,2].map(h=>r[h]?.depth??0))},uMapSize:{value:new w(...[0,1,2].map(h=>a(h)?.tex.size??256))},uMask0:{value:G(r[0]?.mask??0)},uMask1:{value:G(r[1]?.mask??1)},uMask2:{value:G(r[2]?.mask??2)},uBreak:{value:new w(i.patternMap.repeat,i.patternMap.amount,i.patternMap.softness)}};r.forEach((h,m)=>{o["uRelN"+m]={value:h.tex.normal},o["uRelE"+m]={value:h.tex.extra}});let s=e==="hard"?null:ve();s&&(o.uBreakMap={value:s});let n=e==="hard"&&!r.length?ye.pores:0;e==="hard"&&r.length&&(o.uHardRepeat={value:1/Math.max(1e-4,r[0].tile??.1)});let d=e==="body"&&i.glass;return{u:o,defines:{RELIEFS:r.length,DETAIL_KIND:n,...s?{BREAKUP:""}:{},...e==="hard"?{}:{WET_COAT:""},...d?{GLASS:""}:{},...e==="hard"&&r.length?{HARD_TRI:""}:{},...e==="body"&&i.dorsalFilm?{DORSAL_FILM:""}:{}},key:`${e}-${r.length}-${n}-${s?1:0}-${d?1:0}-${i.dorsalFilm?1:0}`}}function P(i,t,e,r){let{u:a,defines:o,key:s}=Ve(t,e,r);return i.userData.uniforms=a,i.onBeforeCompile=n=>{Object.assign(n.uniforms,a),n.defines={...n.defines,...o},n.vertexShader=n.vertexShader.replace("#include <common>",`#include <common>
`+Te).replace("#include <begin_vertex>",`#include <begin_vertex>
`+ze),n.fragmentShader=n.fragmentShader.replace("#include <common>",`#include <common>
`+Fe).replace("#include <lights_physical_pars_fragment>",`#include <lights_physical_pars_fragment>
`+Ce).replace("#include <color_fragment>",`#include <color_fragment>
`+Ie).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
`+qe).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
`+Ne).replace("#include <lights_physical_fragment>",`#include <lights_physical_fragment>
`+Ge+Le).replace("#include <clearcoat_normal_fragment_begin>",`#include <clearcoat_normal_fragment_begin>
`+Pe).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
`+Oe).replace("#include <aomap_fragment>",`#include <aomap_fragment>
`+je)},i.customProgramCacheKey=()=>"creature-"+s,i}var We=`
attribute vec4 chainT;
attribute vec4 field;
varying vec4 xEye; varying vec4 xField;
`,Ue=`
uniform vec3 uIris, uIrisDark, uSclera;
uniform float uTime, uBlink;
varying vec4 xEye; varying vec4 xField;
${Se}
${Ee}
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
`,He=`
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
`;function Ke(i,t){let e=new M({roughness:.32,metalness:0,clearcoat:1,clearcoatRoughness:.035,ior:1.376,specularIntensity:.4});e.name="creature.eye";let r={uIris:{value:new D(...i.iris)},uIrisDark:{value:new D(...i.irisDark)},uSclera:{value:new D(...i.sclera)},uTime:t.time,uBlink:t.blink};return e.userData.uniforms=r,e.onBeforeCompile=a=>{Object.assign(a.uniforms,r),a.defines={...a.defines,USE_UV:""},a.vertexShader=a.vertexShader.replace("#include <common>",`#include <common>
`+We).replace("#include <begin_vertex>",`#include <begin_vertex>
xEye = chainT; xField = field;`),a.fragmentShader=a.fragmentShader.replace("#include <common>",`#include <common>
`+Ue).replace("#include <color_fragment>",`#include <color_fragment>
`+He).replace("#include <lights_physical_fragment>",`#include <lights_physical_fragment>
material.clearcoat *= mix(0.15, 1.0, xField.x);`)},e.customProgramCacheKey=()=>"creature-eye",e}function ke(i,t){let e=i.body,r=i.hard,a=i.glass,o=P(N(new M({roughness:e.roughness,metalness:0,sheen:e.sheen,sheenColor:new D(...i.sheenColor),sheenRoughness:.55,clearcoat:i.wet>0?1:0,clearcoatRoughness:.08,iridescence:e.iridescence,iridescenceIOR:1.5,specularIntensity:.55,...a?{transparent:!0}:{}}),300,600),i,t,"body"),s=P(N(new M({roughness:r.roughness,metalness:0,clearcoat:r.clearcoat,clearcoatRoughness:.2,iridescence:r.iridescence,iridescenceIOR:1.6,specularIntensity:.6}),320,640),i,t,"hard"),n=P(new M({roughness:.42,metalness:0,side:F,clearcoat:1,clearcoatRoughness:.15,specularIntensity:.5}),i,t,"clear"),d=Ke(i,t);return o.name="creature.body",s.name="creature.hard",n.name="creature.clear",[o,s,n,d]}function Ae(i,{destination:t=i.destination,takes:e=3,refDistance:r=2,rolloff:a=1}={}){let o=new WeakMap,s=new Map,n=0,d=u=>o.get(u)??o.set(u,be(u)).get(u),h=(u,l,p)=>{let f=`${d(u).id??(d(u).id=++n)}/${l}/${p}`;if(!s.has(f)){let R=d(u).renderCall(l,{sampleRate:i.sampleRate,variant:p}),_=i.createBuffer(1,R.length,i.sampleRate);_.copyToChannel(R,0),s.set(f,_)}return s.get(f)},m=new Map;return{play(u,l="call",{position:p=[0,0,0],gain:f=1,take:R,rate:_=1}={}){let y=`${d(u).id??0}/${l}`,S=R??((m.get(y)??-1)+1)%e;m.set(y,S);let k=i.createBufferSource(),E=i.createGain(),A=i.createPanner();k.buffer=h(u,l,S),k.playbackRate.value=_,E.gain.value=f,Object.assign(A,{panningModel:"HRTF",distanceModel:"inverse",refDistance:r*Math.max(1,u.size/2),rolloffFactor:a});let[z,T,B]=Array.isArray(p)?p:[p.x,p.y,p.z];return A.positionX?(A.positionX.value=z,A.positionY.value=T,A.positionZ.value=B):A.setPosition(z,T,B),k.connect(E).connect(A).connect(t),k.start(),{stop:()=>k.stop(),ended:new Promise(c=>{k.onended=c})}},listen(u,{gain:l=1}={}){return u.on("voice",p=>this.play(u.plan,p.kind,{position:p.position,gain:l*(p.intensity??1)}))},warm(u,l=["call","threat","hurt","chirp"]){for(let p of l)h(u,p,0)}}}var{paint:$e,bakeColor:Be}=Q,Xe=new w,Qe=new w,O=i=>i==null||Array.isArray(i)?i:[i.x,i.y,i.z];function Me(i,t="game"){let e=Re(i,t),r=$e(i,e),a=new ae,o=e.count,s=/slick|gel/.test(r.material?.covering??"")?.7:0,n=r.pattern??new Float32Array(o).fill(1),d=r.patternGlow??new Float32Array(o),h=new Float32Array(o*4),m=pe(i,e,r.surface,n,d);for(let c=0;c<o;c++)h[c*4]=n[c],h[c*4+1]=d[c],h[c*4+2]=e.info[c*4+2],h[c*4+3]=m[c];let u=e.chart&&e.chart.some(c=>c!==0)?e.chart:null,l=e.index,p=fe(r,e,s).slice(),f={position:[e.position,3],normal:[e.normal,3],uv:[e.uv,2],skinIndex:[Uint16Array.from(e.skinIndex),4],skinWeight:[e.skinWeight,4],field:[e.field,4],chainT:[e.chainT,4],groundColor:[r.color,3],color:[r.pattern&&Be?Be(r):r.color,3],patternColor:[r.patternColor??r.color,3],surface:[r.surface,4],relief:[p,4],xtra:[h,4]},R=!!u;if(u){u=u.slice();let c=e.chartFlow;if(c)for(let x=0;x<o;x++)u[x*4+1]*=c.length===o*2?c[x*2]:c[x],u[x*4+3]*=c.length===o*2?c[x*2+1]:c[x]}else{u=ue(i,e);let c=he(i).map(v=>v.K),x=Object.keys(f),g=de(u,(v,b)=>e.part[v]>=0?0:c[e.info[v*4+(b?1:0)]|0],e.index,x.map(v=>({array:f[v][0],size:f[v][1]})),o);g.count!==o&&(x.forEach((v,b)=>{f[v][0]=g.arrays[b].array}),u=g.chart,l=g.index,o=g.count)}let _=r.hardRelief??r.material?.hardRelief;_&&o===e.count&&me(i,e,u,f.relief[0],ge(_.map)*_.size),f.chart=[u,4];let y=["groundColor","patternColor","surface","field","chart","relief","xtra"],S=y.reduce((c,x)=>c+f[x][1],0),k=new Float32Array(o*S),E=0,A=new oe(k,S);for(let c of y){let[x,g]=f[c];for(let v=0;v<o;v++)for(let b=0;b<g;b++)k[v*S+E+b]=x[v*g+b];a.setAttribute(c,new se(A,g,E)),E+=g}for(let c in f)y.includes(c)||a.setAttribute(c,new ee(f[c][0],f[c][1]));let z=new Map(e.groups.map(c=>[c.slot,l.subarray(c.start,c.start+c.count)])),T=new(o>65535?Uint32Array:Uint16Array)(l.length),B=0;return _e.forEach((c,x)=>{let g=B;for(let v of c.slots){let b=z.get($[v]);b&&(T.set(b,B),B+=b.length)}B>g&&a.addGroup(g,B-g,x)}),a.setIndex(o>65535?new re(T,1):new te(T,1)),a.userData={triangles:e.triangles,stats:e.stats,quality:t,charts:R?"mesh":"chainT",painted:{material:r.material,palette:r.palette,covering:r.covering,reliefs:r.reliefs,hardRelief:_,patternMap:r.patternMap}},a}function De(i,t){let e=new Float32Array(i.joints.length),r=t.attributes.position.array,a=t.attributes.skinIndex.array,o=t.attributes.skinWeight.array;for(let s=0;s<r.length/3;s++)for(let n=0;n<4;n++){if(o[s*4+n]<=0)continue;let d=a[s*4+n],h=i.joints[d].pos,m=Math.hypot(r[s*3]-h[0],r[s*3+1]-h[1],r[s*3+2]-h[2]);m>e[d]&&(e[d]=m)}return e}var j=class extends J{constructor(t,e={}){super(),this.isCreature=!0,this.name=t.name??t.clade,this.genome=t,this.options=e,this.plan=K(t),this.env={ground:e.ground,water:e.water},this.motion=new q(this.plan,this.env),this.uniforms={time:{value:0},glow:{value:0},glowDriven:{value:0},blink:{value:0},flush:{value:0},breath:{value:0}},this.quality=e.quality??"game",this.materialKind=null,this._makeSkeleton();let r=Me(this.plan,this.quality);this.look=we(this.plan,r.userData.painted),this.mesh=new ne(r,L(this.look)),this.mesh.name=this.name+".mesh",this.mesh.castShadow=this.mesh.receiveShadow=e.shadows??!0;for(let o of this.rootBones)this.mesh.add(o);this.mesh.bind(this.skeleton,new C),this.mesh.boundingSphere=new ie,this.add(this.mesh),this.reach=r.userData.reach=De(this.plan,r),this.sockets=new Map,this.hitVolumes=this._makeHitVolumes();let a=e.material??"auto";a==="auto"?(this.setMaterial(e.renderer?.isWebGPURenderer?"tsl":"glsl"),this._auto=!0):this.setMaterial(a),this.mesh.onBeforeRender=(o,s,n)=>this._beforeRender(o,n),this.lod=null,this._levels=new Map([[this.quality,r]]),this._root=new w,this._rootQ=new Y,this.update(0)}_makeSkeleton(){let{joints:t}=this.plan,e=[],r=[];for(let a of t){let o=new le;o.name=a.name;let s=a.parent>=0?t[a.parent].pos:[0,0,0];o.position.set(a.pos[0]-s[0],a.pos[1]-s[1],a.pos[2]-s[2]),e.push(o),r.push(new C().makeTranslation(-a.pos[0],-a.pos[1],-a.pos[2]))}this.rootBones=[];for(let a of t)a.parent>=0?e[a.parent].add(e[a.id]):this.rootBones.push(e[a.id]);this.bones=e,this.skeleton=new ce(e,r)}_makeHitVolumes(){let t=[];for(let e of this.plan.chains)if(e.build!=="bones")for(let r=0;r+1<e.joints.length;r++){let a=(e.jt[r]+e.jt[r+1])/2;t.push({chain:e.name,role:e.role,joint:e.joints[r],end:e.joints[r+1],rest:e.radiusAt(a)*Math.max(e.widthAt(a),e.heightAt(a)),radius:0,a:new w,b:new w})}return t}setMaterial(t){if(t===this.materialKind)return Promise.resolve();this.materialKind=t;let e=r=>{if(this.materialKind!==t){r.forEach(a=>a.dispose());return}this._swap(r)};return typeof t=="function"?Promise.resolve(e(t(this.look,this.uniforms,this.plan))):t==="stock"?Promise.resolve(e(L(this.look))):t==="glsl"?Promise.resolve(e(ke(this.look,this.uniforms,this.plan))):t==="tsl"?import("./part-O2AALRPR.js").then(r=>e(r.tslMaterials(this.look,this.uniforms,this.plan))):Promise.reject(new RangeError(`Unknown material "${t}"`))}_swap(t){let e=this.mesh.material;this.mesh.material=t;for(let r of[].concat(e))t.includes(r)||r.dispose()}_beforeRender(t,e){if(this._auto){this._auto=!1;let r=t.isWebGPURenderer?"tsl":"glsl";this.materialKind!==r&&this.setMaterial(r)}this.lod&&e?.isPerspectiveCamera&&this._pickLevel(e)}setLod(t=!0){return this.lod=t===!0?{hero:.55,game:.16,herd:.045}:t||null,this}_pickLevel(t){let e=this.mesh.boundingSphere,r=Xe.copy(e.center).applyMatrix4(this.mesh.matrixWorld),a=Math.max(.001,r.distanceTo(t.getWorldPosition(Qe))),o=this.mesh.matrixWorld.getMaxScaleOnAxis(),s=e.radius*o*2/(2*a*Math.tan(t.fov*Math.PI/360)/t.zoom),n=["hero","game","herd","far"],d=n.indexOf(this.quality),h="far";for(let m of n)if(this.lod[m]!==void 0&&s>=this.lod[m]*(n.indexOf(m)<d?1.15:.87)){h=m;break}h!==this.quality&&this.setQuality(h)}setVoice(t){if(this._unvoice?.(),this._unvoice=null,!t)return null;let e=t.listen?t:Ae(t.context??t);return this._unvoice=e.listen(this.motion),this.voicePlayer=e,e}update(t,e){(!this.position.equals(this._root)||!this.quaternion.equals(this._rootQ))&&this.teleport(this.position,this.quaternion);let r=this.motion,a=r.pose;if(e){let d={...e};d.velocity&&(d.velocity=O(d.velocity)),"lookAt"in d&&(d.lookAt=O(d.lookAt)),r.update(t,d)}else r.update(t);let o=a.root.pos,s=a.root.q;this.position.set(o[0],o[1],o[2]),this.quaternion.set(s[0],s[1],s[2],s[3]),this._root.copy(this.position),this._rootQ.copy(this.quaternion),this.syncPose();let n=this.uniforms;return n.time.value=r.time,n.glow.value=a.glow,a.glow>0&&(n.glowDriven.value=1),n.blink.value=a.blink,n.flush.value=a.flush,n.breath.value=a.breath,this}teleport(t,e=this.quaternion){let r=O(t),a=new w(0,0,1).applyQuaternion(e),o=this.motion;this.motion=new q(this.plan,{...this.env,pos:r,heading:Math.atan2(a.x,a.z)}),this.motion.listeners=o.listeners,Object.assign(this.motion.input,o.input);let s=this.motion.pose.root.pos,n=this.motion.pose.root.q;return this.position.set(s[0],s[1],s[2]),this.quaternion.set(n[0],n[1],n[2],n[3]),this._root.copy(this.position),this._rootQ.copy(this.quaternion),this}syncPose(){let t=this.motion.pose,{joints:e}=this.plan,r=this.bones;for(let l=0;l<e.length;l++){let p=r[l],f=e[l].parent,R=f>=0&&t.s[f]||1,_=t.s[l]||1,y=l*3,S=l*4;p.position.set((t.offset[y]+t.p[y])/R,(t.offset[y+1]+t.p[y+1])/R,(t.offset[y+2]+t.p[y+2])/R),p.quaternion.set(t.q[S],t.q[S+1],t.q[S+2],t.q[S+3]),p.scale.setScalar(_/R)}let a=V(t.root.q),o=t.root.pos,s=this._local??=new Float32Array(e.length*3),n=0,d=0,h=0,m=0;for(let l=0;l<e.length;l++){let p=t.worldP(l),f=W(a,[p[0]-o[0],p[1]-o[1],p[2]-o[2]]);s[l*3]=f[0],s[l*3+1]=f[1],s[l*3+2]=f[2],this.reach[l]>0&&(n+=f[0],d+=f[1],h+=f[2],m++)}m=Math.max(1,m),n/=m,d/=m,h/=m;let u=0;for(let l=0;l<e.length;l++)this.reach[l]>0&&(u=Math.max(u,Math.hypot(s[l*3]-n,s[l*3+1]-d,s[l*3+2]-h)+this.reach[l]*(t.s[l]||1)));this.mesh.boundingSphere.center.set(n,d,h),this.mesh.boundingSphere.radius=u;for(let l of this.hitVolumes)l.a.fromArray(s,l.joint*3),l.b.fromArray(s,l.end*3),l.radius=l.rest*(t.s[l.joint]||1)}worldHitVolumes(){return this.updateWorldMatrix(!0,!1),this.hitVolumes.map(t=>({chain:t.chain,role:t.role,joint:t.joint,radius:t.radius*this.matrixWorld.getMaxScaleOnAxis(),a:t.a.clone().applyMatrix4(this.matrixWorld),b:t.b.clone().applyMatrix4(this.matrixWorld)}))}play(t,e){return this.motion.play?Promise.resolve(this.motion.play(t,e)):Promise.resolve()}getSocket(t){if(this.sockets.has(t))return this.sockets.get(t);let e=this.plan.sockets[t];if(!e)return null;let r=new Z,a=this.plan.joints[e.joint].pos;r.name="socket."+t,r.position.set(e.pos[0]-a[0],e.pos[1]-a[1],e.pos[2]-a[2]);let o=U(e.dir,Math.abs(e.dir[1])>.9?[0,0,1]:[0,1,0]);return r.quaternion.set(o[0],o[1],o[2],o[3]),this.bones[e.joint].add(r),this.sockets.set(t,r),r}get socketNames(){return Object.keys(this.plan.sockets)}setQuality(t){if(t===this.quality)return this;let e=this.mesh.geometry,r=this._levels.get(t)??Me(this.plan,t);return this.mesh.geometry=r,r.userData.reach??=De(this.plan,r),this.reach=r.userData.reach,this.lod?this._levels.set(t,r):(e.dispose(),this._levels=new Map([[t,r]])),this.quality=t,this.syncPose(),this}get triangles(){return this.mesh.geometry.index.count/3}dispose(){this._unvoice?.();for(let t of new Set([this.mesh.geometry,...this._levels.values()]))t.dispose();for(let t of[].concat(this.mesh.material))t.dispose();this.skeleton.dispose(),this.removeFromParent()}};function bt(i={},t={}){return new j(H(i),t)}export{j as Creature,Me as buildGeometry,bt as createCreature};
