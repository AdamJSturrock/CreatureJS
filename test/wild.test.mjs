import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveGenome, grow } from '../src/genome/genome.js'
import {
  invent, wild, judge, sketch, novelty, validateDesign, describeDesign, wildGenome, PLANS, HOMES,
  defineModule, MODULES, pickModule, rollParams, checkUse, kin, breed, evolve, planet, worldFit
} from '../src/wild/index.js'
import { Rng } from '../src/core/rng.js'

test('the same seed invents the same animal', () => {
  assert.deepEqual(invent(42), invent(42))
  assert.deepEqual(wild(42), wild(42))
  assert.notDeepEqual(invent(42), invent(43))
})

test('every body plan, domain and many homes turn up across seeds', () => {
  const plans = new Set(), domains = new Set(), homes = new Set()
  for (let s = 0; s < 400; s++) { const d = invent(s); plans.add(d.plan); domains.add(d.domain); homes.add(d.life.home) }
  for (const p of PLANS) assert.ok(plans.has(p), `no ${p} in 400 seeds`)
  for (const k of ['land', 'marsh', 'sea', 'air', 'burrow']) assert.ok(domains.has(k), `no ${k} animal`)
  assert.ok(homes.size >= Object.keys(HOMES).length - 2)
})

test('wishes hold life fields fixed', () => {
  const d = invent(5, { plan: 'serpent', domain: 'sea', diet: 'meat' })
  assert.equal(d.plan, 'serpent'); assert.equal(d.domain, 'sea'); assert.equal(d.diet, 'meat')
  assert.equal(wild(5, { plan: 'radial' }).plan, 'radial')
})

test('invented designs are valid and every plan grows', () => {
  const seen = new Map()
  for (let s = 0; s < 300 && seen.size < PLANS.length; s++) {
    const d = wild(s)
    assert.deepEqual(validateDesign(d), [], `seed ${s}`)
    if (seen.has(d.plan)) continue
    seen.set(d.plan, s)
    const plan = grow(resolveGenome(wildGenome(d)))
    assert.ok(plan.joints.length > 5, `${d.plan} grew joints`)
    assert.ok(plan.chains.some(c => c.role === 'spine' || c.role === 'bell'), `${d.plan} has a trunk`)
    assert.ok(Number.isFinite(plan.bounds.max[1]) && plan.bounds.max[1] > plan.bounds.min[1])
  }
  assert.equal(seen.size, PLANS.length, `plans grown: ${[...seen.keys()].join(', ')}`)
})

test('a genome with only a seed grows a wild animal from its judged design', () => {
  const plan = grow(resolveGenome({ clade: 'wild', seed: 9 }))
  assert.equal(plan.info.design.plan, wild(9).plan)
})

test('the judge: a biped whose weight is far ahead of its hips topples', () => {
  const d = invent(1, { plan: 'biped' })
  const ok = judge(d)
  const bad = structuredClone(d)
  bad.neck.length = 1.3; bad.neck.rise = 0.15; bad.head.length = 0.6; bad.tail = null
  const v = judge(bad)
  assert.ok(v.parts.stand < ok.parts.stand, `stand ${v.parts.stand} should fall below ${ok.parts.stand}`)
  assert.ok(v.flags.includes('topples'))
})

test('the judge: stilts that carry a huge body are spindly', () => {
  const d = invent(3, { plan: 'quadruped' })
  const big = structuredClone(d)
  big.size = 30; big.legLength = 1.6; for (const l of big.limbs) l.type = 'stilt'
  const v = judge(big)
  assert.ok(v.flags.includes('spindly'))
  assert.ok(v.parts.stand < 0.6)
})

test('the judge is fast enough to choose among candidates', () => {
  wild(-1)
  // the fastest of three runs, so a busy machine does not fail it
  let best = Infinity
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now()
    for (let s = 0; s < 20; s++) wild(s + k * 100)
    best = Math.min(best, (performance.now() - t0) / 20 / 8)
  }
  assert.ok(best < 3, `${best.toFixed(2)} ms per candidate`)
})

test('wild() picks the best of its candidates', () => {
  for (const s of [3, 8, 21]) {
    const d = wild(s), best = judge(d).score
    for (let k = 1; k < 8; k++) {
      const c = invent(`${s}#${k}`, { ...d.life, plan: d.plan, domain: d.domain, size: invent(s).size, diet: d.diet })
      assert.ok(judge(c).score <= best + 1e-9)
    }
  }
})

test('novelty is lower for a shape that crowds the common ones', () => {
  const common = invent('pool/0')
  const odd = structuredClone(common)
  odd.legLength = 2.4; if (odd.neck) odd.neck.length = 1.4; if (odd.tail) odd.tail.length = 2.5
  assert.ok(novelty(odd) > novelty(common), `${novelty(odd)} vs ${novelty(common)}`)
  assert.ok(novelty(common) < 1)
})

test('sketch: walkers have feet and the trunk is above them', () => {
  const s = sketch(invent(2, { plan: 'quadruped' }))
  assert.ok(s.feet.length >= 2)
  assert.ok(s.segs.find(x => x.kind === 'trunk').a[0] > 0.2)
})

test('validateDesign explains what is wrong', () => {
  const d = structuredClone(wild(4))
  assert.deepEqual(validateDesign(d), [])
  d.plan = 'dragon'; d.size = 500
  const p = validateDesign(d)
  assert.ok(p.some(x => x.includes('plan "dragon"')))
  assert.ok(p.some(x => x.includes('size is 500')))
})

test('describeDesign gives the home and the reasons', () => {
  const d = wild(6), text = describeDesign(d)
  assert.ok(text.includes(HOMES[d.life.home].about))
  assert.ok(text.length > 60)
  assert.ok(Object.values(d.why).filter(Boolean).length >= 2)
})

test('module registry: checks modules and picks by fit', () => {
  assert.throws(() => defineModule({ id: 'bad', slot: 'wing', fits: () => 1, grow() {} }), /unknown slot/)
  assert.throws(() => defineModule({ id: 'Bad Name', slot: 'tail', fits: () => 1, grow() {} }), /lower case/)
  const m = defineModule({ id: 'test-tail-only-sea', slot: 'tail', fits: d => d.domain === 'sea' ? 1 : 0, params: { length: [0.5, 1], kind: ['a', 'b'], n: { int: [2, 4] } }, grow() {} })
  assert.equal(MODULES.get('test-tail-only-sea'), m)
  const p = rollParams(m, new Rng(1))
  assert.ok(p.length >= 0.5 && p.length <= 1 && ['a', 'b'].includes(p.kind) && [2, 3, 4].includes(p.n))
  assert.deepEqual(checkUse({ slot: 'tail', id: m.id, params: p }), [])
  assert.ok(checkUse({ slot: 'tail', id: m.id, params: { length: 3 } }).length)
  // a module that never fits land is never picked for a land animal
  for (let s = 0; s < 30; s++) assert.notEqual(pickModule('tail', { domain: 'land' }, new Rng(s), { exclude: [...MODULES.keys()].filter(k => k !== m.id) })?.id, m.id)
  assert.equal(pickModule('tail', { domain: 'sea' }, new Rng(1), { exclude: [...MODULES.keys()].filter(k => k !== m.id) }).id, m.id)
  MODULES.delete(m.id)
})

test('kin are one species', () => {
  const d = wild(10), family = kin(d, 5)
  assert.equal(family.length, 5)
  for (const k of family) {
    assert.equal(k.plan, d.plan); assert.equal(k.head.family, d.head.family); assert.equal(k.skin.scheme, d.skin.scheme)
    assert.ok(Math.abs(k.size / d.size - 1) < 0.35)
    assert.deepEqual(validateDesign(k), [])
  }
  assert.notDeepEqual(family[0], family[1])
})

test('breeding two designs gives a valid child with parts of both', () => {
  let mixed = 0
  for (let s = 0; s < 12; s++) {
    const a = wild(20 + s), b = wild(40 + s), c = breed(a, b, { seed: s })
    assert.deepEqual(validateDesign(c), [])
    assert.ok([a.plan, b.plan].includes(c.plan))
    const other = c.plan === a.plan ? b : a
    if (JSON.stringify(c.head) === JSON.stringify(other.head) || JSON.stringify(c.skin) === JSON.stringify(other.skin)) mixed++
  }
  assert.ok(mixed > 0, 'children take some parts from the other parent')
})

test('evolution under strong gravity shortens or thickens legs', () => {
  const d = wild(31, { plan: 'quadruped' }), world = { gravity: 2.4 }
  const { design, history } = evolve(d, { generations: 8, world })
  assert.equal(history.length, 8)
  assert.ok(worldFit(design, world) >= worldFit(d, world))
  const slender = x => x.legLength / (x.limbs.filter(l => l.job === 'leg').reduce((m, l) => m + l.thick, 0) / x.limbs.filter(l => l.job === 'leg').length)
  assert.ok(slender(design) <= slender(d) + 1e-9, `${slender(design)} vs ${slender(d)}`)
})

test('a planet shares its ancestor', () => {
  const p = planet('test-world', { count: 6, world: {} })
  assert.equal(p.species.length, 6)
  for (const d of p.species) {
    assert.deepEqual(validateDesign(d), [])
    if (!d.head.stalks && d.head.family !== 'insect') assert.equal(d.head.pairs, p.ancestry.eyes)
  }
  assert.ok(new Set(p.species.map(d => d.plan)).size >= 3, 'a fauna, not one shape')
})

test('a seed-only wild genome grows at the size its design asks for', () => {
  for (const s of [703, 9]) {
    const want = wild(s).size, got = resolveGenome({ seed: s }).size
    assert.ok(got / want > 0.75 && got / want < 1.33, `seed ${s}: design ${want} m, grown ${got} m`)
  }
  assert.equal(resolveGenome({ seed: 5 }).clade, 'wild')
})

test('the shape budget leaves off a module that would take a body past it', async () => {
  const { BUDGET } = await import('../src/wild/wild.js')
  const lumps = n => ({ fits: () => 0, slot: 'organ', grow(b, parts) { for (let i = 0; i < n; i++) b.mass({ on: parts.body.spine, at: parts.body.spine.point(i / n), r: 0.01 }) } })
  const body = n => ({ slot: 'whole', fits: () => 0, grow(b) {
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [[0, 0.3, -0.5], [0, 0.3, 0.5]], radius: 0.1 })
    for (let i = 0; i < n; i++) b.mass({ on: spine, at: spine.point(i / n), r: 0.05 })
    return { body: { spine } }
  } })
  defineModule({ id: 'test-lumps', ...lumps(10) })
  defineModule({ id: 'test-full', ...body(BUDGET.masses - 5) })
  defineModule({ id: 'test-room', ...body(20) })
  const d = structuredClone(wild(4122, { plan: 'quadruped', size: 15 }))
  const on = whole => { const x = structuredClone(d); x.modules = [{ slot: 'whole', id: whole, params: {} }, { slot: 'organ', id: 'test-lumps', params: {} }]; return grow(resolveGenome(wildGenome(x))) }
  const full = on('test-full'), room = on('test-room')
  assert.ok(full.info.shapes.find(x => x.by === 'module:test-lumps').dropped, 'ten more on a nearly full body are left off')
  assert.ok(full.masses.length <= BUDGET.masses)
  // positive control: the same module on a body with room is kept
  assert.equal(room.info.shapes.find(x => x.by === 'module:test-lumps').masses, 10)
  for (const id of ['test-lumps', 'test-full', 'test-room']) MODULES.delete(id)
})

test('every wild animal carries a full palette chosen by rule, and design edits win', () => {
  for (const s of [12, 4122]) {
    const p = grow(resolveGenome({ seed: s }))
    assert.ok(Object.keys(p.skin.palette).length >= 12, `${Object.keys(p.skin.palette).length} roles`)
  }
  const d = structuredClone(wild(12)), a = grow(resolveGenome(wildGenome(d)))
  d.skin.palette = { accent: 0x123456 }
  const b = grow(resolveGenome(wildGenome(d)))
  assert.equal(b.skin.palette.accent, 0x123456)
  assert.equal(b.skin.palette.dorsal, a.skin.palette.dorsal)
  // positive control: a different home gives different colours
  const sea = structuredClone(d); sea.home = 'abyss'; sea.life = { ...sea.life, home: 'abyss' }; delete sea.skin.palette
  assert.notEqual(grow(resolveGenome(wildGenome(sea))).skin.palette.dorsal, a.skin.palette.dorsal)
})

test('upright animals stand over their pelvis, have hands with thumbs, and stay one piece', async () => {
  const { topology } = await import('../tools/gate.mjs')
  const { buildBody } = await import('../src/body/build.js')
  const { UPRIGHT_FORMS } = await import('../src/wild/upright.js')
  for (const form of Object.keys(UPRIGHT_FORMS)) {
    const d = wild(2, { plan: 'upright', form })
    assert.equal(d.body.form, form)
    assert.deepEqual(validateDesign(d), [])
    const p = grow(resolveGenome(wildGenome(d))), spine = p.chains.find(c => c.name === 'spine')
    const pelvis = spine.point(0), top = spine.point(1)
    // the spine stands: it rises far more than it leans
    assert.ok(top[1] - pelvis[1] > 2 * Math.abs(top[2] - pelvis[2]), `${form} spine stands`)
    assert.ok(p.sockets['hand.L'] && p.sockets['hand.R'], `${form} has hands`)
    assert.ok(p.chains.some(c => /thumb/.test(c.name)), `${form} has thumbs`)
    assert.ok(p.masses.length <= 60 && p.carves.length <= 60, `${form} ${p.masses.length}/${p.carves.length} shapes`)
    assert.ok(p.joints.length <= 96, `${form} ${p.joints.length} joints`)
    if (form === 'fourarm') assert.ok(p.chains.some(c => c.name === 'arm2.L'))
  }
  // one piece: no tunnel through the flesh at herd quality, for two builds that used to have them
  for (const form of ['bear', 'bird']) {
    const p = grow(resolveGenome(wildGenome(wild(1, { plan: 'upright', form })))), t = topology(buildBody(p, 'herd'), p)
    assert.equal(t.tunnels, 0, `${form} tunnels`)
  }
})

test('a whole module over the shape budget is grown lean, then gives way to the plan grower', async () => {
  const { BUDGET } = await import('../src/wild/wild.js')
  let leanSeen = false
  defineModule({ id: 'test-heavy-bell', slot: 'whole', fits: () => 0, grow(b, parts, d, ctx) {
    if (ctx.lean) leanSeen = true
    const spine = b.chain({ name: 'bell', role: 'bell', joints: 3, points: [[0, 1, 0], [0, 1.4, 0]], radius: 0.3 })
    for (let i = 0; i < BUDGET.masses + 20; i++) b.mass({ on: spine, at: spine.point(i / 80), r: 0.05 })
    return { body: { spine } }
  } })
  const d = structuredClone(wild(3, { plan: 'bell' }))
  d.modules = [{ slot: 'whole', id: 'test-heavy-bell', params: {} }]
  const p = grow(resolveGenome(wildGenome(d)))
  assert.ok(leanSeen, 'the module was asked to grow lean')
  assert.ok(p.masses.length <= BUDGET.masses && p.carves.length <= BUDGET.carves)
  assert.ok(p.info.shapes.some(x => x.by === 'module:test-heavy-bell' && x.dropped))
  assert.ok(p.info.shapes.some(x => x.by === 'plan:bell'), 'the plan grower made the body')
  MODULES.delete('test-heavy-bell')
})

test('the bell grown by the plan is one piece', async () => {
  const { topology } = await import('../tools/gate.mjs'), { buildBody } = await import('../src/body/build.js')
  const d = structuredClone(wild(10009, { plan: 'bell' })); d.modules = []
  const p = grow(resolveGenome(wildGenome(d))), t = topology(buildBody(p, 'herd'), p)
  assert.equal(t.loose, 0); assert.equal(t.tunnels, 0)
})

test('shelled animals: a tortoise under a dome with a flat underside, a snail under a coil, both one piece', async () => {
  const { topology } = await import('../tools/gate.mjs'), { buildBody } = await import('../src/body/build.js')
  const t = wild(8, { plan: 'shelled', form: 'tortoise' }), s = wild(8, { plan: 'shelled', form: 'snail' })
  assert.equal(t.body.form, 'tortoise'); assert.equal(s.body.form, 'snail')
  assert.deepEqual(validateDesign(t), []); assert.deepEqual(validateDesign(s), [])
  for (const d of [t, s]) {
    const p = grow(resolveGenome(wildGenome(d))), mesh = buildBody(p, 'herd'), topo = topology(mesh, p)
    assert.equal(topo.tunnels, 0, `${d.body.form} tunnels`); assert.equal(topo.loose, 0, `${d.body.form} loose`)
    assert.ok(p.masses.length <= 60 && p.carves.length <= 60, `${d.body.form} ${p.masses.length}/${p.carves.length}`)
    assert.ok(p.info.shell?.withdraw?.length >= 3, 'it knows what it can draw inside')
    // nothing of the body lies under the ground
    let low = Infinity
    for (let v = 1; v < mesh.position.length; v += 3) low = Math.min(low, mesh.position[v])
    assert.ok(low > -0.02 * p.size, `${d.body.form} lowest vertex ${low}`)
  }
  // the snail's eyes are on stalks
  const ps = grow(resolveGenome(wildGenome(s)))
  assert.equal(ps.parts.filter(x => x.kind === 'eye').length, 2)
  assert.ok(ps.chains.some(c => c.role === 'stalk'))
})
