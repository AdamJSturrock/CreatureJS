// Casquewing: a plump plumed raptor body hung under four clear dragonfly wings,
// a hollow windowed casque towering over the skull, a long decurved serrated beak,
// dangling hooked talons and a long tail ending in a broad vertical fan.
// It hovers nose-up with the head tilted, and perches.
//
// Builder units: one torso length, rump to chest, with heights as measured from
// the ground under a hovering animal. The casque and the wings are sheets from the
// veilwing part (see veilray.js); the tail fan is the 'casquefan' part defined here.

import { defineClade, gene, count } from '../genome/genome.js'
import { add, sub, scale, mad, mix, norm, cross, dot, perp, len, lerp, clamp, smoothstep, sampleList, sampleCurve, qEuler, qAxis, TAU } from '../core/math.js'
import { definePart } from '../body/parts/index.js'
import { rot, prof, bump, curveLine } from '../body/parts/kit.js'
import { SLOT } from '../body/sink.js'
import { cameraEye, TEMPERS } from './kit/head.js'
import { emitSheet2 } from './veilray.js'

const D = Math.PI / 180

/**
 * Part 'casquefan': a fan of stiff feathers from the end of a chain, spread in the plane of `dir` and `plane`.
 * Each feather is a ray with a raised shaft; the rim is scalloped between them. along runs root to rim, so a
 * hard slot colours the rim with hardTip. spec: length*, spread, rays, scallop, dir, plane, thickness, slot.
 */
function casquefan(ctx, spec) {
  const { plan, sink } = ctx, u = plan.unit, chain = plan.chains[spec.chain], t = spec.t ?? 1
  const root = chain.point(t), d = norm(spec.dir ?? chain.dir(t)), w = perp(spec.plane ?? [0, 1, 0], d), nf = cross(d, w)
  const L = spec.length * u, spread = spec.spread ?? 1.5, rays = spec.rays ?? 13, scallop = spec.scallop ?? 0.16
  const rows = ctx.lod(spec.rows ?? 8, 4, 24), cols = ctx.lod(spec.cols ?? Math.max(26, rays * 3), 8, 96), th = (spec.thickness ?? 0.006) * u
  const P = [], H = [], M = []
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
    const v = k / cols, s = i / rows, a = (v - 0.5) * spread, ray = Math.abs(Math.cos(Math.PI * rays * v)) ** 6
    const reach = (1 - 0.22 * (2 * v - 1) ** 2) * (1 - scallop * (1 - Math.abs(Math.cos(Math.PI * rays * v)) ** 0.5) * s ** 3)
    const r = lerp(0.04, 1, s) * L * lerp(1, reach, s), dir = rot(d, nf, a)
    P.push(mad(mad(root, dir, r), nf, r * ((spec.cup ?? 0.08) * (2 * v - 1) ** 2 + 0.03 * Math.sin(Math.PI * rays * v))))
    H.push(th * (0.4 + 2.2 * ray * (1 - s * 0.7) + 2 * (1 - s) ** 4) * (i === rows ? 0.2 : 1))
    M.push({ s, v, ray })
  }
  const skin = ctx.skinAt(chain, t), W = cols + 1
  emitSheet2(sink, P, H, rows + 1, W, {
    up: () => nf, slot: () => SLOT[spec.slot ?? 'hard'], skin: () => skin,
    meta: (i, k) => { const m = M[i * W + k]; return { uv: [m.v, m.s], chainT: [t, 0, 0, 0], info: [chain.id, 0, 0, 0], field: [lerp(0.55, 1, m.s) * (1 - 0.25 * m.ray), m.ray * 0.5, 0.4, lerp(0.05, 1, smoothstep(0.35, 1, m.s))] } }
  })
}
definePart('casquefan', casquefan)

export default defineClade({
  id: 'casquewing', name: 'Casquewing', medium: 'air', measure: 'length', size: { min: 0.3, max: 5, typical: 1.6 },
  about: 'Hollow windowed casque, serrated hooked beak, four clear veined wings over a plumed raptor body, fan-tipped tail',
  genes: {
    'body.bulk': gene(0.82, 1.3, 1),
    'body.pitch': gene(0.45, 0.95, 0.72, { axes: {} }),
    'neck.length': gene(0.7, 1.4, 1),
    'head.size': gene(0.85, 1.25, 1),
    'snout.length': gene(0.65, 1.4, 1),
    'beak.hook': gene(0.5, 1.4, 1),
    'beak.teeth': count(0, 11, 8, { axes: { ornate: 0.5 } }),
    'casque.size': gene(0.55, 1.5, 1),
    'casque.sweep': gene(0, 1, 0.5, { axes: { ornate: 0.3 } }),
    'casque.windows': count(3, 11, 8, { axes: { ornate: 0.7, mature: 0.4 } }),
    'eyes.size': gene(0.8, 1.3, 1),
    'wings.span': gene(0.8, 1.3, 1),
    'wings.chord': gene(0.75, 1.3, 1),
    'wings.raise': gene(0, 1, 0.55),
    'hindwings.size': gene(0.6, 1.15, 0.9),
    'tail.length': gene(0.7, 1.5, 1),
    'fan.size': gene(0.6, 1.5, 1),
    'legs.length': gene(0.8, 1.25, 1),
    'claws.size': gene(0.7, 1.5, 1),
    'ruff.size': gene(0.4, 1.6, 1),
    'tuft.size': gene(0, 1.5, 1),
    'feathers.count': count(30, 120, 70, { axes: { ornate: 0.3 } })
  },
  archetypes: [
    { name: 'helmkite', size: 1.6, genes: {},
      skin: { scheme: 'slate', covering: 'feather', pattern: [{ kind: 'bellyLine', coverage: 0.1, color: 'mark2' }],
        palette: { dorsal: '#2c3b41', flank: '#3d585b', ventral: '#968a74', mark2: '#9a8e78', limb: '#3b3532', extremity: '#1f1b19', accent: '#c4562a', hard: '#4f5e58', hardTip: '#b5532a', membrane: '#a9aea6', iris: '#6a3c16', sclera: '#211d1a', inner: '#6b2a22' } } },
    { name: 'sawbill', size: 1.2, genes: { 'snout.length': 1.38, 'beak.hook': 0.65, 'beak.teeth': 11, 'casque.size': 0.6, 'casque.windows': 3, 'wings.chord': 0.85, 'neck.length': 1.3, 'tail.length': 1.2, 'fan.size': 0.75 },
      skin: { scheme: 'forest', covering: 'feather', pattern: [{ kind: 'bellyLine', coverage: 0.4, color: 'mark2' }, { kind: 'stripes', coverage: 0.4 }], palette: { hard: '#4a4638', hardTip: '#a8842e', membrane: '#8e8f78', sclera: '#26241f', extremity: '#1f1d18' } } },
    { name: 'lanternhelm', size: 2.2, genes: { 'casque.size': 1.5, 'casque.windows': 8, 'casque.sweep': 0.9, 'snout.length': 0.8, 'beak.teeth': 5, 'body.bulk': 1.15, 'ruff.size': 1.5, 'fan.size': 1.35, 'hindwings.size': 1.1 },
      skin: { scheme: 'rust', covering: 'feather', pattern: [{ kind: 'bellyLine', coverage: 0.3, color: 'mark2' }, { kind: 'stripes', coverage: 0.35 }], palette: { hard: '#4d4038', hardTip: '#3f9a8c', membrane: '#8a7a6a', sclera: '#221c19', extremity: '#1d1916' } } },
    { name: 'needlewing', size: 0.55, genes: { 'body.bulk': 0.85, 'wings.span': 1.28, 'wings.chord': 0.78, 'hindwings.size': 1.1, 'casque.size': 0.75, 'tail.length': 0.75, 'fan.size': 0.7, 'snout.length': 1.1, 'ruff.size': 0.5, 'eyes.size': 1.25 },
      skin: { scheme: 'oilslick', covering: 'feather', pattern: [{ kind: 'bellyLine', coverage: 0.35, color: 'mark2' }], palette: { hard: '#3a4048', hardTip: '#2f8f7f', membrane: '#7f8c90', sclera: '#1e2124', extremity: '#16181b' } } },
    { name: 'ashbaron', size: 4.2, genes: { 'body.bulk': 1.28, 'neck.length': 0.8, 'casque.size': 1.2, 'casque.windows': 4, 'snout.length': 0.9, 'beak.hook': 1.35, 'claws.size': 1.4, 'legs.length': 1.15, 'wings.chord': 1.25, 'ruff.size': 1.4 },
      skin: { scheme: 'ash', covering: 'feather', pattern: [{ kind: 'bellyLine', coverage: 0.5, color: 'mark2' }, { kind: 'speckle', coverage: 0.4 }], palette: { hard: '#4a4744', hardTip: '#9e2f26', membrane: '#8f8d88', sclera: '#211f1d', extremity: '#1a1817' } } }
  ],
  temper: { bold: 0.65, calm: 0.4 },

  grow(b, g, ctx) {
    const { allo } = ctx, rng = ctx.rng('casquewing')
    const young = allo.young ?? 0, elder = allo.elder ?? 0, orn = allo.ornament ?? 1
    const bulk = g('body.bulk') * (allo.bulk ?? 1) ** 0.5, pitch = g('body.pitch')
    // The torso, from rump to shoulders, pitched nose-up about the hips.
    const lift = (p, k = 1) => { const a = (pitch - 0.45) * k, dy = p[1] - 1.0, dz = p[2]; return [p[0], 1.0 + dy * Math.cos(a) + dz * Math.sin(a), dz * Math.cos(a) - dy * Math.sin(a)] }
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 5,
      points: [[0, 1.0, -0.06], [0, 1.17, 0.32], [0, 1.33, 0.64], [0, 1.46, 0.84]].map(p => lift(p)),
      radius: [0.13, 0.215, 0.24, 0.18].map(r => r * bulk), width: [0.9, 0.9, 0.88, 0.88], height: [1, 1.05, 1.08, 1.05] })
    const R = qEuler(-pitch, 0, 0)
    // Breast and keel, belly, rump: a plump bird, not a tube.
    b.mass({ on: spine, at: lift([0, 1.27, 0.8]), r: [0.2 * bulk, 0.23 * bulk, 0.19], rot: R, blend: 0.1 })
    b.mass({ on: spine, at: lift([0, 1.08, 0.4]), r: [0.13 * bulk, 0.12 * bulk, 0.2], rot: R, blend: 0.1 })
    b.mass({ on: spine, at: lift([0, 1.0, 0.04]), r: [0.13 * bulk, 0.13 * bulk, 0.15], blend: 0.08 })
    // Hollows: a tucked waist behind the breast and a pit under each wing root, so the body is carved, not inflated.
    b.pair(sd => {
      b.carve({ on: spine, at: lift([sd * 0.19 * bulk, 1.06, 0.5]), r: [0.06, 0.12, 0.2], rot: R, blend: 0.07 })
      b.carve({ on: spine, at: lift([sd * 0.2 * bulk, 1.36, 0.5]), r: [0.05, 0.06, 0.12], rot: R, blend: 0.05 })
    })
    // Flight muscle over the shoulders where the wings hinge.
    b.pair(sd => b.mass({ on: spine, at: lift([sd * 0.11, 1.48, 0.62]), r: [0.12, 0.08, 0.17], rot: qEuler(-pitch, 0, sd * 0.3), blend: 0.08 }))

    // Neck: short, thick, curving up then forward under a shaggy ruff.
    const NL = g('neck.length') * (allo.neck ?? 1)
    const n0 = spine.point(1)
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3,
      points: [n0, add(n0, [0, 0.1 * NL, 0.06]), add(n0, [0, 0.19 * NL, 0.07]), add(n0, [0, 0.25 * NL, 0.1])],
      radius: [0.17 * bulk, 0.14, 0.125, 0.12], height: 1.1, width: 0.95, blend: 0.1, limits: [{ max: 0.6 }] })

    // Head: cranium on the end of the neck, beak sheathing its front.
    const HS = 1.3 * g('head.size') * (allo.head ?? 1) ** 0.5, SN = g('snout.length'), hook = g('beak.hook')
    const O = add(neck.point(1), [0, 0.0, -0.02]), L = 0.46 * HS
    const P = (x, y, z) => [x * L, O[1] + y * L, O[2] + z * L], V = (x, y, z) => norm([x, y, z])
    const head = b.chain({ name: 'head', role: 'head', on: neck, at: 1, joints: 2,
      points: [P(0, 0.02, 0), P(0, 0.06, 0.38), P(0, 0.0, 0.76), P(0, -0.08, 1.0)],
      radius: [0.14, 0.15, 0.12, 0.075].map(r => r * HS), width: [0.92, 0.88, 0.82, 0.86], height: 1, square: 0.15, blend: 0.08,
      limits: [{ max: 0.7, twist: 0.6 }] })
    // Supraorbital brow: a dark shelf over each eye.
    const er = 0.07 * g('eyes.size') * (allo.eye ?? 1) ** 0.5, eyeAt = [0.235, -0.01, 0.6], gaze = [0.48, 0.02, 0.88]
    b.pair(sd => b.mass({ on: head, shape: 'capsule', at: P(sd * 0.15, eyeAt[1] + er * 1.25, eyeAt[2] + er * 1.6), to: P(sd * (eyeAt[0] + 0.03), eyeAt[1] + er * 1.2, eyeAt[2] - er * 1.4), r: [er * 0.55 * L, er * 0.62 * L], blend: er * 0.3 * L }))
    // Temporal hollow behind the eye.
    b.pair(sd => b.carve({ on: head, at: P(sd * 0.25, eyeAt[1] + 0.02, eyeAt[2] - er * 2.6), r: [0.04 * L, 0.07 * L, 0.09 * L], blend: 0.03 * L }))
    // Cheeks and jaw muscle behind the gape.
    b.pair(sd => b.mass({ on: head, at: P(sd * 0.19, -0.19, 0.42), r: [0.08 * L, 0.11 * L, 0.16 * L], blend: 0.05 * L }))
    const c = { b, P, V, L, head, recess: 0.45, temper: { ...TEMPERS.menacing, cover: 0.36, lower: 0.8, tilt: -0.1, arch: 0.55 } }
    const eyes = b.pair((sd, n) => cameraEye(c, sd, n, eyeAt, gaze, er, 'round', true))

    // Beak: upper half hooked down over a lower half modelled 16 degrees open.
    const bl = 0.62 * SN / L, open = 16 * D
    b.part('beak', { on: head, t: 0.8, length: 0.62 * SN, dir: V(0, -0.22, 1), hook: 1.0 * hook, serrate: 0, width: 0.08 * HS, depth: 0.105 * HS, ridge: 0.2, slot: 'hard', joint: head.tip })
    void 0
    const hinge = P(0, -0.2, 0.46), sw = (p, a) => { const dy = p[1] - hinge[1], dz = p[2] - hinge[2], co = Math.cos(a), si = Math.sin(a); return [p[0], hinge[1] + dy * co - dz * si, hinge[2] + dy * si + dz * co] }
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.5, points: [hinge, sw(P(0, -0.24, 0.74), open), sw(P(0, -0.27, 0.95), open)],
      radius: [0.06 * HS, 0.05 * HS, 0.04 * HS], width: [1.4, 1.1, 0.95], height: 0.7, blend: 0.03, style: { open },
      limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.8 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.part('beak', { on: jaw, t: 0.75, lower: true, length: 0.5 * SN, dir: norm(sub(sw(P(0, -0.42, 1.6), open), sw(P(0, -0.27, 0.95), open))), hook: 0.55 * hook, width: 0.06 * HS, depth: 0.06 * HS, slot: 'hard', joint: jaw.tip })
    b.carve({ on: head, all: true, at: P(0, -0.2, 0.75), r: [0.05 * L, 0.04 * L, 0.16 * L], region: 'mouth', blend: 0.02 * L })
    // Serrations: backward-raked bony teeth along both cutting edges, on the beak's own edge line.
    const nT = g('beak.teeth')
    const upperSpec = { t: 0.8, length: 0.62 * SN, dir: V(0, -0.22, 1), hook: 1.0 * hook, width: 0.08 * HS, depth: 0.105 * HS }
    const lowerSpec = { t: 0.75, lower: true, length: 0.5 * SN, dir: norm(sub(sw(P(0, -0.42, 1.6), open), sw(P(0, -0.27, 0.95), open))), hook: 0.55 * hook, width: 0.06 * HS, depth: 0.06 * HS }
    b.pair(sd => {
      for (let i = 0; i < nT; i++) {
        const f = lerp(0.2, 0.84, (i + 0.5) / nT), k = 1 - f * 0.55
        const up = beakEdge(head, upperSpec, f, sd), lo = beakEdge(jaw, lowerSpec, f * 0.95, sd)
        b.part('spike', { on: head, at: up.at, dir: norm(mad(up.out, up.d, -0.4)), length: 0.05 * HS * k, radius: 0.014 * HS * k, curve: -0.25, slot: 'hard', joint: head.tip, collar: false, sides: 5, rings: 3 })
        if (i < nT - 1) b.part('spike', { on: jaw, at: lo.at, dir: norm(mad(lo.out, lo.d, -0.35)), length: 0.038 * HS * k, radius: 0.012 * HS * k, curve: -0.2, slot: 'hard', joint: jaw.tip, collar: false, sides: 5, rings: 3 })
      }
    })

    // Casque: a hollow helm of bone over the skull, pierced by windows, swept back to a horn.
    const CS = g('casque.size') * orn ** 0.6 * (1 - young * 0.4), sweep = g('casque.sweep')
    const hk = 0.55 + 0.45 * CS, horn = [0, 0.95 * hk, -0.4 - 0.4 * sweep * CS]
    const base = [[0, 0.14, 0.98], [0, 0.27, 0.72], [0, 0.31, 0.42], [0, 0.26, 0.12], [0, 0.42 * hk, -0.14], horn].map(([x, y, z]) => P(x, y, z))
    const rim = [[0, 0.22, 1.0], [0, 0.66 * hk, 0.8], [0, 0.98 * hk, 0.46], [0, 1.08 * hk, 0.1], [0, 1.03 * hk, -0.22], horn].map(([x, y, z]) => P(x, y, z))
    // Windows in a honeycomb of three staggered rows, largest in the middle, leaving thin bony struts between.
    let arc = 0
    for (let i = 1; i <= 20; i++) arc += len(sub(sampleCurve(base, i / 20), sampleCurve(base, (i - 1) / 20)))
    const cells = []
    for (const [v, k, n, off] of [[0.52, 1, 4, 0.3], [0.26, 0.7, 4, 0.6], [0.78, 0.62, 3, 0.45]]) for (let j = 0; j < n; j++) {
      const sw = lerp(0.14, 0.86, (j + off) / n), h = len(sub(sampleCurve(rim, sw), sampleCurve(base, sw)))
      const bb = Math.min(h * 0.13 * k, arc * 0.3 / n), aa = Math.min(bb * 1.25, arc * 0.34 / n)
      cells.push({ w: [sw + rng.range(-0.015, 0.015), v + rng.range(-0.02, 0.02), aa * (1 + rng.range(-0.1, 0.1)), bb], k: k * (1 - Math.abs(sw - 0.5)) })
    }
    const nW = Math.round(g('casque.windows') * (1 - young * 0.5))
    const wins = cells.sort((x, y) => y.k - x.k).slice(0, nW).map(c => c.w)
    b.part('veilwing', { on: head, at: base[0], o: base[0], le: base, te: rim, t: [0.95, 0.7, 0.4, 0.1, 0, 0], spar: [0.07, 0.125, 0.135, 0.12, 0.075, 0.015].map(r => r * HS),
      helm: { edge: 0.022 * HS, dome: 2.2 }, skin: 0.03, camber: 0, windows: wins, rim: 0.012 * HS, slot: 'hard', along: [0.12, 0.42], rows: 34, cols: 16, veinShade: 0 })

    // Wings: four clear veined blades, the fore pair raised, the hind pair level.
    const span = 1.15 * g('wings.span') * (1 - young * 0.15), chordK = g('wings.chord'), raise = g('wings.raise'), HW = g('hindwings.size')
    const wingSet = [
      { name: 'forewing', at: 0.86, root: [0.16, 1.5, 0.68], mid: [0.92, 1.76 + 0.5 * raise, 0.4], tip: [1.62, 1.95 + 1.15 * raise, 0.02], chord: [0.12, 0.34, 0.5, 0.5, 0.36, 0].map(x => x * chordK), k: span, tilt: 1.5 },
      { name: 'hindwing', at: 0.74, root: [0.16, 1.38, 0.56], mid: [0.84, 1.36 + 0.02 * raise, 0.34], tip: [1.4, 1.3 + 0.04 * raise, 0.1], chord: [0.1, 0.27, 0.36, 0.35, 0.25, 0].map(x => x * chordK), k: span * HW, tilt: 1.1 }
    ]
    const wings = []
    for (const W of wingSet) b.pair((sd, n) => {
      const ak = W.k * (1 + rng.range(-0.025, 0.025)), ay = rng.range(-0.03, 0.03)
      const sc = p => { const r = lift(p, 0.6); return [sd * (W.root[0] + (r[0] - W.root[0]) * ak), W.root[1] + (r[1] - W.root[1]) * ak + ay * (r[0] - W.root[0]), W.root[2] + (r[2] - W.root[2]) * ak] }
      const root = sc(W.root), mid = sc(W.mid), tip = sc(W.tip)
      const wing = b.chain({ name: W.name + n, role: 'wing', build: 'bones', on: spine, at: W.at, points: [root, mid, tip], radius: 0.02,
        limits: [{ max: 1.1, twist: 0.6 }, { max: 0.25, twist: 0.2 }] })
      wings.push(wing)
      const ST = [0, 0.15, 0.4, 0.7, 0.9, 1]
      const le = ST.map(s => { const p = s < 0.5 ? mix(root, mid, s * 2) : mix(mid, tip, s * 2 - 1); return mad(p, [0, 1, 0], 0.03 * Math.sin(Math.PI * s) * W.k) })
      const te = ST.map((s, i) => {
        const d = norm(sub(tip, root)), back = perp([0, -W.tilt, -1], d)
        return mad(mad(le[i], back, W.chord[i] * W.k), d, -0.04 * W.chord[i] * Math.sin(Math.PI * s))
      })
      b.part('veilwing', { on: wing, at: le[0], o: le[0], le, te, t: ST, spar: ST.map(s => lerp(0.014, 0.004, s)), skin: 0.003, camber: 0.025,
        ribEvery: 2, crossEvery: 2, ribH: 0.002, veinShade: 0.22, sparSlot: 'flesh', rows: 40, cols: 19, taper: 2.5,
        body: spine.id, bodyT: [0.9, 0.8], bodyMix: [0.7, 0, 0, 0, 0, 0] })
      // The wing base: a knob of hard hinge muscle where the blade meets the back.
      b.mass({ on: spine, at: mad(root, [0, -0.02, 0], 1), r: [0.06, 0.05, 0.07], blend: 0.05 })
    })

    // Tail: a feathered rod falling back from the rump to a broad vertical fan.
    const TL = 1.12 * g('tail.length') * (1 - young * 0.2), fanK = g('fan.size') * (1 - young * 0.3)
    const tp = [[0, 1.0, -0.04], [0, 0.86, -0.38], [0, 0.71, -0.76], [0, 0.63, -1.12], [0, 0.68, -1.42]].map(([x, y, z]) => lift([x * 0, 1.0 + (y - 1.0) * TL, z * TL], 0.3)).map((p, i) => [0.025 * Math.sin(i * 1.3), p[1], p[2]])
    const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 6, points: tp, radius: [0.13, 0.08, 0.064, 0.055, 0.045].map(r => r * bulk ** 0.5), height: 1.1, width: 0.9, blend: 0.1,
      limits: [{ max: 0.45 }], style: { spring: { hz: 1.6, zeta: 0.5, sag: 0.05 } } })
    b.part('casquefan', { on: tail, t: 1, dir: norm(sub(tp[4], tp[3])), plane: [0, 1, 0], length: 0.92 * fanK, spread: 1.6, rays: 12, scallop: 0.1, cup: 0.12, slot: 'hard' })

    // Legs: feathered thighs, scaly shanks, dangling raptor feet.
    const LG = g('legs.length') * (allo.limbLength ?? 1), CL = g('claws.size'), lr = allo.limb ?? 1
    let low = Infinity
    const legs = b.pair((sd, n) => {
      const hip = [sd * 0.11, 1.08, 0.3], pts = [hip, [sd * 0.13, 1.0, 0.46], [sd * 0.16, 1.02 - 0.36 * LG, 0.26], [sd * 0.18, 1.02 - 0.66 * LG, 0.36]]
      const leg = b.chain({ name: 'leg' + n, role: 'leg', on: spine, at: 0.22, points: pts, radius: [0.1, 0.06, 0.036, 0.03].map(r => r * lr), width: [1, 0.9, 0.85, 0.9], height: [1.05, 1.15, 1.15, 1], blend: 0.09,
        limits: [{ max: 0.9, twist: 0.3 }, { axis: [1, 0, 0], min: -1.2, max: 0.7 }, { axis: [1, 0, 0], min: -0.6, max: 1.6 }, { max: 0.9 }] })
      // Feathered trousers over the thigh, and the heel knob.
      b.mass({ on: leg, at: mix(pts[0], pts[1], 0.35), r: [0.11 * lr, 0.15, 0.13], blend: 0.1 })
      // Toes: three forward, curled under, and a hallux behind, each with a hooked talon.
      const ball = pts[3], toes = [[-0.38, 1], [0, 1.15], [0.38, 0.95], [Math.PI, 0.65]]
      toes.forEach(([a, k], i) => {
        const hallux = i === 3, dir = norm([sd * Math.sin(a) * (hallux ? 0.3 : 1), 0, Math.cos(a)]), tl = 0.21 * k * LG
        const t0 = mad(ball, dir, 0.02), t1 = add(mad(t0, dir, tl * 0.45), [0, -0.05, 0]), t2 = add(mad(t1, dir, tl * 0.3), [0, -0.07, 0]), t3 = add(mad(t2, dir, tl * 0.12), [0, -0.07, 0])
        const tpts = hallux ? [t0, add(mad(t0, dir, tl * 0.5), [0, -0.06, 0]), add(mad(t0, dir, tl * 0.7), [0, -0.12, 0])] : [t0, t1, t2, t3]
        const toe = b.chain({ name: `${hallux ? 'hallux' : 'toe' + i}${n}`, role: 'digit', build: 'sweep', on: leg, at: 1, points: tpts, radius: [0.028, 0.024, 0.02, 0.017].slice(0, tpts.length).map(r => r * lr),
          style: { sides: 7 }, limits: [{ max: 0.5 }, { axis: norm(cross(dir, [0, 1, 0])), min: -0.4, max: 1.2 }] })
        const tipP = tpts[tpts.length - 1], cdir = norm(add(scale(dir, 0.4), [0, -1, 0]))
        b.part('claw', { on: toe, at: tipP, dir: cdir, bend: scale(dir, -1), length: 0.09 * CL * (hallux ? 1.1 : 1), radius: 0.016 * CL * lr, curve: 1.5, joint: toe.tip, slot: 'flesh', collar: false, rings: 6, sides: 7 })
        low = Math.min(low, tipP[1] - 0.06 * CL)
      })
      return leg
    })
    for (const leg of legs) b.foot(leg, { radius: leg.point(1)[1] - low, kind: 'claw', toes: 4 })

    // Plumage: a shaggy ruff at the nape and cheek tufts behind the eyes.
    const ruff = g('ruff.size') * orn ** 0.5
    if (ruff > 0.05) b.part('tuft', { on: neck, from: 0.15, to: 0.85, theta: 0, spread: 3.6, count: Math.round(50 * ruff), length: [0.16, 0.26, 0.18].map(x => x * ruff), width: 0.05, lift: 0.7, droop: 0.2, curl: 0.3, clump: 0.5 })
    const tuft = g('tuft.size') * orn ** 0.5
    if (tuft > 0.05) b.pair(sd => b.part('tuft', { on: head, from: 0.1, to: 0.3, theta: sd * 1.9, spread: 0.7, count: Math.round(9 * tuft), length: [0.08, 0.12, 0.09].map(x => x * tuft), width: 0.03, lift: 0.7, droop: 0.05, curl: 0.4, clump: 0.6 }))
    const nf = g('feathers.count')
    b.part('tuft', { on: spine, from: 0.35, to: 0.95, theta: 0, spread: 2.6, count: Math.round(nf * 0.45), length: [0.08, 0.11, 0.09], width: 0.04, lift: 0.3, droop: 0.15, curl: 0.2, clump: 0.45 })
    b.part('tuft', { on: spine, from: 0.3, to: 0.98, theta: Math.PI, spread: 2.4, count: Math.round(nf * 0.5), length: [0.07, 0.1, 0.08], width: 0.045, lift: 0.4, droop: 0.35, curl: 0.15, clump: 0.3 })
    b.part('tuft', { on: tail, from: 0.08, to: 0.92, theta: 0, spread: 3.4, count: Math.round(nf * 0.4), length: [0.09, 0.07, 0.05], width: 0.035, lift: 0.18, droop: 0.05, curl: 0.1, clump: 0.3 })
    for (const leg of legs) b.part('tuft', { on: leg, from: 0.02, to: 0.42, theta: 0, spread: TAU, count: Math.round(nf * 0.22), length: [0.08, 0.1, 0.07], width: 0.04, lift: 0.25, droop: 0.55, curl: 0.1, clump: 0.4 })
    // Cheek flash: a fan of stiff quills behind each eye, slate at the root and burnt orange at the tips.
    const flash = g('tuft.size') * orn ** 0.5
    if (flash > 0.05) b.pair(sd => {
      const n = Math.round(4 + 3 * flash)
      for (let i = 0; i < n; i++) {
        const f = i / Math.max(1, n - 1), a = lerp(-0.4, 0.9, f)
        b.part('spine', { on: head, t: 0.3 + 0.06 * f, theta: sd * lerp(2.0, 1.2, f), dir: norm([sd * 0.45, Math.sin(a) * 0.7, -1]), length: 0.12 * flash * (1 - 0.35 * Math.abs(f - 0.45)), radius: 0.013, flat: 0.35, curve: 0.4, bend: [0, -1, 0], slot: 'hard', joint: head.base, sides: 5, rings: 4 })
      }
    })
    b.focus(P(0, 0.1, 0.6), 0.9 * L, 2)
    b.socket('mouth', { on: jaw, at: P(0, -0.3, 1.0 + bl * 0.4), dir: V(0, -0.5, 1) })
    b.socket('strike', { on: head, at: beakEdge(head, upperSpec, 0.98, 0).at, dir: V(0, -0.7, 0.7) })
    b.socket('eyes', { on: head, at: scale(add(eyes[0].at, eyes[1].at), 0.5), dir: V(0, 0, 1) })
    b.socket('saddle', { on: spine, t: 0.7, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.6 })
    b.drive('flap', { chains: wings.map(w => w.name), up: 0.85, down: 0.7, power: 0.5, fold: 0.25, upfold: 0, hover: 0.55, soar: 0.15, tandem: 0.25 })
    b.info.signature = { phases: [
      { name: 'tilt', dur: 0.5, f: 1.8, z: 0.9, goal: { headRoll: 0.45, head: -0.15, neck: -0.1, alert: 1 } },
      { name: 'display', dur: 0.9, f: 2.4, z: 0.55, goal: { headRoll: -0.35, head: -0.3, jaw: 0.7, puff: 0.6, frill: 0.8 }, emit: 'voice:call', wobble: { jaw: [0.1, 5] } },
      { name: 'recover', dur: 0.8, f: 1.2, z: 1, goal: {} }
    ] }
    void eyes
  },

  skin(g, ctx) {
    return { covering: 'feather', medium: 'air', glowAmount: ctx.allo?.glow ?? 0 }
  }
})

// Where the beak part puts its cutting edge, f from base (0) to tip (1), on side sd. Mirrors parts/beaks.js
// in builder units so teeth sit on the edge. Returns { at, d (along the beak), out (the way a tooth points) }.
function beakEdge(chain, spec, f, sd) {
  const fr = chain.frame(spec.t), R = chain.radiusAt(spec.t), sign = spec.lower ? -1 : 1, rows = 10
  const dir = norm(spec.dir), up = perp(fr.up, dir), base = mad(fr.pos, up, -sign * spec.depth * 0.25), back = R * 0.5
  const line = curveLine(mad(base, dir, -back), dir, scale(up, -sign), spec.length + back, { curve: spec.hook, curl: 0.8, steps: rows })
  const x = clamp(f) * rows, i = Math.min(rows - 1, Math.floor(x)), q = x - i
  const c = mix(line.p[i], line.p[i + 1], q), d = norm(mix(line.d[i], line.d[i + 1], q)), upv = perp(scale(mix(line.b[i], line.b[i + 1], q), -sign), d)
  const lat = cross(d, upv), w = spec.width * Math.max(0, 1 - f ** 1.25) ** 0.75 * (spec.lower ? 0.93 : 1)
  return { at: mad(c, lat, sd * w * 0.82 * Math.sign(dot(lat, [1, 0, 0]) || 1)), d, out: scale(upv, -sign) }
}
