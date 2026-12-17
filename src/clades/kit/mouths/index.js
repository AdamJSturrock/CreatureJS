// Mouths: every way an animal takes food in, each with its own shape, its own way of feeding and
// calling, and everything inside it that its kind has in life.
//
//   import { mouth } from './mouths/index.js'
//   const jaws = mouth(c, 'single')     // c: the head context from kit/head.js
//
// Kinds: single (a hinged jaw; its teeth, lips and tongue follow c.diet), beak, baleen, trunk,
// split, petal, mandibles.
//
// Every jaw chain carries in its style, for motion:
//   open    modelled opening, radians (the rest pose closes it)
//   axis    the axis it opens about
//   gape    widest opening, radians, from shut
//   chew    side to side swing while chewing, radians (0: it bites and swallows)
//   mouth   the feeding data of its kind (FEEDING below)
//
// Skin regions written: mouth (palate, floor, throat), lip, gum (tooth collars), and the tongue's
// own role paints it.

import { mad, sub, lerp, qAxis, TAU } from '../../../core/math.js'

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
import { hingedJaw, swing, DIET_JAW, DIET_TEETH } from './jaw.js'

export { hingedJaw, DIET_JAW, DIET_TEETH }

/**
 * How each kind feeds and calls, as numbers motion can play (shares of the gape, seconds, radians).
 *   bite   { open, snap }        open: share of the gape for a bite, snap: seconds to close
 *   chew   { rate, swing, open } chews per second, side to side swing (radians), opening per chew
 *   gulp   { open, pulses }      share of the gape to swallow, swallows in a row
 *   sip    { open, rate }        barely open, laps or pumps per second
 *   call   { open, hold }        share of the gape for a call, how much of it is held
 */
export const FEEDING = {
  hunter: { bite: { open: 1, snap: 0.08 }, chew: { rate: 1.6, swing: 0, open: 0.18 }, gulp: { open: 0.5, pulses: 2 }, sip: { open: 0.12, rate: 3 }, call: { open: 0.85, hold: 0.7 } },
  grazer: { bite: { open: 0.45, snap: 0.2 }, chew: { rate: 1.3, swing: 0.1, open: 0.12 }, gulp: { open: 0.2, pulses: 1 }, sip: { open: 0.08, rate: 1.2 }, call: { open: 0.7, hold: 0.8 } },
  omnivore: { bite: { open: 0.8, snap: 0.12 }, chew: { rate: 1.8, swing: 0.04, open: 0.15 }, gulp: { open: 0.35, pulses: 1 }, sip: { open: 0.1, rate: 2.5 }, call: { open: 0.8, hold: 0.7 } },
  insect: { bite: { open: 0.6, snap: 0.06 }, chew: { rate: 3, swing: 0, open: 0.1 }, gulp: { open: 0.25, pulses: 1 }, sip: { open: 0.1, rate: 4 }, call: { open: 0.6, hold: 0.5 } },
  filter: { bite: { open: 0.5, snap: 0.3 }, chew: { rate: 0, swing: 0, open: 0 }, gulp: { open: 1, pulses: 1 }, sip: { open: 0.3, rate: 0.5 }, call: { open: 0.5, hold: 0.9 } },
  beak: { bite: { open: 0.7, snap: 0.07 }, chew: { rate: 2.5, swing: 0, open: 0.12 }, gulp: { open: 0.4, pulses: 3 }, sip: { open: 0.15, rate: 2 }, call: { open: 0.9, hold: 0.6 } },
  gnawer: { bite: { open: 0.35, snap: 0.08 }, chew: { rate: 5, swing: 0.03, open: 0.08 }, gulp: { open: 0.15, pulses: 1 }, sip: { open: 0.06, rate: 4 }, call: { open: 0.4, hold: 0.4 } },
  pincer: { bite: { open: 1, snap: 0.06 }, chew: { rate: 4, swing: 0, open: 0.5 }, gulp: { open: 0.3, pulses: 1 }, sip: { open: 0.2, rate: 3 }, call: { open: 0.7, hold: 0.4 } }
}

const DIET_FEED = { meat: 'hunter', carrion: 'hunter', plant: 'grazer', omni: 'omnivore', insect: 'insect', filter: 'filter' }

/**
 * Grow the mouth of a head. c is the head context of kit/head.js; kind one of the kinds above.
 * Returns the jaw chains (empty when the mouth has none).
 */
export function mouth(c, kind = 'single') {
  kind = kindOf(c, kind)
  if (kind === 'mandibles') return tag(mandibles(c), 'pincer')
  if (kind === 'petal') return tag(petal(c), 'hunter')
  if (kind === 'split') return tag(splitJaw(c), 'hunter')
  if (kind === 'beak') { const j = hingedJaw(c, { teeth: false, lips: false }); beak(c); return tag([j], 'beak') }
  if (kind === 'baleen') { const j = hingedJaw(c, { teeth: false, diet: DIET_JAW.filter, tongue: 'flat' }); baleen(c); return tag([j], 'filter') }
  if (kind === 'gnaw') return tag([hingedJaw(c, { teeth: DIET_TEETH.gnaw })], 'gnawer')
  const jaw = hingedJaw(c)
  if (kind === 'trunk') trunk(c)
  return tag([jaw], DIET_FEED[c.diet] ?? 'omnivore')
}

/**
 * The kind a plain jaw takes from the animal's life: filter feeders strain through baleen, small
 * plant and mixed eaters gnaw with front chisels about half the time. Other kinds stay as asked.
 */
export function kindOf(c, kind = 'single') {
  if (kind !== 'single') return kind
  if (c.diet === 'filter') return 'baleen'
  const small = (c.size ?? 2) < 0.9
  if (small && (c.diet === 'plant' || c.diet === 'omni') && c.rng && c.rng.fork('gnaw').chance(0.5)) return 'gnaw'
  return kind
}

/**
 * A mouth on any head chain, for clades and modules that sculpt their own skull. The head chain must
 * run along frame's forward axis from the back of the skull (0) to the snout (1 head length), as
 * kit/head.js headFrame() gives it.
 * spec: head (chain), frame (headFrame), diet, kind, temper (0..1 or { tilt }), rng, open (radians,
 * default 12 degrees), eye (local z of the eyes, default 0.5), gape (share of the skull the lips open
 * along, default by diet).
 * Returns { jaws, jaw, c } where c is the context the mouth was grown in.
 */
export function mouthOn(b, { head, frame: fr, diet = 'omni', kind = 'single', temper, rng, open = 12 * Math.PI / 180, eye = 0.5, gape } = {}) {
  const L = fr.L, n = 24, tz = [], skull = []
  for (let i = 0; i <= n; i++) tz.push(fr.local(head.point(i / n))[2])
  const tAt = z => { let i = 0; while (i < n - 1 && tz[i + 1] < z) i++; return Math.min(1, Math.max(0, (i + Math.min(2, Math.max(-1, (z - tz[i]) / ((tz[i + 1] - tz[i]) || 1)))) / n)) }
  for (const t of [0, 0.25, 0.5, 0.75, 1]) { const q = fr.local(head.point(t)); skull.push([q[1], q[2], head.radiusAt(t) / L, head.widthAt(t), head.heightAt(t)]) }
  const D = DIET_JAW[diet] ?? DIET_JAW.omni
  const F = { skull, jaw: [[0, Math.max(0.05, eye - 0.3)]], eye: { z: eye }, gape: gape ?? D.corner, masseter: 1 }
  const tilt = typeof temper === 'number' ? lerp(0.03, 0.13, temper) : temper?.tilt ?? 0.05
  const c = { b, F, fr, L, W: 1, M: 1, H: 1, P: fr.P, V: fr.V, head, tAt, surf: (z, th, lift = 1) => head.skin(tAt(z), th, lift), open, diet, temper: { tilt }, rng, spec: {} }
  const jaws = mouth(c, kind)
  return { jaws, jaw: jaws[0] ?? null, c }
}

function tag(jaws, feed) {
  for (const j of jaws) j.style.mouth = { feed, ...FEEDING[feed] }
  return jaws
}

function beak(c) {
  const { b, F, L, head, jaw } = c, last = F.skull[F.skull.length - 1][1]
  // Keratin bills sheath the ends of the skull and the jaw; the lower half sits inside the upper.
  const t0 = c.tAt(last * 0.55 + 0.25)
  b.part('beak', { on: head, t: t0, length: (1.08 - (last * 0.55 + 0.25)) * c.M * L, hook: c.spec.hook ?? 0.9, cere: { region: 'beak' } })
  b.part('beak', { on: jaw, t: 0.5, lower: true, length: (1.02 - lerp(c.J[0][1], c.J[c.J.length - 1][1], 0.5)) * c.M * L, hook: 0.1 })
}

// Baleen combs hang from the edge of the palate along the whole lip line, inside the lips.
function baleen(c) {
  const { b, L, head } = c, M = c.mouth, z0 = M.zf - 0.04, z1 = M.zc + 0.02
  b.pair(s => {
    const at = c.P(s * M.half(z0, M.seam(z0)) * 0.72, M.seam(z0) + 0.006, z0), to = c.P(s * M.half(z1, M.seam(z1)) * 0.72, M.seam(z1) + 0.006, z1)
    b.part('baleen', { on: head, at, row: sub(to, at), span: dist(at, to), dir: c.V(s * 0.15, -1, 0.1), count: 26, length: 0.07 * L, width: 0.9, fringe: 0.45 })
  })
}

function trunk(c) {
  const { b, F, P, L } = c, last = F.skull[F.skull.length - 1]
  const pts = [P(0, last[0], last[1] - 0.05), P(0, last[0] - 0.08, last[1] + 0.1), P(0, last[0] - 0.32, last[1] + 0.17), P(0, last[0] - 0.58, last[1] + 0.14), P(0, last[0] - 0.76, last[1] + 0.2)]
  const t = b.chain({ name: 'trunk', role: 'trunk', on: c.head, at: 1, joints: 6, points: pts, radius: [0.085 * L, 0.065 * L, 0.052 * L, 0.044 * L, 0.04 * L], width: 1.05, height: 0.9, blend: 0.06 * L,
    limits: [{ max: 0.5 }] })
  b.pair(s => b.carve({ on: t, at: mad(pts[4], c.V(s, 0, 0), 0.015 * L), r: [0.012 * L, 0.012 * L, 0.02 * L], region: 'nostril', blend: 0.005 * L }))
  return t
}

// The jaws below came over from the head kit unchanged and are next in line to be rebuilt.

function fitJaw(c) {
  const J = c.F.jaw.map(j => j.slice()), lap = c.spec.lap ?? c.F.lap ?? 0.055
  for (let i = 1; i < J.length; i++) {
    const [, z, r, , h] = J[i], palate = c.fr.local(c.surf(z, Math.PI, 1))[1]
    J[i][0] = (palate + lap - r * h) / c.H
  }
  return J
}

function hingeOf(c) {
  const J = c.J, rot = swing([J[0][0], J[0][1]], c.open)
  c.Q = (x, y, z) => c.P(...rot(x, y, z))
  c.QV = (x, y, z) => { const a = rot(x, y, z), o = rot(0, 0, 0); return c.V(a[0] - o[0], a[1] - o[1], a[2] - o[2]) }
}

function splitJaw(c) {
  const { b, L, head, open } = c, J = c.J = fitJaw(c)
  hingeOf(c)
  const T = DIET_TEETH[c.diet] ?? DIET_TEETH.omni
  const out = b.pair((s, n) => {
    const pts = J.map(([y, z], i) => c.Q(s * [0.1, 0.06, 0.022][i], y, z))
    const jaw = b.chain({ name: 'jaw' + n, role: 'jaw', on: head, at: 0.15, joints: 1, points: pts, radius: J.map(j => j[2] * L * 0.72), width: 0.85, height: J.map(j => j[4] * 1.1), blend: 0.05 * L,
      style: { open, axis: [1, 0, 0], split: s, gape: 0.8 }, limits: [{ max: 0.9 }] })
    b.rest(jaw.base, [-open, 0, 0])
    for (let i = 0; i < 6; i++) b.part('tooth', { on: jaw, t: lerp(0.94, 0.4, i / 5), theta: s * 0.7, dir: c.V(-s * 0.5, 1, 0.25), length: Math.max(0.03, T.size || 0.03) * L, radius: 0.011 * L, curve: 0.4, sink: 0.35 })
    return jaw
  })
  c.jaw = out[0]
  b.carve({ on: head, all: true, at: c.Q(0, J[0][0] + 0.02, J[0][1] + 0.12), r: [0.035 * L, 0.03 * L, 0.08 * L], region: 'mouth', blend: 0.012 * L })
  return out
}

function mandibles(c) {
  const { b, F, P, L, head, open } = c, last = F.skull[F.skull.length - 1]
  // Two hard jaws that close sideways in front of the mouth, like shears. Each is a hard part bound
  // to its own bone, which turns about the vertical to open and close them.
  return b.pair((s, n) => {
    const a = open * 1.6, base = P(s * 0.11, last[0] - 0.1, last[1] - 0.08)
    const dir = c.V(s * (Math.sin(a) * 0.9 + 0.1), -0.25, Math.cos(a)), tip = mad(base, dir, 0.3 * L)
    const m = b.chain({ name: 'mandible' + n, role: 'jaw', build: 'bones', on: head, at: 0.95, points: [base, tip],
      style: { open: a, axis: [0, s, 0], mandible: s, gape: 0.6 }, limits: [{ axis: [0, 1, 0], min: -0.7, max: 0.5 }] })
    b.rest(m.base, [0, -s * a, 0])
    b.mass({ on: head, at: base, r: [0.05 * L, 0.04 * L, 0.05 * L], blend: 0.02 * L })
    b.part('mandible', { on: head, at: base, dir, bend: c.V(-s, 0, 0), length: (c.spec.mandible ?? 0.4) * L, radius: 0.07 * L, joint: m.base, teeth: 4 })
    return m
  })
}

function petal(c) {
  const { b, F, P, L, head, open } = c, last = F.skull[F.skull.length - 1], n = c.spec.petals ?? 4
  const centre = [0, last[0] - 0.06, last[1] - 0.04], out = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.PI / n, ca = Math.cos(a), sa = Math.sin(a), r0 = 0.075, spread = open * 1.4
    const pts = [[0, 0], [0.1, 0.6], [0.15, 1]].map(([z, k]) => [centre[0] + sa * r0 * (1 - k * 0.65 + spread * k), centre[1] + ca * r0 * (1 - k * 0.65 + spread * k), centre[2] + z])
    const name = 'petal' + i + (sa > 0.2 ? '.L' : sa < -0.2 ? '.R' : '')
    const ax = c.V(-ca, sa, 0), op = Math.atan(r0 * spread / 0.15)
    const p = b.chain({ name, role: 'jaw', on: head, at: 0.95, joints: 1, points: pts.map(q => P(...q)), radius: [0.05 * L, 0.036 * L, 0.01 * L], width: 1.25, height: 0.5, blend: 0.025 * L,
      up: c.V(sa, ca, 0), style: { open: op, axis: ax, petal: i, gape: 0.7 }, limits: [{ max: 0.8 }] })
    b.rest(p.base, eulerOf(qAxis(ax, -op)))
    for (let k = 0; k < 3; k++) b.part('tooth', { on: p, t: 0.4 + k * 0.2, theta: Math.PI, dir: c.V(-sa, -ca, 0.4), length: 0.022 * L, radius: 0.007 * L, sink: 0.4, curve: 0.3 })
    out.push(p)
  }
  b.carve({ on: head, all: true, at: P(...centre), r: [0.05 * L, 0.05 * L, 0.07 * L], region: 'mouth', blend: 0.015 * L })
  return out
}

function eulerOf([x, y, z, w]) {
  const r00 = 1 - 2 * (y * y + z * z), r10 = 2 * (x * y + w * z), r20 = 2 * (x * z - w * y), r21 = 2 * (y * z + w * x), r22 = 1 - 2 * (x * x + y * y)
  return [Math.atan2(r21, r22), Math.asin(Math.max(-1, Math.min(1, -r20))), Math.atan2(r10, r00)]
}

