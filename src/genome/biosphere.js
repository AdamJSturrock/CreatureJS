// A planet's fauna. createBiosphere picks species that belong together: a
// shared ancestry (blood, eyes, breathing port, pattern family, glow), bodies
// shaped by the world's gravity, air, light and temperature, and a food web
// over land, sea and air with a spread of sizes. Each species is a partial
// genome with a name, ready for createCreature().

import { Rng, hash } from '../core/rng.js'
import { clamp, lerp } from '../core/math.js'
import { CLADES, resolveGenome, writeGene, TEMPER } from './genome.js'
import { makePlanet, WORLDS } from './planet.js'
import { ecologyOf, PRODUCERS } from './ecology.js'
import { NameBook, nameSpecies } from './names.js'
import { roundSig, roundTo } from './util.js'
import { sizeClass } from './allometry.js'
import * as skinPalette from '../skin/palette.js'

export { WORLDS }

// Which domains feed on which: predators may cross these borders.
const REACH = {
  land: ['land', 'amphibious', 'burrower'], sea: ['sea', 'amphibious'], air: ['air', 'land', 'sea', 'amphibious'],
  amphibious: ['amphibious', 'land', 'sea'], burrower: ['burrower', 'land']
}
const LARGEST = { land: 80, sea: 80, air: 45, amphibious: 12, burrower: 3 }
const PRIMARY = ['grazer', 'browser', 'filterer']
const PREDATOR = ['hunter', 'ambusher']

const TEMPER_BY_NICHE = {
  hunter: { bold: 0.75, calm: 0.6, curious: 0.55, social: 0.35 }, ambusher: { bold: 0.6, calm: 0.85, curious: 0.3, social: 0.15 },
  grazer: { bold: 0.3, calm: 0.45, curious: 0.4, social: 0.85 }, browser: { bold: 0.45, calm: 0.6, curious: 0.5, social: 0.6 },
  scavenger: { bold: 0.45, calm: 0.4, curious: 0.8, social: 0.5 }, filterer: { bold: 0.4, calm: 0.85, curious: 0.3, social: 0.6 },
  engineer: { bold: 0.5, calm: 0.55, curious: 0.75, social: 0.55 }
}

// Skin schemes by climate: [temperature lo, hi], [water lo, hi], light ('dim', 'bright' or null), media.
const CLIMATE = {
  forest: [[2, 30], [0.35, 1], null], jungle: [[20, 45], [0.5, 1], null], savanna: [[16, 42], [0.1, 0.5], 'bright'],
  desert: [[20, 70], [0, 0.3], 'bright'], canyon: [[8, 55], [0, 0.4], null], tundra: [[-70, 4], [0, 1], null],
  slate: [[-25, 14], [0, 1], null], abyss: [[-40, 60], [0.4, 1], null], pelagic: [[-10, 50], [0.4, 1], null],
  reef: [[16, 45], [0.4, 1], 'bright'], volcanic: [[28, 90], [0, 0.4], null], marsh: [[0, 36], [0.5, 1], null],
  dusk: [[-30, 40], [0, 1], 'dim'], warning: [[10, 45], [0.3, 1], null], bone: [[22, 80], [0, 0.25], 'bright'],
  oilslick: [[-20, 40], [0, 1], 'dim'], ochre: [[14, 42], [0.1, 0.5], null], glacier: [[-90, -8], [0, 1], null],
  fungal: [[-20, 35], [0.2, 1], 'dim'], ash: [[-10, 60], [0, 0.5], 'dim'], rust: [[0, 50], [0, 0.45], null],
  lichen: [[-18, 12], [0.25, 0.85], null]
}

function climateSchemes(world, rng) {
  const t = world.temperature, w = world.water, dim = world.light.flux < 0.55 || world.light.star === 'M', bright = world.light.flux > 1.3
  const known = skinPalette.SCHEMES ? Object.keys(skinPalette.SCHEMES) : Object.keys(CLIMATE)
  const scored = known.filter(k => CLIMATE[k]).map(k => {
    const [[tl, th], [wl, wh], light] = CLIMATE[k]
    let s = (t >= tl && t <= th ? 1 : -Math.min(Math.abs(t - tl), Math.abs(t - th)) / 15) + (w >= wl && w <= wh ? 1 : -1)
    if (light === 'dim') s += dim ? 1.2 : -1.5
    if (light === 'bright') s += bright ? 0.8 : dim ? -1.5 : 0
    return { k, s: s + rng.fork(k).range(0, 0.6) }
  })
  return scored.sort((a, b) => b.s - a.s).map(x => x.k)
}

const SEA = ['abyss', 'pelagic', 'reef', 'oilslick', 'warning', 'fungal', 'dusk']
const mediaOf = scheme => skinPalette.SCHEMES?.[scheme]?.media ?? ['land', 'sea', 'air']

/**
 * A believable fauna for one world.
 * seed     number or string
 * world    a preset name (see WORLDS) or { gravity, air, light: { flux, star }, temperature, water }
 * count    number of species, 1 to 60 (default 10)
 * clades   optional list of clade ids to draw from (default: every registered clade)
 *
 * Returns { name, seed, world, modifiers, ancestry, planet, species, ecology, web }:
 * species  genomes, one type specimen per species, with name, niche and domain. herd() makes varied individuals
 * ecology  per species { trophic, domain, niche, diet, prey, predators, abundance, sizeClass }
 * web      edges { eater: index, food: index or producer name }
 */
export function createBiosphere({ seed = 1, world = 'garden', count = 10, clades } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > 60) throw new RangeError(`count is the number of species, a whole number from 1 to 60; got ${count}`)
  const planet = makePlanet({ seed, world }), W = planet.world, mods = planet.mods
  const rng = new Rng(hash('biosphere/' + planet.seed))
  if (clades) for (const id of clades) if (!CLADES.has(id)) throw new RangeError(`Unknown clade "${id}" in clades. Known: ${[...CLADES.keys()].sort().join(', ')}`)
  const pool = [...CLADES.values()].filter(c => !clades || clades.includes(c.id)).sort((a, b) => a.id < b.id ? -1 : 1).map(c => {
    const eco = ecologyOf(c)
    const domains = eco.domains.filter(d => d !== 'air' || W.air >= eco.airNeeds || c.medium === 'air')
    return { clade: c, eco, domains }
  }).filter(p => p.domains.length && (!p.eco.placeholder || clades?.includes(p.clade.id)))
  if (!pool.length) throw new Error('No clades are registered. Import the clades before creating a biosphere')

  // How much of the fauna lives in each domain.
  const weight = {
    land: (1 - W.water) * 1.6 + 0.35, sea: W.water ** 1.6 * 1.1, amphibious: 4 * W.water * (1 - W.water) * 0.25,
    air: 0.28 * clamp(mods.maxFlier, 0.3, 2), burrower: 0.08 + (W.temperature < -10 || W.water < 0.2 ? 0.1 : 0)
  }
  const domains = Object.keys(weight).filter(d => pool.some(p => p.domains.includes(d)))
  const total = domains.reduce((s, d) => s + weight[d], 0), share = {}
  let left = count
  const rema = domains.map(d => { const x = weight[d] / total * count; share[d] = Math.floor(x); left -= share[d]; return [d, x - share[d]] })
  rema.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  for (let i = 0; left > 0; i = (i + 1) % rema.length, left--) share[rema[i][0]]++
  // Every domain that can hold life gets one species when there is room.
  for (const d of domains) if (!share[d] && count >= domains.length * 2 && weight[d] / total > 0.04) {
    const big = domains.reduce((m, x) => share[x] > share[m] ? x : m, domains[0])
    if (share[big] > 2) { share[big]--; share[d] = 1 }
  }

  // Slots: niches per domain, primary consumers first so predators can size themselves on prey.
  const slots = []
  for (const d of domains) {
    const n = share[d]
    if (!n) continue
    const here = pool.filter(p => p.domains.includes(d))
    const can = niche => here.some(p => p.eco.niches.includes(niche))
    const preds = n >= 2 && PREDATOR.some(can) ? Math.max(1, Math.round(n * 0.3)) : 0
    const prim = Math.max(n >= 2 ? 1 : n, Math.ceil(n * 0.55))
    const r = rng.fork('slots:' + d)
    for (let i = 0; i < n; i++) {
      const want = i < prim ? PRIMARY : i < prim + preds ? PREDATOR : ['scavenger', 'engineer', ...PRIMARY]
      const options = want.filter(can)
      const niche = options.length ? options[r.int(0, options.length - 1)] : r.pick(here).eco.niches[0]
      slots.push({ domain: d, niche, rank: i, of: n })
    }
  }

  // Choose clades and sizes. Consumers spread over the domain's size range; predators follow prey.
  const used = new Map(), species = []
  const limitFor = (clade, d) => d === 'air' ? mods.maxFlier : d === 'sea' ? 1 : d === 'amphibious' ? Math.sqrt(mods.sizeLimit) : mods.sizeLimit
  const order = slots.map((s, i) => i).sort((a, b) => (PREDATOR.includes(slots[a].niche) ? 1 : 0) - (PREDATOR.includes(slots[b].niche) ? 1 : 0) || a - b)
  const cons = {}
  for (const d of domains) cons[d] = slots.filter(s => s.domain === d && !PREDATOR.includes(s.niche)).length
  const seen = {}
  for (const i of order) {
    const s = slots[i], r = rng.fork('species:' + i), hi = LARGEST[s.domain] * (s.domain === 'air' ? mods.maxFlier : s.domain === 'land' ? mods.sizeLimit : 1)
    let target
    if (PREDATOR.includes(s.niche)) {
      const prey = species.filter(x => REACH[s.domain].includes(x.domain) && !PREDATOR.includes(x.niche))
      const p = prey.length ? prey[r.int(0, prey.length - 1)] : null
      target = p ? p.size * (s.niche === 'hunter' ? r.range(0.45, 1.5) : r.range(0.3, 1.1)) : Math.exp(lerp(Math.log(0.3), Math.log(hi), r.range(0.2, 0.7)))
    } else {
      const k = (seen[s.domain] = (seen[s.domain] ?? -1) + 1), n = Math.max(1, cons[s.domain])
      target = Math.exp(lerp(Math.log(0.08), Math.log(hi), clamp((k + r.range(0.15, 0.85)) / n)))
    }
    const fits = pool.filter(p => p.domains.includes(s.domain) && p.eco.niches.includes(s.niche))
    const cands = fits.length ? fits : pool.filter(p => p.domains.includes(s.domain))
    let best = null, bestScore = -Infinity
    for (const p of cands) {
      const c = p.clade, top = c.size.max * limitFor(c, s.domain), lo = Math.log(c.size.min), up = Math.log(Math.max(c.size.min, top))
      const miss = Math.log(target) < lo ? lo - Math.log(target) : Math.log(target) > up ? Math.log(target) - up : 0
      const score = -miss - (used.get(c.id) ?? 0) * 1.2 + r.fork(c.id).range(0, 0.8)
      if (score > bestScore) { bestScore = score; best = p }
    }
    const c = best.clade, top = Math.max(c.size.min, c.size.max * limitFor(c, s.domain))
    let size = clamp(target, c.size.min, top)
    // Sister species of one clade keep clearly different sizes.
    for (const x of species.filter(x => x && x.clade === c).sort((a, b) => a.size - b.size))
      if (Math.abs(Math.log(size / x.size)) < 0.35) size = clamp(x.size * (size * 1.5 <= top || x.size * 1.5 <= top ? 1.5 : 1 / 1.5), c.size.min, top)
    size = roundSig(size, 4)
    used.set(c.id, (used.get(c.id) ?? 0) + 1)
    species[i] = { index: i, clade: c, eco: best.eco, domain: s.domain, niche: best.eco.niches.includes(s.niche) ? s.niche : best.eco.niches[0], size }
  }

  // Genomes, skins and names. Sister species of one clade take different archetypes and builds.
  const book = new NameBook(planet.seed), schemes = climateSchemes(W, rng.fork('schemes'))
  const an = planet.ancestry, schemeUse = new Map(), sisters = new Map()
  const out = species.map((sp, i) => {
    const c = sp.clade, r = rng.fork('genome:' + i)
    const medium = sp.domain === 'burrower' || sp.domain === 'amphibious' ? 'land' : sp.domain
    const fit = schemes.filter(k => mediaOf(k).includes(medium) && (medium !== 'sea' || SEA.includes(k)) && (k !== 'warning' || (sp.size < 1.2 && !PREDATOR.includes(sp.niche))))
    const list = fit.length ? fit : schemes
    let scheme = list[0], bestS = -Infinity
    list.slice(0, 6).forEach((k, j) => { const sc = -j * 0.5 - (schemeUse.get(k) ?? 0) * 1.1 + r.fork('scheme:' + k).range(0, 0.9); if (sc > bestS) { bestS = sc; scheme = k } })
    schemeUse.set(scheme, (schemeUse.get(scheme) ?? 0) + 1)
    const nichePattern = skinPalette.SCHEMES?.[scheme]?.patterns?.[0]
    const pattern = r.chance(0.7) ? [an.pattern.family, nichePattern ?? an.pattern.second] : [an.pattern.second]
    const t = TEMPER_BY_NICHE[sp.niche] ?? TEMPER, big = clamp(Math.log10(sp.size) / 1.5)
    const temper = {}
    for (const k of Object.keys(TEMPER)) temper[k] = roundTo(clamp(t[k] + (k === 'calm' || k === 'bold' ? big * 0.15 : 0) + r.fork(k).bell() * 0.05), 3)
    const sib = sisters.get(c.id) ?? []
    // The archetype that suits this habitat and size best, and that no sister species took.
    let archetype, best = -Infinity
    for (const a of c.archetypes?.length ? c.archetypes : [{ name: undefined }]) {
      const media = skinPalette.SCHEMES?.[a.skin?.scheme]?.media
      const score = -(a.size ? Math.abs(Math.log(a.size / sp.size)) : 0.5) - (media && !media.includes(medium) ? 1.5 : 0)
        - (sib.some(x => x.archetype === a.name) ? 2 : 0) + r.fork('arch:' + a.name).range(0, 0.6)
      if (score > best) { best = score; archetype = a.name }
    }
    const axes = { robust: roundTo(clamp(r.bell() * 0.4 + (sp.niche === 'grazer' && sp.size > 5 ? 0.3 : 0) + (PREDATOR.includes(sp.niche) ? -0.15 : 0), -1, 1), 2), ornate: roundTo(clamp(r.bell() * 0.45, -1, 1), 2) }
    for (const x of sib) if (Math.abs(x.axes.robust - axes.robust) < 0.5) axes.robust = roundTo(clamp(x.axes.robust > 0 ? x.axes.robust - 0.7 : x.axes.robust + 0.7, -1, 1), 2)
    sib.push({ archetype, axes }); sisters.set(c.id, sib)
    const genome = resolveGenome({
      clade: c.id, archetype, seed: hash(`${planet.seed}/species/${i}`), size: sp.size, niche: sp.niche, domain: sp.domain, axes,
      skin: { scheme, pattern: pattern.filter((p, j, a) => p && a.indexOf(p) === j), hueShift: an.tone.hueShift, covering: sp.eco.covering },
      temper, genes: ancestryGenes(c, an, r), planet
    })
    genome.name = nameSpecies(genome, book)
    return genome
  })

  // Food web.
  const ecology = out.map((g, i) => ({ trophic: PREDATOR.includes(g.niche) ? 2 : g.niche === 'scavenger' ? 2 : species[i].eco.trophic >= 2 ? 2 : 1,
    domain: g.domain, niche: g.niche, sizeClass: sizeClass(g.size), diet: [], prey: [], predators: [], abundance: 0 }))
  const web = []
  out.forEach((g, i) => {
    const e = ecology[i]
    if (PREDATOR.includes(g.niche)) {
      const lo = g.niche === 'hunter' ? 0.04 : 0.01, hi = g.niche === 'hunter' ? 2.2 : 1.6
      let prey = out.map((x, j) => j).filter(j => j !== i && REACH[g.domain].includes(out[j].domain) && out[j].size >= g.size * lo && out[j].size <= g.size * hi)
      if (!prey.length) prey = out.map((x, j) => j).filter(j => j !== i && REACH[g.domain].includes(out[j].domain) && out[j].size < g.size)
      prey.sort((a, b) => Math.abs(Math.log(out[a].size / (g.size * 0.5))) - Math.abs(Math.log(out[b].size / (g.size * 0.5))) || a - b)
      for (const j of prey.slice(0, 3)) { e.prey.push(j); ecology[j].predators.push(i); web.push({ eater: i, food: j }) }
      if (!e.prey.length) { e.diet.push('carrion'); web.push({ eater: i, food: 'carrion' }) }
    } else if (g.niche === 'scavenger') {
      e.diet.push('carrion'); web.push({ eater: i, food: 'carrion' })
      const big = out.map((x, j) => j).filter(j => j !== i && REACH[g.domain].includes(out[j].domain) && out[j].size > g.size).slice(0, 2)
      for (const j of big) e.prey.push(j)
    } else {
      const plants = PRODUCERS[g.domain] ?? PRODUCERS.land
      const food = g.niche === 'browser' ? plants[plants.length - 1] : g.niche === 'filterer' ? (g.domain === 'land' ? plants[1] : plants[0]) : plants[0]
      e.diet.push(food); web.push({ eater: i, food })
    }
    e.abundance = roundTo(clamp(1 / (1 + Math.log10(1 + g.size) * 1.4) / (e.trophic === 2 ? 3 : 1), 0.02, 1), 3)
  })

  return { name: planet.name, seed: planet.seed, world: W, modifiers: mods, ancestry: an, planet, species: out, ecology, web }
}

// Ancestry written into genes whose names match: eye pairs, pupil shape, breathing port.
function ancestryGenes(clade, an, rng) {
  const genes = {}
  for (const [id, def] of Object.entries(clade.genes)) {
    const w = id.toLowerCase().split(/[^a-z]+/)
    if (w.includes('eye') || w.includes('eyes')) {
      if (!def.options && w.some(x => /^(pairs|pair|count)$/.test(x))) {
        const v = clamp(an.eyes.pairs * (w.includes('count') ? 2 : 1), def.min, def.max)
        genes[id] = roundTo(clamp(writeGene(def, v)), 3)
      }
    }
    if (def.options && w.includes('pupil') && def.options.includes(an.eyes.pupil)) genes[id] = roundTo(writeGene(def, an.eyes.pupil), 3)
    if (def.options && (w.includes('breath') || w.includes('nostril') || w.includes('port')) && def.options.includes(an.breath)) genes[id] = roundTo(writeGene(def, an.breath), 3)
    if (!def.options && (w.includes('glow') || w.includes('lure') || w.includes('lures'))) genes[id] = roundTo(clamp(0.5 + (an.glow.amount - 0.3) * 0.8 + rng.fork(id).bell() * 0.08), 3)
  }
  return genes
}

/** The species of a biosphere as full genomes. */
export const resolveSpecies = biosphere => biosphere.species.map(s => resolveGenome(s))
