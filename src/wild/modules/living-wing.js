// The living wing: an animal that is all wing, like a ray of the air. A flat diamond disc runs out into
// crescent wings whose fleshy roots thin into veined, windowed margins; a prow head with hooded eyes
// and a wide mouth, hooked feeding lobes for a filter feeder, and the design's tail as twin ribbons,
// one whip or a fan. Distilled from the veilray. No legs: it lives on the wing.
import { defineModule } from './index.js'
import { membraneSkin } from './flight.js'
import { add, sub, scale, mad, mix, norm, len, lerp, clamp, sampleCurve, qLook } from '../../core/math.js'
import { cameraEye, TEMPERS } from '../../clades/kit/head.js'
import './sheets.js'

const flies = d => d.plan === 'flier' || (d.limbs ?? []).some(l => l.job === 'fly')

export default defineModule({
  id: 'living-wing', slot: 'whole', tags: ['flier', 'membrane', 'ray', 'filter'],
  fits(d) {
    if (!flies(d) || d.body?.form !== 'membrane') return 0
    if (d.diet === 'filter') return 0.97
    if (d.diet === 'plant' || d.diet === 'insect') return d.size > 1.5 ? 0.86 : 0.5
    return d.size > 3 ? 0.6 : 0.3
  },
  params: { span: [1.3, 1.75], sweep: [0.25, 0.95], extent: [0.3, 0.65], windows: { int: [0, 9] }, lobes: [0, 1.4], arch: [0.08, 0.2], bulk: [0.85, 1.25] },
  why: 'all of its body is wing: it rides the air and sieves it',
  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g, rng = ctx.rng('living-wing'), allo = ctx.allo
    const bulk = p.bulk * g('body.bulk'), span = p.span, sweep = p.sweep, extent = p.extent
    // disc: a flattened diamond, rear notch (z 0) to the shoulders
    const spine = b.chain({ name: 'spine', role: 'spine', joints: 5,
      points: [[0, -0.005, 0], [0, 0.035, 0.24], [0, 0.05, 0.48], [0, 0.035, 0.72]],
      radius: [0.028, 0.052, 0.064, 0.064].map(r => r * bulk), width: [4.2, 4.0, 3.6, 3.2].map(w => w / Math.sqrt(bulk)), height: 1, square: 0.12 })
    // head: the front of the disc, a flat prow over a wide mouth
    const HS = g('head.size') * allo.head ** 0.5, hz0 = 0.68, prow = hz0 + 0.4 * HS
    const head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, joints: 2,
      points: [[0, 0.035, hz0], [0, 0.018, hz0 + 0.15 * HS], [0, -0.008, hz0 + 0.28 * HS], [0, -0.045, prow]],
      radius: [0.088 * bulk, 0.064 * HS, 0.046 * HS, 0.016 * HS], width: [2.8, 2.45, 2.2, 2.6], height: [1, 1, 1, 0.75], square: 0.25, blend: 0.08,
      limits: [{ max: 0.3, twist: 0.25 }] })
    // the crescent: stations from the root (s 0) to the needle tip (s 1), raised in a gull arch
    const ST = [0, 0.22, 0.45, 0.68, 0.86, 1], xs = ST.map(s => 0.1 + s * (span - 0.1)), back = 0.06 + sweep * 0.14
    const leZ = [0.8, 0.745, 0.6, 0.37, 0.12, -0.06].map((z, i) => z * lerp(1.05, 0.95, sweep) - back * ST[i] ** 2.2)
    const teZ = [0.04, 0.07, 0.13, 0.13, 0.03, -0.06].map((z, i) => z - back * ST[i] ** 2.2); teZ[5] = leZ[5]
    const chord = ST.map((_, i) => leZ[i] - teZ[i]), A = p.arch
    const ys = ST.map(s => 0.025 + A * Math.sin(Math.PI * s * 0.85) - (A * 1.25) * s ** 2.4 + 0.1 * s ** 6)
    const LEp = (sd, i) => [sd * xs[i], ys[i], leZ[i]], TEp = (sd, i) => [sd * xs[i], ys[i] + 0.004, teZ[i]]
    const fleshK = ST.map((s, i) => chord[i] * lerp(0.55, 0.12, s ** 0.8)), halfT = ST.map(s => lerp(0.058, 0.004, s ** 0.7) * bulk)
    const wings = b.pair((sd, n) => {
      const pts = ST.map((s, i) => { const l = LEp(sd, i); return [l[0], l[1], l[2] - Math.max(fleshK[i], 0.012) * 0.5] })
      const wing = b.chain({ name: 'wing' + n, role: 'wing', on: spine, at: 0.62, joints: 4, points: pts,
        radius: halfT, width: ST.map((s, i) => Math.max(1.2, fleshK[i] * 0.5 / halfT[i])), height: 1, blend: 0.16, soft: 0.8,
        limits: [{ max: 0.9, twist: 0.35 }, { max: 0.6, twist: 0.3 }, { max: 0.55, twist: 0.3 }, { max: 0.5, twist: 0.3 }] })
      // the leading edge: a firm brow from the prow over the eye and out along the wing
      b.mass({ on: wing, shape: 'capsule', at: [sd * 0.13, 0.03, 0.82], to: LEp(sd, 2).map((v, k) => k === 2 ? v - 0.014 : v), r: [0.02 * bulk, 0.012], blend: 0.06 })
      // windows in a chain along the trailing margin, largest at two thirds of the span, never touching
      let arc = 0
      const lePts = ST.map((_, j) => LEp(sd, j))
      for (let i = 1; i <= 24; i++) arc += len(sub(sampleCurve(lePts, i / 24), sampleCurve(lePts, (i - 1) / 24)))
      const nWin = Math.round(p.windows * (1 - (allo.young ?? 0) * 0.6)), gap = arc * 0.41 / Math.max(1, nWin), win = []
      for (let j = 0; j < nWin; j++) {
        const f = nWin > 1 ? j / (nWin - 1) : 0.5, s = lerp(0.52, 0.93, f) + rng.range(-0.006, 0.006)
        const cl = Math.max(0.03, chordAt(ST, chord, s)), a = Math.min(0.03 + 0.036 * Math.sin(Math.PI * lerp(0.2, 0.95, f)), gap * 0.45)
        win.push([s, lerp(0.64, 0.7, f) + rng.range(-0.02, 0.02), a, Math.min(cl * 0.24, a * 0.62)])
      }
      const o = LEp(sd, 0)
      b.part('wingsheet', { on: wing, at: o, o, le: ST.map((_, i) => LEp(sd, i)), te: ST.map((_, i) => TEp(sd, i)), t: ST,
        spar: ST.map(s => lerp(0.022, 0.003, s ** 0.9) * Math.sqrt(bulk)), skin: 0.004, camber: 0.035, windows: win, rim: 0.005,
        wedge: ST.map(s => lerp(0.06, 0.003, s ** 0.7) * bulk), wedgeTo: ST.map(s => lerp(1 - extent * 0.3, 0.28, s ** 0.8)),
        crossEvery: 4, ribH: 0.0015, veinShade: 0.14, taper: 3.2, body: spine.id, bodyT: [0.9, 0.05], bodyMix: [0.85, 0.25, 0, 0, 0, 0], sparSlot: 'flesh', rows: 56, cols: 22 })
      return wing
    })
    // the pale keel under the chest, pleated, and gill slits behind the mouth
    b.mass({ on: spine, at: [0, -0.07 * bulk, 0.6], r: [0.17, 0.07 * bulk, 0.25], blend: 0.1 })
    b.mass({ on: spine, at: [0, -0.04 * bulk, 0.3], r: [0.2, 0.05 * bulk, 0.22], blend: 0.1 })
    b.carve({ on: spine, at: [0, 0.0, -0.035], r: [0.042, 0.08, 0.07], blend: 0.02 })
    // rostral keel and brow ridges from the prow over each eye
    b.mass({ on: head, shape: 'capsule', at: [0, 0.03 + 0.05 * bulk, 0.76], to: [0, -0.042, prow + 0.012], r: [0.014, 0.0035], blend: 0.022 })
    const L = 0.4 * HS, P = (x, y, z) => [x * L, 0.03 + y * L, hz0 + z * L], V = (x, y, z) => norm([x, y, z])
    const er = 0.066 * (allo.eye ?? 1) ** 0.5, eyeAt = [0.26, -0.085, 0.55], gaze = [0.88, -0.12, 0.46]
    b.pair(sd => {
      const over = P(sd * (eyeAt[0] - 0.01), eyeAt[1] + er * 1.25, eyeAt[2])
      b.mass({ on: head, shape: 'capsule', at: [sd * 0.035, -0.022, prow - 0.035], to: over, r: [0.008, 0.016], blend: 0.025 })
      b.mass({ on: head, shape: 'capsule', at: mad(over, [0, 0, 1], 0.02), to: [sd * 0.15, 0.024, 0.8], r: [0.012, 0.016], blend: 0.016 })
    })
    const c = { b, P, V, L, head, temper: { ...TEMPERS.menacing, cover: 0.4, lower: 0.74, tilt: -0.12, arch: 0.5 } }
    b.pair((sd, n) => cameraEye(c, sd, n, eyeAt, gaze, er, 'round', true))
    // face and mouth: a pale fleshy muzzle under the hood and a wide gape at the front
    b.mass({ on: head, at: [0, -0.05 * bulk, hz0 + 0.24 * HS], r: [0.085, 0.042 * bulk, 0.12 * HS], blend: 0.05 })
    const open = 14 * Math.PI / 180, hinge = [0, -0.072 * bulk, hz0 + 0.16 * HS], chin = [0, -0.088 * bulk, prow - 0.04]
    const sw = (q, a) => { const dy = q[1] - hinge[1], dz = q[2] - hinge[2], co = Math.cos(a), si = Math.sin(a); return [q[0], hinge[1] + dy * co - dz * si, hinge[2] + dy * si + dz * co] }
    const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.4, points: [hinge, sw(mix(hinge, chin, 0.55), open), sw(chin, open)],
      radius: [0.03, 0.026, 0.02].map(r => r * bulk), width: [3.6, 3.6, 3.4], height: 0.65, blend: 0.03, style: { open }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.7 }] })
    b.rest(jaw.base, [-open, 0, 0])
    b.carve({ on: head, all: true, at: [0, -0.07 * bulk, prow - 0.05], r: [0.085, 0.026, 0.07], region: 'mouth', blend: 0.01 })
    // feeding lobes for a sieve feeder: dark-backed hooks combed with soft plates inside the curl
    const LL = p.lobes * (d.diet === 'filter' ? 1 : 0.7) * (allo.ornament ?? 1) ** 0.5
    if (LL > 0.25) b.pair((sd, n) => {
      const base = [sd * 0.08, -0.075 * bulk, prow - 0.07], curl = 1 + rng.range(-0.06, 0.06)
      const loc = [[0, 0, 0], [0.024, -0.05, 0.015], [0.038, -0.095, 0.055], [0.034, -0.105 - 0.012 * curl, 0.105], [0.012, -0.08 - 0.015 * curl, 0.14 + 0.01 * curl], [-0.012, -0.045 * curl, 0.125 + 0.025 * curl]]
      const pts = loc.map(([x, y, z]) => [base[0] + sd * x * LL, base[1] + y * LL, base[2] + z * LL])
      const lobe = b.chain({ name: 'lobe' + n, role: 'tentacle', on: head, at: 0.9, joints: 4, points: pts,
        radius: [0.034, 0.029, 0.024, 0.019, 0.015, 0.01].map(r => r * Math.sqrt(LL)), width: 0.78, blend: 0.035,
        style: { spring: { hz: 2.6, zeta: 0.55, sag: 0.04 } }, limits: [{ max: 0.6 }, { max: 0.45 }] })
      for (let i = 0; i < 9; i++) {
        const t = 0.14 + i * 0.09, q = lobe.point(t), m = scale(add(lobe.point(Math.max(0, t - 0.06)), lobe.point(Math.min(1, t + 0.06))), 0.5)
        const inward = norm(sub(m, q)), r = lobe.radiusAt(t)
        b.part('spine', { on: lobe, at: mad(q, inward, r * 0.55), dir: inward, length: r * 0.9, radius: r * 0.42, flat: 0.25, curve: 0.2, bend: lobe.dir(t), slot: 'hard', joint: lobe.boneAt(t), collar: false, sides: 5, rings: 3 })
      }
    })
    // the tail: twin ribbons from two roots, one long whip, or a fan
    const type = d.tail?.type ?? 'split', TL = (d.tail?.length ?? 0.8) * g('tail.length')
    let tail = null
    if (type === 'fan') {
      tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, points: [[0, -0.004, 0.04], [0, 0.0, -0.12], [0, 0.01, -0.3 * TL]], radius: [0.03, 0.018, 0.012], blend: 0.04, limits: [{ max: 0.4 }] })
      b.part('featherfan', { on: tail, t: 1, dir: [0, 0.05, -1], plane: [1, 0, 0], length: 0.22 * TL, spread: 1.6, rays: 9, scallop: 0.12, slot: 'hard' })
    } else {
      const twin = type !== 'whip', n2 = twin ? 2 : 1
      for (let k = 0; k < n2; k++) {
        const sd = twin ? (k ? -1 : 1) : 0, root = [sd * 0.08, -0.003, -0.09]
        const pts = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map(f => [root[0] + sd * 0.1 * Math.sin(Math.PI * f * 0.9) + 0.03 * Math.sin(f * 9 + k), root[1] + TL * (0.34 * f ** 0.8 + 0.1 * Math.sin(f * 7.5 + 0.4 + k * 0.9)), root[2] - TL * 1.45 * f])
        const st = b.chain({ name: twin ? 'streamer' + (k ? '.R' : '.L') : 'tail', role: 'tail', build: 'bones', on: spine, at: 0, joints: 8, points: pts, radius: 0.012,
          style: { ignoreSize: true, spring: { hz: 1.1, zeta: 0.25, sag: 0.03, fall: 0.6 } }, limits: [{ max: 0.5 }] })
        b.part('ribbon', { on: st, width: [0.006, 0.024, 0.044, 0.054, 0.05, 0.036, 0.018, 0.007, 0.0025, 0].map(w => w * (twin ? 1 : 1.3)), twist: (2 + rng.range(-0.5, 0.8)) * Math.PI * (k ? -1 : 1), phase: k ? -0.9 : 0.4, skin: 0.003, rib: 0.004, rows: 52, cols: 6 })
        tail ??= st
      }
    }
    b.focus([0, -0.09, prow - 0.02], 0.2, 2.4)
    b.socket('mouth', { on: jaw, at: [0, -0.07 * bulk, prow - 0.06], dir: [0, -0.3, 1] })
    b.socket('core', { on: spine, t: 0.55, dir: [0, 1, 0] })
    b.socket('saddle', { on: spine, t: 0.55, dir: [0, 1, 0] })
    b.drive('ray', { chains: wings.map(w => w.name), amplitude: 0.5, wavelength: 1.3, glide: 0.7 })
    return { body: { spine, L: 1 }, head, tail, limbs: wings.map(w => ({ chain: w, job: 'fly', at: 'fore', dressed: true })), end: { ground: false, measure: 'span' }, skin: membraneSkin(d, ctx, 'parchment') }
  }
})

function chordAt(ST, chord, s) {
  for (let i = 0; i < ST.length - 1; i++) if (s <= ST[i + 1]) return lerp(chord[i], chord[i + 1], (s - ST[i]) / (ST[i + 1] - ST[i]))
  return chord[chord.length - 1]
}
