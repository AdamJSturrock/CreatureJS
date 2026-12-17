import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/wild/wild.js'
import { wild } from '../src/wild/judge.js'
import { validateDesign, wildGenome } from '../src/wild/design.js'
import { apply, replay, labelOf, COMMANDS, jobOf, limbKeys, partsOf, chainParts, rollKept, shelf, dropCommand } from '../src/editor/index.js'

const plant = d => grow(resolveGenome(wildGenome(d)))
const firstWith = (test, from = 300) => { for (let s = from; s < from + 200; s++) { const d = wild(s); if (test(d)) return d } throw new Error('no seed found') }
const hasWings = d => d.limbs?.some(l => jobOf(l) === 'wing') || d.modules?.some(u => /-wings$|^(skin-wing|four-wing)$/.test(u.id))
const quad = () => firstWith(d => d.plan === 'quadruped' && d.limbs.every(l => l.job === 'leg') && !d.modules.some(u => u.slot === 'whole'))

test('every command is documented and unknown ones fail softly', () => {
  for (const op of ['addLimbs', 'removeLimbs', 'moveLimb', 'bendJoint', 'setLength', 'setThickness', 'setJob', 'swapModule', 'addSegment', 'addOrnament', 'resize', 'setCovering', 'setPattern', 'paint', 'setTemper', 'setHome', 'mirror', 'randomize', 'keep']) assert.ok(COMMANDS[op], op)
  const d = wild(3), r = apply(d, { op: 'growWings' })
  assert.equal(r.design, d)
  assert.match(r.error, /no edit called/)
})

test('limb jobs are read from use', () => {
  assert.equal(jobOf({ job: 'leg', type: 'digitigrade', at: 'hind' }), 'leg')
  assert.equal(jobOf({ job: 'strike', type: 'raptorial', at: 'fore' }), 'arm')
  assert.equal(jobOf({ job: 'fly', type: 'wing', at: 'fore' }), 'wing')
  assert.equal(jobOf({ job: 'swim', type: 'flipper', at: 'fore' }), 'flipper')
  assert.equal(jobOf({ job: 'grasp', type: 'tentacle', at: 'arms' }), 'tentacle')
  assert.equal(jobOf({ job: 'grasp', type: 'raptorial', at: 'fore', as: 'tentacle' }), 'tentacle')
})

test('lifting the front feet makes hands, and the body stands on two legs (positive control on the grown plan)', () => {
  const d = quad(), before = plant(d)
  const footOf = (plan, name) => plan.contacts.some(c => plan.chains[c.chain].name.startsWith(name))
  assert.ok(footOf(before, 'fore'), 'a quadruped stands on its front feet')
  const r = apply(d, { op: 'setJob', part: 'fore', job: 'arm' })
  assert.ok(!r.error, r.error)
  assert.equal(r.design.plan, 'biped')
  assert.equal(jobOf(r.design.limbs.find(l => l.at === 'fore')), 'arm')
  assert.ok(r.notes.some(n => /two legs/.test(n)), r.notes.join(' '))
  const after = plant(r.design)
  assert.ok(!footOf(after, 'fore'), 'its hands no longer touch the ground')
  assert.ok(footOf(after, 'hind'))
  // and down again: the hands become feet
  const back = apply(r.design, { op: 'setJob', part: 'fore', job: 'leg' })
  assert.equal(back.design.plan, 'quadruped')
  assert.ok(footOf(plant(back.design), 'fore'))
})

test('a third pair of legs grows where it is placed and makes a six-legged walker', () => {
  const d = quad(), r = apply(d, { op: 'addLimbs', at: 0.5 })
  assert.ok(!r.error, r.error)
  assert.equal(r.design.plan, 'hexapod')
  assert.equal(r.design.legs, 6)
  assert.equal(r.part, 'mid')
  const plan = plant(r.design)
  assert.ok(plan.chains.some(c => c.name === 'mid.L') && plan.chains.some(c => c.name === 'mid.R'))
  const parts = chainParts(plan)
  assert.equal(parts[plan.chains.findIndex(c => c.name === 'mid.L')], 'mid')
  assert.equal(parts[plan.chains.findIndex(c => c.name === 'hind.R')], 'hind')
  // a pair dropped on top of another is pushed clear so the legs do not cross
  const m = apply(r.design, { op: 'moveLimb', part: 'mid', at: 0.97 })
  assert.ok(m.design.limbs.find(l => typeof l.at === 'number').at <= 0.86 + 1e-9)
  // the middle pair can be taken off again
  const gone = apply(r.design, { op: 'removeLimbs', part: 'mid' })
  assert.equal(gone.design.plan, 'quadruped')
})

test('longer legs lift the whole animal', () => {
  const d = quad(), hip = plan => { const c = plan.chains.find(x => x.name === 'hind.L'); return plan.joints[c.joints[0]].pos[1] / plan.size }
  const r = apply(d, { op: 'setLength', part: 'hind', by: 1.35 })
  assert.ok(r.design.legLength > d.legLength)
  assert.ok(hip(plant(r.design)) > hip(plant(d)) * 1.08, 'hips rise with the legs')
})

test('the animal stays able to live: the hind legs stay, big bodies get strong legs, homes must suit', async () => {
  const d = quad()
  const r = apply(d, { op: 'removeLimbs', part: 'hind' })
  assert.ok(r.error)
  assert.equal(r.design, d, 'a refused edit returns the design unchanged')
  const big = apply({ ...d, legLength: 1.2, limbs: d.limbs.map(l => ({ ...l, thick: 0.6 })) }, { op: 'resize', size: 40 })
  assert.ok(big.design.limbs.every(l => l.thick > 0.6), 'thicker legs')
  assert.ok(big.notes.some(n => /Thickened/.test(n)), big.notes.join(' '))
  assert.ok(d.domain === 'sea' || apply(d, { op: 'setHome', home: 'abyss' }).error)
  const { HOMES } = await import('../src/wild/index.js')
  const other = Object.keys(HOMES).find(h => h !== d.life.home && HOMES[h].domains[d.domain])
  const moved = apply(d, { op: 'setHome', home: other })
  assert.equal(moved.design.life.home, other)
})

test('every command on fresh seeds gives a design that validates and grows, and never touches its input', () => {
  const cmds = d => {
    const keys = limbKeys(d), limb = keys[0]
    return [
      { op: 'addLimbs' }, { op: 'removeLimbs', part: keys[keys.length - 1] }, { op: 'moveLimb', part: keys.find(k => k.startsWith('mid')) ?? limb, at: 0.4 },
      { op: 'bendJoint', part: limb, value: 0.7 }, { op: 'bendJoint', part: 'tail', by: 0.3 }, { op: 'bendJoint', part: 'neck', value: 0.2 },
      { op: 'setLength', part: 'neck', by: 1.3 }, { op: 'setLength', part: 'tail', by: 0.7 }, { op: 'setLength', part: 'body', by: 1.2 }, { op: 'setLength', part: 'head', by: 1.2 },
      { op: 'setThickness', part: limb, by: 1.3 }, { op: 'setThickness', part: 'body', by: 0.8 },
      { op: 'setJob', part: keys.find(k => k !== 'hind') ?? limb, job: 'wing' }, { op: 'addSegment', count: 1 }, { op: 'addSegment', count: -1 },
      { op: 'addOrnament', kind: 'horns' }, { op: 'addOrnament', kind: 'sail' }, { op: 'resize', by: 3 }, { op: 'setCovering', covering: 'fur' },
      { op: 'setPattern', pattern: 'stripes' }, { op: 'paint', scheme: 'dusk' }, { op: 'setTemper', value: 0.9 }, { op: 'setHome', home: 'desert' },
      { op: 'mirror', part: limb, on: false }, { op: 'randomize', part: 'head' }, { op: 'randomize', part: 'skin' }, { op: 'keep', part: 'head' }
    ]
  }
  let applied = 0
  for (let s = 700; s < 712; s++) {
    const d = wild(s), frozen = JSON.stringify(d)
    for (const c of cmds(d)) {
      const r = apply(d, c)
      assert.equal(JSON.stringify(d), frozen, `${c.op} must not change its input`)
      if (r.error) { assert.equal(r.design, d); continue }
      assert.deepEqual(validateDesign(r.design), [], `seed ${s} ${c.op}`)
      applied++
    }
    // the whole list in a row still grows
    const all = replay(d, cmds(d))
    assert.ok(plant(all.design).joints.length > 5, `seed ${s} grows after every edit`)
  }
  assert.ok(applied > 150, `most commands apply (${applied})`)
})

test('replay is deterministic and labels read as words', () => {
  const d = quad(), list = [{ op: 'addLimbs' }, { op: 'setJob', part: 'fore', job: 'arm' }, { op: 'randomize', part: 'tail', seed: 4 }, { op: 'setLength', part: 'neck', by: 1.2 }]
  assert.equal(JSON.stringify(replay(d, list).design), JSON.stringify(replay(d, list).design))
  assert.equal(labelOf({ op: 'setLength', part: 'neck', by: 1.2 }, d), 'Longer neck')
  assert.equal(labelOf({ op: 'setJob', part: 'fore', job: 'arm' }, d), 'Front legs become arms')
})

test('one side of a pair can be shaped alone, and joined again', () => {
  const d = quad(), split = apply(d, { op: 'mirror', part: 'fore', on: false })
  assert.deepEqual(limbKeys(split.design).filter(k => k.startsWith('fore')), ['fore.L', 'fore.R'])
  const fat = apply(split.design, { op: 'setThickness', part: 'fore.L', by: 1.4 })
  const [L, R] = fat.design.limbs.filter(l => l.at === 'fore')
  assert.ok(L.thick > R.thick)
  const joined = apply(fat.design, { op: 'mirror', part: 'fore.L', on: true })
  assert.deepEqual(limbKeys(joined.design).filter(k => k.startsWith('fore')), ['fore'])
})

test('rolling keeps the kept parts and changes the rest', () => {
  const d = quad(), kept = apply(d, { op: 'keep', part: 'head' }).design
  const a = rollKept(kept, 'roll-a').design, b = rollKept(kept, 'roll-b').design
  assert.deepEqual(a.head, d.head)
  assert.deepEqual(b.head, d.head)
  assert.notEqual(JSON.stringify(a.skin) + a.size, JSON.stringify(b.skin) + b.size, 'the rest changes')
  assert.deepEqual(validateDesign(a), [])
  // keeping the legs keeps the body plan
  const legs = apply(d, { op: 'keep', part: 'hind' }).design, c = rollKept(legs, 'roll-c').design
  assert.equal(c.plan, d.plan)
  assert.deepEqual(c.limbs.find(l => l.at === 'hind').type, d.limbs.find(l => l.at === 'hind').type)
  assert.deepEqual(c.keep, ['hind'])
  assert.ok(plant(c).joints.length > 5)
})

test('the shelf offers parts grown on this animal, and a dropped pair roots where it lands', () => {
  const d = quad(), items = shelf(d)
  assert.ok(items.length > 10)
  for (const it of items.slice(0, 12)) assert.deepEqual(validateDesign(it.design), [], it.id)
  const pair = items.find(i => i.id === 'limbs:leg')
  const r = apply(d, dropCommand(pair, { at: 0.3 }))
  assert.ok(Math.abs(r.design.limbs.find(l => typeof l.at === 'number').at - 0.3) < 0.02)
  assert.ok(partsOf(d).some(p => p.key === 'hind' && p.job === 'leg'))
})

test('upright animals: legs, arms and lean are pulled from the body plan, and four arms can grow', () => {
  const d = firstWith(x => x.plan === 'upright' && !x.body?.arms2, 1)
  assert.ok(partsOf(d).some(p => p.key === 'legs' && p.job === 'leg'))
  const plan0 = plant(d), long = apply(d, { op: 'setLength', part: 'legs', by: 1.25 })
  assert.ok(long.design.body.legs > d.body.legs)
  const knee = plan => { const c = plan.chains.find(x => x.name === 'leg.L'); return plan.joints[c.joints[0]].pos[1] / plan.size }
  assert.notEqual(knee(plant(long.design)).toFixed(3), knee(plan0).toFixed(3), 'the hips move when the legs grow')
  const four = apply(d, { op: 'addLimbs', job: 'arm' })
  assert.equal(four.design.body.arms2, true)
  assert.ok(plant(four.design).chains.some(c => c.name === 'arm2.L'))
  assert.equal(chainParts(plan0)[plan0.chains.findIndex(c => c.name === 'leg.R')], 'legs')
  assert.ok(apply(d, { op: 'setJob', part: 'arms', job: 'leg' }).error)
})

test('an edit that does not show says why, and a crowded body names what to take off (positive control on grown plans)', async () => {
  const { explain, remedy, shapeSig } = await import('../src/editor/index.js')
  const { MODULES, rollParams } = await import('../src/wild/modules/index.js')
  const { Rng } = await import('../src/core/rng.js')
  const d = quad(), crowd = JSON.parse(JSON.stringify(d))
  // pack the body with dressing modules until its ornaments no longer fit
  for (const [slot, id] of [['covering', 'giant-hide'], ['organ', 'drapes'], ['torso', 'massif'], ['head', 'heavy-brow']]) {
    if (!MODULES.has(id)) continue
    crowd.modules = (crowd.modules ?? []).filter(u => u.slot !== slot).concat({ slot, id, params: rollParams(MODULES.get(id), new Rng(1)) })
  }
  const base = plant(crowd), r = apply(crowd, { op: 'addOrnament', kind: 'crest' }), after = plant(r.design)
  if (shapeSig(base) === shapeSig(after)) {
    const why = explain(r.design, base, after, { op: 'addOrnament', kind: 'crest' })
    assert.ok(why && !/Too small/.test(why), why)
    assert.ok(remedy(r.design, after), 'names a module to take off')
    const { makeRoom } = await import('../src/editor/index.js')
    const room = makeRoom(r.design, plant)
    assert.ok(room.notes.length, 'it took something off')
    // with room made the crest shows, or the bare body itself is full and the Studio says so
    if (shapeSig(room.plan) === shapeSig(base)) assert.match(explain(room.design, base, room.plan, { op: 'addOrnament', kind: 'crest' }), /No room/)
  }
  // a visible edit explains nothing
  const legs = apply(d, { op: 'setLength', part: 'hind', by: 1.3 })
  assert.equal(explain(legs.design, plant(d), plant(legs.design)), null)
})

test('wings, arms and legs on every kind of walker either grow or say what would', async () => {
  for (const plan of ['quadruped', 'biped', 'hexapod', 'octopod', 'centaur', 'segmented', 'flier', 'upright']) {
    const d = firstWith(x => x.plan === plan, 900)
    for (const job of ['wing', 'arm', 'leg']) {
      const r = apply(d, { op: 'addLimbs', job })
      if (r.error) { assert.ok(r.error.length < 140 && /;/.test(r.error), `${plan} ${job}: ${r.error}`); continue }
      assert.ok(r.changed, `${plan} ${job}`)
      if (job === 'wing') assert.ok(hasWings(r.design), `${plan} has wings`)
    }
  }
  // the lead's two: a six-legged arthropod and a four-legged runner both take wings
  const six = firstWith(x => x.plan === 'hexapod' && x.modules.some(u => u.id === 'arthropod'), 900)
  const wings = apply(six, { op: 'addLimbs', at: 0.8, job: 'wing' })
  assert.ok(!wings.error && wings.design.modules.some(u => ['four-wing', 'skin-wing'].includes(u.id)), wings.error)
  const runner = quad(), w2 = apply(runner, { op: 'addLimbs', at: 0.8, job: 'wing' })
  assert.ok(!w2.error && hasWings(w2.design), w2.error)
  // the runner keeps its four legs and grows wings on its back
  assert.equal(w2.design.limbs.filter(l => jobOf(l) === 'leg').length, 2)
  const { makeRoom } = await import('../src/editor/index.js')
  const { explain } = await import('../src/editor/index.js')
  const fitted = makeRoom(w2.design, plant)
  if (!fitted.plan.chains.some(c => c.role === 'wing')) assert.match(explain(fitted.design, plant(runner), fitted.plan, { op: 'addLimbs', job: 'wing' }) ?? '', /No room/, 'wings grow, or it says there is no room')
  assert.notEqual(plant(w2.design).chains.length, plant(runner).chains.length)
})

test('the survey: every Add button on one animal of every body plan works or says why not', async () => {
  const { surveyEdits } = await import('../src/editor/index.js')
  const { PLANS } = await import('../src/wild/index.js')
  const designs = PLANS.map(p => { try { return firstWith(x => x.plan === p, 1200) } catch { return null } }).filter(Boolean)
  assert.ok(designs.length >= 10, `animals of ${designs.length} plans`)
  const rows = surveyEdits(designs, plant, { jobs: false })
  const broken = rows.filter(r => r.result === 'broken')
  assert.deepEqual(broken.map(r => `${r.animal}: ${r.action}: ${r.message}`), [])
  assert.ok(rows.filter(r => r.result === 'works').length > rows.length * 0.35, 'most adds work')
})
