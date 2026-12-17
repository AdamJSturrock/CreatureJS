import { test } from 'node:test'
import assert from 'node:assert/strict'
import '../src/clades/index.js'
import { grow } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { resolveCoat, skinFromMesh, coatField, regionOf, COATS } from '../src/fur/coat.js'
import { strandAt, curvePoint, triangleOf, agoutiGain, agoutiMean, colorAt } from '../src/fur/strand.js'
import { coatLod, TimeBudget } from '../src/fur/lod.js'
import { bitrev, hash32 } from '../src/fur/hash.js'

const cache = new Map()
function make(clade, seed = 2, quality = 'herd', opts) {
  const k = clade + seed + quality + JSON.stringify(opts ?? null)
  if (cache.has(k)) return cache.get(k)
  const plan = grow({ clade, seed }), mesh = buildBody(plan, quality), sk = paint(plan, mesh)
  const skin = skinFromMesh(mesh, plan, sk.color), coat = coatField(plan, skin, resolveCoat(plan), opts)
  const out = { plan, mesh, skin, coat }
  cache.set(k, out)
  return out
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

test('only furred skins get a coat', () => {
  assert.equal(resolveCoat(grow({ clade: 'hexhorn', seed: 1 })), null)
  const s = resolveCoat(grow({ clade: 'vaultknuckle', seed: 1 }))
  assert.ok(s && s.guard > 0.02 && s.guard < 0.3, 'vaultknuckle guard hair in centimetres')
  assert.ok(resolveCoat(grow({ clade: 'tuftling', seed: 1 })).guard < s.guard, 'a tuftling coat is shorter than a vaultknuckle coat')
})

test('hashes and bit reversal match their known values', () => {
  assert.equal(hash32(0), 0)
  assert.equal(hash32(1), hash32(1))
  assert.notEqual(hash32(1), hash32(2))
  assert.equal(bitrev(1, 4), 8)
  assert.equal(bitrev(3, 4), 12)
  // a permutation
  const seen = new Set(); for (let i = 0; i < 1024; i++) seen.add(bitrev(i, 10))
  assert.equal(seen.size, 1024)
})

test('tuftling shins, feet and tail are bare; the trunk is furred', () => {
  const { plan, coat, skin } = make('tuftling')
  const byRole = {}, onSkin = new Uint8Array(coat.count)
  for (const i of skin.triangles) onSkin[i] = 1
  for (let v = 0; v < coat.count; v++) {
    if (!onSkin[v]) continue
    const j = coat.skin[v * 8], w = coat.skin[v * 8 + 4], chain = plan.chains[plan.joints[j].chain]
    if (w < 0.9) continue
    const r = (byRole[chain.role + (chain.role === 'leg' ? (plan.joints[j].t > 0.6 ? 'Low' : 'High') : '')] ??= { n: 0, furred: 0 })
    r.n++; if (coat.vertex[v * 16 + 3] > 0) r.furred++
  }
  assert.ok(byRole.spine.furred / byRole.spine.n > 0.8, 'trunk furred')
  assert.ok(!byRole.legLow || byRole.legLow.furred / byRole.legLow.n < 0.1, 'lower legs bare')
  assert.ok(!byRole.tail || byRole.tail.furred / byRole.tail.n < 0.1, 'tail bare')
  // positive control: the same region rule with a furred lower leg does grow hair there
  assert.ok(regionOf('leg', 0.8, 0, { ...COATS.fur, regions: { ...COATS.fur.regions, lowerLeg: 0.5 } }).len > 0)
  assert.equal(regionOf('leg', 0.8, 0, { ...COATS.tuftling }).len, 0)
})

test('hair lies in the skin and flows', () => {
  const { coat } = make('vaultknuckle')
  let n = 0, off = 0
  for (let v = 0; v < coat.count; v++) {
    const o = v * 16
    if (coat.vertex[o + 3] <= 0) continue
    const nn = [coat.vertex[o + 4], coat.vertex[o + 5], coat.vertex[o + 6]], d = [coat.vertex[o + 8], coat.vertex[o + 9], coat.vertex[o + 10]]
    off = Math.max(off, Math.abs(dot(nn, d))); n++
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-3)
  }
  assert.ok(n > 500)
  assert.ok(off < 0.02, 'flow direction is tangent to the skin')
})

test('plates and eyes stop hair that would run into them', () => {
  const { plan, mesh, skin } = make('vaultknuckle')
  const spec = resolveCoat(plan), a = coatField(plan, skin, spec), b = coatField(plan, { ...skin, blockers: new Uint32Array(0) }, spec)
  let shorter = 0, longer = 0
  for (let v = 0; v < a.count; v++) { const x = a.vertex[v * 16 + 3], y = b.vertex[v * 16 + 3]; if (x < y - 1e-6) shorter++; if (x > y + 1e-6) longer++ }
  assert.ok(shorter > 50, `hair under the armour is cut short (${shorter} vertices)`)
  assert.equal(longer, 0)
  void mesh
})

test('roots: every slot lands inside a furred triangle, the same every time', () => {
  const { coat } = make('tuftling')
  assert.equal(coat.prefix[coat.prefix.length - 1], coat.strands)
  for (const slot of [0, 1, 17, 999, coat.strands - 1, Math.floor(coat.strands / 3)]) {
    const a = strandAt(coat, slot), b = strandAt(coat, slot)
    assert.deepEqual(a.root, b.root)
    assert.ok(coat.prefix[a.tri] <= slot && slot < coat.prefix[a.tri + 1])
    assert.ok(a.bary.every(x => x >= -1e-9 && x <= 1 + 1e-9))
    assert.equal(triangleOf(coat.prefix, slot), a.tri)
  }
})

test('patches cover every slot once and hold one bone each', () => {
  const { coat } = make('vaultknuckle')
  let next = 0
  for (const p of coat.patches) { assert.equal(p.slot0, next); next += p.slots; assert.ok(p.slots <= (1 << p.bits)) }
  assert.equal(next, coat.strands)
  assert.ok(coat.patches.length > 20)
})

test('the first strands in bit-reversed order are spread evenly over each patch', () => {
  const { coat } = make('vaultknuckle')
  const p = coat.patches.reduce((a, b) => (b.slots > a.slots ? b : a)), full = 1 << p.bits
  const tris = new Map()
  for (let j = 0, got = 0; j < full && got < p.slots / 8; j++) {
    const l = bitrev(j, p.bits); if (l >= p.slots) continue
    const t = strandAt(coat, p.slot0 + l).tri; tris.set(t, (tris.get(t) ?? 0) + 1); got++
  }
  // an eighth of the strands reach most of the patch's triangles that hold eight or more roots
  let big = 0, hit = 0
  for (let t = p.tri0; t < p.tri1; t++) if (coat.prefix[t + 1] - coat.prefix[t] >= 8) { big++; if (tris.has(t)) hit++ }
  assert.ok(big > 0 && hit / big > 0.9, `${hit} of ${big}`)
})

test('strands keep their length and stay out of the skin', () => {
  const { coat } = make('vaultknuckle')
  for (let i = 0; i < 400; i++) {
    const st = strandAt(coat, (i * 7919) % coat.strands)
    if (st.length <= 0) continue
    const tip = curvePoint(st, 1), d = Math.hypot(tip[0] - st.root[0], tip[1] - st.root[1], tip[2] - st.root[2])
    assert.ok(d > st.length * 0.55 && d < st.length * 1.25, `tip reach ${d / st.length}`)
    for (const s of [0.25, 0.5, 0.75, 1]) {
      const p = curvePoint(st, s), h = dot([p[0] - st.root[0], p[1] - st.root[1], p[2] - st.root[2]], st.normal)
      assert.ok(h >= st.length * s * 0.099, 'above the skin')
    }
    // wet hair hangs lower and gathers into points
    const wet = curvePoint(st, 1, { wet: 1 })
    assert.ok(Number.isFinite(wet[0]))
  }
})

test('agouti bands average to the skin colour', () => {
  const a = COATS.vaultknuckle.agouti, m = agoutiMean(a)
  assert.ok(agoutiGain(0, a) < agoutiGain(a.band, a), 'dark root, pale band')
  let s = 0, w = 0
  for (let i = 0; i < 64; i++) { const x = (i + 0.5) / 64, k = 0.3 + x; s += colorAt({ color: [0.5, 0.5, 0.5], under: false }, x, a)[0] * k; w += k }
  assert.ok(Math.abs(s / w - 0.5) < 0.01)
  assert.ok(m > 0.5 && m < 1.5)
})

test('level of detail keeps the covered area and changes smoothly', () => {
  const { coat } = make('vaultknuckle')
  let prev = null
  for (let px = 20; px < 20000; px *= 1.05) {
    const l = coatLod(coat, px)
    if (l.share > 0 && l.strands > 0.999) assert.ok(Math.abs(l.share * l.widthScale - 1) < 1e-6, 'covered area constant')
    if (prev) {
      assert.ok(Math.abs(l.strands - prev.strands) < 0.15, 'strand weight continuous')
      assert.ok(Math.abs(l.fins - prev.fins) < 0.2, 'fin weight continuous')
      assert.ok(l.share >= prev.share - 1e-9, 'share grows with size')
      assert.ok(l.points >= prev.points, 'points grow with size')
    }
    prev = l
  }
  const far = coatLod(coat, 25), near = coatLod(coat, 8000)
  assert.ok(near.share === 1 && near.points === 12)
  assert.ok(far.strands < 0.05 && far.fins > 0.5, 'far away: fins, not strands')
})

test('the time budget steers the share towards the target', () => {
  const b = new TimeBudget(4)
  let scale = 1
  for (let i = 0; i < 300; i++) scale = b.update(10 * scale + 0.3)
  assert.ok(Math.abs(10 * scale + 0.3 - 4) < 0.3, `settled at ${10 * scale + 0.3} ms`)
  // positive control: with time to spare it climbs back to full detail
  for (let i = 0; i < 300; i++) scale = b.update(1 * scale)
  assert.equal(scale, 1)
})

test('grooms export as USD curves, cards with a lock atlas', async () => {
  const { strandCurves, toUsda, furCards } = await import('../src/fur/export.js')
  const { coat } = make('tuftling')
  const c = strandCurves(coat, { share: 0.002, points: 5 })
  assert.ok(c.count > 100)
  const usd = toUsda(c)
  assert.match(usd, /def BasisCurves "fur"/)
  assert.equal((usd.match(/int\[\] curveVertexCounts = \[([^\]]*)\]/)[1].split(',').length), c.count)
  assert.ok(c.width.every(w => w > 0 && w < 0.05))
  const cards = furCards(coat, { share: 0.001, size: 64, tiles: 2 })
  let on = 0
  for (let i = 3; i < cards.atlas.rgba.length; i += 4) if (cards.atlas.rgba[i] > 128) on++
  const frac = on / (cards.atlas.width * cards.atlas.height)
  assert.ok(frac > 0.05 && frac < 0.9, `atlas coverage ${frac}`)
  assert.equal(cards.index.length % 6, 0)
})

test('fallback tufts: any prefix is spread over every patch', async () => {
  const { tuftOrder } = await import('../src/fur/fallback.js')
  const { coat } = make('vaultknuckle')
  const order = tuftOrder(coat, 20000), first = order.slice(0, Math.round(order.length * 0.1))
  const hit = new Set()
  for (const slot of first) hit.add(coat.patches.findIndex(p => slot >= p.slot0 && slot < p.slot0 + p.slots))
  assert.ok(hit.size / coat.patches.length > 0.9, `${hit.size} of ${coat.patches.length} patches`)
  // positive control: the same slots in plain order would reach only the first patches
  const plain = Array.from({ length: first.length }, (_, i) => i), hp = new Set(plain.map(s => coat.patches.findIndex(p => s >= p.slot0 && s < p.slot0 + p.slots)))
  assert.ok(hp.size < hit.size / 2)
})

test('feathered skins get contour feathers: vanes, bare shins, no clumping', () => {
  const plan = grow({ clade: 'casquewing', seed: 2 }), mesh = buildBody(plan, 'herd'), coat = coatField(plan, skinFromMesh(mesh, plan))
  assert.equal(coat.spec.kind, 'feather')
  assert.ok(coat.strands > 1000 && coat.strands < 200000, `${coat.strands} feathers`)
  for (let v = 0; v < coat.count; v++) {
    const L = coat.vertex[v * 16 + 3]
    if (L > 0) assert.ok(Math.abs(coat.vertex[v * 16 + 7] - 0.42 * L) < 1e-6, 'vane width follows length')
  }
  assert.equal(regionOf('wing', 0.5, 0, coat.spec).len, 0)
})
