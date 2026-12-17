// Gaits from the body plan. Nothing here knows clades: the style comes from the
// number of legs, how far the feet sit from the hips, the leg proportions and
// an optional hint in plan.info.gait.
//
// Timing follows dynamic similarity. The Froude number v^2 / (g h), with h the
// hip height, picks the gait, the relative stride length (Alexander: stride / h
// = 2.3 Fr^0.3) and the duty factor, so a mite scurries and a colossus plods.

import { clamp, lerp, smooth, sub, len } from '../core/math.js'
import { limbRig } from './ik.js'
import { Footing } from './feet.js'
import { Body } from './body.js'

// highest stride frequency, in multiples of the leg's pendulum frequency; small many-legged bodies step faster
const FMAX = 6
const fmax = a => a?.style === 'many' ? 8 : FMAX
// at full speed a stride covers between about one and seven leg lengths: walkers near one, gallopers up to
// seven or eight (cheetah, greyhound)
const STRIDE = [1, 7]
const base = name => name.replace(/\.(L|R)$/, '')

/**
 * Read the legs of a plan. Every contact is a leg (arms that touch the ground count).
 * Returns { legs, pairs, style, hip, reach, width } or null when nothing touches the ground.
 * plan.info.gait (optional): { style: 'biped' | 'cursorial' | 'sprawl' | 'many' | 'hopper' | 'knuckle', gaits: [...] }
 */
export function analyse(plan) {
  // tentacles that walk are the arms drive's to move
  const arms = plan.drives?.some(d => d.type === 'arms')
  const contacts = (plan.contacts ?? []).filter(c => !(arms && plan.chains[c.chain].role === 'tentacle'))
  if (!contacts.length) return null
  const J = plan.joints
  const legs = contacts.map((c, i) => {
    const chain = plan.chains[c.chain], joints = chain.joints.slice()
    const kind = c.kind ?? 'paw', P = joints.map(j => J[j].pos)
    const segs = []
    for (let k = 0; k < joints.length - 1; k++) segs.push(len(sub(P[k + 1], P[k])))
    const total = segs.reduce((a, b) => a + b, 0)
    // the last bone is a foot when the leg has three or more bones and it is short and not upright
    const last = segs[segs.length - 1], d = sub(P[P.length - 1], P[P.length - 2])
    const hasFoot = segs.length >= 3 && kind !== 'point' && last < total * 0.36 && Math.abs(d[1]) < last * 0.85
    const legJoints = hasFoot ? joints.slice(0, -1) : joints
    const hip = P[0], tip = P[P.length - 1]
    const sprawl = Math.abs(tip[0] - hip[0]) / Math.max(1e-6, total)
    return {
      i, chain, contact: c, kind, joints, legJoints, side: chain.side, name: base(chain.name), arm: chain.role === 'arm',
      hip, tip, sprawl, length: total, radius: c.radius ?? 0.02 * plan.size,
      foot: hasFoot ? { joint: joints[joints.length - 2], tip: joints[joints.length - 1], len: last, bind: sub(tip, P[P.length - 2]) } : null,
      // home: between the bind foot and the place that puts the ankle under the hip
      home: [tip[0], 0, hasFoot ? lerp(hip[2] + tip[2] - P[P.length - 2][2], tip[2], 0.25) : lerp(tip[2], hip[2], 0.5)]
    }
  })
  // pairs, front first
  const byName = new Map()
  for (const l of legs) (byName.get(l.name) ?? byName.set(l.name, []).get(l.name)).push(l)
  const pairs = [...byName.values()].sort((a, b) => b[0].hip[2] - a[0].hip[2])
  pairs.forEach((p, k) => p.forEach(l => { l.pair = k }))
  const P = pairs.length, hint = plan.info?.gait ?? {}
  const fore = pairs[0], hind = pairs[P - 1], mean = a => a.reduce((s, l) => s + l.length, 0) / a.length
  const sprawl = legs.reduce((s, l) => s + l.sprawl, 0) / legs.length
  let style = hint.style
  if (!style) {
    if (P === 1) style = 'biped'
    else if (P >= 3) style = 'many'
    else if (fore.some(l => l.arm)) style = 'knuckle'
    else if (sprawl > 0.5) style = 'sprawl'
    else if (mean(hind) > mean(fore) * 1.45) style = 'hopper'
    else style = 'cursorial'
  }
  for (const l of legs) {
    // how far the foot's flesh, masses and claws reach below the ground in bind: plant the tip that much higher
    l.lift = Math.max(0, -soleOf(plan, l))
    // knees forward on hind and single legs, elbows back on fore legs, up on sprawled legs
    const bend = l.sprawl > 0.5 ? [l.side * 0.3, 1, 0] : P >= 2 && l.pair === 0 && style !== 'many' ? [0, 0, -1] : [0, 0, 1]
    l.ik = limbRig(plan, l.legJoints, { bend })
    // standing hip height: the bind height, lowered when the bind leg is so straight it leaves no room to step
    const ankle = l.foot ? l.tip[1] - l.foot.bind[1] : l.tip[1]
    // a sprawled foot planted at the edge of its reach has no room left to step: bring its home in a little
    {
      const fb = l.foot ? l.foot.bind : [0, 0, 0], up = l.hip[1] - (l.foot ? l.tip[1] - fb[1] : l.tip[1]), flat = Math.sqrt(Math.max(0, (l.ik.reach * 0.95) ** 2 - up * up))
      const side = l.home[0] - fb[0] - l.hip[0], most = flat * 0.82
      if (Math.abs(side) > most) l.home[0] = l.hip[0] + fb[0] + Math.sign(side) * most
    }
    // never lower than the leg can fold to, whatever its joint limits allow
    const across = Math.hypot(l.home[0] - l.hip[0], l.home[2] - l.hip[2]), fold = l.ik.min * 1.04
    l.stand = Math.min(l.hip[1], Math.max(ankle + l.ik.reach * 0.9, ankle + Math.sqrt(Math.max(0, fold * fold - across * across))))
    // how far the hip may swing from its bind line
    const lim = plan.joints[l.joints[0]].limit
    // a leg under the body swings like a real hip, whatever the rig allows, and no further than skinned
    // flesh round a shoulder or hip can follow (about 35 degrees each way); a sprawled leg sweeps a little wider
    l.hipMax = Math.min(lim ? (lim.axis ? Math.max(Math.abs(lim.min ?? 1.3), Math.abs(lim.max ?? 1.3)) : lim.max ?? 1.3) : 1.3, l.sprawl > 0.5 ? 0.75 : 0.6)
  }
  // the longest stance the shortest-reaching leg can make, letting the hip vault a little at each end
  const room = Math.min(...legs.map(l => {
    // a sprawled foot already spends much of its reach sideways
    const ankle = l.foot ? l.tip[1] - l.foot.bind[1] : l.tip[1], up = (l.stand - ankle) * 0.94, R = l.ik.reach * 0.95
    const fb = l.foot ? l.foot.bind : [0, 0, 0], side = Math.abs(l.home[0] - fb[0] - l.hip[0]), lead = Math.abs(l.home[2] - fb[2] - l.hip[2])
    // the stance is centred on the home, so the room is twice the shorter way from it to the edge of reach
    return Math.max(R * 0.3, 1.8 * (Math.sqrt(Math.max(0, R * R - up * up - side * side)) - lead))
  }))
  const hip = legs.reduce((s, l) => s + l.hip[1], 0) / legs.length
  const reach = legs.reduce((s, l) => s + l.length, 0) / legs.length
  const width = legs.reduce((s, l) => s + Math.abs(l.home[0]), 0) / legs.length
  return { legs, pairs, style, hip, reach, width, sprawl, room, hop: hint.hop ?? (style === 'hopper' && P === 1) }
}

/**
 * The lowest point of a foot in bind pose, in metres above the ground plane the plan was finished on:
 * the leg's own flesh near its tip, masses hung there, and claws, hooves and spikes placed on it.
 */
export function soleOf(plan, l) {
  const J = plan.joints, tip = J[l.contact.joint].pos, near = l.length * 0.3 + l.radius * 3
  const chains = new Set([l.chain.id]), close = p => Math.hypot(p[0] - tip[0], p[1] - tip[1], p[2] - tip[2]) < near
  for (const c of plan.chains) if (chains.has(c.parent)) chains.add(c.id)
  let low = tip[1] - l.radius
  for (const id of chains) {
    // a chain built as bones has no flesh of its own: its look comes from parts
    const c = plan.chains[id]
    if (c.build === 'bones') continue
    c.joints.forEach((j, i) => { const p = J[j].pos; if (close(p)) low = Math.min(low, p[1] - c.radiusAt(c.jt[i]) * c.heightAt(c.jt[i])) })
  }
  for (const m of plan.masses) {
    if (!chains.has(m.chain) || !close(m.c)) continue
    // the half height of a turned ellipsoid
    const [x, y, z, w] = m.rot, r0 = 2 * (x * y + w * z), r1 = 1 - 2 * (x * x + z * z), r2 = 2 * (y * z - w * x)
    low = Math.min(low, m.c[1] - Math.hypot(r0 * m.r[0], r1 * m.r[1], r2 * m.r[2]))
  }
  for (const p of plan.parts) {
    if (!p.at || !p.dir || !(chains.has(p.chain) || l.joints.includes(p.joint)) || !close(p.at)) continue
    const d = Math.hypot(...p.dir) || 1, len = (p.length ?? 0) * (plan.unit ?? 1)
    low = Math.min(low, p.at[1] + p.dir[1] / d * len, p.at[1] - (p.radius ?? 0) * (plan.unit ?? 1) * 0.5)
  }
  return low
}

/** The lowest vertex of a built body near a foot's tip, in bind pose. */
export function soleOfMesh(mesh, plan, l) {
  // only flesh and parts that move with this leg's lower bones, near its tip
  const P = mesh.position, tip = plan.joints[l.contact.joint].pos, r = Math.max(l.radius * 3, l.length * 0.25)
  const own = new Set(l.joints.slice(-3)), ids = new Set([l.chain.id])
  for (const c of plan.chains) if (ids.has(c.parent)) { ids.add(c.id); for (const j of c.joints) own.add(j) }
  let low = Infinity
  for (let v = 0; v < mesh.count; v++) {
    if (!own.has(mesh.skinIndex[v * 4])) continue
    const x = P[v * 3] - tip[0], z = P[v * 3 + 2] - tip[2]
    if (x * x + z * z < r * r && Math.abs(P[v * 3 + 1] - tip[1]) < l.length * 0.4) low = Math.min(low, P[v * 3 + 1])
  }
  return low === Infinity ? tip[1] - l.radius : low
}

/** The fastest Froude number a body of this size can use on land. Big animals cannot gallop. */
export const maxFroude = size => size <= 6 ? Infinity : Math.max(0.12, 5 * (6 / size) ** 1.15)

/**
 * Speeds for this body in m/s: walk, trot, run; accel in m/s^2; turn in rad/s.
 * @param {object} plan @param {number} gravity m/s^2
 */
export function gears(plan, gravity = 9.81) {
  const a = analyse(plan)
  const h = a ? Math.max(a.hip, a.reach * 0.5) : Math.max(0.01, plan.size * 0.35)
  const f0 = Math.sqrt(gravity / h) / (2 * Math.PI), kg = massOf(plan)
  // top speed: the hump in body mass (sprawlers a little slower), held to what the legs can do at their
  // fastest cadence and lowest duty factor, and for giants to a Froude number their bones can take
  // sprawling lizards and crocodiles run at well under half the speed of a mammal of their mass
  const hump = topSpeed(kg, gravity) * (a?.style === 'sprawl' ? 0.42 : 1)
  const leg = a ? a.legs.reduce((s, l) => s + l.length, 0) / a.legs.length : h
  const legs = a ? Math.min(a.room * 1.25 * f0 * fmax(a) / 0.18, STRIDE[1] * leg * f0 * fmax(a)) : Infinity
  const run = Math.min(hump, legs, Math.sqrt(maxFroude(plan.size) * gravity * h))
  const walk = Math.min(Math.sqrt(0.22 * gravity * h), run * 0.45), trot = clamp(Math.sqrt(gravity * h), walk * 1.4, run * 0.7)
  return {
    walk, trot, run, mass: kg,
    accel: gravity * clamp(0.6 * (plan.size / 1.5) ** -0.3, 0.05, 1.2), turn: clamp(f0 * 5, 0.15, 9)
  }
}

const MASS = new WeakMap()
/** Body mass in kilograms, from the flesh of the plan at the density of water. */
export function massOf(plan) {
  if (MASS.has(plan)) return MASS.get(plan)
  let v = 0
  for (const c of plan.chains) {
    if (c.build === 'bones' || ['wing', 'fin', 'frill', 'lid'].includes(c.role)) continue
    const n = 8
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, p0 = c.point(t0), p1 = c.point(t1), tm = (t0 + t1) / 2, r = c.radiusAt(tm)
      v += Math.PI * r * r * c.widthAt(tm) * c.heightAt(tm) * Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
    }
  }
  for (const m of plan.masses) v += 4 / 3 * Math.PI * m.r[0] * m.r[1] * m.r[2] * 0.6
  const kg = Math.max(1e-6, v * 1000)
  MASS.set(plan, kg)
  return kg
}

/**
 * Fastest running speed in m/s for a body mass in kg. Speed rises with size, peaks near 100 kg, then falls
 * as big bodies run out of time to accelerate (Hirt and others, Nature Ecology and Evolution 2017).
 */
export function topSpeed(kg, gravity = 9.81) {
  const kmh = 25.5 * kg ** 0.26 * (1 - Math.exp(-22 * kg ** -0.6))
  return kmh / 3.6 * Math.sqrt(gravity / 9.81)
}

/**
 * A small search for least effort: for each gait, the stride frequency that costs this body the least work
 * per metre at a typical speed for that gait, as a factor on the Froude rule. The costs follow Kuo's dynamic
 * walking: redirecting the body at each step costs about M v^2 theta^2 (theta the half angle the leg sweeps),
 * swinging the legs faster costs about f^4, and a flight phase costs the height it lifts the body.
 * Calibrated so a human-shaped walker lands on Alexander's cadence.
 */
export function tuneGaits(a, plan, gravity = 9.81) {
  const h = Math.max(a.hip, a.reach * 0.5), f0 = Math.sqrt(gravity / h) / (2 * Math.PI), M = massOf(plan)
  const R = a.reach * 0.92, steps = Math.max(2, a.legs.length) / 2, ladder = LADDER_OF(a), out = {}
  for (const name of Object.keys(ladder)) {
    const [, start, hi, lo] = ladder[name], fr = Math.max(0.05, start + 0.15), v = Math.sqrt(fr * gravity * h), duty = (hi + lo) / 2
    const base = clamp(v / Math.min(2.3 * h * fr ** 0.3, a.room / duty), f0 * 0.9, f0 * FMAX)
    let best = 1, low = Infinity
    for (let k = 0; k < 15; k++) {
      const r = 0.7 * 2 ** (k / 14), f = clamp(base * r, f0 * 0.9, f0 * FMAX), S = v * duty / f
      if (S > a.room * 1.05) continue
      const theta = Math.min(S / (2 * R), 1.2), flight = Math.max(0, (1 - 2 * duty) / (2 * f))
      const collide = 0.25 * M * v * v * theta * theta * 2 * steps * f
      const swing = 5.7e-4 * M * gravity * R * f0 * (f / f0) ** 4 * a.legs.length / 2
      const lift = M * gravity * gravity * flight * flight / 8 * 2 * f
      const cost = (collide + swing + lift) / v
      if (cost < low) { low = cost; best = f / base }
    }
    out[name] = best
  }
  return out
}
const LADDER_OF = a => Object.fromEntries((LADDERS[a.style === 'biped' && a.hop ? 'hopbiped' : a.style] ?? LADDERS.cursorial).map(g => [g[0], g]))

// Phase offsets: when each leg's stance begins, as a fraction of the stride.
// p is the pair (0 front), s the side (+1 left), P the number of pairs.
const OFFSETS = {
  walk: (p, s, P) => P === 1 ? (s > 0 ? 0 : 0.5) : ((s > 0 ? 0 : 0.5) + (P - 1 - p) / (P === 2 ? 4 : P)) % 1,
  wave: (p, s, P) => ((s > 0 ? 0 : 0.5) + (P - 1 - p) / P) % 1,
  tetrapod: (p, s, P) => ((P - 1 - p) / 3 + (s > 0 ? 0 : 1 / 3)) % 1,
  trot: (p, s) => ((p + (s > 0 ? 0 : 1)) % 2) * 0.5,
  tripod: (p, s) => ((p + (s > 0 ? 0 : 1)) % 2) * 0.5,
  run: (p, s) => s > 0 ? 0 : 0.5,
  pace: (p, s) => s > 0 ? 0 : 0.5,
  canter: (p, s, P) => p === P - 1 ? (s > 0 ? 0 : 0.3) : (s > 0 ? 0.3 : 0.6),
  gallop: (p, s, P) => p === P - 1 ? (s > 0 ? 0 : 0.1) : (s > 0 ? 0.42 : 0.52),
  bound: (p, s, P) => p === P - 1 ? (s > 0 ? 0 : 0.03) : (s > 0 ? 0.42 : 0.47),
  hop: (p, s) => s > 0 ? 0 : 0.015
}

// Gaits each style uses, slowest first, with the Froude number where each one starts and its duty factor range.
const LADDERS = {
  biped: [['walk', 0, 0.62, 0.56], ['run', 0.55, 0.4, 0.3]],
  hopbiped: [['hop', 0, 0.45, 0.3]],
  cursorial: [['walk', 0, 0.72, 0.6], ['trot', 0.42, 0.48, 0.4], ['canter', 1.9, 0.42, 0.36], ['gallop', 3, 0.36, 0.28]],
  knuckle: [['walk', 0, 0.72, 0.62], ['canter', 0.9, 0.5, 0.4], ['gallop', 2.4, 0.4, 0.32]],
  sprawl: [['walk', 0, 0.75, 0.65], ['trot', 0.3, 0.55, 0.45]],
  hopper: [['walk', 0, 0.72, 0.62], ['bound', 0.32, 0.42, 0.3]],
  many: [['wave', 0, 0.82, 0.72], ['tetrapod', 0.25, 0.68, 0.62], ['tripod', 0.7, 0.55, 0.45]]
}

/** The gait, duty factor, stride frequency and relative stride for a body at speed v. */
export function timing(a, v, gravity, current, forced) {
  const h = Math.max(a.hip, a.reach * 0.5), fr = v * v / (gravity * h), f0 = Math.sqrt(gravity / h) / (2 * Math.PI)
  const ladder = LADDERS[a.style === 'biped' && a.hop ? 'hopbiped' : a.style] ?? LADDERS.cursorial
  let k = ladder.findIndex(g => g[0] === current)
  if (forced && forced !== 'auto') {
    const f = ladder.findIndex(g => g[0] === forced)
    k = f >= 0 ? f : k
    if (f < 0 && OFFSETS[forced]) return finish(forced, 0.5, 0.4)
  } else {
    if (k < 0) k = 0
    while (k < ladder.length - 1 && fr > ladder[k + 1][1] * 1.08) k++
    while (k > 0 && fr < ladder[k][1] * 0.92) k--
  }
  const [name, start, hi, lo] = ladder[k], end = ladder[k + 1]?.[1] ?? start * 2 + 1
  const duty = lerp(hi, lo, clamp((fr - start) / Math.max(0.05, end - start)))
  return finish(name, duty)
  function finish(name, duty) {
    // stride length from Alexander, frequency bounded by the pendulum frequency of the leg
    // in bounding gaits the spine adds to the legs' reach
    const room = a.room * (/canter|gallop|bound/.test(name) ? 1.25 : 1)
    const stride = Math.min(2.3 * h * Math.max(fr, 0.02) ** 0.3, room / duty)
    // the least-effort search moves the cadence off the Froude rule, but never so far the feet run out of room
    // a stride is never shorter than about a leg length nor longer than seven
    const leg = a.legLength ?? (a.legLength = a.legs.reduce((s, l) => s + l.length, 0) / a.legs.length), top = f0 * fmax(a)
    let freq = clamp(Math.max(v / Math.max(stride, 1e-6) * (a.tune?.[name] ?? 1), v * duty / room), f0 * 0.9, top)
    freq = clamp(freq, Math.min(top, v / (STRIDE[1] * leg)), Math.max(f0 * 0.5, v / (STRIDE[0] * leg)))
    // at the top of the range a foot spends less of the stride down, as fast runners do
    duty = Math.max(0.16, Math.min(duty, room * freq / Math.max(v, 1e-6)))
    return { gait: name, duty, freq, froude: fr, f0, run: clamp((0.5 - duty) / 0.2) }
  }
}

/** Offsets for every leg in a gait. */
export function offsets(a, gait) {
  const f = OFFSETS[gait] ?? OFFSETS.walk, P = a.pairs.length
  return a.legs.map(l => f(l.pair, l.side >= 0 ? 1 : -1, P))
}

/**
 * The legged locomotion layer: gait clock, footholds and the body placed on the feet.
 * Leg IK runs later, in feet.js, after every other layer has had its say.
 */
export function createGait(m) {
  const a = analyse(m.plan)
  if (!a) return null
  a.tune = tuneGaits(a, m.plan, m.gravity)
  a.mass = massOf(m.plan)
  // with the built body at hand, measure each sole exactly: the lowest vertex round the tip in bind
  if (m.mesh) for (const l of a.legs) l.lift = Math.max(l.lift, -soleOfMesh(m.mesh, m.plan, l))
  m.legs = a
  const footing = new Footing(m, a), body = new Body(m, a, footing)
  const st = m.state, inp = m.input, n = a.legs.length
  const first = timing(a, m.gears.walk, m.gravity, null, inp.gait)
  const clock = { phase: 0, freq: first.freq, duty: first.duty, gait: 'stand', off: offsets(a, first.gait), target: offsets(a, first.gait),
    moving: false, running: false, run: 0, froude: 0, name: first.gait }
  // a jump: crouch, launch, a ballistic flight with the legs tucked, and a landing the legs absorb
  const leap = { phase: null, t: 0, vy: 0, height: 0, crouch: 0.6 * Math.sqrt(a.hip / m.gravity) + 0.05 }
  function jump(dt) {
    const T = leap.crouch, low = -0.28 * a.hip
    leap.t += dt
    if (leap.phase === 'crouch') {
      body.jumpY = low * smooth(leap.t / T)
      if (leap.t >= T) { leap.phase = 'launch'; leap.t = 0 }
    } else if (leap.phase === 'launch') {
      const L = T * 0.35, u = Math.min(1, leap.t / L)
      body.jumpY = low + (0.06 * a.hip - low) * u * u
      if (u >= 1) { leap.phase = 'air'; leap.t = 0; leap.vy = Math.sqrt(2 * m.gravity * leap.height); body.flying = true; m.emit('jump', { height: leap.height }) }
    } else if (leap.phase === 'air') {
      body.jumpY += leap.vy * dt; leap.vy -= m.gravity * dt
      if (body.jumpY <= 0 && leap.vy < 0) {
        // touch down: plant every foot under its hip and let the body take the fall in its legs
        footing.plant()
        body.vy = leap.vy * 0.6; body.y += body.jumpY; body.jumpY = 0; body.flying = false
        m.emit('land', { speed: -leap.vy }); leap.phase = null
      }
    }
  }
  return {
    name: 'gait', analysis: a, footing, body, clock,
    get feet() { return footing.feet },
    /** Jump `height` metres (default 0.6 hip heights). Returns false while already jumping or off the ground. */
    jump(height) {
      if (leap.phase || st.airborne > 0.5 || st.submerged > 0.5) return false
      leap.phase = 'crouch'; leap.t = 0; leap.height = height ?? a.hip * 0.6
      return true
    },
    get jumping() { return leap.phase },
    update(dt) {
      if (leap.phase === 'air') { jump(dt); if (leap.phase === 'air') { footing.float(dt, 0.5); body.update(dt); return } }
      if (leap.phase) jump(dt)
      if (st.airborne > 0.5 || st.submerged > 0.5) { footing.float(dt); body.update(dt); return }
      const g = m.gears, want = Math.hypot(inp.velocity?.[0] ?? 0, inp.velocity?.[2] ?? 0)
      const moving = st.speed > g.walk * 0.12 || (want > g.walk * 0.12 && st.speed > g.walk * 0.03)
      // when speeding up, step for the speed about to be reached
      const tm = timing(a, Math.max(st.speed, g.walk * 0.5, Math.min(want, st.speed + g.accel * 0.3)), m.gravity, clock.name, inp.gait)
      if (tm.gait !== clock.name) { clock.name = tm.gait; clock.target = offsets(a, tm.gait) }
      // ease duty and offsets so a change of gait flows over a few steps
      const k = 1 - Math.exp(-dt * clock.freq * 3)
      clock.duty += (tm.duty - clock.duty) * k
      clock.freq += (tm.freq - clock.freq) * (1 - Math.exp(-dt * 6))
      for (let i = 0; i < n; i++) {
        const d = ((clock.target[i] - clock.off[i]) % 1 + 1.5) % 1 - 0.5
        clock.off[i] = ((clock.off[i] + d * k) % 1 + 1) % 1
      }
      clock.froude = tm.froude; clock.run = moving ? tm.run : 0
      clock.moving = moving
      // standing feet only take settling steps, which the footing decides for itself
      clock.running = moving
      clock.gait = moving ? tm.gait : footing.feet.some(f => !f.stance) ? 'step' : 'stand'
      if (clock.running) clock.phase = (clock.phase + clock.freq * dt) % 1
      footing.update(dt, clock)
      body.update(dt)
      st.phase = clock.phase; st.gait = clock.gait; st.duty = clock.duty; st.period = 1 / clock.freq; st.froude = clock.froude
    }
  }
}
