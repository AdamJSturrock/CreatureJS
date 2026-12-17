import test from 'node:test'
import assert from 'node:assert/strict'
import { palette, SCHEMES, ROLES, discipline, completeRoles } from '../src/skin/palette.js'
import { oklch, toOklch, toHex, hex } from '../src/skin/color.js'
import { PATTERNS, layerSpec } from '../src/skin/patterns.js'
import { covering, COVERINGS } from '../src/skin/coverings.js'
import { detailMap, DETAILS, clearDetailCache, reliefMap, RELIEFS, breakupMap } from '../src/skin/textures.js'
import { paint, bakeColor } from '../src/skin/paint.js'
import { resolveGenome, grow } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { buildBody } from '../src/body/build.js'

const BODY = ['dorsal', 'flank', 'ventral', 'limb', 'extremity']

test('OKLCH round trip', () => {
  for (const [L, C, H] of [[0.5, 0.08, 40], [0.3, 0.03, 250], [0.8, 0.02, 100]]) {
    const back = toOklch(oklch(L, C, H))
    assert.ok(Math.abs(back[0] - L) < 1e-3 && Math.abs(back[1] - C) < 1e-3, `${L} ${C} ${H} -> ${back}`)
  }
  assert.equal(toHex(hex(0x3f5a5c)), 0x3f5a5c)
})

test('every scheme and seed passes the contrast rules', () => {
  for (const scheme of Object.keys(SCHEMES)) for (let seed = 0; seed < 25; seed++) {
    const p = palette({ scheme, seed, hueShift: (seed % 5) * 40 - 80 }), S = SCHEMES[scheme]
    for (const r of ROLES) assert.ok(Number.isInteger(p.roles[r]) && p.roles[r] >= 0 && p.roles[r] <= 0xffffff, `${scheme} ${r}`)
    for (const r of BODY) {
      const [L, C] = p.lch[r]
      assert.ok(C <= 0.0851, `${scheme}/${seed} ${r} chroma ${C}`)
      if (L > 0.75) assert.ok(C <= 0.06, `${scheme}/${seed} ${r} pastel ${L} ${C}`)
    }
    if (!S.flat) assert.ok(p.lch.ventral[0] >= p.lch.dorsal[0] + 0.139, `${scheme}/${seed} countershading`)
    assert.ok(Math.abs(p.lch.mark[0] - p.lch.flank[0]) >= 0.139, `${scheme}/${seed} mark reads in grey`)
    assert.ok(p.lch.accent[1] >= 0.109, `${scheme}/${seed} accent chroma`)
  }
})

test('palettes are seeded, varied and follow hueShift', () => {
  const a = palette({ scheme: 'forest', seed: 3 }), b = palette({ scheme: 'forest', seed: 3 }), c = palette({ scheme: 'forest', seed: 4 })
  assert.deepEqual(a.roles, b.roles)
  assert.notDeepEqual(a.roles, c.roles)
  const d = palette({ scheme: 'forest', seed: 3, hueShift: 60 })
  const dh = ((d.lch.dorsal[2] - a.lch.dorsal[2]) % 360 + 360) % 360
  assert.ok(Math.abs(dh - 60) < 1, `hue moved ${dh}`)
  assert.ok(new Set(Array.from({ length: 40 }, (_, s) => palette({ seed: s }).scheme)).size >= 8, 'seeds reach many schemes')
  assert.ok(palette({ seed: 1, medium: 'sea' }).flags !== undefined && SCHEMES[palette({ seed: 2, medium: 'sea' }).scheme].media.includes('sea'))
})

test('discipline repairs a clown palette (positive control)', () => {
  const lch = { dorsal: [0.85, 0.2, 330], flank: [0.6, 0.25, 140], ventral: [0.5, 0.2, 60], limb: [0.4, 0.3, 250], extremity: [0.9, 0.1, 20], mark: [0.62, 0.2, 100], mark2: [0.6, 0.2, 100], accent: [0.3, 0.02, 0], iris: [0.5, 0.3, 50] }
  discipline(lch)
  for (const r of BODY) assert.ok(lch[r][1] <= 0.0851, r)
  assert.ok(lch.ventral[0] >= lch.dorsal[0] + 0.139)
  assert.ok(Math.abs(lch.mark[0] - lch.flank[0]) >= 0.139)
  assert.ok(lch.accent[1] >= 0.11)
})

test('coverings scale their detail with size', () => {
  const small = covering('scale', { allo: { detail: 0.5 } }), big = covering('scale', { allo: { detail: 8 } })
  assert.ok(big.size > small.size * 10)
  assert.equal(covering({ base: 'fur', roughness: 0.5 }).roughness, 0.5)
})

test('relief maps tile, carry both maps, are cached and stay fast', () => {
  clearDetailCache()
  for (const k of RELIEFS) {
    const t = performance.now(), m = reliefMap(k, { size: 256 }), ms = performance.now() - t, n = m.size
    assert.equal(n, 256); assert.equal(m.normal.length, n * n * 4); assert.equal(m.extra.length, n * n * 4)
    assert.ok(ms < 1500, `${k} took ${ms.toFixed(1)} ms`)
    assert.equal(reliefMap(k, { size: 256 }), m, 'cached')
    // Tiling: the step across the wrap edge is like any other neighbour step.
    let edge = 0, inner = 0
    for (let j = 0; j < n; j++) { edge += Math.abs(m.height[j * n] - m.height[j * n + n - 1]); inner += Math.abs(m.height[j * n + n / 2] - m.height[j * n + n / 2 - 1]) }
    let edgeY = 0, innerY = 0
    for (let i = 0; i < n; i++) { edgeY += Math.abs(m.height[i] - m.height[(n - 1) * n + i]); innerY += Math.abs(m.height[n / 2 * n + i] - m.height[(n / 2 - 1) * n + i]) }
    assert.ok(edge < inner * 2.5 + 2 && edgeY < innerY * 2.5 + 2, `${k} seam ${edge.toFixed(2)} vs ${inner.toFixed(2)}, ${edgeY.toFixed(2)} vs ${innerY.toFixed(2)}`)
    let lo = 1, hi = 0, cav = 0
    for (const h of m.height) { lo = Math.min(lo, h); hi = Math.max(hi, h) }
    for (let i = 0; i < n * n; i++) cav += m.normal[i * 4 + 3]
    assert.ok(hi - lo > 0.5, `${k} has relief`)
    assert.ok(cav / (n * n) > 60 && cav / (n * n) < 250, `${k} cavity mean ${(cav / n / n).toFixed(0)}`)
  }
  // Positive control: a map that does not wrap fails the seam check.
  const bad = new Float32Array(64 * 64).map((_, i) => (i % 64) / 63)
  let e = 0, inn = 0
  for (let j = 0; j < 64; j++) { e += Math.abs(bad[j * 64] - bad[j * 64 + 63]); inn += Math.abs(bad[j * 64 + 32] - bad[j * 64 + 31]) }
  assert.ok(e > inn * 2.5 + 2)
  // The first-generation API still answers.
  for (const k of DETAILS) assert.equal(detailMap(k, { size: 64 }).normal.length, 64 * 64 * 4)
  assert.equal(breakupMap({ size: 64 }).data.length, 64 * 64 * 4)
})

const plan = grow(resolveGenome({ clade: 'stalker', seed: 4 }))
const game = buildBody(plan, 'game')

test('paint fills every channel and is deterministic', () => {
  const a = paint(plan, game, { pattern: 'spots' }), b = paint(plan, game, { pattern: 'spots' }), n = game.count
  assert.equal(a.color.length, n * 3); assert.equal(a.surface.length, n * 4); assert.equal(a.pattern.length, n); assert.equal(a.patternColor.length, n * 3)
  for (const arr of [a.color, a.surface, a.pattern, a.patternColor]) for (const x of arr) assert.ok(Number.isFinite(x))
  for (let i = 0; i < n * 3; i++) assert.ok(a.color[i] >= 0 && a.color[i] <= 1)
  for (let i = 0; i < n; i++) assert.ok(a.surface[i * 4] > 0 && a.surface[i * 4] <= 1)
  assert.deepEqual(a.color, b.color)
  assert.deepEqual(a.pattern, b.pattern)
})

test('patterns make marks, and bakeColor resolves them', () => {
  for (const kind of ['stripes', 'spots', 'rosettes', 'reticulated', 'marbling', 'bands', 'speckle']) {
    const p = paint(plan, game, { pattern: kind })
    let inside = 0
    for (let v = 0; v < game.count; v++) if (p.pattern[v] < 0 && p.surface[v * 4 + 3] > 0.5 && game.part[v] < 0) inside++
    const share = inside / game.count
    assert.ok(share > (kind === 'speckle' ? 0.005 : 0.02) && share < 0.6, `${kind} covers ${(share * 100).toFixed(1)}%`)
  }
  const none = paint(plan, game, { pattern: 'none' }), spots = paint(plan, game, { pattern: 'spots' })
  let marked = 0
  for (let v = 0; v < game.count; v++) if (game.part[v] < 0 && none.pattern[v] < 0) marked++
  assert.equal(marked, 0, 'no pattern, no marks on flesh')
  const baked = bakeColor(spots)
  let diff = 0
  for (let i = 0; i < baked.length; i++) diff += Math.abs(baked[i] - spots.color[i])
  assert.ok(diff > 1, 'baked colour shows the marks')
})

test('pattern fields do not tear between neighbours', () => {
  const p = paint(plan, game, { pattern: 'stripes' }), I = game.index, P = game.position
  let big = 0, edges = 0
  for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = I[i + e], b = I[i + (e + 1) % 3]
    if (game.part[a] >= 0 || game.part[b] >= 0) continue
    edges++
    const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])
    if (Math.abs(p.pattern[a] - p.pattern[b]) > Math.max(0.3, d * 40)) big++
  }
  assert.ok(big / edges < 0.002, `${big} of ${edges} edges jump`)
})

test('markings are the same at every level of detail', () => {
  const herd = buildBody(plan, 'herd'), a = paint(plan, game, { pattern: 'spots' }), b = paint(plan, herd, { pattern: 'spots' })
  const c = paint(plan, herd, { pattern: [{ kind: 'spots', seed: 77 }] })
  // Nearest game vertex for each herd flesh vertex, through a coarse grid.
  const P = game.position, h = 0.02, grid = new Map(), key = (x, y, z) => `${Math.floor(x / h)},${Math.floor(y / h)},${Math.floor(z / h)}`
  for (let v = 0; v < game.count; v++) if (game.part[v] < 0) { const k = key(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); (grid.get(k) ?? grid.set(k, []).get(k)).push(v) }
  let same = 0, shifted = 0, n = 0
  for (let v = 0; v < herd.count; v += 3) {
    if (herd.part[v] >= 0) continue
    const x = herd.position[v * 3], y = herd.position[v * 3 + 1], z = herd.position[v * 3 + 2]
    let best = -1, bd = 1e9
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const g of grid.get(`${Math.floor(x / h) + i},${Math.floor(y / h) + j},${Math.floor(z / h) + k}`) ?? []) {
      const d = (P[g * 3] - x) ** 2 + (P[g * 3 + 1] - y) ** 2 + (P[g * 3 + 2] - z) ** 2
      if (d < bd) { bd = d; best = g }
    }
    if (best < 0 || bd > 1e-4) continue
    n++
    if ((a.pattern[best] < 0) === (b.pattern[v] < 0)) same++
    if ((a.pattern[best] < 0) === (c.pattern[v] < 0)) shifted++
  }
  assert.ok(n > 200, `matched ${n}`)
  assert.ok(same / n > 0.9, `same marks at both LODs: ${(same / n * 100).toFixed(1)}%`)
  assert.ok(shifted / n < same / n - 0.05, `a different seed differs (control): ${(shifted / n * 100).toFixed(1)}%`)
})

test('every pattern kind evaluates', () => {
  for (const kind of Object.keys(PATTERNS)) {
    const p = paint(plan, game, { pattern: layerSpec(kind) })
    assert.ok(p.pattern.every(Number.isFinite), kind)
  }
  assert.throws(() => layerSpec('tartan'), /Unknown pattern/)
})

test('relief masks: scutes under the belly, folds at joints, not on the back', () => {
  const p = paint(plan, game, { covering: 'scale', pattern: 'none' }), n = game.count
  assert.equal(p.relief.length, n * 4)
  assert.equal(p.reliefs.length, 3)
  for (const r of p.reliefs) assert.ok(Number.isInteger(r.repeat) && r.repeat >= 1, r.map)
  // Positive control: belly vertices (normal facing down, on the trunk) carry far more scute mask than back vertices.
  let under = 0, nu = 0, over = 0, no = 0
  for (let v = 0; v < n; v++) {
    if (game.part[v] >= 0 || plan.chains[game.info[v * 4] | 0].role !== 'spine') continue
    const ny = game.normal[v * 3 + 1]
    if (ny < -0.85) { under += p.relief[v * 4 + 1]; nu++ } else if (ny > 0.85) { over += p.relief[v * 4 + 1]; no++ }
  }
  assert.ok(nu > 20 && no > 20)
  assert.ok(under / nu > 0.5 && over / no < 0.1, `belly ${(under / nu).toFixed(2)} back ${(over / no).toFixed(2)}`)
  // Scaled heads carry folded plates (layer 2), the trunk does not.
  let hp = 0, nh = 0, tp = 0, nt = 0
  for (let v = 0; v < n; v++) {
    if (game.part[v] >= 0) continue
    const role = plan.chains[game.info[v * 4] | 0].role
    if (role === 'head') { hp += p.relief[v * 4 + 2]; nh++ } else if (role === 'spine') { tp += p.relief[v * 4 + 2]; nt++ }
  }
  assert.ok(hp / nh > 0.6 && tp / nt < 0.05, `head plates ${(hp / nh).toFixed(2)} trunk ${(tp / nt).toFixed(2)}`)
  // Fold rings sit next to knees (hide: folds are layer 1).
  const q = paint(plan, game, { covering: 'hide', pattern: 'none' })
  const leg = plan.chains.find(c => c.role === 'leg'), knee = plan.joints[leg.joints[1]].pos
  let near = 0, nn = 0, far = 0, nf = 0
  for (let v = 0; v < n; v++) {
    if (game.part[v] >= 0) continue
    const d = Math.hypot(game.position[v * 3] - knee[0], game.position[v * 3 + 1] - knee[1], game.position[v * 3 + 2] - knee[2])
    if (d < leg.radiusAt(leg.jt[1]) * 0.9) { near += q.relief[v * 4 + 1]; nn++ } else if (d > 0.4 * plan.bodyLength) { far += q.relief[v * 4 + 1]; nf++ }
  }
  assert.ok(nn > 3 && near / nn > far / nf + 0.2, `knee folds ${(near / nn).toFixed(2)} vs elsewhere ${(far / nf).toFixed(2)}`)
})

test('the pigment governor tames clade overrides', () => {
  const neon = { dorsal: '#00ff40', flank: '#ff00ff', ventral: '#ffff00', membrane: '#ff1020', glow: '#00ffff', iris: '#ffee00', accent: '#ff3000' }
  const p = palette({ scheme: 'forest', seed: 1, roles: neon })
  for (const r of BODY) assert.ok(p.lch[r][1] <= 0.0701, `${r} ${p.lch[r][1]}`)
  assert.ok(p.lch.membrane[1] <= 0.0601 && p.lch.iris[1] <= 0.0851 && p.lch.glow[1] <= 0.1301 && p.lch.accent[1] <= 0.1601)
  // Control: the raw override really was neon.
  assert.ok(toOklch(hex(0x00ff40))[1] > 0.2)
})

test('spots turn into rings as a part narrows, never the reverse', () => {
  const p = paint(plan, game, { pattern: [{ kind: 'spots', size: 1.4 }] })
  const share = role => {
    const ci = plan.chains.findIndex(c => c.role === role), bins = new Map()
    for (let v = 0; v < game.count; v++) if ((game.info[v * 4] | 0) === ci && game.part[v] < 0) {
      const t = game.chainT[v * 4], b = Math.floor(t * 40), e = bins.get(b) ?? [0, 0, t]; e[0]++; if (p.pattern[v] < 0) e[1]++; bins.set(b, e)
    }
    return [...bins.values()]
  }
  // In slices that carry a mark, a ring marks most of the slice; a spot marks a small part of it.
  const ringy = rows => { const m = rows.filter(([n, k]) => k > 0 && n >= 8); return m.length ? m.reduce((s, [n, k]) => s + k / n, 0) / m.length : 0 }
  const tip = ringy(share('tail').filter(r => r[2] > 0.6)), trunk = ringy(share('spine'))
  assert.ok(tip > 0.42 && tip > trunk + 0.15, `tail tip slices ${tip.toFixed(2)} marked, trunk ${trunk.toFixed(2)}`)
  assert.ok(trunk < 0.35, `trunk slices ${trunk.toFixed(2)} marked (control: spots, not rings)`)
})

test('colours made by rule from a way of life land in the hand-made range', () => {
  const homes = ['forest', 'jungle', 'savanna', 'desert', 'canyon', 'steppe', 'tundra', 'volcanic', 'marsh', 'cave', 'reef', 'ocean', 'abyss', 'sky']
  const covers = ['fur', 'hide', 'scale', 'plate', 'feather', 'slick', 'chitin', 'gel']
  let n = 0
  for (const home of homes) for (const covering of covers) for (const seed of [1, 2]) {
    const p = palette({ life: { home, covering, diet: seed === 1 ? 'meat' : 'plant', size: seed * 3, purpose: 'hide', strange: 0 }, seed })
    assert.equal(p.scheme, 'living'); n++
    assert.ok(Object.keys(p.roles).length >= 12)
    const [dL, dC] = p.lch.dorsal, [vL] = p.lch.ventral, [mL] = p.lch.mark, [fL] = p.lch.flank
    assert.ok(dL >= 0.18 && dL <= 0.5 && dC <= 0.04, `${home}/${covering} back ${dL.toFixed(2)}/${dC.toFixed(3)}`)
    if (home !== 'abyss') assert.ok(vL >= dL + 0.14 && vL <= 0.78, `${home}/${covering} belly ${vL.toFixed(2)}`)
    assert.ok(Math.abs(mL - fL) >= 0.1, `${home}/${covering} mark reads`)
    assert.ok(p.lch.accent[1] >= 0.11)
  }
  // Control: a different home gives a different animal.
  assert.notEqual(palette({ life: { home: 'desert', covering: 'fur', purpose: 'hide' }, seed: 1 }).roles.dorsal, palette({ life: { home: 'jungle', covering: 'fur', purpose: 'hide' }, seed: 1 }).roles.dorsal)
  assert.equal(palette({ life: { home: 'warning' }, seed: 1, scheme: 'forest' }).scheme, 'forest', 'a scheme still wins when given')
  assert.ok(n > 200)
})

test('a partial palette is completed by rule from its own roles', () => {
  const partial = { dorsal: 0x4e3d31, flank: 0x5b4e44, ventral: 0x8e8375, limb: 0x5e5146, accent: 0xff7b1c }
  const full = completeRoles(partial, { planet: { blood: 'cyanin' } })
  assert.ok(Object.keys(full).length >= 19)
  for (const k in partial) assert.equal(full[k], partial[k], `${k} kept`)
  // Derived roles follow the animal: its callus is near its own flank hue, its gills take its blood.
  const fl = toOklch(hex(partial.flank)), ca = toOklch(hex(full.callus)), gi = toOklch(hex(full.gill))
  assert.ok(Math.abs(((ca[2] - fl[2] + 540) % 360) - 180) < 25, `callus hue ${ca[2].toFixed(0)} vs flank ${fl[2].toFixed(0)}`)
  assert.ok(Math.abs(((gi[2] - 235 + 540) % 360) - 180) < 20, `gill hue ${gi[2].toFixed(0)} from cyanin blood`)
  // Control: a different flank changes the derived roles.
  assert.notEqual(completeRoles({ ...partial, flank: 0x3c5a44 }).callus, full.callus)
})

test('colour with purpose: about a third of animals are worth a second look, and they are bold', () => {
  const homes = ['forest', 'jungle', 'savanna', 'desert', 'canyon', 'tundra', 'marsh', 'reef', 'ocean', 'sky']
  const n = {}, total = 400
  for (let s = 0; s < total; s++) {
    const p = palette({ life: { home: homes[s % homes.length], covering: 'scale', defend: s % 12 === 0 ? 'warning' : s % 4 === 0 ? 'camouflage' : 'flee', seed: s } })
    n[p.purpose] = (n[p.purpose] ?? 0) + 1
    if (p.purpose === 'show') {
      const c = [p.lch.dorsal[1], p.lch.mark[1], p.lch.ventral[1]].sort((a, b) => b - a)
      assert.ok(c[0] > 0.1, `a display palette carries strong colour (${c[0].toFixed(3)})`)
      assert.ok(p.flags.bold, 'display marks are bold')
    }
  }
  const loud = (n.show ?? 0) + (n.warn ?? 0) + (n.glow ?? 0) + (n.mimic ?? 0)
  assert.ok(loud / total > 0.22 && loud / total < 0.45, `${loud} of ${total} not hiding: ${JSON.stringify(n)}`)
  // Control: at strange 0 fewer animals show off than at strange 1.
  const shows = st => { let k = 0; for (let s = 0; s < 200; s++) if (palette({ life: { home: 'forest', covering: 'fur', seed: s, strange: st } }).purpose === 'show') k++; return k }
  assert.ok(shows(1) > shows(0) + 20)
})

test('animals wear several coverings by use, with finish and coat channels', async () => {
  const { layoutFor, ALL_COVERINGS, familyOf } = await import('../src/skin/coverings.js')
  // A feathered animal has scaled legs and a bare face; armour sits on top of a hide.
  const bird = layoutFor({ covering: 'feather', home: 'forest', size: 1 }, { strange: 0, seed: 3 })
  assert.equal(familyOf(bird.main), 'feather')
  assert.ok(bird.zones.some(z => z.zone === 'legs') && bird.zones.some(z => z.zone === 'face'))
  const tank = layoutFor({ covering: 'hide', home: 'savanna', size: 5, defend: 'armour' }, { strange: 0, seed: 3 })
  assert.ok(tank.zones.some(z => z.zone === 'back'))
  // Strange worlds grow strange skins more often (control: strange 0 almost never).
  const odd = st => { let k = 0; for (let s = 0; s < 200; s++) if (ALL_COVERINGS[layoutFor({ covering: 'hide', home: 'desert' }, { strange: st, seed: s }).main]?.family && ['glass', 'shell', 'metal'].includes(familyOf(layoutFor({ covering: 'hide', home: 'desert' }, { strange: st, seed: s }).main))) k++; return k }
  assert.ok(odd(1) > 40 && odd(0) === 0, `strange 1: ${odd(1)}, strange 0: ${odd(0)}`)
  // paint writes the channels for a mixed covering.
  const p = paint(plan, game, { coverings: { main: 'fur', zones: [{ zone: 'face', kind: 'hide' }, { zone: 'back', kind: 'iron' }] }, covering: 'fur', pattern: 'none' })
  assert.equal(p.finish.length, game.count * 4); assert.equal(p.coat.length, game.count * 2)
  assert.deepEqual(p.coverings, ['fur', 'hide', 'iron'])
  let metalBack = 0, metalBelly = 0, hairHead = 0, hairBody = 0, nb = 0, nl = 0, nh = 0, nt = 0
  for (let v = 0; v < game.count; v++) {
    if (game.part[v] >= 0) continue
    const role = plan.chains[game.info[v * 4] | 0].role, ny = game.normal[v * 3 + 1]
    if (role === 'spine' && ny > 0.85) { metalBack += p.finish[v * 4]; nb++ } else if (role === 'spine' && ny < -0.85) { metalBelly += p.finish[v * 4]; nl++ }
    const tip = plan.chains[game.info[v * 4] | 0].point(1), d = Math.hypot(game.position[v * 3] - tip[0], game.position[v * 3 + 1] - tip[1], game.position[v * 3 + 2] - tip[2])
    if (role === 'head' && d < 0.12 * plan.bodyLength) { hairHead += p.coat[v * 2]; nh++ } else if (role === 'spine' && Math.abs(ny) < 0.3) { hairBody += p.coat[v * 2]; nt++ }
  }
  assert.ok(metalBack / nb > 0.5 && metalBelly / nl < 0.1, `iron on the back ${(metalBack / nb).toFixed(2)}, belly ${(metalBelly / nl).toFixed(2)}`)
  assert.ok(nh > 5 && hairBody / nt > hairHead / nh + 0.2, `hair on the flank ${(hairBody / nt).toFixed(2)}, muzzle ${(hairHead / nh).toFixed(2)}`)
})
