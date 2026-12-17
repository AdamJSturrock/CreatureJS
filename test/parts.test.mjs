import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { buildBody, QUALITY } from '../src/body/build.js'
import { PARTS } from '../src/body/parts/index.js'
import { SLOT } from '../src/body/sink.js'

// A small four-legged body with a neck, head, jaw, tail, a tentacle tube and a three-fingered wing.
function body(add) {
  const b = new PlanBuilder({ genome: { seed: 9 } })
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [[0, 0.6, -0.45], [0, 0.65, 0], [0, 0.62, 0.42]], radius: [0.13, 0.16, 0.15], width: 0.9 })
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: [[0, 0.66, 0.42], [0, 0.78, 0.58], [0, 0.86, 0.7]], radius: [0.11, 0.08, 0.07], blend: 0.1 })
  const head = b.chain({ name: 'head', role: 'head', on: neck, at: 1, points: [[0, 0.87, 0.7], [0, 0.88, 0.82], [0, 0.84, 0.98]], radius: [0.08, 0.07, 0.04], blend: 0.04 })
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.2, points: [[0, 0.84, 0.74], [0, 0.8, 0.86], [0, 0.79, 0.96]], radius: [0.045, 0.035, 0.022], width: 1.2, height: 0.6, blend: 0.02 })
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 5, points: [[0, 0.6, -0.45], [0, 0.55, -0.9], [0, 0.48, -1.3]], radius: [0.09, 0.045, 0.012], blend: 0.1 })
  const legs = []
  b.pair((s, n) => {
    for (const [t, z] of [[0.08, -0.35], [0.9, 0.35]]) {
      const c = b.chain({ name: (z < 0 ? 'hind' : 'fore') + n, role: 'leg', on: spine, at: t, points: [[s * 0.1, 0.58, z], [s * 0.12, 0.34, z + 0.05], [s * 0.12, 0.12, z - 0.02], [s * 0.12, 0.03, z + 0.04]], radius: [0.08, 0.05, 0.035, 0.03], blend: 0.08 })
      b.foot(c, { radius: 0.03 }); legs.push(c)
    }
  })
  const arm = b.chain({ name: 'tentacle', role: 'tentacle', on: spine, at: 0.6, build: 'sweep', joints: 6, points: [[0, 0.48, 0.1], [0.05, 0.3, 0.25], [0, 0.22, 0.5]], radius: [0.035, 0.022, 0.008] })
  const wing = b.chain({ name: 'wing', role: 'wing', on: spine, at: 0.8, build: 'sweep', points: [[0.1, 0.72, 0.25], [0.4, 0.85, 0.2], [0.7, 0.8, 0.3]], radius: [0.03, 0.02, 0.014] })
  const fingers = [[0.95, 0.8, 0.1], [0.85, 0.7, -0.3]].map((p, i) => b.chain({ name: 'finger' + i, role: 'digit', on: wing, at: 1, build: 'sweep', points: [[0.7, 0.8, 0.3], p], radius: [0.01, 0.003] }))
  add({ b, spine, neck, head, jaw, tail, legs, arm, wing, fingers })
  const plan = b.finish({ size: 2 })
  plan.skin = {}
  return plan
}

// One of every kind, with the fields a clade would give.
const ALL = ({ b, spine, neck, head, jaw, tail, legs, arm, wing, fingers }) => {
  b.part('horn', { on: head, t: 0.15, theta: 0.6, length: 0.25, radius: 0.025, lean: -1, curve: 1.5, twist: 0.8, ridge: 0.1, ridges: 8 })
  b.part('horn', { on: head, t: 0.15, theta: -0.6, length: 0.3, radius: 0.02, branches: 2 })
  b.part('horn', { on: head, t: 0.9, theta: 0, length: 0.2, radius: 0.025, lean: 1.3, flat: 1.5, flare: 1, fork: true })
  b.part('spike', { on: spine, t: 0.5, theta: 1.2, length: 0.06, radius: 0.01 })
  b.part('spine', { on: spine, t: 0.6, theta: 0, length: 0.1, radius: 0.015 })
  b.part('tusk', { on: jaw, t: 0.7, theta: 0.9, length: 0.1, radius: 0.012, bend: [0, 1, 0] })
  b.part('claw', { on: legs[0], at: [0.12, 0.035, -0.26], dir: [0, -0.2, 1], bend: [0, -1, 0], length: 0.05, radius: 0.01, joint: legs[0].tip })
  b.part('nail', { on: legs[1], at: [0.12, 0.05, 0.42], dir: [0, 0.1, 1], length: 0.03, radius: 0.012 })
  b.part('tooth', { on: jaw, t: 0.6, theta: 0.5, dir: [0, 1, 0.2], length: 0.02, radius: 0.006 })
  b.part('hoof', { on: legs[2], radius: 0.04, length: 0.05, toes: 2 })
  b.part('quills', { on: tail, from: 0.1, to: 0.6, rows: 2, count: 6, length: 0.06, radius: 0.005 })
  b.part('plate', { on: spine, t: 0.3, theta: 0.9, length: 0.15, width: 0.12, keel: 1, scallop: 0.2 })
  b.part('plateRow', { on: tail, from: 0.05, to: 0.7, count: 5, width: 0.1, thickness: 0.015 })
  b.part('shell', { on: spine, from: 0.1, to: 0.6, span: 1.2, ridges: 3, segments: 4, serrate: 6 })
  b.part('wingCase', { on: spine, from: 0.55, to: 0.95, span: 1.1 })
  b.part('beak', { on: head, t: 0.7, length: 0.15 })
  b.part('beak', { on: jaw, t: 0.6, length: 0.1, lower: true })
  b.part('mandible', { on: head, at: [0.02, 0.83, 0.98], dir: [0.5, 0, 1], bend: [-1, 0, 0], length: 0.08, radius: 0.012 })
  b.part('casque', { on: head, from: 0.1, to: 0.6, height: 0.08 })
  b.part('casque', { on: head, from: 0.2, to: 0.9, height: 0.15, lattice: 8, theta: 0.3 })
  b.part('membrane', { on: wing, edges: [{ chain: wing.id }, ...fingers.map(f => ({ chain: f.id })), { chain: spine.id, from: 0.95, to: 0.4, theta: 1.3 }], veins: 2, windows: 2 })
  b.part('fin', { on: spine, from: 0.1, to: 0.9, theta: 0, height: [0.05, 0.15, 0.05], pleats: 4 })
  b.part('fan', { on: spine, t: 0.7, theta: -1.9, length: 0.15, rays: 5 })
  b.part('frill', { on: neck, t: 0.9, length: 0.15, rays: 7 })
  b.part('frill', { on: neck, from: 0.2, to: 0.9, length: [0.03, 0.12, 0.05] })
  b.part('ear', { on: head, t: 0.1, theta: 1.1, length: 0.15, width: 0.08 })
  b.part('gill', { on: neck, t: 0.8, theta: -1.5, count: 3, length: 0.1 })
  b.part('tuft', { on: neck, from: 0, to: 1, theta: 0, spread: 1.4, length: 0.12, count: 30 })
  b.part('tendril', { on: jaw, t: 0.7, theta: Math.PI, spread: 1.4, count: 12, length: 0.2, radius: 0.004, glow: true })
  b.part('tendril', { on: neck, from: 0.2, to: 0.8, theta: Math.PI, spread: 1, count: 8, length: 0.1 })
  b.part('feather', { on: spine, from: 0.2, to: 0.5, theta: -1.4, spread: 1, length: 0.06, count: 20 })
  b.part('feather', { on: wing, flight: true, theta: -1.6, length: [0.25, 0.15], count: 6 })
  for (const type of ['bead', 'trumpet', 'pod', 'barnacle', 'papilla', 'lichen', 'lure']) b.part('growths', { on: spine, type, from: 0.1, to: 0.9, theta: -1.2, spread: 0.8, size: 0.015, count: 8 })
  b.part('suckers', { on: arm, theta: Math.PI })
  b.part('exo', { on: legs[3], spines: [0, 2, 2] })
  b.part('molars', { on: jaw, theta: Math.PI * 0.5, count: 4 })
}

const trisOf = (mesh, partIds) => {
  const out = []
  for (const g of mesh.groups) for (let i = g.start; i < g.start + g.count; i += 3) if (partIds.has(mesh.part[mesh.index[i]])) out.push([mesh.index[i], mesh.index[i + 1], mesh.index[i + 2], g.slot])
  return out
}
// Share of triangles whose winding agrees with their vertex normals.
const agreement = (mesh, tris) => {
  const P = mesh.position, N = mesh.normal
  let ok = 0, n = 0
  for (const [a, b, c] of tris) {
    const e1 = [0, 1, 2].map(k => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k])
    const g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    if (Math.hypot(...g) < 1e-14) continue
    const v = [0, 1, 2].map(k => N[a * 3 + k] + N[b * 3 + k] + N[c * 3 + k])
    n++; if (g[0] * v[0] + g[1] * v[1] + g[2] * v[2] > 0) ok++
  }
  return n ? ok / n : 1
}

const plan = body(ALL)

test('every kind is documented and registered', () => {
  const kinds = new Set(plan.parts.map(p => p.kind))
  for (const k of kinds) assert.ok(PARTS[k], `missing ${k}`)
  assert.throws(() => buildBody(body(({ b, spine }) => b.part('hron', { on: spine, t: 0.5, length: 0.1, radius: 0.01 })), 'far'), /Unknown part kind/)
})

for (const quality of ['hero', 'game', 'herd', 'far']) {
  test(`every kind builds cleanly at ${quality} detail`, () => {
    const mesh = buildBody(plan, quality), lo = plan.bounds.min, hi = plan.bounds.max, pad = 1.2
    const made = new Set()
    for (let v = 0; v < mesh.count; v++) {
      const p = mesh.part[v]
      if (p < 0) continue
      made.add(p)
      for (let k = 0; k < 3; k++) {
        const x = mesh.position[v * 3 + k]
        assert.ok(Number.isFinite(x), `part ${p} (${plan.parts[p].kind}) has a non-finite vertex`)
        assert.ok(x > lo[k] - pad && x < hi[k] + pad, `part ${p} (${plan.parts[p].kind}) strays to ${x}`)
      }
      assert.ok(Math.abs(Math.hypot(mesh.normal[v * 3], mesh.normal[v * 3 + 1], mesh.normal[v * 3 + 2]) - 1) < 1e-3, `part ${p} has a bad normal`)
    }
    // parts shorter than about a flesh cell are left to finer levels, so they never read as flecks
    const cell = plan.size * 0.012 * Math.sqrt(14000 / QUALITY[quality].triangles)
    plan.parts.forEach((s, i) => assert.ok(made.has(i) || (s.length ?? 1) * plan.unit < cell * 0.8, `${s.kind} (part ${i}) made nothing at ${quality}`))
  })
}

test('closed hard parts face outwards (and the check catches a flipped part)', () => {
  const mesh = buildBody(plan, 'game')
  const hard = new Set(plan.parts.map((s, i) => ['horn', 'spike', 'tusk', 'claw', 'plate', 'shell', 'beak', 'hoof', 'growths', 'suckers', 'exo', 'molars'].includes(s.kind) ? i : -1).filter(i => i >= 0))
  const tris = trisOf(mesh, hard)
  assert.ok(tris.length > 1000)
  assert.ok(agreement(mesh, tris) > 0.97, `winding agrees on ${agreement(mesh, tris)}`)
  // positive control: the same triangles wound the other way must fail
  assert.ok(agreement(mesh, tris.map(([a, b, c]) => [a, c, b])) < 0.1)
})

test('hard parts are dressed with a collar of skin, unless asked not to be', () => {
  const flesh = collar => {
    const p = body(({ b, head }) => b.part('horn', { on: head, t: 0.2, theta: 0.5, length: 0.2, radius: 0.02, collar }))
    const mesh = buildBody(p, 'game')
    return trisOf(mesh, new Set([0])).filter(t => t[3] === SLOT.flesh).length
  }
  assert.ok(flesh(undefined) > 20)
  assert.equal(flesh(false), 0)
})

test('membranes and fins have two faces that light from both sides', () => {
  const mesh = buildBody(plan, 'game'), ids = new Set(plan.parts.map((s, i) => s.kind === 'membrane' || s.kind === 'fin' ? i : -1).filter(i => i >= 0))
  const tris = trisOf(mesh, ids)
  assert.ok(tris.length > 100 && tris.every(t => t[3] === SLOT.membrane))
  // half the triangles face one way, half the other: agreement with vertex normals holds for both faces
  assert.ok(agreement(mesh, tris) > 0.95)
  const th = tris.map(t => mesh.field[t[0] * 4 + 2])
  assert.ok(Math.max(...th) > Math.min(...th), 'thickness channel varies (veins, windows)')
})

test('the same plan builds the same parts', () => {
  const a = buildBody(plan, 'game'), b = buildBody(body(ALL), 'game')
  assert.equal(a.count, b.count)
  assert.deepEqual(Array.from(a.position.slice(-300)), Array.from(b.position.slice(-300)))
})

test('parts on a tube sit on the tube', () => {
  const p = body(({ b, arm }) => b.part('spike', { on: arm, t: 0.4, theta: Math.PI, length: 0.05, radius: 0.008, collar: false }))
  const mesh = buildBody(p, 'game'), arm = p.chains.find(c => c.name === 'tentacle'), c = arm.point(0.4), R = arm.radiusAt(0.4)
  let near = Infinity
  for (let v = 0; v < mesh.count; v++) if (mesh.part[v] === 0) near = Math.min(near, Math.hypot(mesh.position[v * 3] - c[0], mesh.position[v * 3 + 1] - c[1], mesh.position[v * 3 + 2] - c[2]))
  assert.ok(near < R * 1.3 && near > R * 0.3, `root ${near} vs radius ${R}`)
})

test('a dressed creature keeps its parts within the game budget', () => {
  const p = body(({ b, head, spine, tail, neck, legs }) => {
    b.pair(s => b.part('horn', { on: head, t: 0.15, theta: s * 0.6, length: 0.25, radius: 0.025, curve: 1.2, ridge: 0.08 }))
    b.part('plateRow', { on: spine, from: 0.05, to: 0.95, count: 7, theta: 0, length: 0.16, keel: 1 })
    b.part('fin', { on: tail, from: 0, to: 0.9, theta: 0, height: 0.08, pleats: 4 })
    b.part('tuft', { on: neck, from: 0, to: 1, length: 0.12, count: 60 })
    b.part('growths', { on: spine, type: 'bead', from: 0.2, to: 0.8, theta: -1.2, size: 0.015, count: 60 })
    for (const l of legs) for (const k of [-1, 0, 1]) { const tip = l.points[l.points.length - 1]; b.part('claw', { on: l, at: [tip[0] + k * 0.025, 0.03, tip[2] + 0.04], dir: [0, -0.2, 1], bend: [0, -1, 0], length: 0.04, radius: 0.009, joint: l.tip }) }
  })
  const mesh = buildBody(p, 'game')
  const parts = trisOf(mesh, new Set(p.parts.map((_, i) => i))).length
  const per = {}; for (const t of trisOf(mesh, new Set(p.parts.map((_, i) => i)))) { const k = p.parts[mesh.part[t[0]]].kind; per[k] = (per[k] ?? 0) + 1 }
  assert.ok(parts < 8000, `${parts} part triangles ${JSON.stringify(per)}`)
})

// Parts whose nearest vertex is more than about a cell from the body's own surface.
function looseParts(plan, mesh, kinds) {
  const h = mesh.stats.h ?? plan.size * 0.01, grid = new Map(), key = (x, y, z) => `${Math.floor(x / h)},${Math.floor(y / h)},${Math.floor(z / h)}`
  for (let v = 0; v < mesh.count; v++) if (mesh.part[v] < 0) { const k = key(mesh.position[v * 3], mesh.position[v * 3 + 1], mesh.position[v * 3 + 2]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v) }
  const near = new Map()
  for (let v = 0; v < mesh.count; v++) {
    const p = mesh.part[v]
    if (p < 0 || !kinds.has(plan.parts[p].kind) || (near.get(p) ?? Infinity) < h * 0.5) continue
    const x = mesh.position[v * 3], y = mesh.position[v * 3 + 1], z = mesh.position[v * 3 + 2], cx = Math.floor(x / h), cy = Math.floor(y / h), cz = Math.floor(z / h)
    let best = near.get(p) ?? Infinity
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const w of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) best = Math.min(best, Math.hypot(mesh.position[w * 3] - x, mesh.position[w * 3 + 1] - y, mesh.position[w * 3 + 2] - z))
    near.set(p, best)
  }
  return [...near].filter(([, d]) => d > h * 0.9).map(([p]) => p)
}
const HARD = new Set(['horn', 'spike', 'spine', 'tusk', 'claw', 'tooth', 'nail', 'hoof', 'quills', 'plate', 'plateRow', 'shell', 'wingCase', 'beak', 'mandible', 'casque', 'growths', 'suckers'])

test('hard parts are rooted in the flesh, even when placed a little off it', () => {
  const p = body(({ b, head, spine, legs }) => {
    // a tooth set just off the jaw, pointing away from it, and a spike lying almost flat on the back
    b.part('tooth', { on: head, at: [0.03, 0.82, 0.9], dir: [0, -1, 0.3], length: 0.03, radius: 0.007, collar: false })
    b.part('spike', { on: spine, t: 0.5, theta: 0, length: 0.08, radius: 0.012, lean: -2.5 })
    b.part('claw', { on: legs[0], at: [0.12, 0.03, -0.24], dir: [0, -0.2, 1], bend: [0, -1, 0], length: 0.05, radius: 0.01 })
  })
  const mesh = buildBody(p, 'game')
  assert.deepEqual(looseParts(p, mesh, HARD), [])
  assert.deepEqual(looseParts(plan, buildBody(plan, 'game'), HARD), [])
  // positive control: a spike hung in the air far from any flesh is reported
  const far = body(({ b, spine }) => b.part('spike', { on: spine, at: [0, 2.5, 0], dir: [0, 1, 0], length: 0.05, radius: 0.01 }))
  assert.deepEqual(looseParts(far, buildBody(far, 'game'), HARD), [0])
})

test('the body validator finds no loose, unrooted or broken parts', async () => {
  const { validateBody } = await import('../src/body/validate.js')
  const mesh = buildBody(plan, 'game'), bad = validateBody(plan, mesh).filter(p => ['island', 'root', 'finite'].includes(p.kind))
  assert.deepEqual(bad.map(p => `${p.kind} ${plan.parts[p.part]?.kind ?? ''}: ${p.message}`), [])
})

test('parts smaller than a flesh cell drop out at coarse detail and return at fine detail', () => {
  const p = body(({ b, spine }) => b.part('spike', { on: spine, t: 0.5, theta: 0.5, length: 0.014, radius: 0.003 }))
  const count = q => { const m = buildBody(p, q); let n = 0; for (let v = 0; v < m.count; v++) if (m.part[v] === 0) n++; return n }
  assert.equal(count('game'), 0)
  assert.ok(count('hero') > 20)
})

test('pointed parts turn out of the body instead of stabbing back into it', () => {
  // a spike rooted on the flank but aimed straight into the body
  const p = body(({ b, spine }) => b.part('spike', { on: spine, t: 0.5, theta: 1.5, dir: [-1, -0.1, 0], length: 0.12, radius: 0.012 }))
  const mesh = buildBody(p, 'game'), c = p.chains[0].point(0.5)
  let far = 0
  for (let v = 0; v < mesh.count; v++) if (mesh.part[v] === 0 && mesh.field[v * 4 + 3] > 0.9) far = Math.max(far, Math.hypot(mesh.position[v * 3] - c[0], mesh.position[v * 3 + 1] - c[1], mesh.position[v * 3 + 2] - c[2]))
  // the flank's skin is 0.9 radii out; the tip must stand well clear of it
  assert.ok(far > p.chains[0].radiusAt(0.5) * 0.9 + 0.3 * 0.12 * p.unit, `tip ${far} from the centre line`)
})
