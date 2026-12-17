// A low sprawling body for amphibians and lizards: a wide barrel slung between legs that leave
// the body sideways, elbows and knees out, big flat feet, a short thick neck, a broad flat head
// and a tail that is a paddle, a taper or a crested oar. Distilled from the gillmaw.

import { defineModule } from './index.js'
import { mad, sub, mix, norm, lerp, clamp, qEuler } from '../../core/math.js'
import { belly, fold, skinHit } from '../../clades/kit/shape.js'
import { spadeHead, viperHead, plumes, webFoot, hinges, eyeLook, eyePalette } from './lowkit.js'

const D = Math.PI / 180
const wet = d => d.domain === 'marsh' || d.domain === 'sea'
const sprawled = d => (d.limbs ?? []).some(l => l.type === 'sprawled')

export default defineModule({
  id: 'sprawler',
  slot: 'whole',
  tags: ['amphibian', 'lizard', 'low'],
  fits(d) {
    if (!['quadruped', 'hexapod'].includes(d.plan) || d.legs > 6 || d.legs < 4) return 0
    if ((d.limbs ?? []).some(l => ['arched', 'stilt', 'hopper'].includes(l.type) || l.job !== 'leg')) return 0
    if (sprawled(d)) return d.plan === 'hexapod' ? 0.8 : 0.97
    if (d.domain === 'marsh') return 0.85
    if (d.pace === 'lurk') return 0.75
    return d.domain === 'burrow' ? 0.3 : 0
  },
  params: {
    head: ['spade', 'broad', 'long'],
    jaw: ['split', 'single'],
    tail: ['paddle', 'taper', 'crest'],
    gills: [0.6, 1.4],
    bulk: [0.88, 1.18],
    stance: [0.85, 1.15],
    warts: [0.3, 1.4],
    splay: [0.9, 1.12],
    length: [0.85, 1.3],
    neck: [0.8, 1.6]
  },
  why(d, p) { return wet(d) ? 'a flat head and wide-set legs keep it low in the shallows' : 'it lies low on wide-set legs and waits' },

  grow(b, parts, d, ctx) {
    const P = ctx.params, g = ctx.g, allo = ctx.allo, r = ctx.rng('sprawler'), asym = ctx.rng('sprawler/asym')
    const water = wet(d), plant = d.diet === 'plant'
    // what the design says about this animal, then the module's own style on top
    // a flat spade only in water; on land a monitor's arrowhead or a skink's rounded skull
    const style = water ? (P.head === 'long' ? 'broad' : P.head) : P.head === 'spade' ? (plant ? 'broad' : 'long') : plant && P.head === 'long' ? 'broad' : P.head
    const split = style === 'spade' && P.jaw === 'split' && !plant
    const tailStyle = water ? P.tail : P.tail === 'paddle' ? 'taper' : P.tail
    const gills = water && d.size < 6 && (d.hero === 'frill' || d.hero === 'crest' || d.hero === 'head' || r.chance(0.45)) ? P.gills : 0
    const B = P.bulk * g('body.bulk') * (allo.bulk ?? 1) ** 0.5 * (water ? 1 : 0.88), BL = P.length * (water ? 1 : 1.08), LL = P.stance * g('legs.length') * (allo.limbLength ?? 1), LB = g('legs.thick') * (allo.limb ?? 1)
    const SP = P.splay, Y0 = 0.34 * LL, sag = water ? 1.1 : 0.8

    // ---- trunk
    const zs = [-0.17, 0, 0.35, 0.63, 0.76].map(z => z * BL), ys = [0.01, 0.04, 0.1, 0.125, 0.11].map(y => Y0 + y), Z = z => z * BL
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: 6, points: zs.map((z, i) => [0, ys[i], z]),
      radius: [0.17, 0.21, 0.26, 0.27, 0.245].map(v => v * B), width: [1.1, 1.14, 1.14, 1.15, 1.12], height: [0.9, 0.9, 0.9, 0.92, 0.95],
      square: 0.2, soft: 1, limits: [{ max: 0.3, twist: 0.2 }]
    })
    b.mass({ on: spine, at: [0, Y0 - 0.11 * sag, Z(0.33)], r: [0.22 * B, 0.125 * B * (0.7 + 0.3 * sag), 0.32 * BL], blend: 0.1 })
    b.mass({ on: spine, at: [0, Y0 - 0.06, Z(0.66)], r: [0.23 * B, 0.17 * B, 0.18], rot: qEuler(0.15, 0, 0), blend: 0.08 })
    b.mass({ on: spine, at: [0, Y0 + 0.08, Z(0.06)], r: [0.15 * B, 0.08, 0.2], blend: 0.08 })
    b.pair(s => b.mass({ on: spine, at: [s * 0.19 * B, Y0 + 0.04, Z(0.6)], r: [0.11 * B, 0.13, 0.14], blend: 0.07 }))
    // flanks: a fleshy fold from shoulder to hip, costal grooves between the legs, a hollow before the hip
    b.pair(s => {
      b.mass({ on: spine, shape: 'capsule', at: [s * 0.27 * B, Y0 - 0.03, Z(0.52)], to: [s * 0.26 * B, Y0 - 0.05, Z(0.12)], r: [0.03, 0.026], blend: 0.03 })
      const grooves = water ? 7 : 5
      for (let i = 0; i < grooves; i++) {
        const z = Z(lerp(0.5, 0.14, i / (grooves - 1)))
        fold(b, spine, [spine], [[s * 0.12, Y0 + 0.1, z], [s * 0.2, Y0 - 0.02, z - 0.01], [s * 0.14, Y0 - 0.14, z - 0.02]], [s, -0.15, 0], { width: 0.016, depth: 0.007 })
      }
      b.carve({ on: spine, shape: 'hollow', at: [s * 0.24 * B, Y0, 0.06], r: [0.06, 0.08, 0.1], depth: 0.02, dir: [0, 0, 1], lean: 0.4 })
    })

    // ---- tail: a paddle that sweeps up, a round taper, or a taper with a crest fin
    const TL = (d.tail?.length ?? 1) * g('tail.length') * (water ? 1 : 1.25), paddle = tailStyle === 'paddle'
    const seg = (paddle ? 0.245 : 0.3) * TL, TH = paddle ? 1.15 : 1
    const ang = (paddle ? [0, 6, 17, 32, 48] : [0, -3, -5, 2, 8]).map(a => a * D)
    const arc = [[0, Y0 + 0.03, zs[0] + 0.02]]
    for (let i = 1; i < 5; i++) { const a = (ang[i - 1] + ang[i]) / 2, q = arc[i - 1], sw = paddle ? 0 : (i % 2 ? 0.05 : -0.04) * seg; arc.push([q[0] + sw, q[1] + Math.sin(a) * seg, q[2] - Math.cos(a) * seg]) }
    if (!paddle) arc[4][1] = Math.max(arc[4][1], 0.05)
    const tail = b.chain({
      name: 'tail', role: 'tail', on: spine, at: 0, joints: 8, points: arc,
      radius: paddle ? [0.14 * B, 0.14, 0.2 * TH, 0.26 * TH, 0.25 * TH] : [0.15 * B, 0.11 * B, 0.075 * B, 0.045 * B, 0.015],
      width: paddle ? [1, 0.6, 0.23 / TH, 0.17 / TH, 0.15 / TH] : [1.05, 0.95, 0.85, 0.85, 1], height: paddle ? [0.88, 1.08, 1.18, 1.24, 1.2] : [0.9, 1, 1.1, 1.1, 1],
      blend: 0.12, soft: 1, limits: [{ max: 0.5, twist: 0.1 }], style: { ignoreSize: !paddle }
    })
    b.mass({ on: tail, at: mad(arc[0], [0, 0, -1], 0.08), r: [0.13 * B, 0.12, 0.16], blend: 0.08 })
    if (tailStyle === 'crest') b.part('fin', { on: tail, from: 0.08, to: 0.97, theta: 0, height: [0.05, 0.1, 0.11, 0.07].map(v => v * TL), lean: 0.35, pleats: 0, scallop: 0.05 })
    if (paddle) b.part('quills', { on: tail, from: 0.3, to: 0.97, rows: 1, theta: 0, count: 16, slot: 'flesh', length: [0.025, 0.04, 0.045, 0.035], radius: 0.016, lean: -0.5, curve: 0.1, jitter: 0.1, flat: 0.45, collar: false, sides: 5, rings: 3 })

    // ---- neck and head
    const nz = zs[4]
    const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2,
      points: [[0, Y0 + 0.09, nz - 0.02], [0, Y0 + 0.12, nz + 0.07 * P.neck], [0, Y0 + 0.14, nz + 0.13 * P.neck]],
      radius: [0.21 * B, 0.2 * B, 0.19 * B], width: 1.32, height: 0.82, blend: 0.1, limits: [{ max: 0.35, twist: 0.2 }] })
    b.mass({ on: neck, at: [0, Y0 - 0.04, nz + 0.08], r: [0.18 * B, 0.12, 0.16], blend: 0.08 })
    const hd = d.head ?? {}, HS = g('head.size') * (allo.head ?? 1) * ((hd.length ?? 0.32) / 0.32) ** 0.7
    const shape = { spade: { blade: 1, width: 1, muzzle: 1 }, broad: { blade: 0.15, width: 0.92, muzzle: 0.85 }, long: { blade: 0.5, width: 0.55, muzzle: 1.75 } }[style]
    const h = style === 'long'
      ? viperHead(b, neck, { length: 0.36 * HS, width: 1.35 * (hd.width ?? 1), muzzle: 1.1 * (hd.muzzle ?? 1) ** 0.5, brow: d.diet === 'meat' ? 1.2 : 0.85, fangs: 0, eye: 1.2, pitch: 0.12, look: eyeLook(d), allo, rng: ctx.rng('sprawler/head') })
      : spadeHead(b, neck, { length: 0.4 * HS, width: shape.width * (hd.width ?? 1), muzzle: shape.muzzle * (hd.muzzle ?? 1) ** 0.5, blade: shape.blade, split,
        jaw: 1, eye: (hd.pairs ?? 1) > 1 ? 0.85 : 1, brow: d.diet === 'meat' ? 1.15 : 0.8, look: eyeLook(d), allo, rng: ctx.rng('sprawler/head') })
    if (gills > 0) {
      const HL = h.HL, w = h.width
      plumes(b, h.head, (s, f) => h.P(s * (0.7 * w - 0.1 * f), lerp(-0.2, 0.18, f), lerp(0.14, 0, f)), { count: Math.round(3 + 2 * clamp(gills - 0.6)), length: gills * HL / 0.4, scale: HL / 0.4, spread: 1, back: 0.5, rng: ctx.rng('sprawler/gills') })
    }

    // ---- legs: sprawled, elbows and knees out, broad feet
    const FS = 1.05 * Math.sqrt(LB), web = water ? 0.85 : 0, toes = water ? 4 : (d.diet === 'meat' ? 5 : 4), limbs = []
    const mids = d.legs === 6
    b.pair((s, n) => {
      const j = () => asym.range(-0.015, 0.015)
      const fp = [[s * 0.16 * B, Y0 - 0.06, Z(0.62)], [s * (0.38 * SP * B + j()), Y0 - 0.13, Z(0.62) - 0.07], [s * 0.43 * SP * B, 0.1, Z(0.62) + 0.09 + j()], [s * 0.47 * SP * B, 0.028 * FS, Z(0.62) + 0.23]]
      const hp = [[s * 0.15 * B, Y0 - 0.04, 0.02], [s * (0.38 * SP * B + j()), Y0 - 0.12, 0.14], [s * 0.42 * SP * B, 0.1, 0.03 + j()], [s * 0.46 * SP * B, 0.028 * FS, 0.13]]
      const legs = [['fore', fp, 0.85, 0, [0.12, 0.105, 0.085, 0.055], 28], ['hind', hp, 0.14, 2, [0.13, 0.1, 0.075, 0.055], 36]]
      if (mids) legs.push(['mid', [[s * 0.17 * B, Y0 - 0.06, Z(0.34)], [s * 0.4 * SP * B, Y0 - 0.13, Z(0.34) + 0.02], [s * 0.45 * SP * B, 0.1, Z(0.34) + 0.04], [s * 0.49 * SP * B, 0.028 * FS, Z(0.34) + 0.14]], 0.5, 1, [0.1, 0.085, 0.07, 0.05], 10])
      for (const [name, pts, at, order, rad, yaw] of legs) {
        const leg = b.chain({ name: name + n, role: 'leg', order, on: spine, at, points: pts, radius: rad.map(v => v * LB), blend: 0.08, limits: hinges(pts, { max: 1, twist: 0.4 }) })
        // a heavy upper arm or thigh, a knobbed elbow or knee, the forearm or calf high on the bone
        const fore = name !== 'hind'
        belly(b, leg, mad(mix(pts[0], pts[1], fore ? 0.55 : 0.45), [0, 1, 0], fore ? 0.025 : 0.04), sub(pts[1], pts[0]), [0, 1, 0], [rad[0] * 0.85 * LB, rad[0] * 0.8 * LB, fore ? 0.17 : 0.19], 0.05)
        b.mass({ on: leg, at: mad(pts[1], [0, 0, fore ? -1 : 1], 0.015), r: 0.075 * LB, blend: 0.03 })
        belly(b, leg, mad(mix(pts[1], pts[2], 0.32), [0, 0, fore ? 0 : -1], fore ? 0 : 0.025), sub(pts[2], pts[1]), [0, 0, fore ? 1 : -1], [0.09 * LB, 0.088 * LB, 0.1], 0.04)
        // the skin creases inside the elbow or knee
        fold(b, leg, [leg], [mad(pts[1], sub(pts[0], pts[1]), 0.18), pts[1], mad(pts[1], sub(pts[2], pts[1]), 0.18)], [0, -1, 0], { width: 0.014, depth: 0.006 })
        webFoot(b, leg, pts[3], s, yaw * D, { size: FS, thick: LB, web, toes, claw: water ? 1 : 1.5 })
        b.foot(leg, { radius: 0.028 * FS, kind: water ? 'flipper' : 'paw', toes })
        limbs.push({ chain: leg, at: name, job: 'leg' })
      }
    })

    // ---- warts and tubercles over the back, the crown and the tail root
    const WS = P.warts * (water ? 1 : 0.7)
    if (WS > 0.1) {
      b.part('growths', { on: spine, from: 0.04, to: 0.97, theta: 0, spread: 1.9, type: 'bead', size: [0.011, 0.014, 0.013].map(v => v * WS), spacing: 2.6, jitter: 0.55, count: 110 })
      b.part('growths', { on: tail, from: 0.02, to: 0.5, theta: 0, spread: 1.3, type: 'bead', size: [0.011, 0.006].map(v => v * WS), spacing: 2.6, jitter: 0.5, count: 30 })
      b.part('growths', { on: h.head, from: 0.05, to: 0.9, theta: 0, spread: 1.4, type: 'bead', size: 0.008 * WS, spacing: 2.8, jitter: 0.5, count: 30 })
    }
    if (!water) {
      // dry lizards: a row of keeled scutes down the spine
      for (let i = 0; i < 9; i++) {
        const t = lerp(0.95, 0.05, i / 8), c0 = spine.point(t), top = skinHit(b, [spine], c0, [0, 1, 0], 0.6)
        b.mass({ on: spine, shape: 'wedge', at: mad(top, [0, 0, 1], 0.02), to: mad(top, [0, 0, -1], 0.02), r: [0.018, 0.016, 0.012, 0.012], up: [0, 1, 0], round: 0.003, blend: 0.008 })
      }
    }

    b.socket('saddle', { on: spine, t: 0.55, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.5 })
    b.info.gait = { style: 'sprawl' }
    if (water) b.drive('undulate', { plane: 'side', from: 0.4, amplitude: 0.12 })
    const skin = water ? { palette: eyePalette(d), covering: { base: 'slick', roughness: 0.44, clearcoat: 0.5, reliefs: [['wart', 0.02, 0.85, 'back'], ['fold', 0.025, 0.65, 'folds'], ['pore', 0.003, 0.5, 'all']] } } : { palette: eyePalette(d) }
    const at = (t, s) => ({ pos: mad(spine.point(t), [s, 0, 0], 0.24 * B), t, r: 0.1 })
    return {
      body: { spine, L: 1, type: 'sprawled', girdle: at, hip: s => at(0.14, s), shoulder: s => at(0.85, s), neck: { pos: spine.point(1), dir: spine.dir(1), r: 0.2 * B, t: 1 }, tail: { pos: arc[0], dir: [0, 0, -1], r: 0.14 * B, t: 0 } },
      neck, head: h.head, tail, limbs, skin, end: {}
    }
  }
})
