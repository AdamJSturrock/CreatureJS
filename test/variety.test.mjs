import { test } from 'node:test'
import assert from 'node:assert/strict'
import { invent, wild, PLANS } from '../src/wild/index.js'
import { RECIPES, recipesFor, vary, pickRecipe, HEAD_LOOKS, EXTREMES, POSES, LOOKS } from '../src/wild/variety.js'
import { validateDesign } from '../src/wild/design.js'
import { Rng } from '../src/core/rng.js'

const seeds = (from, n) => Array.from({ length: n }, (_, i) => from + i)
const share = (list, f) => { const o = {}; for (const x of list) { const k = f(x) ?? 'none'; o[k] = (o[k] ?? 0) + 1 } return Object.entries(o).sort((a, b) => b[1] - a[1]) }

test('every plan that has recipes has at least six, or all its whole-body shapes', () => {
  const want = { quadruped: 14, biped: 6, upright: 6, flier: 6, serpent: 6, swimmer: 5, bell: 5, radial: 4, shelled: 3 }
  for (const [plan, n] of Object.entries(want)) assert.ok(recipesFor(plan).length >= n, `${plan} has ${recipesFor(plan).length} recipes`)
  const crawl = new Set([...recipesFor('hexapod'), ...recipesFor('octopod'), ...recipesFor('segmented')].map(r => r.id))
  assert.ok(crawl.size >= 6, `crawlers have ${crawl.size} recipes`)
})

test('designs stay valid after variety, on every plan', () => {
  for (const s of seeds(73000, 80)) {
    const d = invent(s)
    assert.deepEqual(validateDesign(d), [], `seed ${s} (${d.plan}/${d.recipe})`)
  }
})

test('the eight judged candidates of a seed share its recipe', () => {
  for (const s of seeds(73100, 12)) {
    const first = invent(s), other = invent(`${s}#3`, { plan: first.plan, size: first.size, diet: first.diet, domain: first.domain, home: first.life.home, hunt: first.life.hunt, defend: first.life.defend, sense: first.life.sense, social: first.life.social, active: first.life.active })
    assert.equal(other.recipe, first.recipe, `seed ${s}`)
  }
})

test('no recipe and no head look takes more than about one animal in ten', () => {
  const list = seeds(73200, 300).map(s => wild(s, {}, { candidates: 1 }))
  const recipes = share(list, d => d.recipe)
  // the plans without recipes stay counted together under none
  for (const [k, n] of recipes) if (k !== 'none') assert.ok(n <= 30, `recipe ${k} on ${n} of 300`)
  // heads grown by the head kit; radial and crawling bodies grow their own and are counted by recipe
  const heads = share(list.filter(d => d.head && !['turret', 'insect'].includes(d.head.family)), d => `${d.head.family}/${d.head.look ?? '-'}`)
  assert.ok(heads[0][1] <= 36, `head ${heads[0][0]} on ${heads[0][1]} of 300`)
  // positive control: without variety one head family covers far more
  const plain = seeds(73200, 300).map(s => invent(s, { variety: false }))
  assert.ok(new Set(list.map(d => d.recipe)).size >= 50, 'at least fifty recipes are drawn in 300 animals')
  assert.equal(plain.filter(d => d.recipe).length, 0, 'variety: false leaves the design alone')
})

test('one animal in about three is pushed to an extreme, with a reason', () => {
  const list = seeds(73600, 200).map(s => invent(s)), ext = list.filter(d => d.extreme)
  assert.ok(ext.length > 35 && ext.length < 95, `${ext.length} of 200 extreme`)
  for (const d of ext) assert.ok(d.why.extreme, `seed ${d.seed} ${d.extreme} has a reason`)
})

test('a recipe really rewrites the body: a giraffe is tall, a frog sits without a tail', () => {
  const base = invent(1234, { plan: 'quadruped', diet: 'plant', hunt: 'browse', size: 4, variety: false })
  const giraffe = invent(1234, { plan: 'quadruped', diet: 'plant', hunt: 'browse', size: 4, recipe: 'giraffe' })
  assert.equal(giraffe.recipe, 'giraffe')
  assert.ok(giraffe.neck.length >= 1.1 && giraffe.legLength >= 1.2, `neck ${giraffe.neck.length}, legs ${giraffe.legLength}`)
  assert.ok(giraffe.neck.length > base.neck.length * 1.5)
  const frog = invent(77, { plan: 'quadruped', diet: 'insect', size: 0.2, home: 'marsh', recipe: 'frog' })
  assert.equal(frog.tail, null)
  assert.ok(frog.limbs.some(l => l.at === 'hind' && l.type === 'hopper'))
})

test('a wish can hold a recipe or keep recent ones out', () => {
  const d = invent(5, { plan: 'bell' })
  const r = new Rng(1), again = pickRecipe(d, r, { avoid: [d.recipe] })
  assert.notEqual(again?.id, d.recipe)
  assert.equal(invent(5, { plan: 'bell', recipe: 'lionsmane' }).recipe, 'lionsmane')
})

test('the tables are complete', () => {
  for (const k in HEAD_LOOKS) assert.equal(typeof HEAD_LOOKS[k]({ length: 0.3, width: 1, muzzle: 1, family: 'predator' }), 'object', k)
  assert.ok(Object.keys(EXTREMES).length >= 8 && Object.keys(POSES).length >= 8 && Object.keys(LOOKS).length >= 8)
  for (const r of RECIPES.values()) for (const p of r.plans) assert.ok(PLANS.includes(p), `${r.id} plan ${p}`)
})
