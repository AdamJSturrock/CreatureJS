// Runner frame: the whole body of a two-legged animal, balanced over its hips. Distilled from the
// sicklecrest (a horizontal hunter on long folded legs, rudder tail out behind) and the tuftling
// (an upright pear over coiled hopping haunches, bare bony shins and long feet).
//
// The rules it carries, which the four-legged torso kit cannot:
//  - the hips sit under the middle of the animal, with as much body and tail behind them as chest,
//    neck and head in front, so it stands instead of toppling forward
//  - the chest is deep and narrow, the waist tucked: hollows are carved, not just masses added
//  - thigh, calf, shin, ankle and metatarsus live in the leg chain's own radius profile, so the
//    muscle survives when the mesher draws a far or thin leg as a tube
//  - a runner's tail is a stiff rudder that tapers to a point; a hopper's is thin and droops in a loop
//  - the neck leaves the top of the chest and rises in an S, so the head is carried, not hung
// The head is the shared face kit (plans.js face), so faces improve for every body at once.

import { defineModule } from './index.js'
import { face } from '../plans.js'
import * as kit from '../../clades/kit/index.js'
import { add, sub, scale, mad, norm, mix, lerp, clamp, qLook, perp } from '../../core/math.js'

const muscle = (b, on, at, dir, front, r, blend) => {
  const d = norm(dir)
  b.mass({ on, at, r, rot: qLook(d, perp(front, d)), blend: blend ?? Math.min(...r) * 0.7 })
}

// A body object shaped like the torso kit's, so ornaments and other modules can attach to it.
function bodyOf(spine, L, D, W, marks, hip, shoulder, neck, tail) {
  const at = (t, s) => { const f = spine.frame(t); return { pos: mad(f.pos, f.side, s * spine.radiusAt(t) * spine.widthAt(t) * 0.85), t, r: spine.radiusAt(t) * 0.6 } }
  return { type: 'runner', spine, L, H: hip(1).pos[1], depth: D, breadth: W, chestBottom: marks.keel[1], belly: marks.keel[1], bulk: { fore: 0.8, hind: 1.2 },
    hip, shoulder, girdle: at, neck, tail, marks }
}

// Leg limits that let a digitigrade leg fold the way it is built and no further.
const LEG_LIMITS = [{ max: 1.3, twist: 0.35 }, { axis: [1, 0, 0], min: -0.6, max: 1.35 }, { axis: [1, 0, 0], min: -1.45, max: 0.55 }, { axis: [1, 0, 0], min: -0.9, max: 1.1 }, { max: 0 }]

/** Feet: long forward toes on knuckle pads; a raised hallux behind on runners, four splayed toes on hoppers. */
function feet(b, leg, ball, s, { toes, len, R, claw, hallux }) {
  const spread = toes === 4 ? 0.48 : 0.5
  for (let k = 0; k < toes; k++) {
    const f = toes === 1 ? 0 : k / (toes - 1) * 2 - 1, a = f * spread, l = len * (1 - Math.abs(f) * (toes === 4 ? 0.28 : 0.22))
    if (toes === 3 && k === 1) continue                 // the middle toe is the leg chain's own last bone
    const base = add(ball, [s * f * R * 0.6, -R * 0.2, R * 0.1]), tip = [base[0] + s * Math.sin(a) * l, R * 0.45, base[2] + Math.cos(a) * l]
    const mid = [lerp(base[0], tip[0], 0.5), R * 0.85, lerp(base[2], tip[2], 0.5)]
    const t = b.chain({ name: `toe${k}${s > 0 ? '.L' : '.R'}`, role: 'digit', build: 'sweep', on: leg, at: 0.8, joints: 1, points: [base, mid, tip], radius: [R * 0.7, R * 0.55, R * 0.4], style: { sides: 7 },
      limits: [{ axis: [1, 0, 0], min: -0.6, max: 0.8 }] })
    b.part('claw', { on: t, at: tip, dir: norm([s * Math.sin(a) * 0.4, -0.15, 1]), bend: [0, -1, 0], length: claw, radius: claw * 0.2, curve: 1.3, sharp: 1.2, sides: 6, rings: 5, joint: t.tip, sink: 0.3 })
  }
  if (hallux) b.part('claw', { on: leg, at: add(ball, [-s * R * 0.5, R * 0.9, -R * 1.1]), dir: norm([-s * 0.25, -0.35, -1]), bend: [0, -1, 0], length: claw * 0.85, radius: claw * 0.18, curve: 1.5, sides: 6, rings: 5, sink: 0.3, joint: leg.joints[3] })
}

export default defineModule({
  id: 'runner-frame',
  slot: 'whole',
  tags: ['biped', 'runner', 'hopper', 'balanced'],
  fits(d) {
    if (d.plan !== 'biped' || d.domain === 'sea' || d.domain === 'air') return 0
    // arms that are wings make a flier that walks: that body belongs to the wing modules
    if ((d.limbs ?? []).some(l => l.job === 'fly')) return 0
    // every two-legged walker needs its hips under its middle, so this is always the right frame
    return d.pace === 'fleet' || d.pace === 'leap' || d.pace === 'stride' ? 1 : 0.88
  },
  params: {
    bulk: [0.85, 1.2],     // girth of the trunk
    pitch: [-0.05, 0.12],  // a runner's trunk rises a little to the shoulders
    thigh: [0.9, 1.25],    // thigh muscle
    foot: [0.85, 1.25],    // foot length
    neck: [0.85, 1.25]     // neck length on top of the design's
  },
  why: d => d.pace === 'leap' ? 'it sits upright over coiled haunches and hops on long bare feet' : 'it runs on two long legs, balanced over its hips by a stiff tail',
  grow(b, parts, d, ctx) {
    const p = { bulk: 1, pitch: 0.03, thigh: 1, foot: 1, neck: 1, ...ctx.params }, g = ctx.g ?? (() => 1)
    return d.pace === 'leap' ? hopper(b, d, g, ctx, p) : runner(b, d, g, ctx, p)
  }
})

// --- the horizontal runner: hips in the middle, chest forward, rudder tail behind ---------------
function runner(b, d, g, ctx, p) {
  const allo = ctx.allo ?? {}, young = allo.young ?? 0, rng = ctx.rng('runner')
  const LL = clamp((d.legLength ?? 1) * g('legs.length'), 0.85, 2.1), stilt = LL > 1.35
  const bulk = p.bulk * g('body.bulk') * (d.torso?.type === 'hunched' ? 1.12 : 1), TH = p.thigh, limb = (allo.limb ?? 1) ** 0.5
  const hipY = LL, pitch = p.pitch, BL = 1
  const sp = (y, z) => [0, hipY + y + z * Math.sin(pitch), z * BL]
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [sp(0.04, -0.2), sp(0.025, 0.05), sp(0.015, 0.3), sp(0.04, 0.55), sp(0.08, 0.76)],
    radius: [0.1, 0.112, 0.12, 0.118, 0.1].map(r => r * Math.max(bulk, 0.95)), width: [0.86, 0.78, 0.72, 0.76, 0.86], height: [1.35, 1.45, 1.55, 1.5, 1.4], square: 0.12,
    limits: [{ max: 0.18, twist: 0.08 }] })
  const at = (z, dy = 0) => sp(dy, z)
  // a deep narrow rib cage, a tucked belly, the pelvis and the hip crests, blades along the ribs
  muscle(b, spine, at(0.46, 0.04), [0, -0.12, 1], [0, 1, 0], [0.1 * bulk, 0.185 * bulk, 0.26], 0.07)
  muscle(b, spine, at(0.15, -0.02), [0, 0.25, 1], [0, 1, 0], [0.078 * bulk, 0.095 * bulk, 0.15], 0.07)
  muscle(b, spine, at(-0.04, 0.06), [0, 0.15, 1], [0, 1, 0], [0.095 * bulk, 0.1, 0.19], 0.06)
  b.pair(s => {
    b.mass({ on: spine, at: add(at(0.02, 0.12), [s * 0.075 * bulk, 0, 0]), r: [0.03, 0.025, 0.07], blend: 0.035 })
    b.mass({ on: spine, shape: 'capsule', at: add(at(0.38, 0.17), [s * 0.06 * bulk, 0, 0]), to: add(at(0.56, 0.02), [s * 0.1 * bulk, 0, 0]), r: [0.03, 0.04], blend: 0.045 })
    b.carve({ on: spine, at: add(at(0.1, 0.0), [s * 0.1 * bulk, 0, 0]), r: [0.03, 0.07, 0.085], blend: 0.035 })
    b.carve({ on: spine, at: add(at(0.32, 0.08), [s * 0.1 * bulk, 0, 0]), r: [0.025, 0.05, 0.05], blend: 0.03 })
  })
  b.mass({ on: spine, shape: 'capsule', at: at(-0.15, 0.12), to: at(0.5, 0.16), r: [0.05 * bulk, 0.055 * bulk], blend: 0.06 })
  b.mass({ on: spine, shape: 'wedge', at: at(0.3, -0.1 - 0.05 * bulk), to: at(0.68, -0.06 - 0.04 * bulk), r: [0.035 * bulk, 0.03, 0.03 * bulk, 0.045], up: [0, -1, 0.15], round: 0.006, blend: 0.04 })
  b.carve({ on: spine, at: at(0.08, -0.23), r: [0.14, 0.075, 0.16], blend: 0.05 })

  // the tail: a stiff rudder as long as the trunk, or a thinner whip
  const TLk = clamp((d.tail?.length ?? 1) * g('tail.length') / 1.3, 0.6, 1.5), whip = d.tail?.type === 'whip'
  const bow = rng.bell() * 0.02, tz = k => -0.18 - k * 1.02 * TLk, ty = k => hipY + 0.06 - 0.06 * k - 0.012 * Math.sin(k * Math.PI)
  const tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: whip ? 10 : 7, points: [0, 0.25, 0.5, 0.75, 1].map(k => [bow * Math.sin(k * Math.PI), ty(k), tz(k)]),
    radius: [0.07 * bulk, whip ? 0.036 : 0.044, whip ? 0.02 : 0.028, whip ? 0.01 : 0.016, 0.0045], width: [0.92, 0.78, 0.7, 0.68, 0.7], height: [1.5, 1.55, 1.5, 1.35, 1], blend: 0.08,
    limits: [{ max: whip ? 0.35 : 0.2, twist: 0.05 }], style: { ignoreSize: true } })
  muscle(b, tail, [0, ty(0.1) + 0.012, tz(0.1)], [0, 0.03, -1], [0, 1, 0], [0.06 * bulk, 0.095 * bulk, 0.18 * TLk], 0.06)

  // legs: long thigh hung from a high hip, Z-folded shin and a long metatarsus, muscle in the profile
  const FS = p.foot, legs = []
  b.pair((s, n) => {
    const x0 = 0.115 * bulk, hip = [s * x0, hipY, 0.02]
    const k1 = stilt ? 0.62 : 0.71, k2 = stilt ? 0.36 : 0.47
    const knee = [s * (x0 + 0.035), hipY * k1, 0.16 * LL], ankle = [s * (x0 + 0.02), hipY * k2, -0.09 * LL]
    const ball = [s * x0, 0.05, 0.02 * LL], toe = [s * x0, 0.026, 0.02 * LL + 0.25 * FS]
    const leg = b.chain({ name: 'leg' + n, role: 'leg', on: spine, at: 0.2, points: [hip, knee, ankle, ball, toe],
      radius: [0.088, 0.105 * TH, 0.1 * TH, 0.084 * TH, 0.066, 0.076 * TH, 0.07, 0.058, 0.054, 0.046, 0.042, 0.042, 0.046, 0.038, 0.033, 0.029, 0.026].map(r => r * limb),
      width: [0.95, 0.9, 0.85, 0.8, 0.85, 0.82, 0.86, 0.9, 1.05, 0.92, 0.88, 0.95, 1.15, 1.1, 1.05, 1, 1],
      height: [1, 1.15, 1.25, 1.2, 1.05, 1.3, 1.25, 1.1, 1, 1.1, 1.2, 1.15, 0.85, 0.8, 0.75, 0.75, 0.75], blend: 0.06, limits: LEG_LIMITS })
    b.foot(leg, { radius: 0.026, kind: 'claw' })
    muscle(b, leg, add(mix(hip, knee, 0.42), [s * 0.022, 0, -0.01]), sub(knee, hip), [0, 0, 1], [0.095 * TH * bulk ** 0.5, 0.12 * TH, 0.22], 0.07)
    muscle(b, leg, add(hip, [s * 0.015, 0.06, -0.04]), [0, -0.25, 1], [0, 1, 0], [0.085 * TH, 0.1, 0.16 * TH], 0.07)
    b.carve({ on: spine, shape: 'hollow', at: add(hip, [s * 0.02, -0.04, 0.2]), r: [0.07, 0.12, 0.09], depth: 0.03, dir: [0, 0, -1], lean: 0.5 })
    b.mass({ on: leg, shape: 'crease', at: add(hip, [s * 0.07, 0.07, 0.12]), to: add(knee, [s * 0.02, 0.05, 0.0]), r: 0.022, depth: 0.012 })
    feet(b, leg, ball, s, { toes: 3, len: 0.2 * FS, R: 0.029 * limb, claw: 0.08, hallux: true })
    b.part('claw', { on: leg, at: add(toe, [0, 0.004, 0]), dir: norm(sub(toe, ball)), bend: [0, -1, 0], length: 0.09, radius: 0.018, curve: 1.4, sharp: 1.2, sides: 6, rings: 5, sink: 0.3, joint: leg.tip })
    legs.push({ chain: leg, s, where: 'hind', type: 'digitigrade', grounded: true, L: 1 })
  })

  // the neck leaves the top of the chest steeply and carries the head forward in an S
  const NK = d.neck ?? {}, NL = clamp((NK.length ?? 0.4) / 0.4, 0.6, 2.2) * g('neck.length') * p.neck * (allo.neck ?? 1), NC = NK.curve ?? 0.6
  const n0 = at(0.68, 0.08)
  const neckPts = [n0, add(n0, [0, 0.15 * NL, 0.06 + 0.04 * NC]), add(n0, [0, 0.27 * NL, 0.1 + 0.02 * NC]), add(n0, [0, 0.35 * NL, 0.15 - 0.01 * NC])]
  const NT = NK.thick ?? 1
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: neckPts, up: [0, 0.3, -1],
    radius: [0.108 * bulk * NT, 0.08 * NT, 0.072 * NT, 0.068 * NT], width: [0.95, 0.9, 0.9, 0.95], height: [1.4, 1.4, 1.3, 1.2], blend: 0.08, limits: [{ max: 0.55, twist: 0.3 }] })
  muscle(b, neck, add(mix(neckPts[0], neckPts[2], 0.5), [0, -0.02, 0.05]), sub(neckPts[2], neckPts[0]), [0, 0, 1], [0.06, 0.065, 0.15], 0.06)
  b.pair(s => b.mass({ on: neck, shape: 'capsule', at: add(neckPts[3], [s * 0.05, -0.03, 0.0]), to: add(at(0.7, -0.04), [s * 0.075 * bulk, 0, 0]), r: [0.02, 0.032], blend: 0.03 }))

  const limbs = [...legs, ...arms(b, d, ctx, spine, at, bulk, limb)]
  const HL = 0.4 * (d.head?.length ?? 0.32) / 0.32 * g('head.size') * (allo.head ?? 1) ** 0.5 * (1 + young * 0.2)
  const h = face(b, d, g, ctx, neck, { length: HL, pitch: 0.32 })
  const body = bodyOf(spine, 1, 0.38 * bulk, 0.8 * bulk,
    { withers: at(0.45, 0.2), croup: at(-0.05, 0.16), keel: at(0.45, -0.17), loin: at(0.12, 0.12) },
    s => ({ pos: [s * 0.115 * bulk, hipY, 0.02], t: 0.2, r: 0.09, top: hipY + 0.16 }),
    s => ({ pos: add(at(0.56, -0.04), [s * 0.1 * bulk, 0, 0]), t: 0.8, r: 0.08, top: hipY + 0.2 }),
    { pos: n0, dir: norm(sub(neckPts[1], n0)), r: 0.108 * bulk, t: 1 }, { pos: at(-0.2, 0.04), dir: [0, -0.06, -1], r: 0.07 * bulk, t: 0 })
  b.socket('saddle', { on: spine, t: 0.45, at: at(0.3, 0.2), dir: [0, 1, 0] })
  b.socket('core', { on: spine, t: 0.6, at: at(0.42, 0.02), dir: [0, 0, 1] })
  b.info.gait = { style: 'biped' }
  return { body, neck, head: h.head, tail, limbs }
}

// Arms by the design: folded raptorial arms with hooked fingers, a pair of folded wings, or tentacles.
function arms(b, d, ctx, spine, at, bulk, limb) {
  const fore = d.limbs?.find(l => l.at === 'fore')
  if (!fore || fore.type === 'none') return []
  // a walking animal's wings are kept folded: short arms with a fringe of long feathers, like a ratite's
  const wing = fore.type === 'wing'
  if (fore.type !== 'raptorial' && !wing) {
    // tentacles come from the limb kit, hung from the point of the shoulder
    const shoulder = s => ({ pos: add(at(0.58, -0.02), [s * 0.1 * bulk, 0, 0]), t: 0.8, r: 0.07 })
    const host = { spine, L: 1, type: 'runner', shoulder, hip: shoulder, girdle: (t, s) => shoulder(s), bulk: { fore: 0.8, hind: 1 } }
    return kit.pair(b, host, { at: 'fore', type: fore.type, thick: (fore.thick ?? 1) * 0.8, reach: fore.reach, order: 0 }, ctx).map(l => ({ ...l, job: fore.job }))
  }
  const AL = 1, out = []
  b.pair((s, n) => {
    const lean = ctx.rng('arm' + n).bell() * 0.02
    const sh = add(at(0.56, -0.04), [s * 0.1 * bulk, 0, 0])
    const el = [s * 0.14 * bulk, sh[1] - 0.07 * AL + lean, sh[2] - 0.21 * AL]
    const wr = [s * 0.135 * bulk, el[1] - 0.04 * AL - lean, el[2] + 0.31 * AL]
    const kn = [s * 0.128 * bulk, wr[1] - 0.13 * AL, wr[2] - 0.03 * AL]
    const arm = b.chain({ name: 'arm' + n, role: 'arm', on: spine, at: 0.8, points: [sh, el, wr, kn],
      radius: [0.048, 0.055, 0.05, 0.042, 0.04, 0.048, 0.045, 0.036, 0.028, 0.026, 0.026, 0.024, 0.022].map(r => r * limb * (fore.thick ?? 1)),
      width: [0.9, 0.9, 0.9, 0.85, 0.85, 0.9, 0.85, 0.85, 0.9, 1, 1.15, 1.25, 1.25], height: [1.1, 1.2, 1.2, 1.15, 1.1, 1.25, 1.2, 1.1, 1.1, 1, 0.9, 0.85, 0.8], blend: 0.045,
      limits: [{ max: 1.2, twist: 0.4 }, { axis: [1, 0, 0], min: -1.3, max: 0.5 }, { axis: [1, 0, 0], min: -1.0, max: 0.8 }, { max: 0 }] })
    if (wing) {
      b.part('tuft', { on: arm, from: 0.25, to: 1, theta: Math.PI, spread: 1.4, length: [0.08, 0.16, 0.2], width: 0.016, lift: 0.3, droop: 0.4, curl: 0.15, clump: 0.6, count: 40, flow: 1 })
      out.push({ chain: arm, s, where: 'fore', type: 'frame-wing', job: 'display', L: 1 })
      return
    }
    for (let k = 0; k < 3; k++) {
      const spread = k - 1, fl = (k === 1 ? 0.075 : 0.06) * AL
      const base = add(kn, [s * spread * 0.014, 0.008, 0.012]), mid = add(base, [s * spread * 0.006, -fl * 0.6, -fl * 0.05]), tip = add(base, [s * spread * 0.01, -fl, -fl * 0.25])
      const f = b.chain({ name: `finger${k}${n}`, role: 'digit', build: 'sweep', on: arm, at: 1, joints: 1, points: [base, mid, tip], radius: [0.012, 0.0095, 0.0075], style: { sides: 6 },
        limits: [{ axis: [1, 0, 0], min: -0.5, max: 1.2 }] })
      b.part('claw', { on: f, at: tip, dir: norm([0, -1, 0.15]), bend: [0, 0, -1], length: k === 1 ? 0.12 : 0.085, radius: k === 1 ? 0.012 : 0.01, flat: 0.6, curve: 2.2, sharp: 1.25, sides: 6, rings: 8, joint: f.tip, sink: 0.3 })
    }
    out.push({ chain: arm, s, where: 'fore', type: 'frame-arm', job: fore.job ?? 'strike', L: 1 })
  })
  if (!wing) b.socket('strike', { on: out[0].chain, t: 1, dir: [0, 0, 1] })
  return out
}

// --- the upright hopper: a tilted pear over coiled haunches, bare bony shins, long feet ---------
function hopper(b, d, g, ctx, p) {
  const allo = ctx.allo ?? {}, young = allo.young ?? 0
  const bulk = p.bulk * g('body.bulk'), LL = clamp((d.legLength ?? 0.7) / 0.7, 0.85, 1.25) * g('legs.length') * (1 - young * 0.08), TH = p.thigh, limb = (allo.limb ?? 1) ** 0.5
  // small hoppers are round pears with thin looping tails; big ones stand taller and lean on a thick tail
  const big = clamp(((d.size ?? 0.5) - 0.8) / 2.5), hipY = 0.63 * LL, pitch = p.pitch * 0.8 - big * 0.12
  const tilt = (z, y) => { const c = Math.cos(pitch), s = Math.sin(pitch); z += 0.07; return [0, hipY + (y - 0.63) * c + z * s, z * c - (y - 0.63) * s] }
  // upright: the chest stands over the hips, not out in front of them
  const spine = b.chain({ name: 'spine', role: 'spine', joints: 4, points: [tilt(-0.1, 0.68), tilt(0.0, 0.8), tilt(0.1, 0.95), tilt(0.2, 1.1)],
    radius: [0.2, 0.23, 0.215, 0.175].map(r => r * bulk * (1 - big * 0.18)), width: [0.98, 0.96, 0.92, 0.9].map(w => w * (1 - big * 0.12)), height: [1.04, 1.1, 1.1, 1.06].map(h => h * (1 + big * 0.2)), square: 0.05, limits: [{ max: 0.25, twist: 0.1 }] })
  muscle(b, spine, tilt(0.15, 0.85), [0, 0.9, 1], [0, 1, 0], [0.2 * bulk * (1 - big * 0.3), 0.21 * bulk * (1 - big * 0.15), 0.22 * bulk], 0.1)
  muscle(b, spine, tilt(0.3, 1.0), [0, 0.9, 0.5], [0, 0, 1], [0.16 * bulk, 0.18 * bulk, 0.15 * bulk], 0.08)
  muscle(b, spine, tilt(-0.1, 0.72), [0, 0.5, 1], [0, 1, 0], [0.19 * bulk, 0.17 * bulk, 0.14 * bulk], 0.08)
  b.pair(s => b.mass({ on: spine, at: add(tilt(0.2, 1.08), [s * 0.12 * bulk, 0, 0]), r: [0.07, 0.09, 0.08], blend: 0.06 }))

  // a short thick neck, the head set forward on it
  const n0 = tilt(0.22, 1.12)
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 2, points: [n0, add(n0, [0, 0.11, 0.03]), add(n0, [0, 0.2, 0.07])],
    radius: [0.17 * bulk, 0.15, 0.14], blend: 0.08, up: [0, 0.4, -1], limits: [{ max: 0.6, twist: 0.4 }] })

  // haunches high on the back, then bare bony shins and long four-toed feet
  const FS = p.foot, legs = []
  b.pair((s, n) => {
    const x0 = 0.2 * bulk, hip = [s * x0, hipY, 0], knee = [s * (x0 + 0.03), hipY * 0.76, 0.16 * LL]
    const ankle = [s * (x0 - 0.01), hipY * 0.54, -0.14 * LL], ball = [s * (x0 - 0.02), 0.035, -0.04 * LL], toe = [s * (x0 - 0.02), 0.014, -0.04 * LL + 0.21 * FS]
    const leg = b.chain({ name: 'leg' + n, role: 'leg', on: spine, at: 0.15, points: [hip, knee, ankle, ball, toe],
      radius: [0.1, 0.08, 0.06, 0.05, 0.055, 0.046, 0.042, 0.04, 0.045, 0.037, 0.034, 0.033, 0.036, 0.029, 0.024, 0.021, 0.018].map(r => r * limb),
      width: [1, 0.95, 0.9, 0.85, 0.95, 0.85, 0.8, 0.85, 1.1, 0.95, 0.9, 0.95, 1.15, 1.1, 1.1, 1.1, 1.1], height: [1, 1.05, 1.1, 1.1, 1.05, 1.15, 1.15, 1.1, 1, 1.1, 1.15, 1.1, 0.8, 0.75, 0.7, 0.7, 0.7],
      blend: 0.05, limits: [{ max: 1.4, twist: 0.35 }, { axis: [1, 0, 0], min: -0.5, max: 1.6 }, { axis: [1, 0, 0], min: -1.6, max: 0.5 }, { axis: [1, 0, 0], min: -1.0, max: 1.2 }, { max: 0 }] })
    b.foot(leg, { radius: 0.014, kind: 'paw' })
    muscle(b, leg, add(mix(hip, knee, 0.25), [s * 0.015, 0.06, -0.02]), sub(knee, hip), [0, 0, 1], [0.11 * TH * bulk ** 0.5, 0.18 * TH, 0.17 * TH], 0.14)
    feet(b, leg, ball, s, { toes: 4, len: 0.2 * FS, R: 0.019 * limb, claw: 0.026, hallux: false })
    legs.push({ chain: leg, s, where: 'hind', type: 'hopper', grounded: true, L: 1 })
  })

  // tiny arms tucked against the chest
  const limbs = [...legs]
  if (d.limbs?.some(l => l.at === 'fore' && l.type !== 'none')) b.pair((s, n) => {
    const sh = add(tilt(0.27, 1.0), [s * 0.13 * bulk, 0, 0]), el = [s * 0.15 * bulk, sh[1] - 0.08, sh[2] - 0.03]
    const wr = [s * 0.11 * bulk, el[1] - 0.01, el[2] + 0.1], tip = [s * 0.09 * bulk, wr[1] - 0.045, wr[2] + 0.03]
    const arm = b.chain({ name: 'arm' + n, role: 'arm', on: spine, at: 0.9, points: [sh, el, wr, tip], radius: [0.04, 0.03, 0.022, 0.02].map(r => r * limb), blend: 0.05,
      limits: [{ max: 1.1, twist: 0.4 }, { axis: [1, 0, 0], min: -1.2, max: 0.6 }, { axis: [1, 0, 0], min: -0.9, max: 0.9 }, { max: 0 }] })
    for (let k = 0; k < 4; k++) b.part('claw', { on: arm, at: add(tip, [s * (k - 1.5) * 0.008, -0.008, 0.006]), dir: [0, -1, 0.4], bend: [0, 0, -1], length: 0.018, radius: 0.0035, curve: 0.9, sides: 5, rings: 3, joint: arm.tip, collar: false })
    limbs.push({ chain: arm, s, where: 'fore', type: 'frame-arm', job: 'grasp', L: 1 })
  })

  // a thin tail that drops behind and loops up
  const TL = clamp((d.tail?.length ?? 1) * g('tail.length'), 0.6, 1.5) * 0.88
  const t0 = tilt(-0.16, 0.66), tp = (z, y) => [0, y, z]
  let tail = null
  if (d.tail && big > 0.35) {
    // a big hopper's tail is a thick muscular prop that sweeps down and back to the ground
    const k = 0.7 + big * 0.5
    tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 7, points: [t0, tp(t0[2] - 0.25 * TL, 0.42), tp(t0[2] - 0.55 * TL, 0.2), tp(t0[2] - 0.85 * TL, 0.1), tp(t0[2] - 1.05 * TL, 0.09)],
      radius: [0.1 * k * bulk, 0.075 * k, 0.05 * k, 0.032 * k, 0.012], width: [0.95, 0.9, 0.85, 0.85, 0.9], height: [1.1, 1.05, 1, 0.95, 0.9], blend: 0.08, style: { ignoreSize: true }, limits: [{ max: 0.35, twist: 0.1 }] })
  } else if (d.tail) tail = b.chain({ name: 'tail', role: 'tail', build: 'sweep', on: spine, at: 0, joints: 8,
    points: [t0, tp(t0[2] - 0.22 * TL, 0.52), tp(t0[2] - 0.5 * TL, 0.44), tp(t0[2] - 0.76 * TL, 0.5), tp(t0[2] - 0.92 * TL, 0.64), tp(t0[2] - 0.9 * TL + 0.02, 0.86), tp(t0[2] - 0.86 * TL + 0.02, 0.94)],
    radius: [0.045, 0.024, 0.02, 0.017, 0.015, 0.013, 0.012], style: { sides: 8, ignoreSize: true }, limits: [{ max: 0.45, twist: 0.1 }] })

  const HL = 0.42 * clamp((d.head?.length ?? 0.32) / 0.32, 0.85, 1.2) * g('head.size') * (1 + young * 0.18) * (1 - big * 0.25)
  // a hopper crops and nibbles: unless it hunts, its skull is short and round, not a beak or a long muzzle
  const hd = d.diet === 'meat' || d.head?.family === 'round' ? d : { ...d, head: { ...d.head, family: 'round', muzzle: Math.min(d.head?.muzzle ?? 1, 1) } }
  const h = face(b, hd, g, ctx, neck, { length: HL, pitch: 0.12 })
  const body = bodyOf(spine, 0.9, 0.5 * bulk, 1 * bulk,
    { withers: tilt(0.2, 1.28), croup: tilt(-0.12, 0.9), keel: tilt(0.25, 0.78), loin: tilt(0, 0.9) },
    s => ({ pos: [s * 0.2 * bulk, hipY, 0], t: 0.15, r: 0.12, top: hipY + 0.3 }),
    s => ({ pos: add(tilt(0.27, 1.0), [s * 0.13 * bulk, 0, 0]), t: 0.9, r: 0.06, top: hipY + 0.5 }),
    { pos: n0, dir: [0, 0.6, 0.8], r: 0.17 * bulk, t: 1 }, { pos: t0, dir: [0, -0.4, -1], r: 0.045, t: 0 })
  b.socket('core', { on: spine, t: 0.5, at: tilt(0.12, 0.84), dir: [0, 0, 1] })
  b.info.gait = { style: 'biped', hop: true }
  return { body, neck, head: h.head, tail, limbs }
}
