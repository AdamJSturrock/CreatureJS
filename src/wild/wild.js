// Grows an invented design. Registered like any other clade, so wild animals move, breed,
// export and speak with no special cases.
//
// A wild genome carries its design in genome.skin.design (any JSON), or none at all: then the design
// is invented from the genome's seed, so { clade: 'wild', seed: 7 } is a whole animal.

import { defineClade, gene } from '../genome/genome.js'
import * as kit from '../clades/kit/index.js'
import { wild } from './judge.js'
import { GROWERS } from './plans.js'
import { MODULES } from './modules/index.js'
import { livingRoles } from '../skin/palette.js'
import { hash } from '../core/rng.js'

const designOf = ctx => ctx.genome.design ?? ctx.genome.skin?.design ?? wild(ctx.genome.seed, ctx.genome.skin?.wish)
const SKINS = new WeakMap()

// A body carries at most this many added and cut shapes; a module that would pass it is left off.
export const BUDGET = { masses: 60, carves: 60 }

// Everything a module can add to a builder, so a module that breaks the budget can be taken back.
function snapshot(b) {
  return { joints: b.joints.length, chains: b.chains.length, masses: b.masses.length, carves: b.carves.length, parts: b.parts.length, contacts: b.contacts.length,
    focuses: b.focuses.length, drives: b.drives.length, regions: b.regions.length, sockets: { ...b.sockets }, rest: { ...b.restPose }, info: { ...b.info } }
}
function restore(b, s) {
  for (const k of ['joints', 'chains', 'masses', 'carves', 'parts', 'contacts', 'focuses', 'drives', 'regions']) b[k].length = s[k]
  b.sockets = s.sockets; b.restPose = s.rest; b.info = s.info
}

// Slots a module may fill after the body is laid, in order.
const AFTER = ['torso', 'limb', 'foot', 'neck', 'head', 'tail', 'armour', 'crest', 'organ', 'covering']

export default defineClade({
  id: 'wild', name: 'Wild', primary: true, medium: 'land', measure: 'length', size: { min: 0.03, max: 60, typical: 2 },
  genes: {
    'legs.length': gene(0.7, 1.4, 1), 'legs.thick': gene(0.75, 1.35, 1), 'body.bulk': gene(0.8, 1.3, 1), 'neck.length': gene(0.7, 1.5, 1),
    'head.size': gene(0.8, 1.3, 1), 'tail.length': gene(0.6, 1.6, 1), 'horns.size': gene(0.6, 1.5, 1)
  },
  // each seed is its own species, so its size comes from its design, not from the clade
  sizeOf: input => (input.skin?.design ?? wild(input.seed, input.skin?.wish)).size,
  grow(b, g, ctx) {
    const d = designOf(ctx), uses = d.modules ?? [], skin = {}
    // who added how many shapes: plan.info.shapes, read by the budget below and by gate tools
    const shapes = [], mark = { m: 0, c: 0, p: 0 }
    const tally = by => { shapes.push({ by, masses: b.masses.length - mark.m, carves: b.carves.length - mark.c, parts: b.parts.length - mark.p }); mark.m = b.masses.length; mark.c = b.carves.length; mark.p = b.parts.length }
    const run = (use, parts, more = {}) => {
      const m = MODULES.get(use.id)
      if (!m) return null
      const got = m.grow(b, parts, d, { ...ctx, params: use.params ?? {}, g, ...more }) ?? {}
      if (got.skin) Object.assign(skin, got.skin)
      return got
    }
    const over = () => b.masses.length > BUDGET.masses || b.carves.length > BUDGET.carves
    // A whole module grows the body plan itself; otherwise the plan's grower does. A body over the shape
    // budget is grown again lean (ctx.lean: leave off optional detail), and a whole module still over it
    // gives way to the plan's own grower, so no animal carries lumps on lumps.
    let whole = uses.find(u => u.slot === 'whole' && MODULES.has(u.id))
    const start = snapshot(b), grower = GROWERS[d.plan] ?? GROWERS.quadruped, skin0 = { ...skin }
    const reset = () => { restore(b, start); for (const k of Object.keys(skin)) delete skin[k]; Object.assign(skin, skin0) }
    let parts = whole ? run(whole, {}) : grower(b, d, g, ctx)
    if (over() && whole) { reset(); parts = run(whole, {}, { lean: true }) }
    if (over() && whole) { shapes.push({ by: 'module:' + whole.id, masses: 0, carves: 0, parts: 0, dropped: true }); reset(); whole = null; parts = grower(b, d, g, ctx) }
    if (over() && !whole) { reset(); parts = grower(b, d, g, { ...ctx, lean: 1 }) }
    if (over() && !whole) { reset(); parts = grower(b, d, g, { ...ctx, lean: 2 }) }
    tally(whole ? 'module:' + whole.id : 'plan:' + d.plan)
    const end = parts.end ?? {}, fills = new Set(whole ? parts.fills ?? MODULES.get(whole.id).fills ?? [] : [])
    const on = { head: parts.head, spine: parts.body?.spine, neck: parts.neck }
    if (d.ornaments?.length && on.spine && parts.ornaments !== 'own') {
      // ornaments are sized for a trunk about a fifth as deep as it is long; slim bodies shrink them to fit
      const slim = d.plan === 'serpent' ? Math.min(1, 2.2 / (d.body.length ?? 8)) : 1
      const items = d.ornaments.filter(o => on[o.on]).map((o, i) => {
        const it = { ...o, size: o.kind === 'horns' ? o.size * g('horns.size') : o.size, on: on[o.on], tier: i ? 'rhythm' : 'accent' }
        for (const k of ['height', 'length']) if (typeof it[k] === 'number' && o.on === 'spine') it[k] *= slim
        return it
      })
      const before = snapshot(b)
      if (items.length) kit.dress(b, items, ctx)
      if (b.masses.length > BUDGET.masses || b.carves.length > BUDGET.carves) { restore(b, before); shapes.push({ by: 'ornaments', masses: 0, carves: 0, parts: 0, dropped: true }) } else tally('ornaments')
    }
    for (const slot of AFTER) if (!fills.has(slot)) for (const use of uses.filter(u => u.slot === slot)) {
      const before = snapshot(b), partsBefore = parts, skinBefore = { ...skin }
      const got = run(use, parts)
      if (got) parts = { ...parts, ...got }
      const addM = b.masses.length - before.masses, addC = b.carves.length - before.carves
      const over = b.masses.length > BUDGET.masses || b.carves.length > BUDGET.carves
      if (over && (addM > 0 || addC > 0)) {
        // lumps on lumps: a module that piles many shapes on a body already full is left off
        restore(b, before); parts = partsBefore
        for (const k of Object.keys(skin)) delete skin[k]
        Object.assign(skin, skinBefore)
        shapes.push({ by: 'module:' + use.id, masses: 0, carves: 0, parts: 0, dropped: [addM, addC] })
        mark.m = b.masses.length; mark.c = b.carves.length; mark.p = b.parts.length
        continue
      }
      tally('module:' + use.id)
    }
    // tendons and folds: only where the body has room for them, and never on a whole body that made its own
    if (!whole && b.masses.length < BUDGET.masses - 10 && b.carves.length < BUDGET.carves - 10) kit.forms?.(b, ctx, { strength: 1 })
    tally('forms')
    SKINS.set(ctx, skin)
    b.info.design = d
    b.info.shapes = shapes
    return { ground: end.ground, measure: end.measure }
  },
  // Colours chosen by rule from home, covering, blood, diet, defence and size (src/skin/palette.js), every
  // role of them; a design's own palette edits win, then any module's, role by role.
  skin(g, ctx) {
    const d = designOf(ctx), mod = SKINS.get(ctx) ?? {}
    // a module's covering (wet skin, a giant's hide) is the one the colours must suit
    const life = mod.covering ? { ...d, covering: mod.covering, skin: { ...d.skin, covering: mod.covering } } : d
    const rule = livingRoles(life, { planet: ctx.genome.planet, seed: hash(`wild/${d.seed}/colour`) })
    // a natural coat chosen for the animal's home (variety.js) holds while it lives there; edits still win
    const coat = d.skin?.coat && d.skin.coat.home === d.life?.home ? d.skin.coat.roles : {}
    return { ...d.skin, life: d, ...mod, palette: { ...rule, ...coat, ...d.skin?.palette, ...mod.palette } }
  }
})
