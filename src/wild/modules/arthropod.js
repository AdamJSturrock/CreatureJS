// A jointed arthropod for any crawling plan: a crab or spider with a vaulted carapace, a beetle or
// ant in three tagmata, or a centipede with a leg pair under every segment. Distilled from the
// shellwright: legs are rigid shell segments on bones with flared socket cuffs (the kit's 'arched'
// limb is a smooth tube, which reads as a stick), plates are faceted by flat tiles laid tangent to
// the skin, the face is a visor over a row of glossy ocelli above fangs or mandibles, and a hunter
// carries one claw far bigger than the other.
//
// Everything is in builder units with the trunk about 1 long; numbers scale with the design's
// size through ctx.allo, so a mite and a crab the size of a car are built by the same rules.

import { defineModule } from './index.js'
import { add, sub, scale, mad, norm, cross, dot, len, mix, lerp, clamp, perp, qLook } from '../../core/math.js'
import { skinHit } from '../../clades/kit/shape.js'
import { palette } from '../../skin/palette.js'
import { oklch, toHex } from '../../skin/color.js'

const TAU = Math.PI * 2

/** Which body an arthropod design calls for. */
export function layoutOf(d) {
  if (d.plan === 'segmented' || d.legs >= 10) return 'centipede'
  const hunter = d.diet === 'meat' || d.diet === 'omni' || d.limbs?.some(l => l.job === 'strike')
  if (d.plan === 'octopod') return hunter && (d.life?.defend === 'armour' || d.torso?.type === 'dome') ? 'crab' : 'spider'
  return d.torso?.type === 'dome' ? (hunter ? 'crab' : 'beetle') : (hunter ? 'ant' : 'beetle')
}

/** Which many-legged body: a hunting centipede, a grazing millipede or an armoured isopod. */
export function manyOf(d, r) {
  if (d.diet === 'meat' || d.diet === 'carrion') return 'centipede'
  if (d.diet === 'plant') return r.chance(0.7) ? 'millipede' : 'isopod'
  if (d.life?.defend === 'armour' || d.hero === 'plates' || d.domain === 'marsh') return 'isopod'
  return ['centipede', 'millipede', 'isopod'][Math.floor(r.next() * 3)]
}

/**
 * Pale schemes (bone, desert, ice) turn chitin into something like a skeleton under bright light.
 * Real pale arthropods keep darker plates and joints; darken the body roles and keep the belly.
 */
export function chitinRoles(scheme) {
  const pal = palette({ scheme, vary: 0, seed: 1 }), out = {}
  if (!pal?.lch?.dorsal || pal.lch.dorsal[0] < 0.52) return out
  for (const [role, k] of [['dorsal', 0.7], ['flank', 0.74], ['limb', 0.66], ['extremity', 0.6]]) {
    const [L, C, H] = pal.lch[role]
    out[role] = toHex(oklch(L * k, Math.max(C, 0.025), H))
  }
  return out
}

// Hinge limits from the bind pose: each joint folds the way it is already bent.
export function hinges(points, root = { max: 0.5, twist: 0.25 }) {
  const out = [root]
  for (let i = 1; i < points.length - 1; i++) {
    const a = norm(sub(points[i], points[i - 1])), c = norm(sub(points[i + 1], points[i]))
    let axis = cross(a, c), bent = len(axis)
    if (bent < 0.05) { axis = [1, 0, 0]; bent = 0 } else axis = scale(axis, 1 / bent)
    const angle = Math.atan2(bent, dot(a, c))
    out.push({ axis, min: -Math.min(angle + 0.2, 1.1), max: Math.max(0.5, Math.min(1.4, Math.PI - 0.5 - angle)) })
  }
  return out
}

/**
 * A jointed shell leg: coxa out from the body, femur rising to a knee above the back, tibia falling
 * outward, tarsus hooked to the ground. Built as bones wrapped in the 'exo' part, so every segment is a
 * rigid tube with a cuff, the joints are dark and soft, and spines run down the convex edge.
 * o: { root, out (unit, horizontal), reach, knee (height of the knee), rf (radius), spines, spine,
 *      segments (3 or 4 bones), name, order, on, at }
 */
export function shellLeg(b, o) {
  const { root, out, reach, knee, rf } = o, at = (r, y) => [root[0] + out[0] * r, y, root[2] + out[2] * r]
  const four = (o.segments ?? 4) === 4
  const r1 = 0.14 * reach, r2 = r1 + 0.36 * reach, r3 = r2 + 0.42 * reach, r4 = r3 + 0.13 * reach
  const low = Math.min(knee * 0.42, 0.06 + 0.26 * reach)
  // a sprawler's leg (o.sprawl) runs out nearly level to its knee, then drops to the ground
  const pts = four
    ? [root, at(r1, root[1] + 0.02 * reach), at(r2, knee), at(r3, low), at(r4, 0.008)]
    : [root, at(0.42 * reach, knee), at(0.78 * reach, knee * 0.35), at(reach, 0.008)]
  const leg = b.chain({ name: o.name, role: 'leg', order: o.order ?? 0, on: o.on, at: o.at ?? 0.5, points: pts, build: 'bones', limits: hinges(pts), style: { kit: 'shell-leg' } })
  b.foot(leg, { radius: 0.008 * Math.max(0.5, reach), kind: 'point' })
  const radius = four ? [1.3, 1.2, 0.95, 0.6].map(k => k * rf) : [1.25, 0.95, 0.6].map(k => k * rf)
  const sp = o.spines ?? 0
  b.part('exo', { on: leg, slot: 'flesh', radius, cuff: 0.5, keel: 0.32, flat: 0.75, theta: 0, spines: four ? [0, Math.ceil(sp / 2), sp, sp > 2 ? 2 : 0] : [Math.ceil(sp / 2), sp, 0], spine: 0.85 * (o.spine ?? 1), splay: 0.3, sides: 8, rows: 7 })
  return { chain: leg, points: pts, job: 'leg' }
}

/** Flat tiles laid tangent to a plate and sunk so only their faces show: crisp facets on any vault. */
export function facets(b, c, { from = 0.12, to = 0.88, rows = 3, cols = 3, span = 1.6, k = 1, rng, T = 0.024 }) {
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const t = lerp(from, to, rows > 1 ? i / (rows - 1) : 0.5) + (rng ? rng.range(-0.03, 0.03) : 0)
    const th = lerp(-span / 2, span / 2, cols > 1 ? j / (cols - 1) : 0.5) + (rng ? rng.range(-0.1, 0.1) : 0)
    const f = c.frame(t), r = c.radiusAt(t), h = c.heightAt(t), w = c.widthAt(t)
    const n0 = norm(add(scale(f.up, Math.cos(th) / h), scale(f.side, Math.sin(th) / w)))
    const n = norm(add(n0, scale(f.dir, rng ? rng.range(-0.08, 0.08) : 0)))
    const across = w * r * 0.62 / cols * k * 1.6, along = len(sub(c.point(Math.min(1, t + 0.5 / rows)), c.point(Math.max(0, t - 0.5 / rows)))) * 0.62 * k
    b.mass({ on: c, shape: 'box', at: mad(c.skin(t, th, 1), n, -T * 0.5), r: [across, T, along], round: T * 0.2, rot: qLook(perp(f.dir, n), n), blend: T * 0.2 })
  }
}

/**
 * A crusher chela on a field arm: deep palm with a keel, two broad curved blades set with molars, the
 * movable one on its own bone. k scales it; s is the side.
 */
export function chela(b, { on, at = 0.95, root, s, k, R, name, reachOut = 1 }) {
  const elbow = add(root, [s * 0.22 * k * reachOut, 0.06 * k, 0.08 * k])
  const wrist = add(root, [s * 0.3 * k * reachOut, -0.04 * k, 0.26 * k])
  const hand = mad(wrist, norm([-s * 0.55, -0.18, 0.8]), Math.max(0.34 * k, 2.6 * R))
  const pts = [root, elbow, wrist, hand]
  const arm = b.chain({ name, role: 'arm', order: 9, on, at, points: pts, radius: [0.34 * R, 0.42 * R, 0.55 * R, 0.85 * R], width: [1, 0.9, 0.95, 0.72], height: [1.1, 1.2, 1.25, 1.45], square: 0.3, blend: 0.3 * R, limits: hinges(pts, { max: 0.6, twist: 0.3 }) })
  const dir = norm(sub(hand, wrist)), up = perp([0, 1, 0], dir), inward = scale(norm(cross(dir, up)), s), pl = len(sub(hand, wrist))
  b.mass({ on: arm, shape: 'box', at: mix(wrist, hand, 0.6), r: [0.55 * R, 1.0 * R, pl * 0.6], round: 0.5 * R, rot: qLook(dir, up), blend: 0.35 * R })
  b.mass({ on: arm, shape: 'wedge', at: mad(mix(wrist, hand, 0.15), up, 0.95 * R), to: mad(hand, up, 1.05 * R), r: [0.22 * R, 0.2 * R, 0.16 * R, 0.14 * R], up, round: 0.04 * R, blend: 0.1 * R })
  b.mass({ on: arm, at: wrist, r: 0.42 * R, blend: 0.25 * R })
  const gape = 0.35, fl = 1.35 * pl
  const fixBase = mad(mad(hand, up, -0.45 * R), dir, -0.02 * k), fd = norm(add(add(dir, scale(up, -0.1)), scale(inward, 0.22)))
  const dBase = mad(mad(hand, up, 0.55 * R), dir, -0.03 * k), dDir = norm(add(add(scale(dir, Math.cos(gape)), scale(up, Math.sin(gape))), scale(inward, 0.22)))
  const dactyl = b.chain({ name: name.replace('claw', 'pincer'), role: 'digit', on: arm, at: 1, build: 'bones', points: [dBase, mad(dBase, dDir, fl)], limits: [{ axis: norm(cross(dir, up)), min: -0.1, max: 0.8 }], style: { open: gape } })
  const teeth = Math.round(4 + 2.5 * Math.min(1.5, k / 0.3))
  b.part('claw', { on: arm, at: fixBase, dir: fd, bend: up, length: fl, radius: 0.5 * R, flat: 0.55, keel: 0.3, curve: 0.5, thin: 0.05, blunt: 0.1, teeth, toothSize: 0.55, sides: 9, rings: 14, joint: arm.tip })
  b.part('claw', { on: arm, at: dBase, dir: dDir, bend: scale(up, -1), length: fl * 1.04, radius: 0.46 * R, flat: 0.55, keel: 0.3, curve: 0.65, thin: 0.05, blunt: 0.1, teeth, toothSize: 0.45, sides: 9, rings: 14, joint: dactyl.base })
  return { chain: arm, dactyl, tip: mad(mix(fixBase, dBase, 0.5), fd, fl * 0.55), job: 'strike' }
}

/** Glossy bead eyes in a row under a brow: a big central pair, smaller ones fanning round the sides. */
export function ocelli(b, head, { centre, face, width, n, r0, hood = 1 }) {
  const per = Math.max(1, Math.round(n / 2)), out = []
  for (let i = 0; i < per * 2; i++) {
    const s = i < per ? 1 : -1, j = i % per, a = (j + 0.5) / per
    const r = r0 * (j === 0 ? 1.15 : lerp(1, 0.7, a))
    const p = [s * lerp(0.03, width, a) + centre[0], centre[1] - 0.6 * r0 * a * a, face - 3 * r0 * a * a]
    const dir = norm([s * (0.15 + a * 1.3), 0.06, 1 - a * 0.45])
    // a shallow socket ring round a glossy dome that stands proud of it, so each eye reads as a bead
    b.carve({ on: head, at: mad(p, dir, 0.25 * r), r: [r * 1.12, r * 1.12, r * 0.6], rot: qLook(dir), region: 'socket', blend: 0.25 * r })
    out.push(b.part('eye', { on: head, at: mad(p, dir, 0.18 * r), dir, radius: r, side: s, form: 'ocellus', pupil: 'pinhole', iris: 0.3 }))
  }
  return out
}

export default defineModule({
  id: 'arthropod',
  slot: 'whole',
  tags: ['arthropod', 'chitin', 'jointed'],
  fits(d) {
    const crawl = d.plan === 'octopod' || d.plan === 'segmented' || (d.plan === 'hexapod' && ['segmented', 'dome'].includes(d.torso?.type))
    return crawl ? 1 : 0
  },
  params: {
    arch: [0.75, 1.35],
    span: [0.85, 1.25],
    bulk: [0.85, 1.25],
    facets: [0, 1],
    spines: { int: [0, 7] },
    claw: [0.6, 1.5],
    gap: [0, 1]
  },
  why(d) {
    return { crab: 'a vaulted shell slung between high arched legs, one claw far bigger than the other', spider: 'a cephalothorax and swollen abdomen on eight arched legs', beetle: 'wing cases over a domed back, six jointed legs', ant: 'three tagmata on six jointed legs, jaws first', centipede: d.diet === 'meat' || d.diet === 'carrion' ? 'a leg pair under every plate of its long back, poison claws under the head' : 'a long ringed body on many short legs' }[layoutOf(d)]
  },
  grow(b, parts, d, ctx) {
    const P = ctx.params, allo = ctx.allo ?? {}, g = ctx.g ?? (() => 1), rng = ctx.rng('arthropod'), asym = ctx.rng('arthropod/asym')
    const lay = layoutOf(d), W = P.bulk * Math.sqrt(allo.bulk ?? 1) * g('body.bulk'), many = lay === 'centipede' ? manyOf(d, ctx.rng('arthropod/many')) : null
    const legL = (d.legLength ?? 0.5) / 0.48 * P.span * g('legs.length') * (allo.limbLength ?? 1)
    const rf = 0.03 * (allo.limb ?? 1) * g('legs.thick') * (many === 'millipede' ? 0.6 : many ? 0.62 : lay === 'crab' ? 1.25 : lay === 'beetle' ? 1.1 : 1)
    const hunter = d.diet === 'meat' || d.diet === 'omni' || d.limbs?.some(l => l.job === 'strike')
    const dark = d.life?.sense === 'touch' || d.life?.sense === 'smell'
    const pairs = Math.max(3, Math.round((d.legs ?? 6) / 2))
    // the design's hero, in arthropod terms: horns grow from the visor, spines line legs and plates,
    // plates are heavier facets, glow is a row of light organs; kit ornaments are not used on this body
    const hero = d.hero, heroSize = (d.ornaments ?? []).find(o => o.kind === hero)?.size ?? 1
    if (hero === 'plates') P.facets = Math.max(P.facets, 0.75)
    if (hero === 'spines') P.spines = Math.max(P.spines, 5)

    // ---- trunk: tagmata along one spine, rump (t 0) to the front of the thorax (t 1)
    const L = { crab: [-0.42, 0.34], spider: [-0.5, 0.2], beetle: [-0.48, 0.3], ant: [-0.52, 0.28], centipede: [-0.5, 0.42] }[lay]
    const y0 = many === 'millipede' ? 0.1 + 0.02 * legL : many ? 0.07 + 0.03 * legL : (lay === 'crab' ? 0.3 : 0.26) * legL + 0.08
    const nSpine = lay === 'centipede' ? 8 : 4
    const spine = b.chain({
      name: 'spine', role: 'spine', joints: nSpine,
      points: Array.from({ length: 5 }, (_, i) => [0, y0 + (lay === 'centipede' ? 0 : 0.03 * Math.sin(Math.PI * i / 4)), lerp(L[0], L[1], i / 4)]),
      radius: (lay === 'centipede' ? [0.06, 0.07, 0.072, 0.07, 0.065] : [0.1, 0.13, 0.12, 0.11, 0.1]).map(r => r * W), width: lay === 'centipede' ? 1.7 : 1.4, height: 0.85, square: 0.25, blend: 0.04, soft: 1
    })
    const zAt = t => lerp(L[0], L[1], t)
    const tagmata = []
    if (lay === 'crab' || lay === 'beetle') {
      // one vaulted shell, wide and deep, over a soft underbody
      tagmata.push({ z0: L[0] - 0.02, z1: L[1], w: 0.42 * W, h: (lay === 'crab' ? 0.2 : 0.24) * W, y: y0 + 0.02, plate: true })
    } else if (lay === 'spider') {
      tagmata.push({ z0: -0.08, z1: L[1] + 0.06, w: 0.27 * W, h: 0.15 * W, y: y0 + 0.03, plate: true })      // cephalothorax
      tagmata.push({ z0: L[0] - 0.08, z1: -0.1, w: 0.33 * W, h: 0.3 * W, y: y0 + 0.08, plate: false })        // abdomen
    } else if (lay === 'ant') {
      tagmata.push({ z0: 0.0, z1: L[1] + 0.02, w: 0.16 * W, h: 0.15 * W, y: y0 + 0.02, plate: true })        // thorax
      tagmata.push({ z0: L[0] - 0.06, z1: -0.14, w: 0.26 * W, h: 0.23 * W, y: y0 + 0.06, plate: false })     // gaster
    } else {
      // centipede: a row of tergites, each a little wider than the gap between them
      for (let i = 0; i < pairs; i++) {
        const f = i / (pairs - 1), z = lerp(L[0] + 0.04, L[1] - 0.04, f), half = 0.5 * (L[1] - L[0]) / pairs
        // an isopod is an oval, widest in the middle; a millipede a round tube; a centipede flat and even
        const oval = many === 'isopod' ? 0.55 + 0.45 * Math.sin(Math.PI * lerp(0.08, 0.92, f)) : 1
        const w = (many === 'isopod' ? 0.2 : many === 'millipede' ? 0.1 : 0.13) * W * oval, h = (many === 'millipede' ? 0.1 : many === 'isopod' ? 0.075 : 0.05) * W
        tagmata.push({ z0: z - half * 0.95, z1: z + half * 0.95, w, h, y: y0 + 0.012, plate: true, seg: i })
      }
    }
    const masses = []
    for (const m of tagmata) {
      const c = [0, m.y, (m.z0 + m.z1) / 2], hz = (m.z1 - m.z0) / 2
      b.mass({ on: spine, at: c, r: [m.w, m.h, hz * 1.02], blend: lay === 'centipede' ? 0.01 : 0.04 })
      masses.push({ ...m, c, hz })
    }
    // waists between tagmata, so each reads as its own piece
    for (let i = 0; i < masses.length - 1; i++) {
      const a = masses[i], c = masses[i + 1], z = (a.z0 + c.z1) / 2
      if (lay === 'centipede') b.carve({ on: spine, shape: 'capsule', at: [-0.2 * W, y0 + 0.07 * W, (a.z0 + c.z1) / 2], to: [0.2 * W, y0 + 0.07 * W, (a.z0 + c.z1) / 2], r: 0.012, blend: 0.004 })
      else b.carve({ on: spine, at: [0, a.y + 0.06, z], r: [0.4 * W, 0.08, 0.035], blend: 0.03 })
    }

    // ---- carapace plates: a separate vault over the plated tagmata, crisp at the seam, faceted
    const shells = []
    masses.filter(m => m.plate && lay !== 'centipede').forEach((m, i) => {
      const lift = m.h * 0.72, pts = [[0, m.y + lift, m.z0 + 0.04], [0, m.y + lift * 1.12, (m.z0 + m.z1) / 2], [0, m.y + lift * 0.7, m.z1 + 0.02]]
      const sh = b.chain({ name: 'shell' + (i || ''), role: 'shell', on: spine, at: 0.5, joints: 1, points: pts, radius: [m.w * 0.78, m.w * 0.86, m.w * 0.42], width: [1.18, 1.2, 1.15], height: [0.32, 0.34, 0.42], square: 0.5, blend: 0.012, up: [0, 1, 0.15], limits: [{ max: 0.05 }] })
      b.mass({ on: sh, shape: 'wedge', at: sh.skin(0.04, 0, 0.9), to: sh.skin(0.97, 0, 0.9), r: [0.05 * W, 0.035, 0.02, 0.02], up: [0, 1, 0.1], round: 0.006, blend: 0.01 })
      if (P.facets > 0.15) facets(b, sh, { rows: 2 + Math.round(P.facets * 2), cols: 3, span: 1.7, rng: asym })
      shells.push(sh)
    })
    if (lay === 'centipede') masses.forEach((m, i) => {
      // tergites: thin overlapping plates, each with a keel and a lip that sits on the next
      if (many === 'isopod') {
        // side plates that roof the legs, each lapping the one behind
        b.mass({ on: spine, shape: 'box', at: [0, m.y + m.h * 0.45, m.c[2] + m.hz * 0.2], r: [m.w * 1.4, m.h * 0.35, m.hz * 1.08], round: m.h * 0.2, blend: 0.006 })
        b.mass({ on: spine, at: [0, m.y + m.h * 0.6, m.c[2] + m.hz * 0.15], r: [m.w * 1.05, m.h * 0.8, m.hz * 1.05], blend: 0.006 })
      } else b.mass({ on: spine, at: [0, m.y + m.h * (many === 'millipede' ? 0.25 : 0.55), m.c[2] + m.hz * 0.15], r: [m.w * 1.12, m.h * (many === 'millipede' ? 1.05 : 0.75), m.hz * 1.05], blend: 0.006 })
      if (many === 'centipede') b.mass({ on: spine, shape: 'wedge', at: [0, m.y + m.h * 0.9 + 0.012, m.c[2] - m.hz * 0.8], to: [0, m.y + m.h * 0.9 + 0.012, m.c[2] + m.hz * 0.9], r: [0.02, 0.012, 0.016, 0.01], round: 0.004, blend: 0.006 })
    })
    // wing cases on a beetle: two plates parted over the abdomen, veined wings showing in the gap
    if (lay === 'beetle' && shells[0]) {
      const m = masses[0], gap = 0.02 + 0.05 * P.gap
      b.pair((s, n) => {
        const pts = [[s * (gap + 0.17 * W), m.y + m.h * 0.86, m.z0 + 0.36 * (m.z1 - m.z0)], [s * (gap + 0.2 * W), m.y + m.h * 0.92, (m.z0 * 2 + m.z1) / 3 - 0.06], [s * (gap * 1.6 + 0.12 * W), m.y + m.h * 0.6, m.z0 - 0.02]]
        const cs = b.chain({ name: 'case' + n, role: 'shell', on: spine, at: 0.3, joints: 1, points: pts, radius: [0.18 * W, 0.2 * W, 0.12 * W], width: 1.15, height: 0.32, square: 0.45, blend: 0.01, up: [s * 0.35, 1, 0], limits: [{ axis: [0, 0, 1], min: s > 0 ? -0.05 : -1.2, max: s > 0 ? 1.2 : 0.05 }] })
        b.mass({ on: cs, shape: 'wedge', at: cs.skin(0.05, -s * 0.2, 0.92), to: cs.skin(0.92, -s * 0.15, 0.92), r: [0.03, 0.025, 0.014, 0.012], up: [s * 0.3, 1, 0], round: 0.005, blend: 0.01 })
        if (P.facets > 0.15) facets(b, cs, { rows: 3, cols: 2, span: 1.2, rng: asym })
        const root = [s * 0.08 * W, m.y + m.h * 0.7, m.z0 + 0.4 * (m.z1 - m.z0)]
        const lead = b.chain({ name: 'wing' + n, role: 'wing', on: spine, at: 0.4, build: 'bones', points: [root, [s * 0.26 * W, m.y + m.h * 0.72, (m.z0 + m.z1) / 2 - 0.15], [s * 0.3 * W, m.y + m.h * 0.45, m.z0 - 0.08]], limits: [{ max: 1.2, twist: 0.4 }] })
        const trail = b.chain({ name: 'vane' + n, role: 'frill', on: lead, at: 0, build: 'bones', points: [root, [s * 0.05 * W, m.y + m.h * 0.65, m.z0 - 0.06]], limits: [{ max: 0.5 }] })
        b.part('membrane', { on: lead, edges: [{ chain: lead }, { chain: trail }], veins: 5, vein: 1.4, thickness: 0.003, scallop: 0.1, billow: 0.03 })
      })
    }

    // ---- head: a short capsule under a visor, eyes in a row beneath it, fangs or mandibles below
    const front = spine.point(1), HL = (d.head?.length ?? 0.26) * 0.62 * g('head.size') * (allo.head ?? 1) ** 0.4
    const hw = lay === 'centipede' ? 0.14 * W : lay === 'ant' ? 0.15 : lay === 'spider' ? 0.17 * W : 0.2 * W
    const face = front[2] + HL * 0.9
    const head = b.chain({ name: 'head', role: 'head', on: spine, at: 1, points: [add(front, [0, 0.01, -0.02]), [0, front[1] - 0.01, face - HL * 0.2]], radius: [hw * 0.8, hw * 0.62], width: [1.35, 1.3], height: [0.8, 0.82], square: 0.35, blend: 0.03, limits: [{ max: 0.2, twist: 0.1 }, { max: 0.12 }] })
    const visorY = front[1] + hw * 0.5
    b.mass({ on: head, shape: 'wedge', at: [0, visorY + 0.01, front[2] - 0.02], to: [0, visorY - 0.01, face + 0.02], r: [hw * 0.95, hw * 0.28, hw * 0.25, hw * 0.12], up: [0, 1, 0.3], round: 0.006, blend: 0.012 })
    b.pair(s => b.mass({ on: head, shape: 'wedge', at: [s * hw * 0.2, visorY, face - HL * 0.1], to: [s * hw * 1.05, visorY - 0.02, face - HL * 0.45], r: [hw * 0.28, hw * 0.16, hw * 0.06, hw * 0.05], up: [s * 0.4, 1, 0.2], round: 0.005, blend: 0.01 }))
    // eyes: compound on a sighted insect, a row of ocelli on everything else; fewer and smaller in the dark
    const eyeSize = (dark ? 0.6 : 1) * (allo.eye ?? 1) ** 0.5
    const compound = d.head?.family === 'insect' && !dark && lay !== 'spider' && lay !== 'crab'
    if (compound) b.pair(s => {
      const c = [s * hw * 0.9, front[1] + hw * 0.18, face - HL * 0.5], dir = norm([s, 0.2, 0.35]), r = hw * 0.32 * eyeSize ** 0.5
      b.part('eye', { on: head, at: mad(c, dir, r * 0.35), dir, radius: r, side: s, form: 'compound', pupil: 'facets', iris: 1 })
    })
    else ocelli(b, head, { centre: [0, visorY - hw * 0.38, 0], face: face - 0.005, width: hw * 0.85, n: clamp(2 * (d.head?.pairs ?? 2) + 2, 4, 8), r0: hw * 0.21 * eyeSize })
    // mouthparts
    const fangK = hunter ? 1 : 0.65
    b.pair((s, n) => {
      if (lay === 'ant' || lay === 'beetle' || lay === 'centipede') {
        // mandibles that close sideways like shears
        const base = [s * hw * 0.45, front[1] - hw * 0.3, face - 0.01]
        const m = b.chain({ name: 'mandible' + n, role: 'jaw', on: head, at: 1, build: 'bones', points: [base, mad(base, [-s * 0.5, -0.15, 1], HL * 0.6 * fangK)], limits: [{ axis: [0, 1, 0], min: -0.5, max: 0.4 }] })
        b.part('mandible', { on: m, at: base, length: HL * 0.75 * fangK, radius: hw * 0.16, curve: 0.9, teeth: hunter ? 3 : 1, joint: m.base })
      } else {
        // chelicerae: stout bases under the eyes with hooked fangs
        const base = [s * hw * 0.32, front[1] - hw * 0.35, face - 0.03], tip = [s * hw * 0.28, front[1] - hw * 0.9 - 0.02 * fangK, face + 0.01]
        const ch = b.chain({ name: 'chelicera' + n, role: 'jaw', on: head, at: 1, points: [base, tip], radius: [hw * 0.18, hw * 0.13], width: 0.85, height: 1.15, square: 0.35, blend: hw * 0.08, limits: [{ axis: [1, 0, 0], min: -0.2, max: 0.5 }] })
        b.carve({ on: ch, shape: 'crease', at: ch.skin(0.4, -1.5), to: ch.skin(0.4, 1.5), r: hw * 0.04, depth: hw * 0.025 })
        b.part('claw', { on: ch, at: mix(base, tip, 0.75), dir: norm([-s * 0.25, -1, 0.35]), bend: [s * 0.5, 0, -1], length: hw * 1.05 * fangK, radius: hw * 0.11, curve: 1.2, flat: 0.75 })
      }
    })
    // antennae on insects and centipedes, palps on the rest
    if (lay !== 'crab' && lay !== 'spider') b.pair((s, n) => {
      const base = [s * hw * 0.5, visorY, face - HL * 0.15], dir = norm([s * 0.55, many === 'millipede' ? 0.1 : 0.55, 0.65]), AL = (many === 'centipede' ? 0.55 : many ? 0.24 : 0.38) * (dark ? 1.5 : 1)
      const pts = [base, mad(base, dir, AL * 0.4), mad(mad(base, dir, AL * 0.75), [s * 0.3, -0.2, 0.2], AL * 0.12), mad(mad(base, dir, AL), [s * 0.4, -0.5, 0.2], AL * 0.25)]
      b.chain({ name: 'antenna' + n, role: 'antenna', on: head, at: 1, joints: 3, points: pts, radius: [0.012, 0.009, 0.006, 0.003].map(r => r * Math.sqrt(W)), build: 'sweep', limits: [{ max: 0.5 }], style: { sides: 6 } })
    })
    else b.pair((s, n) => {
      const base = [s * hw * 0.62, front[1] - hw * 0.4, face - 0.05]
      b.chain({ name: 'palp' + n, role: 'antenna', on: head, at: 1, points: [base, add(base, [s * hw * 0.35, -hw * 0.3, hw * 0.4]), add(base, [s * hw * 0.3, -hw * 0.9, hw * 0.8])], radius: [hw * 0.13, hw * 0.1, hw * 0.14, hw * 0.08, hw * 0.05].map(r => r * Math.sqrt(W)), build: 'sweep', limits: [{ max: 0.4 }], style: { sides: 7 } })
    })

    // ---- legs
    const limbs = []
    const big = d.limbs?.some(l => l.job === 'strike') || (hunter && (lay === 'crab' || (lay === 'spider' && P.claw > 1.1)))
    const walk = lay === 'centipede' ? pairs : lay === 'spider' ? 4 : lay === 'crab' ? Math.min(4, pairs) : 3
    const yaws = lay === 'centipede' ? Array.from({ length: walk }, (_, i) => lerp(0.2, -0.32, i / (walk - 1)) + (i % 2 ? 0.14 : -0.14))
      : walk === 4 ? [0.95, 0.35, -0.25, -0.85] : [0.75, 0.05, -0.65]
    const zRoot = i => {
      if (lay === 'centipede') return masses[i].c[2]
      const m = masses[0]
      return lay === 'crab' || lay === 'beetle' ? lerp(m.z1 - 0.12, m.z0 + 0.38 * (m.z1 - m.z0), i / (walk - 1)) : lerp(m.z1 - 0.05, m.z0 + 0.06, i / (walk - 1))
    }
    const sideW = i => lay === 'centipede' ? masses[i].w * (many === 'isopod' ? 0.75 : 0.85) : masses[0].w * (lay === 'crab' || lay === 'beetle' ? 0.6 : 0.8)
    const reach = (many === 'centipede' ? 0.5 : many === 'millipede' ? 0.2 : many ? 0.3 : lay === 'spider' ? 1.15 : 0.95) * legL
    const knee = many === 'centipede' ? y0 + 0.16 * legL : many ? y0 * 0.85 : y0 + (lay === 'crab' ? 0.5 : 0.42) * P.arch * legL
    for (let i = 0; i < walk; i++) b.pair((s, n) => {
      const yaw = yaws[i] + asym.range(-0.05, 0.05), out = [s * Math.cos(yaw), 0, Math.sin(yaw)], z = zRoot(i)
      const root = [s * sideW(i), y0 - 0.02, z], rr = reach * (i === 0 || i === walk - 1 ? 1.06 : 1) * asym.range(0.96, 1.04)
      const leg = shellLeg(b, { root, out, reach: rr, knee: knee * asym.range(0.96, 1.04), rf, spines: lay === 'centipede' ? 0 : P.spines, spine: allo.ornament ?? 1, segments: lay === 'centipede' ? 3 : 4, name: 'leg' + (i + 1) + n, order: i, on: spine, at: clamp((z - L[0]) / (L[1] - L[0])) })
      // a fleshy coxa socket where the leg leaves the body
      b.mass({ on: spine, at: mix(root, leg.points[1], 0.35), r: [rf * 1.8, rf * 1.5, rf * 1.8], blend: rf * 1.2 })
      if (lay !== 'centipede' && P.spines > 0) b.part('spike', { on: leg.chain, at: mad(leg.points[2], [0, 1, 0], rf * 1.1), dir: norm(add([0, 1, 0], scale(out, 0.3))), length: rf * 2.4 * (allo.ornament ?? 1), radius: rf * 0.55, curve: 0.3, sides: 6, joint: leg.chain.joints[2] })
      limbs.push(leg)
    })
    // a hunter's front pair: one crusher, one picker; a centipede's poison claws under the head
    if (many === 'centipede') b.pair((s, n) => {
      const base = [s * hw * 0.6, front[1] - hw * 0.4, front[2] + 0.01]
      const fc = b.chain({ name: 'forcipule' + n, role: 'arm', on: head, at: 0.3, build: 'bones', points: [base, add(base, [s * hw * 0.5, -0.01, hw * 0.4])], limits: [{ max: 0.5 }] })
      b.part('claw', { on: fc, at: base, dir: norm([s * 0.6, -0.2, 0.8]), bend: [-s, 0, 0.3], length: hw * 1.1, radius: hw * 0.18, curve: 1.2, joint: fc.base })
    })
    else if (big) {
      const kBig = 0.42 * P.claw * Math.sqrt(W), side = asym.chance(0.5) ? 1 : -1, R = 0.11 * P.claw * Math.sqrt(W)
      const rootAt = s => [s * hw * 0.9, y0 - 0.03, front[2] - 0.02]
      limbs.push(chela(b, { on: spine, root: rootAt(side), s: side, k: kBig, R, name: 'claw' + (side > 0 ? '.L' : '.R') }))
      limbs.push(chela(b, { on: spine, root: rootAt(-side), s: -side, k: kBig * lerp(0.35, 0.55, rng.next()), R: R * 0.45, name: 'claw' + (side > 0 ? '.R' : '.L') }))
    }

    // ---- tail: a curled sting over the back, or short cerci
    let tail = null
    if (d.tail?.type === 'stinger' && lay !== 'centipede') {
      const z0 = L[0] - (lay === 'spider' || lay === 'ant' ? 0.12 : 0.04), TL = 0.7 * (d.tail.length ?? 1)
      const pts = [[0, y0 + 0.04, z0], [0, y0 + 0.12, z0 - TL * 0.3], [0, y0 + 0.36 * TL, z0 - TL * 0.48], [0, y0 + 0.6 * TL, z0 - TL * 0.34], [0, y0 + 0.68 * TL, z0 - TL * 0.1]]
      tail = b.chain({ name: 'tail', role: 'tail', on: spine, at: 0, joints: 5, points: pts, radius: [0.07, 0.055, 0.05, 0.045, 0.04].map(r => r * Math.sqrt(W)), square: 0.3, blend: 0.03, limits: [{ max: 0.35 }] })
      for (let i = 1; i < 6; i++) b.carve({ on: tail, shape: 'capsule', at: tail.skin(i / 6, 1.4, 1.05), to: tail.skin(i / 6, -1.4, 1.05), r: 0.008, blend: 0.003 })
      b.part('claw', { on: tail, at: tail.point(0.97), dir: norm(sub(tail.point(1), tail.point(0.9))), bend: [0, -1, 0], length: 0.14 * TL, radius: 0.03 * Math.sqrt(W), curve: 1.2 })
    } else if (many === 'centipede' || many === 'isopod') b.pair((s, n) => {
      const base = [s * 0.05 * W, y0 + 0.01, L[0] - 0.02]
      b.chain({ name: 'cercus' + n, role: 'antenna', on: spine, at: 0, joints: 2, points: [base, add(base, [s * 0.06, 0.01, -0.12]), add(base, [s * 0.1, 0.03, -0.22])], radius: [0.012, 0.008, 0.003], build: 'sweep', limits: [{ max: 0.4 }], style: { sides: 6 } })
    })

    if (hero === 'horns' && lay !== 'centipede') {
      const base = [0, visorY + 0.01, face - HL * 0.4], k = (lay === 'crab' ? 0.7 : 1) * Math.min(1.6, heroSize) * (allo.ornament ?? 1)
      b.part('horn', { on: head, at: base, dir: norm([0, 0.75, 1]), bend: [0, 1, -0.2], length: 0.32 * k * Math.sqrt(W), radius: hw * 0.32, curve: 0.9, ridge: 0.06, ridges: 7, joint: head.base })
    }
    if (hero === 'spines') masses.forEach((m, i) => { if (lay !== 'centipede' || i % 2 === 0) b.pair(s => b.part('spike', { on: spine, at: [s * m.w * 0.9, m.y + m.h * 0.35, m.c[2]], dir: norm([s, 0.5, -0.2]), length: (lay === 'centipede' ? 0.06 : 0.1) * (allo.ornament ?? 1), radius: 0.012, curve: 0.3, sides: 5 })) })
    if (hero === 'glow') masses.filter(m => !m.plate || lay === 'centipede').concat(lay === 'crab' || lay === 'beetle' ? [masses[0]] : []).forEach(m => b.pair(s => {
      for (let j = 0; j < (lay === 'centipede' ? 1 : 3); j++) b.carve({ on: spine, at: [s * m.w * 0.82, m.y - m.h * 0.15, m.c[2] + (j - 1) * m.hz * 0.5], r: Math.min(m.w, m.hz) * 0.16, region: 'glow', blend: 0.004 })
    }))

    b.focus([0, front[1], face], hw * 2.2, 2)
    b.socket('mouth', { on: head, at: [0, front[1] - hw * 0.5, face], dir: [0, -0.3, 1] })
    b.socket('eyes', { on: head, at: [0, visorY - hw * 0.35, face], dir: [0, 0, 1] })
    b.socket('saddle', { on: spine, t: 0.5, dir: [0, 1, 0] })
    b.socket('core', { on: spine, t: 0.5 })
    const strike = limbs.find(l => l.job === 'strike')
    if (strike?.tip) b.socket('strike', { on: strike.chain, at: strike.tip, dir: [0, 0, 1] })
    if (tail) b.socket('sting', { on: tail, t: 1, dir: [0, 0, 1] })
    b.info.gait = { style: 'many' }

    const body = {
      spine, L: 1, type: 'arthropod',
      girdle: (t, s) => ({ pos: [s * sideW(0), y0, zAt(t)], t, r: 0.05 }),
      hip: s => ({ pos: [s * sideW(0), y0, zAt(0.1)], t: 0.1, r: 0.05 }),
      shoulder: s => ({ pos: [s * sideW(0), y0, zAt(0.9)], t: 0.9, r: 0.05 }),
      neck: { pos: front, dir: [0, 0, 1], r: hw, t: 1 },
      tail: { pos: spine.point(0), dir: [0, 0, -1], r: 0.06, t: 0 }
    }
    const warn = d.skin?.scheme === 'warning', roles = chitinRoles(d.skin?.scheme)
    return {
      body, head, tail, limbs, end: { ground: true }, fills: ['torso', 'limb', 'foot', 'neck', 'head', 'tail'], ornaments: 'own',
      skin: { covering: 'chitin', ...(Object.keys(roles).length ? { palette: roles } : {}), pattern: warn ? (lay === 'centipede' ? 'saddle' : 'bands') : d.life?.defend === 'camouflage' ? 'speckle' : 'none', reliefs: [{ map: 'facet', repeat: 3, depth: 0.5, mask: 0 }, { map: 'chitin', repeat: 8, depth: 0.35, mask: 1 }] }
    }
  }
})
