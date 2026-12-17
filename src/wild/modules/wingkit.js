// Wings of every kind, for any body with a trunk. Each kind is laid on the bones the flight layer
// (src/motion/fly.js) knows how to beat and fold:
//   bird        a three-bone arm (shoulder, elbow, wrist, hand) carrying rows of flight feathers and
//               coverts, each bound to its bone, so the Z fold lays them flat along the flank
//   bat         the same arm with four long fingers branching from the wrist; the skin between each
//               pair of fingers is skinned across both, so the fingers close it like an umbrella
//   pterosaur   the arm and one giant wing finger carrying the skin back to the flank; three small
//               clawed fingers at the wrist to walk on
//   insect      stiff veined blades on a single hinge, one or two pairs, which fold flat back over the body:
//               dragonfly (two long pairs), fly (one broad pair and knobbed halteres), bee (a small hind pair
//               hooked to the fore), lacewing (two equal veiny pairs)
//   moth        two pairs of broad, rounded, opaque blades painted like the body and its pattern, beaten in a clap
// Lengths are builder units: L is the trunk length of the body the wings grow on. Randomness only from ctx.rng.

import { add, sub, scale, mad, mix, norm, cross, len, lerp, clamp } from '../../core/math.js'
import './sheets.js'

/** Does this design fly with wings on its arms or back (not a glider, not a bell)? */
export const flies = d => d && (d.plan === 'flier' || (d.limbs ?? []).some(l => l.job === 'fly')) && d.body?.form !== 'glider'

/** Ids of the modules that grow a pair of wings, so a body module can leave the wings to them. */
export const WING_MODULES = ['bird-wings', 'bat-wings', 'pterosaur-wings', 'insect-wings', 'moth-wings']
export const hasWingModule = d => (d.modules ?? []).some(m => WING_MODULES.includes(m.id))

/**
 * Where a pair of wings roots: high on the flank of the trunk at `at` (rump 0 .. shoulders 1).
 * Works on any body: a kit torso, a flier trunk, or anything with a chain of role spine.
 */
export function wingRoot(b, parts, at, sd) {
  const spine = parts.body?.spine ?? b.chains.find(c => c.role === 'spine') ?? b.chains[0]
  const f = spine.frame(at), r = spine.radiusAt(at)
  const pos = mad(mad(f.pos, f.up, r * spine.heightAt(at) * 0.5), f.side, sd * r * spine.widthAt(at) * 0.66)
  // the trunk's length sets the scale; kit bodies carry L, others are measured along the spine
  let L = parts.body?.L
  if (!L) { L = 0; for (let i = 1; i <= 8; i++) L += len(sub(spine.point(i / 8), spine.point((i - 1) / 8))) }
  return { spine, at, pos, r, L, up: f.up, dir: f.dir }
}

/**
 * An arm turned wing: shoulder, elbow, wrist and hand, raised in a shallow V and swept a little.
 * o: { span (half span in trunk lengths), hand (share of the span in the hand), raise, sweep, thick }
 */
export function armWing(b, root, sd, n, o) {
  const S = o.span * root.L, raise = o.raise ?? 0.4, sweep = o.sweep ?? 0.4, hand = o.hand ?? 0.3, T = root.L * (o.thick ?? 1)
  const sh = root.pos
  const elbow = add(sh, [sd * 0.25 * S, (0.1 * raise + 0.02) * S, -0.1 * S])
  const wrist = add(sh, [sd * 0.46 * S, (0.2 * raise + 0.04) * S, (0.06 - 0.06 * sweep) * S])
  const tip = add(wrist, [sd * hand * S, (0.05 * raise - 0.02) * S, -hand * S * (0.25 + 0.6 * sweep)])
  const arm = b.chain({ name: (o.name ?? 'wing') + n, role: 'wing', on: root.spine, at: root.at, points: [sh, elbow, wrist, tip],
    radius: [0.055, 0.036, 0.022, 0.012].map(r => r * T), width: [1, 1.05, 1.15, 1.3], height: [1.1, 0.85, 0.75, 0.6], blend: 0.05 * T,
    limits: [{ max: 1.5, twist: 0.8 }, { max: 2.6, twist: 0.3 }, { max: 2.6, twist: 0.3 }, { max: 0.5 }] })
  // the biceps, and the leading fold of skin from the shoulder to the wrist
  b.mass({ on: arm, shape: 'capsule', at: mix(sh, elbow, 0.2), to: mix(sh, elbow, 0.75), r: [0.05 * T, 0.03 * T], blend: 0.035 * T })
  b.mass({ on: arm, shape: 'capsule', at: mad(mix(sh, elbow, 0.5), [0, 0, 1], 0.03 * S), to: mad(mix(elbow, wrist, 0.7), [0, 0, 1], 0.02 * S), r: [0.022 * T, 0.012 * T], blend: 0.03 * T })
  return { arm, sh, elbow, wrist, tip, S, T }
}

/**
 * Bird: a feathered surface on the arm, painted like the plumage with a shaft line for every feather and a
 * slotted trailing edge, and the primaries fanned as separate feathers at the hand. o: { span, primaries, slots }
 */
export function birdWing(b, root, sd, n, parts, o) {
  const w = armWing(b, root, sd, n, { ...o, hand: 0.24, sweep: o.sweep ?? 0.35 }), { arm, S, T } = w
  const prim = o.primaries ?? 8, slots = o.slots ?? 0.5
  // the inner wing: secondaries and coverts as one plumaged surface from the arm back to the flank
  const hip = parts.body?.girdle ? parts.body.girdle(0.35, sd).pos : mad(root.spine.point(0.35), [sd, 0, 0], root.r * 0.8)
  const back = norm([sd * 0.15, -0.08, -1]), ST = [0, 0.25, 0.5, 0.75, 1]
  const le = [w.sh, mix(w.sh, w.elbow, 0.7), w.elbow, mix(w.elbow, w.wrist, 0.6), w.wrist]
  const depth = ST.map(s => lerp(0.22, 0.26, s) * S), te = ST.map((s, i) => mad(le[i], back, depth[i]))
  te[0] = hip
  b.part('wingsheet', { on: arm, at: le[0], o: le[0], le, te, t: [0, 0.22, 0.33, 0.5, 0.67], spar: [0.03, 0.025, 0.02, 0.016, 0.012].map(x => x * T),
    skin: 0.01 * T, camber: 0.06, crossEvery: 2, ribH: 0.003 * T, veinShade: 0.28, slot: 'flesh', rows: 24, cols: 12, taper: 3,
    wedge: [0.04, 0.03, 0.025, 0.02, 0.016].map(x => x * T), wedgeTo: [0.5, 0.45, 0.4, 0.35, 0.3],
    body: root.spine.id, bodyT: [root.at, 0.35], bodyMix: [0.9, 0.3, 0.05, 0, 0] })
  // primaries: separate long feathers fanned from the hand, slotted at the tip when it soars
  b.part('feather', { on: arm, from: 0.66, to: 1, theta: -Math.PI / 2, flight: true, count: prim, sweep: 0.9 + 0.5 * slots,
    length: [0.27, 0.32, 0.36, 0.38, 0.35].map(x => x * S), width: 0.06 * S * (1 - 0.35 * slots) })
  return { chain: arm, job: 'fly', kind: 'bird' }
}

/** Bat: four fingers from the wrist, skin panels between them, the largest panel back to the flank. o: { span, cup } */
export function batWing(b, root, sd, n, parts, o) {
  const w = armWing(b, root, sd, n, { ...o, hand: 0.06, sweep: o.sweep ?? 0.3 }), { arm, wrist, S, T } = w, base = w.tip
  // three long fingers fan from the wrist; the hand itself carries the leading edge out to the tip
  const fan = [[1, 0.02, 0.05, 0.5], [0.8, -0.05, -0.55, 0.44], [0.42, -0.08, -0.92, 0.38]]
  const fingers = fan.map(([x, y, z, l], i) => {
    const d = norm([sd * x, y, z]), L = l * S * (o.fingers ?? 1), end = mad(mad(base, d, L), [0, -1, 0], (o.cup ?? 0.5) * 0.06 * L)
    // style.fold: how far this finger swings back to lie along the forearm when the wing folds (the umbrella)
    const fore = norm(sub(base, w.elbow)), fold = Math.acos(clamp(d[0] * fore[0] + d[1] * fore[1] + d[2] * fore[2], -1, 1))
    return b.chain({ name: `finger${i + 2}${n}`, role: 'digit', build: 'sweep', on: arm, at: 1, points: [base, mix(base, end, 0.55), end],
      radius: [0.02 * T, 0.012 * T, 0.005 * T], style: { sides: 6, fold: Math.PI - fold }, limits: [{ max: 2.8 }] })
  })
  // the thumb: a hooked claw at the wrist for climbing and hanging
  b.part('claw', { on: arm, at: wrist, dir: [sd * 0.3, 0.2, 1], bend: [0, -1, 0], length: 0.05 * S, radius: 0.009 * T, curve: 1.3, joint: arm.boneAt(0.67) })
  const ST = [0, 0.25, 0.5, 0.75, 1], skin = { skin: 0.004 * T, camber: 0.04, crossEvery: 0, ribs: 3, ribH: 0.0015 * T, veinShade: 0.22, taper: 2, sparSlot: 'flesh', rows: 22, cols: 12, rim: 0 }
  // between neighbouring fingers: each panel follows both of its fingers
  for (let i = 0; i < fingers.length - 1; i++) {
    const A = fingers[i], B = fingers[i + 1], le = ST.map(s => A.point(s)), te = ST.map(s => B.point(s))
    b.part('wingsheet', { on: A, at: le[0], o: le[0], le, te, t: ST, spar: ST.map(() => 0.006 * T), sag: 0.18, across: { chain: B.id, t: ST }, ...skin })
  }
  // the great panel: from the arm and the last finger back to the flank and the thigh
  const hip = parts.body?.girdle ? parts.body.girdle(0.15, sd).pos : mad(root.spine.point(0.15), [sd, 0, 0], root.r * 0.8), f5 = fingers[fingers.length - 1]
  const le = [w.sh, w.elbow, wrist, f5.point(0.5), f5.point(1)], te = ST.map(s => mix(hip, f5.point(1), s ** 1.2))
  for (let i = 1; i < 4; i++) te[i] = mad(te[i], norm(sub(le[i], te[i])), len(sub(le[i], te[i])) * 0.2 * Math.sin(Math.PI * ST[i]))
  b.part('wingsheet', { on: arm, at: le[0], o: le[0], le, te, t: [0, 0.33, 0.67, 1, 1], spar: [0.03, 0.02, 0.012, 0.006, 0.004].map(x => x * T),
    wedge: [0.04, 0.025, 0.01, 0.004, 0.002].map(x => x * T), wedgeTo: [0.35, 0.25, 0.15, 0.1, 0.1], body: root.spine.id, bodyT: [root.at, 0.15], bodyMix: [0.9, 0.45, 0.2, 0.05, 0], ...skin, rows: 26, cols: 14 })
  return { chain: arm, job: 'fly', kind: 'bat', fingers }
}

/** Pterosaur: one giant wing finger carries the skin to the flank; three small clawed fingers at the wrist. o: { span } */
export function pterosaurWing(b, root, sd, n, parts, o) {
  const w = armWing(b, root, sd, n, { ...o, hand: 0.1, sweep: o.sweep ?? 0.25, thick: 1.15 }), { arm, wrist, S, T } = w, base = w.tip
  const d = norm([sd, 0.02 - 0.06 * (o.droop ?? 0.5), -0.35 - 0.4 * (o.sweep ?? 0.25)]), FL = 0.62 * S
  const pts = [base, mad(base, d, FL * 0.36), mad(mad(base, d, FL * 0.7), [0, -1, 0], FL * 0.03), mad(mad(base, d, FL), [0, -1, 0], FL * 0.07)]
  // the wing finger folds right back along the forearm, so the animal can walk on its knuckles
  const fore = norm(sub(base, w.elbow)), fold = Math.PI - Math.acos(clamp(d[0] * fore[0] + d[1] * fore[1] + d[2] * fore[2], -1, 1))
  const finger = b.chain({ name: 'wingfinger' + n, role: 'digit', on: arm, at: 1, points: pts, radius: [0.02, 0.015, 0.01, 0.004].map(r => r * T), blend: 0.01 * T,
    style: { fold }, limits: [{ max: 2.9 }, { max: 0.3 }, { max: 0.3 }] })
  for (let i = 0; i < 3; i++) b.part('claw', { on: arm, at: mad(wrist, [0, 0, 1], 0.01 * S * i), dir: norm([sd * (0.2 + 0.2 * i), -0.3, 1]), bend: [0, -1, 0], length: 0.03 * S, radius: 0.006 * T, curve: 1.2, joint: arm.boneAt(0.67) })
  const hip = parts.body?.girdle ? parts.body.girdle(0.12, sd).pos : mad(root.spine.point(0.12), [sd, 0, 0], root.r * 0.8)
  const ST = [0, 0.25, 0.5, 0.75, 1], skin = { skin: 0.004 * T, camber: 0.05, ribs: 4, ribH: 0.0015 * T, veinShade: 0.2, taper: 2.2, sparSlot: 'flesh', rows: 28, cols: 14 }
  // inner skin: from the arm back to the flank; outer skin: along the wing finger, closing at its tip
  const mid = mix(hip, pts[3], 0.35)
  b.part('wingsheet', { on: arm, at: w.sh, o: w.sh, le: [w.sh, mix(w.sh, w.elbow, 0.6), w.elbow, mix(w.elbow, wrist, 0.6), base], te: ST.map(s => mix(hip, mid, s)), t: [0, 0.2, 0.33, 0.55, 1],
    spar: [0.03, 0.025, 0.02, 0.015, 0.012].map(x => x * T), wedge: [0.04, 0.03, 0.02, 0.012, 0.008].map(x => x * T), wedgeTo: [0.35, 0.3, 0.25, 0.2, 0.18],
    body: root.spine.id, bodyT: [root.at, 0.12], bodyMix: [0.9, 0.5, 0.25, 0.1, 0.05], ...skin })
  const te = ST.map(s => mix(mid, pts[3], s ** 1.15))
  for (let i = 1; i < 4; i++) te[i] = mad(te[i], norm(sub(sampleOn(pts, ST[i]), te[i])), len(sub(sampleOn(pts, ST[i]), te[i])) * 0.14 * Math.sin(Math.PI * ST[i]))
  b.part('wingsheet', { on: finger, at: base, o: base, le: ST.map(s => sampleOn(pts, s)), te, t: ST, spar: ST.map(s => lerp(0.014, 0.004, s) * T),
    body: arm.id, bodyT: [1, 0.5], bodyMix: [0.6, 0.2, 0, 0, 0], ...skin })
  return { chain: arm, job: 'fly', kind: 'pterosaur', finger }
}
const sampleOn = (pts, s) => { const x = clamp(s) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x)); return mix(pts[i], pts[i + 1], x - i) }

/**
 * Insects: stiff veined blades on a hinge, folding flat back over the body. o: { shape: dragonfly | fly | bee | lacewing,
 * span, chord, raise, hind (size of the hind pair) }. Returns the blade chains.
 */
export function insectWings(b, parts, o) {
  const shape = o.shape ?? 'dragonfly', out = []
  const sets = {
    dragonfly: [{ at: 0.9, k: 1, yaw: 0.12, chord: [0.1, 0.24, 0.3, 0.3, 0.22, 0], rise: 0.25, tilt: 0.25 }, { at: 0.8, k: 0.95, yaw: -0.5, chord: [0.13, 0.3, 0.34, 0.32, 0.22, 0], rise: 0.2, tilt: 0.25 }],
    lacewing: [{ at: 0.9, k: 1, yaw: 0.05, chord: [0.12, 0.3, 0.38, 0.38, 0.28, 0], rise: 0.55, tilt: 1 }, { at: 0.8, k: 0.9, yaw: -0.45, chord: [0.11, 0.28, 0.35, 0.34, 0.25, 0], rise: 0.35, tilt: 0.9 }],
    bee: [{ at: 0.88, k: 1, yaw: 0, chord: [0.12, 0.3, 0.36, 0.34, 0.24, 0], rise: 0.5, tilt: 0.8 }, { at: 0.8, k: 0.62, yaw: -0.35, chord: [0.1, 0.24, 0.28, 0.26, 0.18, 0], rise: 0.35, tilt: 0.8 }],
    fly: [{ at: 0.86, k: 1, chord: [0.14, 0.36, 0.42, 0.4, 0.3, 0], rise: 0.3, tilt: 0.6 }]
  }[shape] ?? []
  sets.forEach((W, pair) => b.pair((sd, n) => {
    const root = wingRoot(b, parts, W.at, sd), L = o.span * root.L * W.k * (pair && o.hind ? o.hind : 1), raise = o.raise ?? 0.5
    // the pairs splay: the fore pair a little forward, the hind pair back, so four wings read as four
    const yaw = W.yaw ?? -0.25, r0 = root.pos, mid = add(r0, [sd * 0.5 * L, 0.3 * L * W.rise * (0.5 + raise), (yaw * 0.5 - 0.04) * L]), tip = add(r0, [sd * L * Math.cos(yaw * 0.6), 0.5 * L * W.rise * (0.5 + raise), (yaw - 0.06) * L])
    const wing = b.chain({ name: (pair ? 'hindwing' : 'forewing') + n, role: 'wing', build: 'bones', on: root.spine, at: W.at, points: [r0, mid, tip], radius: 0.02,
      limits: [{ max: 1.6, twist: 0.7 }, { max: 0.25, twist: 0.2 }] })
    const ST = [0, 0.15, 0.4, 0.7, 0.9, 1], dir = norm(sub(tip, r0)), back = perp3([0, -W.tilt, -1], dir), C = o.chord ?? 1
    const le = ST.map(s => mad(s < 0.5 ? mix(r0, mid, s * 2) : mix(mid, tip, s * 2 - 1), [0, 1, 0], 0.03 * Math.sin(Math.PI * s) * L))
    const te = ST.map((s, i) => mad(mad(le[i], back, W.chord[i] * C * L), dir, -0.05 * W.chord[i] * L * Math.sin(Math.PI * s)))
    const T = root.L
    b.part('wingsheet', { on: wing, at: le[0], o: le[0], le, te, t: ST, spar: ST.map(s => lerp(0.012, 0.003, s) * T), skin: 0.003 * T, camber: 0.02,
      thickness: 0.42, ribs: shape === 'lacewing' ? 7 : 5, crossEvery: shape === 'lacewing' ? 2 : 3, ribH: 0.002 * T, veinShade: shape === 'lacewing' ? 0.2 : 0.12, sparSlot: 'flesh', rows: 34, cols: 18, taper: 2.5,
      body: root.spine.id, bodyT: [W.at, W.at - 0.05], bodyMix: [0.7, 0, 0, 0, 0, 0] })
    b.mass({ on: root.spine, at: r0, r: [0.04 * T, 0.032 * T, 0.05 * T], blend: 0.03 * T })
    out.push({ chain: wing, job: 'fly', kind: 'insect' })
  }))
  // a fly balances on knobbed halteres where its hind wings were
  if (shape === 'fly') b.pair((sd, n) => {
    const root = wingRoot(b, parts, 0.74, sd), d = norm([sd, 0.4, -0.5]), L = 0.12 * root.L
    const h = b.chain({ name: 'haltere' + n, role: 'antenna', build: 'sweep', on: root.spine, at: 0.74, points: [root.pos, mad(root.pos, d, L)], radius: [0.006 * root.L, 0.003 * root.L], limits: [{ max: 0.6 }] })
    b.mass({ on: root.spine, at: mad(root.pos, d, -0.01 * root.L), r: 0.01 * root.L, blend: 0.006 * root.L })
    b.part('horn', { on: h, at: h.point(1), dir: d, length: 0.025 * root.L, radius: 0.012 * root.L, blunt: 1, thin: -0.5, curve: 0, sides: 8, rings: 4, collar: false, joint: h.tip })
  })
  return out
}
const perp3 = (v, axis) => { const d = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2]; return norm([v[0] - axis[0] * d, v[1] - axis[1] * d, v[2] - axis[2] * d]) }

/**
 * Moths and butterflies: two pairs of broad rounded blades, the fore triangular and the hind rounded,
 * opaque and scaled, darker at the root and burnt at the margin. o: { span, chord, raise }
 */
export function mothWings(b, parts, o) {
  const out = [], sets = [
    { at: 0.9, k: 1, chord: [0.16, 0.42, 0.62, 0.66, 0.5, 0], back: [0.1, -0.2, -1] },
    { at: 0.8, k: 0.78, chord: [0.2, 0.52, 0.72, 0.68, 0.44, 0], back: [-0.05, -0.35, -1] }
  ]
  sets.forEach((W, pair) => b.pair((sd, n) => {
    const root = wingRoot(b, parts, W.at, sd), L = o.span * root.L * W.k, raise = o.raise ?? 0.6
    const r0 = root.pos, mid = add(r0, [sd * 0.5 * L, 0.35 * L * raise, 0.05 * L * (1 - pair)]), tip = add(r0, [sd * L, 0.55 * L * raise, (0.12 - 0.3 * pair) * L])
    const wing = b.chain({ name: (pair ? 'hindwing' : 'forewing') + n, role: 'wing', build: 'bones', on: root.spine, at: W.at, points: [r0, mid, tip], radius: 0.02, limits: [{ max: 1.6, twist: 0.6 }, { max: 0.2 }] })
    const ST = [0, 0.15, 0.4, 0.7, 0.9, 1], dir = norm(sub(tip, r0)), back = perp3(W.back, dir), C = o.chord ?? 1, T = root.L
    const le = ST.map(s => s < 0.5 ? mix(r0, mid, s * 2) : mix(mid, tip, s * 2 - 1))
    const te = ST.map((s, i) => mad(le[i], back, W.chord[i] * C * L))
    te[5] = mad(le[5], back, 0.05 * L)
    b.part('wingsheet', { on: wing, at: le[0], o: le[0], le, te, t: ST, spar: ST.map(s => lerp(0.01, 0.004, s) * T), skin: 0.004 * T, camber: 0.03,
      ribs: 5, ribH: 0.0015 * T, veinShade: 0.3, slot: 'flesh', rows: 30, cols: 18, taper: 2, sag: 0.05, rim: 0 })
    out.push({ chain: wing, job: 'fly', kind: 'moth' })
  }))
  return out
}

/** The flap drive for wings of a kind. */
export function flapFor(b, kind, wings, size = 1) {
  const chains = wings.map(w => w.chain.name)
  if (kind === 'bird') b.drive('flap', { kind: 'bird', chains, fold: 1, soar: size > 1.5 ? 0.75 : 0.4 })
  else if (kind === 'bat') b.drive('flap', { kind: 'bat', chains, fold: 1, soar: 0.2 })
  else if (kind === 'pterosaur') b.drive('flap', { kind: 'bat', chains, fold: 1, soar: 0.85, takeoff: 'climb' })
  else if (kind === 'moth') b.drive('flap', { kind: 'butterfly', chains, fold: 1, soar: 0.3 })
  else b.drive('flap', { kind: 'insect', chains, fold: 1, upfold: 0, hover: 0.55, soar: 0.1, tandem: 0.25 })
}
