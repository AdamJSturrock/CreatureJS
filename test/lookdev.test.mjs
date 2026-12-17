// Look development tools: the CPU preview and the painting matcher.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { render, png, readPng, BACKDROP } from '../tools/raster.mjs'
import { cutout, solveCamera, regionReport, prepare, camera, labels, REGIONS, oklab } from '../tools/match.mjs'
import { resolveGenome } from '../src/genome/genome.js'
import '../src/clades/sicklecrest.js'

// A charted sphere: u round it (K cells), v from pole to pole, like a chain's chart.
function sphere({ r = 1, K = 6, rows = 40, cols = 80, slot = 0, at = [0, 0, 0], color = [0.2, 0.18, 0.15] } = {}) {
  const pos = [], nrm = [], chart = [], idx = []
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const th = j / rows * Math.PI, ph = i / cols * Math.PI * 2, n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]
    pos.push(...n.map((v, k) => v * r + at[k])); nrm.push(...n); chart.push(i / cols * K, j / rows * K * 0.5, i / cols * K, j / rows * K * 0.5)
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1
    idx.push(a, c, b, b, c, d)
  }
  const n = pos.length / 3
  return {
    position: new Float32Array(pos), normal: new Float32Array(nrm), chart: new Float32Array(chart), index: new Uint32Array(idx),
    color: new Float32Array(n * 3).map((_, i) => color[i % 3]), relief: new Float32Array(n * 4).map((_, i) => i % 4 === 0 ? 1 : 0),
    surface: new Float32Array(n * 4).map((_, i) => [0.6, 0, 0.5, 0][i % 4]), info: new Float32Array(n * 4), groups: [{ slot, start: 0, count: idx.length }]
  }
}
function merge(a, b) {
  const out = {}, n = a.position.length / 3
  for (const k of ['position', 'normal', 'chart', 'color', 'relief', 'surface', 'info']) { out[k] = new Float32Array(a[k].length + b[k].length); out[k].set(a[k]); out[k].set(b[k], a[k].length) }
  out.index = new Uint32Array(a.index.length + b.index.length); out.index.set(a.index); out.index.set(b.index.map(i => i + n), a.index.length)
  out.groups = [{ ...a.groups[0] }, { slot: b.groups[0].slot, start: a.index.length, count: b.index.length }]
  return out
}
const view = { dir: [0, 0, 1], target: [0, 0, 0], height: 2.6 }
const lumAt = (img, W, x, y) => { const o = (y * W + x) * 3; return (img[o] + img[o + 1] + img[o + 2]) / 3 }
function edges(img, W, H) {
  let s = 0, n = 0
  for (let y = H * 0.3 | 0; y < H * 0.7; y++) for (let x = W * 0.3 | 0; x < W * 0.7; x++) { s += Math.abs(lumAt(img, W, x + 1, y) - lumAt(img, W, x - 1, y)) + Math.abs(lumAt(img, W, x, y + 1) - lumAt(img, W, x, y - 1)); n++ }
  return s / n
}

test('relief maps are sampled per pixel in the charts (positive control: no layers, smooth)', () => {
  const m = sphere(), W = 160, H = 160
  const plain = render(m, view, W, H)
  const relief = render({ ...m, reliefs: [{ map: 'pebble', repeat: 2, depth: 1, mask: 0 }] }, view, W, H)
  const e0 = edges(plain, W, H), e1 = edges(relief, W, H)
  assert.ok(e1 > e0 * 2 + 1, `relief should add surface detail: ${e0.toFixed(2)} -> ${e1.toFixed(2)}`)
  // and the mask fades it out
  const masked = render({ ...m, relief: m.relief.map(() => 0), reliefs: [{ map: 'pebble', repeat: 2, depth: 1, mask: 0 }] }, view, W, H)
  assert.ok(edges(masked, W, H) < e0 + 1)
})

test('backdrop is the paintings\' neutral grey, and the key comes from the upper left', () => {
  const m = sphere(), W = 120, H = 120, img = render(m, view, W, H)
  for (let j = 0; j < 3; j++) assert.ok(Math.abs(img[(5 * W + 5) * 3 + j] - BACKDROP[j] * 255) < 4, `backdrop channel ${j}: ${img[(5 * W + 5) * 3 + j]}`)
  const ul = lumAt(img, W, 42, 42), lr = lumAt(img, W, 78, 78)
  assert.ok(ul > lr + 15, `upper left ${ul} should be lit brighter than lower right ${lr}`)
})

test('gel lets what is behind it show through; glow blooms past its edge', () => {
  const W = 120, H = 120
  const back = sphere({ r: 0.5, color: [0.6, 0.02, 0.02], at: [0, 0, -1] }), gel = sphere({ r: 1, slot: 4, color: [0.3, 0.32, 0.35] })
  const both = render(merge(back, gel), view, W, H), alone = render(merge(sphere({ r: 0.5, color: [0.02, 0.4, 0.02], at: [0, 0, -1] }), gel), view, W, H)
  const o = (60 * W + 60) * 3
  assert.ok(both[o] - both[o + 1] > alone[o] - alone[o + 1] + 20, 'a red core should tint the gel centre red')
  const lamp = sphere({ r: 0.4 }), dark = render(lamp, view, W, H)
  lamp.surface = lamp.surface.map((v, i) => i % 4 === 1 ? 1 : v)
  const lit = render({ ...lamp, material: { glow: [1, 0.6, 0.2] } }, view, W, H)
  const halo = (60 * W + 60 + 26) * 3 // just outside the lamp's edge
  assert.ok(lit[halo] > dark[halo] + 6, `bloom should spill on to the backdrop: ${dark[halo]} -> ${lit[halo]}`)
})

test('png round trip and cutout of a creature from a grey backdrop with a floor shadow', () => {
  const W = 200, H = 150, rgb = new Uint8Array(W * H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3, body = ((x - 100) / 50) ** 2 + ((y - 70) / 28) ** 2 < 1
    const n = ((x * 7 + y * 13) % 9) * 3, sh = Math.round(22 * Math.max(0, 1 - ((x - 105) / 50) ** 2 - ((y - 108) / 9) ** 2))
    const c = body ? [90 + n, 70 + n, 55] : [100 - sh, 99 - sh, 98 - sh]
    rgb.set(c, o)
  }
  const path = join(mkdtempSync(join(tmpdir(), 'lookdev-')), 'p.png')
  png(path, W, H, rgb)
  const back = readPng(path)
  assert.deepEqual([back.width, back.height], [W, H])
  assert.deepEqual([...back.rgb.subarray(0, 30)], [...rgb.subarray(0, 30)])
  const M = cutout(back, W, H)
  let tp = 0, fp = 0, fn = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const body = ((x - 100) / 50) ** 2 + ((y - 70) / 28) ** 2 < 1, m = M[y * W + x]; if (m && body) tp++; else if (m) fp++; else if (body) fn++ }
  assert.ok(tp / (tp + fp + fn) > 0.9, `cutout overlap ${(tp / (tp + fp + fn)).toFixed(2)}`)
  assert.ok(fp < 60, `the floor shadow is not the creature (${fp} stray pixels)`)
})

test('region report names a short tail', () => {
  const W = 120, H = 60, lab = new Uint8Array(W * H), M = new Uint8Array(W * H), T = REGIONS.indexOf('tail') + 1, B = REGIONS.indexOf('trunk') + 1
  for (let y = 25; y < 35; y++) for (let x = 10; x < 110; x++) {
    if (x >= 60) { lab[y * W + x] = B; M[y * W + x] = 1 } else { M[y * W + x] = 1; if (x >= 40) lab[y * W + x] = T }
  }
  const rep = regionReport(lab, M, W, H, 1), tail = rep.find(e => e.region === 'tail')
  assert.ok(tail.length < 0.5, `tail length ratio ${tail.length}`)
  assert.ok(tail.words.some(w => /tail \d+% too short/.test(w)), tail.words.join('; '))
  assert.ok(!rep.find(e => e.region === 'trunk').words.some(w => /short|long/.test(w)))
})

test('camera solve finds a known side view of our own creature', () => {
  const model = prepare(resolveGenome({ clade: 'sicklecrest', seed: 3 }), 'far'), d = Math.PI / 180, W = 192, H = 144
  const c = camera({ yaw: -90 * d, pitch: 10 * d, roll: 0, fov: 25 * d })
  const cam = { ...c, target: model.mid, height: model.size * 1.15 }
  cam.dist = cam.height / 2 / Math.tan(12.5 * d)
  const M = labels(model.pos, model.index, model.tri, cam, W, H).map(v => v ? 1 : 0)
  const best = solveCamera(model, M, W, H)
  assert.ok(best.score > 0.85, `overlap ${best.score.toFixed(2)}`)
  assert.ok(Math.abs(best.angles.yaw / d + 90) < 20, `yaw ${(best.angles.yaw / d).toFixed(0)}`)
  assert.ok(oklab(255, 255, 255)[0] > 0.99 && oklab(0, 0, 0)[0] < 0.01)
})

test('fit recovers longer legs from an outline made with them', async () => {
  const { fitGenes } = await import('../tools/fit.mjs')
  await import('../src/clades/stalker.js') // the test dummy: its body does not change under us
  const { OUTLINE } = await import('../tools/match.mjs')
  const base = resolveGenome({ clade: 'stalker', seed: 3 }), d = Math.PI / 180, W = 240, H = 180
  const genes = { ...base.genes, 'legs.length': 0.2 }
  const target = prepare(resolveGenome({ clade: 'stalker', seed: 3, archetype: base.archetype, genes: { ...genes, 'legs.length': 0.9 } }), OUTLINE)
  const c = camera({ yaw: -90 * d, pitch: 8 * d, roll: 0, fov: 25 * d }), cam = { ...c, target: target.mid, height: target.size * 1.15 }
  cam.dist = cam.height / 2 / Math.tan(12.5 * d)
  const M = labels(target.pos, target.index, target.tri, cam, W, H).map(v => v ? 1 : 0)
  const r = fitGenes({ genome: { clade: 'stalker', seed: 3, archetype: base.archetype, genes, yaw: -90 }, M, W, H, ids: ['legs.length'], starts: 1, budget: 12, keep: 0 })
  assert.ok(r.best.genes['legs.length'] >= 0.55, `legs gene 0.2 -> ${r.best.genes['legs.length']}`)
  assert.ok(r.best.score > r.base.score)
})

test('a view straight down still draws (up parallel to the view is replaced)', () => {
  const m = sphere(), W = 64, H = 64
  const img = render(m, { dir: [0, 1, 0], target: [0, 0, 0], height: 2.6 }, W, H, 'silhouette')
  let dark = 0
  for (let i = 0; i < W * H; i++) if (img[i * 3] < 100) dark++
  assert.ok(dark > W * H * 0.3, `straight-down view drew ${dark} body pixels`)
})

test('survey flags a head with its eyes taken away and a body painted the backdrop grey', async () => {
  const { inspect, loadWild, wildCreature } = await import('../tools/survey.mjs')
  const invent = await loadWild()
  let c = null
  for (let seed = 1; seed < 40 && !c; seed++) { const w = wildCreature(seed, invent, 'herd'); if (w.plan.chains.some(ch => ch.role === 'head') && w.mesh.groups.some(g => g.slot === 3)) c = w }
  assert.ok(c, 'a wild creature with a head and eyes')
  const { plan, mesh } = c, opts = { tile: [128, 96] }
  const plain = inspect(plan, mesh, opts)
  assert.ok(!plain.words.includes('a head with no eyes'))
  // eyes gone: their triangles join the flesh
  const blind = { ...mesh, groups: mesh.groups.map(g => g.slot === 3 ? { ...g, slot: 0 } : g) }
  assert.ok(inspect(plan, blind, opts).flags.includes('EYE'))
  // one flat grey, the backdrop's own
  const grey = { ...mesh, color: mesh.color.map(() => 0.127), patternColor: mesh.patternColor.map(() => 0.127), pattern: mesh.pattern.map(() => 1), reliefs: [] }
  const r = inspect(plan, grey, opts)
  assert.ok(r.flags.includes('VAL'), `value ${JSON.stringify(r.value)}`)
  assert.ok(plain.value.paint.spread > r.value.paint.spread)
})

test('gate: a torus has a tunnel and a sphere none; a cat runs about 10 m/s; a pigeon beats about 6 Hz', async () => {
  const { topology, topSpeed, wingbeat, cruiseSpeed } = await import('../tools/gate.mjs')
  const torus = (R = 1, r = 0.35, nu = 48, nv = 24) => {
    const pos = [], idx = []
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const u = i / nu * Math.PI * 2, v = j / nv * Math.PI * 2
      pos.push((R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u))
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i * nv + j, b = ((i + 1) % nu) * nv + j, c = ((i + 1) % nu) * nv + (j + 1) % nv, d = i * nv + (j + 1) % nv
      idx.push(a, b, c, a, c, d)
    }
    return { position: new Float32Array(pos), index: new Uint32Array(idx), count: pos.length / 3, part: new Int16Array(pos.length / 3).fill(-1), groups: [{ slot: 0, start: 0, count: idx.length }] }
  }
  assert.equal(topology(torus()).tunnels, 1)
  const s = sphere(), closed = { ...s, count: s.position.length / 3, part: new Int16Array(s.position.length / 3).fill(-1) }
  assert.equal(topology(closed).tunnels, 0)
  assert.ok(topology(closed).volume > 3.5 && topology(closed).volume < 4.5, `unit sphere volume ${topology(closed).volume}`)
  const cat = topSpeed(4)
  assert.ok(cat > 8 && cat < 12, `cat ${cat}`)
  assert.ok(topSpeed(6000) < topSpeed(100), 'the largest are not the fastest')
  const cruise = cruiseSpeed(0.35)
  assert.ok(cruise > 11 && cruise < 18, `pigeon cruise ${cruise}`)
  assert.ok(cruiseSpeed(700) > cruiseSpeed(1), 'heavy fliers must fly faster')
  const pigeon = wingbeat(0.35, 0.65, 0.065)
  assert.ok(pigeon > 4 && pigeon < 9, `pigeon ${pigeon}`)
})
