// Upright animals: a spine standing over the pelvis in an S, the head balanced on top, shoulders
// wider than the hips, long legs with a heel, and free arms ending in hands with an opposing thumb.
// Not people with animal heads: each starts from an animal that stood up (an ape, a bird, a lizard,
// a bear, an insect, or something with four arms) and keeps that animal's build.
//
// Lean by construction: the muscle of trunk and limbs lives in each chain's own radius profile, so a
// whole animal stays inside the shape budget (about 60 masses and 60 carves with its head).

import { add, sub, scale, mad, norm, lerp, clamp, qEuler, cross } from '../core/math.js'
import { face } from './plans.js'
import * as kit from '../clades/kit/index.js'

/** Each starting point: build, limbs, hands, covering and head, all as ranges or choices. */
export const UPRIGHT_FORMS = {
  ape: { lean: [0.08, 0.2], legs: [0.82, 0.98], arms: [1.05, 1.3], girth: [1, 1.2], shoulders: [1.25, 1.45], fingers: 4, thumb: true, heel: 'plantigrade', tail: null, head: ['flat', 'round', 'dome'], covering: ['fur', 'hide'], neck: [0.2, 0.26] },
  bear: { lean: [0.02, 0.1], legs: [0.72, 0.88], arms: [0.85, 1.0], girth: [1.25, 1.45], shoulders: [1.3, 1.45], fingers: 4, thumb: true, heel: 'plantigrade', tail: null, head: ['flat', 'dome', 'round'], covering: ['fur', 'hide'], neck: [0.2, 0.26] },
  bird: { lean: [0.14, 0.26], legs: [1.0, 1.25], arms: [0.65, 0.85], girth: [0.95, 1.1], shoulders: [1.0, 1.15], fingers: 3, thumb: true, heel: 'digitigrade', tail: 'fan', head: ['casque'], covering: ['feather', 'scale'], neck: [0.25, 0.38] },
  lizard: { lean: [0.22, 0.36], legs: [1.0, 1.2], arms: [0.8, 1.0], girth: [0.95, 1.1], shoulders: [1.05, 1.2], fingers: 4, thumb: true, heel: 'plantigrade', tail: 'prop', head: ['predator', 'serpent', 'flat'], covering: ['scale', 'hide'], neck: [0.2, 0.3] },
  insect: { lean: [0.1, 0.22], legs: [0.95, 1.15], arms: [0.9, 1.05], girth: [0.88, 1.0], shoulders: [1.0, 1.15], fingers: 2, thumb: true, heel: 'digitigrade', tail: null, head: ['insect'], covering: ['chitin'], neck: [0.16, 0.22] },
  fourarm: { lean: [0.06, 0.16], legs: [1.0, 1.18], arms: [0.9, 1.1], girth: [1.0, 1.15], shoulders: [1.25, 1.4], fingers: 3, thumb: true, heel: 'plantigrade', tail: null, head: ['predator', 'dome', 'flat'], covering: ['hide', 'scale'], neck: [0.2, 0.28], arms2: true }
}

/**
 * The upright part of a design: which animal it stood up from and its proportions.
 * @param {object} T  an Rng
 * @param {object} L  the life (home, diet, ...)
 * @param {object} why  reasons, filled in here
 */
export function uprightBody(T, L, why) {
  const { diet, home, size } = L, cold = ['tundra'].includes(home), wet = ['marsh', 'jungle'].includes(home)
  const form = L.form ?? pickForm(T, L)
  const F = UPRIGHT_FORMS[form], u = ([a, b]) => +T.range(a, b).toFixed(3)
  why.body = {
    ape: 'it stands to see over cover and keeps its long arms free to carry and climb',
    bear: 'it rears up to reach and to look big, and stays up on heavy heels',
    bird: 'it walks upright on long legs and holds food in clawed hands',
    lizard: 'it stands on its hind legs, balanced by its tail, to free its hands',
    insect: 'it stands on its hind pair and handles food with the front ones',
    fourarm: 'two legs to walk and four arms to work'
  }[form]
  return {
    legs: 2, form, tail: !!F.tail,
    fields: {
      body: { form, lean: u(F.lean), legs: u(F.legs) * (size > 2.5 ? 0.92 : 1), arms: u(F.arms), girth: u(F.girth) * (cold ? 1.08 : 1), shoulders: u(F.shoulders), fingers: F.fingers, thumb: F.thumb, heel: F.heel, neck: u(F.neck), arms2: !!F.arms2, tail: F.tail },
      covering: cold && F.covering.includes('fur') ? 'fur' : wet && F.covering.includes('hide') ? 'hide' : T.pick(F.covering),
      head: T.pick(F.head)
    }
  }
}

function pickForm(T, L) {
  const { diet, home, size } = L
  const w = {
    ape: ['forest', 'jungle', 'canyon'].includes(home) ? 1.2 : 0.6,
    bear: size > 1.6 && diet !== 'insect' ? 0.9 : 0.15,
    bird: ['savanna', 'desert', 'steppe', 'tundra'].includes(home) ? 0.9 : 0.4,
    lizard: ['desert', 'canyon', 'volcanic', 'marsh', 'jungle'].includes(home) ? 0.9 : 0.35,
    insect: size < 1.4 ? 0.25 : 0.05,
    fourarm: 0.45
  }
  const list = Object.entries(w), total = list.reduce((s, [, v]) => s + v, 0)
  let x = T.next() * total
  for (const [k, v] of list) if ((x -= v) <= 0) return k
  return 'ape'
}

const LIMIT = {
  spine: [{ max: 0.3, twist: 0.35 }],
  hip: { max: 1.4, twist: 0.4 },
  // positive turns about +x carry the lower bone backwards: the knee flexes that way, the elbow the other
  knee: { axis: [1, 0, 0], min: -0.12, max: 2.3 },
  hock: { axis: [1, 0, 0], min: -1.9, max: 0.3 },
  ankle: { axis: [1, 0, 0], min: -0.75, max: 0.75 },
  shoulder: { max: 1.6, twist: 0.6 },
  elbow: { axis: [1, 0, 0], min: -2.4, max: 0.12 },
  wrist: { max: 0.8, twist: 0.5 }
}

/**
 * Grow an upright animal. Builder units: the trunk from hip joint to shoulder line is 1.
 * Returns the parts like every grower: { body, limbs, neck, head, tail, end }.
 */
export function upright(b, d, g, ctx) {
  const B = d.body, G = B.girth * g('body.bulk'), lean = B.lean, H = B.legs * g('legs.length')
  const up = [0, Math.cos(lean), Math.sin(lean)], fwd = [0, -Math.sin(lean), Math.cos(lean)]
  const at = (t, out = 0) => add(add([0, H, 0], scale(up, t)), scale(fwd, out))
  // the spine: a forward curve at the loins, back over the ribs, forward again at the neck
  const S = [0, 0.04, -0.03, -0.05, -0.02, 0.02].map(v => v * (B.form === 'bear' ? 0.6 : 1))
  const spine = b.chain({
    name: 'spine', role: 'spine', joints: 5, points: S.map((s, i) => at(i / 5 * 1.02, s)),
    // pelvis, waist, lower ribs, chest, shoulders, root of the neck: widest across the chest
    // the top tapers from the chest to a narrow root of the neck: shoulder width comes from the collarbones
    radius: (B.form === 'insect' ? [0.14, 0.07, 0.13, 0.15, 0.12, 0.065] : [0.17, 0.12, 0.14, 0.155, 0.13, 0.07]).map(r => r * G), width: [1.3, 1.15, 1.25, 1.35, 1.75, 1.05], height: [0.85, 0.75, 0.88, 0.95, 0.85, 0.95],
    // theta 0 is the back, so ornaments on 'spine' stand on the back as on any other animal
    up: scale(fwd, -1), square: 0.12, soft: 1, limits: LIMIT.spine
  })
  const R = 0.17 * G, wide = R * B.shoulders
  // ribcage, pelvis bowl and belly: three large forms
  b.mass({ on: spine, at: at(0.62, 0.01), r: [R * 1.18 * B.shoulders * 0.85, R * 0.95, R * 1.0], rot: qEuler(-lean, 0, 0), blend: R * 0.45 })
  // the pelvis bowl and the buttocks as one form that reaches back: separate rump masses close into loops
  b.mass({ on: spine, at: at(0.06, -0.05), r: [R * 1.15, R * 0.75, R * (B.form === 'insect' ? 0.8 : 1.0)], rot: qEuler(-lean, 0, 0), blend: R * 0.4 })
  // a belly only on heavy builds; others keep a waist between ribs and pelvis
  if (B.form === 'bear' || B.girth > 1.2) b.mass({ on: spine, at: at(0.3, 0.03), r: [R * 0.8, R * 0.7, R * 0.75], rot: qEuler(-lean, 0, 0), blend: R * 0.45 })
  // shoulder yoke and the top of the back where the arms hang
  // the arm's root sits inside the end of the collarbone: one smooth joint, no gap for a loop of flesh
  const shoulder = s => add(at(0.88, -0.01), [s * wide * 0.8, 0, 0])
  // no separate collarbone or trapezius shapes: crowded small forms round the armpit close into loops of flesh
  // buttocks behind the hip joints: the muscle that holds an upright body up
  if (B.form === 'insect') {
    // an insect stands on its hind pair with its abdomen hung behind a pinched waist, like a standing ant
    b.mass({ on: spine, at: add(at(-0.02, -0.05), [0, -R * 0.2, -R * 1.25]), r: [R * 0.72, R * 0.68, R * 1.15], rot: qEuler(0.6, 0, 0), blend: R * 0.25 })
  } else {
    // the chest: two broad flat muscles from the breastbone to each shoulder
    b.pair(s => b.mass({ on: spine, at: add(at(0.72, R * 0.62), [s * R * 0.4, 0, 0]), r: [R * 0.46, R * 0.34, R * 0.2], rot: qEuler(-lean, 0, s * 0.2), blend: R * 0.22 }))
    // shoulder blades: two flat plates on the upper back that move with the arms
    b.pair(s => b.mass({ on: spine, at: add(at(0.76, -0.12), [s * R * 0.48, 0, 0]), r: [R * 0.3, R * 0.42, R * 0.1], rot: qEuler(-lean, 0, -s * 0.25), blend: R * 0.18 }))
  }

  // a stance as wide as the hips: thighs that touch would melt into a loop of flesh between the legs
  const limbs = [], hipX = R * 0.86
  // legs: thigh, knee, calf, ankle and a foot with a heel; muscle in the radius list
  for (const s of [1, -1]) {
    const x = s * hipX, hip = [x, H, -0.01], digit = B.heel === 'digitigrade'
    const pts = digit
      ? [hip, [x * 1.05, H * 0.55, 0.1 * H], [x * 1.08, H * 0.17, -0.05 * H], [x * 1.1, 0.015, 0.13 * H]]
      : [hip, [x * 1.04, H * 0.52, 0.045 * H], [x * 1.08, H * 0.07, -0.015 * H], [x * 1.1, 0.015, 0.17 * H]]
    const r0 = 0.1 * G * (B.form === 'bear' ? 1.15 : B.form === 'insect' ? 0.6 : 1)
    const rad = digit
      ? [1, 1.02, 0.85, 0.6, 0.52, 0.48, 0.42, 0.3, 0.26, 0.28, 0.24, 0.2, 0.16].map(v => v * r0)
      : [1, 1.04, 0.92, 0.72, 0.52, 0.6, 0.64, 0.5, 0.36, 0.3, 0.34, 0.32, 0.26].map(v => v * r0)
    const leg = b.chain({
      name: s > 0 ? 'leg.L' : 'leg.R', role: 'leg', on: spine, at: 0, points: pts, radius: rad,
      width: [1, 1, 0.95, 0.9, 0.95, 0.9, 0.9, 0.95, 1.1, 1.3, 1.5, 1.6, 1.5], height: [1, 1.05, 1.1, 1, 0.9, 1.1, 1.15, 1.05, 0.9, 0.75, 0.6, 0.55, 0.5],
      blend: r0 * 0.9, soft: 0.35, limits: [LIMIT.hip, digit ? { axis: [1, 0, 0], min: -2.3, max: 0.12 } : LIMIT.knee, digit ? { axis: [1, 0, 0], min: -0.3, max: 1.9 } : LIMIT.ankle, LIMIT.ankle]
    })
    // the heel is in the leg's own profile: a knob bridging ankle and foot closes into a loop
    b.foot(leg, { radius: r0 * 0.2, kind: digit ? 'claw' : 'pad' })
    limbs.push({ chain: leg, at: 'hind', job: 'leg' })
  }

  // arms and hands; four-armed animals carry a second, lighter pair below the first
  const sets = [{ t: 0.9, k: 1, name: 'arm' }, ...(B.arms2 ? [{ t: 0.64, k: 0.78, name: 'arm2' }] : [])]
  for (const set of sets) for (const s of [1, -1]) {
    const len = B.arms * set.k * (B.form === 'insect' ? 0.9 : 1), base = set.t === 0.9 ? shoulder(s) : add(at(set.t, 0.02), [s * R * B.shoulders * 0.85, 0, 0])
    // held a little away from the body, so arm and flank never melt into each other
    const down = norm([s * 0.3, -Math.cos(lean * 0.3), 0.1]), elbow = mad(base, down, len * 0.44)
    const wrist = mad(elbow, norm([s * 0.12, -1, 0.25]), len * 0.4), hand = mad(wrist, norm([s * 0.05, -1, 0.15]), len * 0.14)
    const r0 = 0.075 * G * set.k * (B.form === 'ape' ? 1.1 : B.form === 'insect' ? 0.55 : 1)
    const arm = b.chain({
      name: set.name + (s > 0 ? '.L' : '.R'), role: 'arm', on: spine, at: set.t, points: [base, elbow, wrist, hand],
      radius: [1.2, 1.1, 0.86, 0.7, 0.6, 0.72, 0.66, 0.5, 0.42, 0.46, 0.4].map(v => v * r0),
      width: [1, 1, 0.95, 0.95, 1, 1.05, 1.1, 1.15, 1.3, 1.55, 1.5], height: [1, 1.05, 1.05, 1, 0.95, 1, 0.9, 0.8, 0.72, 0.6, 0.55],
      blend: r0 * 0.5, soft: 0.35, limits: [LIMIT.shoulder, LIMIT.elbow, LIMIT.wrist]
    })
    hands(b, arm, s, hand, wrist, r0, B, set.name)
    b.socket(`${set.name === 'arm' ? 'hand' : 'hand2'}${s > 0 ? '.L' : '.R'}`, { on: arm, t: 1, dir: norm(sub(hand, wrist)) })
    limbs.push({ chain: arm, at: 'arms', job: 'grasp' })
  }

  // a short upright neck and the head balanced on top, looking ahead
  const top = spine.point(1), nl = B.neck * g('neck.length')
  const npts = [top, add(top, scale(norm([0, 1, 0.25 + lean * 0.4]), nl * 0.5)), add(top, scale(norm([0, 1, 0.45 + lean * 0.5]), nl))]
  const neck = b.chain({ name: 'neck', role: 'neck', on: spine, at: 1, joints: 3, points: npts, radius: [R * 0.42, R * 0.34, R * 0.32], width: [1.15, 1.0, 1], height: [1, 1, 1], blend: R * 0.3, limits: [{ max: 0.6, twist: 0.5 }] })
  const length = (B.form === 'bird' ? 0.42 : B.form === 'lizard' ? 0.44 : B.form === 'insect' ? 0.3 : 0.36) * g('head.size')
  const h = face(b, d, g, ctx, neck, { length, pitch: 0.12 })

  // a tail that props a leaning body, or a short fan
  let tail = null
  if (B.tail === 'prop') {
    // a prop: from the base of the spine down and back to rest its last third on the ground, never in it
    const root = at(0.04, -R * 0.55), r0 = R * 0.6, tl = H * 1.05 * (d.tail?.length ?? 1)
    // a counterweight carried in a low curve behind, its tip well clear of the ground, so a stride never buries it
    const low = H * 0.32
    const pts = [root, add(root, [0, -H * 0.26, -tl * 0.3]), [0, low + r0 * 0.2, root[2] - tl * 0.66], [0, low, root[2] - tl * 0.9], [0, low + r0 * 0.6, root[2] - tl * 1.05]]
    tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 6, points: pts, radius: [r0, r0 * 0.8, r0 * 0.55, r0 * 0.32, r0 * 0.12], width: [1.1, 1.05, 1.1, 1.15, 1.2], height: [1, 0.95, 0.85, 0.8, 0.8], blend: r0 * 0.6, soft: 1, limits: [{ max: 0.4, twist: 0.2 }] })
  } else if (B.tail) {
    const body = { spine, L: 1, tail: { pos: at(0.02, -R * 0.6), dir: norm([0, -0.55, -1]), r: R * 0.35, t: 0 } }
    tail = kit.tail(b, body, { type: 'fan', length: 0.32, droop: 0.4 }, ctx).chain
  }
  b.info.gait = { style: 'biped', upright: true }
  return { body: { spine, L: 1, upright: true }, limbs, neck, head: h.head, tail, end: { measure: 'height' } }
}

// A palm, fingers that curl a little, and a thumb set across them so it can close on them.
function hands(b, arm, s, hand, wrist, r0, B, name) {
  const along = norm(sub(hand, wrist)), across = norm(cross(along, [0, 0, 1])), front = norm(cross([s, 0, 0], along))
  // a second pair of hands is lighter: one finger fewer, so a four-armed animal stays inside the joint budget
  const n = name === 'arm' ? B.fingers : Math.max(2, B.fingers - 1), fl = r0 * (B.form === 'ape' ? 1.9 : B.form === 'insect' ? 2.4 : 1.6), fr = r0 * (B.form === 'insect' ? 0.24 : 0.2)
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) - 0.5 : 0, base = mad(mad(hand, across, f * r0 * 1.1 * s), along, r0 * 0.1)
    const dir = norm(add(along, scale(across, f * 0.25 * s)))
    const mid = mad(mad(base, dir, fl * 0.5), front, fl * 0.08), tip = mad(mad(mid, dir, fl * 0.42), front, fl * 0.22)
    const c = b.chain({ name: `${name}.finger${i}${s > 0 ? '.L' : '.R'}`, role: 'digit', on: arm, at: 1, points: [base, mid, tip], radius: [fr, fr * 0.85, fr * 0.6], build: 'sweep', blend: fr * 0.5, limits: [{ axis: [1, 0, 0], min: -0.2, max: 1.4 }] })
    b.part('claw', { on: c, at: tip, dir: norm(add(dir, scale(front, 0.6))), length: fr * (B.form === 'ape' ? 1.1 : 2.4), radius: fr * 0.6, curve: B.form === 'ape' ? 0.3 : 1, sides: 6, rings: 4, joint: c.tip, sink: 0.35 })
  }
  if (B.thumb) {
    // the thumb leaves the palm low and inside, and points across it towards the fingertips
    const base = mad(mad(wrist, along, r0 * 0.35), front, r0 * 0.45), dir = norm(add(scale(front, 0.8), add(along, scale([s, 0, 0], -0.35))))
    const mid = mad(base, dir, fl * 0.42), tip = mad(mid, norm(add(dir, along)), fl * 0.32)
    b.chain({ name: `${name}.thumb${s > 0 ? '.L' : '.R'}`, role: 'digit', on: arm, at: 1, points: [base, mid, tip], radius: [fr * 1.15, fr * 0.95, fr * 0.7], build: 'sweep', blend: fr * 0.5, limits: [{ max: 1.1, twist: 0.3 }] })
  }
}
