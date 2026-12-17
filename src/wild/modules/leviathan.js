// A leviathan: a vaulted spindle as deep as its head at the front, a keeled tail stock rising to a
// notched crescent fluke (or a tall paddle), hydrofoil flippers faired into the flanks, and a head
// that follows how it eats: a broad rorqual head over a pleated throat for filter feeders, a
// toothed head for hunters, a small head on a long neck for a snapper. Grows 'swimmer' designs of
// the fluke and flipper forms, at any size.
//
// Distilled from the abyssarch: the head is the front of the body, the throat is the dominant
// ventral mass, every surface point the detail needs is read in one survey before detail is cut.

import { defineModule } from './index.js'
import { qEuler, qLook, mad, add, sub, dot, norm, lerp, clamp } from '../../core/math.js'
import { headFrame, cameraEye } from '../../clades/kit/head.js'
import { skinHit } from '../../clades/kit/shape.js'
import { hydrofoil, fluke, lureRow, barnacles, pleats } from './deep.js'

const D = Math.PI / 180

export default defineModule({
  id: 'leviathan', slot: 'whole', tags: ['sea', 'swimmer', 'filter', 'giant'],
  fits: d => d.plan === 'swimmer' && (d.body?.form === 'fluke' || d.body?.form === 'flipper') ? 1 : 0,
  params: {
    arch: [0, 0.1],
    lift: [0.05, 0.25],
    crest: { int: [0, 14] },
    hind: [0, 1],
    crust: [0, 1],
    brow: [1, 1.8],
    pleats: { int: [12, 20] }
  },
  why: d => d.diet === 'filter' ? 'a pleated throat balloons to engulf a mouthful of water and sieve it' : 'hydrofoil flippers and a broad fluke drive a heavy body through open water',

  grow(b, parts, d, ctx) {
    const p = ctx.params, g = ctx.g, Bd = d.body ?? {}, allo = ctx.allo ?? {}, rng = ctx.rng('leviathan')
    const S = (Bd.length ?? 1) * 0.86, B = (Bd.girth ?? 1) * g('body.bulk'), W = Math.sqrt(B), Z = z => z * S
    const flipper = Bd.form === 'flipper', filter = d.diet === 'filter' || (d.diet === 'plant' && d.size > 6), longNeck = d.hero === 'neck' || (d.neck?.length ?? 0) > 0.5
    const dark = d.life?.home === 'abyss' || d.life?.home === 'cave', old = clamp((d.size - 4) / 20) * p.crust

    // ---- trunk: deepest under the shoulders, the back vaulted behind the skull
    const A = p.arch
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 4,
      points: [[0, 0.465, Z(0)], [0, 0.5 + A * 0.4, Z(0.26)], [0, 0.535 + A * 0.8, Z(0.5)], [0, 0.55 + A * 0.6, Z(0.68)], [0, 0.56 + A * 0.3, Z(0.76)]],
      radius: [0.12, 0.185, 0.225, 0.23, 0.21].map(r => r * B), width: [1.0, 1.02, 1.02, 1.04, 1.04], height: [1.05, 1.1, 1.12, 1.12, 1.08],
      limits: [{ max: 0.12, twist: 0.05 }]
    })
    // the throat pouch, the belly behind it, the loin tapering into the tail stock
    const T = filter ? 1 : 0.7
    b.mass({ on: spine, at: [0, 0.39, Z(0.84)], r: [0.235 * B, 0.2 * T, 0.32], rot: qEuler(0.12, 0, 0), blend: 0.06 })
    b.mass({ on: spine, at: [0, 0.4, Z(0.56)], r: [0.215 * B, 0.16 * T, 0.27], blend: 0.08 })
    b.mass({ on: spine, at: [0, 0.43, Z(0.2)], r: [0.12 * B, 0.1 * B, 0.2], blend: 0.07 })

    // ---- tail stock: keeled, dipping then rising to the fluke
    const TL = clamp(d.tail?.length ?? 0.8, 0.5, 1.2) * g('tail.length'), TU = p.lift, tz = z => Z(0) - z * TL
    const tailPts = [[0, 0.465, tz(0)], [0, 0.445, tz(0.2)], [0, 0.455 + TU * 0.4, tz(0.38)], [0, 0.49 + TU, tz(0.52)], [0, 0.54 + TU * 1.75, tz(0.62)]]
    const tail = b.chain({
      name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: tailPts,
      radius: [0.12 * B, 0.104 * B, 0.082, 0.058, 0.034], width: [1.0, 0.78, 0.6, 0.6, 1.05], height: [1.0, 1.32, 1.5, 1.35, 0.72],
      blend: 0.08, limits: [{ axis: [1, 0, 0], min: -0.3, max: 0.3 }]
    })
    const tipP = tailPts[4]
    if (d.tail?.type === 'paddle' || d.tail?.type === 'rudder') {
      // a tall vertical paddle, like a fish or an ichthyosaur
      b.part('fin', { on: tail, from: 0.55, to: 1, theta: 0, height: [0.02, 0.08, 0.16, 0.2].map(h => h * (Bd.span ?? 0.9)), lean: 0.5, rays: 9, scallop: 0.1, thickness: 0.008, rows: 20 })
      b.part('fin', { on: tail, from: 0.6, to: 1, theta: Math.PI, height: [0.02, 0.07, 0.13, 0.16].map(h => h * (Bd.span ?? 0.9)), lean: 0.5, rays: 8, scallop: 0.1, thickness: 0.008, rows: 18 })
    } else fluke(b, { on: tail, at: tipP, span: 0.37 * (Bd.span ?? 0.9) / 0.9, chord: 0.11, lift: 1 })

    // ---- head
    let head = null, jaw = null, neck = null, P = null
    const hk = (allo.head ?? 1) ** 0.5 * g('head.size'), toothed = !filter
    if (!longNeck) ({ head, jaw, P } = whaleHead(b, spine, 0.86, spine.point(0.86), { W, k: hk * (toothed ? 0.92 : 1), bow: toothed ? 0.4 : 0.8 + 0.4 * rng.next(), brow: p.brow, toothed, ctx, rng }))
    else {
      // a snapper: a long lifting neck, thick at the root, carrying a small toothed head
      const f = spine.point(1), len = 0.55 * (d.neck?.length ?? 1) * g('neck.length')
      const pts = [f, add(f, [0, len * 0.16, len * 0.35]), add(f, [0, len * 0.38, len * 0.7]), add(f, [0, len * 0.5, len])]
      const r0 = spine.radiusAt(1) * 0.62
      neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 5, points: pts, radius: [r0, r0 * 0.72, r0 * 0.56, r0 * 0.5], width: 1.05, height: 1.08, blend: r0 * 0.7, style: { forms: false }, limits: [{ max: 0.5, twist: 0.3 }] })
      ;({ head, jaw, P } = whaleHead(b, neck, 1, neck.point(1), { W: 0.75, k: hk * 0.42, bow: 0.3, brow: p.brow, toothed: true, ctx, rng, pitch: -0.1, narrow: true }))
    }

    // ---- flippers
    const FL = clamp(Bd.fins ?? 1, 0.7, 1.3), fore = [], hind = []
    b.pair((s, n) => {
      fore.push(hydrofoil(b, { on: spine, at: 0.82, side: s, name: 'fore' + n, root: [s * 0.1 * B, 0.44, Z(0.68)], dir: [s * 0.62, -0.55, -0.2], length: 0.8 * FL * (flipper ? 0.9 : 1), chord: 0.2 * FL, sweep: 0.2, order: 0 }))
      if (flipper || p.hind > 0.55) hind.push(hydrofoil(b, { on: spine, at: 0.06, side: s, name: 'hind' + n, root: [s * 0.06 * B, 0.42, Z(0.04)], dir: [s * 0.55, -0.55, -0.55], length: (flipper ? 0.7 : 0.45) * FL, chord: (flipper ? 0.17 : 0.13) * FL, sweep: 0.15, order: 2, rays: 5 }))
    })

    // ---- survey: back line for the crest and lures, the throat for pleats
    const backTop = z => z > Z(0.05) ? skinHit(b, [spine], [0, 0.5, z], [0, 1, 0], 1) : skinHit(b, [tail], [0, tailPts[1][1], z], [0, 1, 0], 1)
    const NR = ['crest', 'spines', 'plates'].includes(d.hero) ? Math.max(p.crest, 9) : p.crest
    const ridge = Array.from({ length: NR }, (_, i) => { const f = i / Math.max(1, NR - 1), z = lerp(Z(0.74), tz(0.12), f ** 0.9); return { f, z, p: backTop(z), on: z > Z(0.05) ? spine : tail } })
    const glow = d.hero === 'glow' || dark
    const NL = glow ? 5 + Math.round(rng.next() * 4) : 0
    const lureTops = Array.from({ length: NL }, (_, i) => backTop(lerp(Z(0.7), Z(0.14), i / Math.max(1, NL - 1))))
    if (filter && head) pleats(b, spine, [spine], { from: Z(1.1), to: Z(0.36), y: 0.42, count: p.pleats, width: 0.75 * B, depth: 0.02 })

    // ---- back: a crest of curved fins of skin, a sail, or a small dorsal fin set back
    if (d.hero === 'sail') b.part('fin', { on: spine, from: 0.12, to: 0.88, theta: 0, height: [0.02, 0.16, 0.28, 0.32, 0.26, 0.12, 0.02].map(h => h * (Bd.fins ?? 1)), lean: 0.45, rays: 13, scallop: 0.16, pleats: 0, thickness: 0.009, rows: 30 })
    else if (!NR) b.part('fin', { on: spine, from: 0.06, to: 0.3, theta: 0, height: [0.01, 0.06, 0.08, 0.04].map(h => h * (Bd.fins ?? 1)), lean: 0.9, rays: 6, scallop: 0.05, thickness: 0.01, rows: 14 })
    const step = (Z(0.74) - tz(0.12)) / Math.max(1, NR), lean = norm([0, 1, -0.8]), RS = d.hero === 'crest' ? 1.2 : d.hero === 'plates' ? 0.55 : 0.8
    for (const r of ridge) {
      const h = lerp(0.12, 0.035, r.f) * RS, w = lerp(0.055, 0.022, r.f) * Math.sqrt(RS)
      b.mass({ on: r.on, at: mad(r.p, [0, 1, -0.2], -h * 0.05), r: [w * 1.1, h * 0.3, step * 0.52], rot: qEuler(-0.15, 0, 0), blend: 0.02 })
      b.part('spine', { on: r.on, at: mad(r.p, [0, 1, 0], h * 0.12), dir: lean, bend: [0, -0.3, -1], length: h, radius: w, flat: 0.38, curve: 0.55, thin: 0.35, base: 0.35, keel: 0, sides: 8, rings: 6, sink: 0.35, slot: 'flesh' })
    }
    if (NL) lureRow(b, lureTops, { on: spine, tOf: q => clamp(q[2] / Z(0.76)), length: 0.36, budget: 90 - b.joints.length })

    // ---- crust: barnacle colonies on old, slow giants
    if (old > 0.15) {
      const n = c => Math.round(c * (0.4 + old))
      if (head && P) {
        barnacles(b, head, { from: 0.5, to: 0.99, theta: 0, spread: 1.6, size: [0.01, 0.022, 0.018, 0.011], count: n(26) })
        b.pair(s => barnacles(b, head, { from: 0.08, to: 0.3, theta: s * 1.95, spread: 0.7, size: [0.01, 0.02, 0.01], count: n(10) }))
      }
      b.pair(s => barnacles(b, spine, { from: 0.78, to: 0.96, theta: s * 1.15, spread: 0.5, size: [0.009, 0.016, 0.009], count: n(7) }))
      for (const f of fore) for (let i = 0, m = n(6); i < m; i++) b.part('horn', { on: f, t: rng.range(0.34, 0.9), theta: rng.range(1.15, 1.6), length: 0.014, radius: 0.01 * rng.range(0.6, 1), lean: rng.range(-0.3, 0.3), blunt: 0.8, curve: 0, ridge: 0, base: 0.3, thin: -0.25, sides: 6, rings: 3, sink: 0.5, collar: false })
    }

    b.drive(flipper ? 'row' : 'undulate', flipper ? { chains: [...fore, ...hind].map(c => c.name), phase: 0.5, glide: 0.6 } : { plane: 'vertical', from: 0.4, amplitude: 0.06 })
    if (!flipper && fore.length) b.drive('row', { chains: fore.map(c => c.name), phase: 0.5, glide: 0.8 })
    b.socket('saddle', { on: spine, t: 0.6, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.6 })
    // colour: a swimmer is countershaded with a ragged belly line and one quiet second layer;
    // light comes from its organs, never from every fleck (glow schemes light speckle, so they get marbling)
    const big = d.size > 4, scheme = d.skin?.scheme === 'warning' && d.size > 0.5 ? 'pelagic' : d.skin?.scheme
    const glowy = scheme === 'abyss' || scheme === 'fungal', asked = d.skin?.pattern
    const second = glowy ? { kind: 'marbling', coverage: 0.3, size: 0.8, keep: true, strength: 0.35 }
      : !big && ['spots', 'rosettes', 'reticulated', 'marbling'].includes(asked) ? { kind: asked, coverage: 0.35, size: 0.8, strength: 0.5 }
      : { kind: 'speckle', coverage: 0.45, size: 0.5, strength: 0.45 }
    const patterns = [{ kind: 'bellyLine', coverage: 0.35 + 0.15 * rng.next() }, second]
    return {
      body: { spine, L: 1 }, head, jaw, neck, tail, limbs: [...fore, ...hind].map(chain => ({ chain, job: 'swim' })), end: { ground: false }, ornaments: 'own', lures: NL > 0, crust: old > 0.15,
      skin: big ? { scheme, patterns, covering: { base: 'hide', roughness: 0.68, depth: 0.7, reliefs: [['fold', 0.05, 0.55, 'back'], ['pleat', 0.028, filter ? 0.95 : 0.4, 'belly'], ['pore', 0.004, 0.4, 'all']] }, gelGlow: 0.95, gelTint: 0.9 }
        : { scheme, patterns, gelGlow: 0.95, gelTint: 0.9 }
    }
  }
})

// A whale head on the end of `on`: a broad flat-topped rostrum over a bowed lower jaw (filter
// feeders), or a narrower, longer toothed one (hunters), an upper lip that meets the jaw, a dark gape
// seam from the prow back past the eye, small deep-set eyes under a knobbed brow and a blowhole. It is
// the front of the body, so it melts into whatever carries it.
function whaleHead(b, on, at, origin, { W, k, bow, brow, toothed, ctx, rng, pitch = -0.03, narrow = false }) {
  const HL = (toothed ? 0.62 : 0.66) * k, fr = headFrame(on, { length: HL, pitch, origin })
  const P = (x, y, z) => fr.P(x, y, z), nw = narrow ? 0.6 : toothed ? 0.72 : 1, nz = narrow ? 1.3 : toothed ? 1.12 : 1
  const head = b.chain({ name: 'head', role: 'head', on, at, joints: 2,
    points: [P(0, 0.02, 0), P(0, 0.0, 0.32 * nz), P(0, -0.04, 0.62 * nz), P(0, -0.09, 0.86 * nz), P(0, -0.12, 0.98 * nz)],
    radius: [0.42, 0.38, 0.33, toothed ? 0.24 : 0.28, toothed ? 0.15 : 0.21].map(r => r * HL * W), width: [1.3, 1.4 * nw, 1.44 * nw, 1.46 * nw, 1.42 * nw].map((v, i) => i ? Math.max(v, 1) : v),
    height: [0.9, 0.8, 0.72, 0.64, 0.6], square: 0.08, blend: 0.07 * HL / 0.66, style: { forms: false }, limits: [{ max: 0.15, twist: 0.05 }] })
  const open = 3 * D, hinge = [-0.34 - 0.08 * bow, 0.26]
  const swing = (x, y, z) => { const dy = y - hinge[0], dz = z - hinge[1], c = Math.cos(open), s = Math.sin(open); return P(x, hinge[0] + dy * c - dz * s, hinge[1] + dy * s + dz * c) }
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.3, joints: 2,
    points: [swing(0, hinge[0], hinge[1]), swing(0, -0.36 - 0.06 * bow, 0.52 * nz), swing(0, -0.31 - 0.03 * bow, 0.78 * nz), swing(0, -0.25, 0.95 * nz)],
    radius: [0.3, 0.33, 0.31, toothed ? 0.18 : 0.22].map(r => r * HL * W), width: [1.7, 1.88 * nw, 1.92 * nw, 1.75 * nw].map(v => Math.max(v, 1.05)), height: [0.5, 0.48, 0.46, 0.5],
    square: 0.05, blend: 0.03 * HL / 0.66, style: { open, forms: false }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.6 }] })
  b.rest(jaw.base, [-open, 0, 0])

  // survey: where the eyes sit on the real skin
  const ER = 0.028 * clamp(((ctx.allo?.eye ?? 1) / 0.4) ** 0.35, 0.7, 1.5)
  const local = p => { const q = sub(p, fr.O); return [dot(q, fr.S) / HL, dot(q, fr.U) / HL, dot(q, fr.F) / HL] }
  const eyeAt = (y, z, sink) => { const q = local(skinHit(b, [head, on], P(0.1, y, z), fr.V(1, 0, 0.08), HL)); return [Math.abs(q[0]) - sink, q[1], q[2]] }
  const e1 = eyeAt(-0.15, 0.4 * nz, ER * 0.45)

  const hm = (p, r, blend) => b.mass({ on: head, at: p, r: r.map(v => v * HL), blend: blend * HL })
  const hc = (p, q, r, blend) => b.mass({ on: head, shape: 'capsule', at: p, to: q, r: r.map(v => v * HL), blend: blend * HL })
  const lipY = z => lerp(-0.4 - 0.08 * bow, -0.2, clamp((z / nz - 0.2) / 0.78) ** 0.8), lipX = z => lerp(0.46, 0.27, clamp((z / nz - 0.3) / 0.7)) * W * (toothed ? 0.8 : 1)
  b.pair(s => {
    for (let i = 0; i < 4; i++) {
      const z0 = (0.22 + i * 0.19) * nz, z1 = z0 + 0.2 * nz
      hc(P(s * lipX(z0), lipY(z0) + 0.01, z0), P(s * lipX(z1), lipY(z1) + 0.01, z1), [0.05, 0.045], 0.04)
      b.mass({ on: jaw, shape: 'capsule', at: swing(s * lipX(z0) * 0.98, lipY(z0) - 0.06, z0), to: swing(s * lipX(z1) * 0.98, lipY(z1) - 0.06, z1), r: [0.055 * HL, 0.05 * HL], blend: 0.03 * HL })
    }
    const gz = [0.99, 0.82, 0.62, 0.42, 0.22, 0.02].map(z => z * nz), gx = z => z > 0.9 * nz ? lipX(z) * lerp(0.95, 0.35, (z / nz - 0.9) / 0.1) : lipX(z) * 1.02
    for (let i = 0; i < gz.length - 1; i++) b.carve({ on: head, all: true, shape: 'crease', at: P(s * gx(gz[i]), lipY(gz[i]) - 0.045, gz[i]), to: P(s * gx(gz[i + 1]), lipY(gz[i + 1]) - 0.045, gz[i + 1]), r: 0.012 * HL, depth: 0.022 * HL * (i ? 1 : 0.6) })
    if (toothed) for (let i = 0; i < 9; i++) {
      // conical teeth along the gape, largest a third of the way back, set into the gum
      const z = lerp(0.9, 0.35, i / 8) * nz, f = 1 - Math.abs(i / 8 - 0.35)
      b.part('tooth', { on: head, at: P(s * lipX(z) * 0.86, lipY(z) - 0.03, z), dir: fr.V(s * 0.15, -1, 0.15), length: (0.035 + 0.025 * f) * HL, radius: 0.012 * HL, sharp: 1.3, curve: 0.3, bend: fr.V(0, 0, -1), sink: 0.45, sides: 6, rings: 3 })
    }
  })
  hm(P(0, -0.17, 0.97 * nz), [0.07 * nw, 0.07, 0.05], 0.04)
  hc(P(0, 0.2, 0.32), P(0, 0.02, 0.96 * nz), [0.04, 0.03], 0.05)
  b.pair(s => {
    b.carve({ on: head, at: P(s * 0.035, 0.31, 0.16), r: [0.018 * HL, 0.012 * HL, 0.05 * HL], rot: qEuler(0, s * 0.3, 0), region: 'nostril', blend: 0.01 * HL })
    hm(P(s * 0.05, 0.3, 0.24), [0.05, 0.035, 0.05], 0.03)
  })
  const c = { b, P, V: fr.V, L: HL, head, temper: { cover: toothed ? 0.33 : 0.38, lower: 0.78, tilt: -0.05, arch: 0.55, brow: 1.2 }, recess: false, brow: 0, cheek: 0.8, size: ctx.size }
  const socket = (e, R) => b.carve({ on: head, all: true, at: mad(e.at, e.dir, 0.3 * R), r: [1.05 * R, 0.95 * R, 1.05 * R], rot: qLook(e.dir), region: 'socket', blend: 0.25 * R })
  b.pair((s, n) => {
    const e = cameraEye(c, s, n, e1, [0.9, 0.04, 0.4], ER, 'round', true)
    socket(e, e.radius)
    hc(P(s * (e1[0] - 0.02), e1[1] + ER * 1.6, e1[2] + ER * 2.2), P(s * (e1[0] + 0.01), e1[1] + ER * 1.3, e1[2] - ER * 2.4), [ER * 1.1 * brow, ER * 0.9 * brow], ER * 0.8)
    for (let j = 0; j < 3; j++) hm(P(s * (e1[0] - 0.01), e1[1] + ER * (1.9 - j * 0.15), e1[2] + ER * (1.8 - j * 1.9)), [ER * 0.9 * brow, ER * 0.7 * brow, ER * 0.9 * brow], ER * 0.5)
    hm(P(s * (e1[0] - 0.06), e1[1] - 0.07, e1[2] - 0.15), [0.06, 0.06, 0.1], 0.05)
  })
  b.focus(P(0, -0.12, 0.45), 0.42 * HL, 1.8)
  b.socket('mouth', { on: jaw, at: P(0, -0.12, 0.96 * nz), dir: fr.F })
  b.socket('eyes', { on: head, at: P(0, -0.1, 0.42), dir: fr.F })
  b.socket('muzzle', { on: head, at: P(0, -0.07, nz), dir: fr.F })
  void rng
  return { head, jaw, P }
}
