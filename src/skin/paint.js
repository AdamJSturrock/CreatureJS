// Per-vertex colour and surface from a plan and its mesh.
//
// Outputs (all per vertex, typed arrays):
//   color         linear rgb, the ground colour with shading baked in (occlusion, wear, dust)
//   pattern       signed field, below 0 inside a mark. Sharpen per pixel:
//                   k = mask * (1 - smoothstep(-w, w, pattern)), w from fwidth(pattern)
//                   albedo = mix(color, patternColor, k)
//   patternColor  linear rgb of the mark at that vertex, shaded like color
//   patternGlow   0..1, how strongly a mark emits (ember cracks, photophores), times palette glow
//   surface       [roughness, glow, detail strength, pattern mask]
//   relief        [mask0, mask1, mask2, wet]: fades each relief layer, and wetness (docs/SURFACE.md)
// plus reliefs (up to three { map, repeat, depth, mask }), hardRelief, patternMap ({ map, repeat, amount,
// softness }: add (breakup - 0.5) * amount to pattern before finding the edge, widen it by softness),
// palette, covering, layers and material hints.

import { clamp, lerp, smoothstep } from '../core/math.js'
import { hash } from '../core/rng.js'
import { SLOT } from '../body/sink.js'
import { CLADES } from '../genome/genome.js'
import { toLinear, toGamma, hex } from './color.js'
import { palette, SCHEMES } from './palette.js'
import { bodyCoords, refRadius } from './coords.js'
import { evalPatterns, layerSpec, PRIMARY, SECONDARY, PATTERNS, REGIONS } from './patterns.js'
import { covering, HARD } from './coverings.js'
import { oklch } from './color.js'
import { FEATURES } from './textures.js'
import { fbm3, noise3 } from './noise.js'
import { Rng } from '../core/rng.js'
import { pupilShape, eyeShade, PUPILS } from '../body/parts/eyes.js'

export { toLinear, hex }

/** The colours before palettes existed. Kept for code that reads them. */
export const BASE = { dorsal: 0x3f5a5c, flank: 0x7d8f7a, ventral: 0xd9cfb0, limb: 0x2f3f42, accent: 0xe8743b, inner: 0x8a2f3a, hard: 0x2b2522, hardTip: 0xd8c7a2, membrane: 0xc9755a, glow: 0x54f0d8, iris: 0xf0b429 }

/** Schemes whose marks are light organs when the pattern suits it. */
const GLOW_MARKS = { abyss: ['ocelli', 'speckle'], fungal: ['ocelli', 'speckle', 'veins'] }

/**
 * Choose the pattern layers for a plan. skin.pattern may be a kind, a layer spec, a list of up to two,
 * or 'none'. Without one, the palette's environment and a seed decide.
 */
export function chooseLayers(skin, pal, seed) {
  const given = skin.patterns ?? skin.pattern
  if (given === 'none' || given === null || (Array.isArray(given) && !given.length)) return []
  if (given !== undefined) return [given].flat().slice(0, 2).map((s, i) => layerSpec(s, seed, i))
  const r = new Rng(seed).fork('pattern'), list = pal.patterns.filter(p => PATTERNS[p])
  if (r.chance(0.08)) return []
  const roll = r.next(), first = list[roll < 0.45 ? 0 : roll < 0.75 ? 1 : Math.min(list.length - 1, 2 + r.int(0, 1))] ?? r.pick(PRIMARY)
  const out = [layerSpec({ kind: first, coverage: r.range(0.3, 0.7), size: r.range(0.85, 1.2) }, seed, 0)]
  if (r.chance(0.5)) {
    const pool = SECONDARY.filter(k => k !== first && !(first === 'bellyLine' && k === 'flankStripe'))
    const second = r.pick(pool)
    out.push(layerSpec({ kind: second, coverage: r.range(0.3, 0.7), color: second === 'bellyLine' ? 'mark2' : 'mark' }, seed, 1))
  }
  return out
}

/** Paint a mesh. opts may override skin fields (scheme, pattern, covering, ...). */
export function paint(plan, mesh, opts = {}) {
  const skin = { ...(plan.skin ?? {}), ...opts }, genome = plan.genome ?? {}
  if ('pattern' in opts && !('patterns' in opts)) delete skin.patterns
  const seed = hash(`${genome.seed ?? 1}:${plan.clade ?? ''}:skin`)
  const medium = skin.medium ?? CLADES.get(plan.clade)?.medium ?? 'land'
  // Animals nobody designed bring their way of life (home, covering, diet, defence, size): their colours are made by rule.
  const life = skin.life ?? skin.design ?? null
  const pal = palette({ scheme: life && !skin.keepScheme ? undefined : skin.scheme, life: life ? { ...life, covering: skin.covering ?? life.skin?.covering, strange: skin.strange ?? genome.strange ?? life.strange } : null, hueShift: skin.hueShift, planet: genome.planet ?? skin.planet, seed, medium, niche: skin.niche ?? genome.niche, roles: skin.palette, vary: skin.vary })
  // Coverings: one main, and for animals nobody designed up to three more placed by use (coverings.js layoutFor).
  const layout = skin.coverings ?? pal.layout ?? null, given = skin.covering ?? (pal.flags.sheen === 'iridescent' ? { base: 'slick', iridescence: 0.6 } : 'hide')
  const cover = covering(layout ? (typeof given === 'object' && given.base === layout.main ? given : layout.main) : given, plan)
  const zoneCovers = (layout?.zones ?? []).map(z => ({ zone: z.zone, c: covering(z.kind, plan) }))
  const layers = chooseLayers(skin, pal, seed)
  // A material can bring its own marking: gold in porcelain's cracks, glowing cracks in obsidian, light that runs in bands.
  if (cover.pattern && !layers.some(l => l.kind === cover.pattern.kind)) layers.unshift({ ...layerSpec(cover.pattern, seed, 3), glow: cover.pattern.glow ?? 0, strength: 1 })
  // Animals that show off or warn wear bold, clean marks; glowing animals carry their light in their marks.
  const purpose = pal.purpose ?? 'hide', CAMO = ['marbling', 'speckle', 'reticulated']
  const DISPLAY = ['bands', 'saddle', 'mask', 'ocelli', 'bellyLine', 'spots', 'tailRings', 'stripes', 'socks']
  if ((purpose === 'show' || purpose === 'warn' || purpose === 'mimic') && !cover.pattern && !layers.some(l => DISPLAY.includes(l.kind)))
    layers.splice(0, layers.length ? 1 : 0, layerSpec({ kind: new Rng(seed).fork('display').pick(pal.patterns), coverage: 0.5 }, seed, 0))
  if (purpose === 'glow') { if (!layers.length) layers.push(layerSpec({ kind: 'speckle', coverage: 0.35 }, seed, 0)); for (const l of layers) { l.glow = 0.85; l.color = 'glow'; l.coverage *= 0.6 } }
  layers.splice(2)
  // Huge animals (over 8 m) carry fine mottling, stains and scars, never large blotches (a layer may insist with keep: true).
  if ((plan.size ?? 1) > 8 && !pal.flags.show) for (let i = 0; i < layers.length; i++) {
    const l = layers[i]
    if (!l.keep && ['spots', 'rosettes', 'marbling', 'reticulated', 'stripes', 'saddle', 'bands', 'ocelli', 'tailRings'].includes(l.kind) && !l.glow)
      layers[i] = { ...layerSpec({ kind: 'speckle', coverage: 0.55, size: 0.8, color: l.color }, seed, i), strength: 0.35 }
  }
  // Young animals wear pale juvenile spots that fade as they grow; elders grizzle and their marks fade.
  const young = clamp(plan.allo?.young ?? 0), elder = clamp(plan.allo?.elder ?? 0)
  if (young > 0.15 && skin.juvenile !== false) {
    const spots = layerSpec({ kind: 'spots', color: 'mark2', coverage: 0.15 + 0.45 * young, size: 0.75 }, seed, 7)
    if (layers.length < 2) layers.push(spots); else layers[1] = spots
  }
  // Light organs stay small: a fraction of the marks glow, at a lower coverage.
  for (const l of layers) if (GLOW_MARKS[pal.scheme]?.includes(l.kind)) { l.glow = 0.6; l.color = 'glow'; l.coverage *= 0.5 }
  if (pal.flags.markGlow) for (const l of layers) if (l.kind === 'reticulated' || l.kind === 'veins') { l.glow = pal.flags.markGlow; l.invert = l.kind === 'reticulated' }
  // A loud mark colour (warning, ember) is for thin lines and warning displays only: other marks take the quiet second colour.
  for (const l of layers) if (pal.flags.bold && !pal.flags.show && pal.purpose !== 'glow' && pal.scheme !== 'warning' && !l.glow && l.color === 'mark') l.color = 'mark2'

  const n = mesh.count, slotOf = new Uint8Array(n).fill(SLOT.flesh)
  for (const g of mesh.groups) for (let i = g.start; i < g.start + g.count; i++) slotOf[mesh.index[i]] = g.slot
  const coords = bodyCoords(plan, mesh), ref = refRadius(plan)
  const flesh = new Uint8Array(n), membrane = new Uint8Array(n)
  for (let v = 0; v < n; v++) { flesh[v] = slotOf[v] === SLOT.flesh || slotOf[v] === SLOT.strand ? 1 : 0; membrane[v] = slotOf[v] === SLOT.membrane ? 1 : 0 }

  // Context the patterns need: eyes for masks, the trunk's extent for saddles.
  const eyes = plan.parts.filter(p => p.kind === 'eye' && p.at).map(p => ({ p: p.at, r: (p.radius ?? 0.02) * plan.unit }))
  const spineK = plan.chains.findIndex(c => c.role === 'spine'), T = coords.tables[spineK]
  const trunk = T ? [T.offset + T.sign * T.U[T.U.length >> 1], T.U[T.U.length - 1] * 0.5] : null
  // With two layers, a large region shape (belly line, saddle, socks, mask) is baked softly into the ground
  // colour and the other layer keeps the sharp channel, so overlapping marks never swap colour per vertex.
  const ri = layers.length === 2 ? layers.findIndex(l => REGIONS.includes(l.kind)) : -1
  const sharp = ri < 0 ? layers : layers.filter((_, i) => i !== ri), soft = ri < 0 ? null : layers[ri]
  const pat = evalPatterns(plan, mesh, coords, sharp, { eyes, trunk }, flesh)
  const under = soft ? evalPatterns(plan, mesh, coords, [soft], { eyes, trunk }, flesh) : null
  const veins = evalPatterns(plan, mesh, coords, [layerSpec({ kind: 'veins', coverage: 0.4, size: 0.8 }, seed, 5)], {}, membrane)
  let partVeins = false
  for (let v = 0; v < n && !partVeins; v++) if (membrane[v] && mesh.part[v] >= 0 && mesh.field[v * 4 + 1] > 0.05) partVeins = true

  // Work in display (gamma) space for mixing: steps look even, like a painter's.
  const G = {}
  for (const k in pal.linear) G[k] = pal.linear[k].map(toGamma)
  const markOf = sharp.map(l => G[l.color] ?? G.mark), underMark = soft ? G[soft.color] ?? G.mark : null
  const regionKind = plan.regions.map(regionOf)

  // Hard part roots, for collars, gums and cuticles; eyes for the dark rim round them.
  const roots = rootGrid(partRoots(plan, mesh, slotOf))
  // Limb joints, for darker flexor creases and worn calluses on knees and knuckles.
  const joints = limbJoints(plan)
  let hip = 0, legs = 0
  for (const f of plan.contacts) { const c = plan.chains[f.chain]; hip += c.point(0)[1]; legs++ }
  hip = legs ? hip / legs : (plan.bounds?.max?.[1] ?? 1) * 0.5
  const dustH = plan.grounded ? Math.max(0.02, hip * 0.22) : 0

  // Home and age leave marks: dust or mud by where it lives, scars and stains with years.
  const home = skin.home ?? genome.domain ?? medium, age = genome.age ?? 0.6
  const scars = scarList(plan, coords, seed, age, skin.niche ?? genome.niche)
  const mouth = plan.sockets?.mouth?.pos
  const WARM = mixed(G.inner, G.ventral, 0.55), MUD = mixed(G.dust, [0.16, 0.13, 0.1], 0.6)

  const color = new Float32Array(n * 3), patternColor = new Float32Array(n * 3), surface = new Float32Array(n * 4)
  const pattern = new Float32Array(n).fill(1), patternGlow = new Float32Array(n), relief = new Float32Array(n * 4)
  const P = mesh.position, N = mesh.normal, F = mesh.field, I = mesh.info, UV = mesh.uv
  const base = [0, 0, 0], mark = [0, 0, 0], tmp = [0, 0, 0]
  const mixTo = (a, b, t) => { a[0] += (b[0] - a[0]) * t; a[1] += (b[1] - a[1]) * t; a[2] += (b[2] - a[2]) * t }
  const mul = (a, s) => { a[0] *= s; a[1] *= s; a[2] *= s }
  const set = (a, b) => { a[0] = b[0]; a[1] = b[1]; a[2] = b[2] }
  const nf = 1 / (ref * 2.2)
  // Marks are quiet by default and quieter on big animals: contrast across a large body reads as paint.
  const hush = lerp(0.55, 0.36, smoothstep(2.5, 15, plan.size ?? 1))
  const flat = pal.flags.flat, quiet = layers.map(l => l.strength ?? (pal.flags.bold || l.color === 'glow' || l.glow ? 1 : hush))
  // Relief layers: the main covering's first relief, one for each zone covering, then the main covering's others.
  const relLayers = [{ ...cover.reliefs[0], zoneMain: zoneCovers.length > 0 }]
  for (const z of zoneCovers) if (relLayers.length < 3 && z.c.reliefs[0]) relLayers.push({ ...z.c.reliefs[0], mask: 'zone:' + z.zone })
  for (const r of cover.reliefs.slice(1)) if (relLayers.length < 3) relLayers.push(r)
  const maskKinds = relLayers.map(r => r.mask), s1 = (seed >>> 8) & 0xffff, s2 = (seed >>> 3) & 0xffff
  const finish = new Float32Array(n * 4), coat = new Float32Array(n * 2), hairy = cover.family === 'fur' || cover.family === 'feather'
  const zoneTint = zoneCovers.map(z => z.c.palette?.dorsal ? oklch(...z.c.palette.dorsal).map(toGamma) : null)
  const KER = mixed(G.hard, G.hardTip, 0.35)
  const roles = plan.chains.map(c => c.role), gills = plan.chains.map((c, i) => isGill(plan, i, null, skin))

  for (let v = 0; v < n; v++) {
    const v3 = v * 3, v4 = v * 4, slot = slotOf[v], ao = F[v4], curv = F[v4 + 1], thick = F[v4 + 2], along = F[v4 + 3]
    const px = P[v3], py = P[v3 + 1], pz = P[v3 + 2], partIx = mesh.part[v], spec = partIx >= 0 ? plan.parts[partIx] : null
    let rough = cover.roughness, glow = 0, detail = cover.depth, pmask = 0, wet = cover.wet
    let dust = dustH && home !== 'sea' && py < dustH * 1.5 ? 1 - smoothstep(0, dustH * (1 + noise3(px * nf * 5, 0, pz * nf * 5, s2) * 0.45), py) : 0
    if (slot === SLOT.flesh || slot === SLOT.strand) {
      const up = coords.up[v], ext = coords.ext[v], limb = coords.limb[v], role = roles[coords.chA[v]]
      // Countershading with a ragged edge: three scales of noise move the line between back and belly.
      const rag = noise3(px * nf * 2, py * nf * 2, pz * nf * 2, s1) * 0.17 + noise3(px * nf * 7, py * nf * 7, pz * nf * 7, s1 + 1) * 0.1
      const u2 = up + rag
      // The belly colour needs skin that faces down as well as the underside of the section, so thighs and
      // shoulders that bulge sideways keep the flank colour instead of showing pale patches.
      const dorsalW = smoothstep(flat ? 0.3 : 0.1, 0.85, u2), ventralW = smoothstep(flat ? -0.5 : -0.3, flat ? -0.95 : -0.62, u2) * smoothstep(0.3, -0.35, N[v3 + 1])
      set(base, G.flank); mixTo(base, G.dorsal, dorsalW); mixTo(base, G.ventral, ventralW)
      if (limb > 0) {
        set(tmp, G.limb); mixTo(tmp, G.ventral, smoothstep(-0.2, -0.9, u2) * 0.35)
        mixTo(tmp, G.extremity, smoothstep(0.8, 1, ext))
        mixTo(base, tmp, limb * smoothstep(0.15, 0.6, ext))
      }
      if (elder > 0 && ext > 0.45) { mixTo(base, G.callus, elder * smoothstep(0.45, 0.9, ext) * 0.45) }
      if (limb < 1 && ext > 0.6) mixTo(base, G.extremity, (1 - limb) * smoothstep(0.82, 1.02, ext) * (flat ? 0.3 : 0.55) * (1 - ventralW * 0.6))
      // Slow colour drift and a body-following mottle, so large areas never look flat.
      const drift = fbm3(px * nf, py * nf, pz * nf, seed & 0xffff, 2)
      const W = coords.A, o5 = v * 5, mot = noise3(W[o5] * 2.6, W[o5 + 1] * 2.6, W[o5 + 2] * 2.6, (seed >>> 4) & 0xffff) * 0.5 + noise3(W[o5] * 7, W[o5 + 1] * 7, W[o5 + 2] * 7, (seed >>> 6) & 0xffff) * 0.25
      // No animal is one flat colour: without marks the mottle carries the skin (skin.plain = true keeps it calm).
      mul(base, 1 + drift * 0.1 + mot * (layers.length || skin.plain ? 0.1 : 0.2) - (1 - limb) * smoothstep(0.86, 0.98, up) * 0.08)
      // Cool back, warm thin skin: blood shows where skin is thin, the back takes the sky.
      const thin = Math.max(1 - smoothstep(0.03, 0.22, thick), role === 'ear' ? 0.8 : 0)
      if (thin > 0) mixTo(base, WARM, thin * 0.16)
      if (dorsalW > 0) { const l = base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11; tmp[0] = l * 0.93; tmp[1] = l * 0.99; tmp[2] = l * 1.09; mixTo(base, tmp, dorsalW * 0.1) }
      // A soft region layer goes into the ground first.
      if (under && under.field[v] < 0.06) {
        set(tmp, underMark); mixTo(tmp, G.ventral, smoothstep(-0.2, -0.9, up) * 0.2); mixTo(tmp, base, 1 - (quiet[layers.indexOf(soft)] ?? 0.55)); mul(tmp, 1 + drift * 0.06)
        mixTo(base, tmp, smoothstep(0.05, -0.05, under.field[v]) * under.mask[v])
      }
      // Marks: quiet by default (a share of the way from the ground to the mark colour), with a finer mottle inside.
      const f = pat.field[v], li = pat.layer[v]
      if (sharp.length) {
        const L = sharp[li], k = quiet[layers.indexOf(L)] ?? 0.55
        set(mark, base); mixTo(mark, markOf[li] ?? G.mark, k)
        if (L?.color !== 'glow') { mixTo(mark, G.ventral, smoothstep(-0.2, -0.9, up) * 0.2); mul(mark, 1 + mot * 0.16) }
        const inner = pat.inner[v]
        if (inner > 0) {
          if (sharp.some(l => l.kind === 'ocelli')) { set(tmp, G.accent); mixTo(tmp, G.mark2, 0.35); mixTo(tmp, base, 1 - k); mixTo(base, tmp, inner * 0.85) }
          else { set(tmp, base); mixTo(tmp, mark, 0.4); mixTo(base, tmp, inner) }
        }
        pmask = pat.mask[v] * (1 - elder * 0.35)
        patternGlow[v] = f < 0.4 ? L?.glow ?? 0 : 0
      } else set(mark, base)
      pattern[v] = f
      // Pads: soles and the undersides of toes are thick, dark, dry and rough where the animal stands on them.
      const pad = limb * smoothstep(0.88, 0.96, ext) * smoothstep(0.1, -0.5, N[v3 + 1])
      if (pad > 0 && cover.family !== 'shell') { set(tmp, G.extremity); mixTo(tmp, G.socket, 0.35); mixTo(base, tmp, pad * 0.7); mixTo(mark, tmp, pad * 0.7); pmask *= 1 - pad; rough = lerp(rough, 0.92, pad); detail += pad * 0.3 }
      // Arthropod legs: pale soft membrane at each joint, each hard segment darkening towards its far end.
      if (cover.name === 'chitin' && limb > 0.5) {
        const c = plan.chains[coords.chA[v]], t = coords.tA[v], jt = c.jt
        let j = 0
        while (j < jt.length - 2 && t >= jt[j + 1]) j++
        const sg = clamp((t - jt[j]) / Math.max(1e-6, jt[j + 1] - jt[j])), edge = smoothstep(0.14, 0.02, Math.min(sg, 1 - sg))
        mul(base, 1 - smoothstep(0.45, 0.95, sg) * 0.16); mixTo(base, G.ventral, edge * 0.4)
        mul(mark, 1 - smoothstep(0.45, 0.95, sg) * 0.16); mixTo(mark, G.ventral, edge * 0.35)
        rough += edge * 0.15
      }
      // Knees and knuckles: darker in the fold, worn pale on the point.
      const jc = jointWear(joints, I[v4] | 0, px, py, pz, N[v3], N[v3 + 1], N[v3 + 2])
      if (jc.callus > 0) { mixTo(base, G.callus, jc.callus * 0.5); mixTo(mark, G.callus, jc.callus * 0.4); rough += jc.callus * 0.08; detail += jc.callus * 0.3 }
      if (jc.fold > 0) { mul(base, 1 - jc.fold * 0.22); mul(mark, 1 - jc.fold * 0.22) }
      // Healed rake scars: pale, smooth, a little raised.
      const sc = scars.length ? scarAt(scars, coords.chA[v], W[o5], W[o5 + 3]) : 0
      if (sc > 0) { set(tmp, G.callus); mixTo(tmp, G.ventral, 0.35); mixTo(base, tmp, sc * 0.55); mixTo(mark, tmp, sc * 0.45); rough -= sc * 0.12 }
      // Stains: tear tracks under the eyes, a darker damp chin.
      let stain = 0
      for (const e of eyes) { const dx = px - e.p[0], dy = py - e.p[1], dz = pz - e.p[2]; if (dy < 0 && dy > -e.r * 4) stain = Math.max(stain, (1 - smoothstep(e.r * 0.4, e.r * 1.1, Math.hypot(dx, dz + dy * 0.3))) * (1 + dy / (e.r * 4))) }
      if (mouth) { const d = Math.hypot(px - mouth[0], (py - mouth[1]) * 1.6, pz - mouth[2]); stain = Math.max(stain, (1 - smoothstep(ref * 0.15, ref * 0.6, d)) * 0.6 * (py < mouth[1] + ref * 0.05 ? 1 : 0.3)) }
      if (stain > 0) { mul(base, 1 - stain * 0.14); mul(mark, 1 - stain * 0.1); wet = Math.max(wet, stain * 0.5) }
      // Collars where hard parts meet skin.
      // Eyelids belong to the eye part but are skin: only their 'lid' region goes dark.
      const col = spec?.kind === 'eye' ? NOCOL : collar(roots, px, py, pz)
      if (col.w > 0) {
        const to = col.kind === 'tooth' ? G.inner : col.kind === 'eye' ? G.socket : G.hard
        const w = col.kind === 'eye' ? col.w * col.w * 0.3 : col.kind === 'tooth' ? col.w * 0.8 : col.w * 0.45
        mixTo(base, to, w); mixTo(mark, to, w); pmask *= 1 - col.w * 0.5; rough += col.w * 0.05
      }
      // Regions cut by carves and written by parts (see src/clades/kit/head.js).
      const rk = role === 'tongue' ? 'tongue' : regionKind[I[v4 + 3] | 0]
      if (rk !== 'skin') {
        if (rk === 'mouth') { set(tmp, G.inner); mul(tmp, lerp(0.3, 1, ao)); set(base, tmp); rough = 0.3; detail = 0.1; wet = 1 }
        else if (rk === 'tongue') { set(tmp, G.inner); mixTo(tmp, G.ventral, 0.18); mul(tmp, lerp(0.4, 1.05, ao)); set(base, tmp); rough = 0.28; detail = 0.2; wet = 1 }
        else if (rk === 'gum') { set(base, G.inner); mixTo(base, G.ventral, 0.3); rough = 0.32; detail = 0.1; wet = 1 }
        else if (rk === 'lip') { mixTo(base, G.extremity, 0.55); mixTo(base, G.socket, 0.25); rough = 0.45; wet = 0.5 }
        else if (rk === 'socket') { mixTo(base, G.socket, 0.55); rough = 0.5; detail *= 0.4; wet = Math.max(wet, 0.3) }
        else if (rk === 'earInner') { mixTo(base, WARM, 0.45); mixTo(base, G.ventral, 0.2); rough = 0.55; detail *= 0.5 }
        else if (rk === 'joint') { mixTo(base, G.socket, 0.35); mixTo(base, G.membrane, 0.25); rough = 0.4; detail = 0.15; wet = Math.max(wet, 0.3) }
        else if (rk === 'lid') { set(base, G.socket); mixTo(base, G.inner, 0.15); rough = 0.3; detail = 0.1; wet = 1 }
        else if (rk === 'nostril' || rk === 'ear' || rk === 'pit') { mixTo(base, G.socket, rk === 'pit' ? 0.7 : 0.88); rough = 0.55; wet = rk === 'nostril' ? 0.7 : wet }
        else if (rk === 'beak') { set(base, G.hard); mixTo(base, G.hardTip, 0.3); rough = HARD.beak; detail = 0.3 }
        else if (rk === 'glow') { set(base, G.glow); glow = 1; rough = 0.25; detail = 0; wet = 0.8 }
        else if (rk === 'gill') { const deep = 1 - smoothstep(0.35, 0.9, ao); mixTo(base, G.socket, 0.35); mixTo(base, G.gill, 0.15 + deep * 0.7); rough = 0.35; wet = 1 }
        else if (rk === 'sucker') { mixTo(base, G.ventral, 0.4); mixTo(base, G.inner, 0.2); rough = 0.4; wet = Math.max(wet, 0.6) }
        set(mark, base); pmask = 0
      }
      if (slot === SLOT.strand) { mixTo(base, G.extremity, UV[v * 2 + 1] * 0.5); mixTo(mark, G.extremity, UV[v * 2 + 1] * 0.5) }
      if (gills[I[v4] | 0] || spec?.kind === 'gill') { mixTo(base, G.gill, 0.8); set(mark, base); pmask = 0; wet = 1; rough = 0.35 }
      // Wear: ridges a little paler, creases darker and rougher.
      if (curv > 0) { mixTo(base, G.callus, curv * 0.18); mixTo(mark, G.callus, curv * 0.12) }
      else { mul(base, 1 + curv * 0.35); mul(mark, 1 + curv * 0.35); rough += -curv * 0.06 }
      // Mud on the lower body of animals that live in wet ground.
      if ((home === 'amphibious' || home === 'burrower' || pal.scheme === 'marsh') && py < hip * 1.1) {
        const m = (1 - smoothstep(0, hip * (0.7 + noise3(px * nf * 4, 1, pz * nf * 4, s2 + 9) * 0.35), py)) * 0.7
        if (m > 0) { set(tmp, MUD); mixTo(base, tmp, m * 0.5); mixTo(mark, tmp, m * 0.45); wet = Math.max(wet, m * 0.6) }
      }
      detail *= lerp(1, 0.55, ventralW) * (1 - smoothstep(0.85, 1, ext) * 0.3)
      // Where each relief layer shows (docs/SURFACE.md): folds, belly scutes, plated shins, finer face.
      // Borders between coverings are clean, slightly ragged lines, as on a real animal, not wide blends of two textures.
      const fz = N[v3 + 2], shin = limb * smoothstep(0.5, 0.56, ext) * (1 - smoothstep(0.93, 0.97, ext)) * smoothstep(0.12, 0.24, fz)
      const belly = (1 - limb) * smoothstep(-0.44, -0.5, u2) * (role === 'head' ? 0 : 1) * (role === 'jaw' ? 1.2 : 1)
      const neckRing = role === 'neck' ? 0.12 + 0.88 * smoothstep(0.35, -0.5, up) : role === 'trunk' ? 1 : role === 'jaw' ? smoothstep(0, -0.6, up) * 0.7 : 0
      const root = limb > 0 ? smoothstep(0.3, 0.05, coords.chB[v] >= 0 ? coords.tB[v] : coords.tA[v]) * smoothstep(0.2, -0.5, up) * 0.8 : 0
      const ankle = limb * smoothstep(0.68, 0.84, ext) * (1 - smoothstep(0.94, 1, ext)) * 0.8
      const folds = clamp(Math.max(jc.ring, neckRing, root, ankle, role === 'tail' ? smoothstep(0.15, 0, coords.tA[v]) * 0.6 : 0))
      const face = role === 'head' || role === 'jaw' ? smoothstep(0.5, 0.8, ext) : Math.max(0, thin - 0.3)
      const head = role === 'head' || role === 'jaw' ? 1 : role === 'neck' ? smoothstep(0.74, 0.8, coords.tA[v] + rag * 0.3) : 0
      // Zones for coverings placed by use: armour above, soft below, scaled legs, bare face and feet, a mane.
      const zw = {
        back: (1 - limb) * (1 - head) * smoothstep(0.36, 0.44, u2), belly,
        legs: limb * smoothstep(0.5, 0.56, ext + rag * 0.1),
        face: Math.max(head * smoothstep(0.62, 0.7, ext + rag * 0.1), limb * smoothstep(0.9, 0.95, ext)),
        mane: (role === 'neck' || (role === 'spine' && coords.tA[v] > 0.6) ? 1 : 0) * smoothstep(0.4, 0.55, u2)
      }
      let taken = 0, hair = hairy ? 1 : 0, hairLen = 1
      for (let z = 0; z < zoneCovers.length; z++) {
        const Z = zoneCovers[z], w = zw[Z.zone] ?? 0
        if (w <= 0) continue
        taken = Math.max(taken, w)
        rough = lerp(rough, Z.c.roughness, w)
        // Colour follows the zone: strange materials bring their own; scaled legs are keratin; bare faces darker.
        if (zoneTint[z]) { mixTo(base, zoneTint[z], w * 0.85); mixTo(mark, zoneTint[z], w * 0.85) }
        else if (Z.zone === 'legs' && Z.c.family !== 'fur') { mixTo(base, KER, w * 0.6); mixTo(mark, KER, w * 0.6) }
        else if (Z.zone === 'face') { mixTo(base, G.extremity, w * 0.45); pmask *= 1 - w * 0.6 }
        else if (Z.zone === 'mane') { mixTo(base, G.mark, w * 0.3) }
        if (Z.c.family === 'fur' || Z.c.family === 'feather') { hair = Math.max(hair, w); if (Z.zone === 'mane') hairLen = lerp(hairLen, 1.8, w) }
        else hair *= 1 - w
      }
      for (let k = 0; k < 3; k++) {
        const mk = maskKinds[k]
        relief[v4 + k] = mk?.startsWith('zone:') ? zw[mk.slice(5)] ?? 0 : maskOf(mk, folds, belly, shin, face, head) * (k === 0 && relLayers[0].zoneMain ? 1 - taken : 1)
      }
      coat[v * 2] = hair; coat[v * 2 + 1] = hairLen
      finish[v4] = lerp(cover.metalness ?? 0, zoneCovers.reduce((m, Z) => Math.max(m, (Z.c.metalness ?? 0) * (zw[Z.zone] ?? 0)), 0), taken)
      finish[v4 + 1] = cover.clearcoat ?? 0; finish[v4 + 2] = cover.sheen ?? 0; finish[v4 + 3] = cover.transmission ?? 0
      for (const Z of zoneCovers) { const w = zw[Z.zone] ?? 0; if (w > 0) { finish[v4 + 1] = lerp(finish[v4 + 1], Z.c.clearcoat ?? 0, w); finish[v4 + 2] = lerp(finish[v4 + 2], Z.c.sheen ?? 0, w); finish[v4 + 3] = lerp(finish[v4 + 3], Z.c.transmission ?? 0, w) } }
      wet = Math.max(wet, home === 'sea' ? 0.6 : 0)
    } else if (slot === SLOT.hard) {
      hardColor(spec?.kind, along, G, base, seed, px, py, pz)
      // Wear from the parts (field[1]): worn tips, ring crests and rims pale and dull; recesses dark.
      if (curv > 0) { mixTo(base, G.hardTip, curv * 0.35); mixTo(base, G.callus, curv * 0.15) } else mul(base, 1 + curv * 0.3)
      set(mark, base)
      const kr = HARD[spec?.kind] ?? HARD.horn
      rough = (spec?.kind === 'tooth' ? kr : lerp(kr, kr - 0.1, smoothstep(0.5, 1, along))) + Math.max(0, curv) * 0.12
      detail = 0.4; wet = spec?.kind === 'tooth' ? 0.6 : 0
    } else if (slot === SLOT.eye) {
      const pf = eyeColor(UV[v * 2], UV[v * 2 + 1], [mesh.chainT[v4], mesh.chainT[v4 + 1], mesh.chainT[v4 + 2], mesh.chainT[v4 + 3]], G, base, seed + partIx)
      mark[0] = 0.012; mark[1] = 0.012; mark[2] = 0.018
      pattern[v] = clamp(pf, -1, 1); pmask = 1
      rough = 0.03; detail = 0; dust = 0; wet = 1
    } else if (slot === SLOT.membrane && (gills[I[v4] | 0] || spec?.kind === 'gill')) {
      // Gills are the blood made visible: the one place a calm body may carry strong colour.
      set(base, G.gill); mixTo(base, G.membrane, 0.15); mul(base, lerp(0.75, 1.1, clamp(ao)))
      set(mark, base); mul(mark, 0.7)
      pattern[v] = veins.field[v]; pmask = 0.4
      rough = 0.35; detail = 0.2; wet = 1
    } else if (slot === SLOT.membrane) {
      // Membranes are skin stretched thin: darker than paper, warmer where blood runs, veins that wander and fork.
      // Parts that grow their own veins write them in field[1] (0..1) and thickness in field[2]; else a procedural net.
      set(base, G.membrane)
      const thin = 1 - smoothstep(0.06, 0.4, thick), edge = along
      mixTo(base, WARM, thin * 0.14); mul(base, lerp(0.85, 1, thin)); mixTo(base, G.extremity, smoothstep(0.85, 1, edge) * 0.3)
      set(mark, G.membrane); mul(mark, 0.6); mixTo(mark, G.inner, 0.25)
      pattern[v] = partVeins ? clamp((0.78 - curv) * 0.6, -1, 1) : veins.field[v]; pmask = partVeins ? 0.7 : 0.6
      rough = Math.min(cover.roughness, 0.5); detail = 0.2
      relief[v4 + 2] = maskKinds[2] === 'face' || maskKinds[2] === 'all' ? 0.4 : 0
    } else if (slot === SLOT.gel) {
      // Glassy tissue lit from inside: pale and nearly neutral, a little of the glow in it; the light is emission.
      // skin.gelTint (0..1) moves it to the glow colour and skin.gelGlow sets the emission, for light organs.
      set(base, G.membrane); mixTo(base, G.ventral, 0.5); mixTo(base, G.glow, skin.gelTint ?? 0.1); set(mark, base)
      glow = skin.gelGlow ?? 0.12; rough = 0.15; detail = 0.05; wet = 1
    }
    // Shared shading: occlusion, then dust on everything near the ground.
    const occ = lerp(0.38, 1, clamp(ao) ** 1.2)
    if (slot !== SLOT.eye) { mul(base, occ); mul(mark, occ) }
    if (dust > 0 && slot !== SLOT.eye) {
      const d = dust * dust * (slot === SLOT.hard ? 0.3 : 0.35) * (home === 'air' ? 0.5 : 1) * (0.75 + 0.25 * noise3(px * 40 * nf, py * 40 * nf, pz * 40 * nf, 3))
      set(tmp, G.dust); mul(tmp, occ)
      mixTo(base, tmp, d); mixTo(mark, tmp, d * 0.9); rough += d * 0.15; wet *= 1 - d
    }
    for (let i = 0; i < 3; i++) { color[v3 + i] = toLinear(clamp(base[i])); patternColor[v3 + i] = toLinear(clamp(mark[i])) }
    surface[v4] = clamp(rough, 0.03, 1); surface[v4 + 1] = glow; surface[v4 + 2] = clamp(detail); surface[v4 + 3] = clamp(pmask)
    relief[v4 + 3] = clamp(wet)
  }
  // Relief layers with whole-number repeats per chart unit (0.14 of body length), so detail keeps its size in metres.
  const unit = 0.14 * (plan.bodyLength ?? plan.size ?? 1)
  const reliefs = relLayers.slice(0, 3).map((r, mask) => ({ map: r.map, repeat: Math.max(1, Math.round(unit / ((FEATURES[r.map] ?? 8) * r.size))), depth: r.depth, mask }))
  const [hm, hs, hd] = HARD.relief, hardRelief = { map: hm, size: hs * (plan.allo?.detail ?? 1), depth: hd }
  // Pattern edges break up at about 1.5% of body length.
  const patternMap = { map: 'breakup', repeat: Math.max(1, Math.round(unit / (FEATURES.breakup * 0.015 * (plan.bodyLength ?? 1)))), amount: 0.06, softness: 0.015 }
  return {
    color, surface, pattern, patternColor, patternGlow, relief, reliefs, hardRelief, patternMap, finish, coat,
    palette: pal, covering: cover, coverings: [cover.name, ...zoneCovers.map(z => z.c.name)], layers, purpose,
    material: { family: cover.family, families: [...new Set([cover.family, ...zoneCovers.map(z => z.c.family)])], metalness: cover.metalness ?? 0, transmission: cover.transmission ?? 0, ior: cover.ior ?? 1.45, emissive: cover.emissive ?? 0,
      velvet: pal.flags.sheen === 'velvet' || cover.name === 'velvet', glowMode: skin.glow ?? (cover.glowMode ? { mode: cover.glowMode } : null), covering: cover.name, roughness: cover.roughness, sheen: cover.sheen, clearcoat: cover.clearcoat, iridescence: Math.max(cover.iridescence, pal.flags.sheen === 'iridescent' ? 0.6 : 0), translucency: cover.translucency, detail: cover.detail, detailSize: cover.size, detailDepth: cover.depth, glow: pal.linear.glow, sheenColor: pal.linear.flank, reliefs, hardRelief, patternMap }
  }
}

/** Gill tissue: chains named gill*, chains with role 'gill', or parts of kind 'gill'. skin.gills = false turns it off. */
function isGill(plan, chain, spec, skin) {
  if (skin.gills === false) return false
  const c = plan.chains[chain]
  return spec?.kind === 'gill' || c?.role === 'gill' || /^gill/.test(c?.name ?? '')
}

/** Mask weight for a relief layer by its mask name (see coverings.js). */
export function maskOf(kind, folds, belly, shin, face, head = 0) {
  switch (kind) {
    case 'body': return 1 - folds * 0.6
    case 'back': return clamp(1 - Math.max(belly, shin) * 1.2) * (1 - folds * 0.6) * (1 - head)
    case 'head': return head * clamp(1 - belly * 0.8)
    case 'belly': return clamp(Math.max(belly, shin) * 1.2) * (1 - folds * 0.5)
    case 'shins': return clamp(shin * 1.2)
    case 'folds': return folds
    case 'face': return face
    case 'all': return 1
    default: return 0
  }
}

const mixed = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)

/** A few healed rake scars on the trunk, more with age and on hunters: [chain, u, a, angle, length, lines]. */
function scarList(plan, coords, seed, age, niche) {
  const r = new Rng(seed).fork('scars'), out = []
  const count = Math.round(clamp((age - 0.5) * 6) + (niche === 'hunter' || niche === 'scavenger' ? 1 : 0) + (r.chance(0.3) ? 1 : 0))
  const spine = plan.chains.findIndex(c => c.role === 'spine'), T = coords.tables[spine]
  if (!T || !count) return out
  const U0 = T.offset, U1 = T.offset + T.sign * T.U[T.U.length - 1]
  for (let i = 0; i < count; i++) {
    const side = r.chance() ? 1 : -1, u = lerp(Math.min(U0, U1), Math.max(U0, U1), r.range(0.2, 0.85)), a = side * r.range(0.9, 2) * (T.r[24] / T.L[24])
    out.push({ chain: spine, u, a, ang: r.range(0.6, 1.2) * side, len: r.range(0.4, 0.9), lines: r.int(2, 3), w: r.range(0.025, 0.04) })
  }
  return out
}
function scarAt(scars, chain, u, a) {
  let best = 0
  for (const S of scars) {
    if (S.chain !== chain) continue
    const du = u - S.u, da = a - S.a
    if (Math.abs(du) > S.len + S.w * 6 || Math.abs(da) > S.len + S.w * 6) continue
    const c = Math.cos(S.ang), s = Math.sin(S.ang), along = du * c + da * s, across = -du * s + da * c
    if (Math.abs(along) > S.len) continue
    const taper = 1 - (along / S.len) ** 2, wd = S.w * (0.5 + 0.5 * taper)
    for (let k = 0; k < S.lines; k++) {
      const d = Math.abs(across - (k - (S.lines - 1) / 2) * S.w * 3.5)
      best = Math.max(best, (1 - smoothstep(wd * 0.5, wd, d)) * taper)
    }
  }
  return best
}

/**
 * Resolve the pattern into plain vertex colour, for MeshStandardMaterial and GLB export.
 * soft is the edge width in field units; vertex colours cannot be sharper than the mesh.
 */
export function bakeColor(painted, { soft = 0.06 } = {}) {
  const { color, pattern, patternColor, surface } = painted, n = pattern.length, out = new Float32Array(n * 3)
  for (let v = 0; v < n; v++) {
    const k = surface[v * 4 + 3] * (1 - smoothstep(-soft, soft, pattern[v]))
    for (let i = 0; i < 3; i++) out[v * 3 + i] = color[v * 3 + i] + (patternColor[v * 3 + i] - color[v * 3 + i]) * k
  }
  return out
}

function hardColor(kind, along, G, out, seed, x, y, z) {
  const a = clamp(along)
  if (kind === 'tooth') {
    for (let i = 0; i < 3; i++) out[i] = lerp(G.tooth[i] * 0.82, G.tooth[i], Math.sqrt(a))
    const gum = smoothstep(0.14, 0.02, a)
    for (let i = 0; i < 3; i++) out[i] = lerp(out[i], G.inner[i], gum * 0.8)
    return out
  }
  if (/plate|scute|shingle|osteoderm|armou?r|pauldron|shield/i.test(kind ?? '')) {
    // Plates grow out of the skin: the body's own colour hardened and darkened, a thin worn lip, dirt at the root.
    for (let i = 0; i < 3; i++) out[i] = lerp(G.dorsal[i] * 0.88, G.hard[i], 0.35)
    const lip = smoothstep(0.86, 1, a) * 0.3, dirt = smoothstep(0.12, 0, a) * 0.3
    for (let i = 0; i < 3; i++) out[i] = lerp(out[i], G.callus[i], lip) * (1 - dirt)
    return out
  }
  if (kind === 'claw' || kind === 'nail' || kind === 'hoof') {
    const k = smoothstep(0.35, 1, a) ** 1.4
    for (let i = 0; i < 3; i++) out[i] = lerp(G.hard[i] * 0.8, G.hardTip[i] * 0.9, k)
    return out
  }
  // Horns, spines, plates: dark root, growth rings, polished pale tip.
  const ring = Math.sin(a * 22 + noise3(x * 30, y * 30, z * 30, seed & 0xffff) * 1.2) * (1 - a) * 0.07
  const k = smoothstep(0.15, 1, a) ** 1.5
  for (let i = 0; i < 3; i++) out[i] = lerp(G.hard[i], G.hardTip[i], k) * (1 + ring)
  const root = smoothstep(0.08, 0, a)
  for (let i = 0; i < 3; i++) out[i] *= 1 - root * 0.35
  return out
}

/** What a region name asks of the skin. Unknown names paint as plain skin. */
export function regionOf(name) {
  if (/mouth|throat|maw|palate|tongue/.test(name)) return 'mouth'
  if (/earInner|ear_inner|inner_ear/.test(name)) return 'earInner'
  if (name === 'joint' || /arthro/.test(name)) return 'joint'
  for (const k of ['gum', 'lip', 'socket', 'lid', 'nostril', 'ear', 'pit', 'beak', 'glow', 'gill', 'sucker']) if (name.includes(k)) return k
  if (/spiracle|vent|pore/.test(name)) return 'nostril'
  return 'skin'
}

/** Iris, limbus and sclera per vertex. The pupil goes in the pattern field so it stays sharp. */
function eyeColor(u, v, ch, G, out, seed) {
  const pupil = PUPILS[ch[0] | 0] ?? 'round', iris = ch[1] || 0.62, size = ch[2] || 0.4, form = ch[3] | 0
  if (form === 1) {
    const f = eyeShade(u, v, 'facets')
    for (let i = 0; i < 3; i++) out[i] = lerp(G.socket[i] * 0.6, G.iris[i] * 0.7, f)
    return 1
  }
  if (form === 2) { for (let i = 0; i < 3; i++) out[i] = lerp(G.iris[i] * 0.35, G.socket[i] * 0.4, smoothstep(0.2, 0.8, Math.hypot(u, v))); return 1 }
  const x = u / iris, y = v / iris, r = Math.hypot(x, y), ang = Math.atan2(y, x)
  if (r < 1) {
    const fib = noise3(Math.cos(ang) * 5, Math.sin(ang) * 5, r * 2.5, seed & 0xffff) * 0.22 + Math.cos(ang * 31 + r * 6) * 0.05
    const collar = Math.exp(-(((r - size - 0.12) / 0.08) ** 2)) * 0.22, limbal = smoothstep(0.78, 1, r)
    for (let i = 0; i < 3; i++) out[i] = G.iris[i] * (1 + fib + collar) * lerp(1.1, 0.8, r) * (1 - limbal * 0.75)
  } else {
    const edge = smoothstep(1, 1.12, r)
    for (let i = 0; i < 3; i++) out[i] = lerp(G.iris[i] * 0.2, G.sclera[i], edge)
  }
  return pupilShape(pupil, x, y, size)
}

/** Base ring of every hard part and eye: centre, radius and kind. */
function partRoots(plan, mesh, slotOf) {
  const acc = new Map(), P = mesh.position, F = mesh.field
  for (let v = 0; v < mesh.count; v++) {
    const p = mesh.part[v]
    if (p < 0) continue
    const slot = slotOf[v], kind = plan.parts[p].kind
    if (slot === SLOT.hard ? F[v * 4 + 3] > 0.02 : slot === SLOT.eye ? F[v * 4 + 3] < 1 : true) continue
    let a = acc.get(p)
    if (!a) acc.set(p, a = { x: 0, y: 0, z: 0, n: 0, pts: [], kind: slot === SLOT.eye ? 'eye' : kind })
    a.x += P[v * 3]; a.y += P[v * 3 + 1]; a.z += P[v * 3 + 2]; a.n++; a.pts.push(v)
  }
  const out = []
  for (const a of acc.values()) {
    const c = [a.x / a.n, a.y / a.n, a.z / a.n]
    let r = 0
    for (const v of a.pts) r = Math.max(r, Math.hypot(P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2]))
    if (a.kind === 'eye') r *= 1.1
    if (r > 0) out.push({ c, r, kind: a.kind, reach: r * (a.kind === 'eye' ? 1.9 : a.kind === 'tooth' ? 1.6 : 2.1) })
  }
  return out
}

const COL = { w: 0, kind: '' }, NOCOL = { w: 0, kind: '' }
/** Bucket roots in a coarse grid so each vertex checks only its own cell. */
function rootGrid(roots) {
  const h = Math.max(1e-4, ...roots.map(r => r.reach)), cells = new Map(), key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791)
  for (const R of roots) {
    const lo = R.c.map(v => Math.floor((v - R.reach) / h)), hi = R.c.map(v => Math.floor((v + R.reach) / h))
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const k = key(x, y, z); let list = cells.get(k)
      if (!list) cells.set(k, list = [])
      list.push(R)
    }
  }
  return { h, cells, key }
}
function collar(grid, x, y, z) {
  COL.w = 0; COL.kind = ''
  const list = grid.cells.get(grid.key(Math.floor(x / grid.h), Math.floor(y / grid.h), Math.floor(z / grid.h)))
  if (!list) return COL
  for (const R of list) {
    const d = Math.hypot(x - R.c[0], y - R.c[1], z - R.c[2])
    if (d > R.reach) continue
    const w = 1 - smoothstep(R.r * 0.9, R.reach, d)
    if (w > COL.w) { COL.w = w; COL.kind = R.kind }
  }
  return COL
}

/** Interior joints of legs, arms and digits, with the direction each one juts out. */
function limbJoints(plan) {
  const byChain = new Map()
  for (const c of plan.chains) {
    if (!['leg', 'arm', 'digit', 'wing'].includes(c.role)) continue
    const list = []
    for (let j = 1; j < c.joints.length; j++) {
      const J = plan.joints[c.joints[j]], prev = plan.joints[c.joints[j - 1]].pos, next = j + 1 < c.joints.length ? plan.joints[c.joints[j + 1]].pos : null
      const t = c.jt[j], r = c.radiusAt(t) * (c.widthAt(t) + c.heightAt(t)) / 2
      let out = next ? [J.pos[0] - (prev[0] + next[0]) / 2, J.pos[1] - (prev[1] + next[1]) / 2, J.pos[2] - (prev[2] + next[2]) / 2] : [0, -0.3, 1]
      const l = Math.hypot(...out)
      if (l < r * 0.05 && next) continue
      out = out.map(v => v / (l || 1))
      list.push({ p: J.pos, r, out, end: !next })
    }
    byChain.set(c.id, list)
  }
  return byChain
}

const JW = { callus: 0, fold: 0, ring: 0 }
function jointWear(joints, chain, x, y, z, nx, ny, nz) {
  JW.callus = 0; JW.fold = 0; JW.ring = 0
  const list = joints.get(chain)
  if (!list) return JW
  for (const j of list) {
    const d = Math.hypot(x - j.p[0], y - j.p[1], z - j.p[2])
    if (d > j.r * 2) continue
    // The worn callus sits on the point of the joint only; folds spread wider.
    const near = 1 - smoothstep(j.r * 0.8, j.r * 2, d), point = 1 - smoothstep(j.r * 0.5, j.r * 1.15, d), facing = nx * j.out[0] + ny * j.out[1] + nz * j.out[2]
    JW.callus = Math.max(JW.callus, point * smoothstep(0.45, 0.9, facing) * (j.end ? 0.25 : 1))
    JW.fold = Math.max(JW.fold, near * smoothstep(-0.1, -0.7, facing))
    if (!j.end) JW.ring = Math.max(JW.ring, (1 - smoothstep(j.r * 0.6, j.r * 1.8, d)) * lerp(0.6, 1, smoothstep(0.2, -0.6, facing)))
  }
  return JW
}

export { SCHEMES }
