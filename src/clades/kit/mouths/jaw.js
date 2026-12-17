// The hinged jaw: the mouth most animals have. One lower jaw on a hinge behind the eye, lips that
// meet in a clean line and fold at the corners, gums, teeth that fit between each other, a palate,
// a tongue and a throat in the dark behind them.
//
// Built in the head's local frame (head lengths: x to the left, y up, z forward from the back of the
// skull), designed shut and modelled open by c.open about the hinge, as every jaw in the kit is.
//
// Why the pieces are shaped as they are:
//   - The jaw chain is thin at the hinge, so the skin weights it shares with the skull stay round the
//     hinge and the corner. Further forward each lip belongs wholly to its own jaw and they part cleanly.
//   - A thin slit is cut between the lips from the snout back to the corner, so the corner sits where
//     the diet puts it (far back on a hunter, well forward on a grazer) and not where the flesh happens
//     to melt together.
//   - The lower jaw closes a little inside the upper lip, which overhangs it: upper lip over lower.

import { add, sub, scale, mad, norm, cross, mix, clamp, lerp, qAxis, qLook, qRotate } from '../../../core/math.js'

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

const PI = Math.PI

/**
 * How diet shapes a jaw (numbers in head lengths and radians).
 *   lift    hinge height above the line where the teeth meet: level on hunters, high on grazers
 *   corner  share of the jaw, from the snout back, the lips open along
 *   gape    widest opening, radians
 *   lip     how full the lips are (0 tight .. 1 mobile and fleshy)
 *   cheek   jaw muscle in the cheek (masseter, grinding) and in the temple (temporalis, biting)
 *   chew    side to side swing of the jaw while chewing, radians
 */
export const DIET_JAW = {
  meat: { lift: 0.0, corner: 0.84, gape: 0.88, lip: 0.15, cheek: 0.6, temple: 1.2, chew: 0.0 },
  omni: { lift: 0.045, corner: 0.66, gape: 0.78, lip: 0.55, cheek: 0.9, temple: 0.8, chew: 0.04 },
  plant: { lift: 0.1, corner: 0.42, gape: 0.5, lip: 1, cheek: 1.3, temple: 0.4, chew: 0.1 },
  insect: { lift: 0.02, corner: 0.7, gape: 0.7, lip: 0.2, cheek: 0.5, temple: 0.6, chew: 0.0 },
  filter: { lift: 0.0, corner: 0.92, gape: 0.8, lip: 0.3, cheek: 0.4, temple: 0.3, chew: 0.0 }
}

/**
 * Teeth by diet. count per side of one jaw; lengths in head lengths.
 *   front   incisors: 'nip' small, 'chisel' two long gnawing blades, 'pad' none (a horny pad)
 *   canine  length of the canine (0 none), gap: a toothless gap (diastema) behind the front teeth
 *   cheek   cheek teeth: 'shear' blades, 'blunt' cusps, 'grind' flat plates, 'needle' many fine points
 */
export const DIET_TEETH = {
  meat: { count: 7, front: 'nip', canine: 0.085, gap: 0.0, cheek: 'shear', size: 0.05 },
  omni: { count: 7, front: 'nip', canine: 0.06, gap: 0.02, cheek: 'blunt', size: 0.042 },
  plant: { count: 5, front: 'nip', canine: 0, gap: 0.16, cheek: 'grind', size: 0.04 },
  insect: { count: 11, front: 'needle', canine: 0.04, gap: 0, cheek: 'needle', size: 0.034 },
  gnaw: { count: 4, front: 'chisel', canine: 0, gap: 0.2, cheek: 'grind', size: 0.045 },
  filter: { count: 0 }
}

/**
 * Grow a hinged lower jaw with lips, gums, teeth, palate, tongue and throat.
 * c is the head context from kit/head.js ({ b, F, P, V, fr, L, W, M, H, surf, tAt, head, open, diet, temper, rng, spec }).
 * o: { teeth: false to leave them off (beaks), tongue: 'flat' | 'long' | 'none', lips: false, gape, corner }
 * Returns the jaw chain. Sets c.J (closed jaw points), c.Q / c.QV (closed local -> modelled open, builder space).
 */
export function hingedJaw(c, o = {}) {
  const { b, F, L, head } = c, open = c.open
  const D = { ...(DIET_JAW[c.diet] ?? DIET_JAW.omni), ...(o.diet ?? {}) }
  const last = F.skull[F.skull.length - 1], zEnd = last[1], tipZ = zEnd + last[2] * 0.7
  const ring = (z, th) => { const q = c.fr.local(c.surf(Math.min(z, zEnd), th, 1)); return [q[0] / c.W, q[1] / c.H] }
  const under = z => ring(z, PI)[1], over = z => ring(z, 0)[1]
  // half width (P space) of the head at height y, at z
  const half = (z, y) => {
    let prev = null
    for (let k = 0; k <= 32; k++) {
      const p = ring(z, PI - k / 32 * PI); p[0] = Math.abs(p[0])
      if (prev && p[1] >= y && prev[1] <= y) return lerp(prev[0], p[0], (y - prev[1]) / ((p[1] - prev[1]) || 1))
      prev = p
    }
    return 0.05
  }
  // The hinge sits behind the eye; the corner where the diet puts it.
  const eyeZ = F.eye?.z ?? 0.5
  const zh = clamp(Math.min(F.jaw[0][1], eyeZ - 0.16), -0.02, 0.6)
  const zc = lerp(tipZ, zh, (o.corner ?? lerp(D.corner, F.gape, 0.3)) * 0.9)
  // The lip line: a straight line from the corner to the front of the snout, a third of the way up
  // the face. The corner turns down on a menacing animal and up a little on a calm one.
  const mood = (c.temper?.tilt ?? 0.05) - 0.06
  const share = o.share ?? 0.4, zf = zEnd - 0.02
  const yf = under(zf) + share * (over(zf) - under(zf)), yc = under(zc) + (share - 0.06) * (over(zc) - under(zc)) - mood * 0.25
  const seam = z => lerp(yc, yf, (z - zc) / (zf - zc))
  // the lower jaw's top edge closes this far up inside the upper lip, so its rounding is hidden and
  // the side of the jaw meets the lip in a clean line
  const lap = 0.028
  const yh = Math.max(seam(zh) + D.lift, under(zh) + 0.05)
  // The lower jaw is the lower face: as wide as the skull at the lip line (a little inside the upper
  // lip) and as deep as the skull below it, deepest at the angle, with a chin.
  const zAngle = zh + 0.1, zMid = lerp(zc, zf, 0.35), zChin = zf - 0.02
  const sect = (z, drop) => { const t = seam(z) + lap, bot = under(z) - drop, r = (t - bot) / 2; return { y: (t + bot) / 2, r, w: half(z, seam(z)) * 1.04 / r } }
  const A = sect(zAngle, 0.03 + D.lift * 0.6), Mi = sect(zMid, 0.012), C = sect(zChin, 0.0)
  const pts = [[yh, zh], [Math.min(A.y, yh - 0.02), zAngle], [Mi.y, zMid], [C.y, zChin]]
  // The jaw's root is a flat disc at the hinge, as wide as the skull allows and never thinner than
  // flesh the mesher keeps as flesh: the skin it shares with the skull reaches out over the cheek
  // to the corner of the mouth and no further, so the cheek stretches when the mouth opens and the
  // lips in front of the corner part cleanly.
  const reach = clamp((zc - zh) * 0.5, 0.07, 0.24), r0 = 0.04
  const rad = [r0, A.r, Mi.r, C.r], wid = [reach / r0, A.w, Mi.w, C.w]
  c.J = pts.map((p, i) => [p[0], p[1], rad[i], wid[i], 1])
  // Designed shut, modelled open: a rigid turn about the hinge in builder space, so the rest pose
  // closes every point exactly where it was designed whatever stretch the head's frame has.
  const rot = swing([yh, zh], open), hb = c.P(0, yh, zh), qo = qAxis(c.fr.S ?? [1, 0, 0], open)
  c.Q = (x, y, z) => add(hb, qRotate(qo, sub(c.P(x, y, z), hb)))
  c.QV = (x, y, z) => qRotate(qo, c.V(x, y, z))
  const gape = o.gape ?? D.gape
  const jaw = b.chain({
    name: 'jaw', role: 'jaw', on: head, at: 0.15, joints: 1, points: pts.map(([y, z]) => c.Q(0, y, z)),
    radius: rad.map(r => r * c.H * L), width: wid.map(w => w * c.W / c.H), height: 1, square: o.square ?? 0.88, blend: 0.02 * L,
    style: { open, axis: [1, 0, 0], gape, chew: D.chew, corner: +clamp((zc - zh) / (zChin - zh)).toFixed(3) },
    limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: gape + 0.05 }]
  })
  b.rest(jaw.base, [-open, 0, 0])
  c.jaw = jaw
  c.lap = lap
  const tz = z => clamp((z - zh) / (zChin - zh))
  // The chin: the front of the jaw, where the two halves meet. Being real flesh at the end of the
  // jaw, it also keeps the whole jaw flesh at coarse detail instead of a thin swept tube.
  b.mass({ on: jaw, at: c.Q(0, C.y - C.r * 0.35, zChin - 0.02), r: [C.r * C.w * 0.75 * c.W * L, C.r * 0.75 * c.H * L, 0.06 * L], blend: 0.03 * L })
  // The skull below the lip line goes: the jaw takes its place. Its cut face is the palate.
  const a = c.P(0, yc, zc), e = c.P(0, seam(tipZ + 0.25), tipZ + 0.25), d = norm(sub(e, a)), up = norm(cross(d, c.fr.S)), ry = 0.2 * c.H * L
  b.carve({ on: head, shape: 'box', at: mad(mix(a, e, 0.5), up, -ry), r: [0.6 * c.W * L, ry, dist(a, e) / 2], rot: qLook(d, up), round: 0.012 * L, blend: 0.004 * L })
  const M = { b, c, D, L, head, jaw, under, half, seam, zh, yh, zc, zf, tipZ, zChin, tz, rot }
  c.mouth = M
  lips(M)
  inside(M, o)
  muscles(M)
  if (o.teeth !== false) teethRows(M, o.teeth ?? DIET_TEETH[c.diet] ?? DIET_TEETH.omni)
  if (o.tongue !== 'none') tongue(M, o.tongue ?? (c.diet === 'insect' ? 'long' : 'flat'))
  return jaw
}

const lapOf = c => c.lap ?? 0.02

/** Turn a local (x, y, z) about the hinge [y, z] by a (positive opens: the chin drops). */
export function swing(hinge, a) {
  const cs = Math.cos(a), sn = Math.sin(a)
  return (x, y, z) => { const dy = y - hinge[0], dz = z - hinge[1]; return [x, hinge[0] + dy * cs - dz * sn, hinge[1] + dy * sn + dz * cs] }
}

// Upper lip: the cut edge of the skull along the lip line, rolled a little and fuller on browsers.
// Lower lip: the rim of the jaw, which closes just inside it. The corner folds in a short crease
// back and down from where they meet. Both lips take the lip colour.
function lips({ b, c, D, L, head, jaw, half, seam, zc, zf, tz }) {
  const z0 = zf - 0.03, z1 = zc + 0.015, zm = lerp(z0, z1, 0.4), ur = lerp(0.009, 0.02, D.lip)
  b.pair(s => {
    const up = (z, k = 1) => [s * (half(z, seam(z) + ur) - ur * 0.4) * k, seam(z) + ur * 0.7, z]
    b.mass({ on: head, shape: 'capsule', at: c.P(...up(z0)), to: c.P(...up(zm)), r: [ur * 1.2 * L, ur * L], blend: ur * 0.9 * L })
    b.mass({ on: head, shape: 'capsule', at: c.P(...up(zm)), to: c.P(...up(z1)), r: [ur * L, ur * 0.55 * L], blend: ur * 0.9 * L })
    const edge = z => [s * half(z, seam(z) + 0.004) * 1.01, seam(z) + 0.004, z]
    b.carve({ on: head, shape: 'crease', at: c.P(...edge(z0)), to: c.P(...edge(z1)), r: 0.007 * L, depth: 0.0012 * L, region: 'lip' })
    // the fold behind the corner
    const cz = zc + 0.005, cy = seam(cz) - 0.006, cx = s * half(cz, seam(cz)) * 0.99
    b.carve({ on: head, shape: 'crease', at: c.P(cx, cy, cz), to: c.P(cx * 1.01, cy - 0.035, cz - 0.06), r: 0.01 * L, depth: 0.005 * L })
    // lower lip: the outer top edge of the jaw
    const lo = z => [s * half(z, seam(z)) * 0.9, seam(z) + 0.004, z]
    b.carve({ on: jaw, shape: 'crease', at: c.Q(...lo(z0 + 0.01)), to: c.Q(...lo(z1 + 0.02)), r: 0.007 * L, depth: 0.0012 * L, region: 'lip' })
  })
}

// Inside: the palate is the cut face of the skull; the floor of the mouth is a shallow trough
// between the lower teeth, and a throat opens behind the tongue where the gape ends.
function inside({ b, c, L, head, jaw, half, seam, zh, zc, zf }) {
  const za = zc - 0.02, zb = zf - 0.02, zm = (za + zb) / 2, len = (zb - za) / 2, w = Math.max(0.02, half(zm, seam(zm)) - 0.07)
  // the palate: the cut face of the skull between the upper teeth
  b.carve({ on: head, at: c.P(0, seam(zm) - 0.006, zm), r: [w * c.W * L, 0.014 * c.H * L, len * c.M * L], rot: qLook(c.V(0, 0, 1), c.V(0, 1, 0)), region: 'mouth', blend: 0.004 * L })
  // the floor: a shallow trough between the lower teeth
  b.carve({ on: jaw, at: c.Q(0, seam(zm) + lapOf(c) + 0.004, zm), r: [w * c.W * L, 0.03 * c.H * L, len * c.M * L], rot: qLook(c.QV(0, 0, 1), c.QV(0, 1, 0)), region: 'mouth', blend: 0.006 * L })
  // the throat: a dark pocket at the back of the mouth, kept inside the head
  const zt = Math.max(zh + 0.05, zc - 0.05)
  b.carve({ on: head, all: true, at: c.Q(0, seam(zt) - 0.005, zt), r: [Math.min(0.05, half(zt, seam(zt)) * 0.45) * c.W * L, 0.028 * c.H * L, 0.06 * L], region: 'mouth', blend: 0.008 * L })
}

// Jaw muscles: the masseter fills the cheek between the arch and the angle of the jaw (big on
// grinders), the angle of the jaw breaks the line from chin to throat.
function muscles({ b, c, D, L, jaw, zh, yh }) {
  const J = c.J, m = (c.F.masseter ?? 1) * D.cheek, a = J[1], hw = a[2] * a[3]
  b.pair(s => {
    // the angle of the jaw: a broad rounded plate under the ear, so the jaw turns up into the
    // hinge as bone does, not as a bent tube
    b.mass({ on: jaw, at: c.Q(s * hw * 0.55, lerp(a[0], yh, 0.35) - a[2] * 0.2, lerp(zh, a[1], 0.7)), r: [hw * 0.5 * c.W * L, (yh - a[0] + a[2]) * 0.62 * c.H * L, 0.09 * L], blend: 0.04 * L })
    if (m > 0) b.mass({ on: jaw, at: c.Q(s * hw * 0.8, lerp(a[0], yh, 0.5), lerp(zh, a[1], 0.6) + 0.06), r: [0.04 * L, 0.075 * m * L, 0.085 * m * L], rot: qAxis([1, 0, 0], -0.5), blend: 0.04 * L })
  })
}

// Two rows per side that fit between each other: the lower teeth stand in the gaps of the upper row
// and inside it, so the upper teeth close over them and the jaws never bite through their own teeth.
function teethRows({ b, c, L, head, jaw, half, seam, zh, zc, zf, tz }, T) {
  if (!T.count) return
  // cheek teeth may run back past a short mouth's corner, hidden under the cheek as a grazer's are
  const z0 = zf - 0.03, z1 = Math.max(T.cheek === 'grind' ? zh + 0.12 : Math.min(zc + 0.04, z0 - 0.12), zh + 0.1), S = T.size
  if (z0 - z1 < 0.06) return
  // as many teeth as the row has room for: each upper tooth has a lower one in the gap behind it
  const room = 1 + Math.floor((z0 - z1 - (T.gap ?? 0)) / (S * 1.3))
  const n = Math.max(2, Math.min(T.count + (c.rng ? c.rng.int(-1, 1) : 0), room)), gum = { width: 0.6, height: 0.3, region: 'gum' }
  const kind = (i, f) => i === 0 ? T.front : T.canine && i === 1 ? 'canine' : T.cheek
  const shape = {
    nip: { len: 0.85, rad: 0.3, curve: 0.15, flat: 0.8 },
    chisel: { len: 1.6, rad: 0.42, curve: 0.25, flat: 0.45, blunt: 0.9 },
    canine: { len: 1, rad: 0.3, curve: 0.4, flat: 0.75 },
    shear: { len: 1, rad: 0.34, curve: 0.25, flat: 0.45 },
    blunt: { len: 0.7, rad: 0.4, curve: 0.05, flat: 0.8, blunt: 0.7 },
    grind: { len: 0.5, rad: 0.46, curve: 0, flat: 1, blunt: 1 },
    needle: { len: 1.2, rad: 0.26, curve: 0.3, flat: 0.9 }
  }
  // upper row positions, from the snout back; a gap (diastema) pushes the cheek teeth back
  const zs = Array.from({ length: n }, (_, i) => T.gap ? (i ? lerp(z0 - T.gap - 0.03, z1, (i - 1) / Math.max(1, n - 2)) : z0) : lerp(z0, z1, i / Math.max(1, n - 1)))
  b.pair(s => {
    for (let i = 0; i < n; i++) {
      const z = zs[i], k = shape[kind(i)], f = i / Math.max(1, n - 1)
      const len = (kind(i) === 'canine' ? T.canine : S * k.len) * (1 - f * 0.25)
      const y = seam(z) + 0.004, x = s * half(z, y) * (kind(i) === 'chisel' ? 0.28 : kind(i) === 'canine' ? 0.72 : 0.78)
      b.part('tooth', { on: head, at: c.P(x, y, z), dir: c.V(s * 0.06, -1, 0.1), length: len * L, radius: Math.min(S * k.rad, len * 0.5) * L,
        curve: k.curve, flat: k.flat, blunt: k.blunt, sink: 0.3, bend: c.V(0, 0, -1), collar: gum })
      if (i === n - 1) continue
      // lower tooth in the gap behind this one, inside the upper row
      const zl = T.gap && i === 0 ? z - (kind(i) === 'chisel' ? S * 1.1 : 0.03) : (z + zs[i + 1]) / 2, kl = shape[kind(i) === 'chisel' ? 'chisel' : kind(i + 1) === 'canine' ? 'nip' : kind(i) === 'canine' ? 'canine' : kind(i + 1)]
      const w = half(zl, seam(zl)) * 0.93 * (kind(i) === 'chisel' ? 0.5 : 1)
      const ll = (kind(i) === 'canine' ? T.canine * 0.75 : S * kl.len) * (1 - f * 0.3)
      b.part('tooth', { on: jaw, at: c.Q(s * Math.max(w * 0.74, w - 0.05), seam(zl) + lapOf(c), zl), dir: c.QV(s * 0.05, 1, kind(i) === 'chisel' ? 0.25 : 0.08), length: ll * L, radius: Math.min(S * kl.rad, ll * 0.5) * L,
        curve: kl.curve * 0.6, flat: kl.flat, blunt: kl.blunt, sink: 0.3, bend: c.V(0, 0, -1), collar: gum })
    }
  })
}

// The tongue lies in the floor of the mouth: a flat broad one, or for an insect eater a long one
// with a sticky club at its tip, folded back on itself, that motion shoots out (style.shoot: reach
// in head lengths beyond the snout).
function tongue({ b, c, L, jaw, seam, zh, zc, zf }, kind) {
  const za = Math.max(zh + 0.08, zc - 0.04), zb = zf - 0.06
  const y = z => seam(z) + lapOf(c) - 0.01
  const a = c.Q(0, y(za), za), e = c.Q(0, y(zb), zb)
  const long = kind === 'long', r = long ? 0.03 : 0.042
  const t = b.chain({ name: 'tongue', role: 'tongue', on: jaw, at: 0.35, joints: long ? 4 : 2, points: [a, mix(a, e, 0.5), e],
    radius: [r * L, r * 0.9 * L, r * 0.6 * L], width: long ? 1.2 : 1.8, height: 0.45, blend: 0.012 * L,
    style: { shoot: long ? 1.8 : 0, sticky: long }, limits: [{ max: long ? 0.6 : 0.35 }] })
  if (long) b.mass({ on: t, at: mad(e, c.QV(0, 0.2, -1), 0.02 * L), r: [0.032 * L, 0.022 * L, 0.035 * L], blend: 0.012 * L })
  return t
}
