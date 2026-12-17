// Swimming: travelling body waves, paired flippers and broad pectoral wings.
//
// plan.drives entries read here (all fields optional):
//
// { type: 'undulate',            a wave that runs from head to tail
//   plane: 'side' | 'vertical',  side for eels, sharks and snakes in water; vertical for flukes
//   from: 0.25,                  where along the body (0 head, 1 tail tip) the wave starts to grow.
//                                0 an eel, 0.5 a shark, 0.75 only the tail. Low values grow evenly
//   chains: ['spine', 'tail'],   or name the chains the wave runs along; it starts at the first
//   amplitude: 0.1,              tail tip amplitude at cruise, in body lengths (half the side to side sweep)
//   wavelength,                  in body lengths. Default from `from`: 0.7 for an eel to 1.15 for tail-only
//   strouhal: 0.3,               frequency = strouhal * speed / (2 * amplitude)
//   cruise,                      cruise speed in body lengths per second. Default from mass (gears.swim)
//   head: 0.12,                  head yaw (recoil) as a share of the tail amplitude
//   bank: 0.35 }                 how far the body banks into turns, 0..1
//
// { type: 'row',                 paired flippers: figure-eight strokes, feathered recovery, glides
//   chains: ['fore.L', ...],     default: paired fin and arm chains on the trunk. Named chains that are
//                                not paired are ignored (a tail stroke is an undulation)
//   lag: 0.5,                    hind pair behind the fore pair, in cycles (also read as `phase`)
//   level: 0.15,                 the stroke centres this far below level, whatever the resting droop
//   glide: 0.5,                  most of a slow cycle spent gliding
//   heave: 0.45, sweep: 0.35, feather: 0.6,   stroke angles in radians
//   power: 0.42,                 share of the stroke spent in the downstroke
//   stride: 1.2 }                body lengths travelled per stroke at cruise
//
// { type: 'ray',                 a wave along a broad wing from front to back, larger at the tips
//   chains: [...],               default: paired fin and wing chains on the trunk
//   amplitude: 0.75,             tip angle in radians at cruise, shared out along the wing
//   wavelength: 1.4,             in wing chords at cruise; shorter (more waves) when slow
//   glide: 0.5 }                 0 always beats; higher glides in more and longer bouts at cruise
//                                In air (plan.skin.medium or the design's domain) it flies: Pennycuick's beat
//                                rate, flight speeds (gears.fly), glides that lose height, rest on the ground
//
// Bodies with feet, or that also slither or crawl on arms, only swim when state.submerged is above 0.5 (set
// here from motion.water when there is one); other bodies always swim. state.swim (0..1) says how much this layer is swimming, so leg layers
// can fold the legs away.

import { qAxis, qMul, clamp, smoothstep, cross, norm, sub, dot } from '../core/math.js'
import { bodyAxis, fitAxis, drift, claim, attitude, steer, turnBody, centreOf } from './springs.js'
import { massOf } from './gait.js'
import { flight } from './fly.js'

/** Fastest swimming speed in m/s for a body mass in kg: the swimming hump of Hirt and others (Nature Ecology and Evolution 2017). */
export function topSwim(kg) {
  const kmh = 11.2 * kg ** 0.36 * (1 - Math.exp(-19.5 * kg ** -0.56))
  return kmh / 3.6
}

const TAU = Math.PI * 2

/** Per-joint bind axes of a limb-like chain: lift (tip up), sweep (tip back), pitch (leading edge down). */
export function limbAxes(plan, chain) {
  const out = []
  for (let k = 0; k < chain.joints.length - 1; k++) {
    const a = plan.joints[chain.joints[k]].pos, b = plan.joints[chain.joints[k + 1]].pos
    const d = norm(sub(b, a))
    let lift = cross(d, [0, 1, 0])
    lift = Math.hypot(...lift) > 0.2 ? norm(lift) : norm(cross(d, [0, 0, chain.side || 1]))
    let sweep = cross(d, [0, 0, -1])
    sweep = Math.hypot(...sweep) > 0.2 ? norm(sweep) : [0, chain.side || 1, 0]
    const s = Math.abs(d[0]) > 0.15 ? Math.sign(d[0]) : chain.side || 1
    out.push({ j: chain.joints[k], d, lift, sweep, pitch: [d[0] * s, d[1] * s, d[2] * s] })
  }
  return out
}

/** Rotation from lift, sweep and pitch angles about a joint's bind axes. */
export function limbTurn(ax, lift, sweep, pitch) {
  let q = [0, 0, 0, 1]
  if (pitch) q = qAxis(ax.pitch, pitch)
  if (sweep) q = qMul(qAxis(ax.sweep, sweep), q)
  if (lift) q = qMul(qAxis(ax.lift, lift), q)
  return q
}

/** Paired limb chains on the trunk (not on the tail or head), or the named ones. */
export function pairedChains(plan, names, roles) {
  if (typeof names === 'string') names = [names]
  if (names) return names.map(n => plan.chains.find(c => c.name === n)).filter(c => c && c.side && c.joints.length > 1)
  const trunk = new Set(plan.chains.filter(c => c.role === 'spine' || c.role === 'bell' || c.parent < 0).map(c => c.id))
  return plan.chains.filter(c => c.side && roles.includes(c.role) && trunk.has(c.parent) && c.joints.length > 1)
}

// Map a cycle phase so the first `p` of the time covers the first half of the stroke.
const warp = (x, p) => { x -= Math.floor(x); return x < p ? x / p * 0.5 : 0.5 + (x - p) / (1 - p) * 0.5 }

export function createSwim(motion) {
  const { plan, pose, state } = motion
  const und = plan.drives.find(d => d.type === 'undulate'), rowD = plan.drives.find(d => d.type === 'row'), rayD = plan.drives.find(d => d.type === 'ray')
  if (!und && !rowD && !rayD) return null
  // a body that can also walk, slither or crawl only swims in water
  const legged = plan.contacts.length > 0 || plan.drives.some(d => d.type === 'slither' || d.type === 'arms'), size = plan.size || 1, lag = plan.allo?.lag ?? Math.pow(size / 1.5, 0.45)
  const seed = (plan.genome?.seed ?? 1) + ':swim', wob = drift(seed + ':f'), amp = drift(seed + ':a'), turnNoise = drift(seed + ':t'), bout = drift(seed + ':g')
  const centre = centreOf(plan)
  const owner = attitude(motion, 'swim').owner === 'swim'
  let weight = legged ? 0 : 1
  // speeds from mass: cruise about a third of the burst; a body that cannot walk moves at swimming speeds
  const kg = massOf(plan), top = topSwim(kg), cruiseMs = top * 0.35
  if (motion.gears) {
    motion.gears.swim = { mass: kg, cruise: cruiseMs, top }
    if (!legged) Object.assign(motion.gears, { walk: top * 0.15, trot: cruiseMs, run: top * 0.8 })
  }

  // ---- undulation
  let U = null
  if (und) {
    const ax = bodyAxis(plan), L = ax.length
    // named chains say where the wave runs: from the front of the first of them
    const named = und.chains ? plan.chains.filter(c => und.chains.includes(c.name)).map(c => c.id) : []
    const firstNamed = ax.joints.findIndex(j => named.includes(plan.joints[j].chain))
    const from = clamp(und.from ?? (firstNamed >= 0 ? Math.max(0.05, ax.s[firstNamed] / L - 0.05) : 0.25), 0, 0.9)
    const a = und.amplitude ?? (und.plane === 'vertical' ? 0.07 : 0.1)
    const cruise = und.cruise ?? clamp(cruiseMs / L, 0.1, 5)
    const lambda = und.wavelength ?? 0.7 + 0.6 * from, St = und.strouhal ?? 0.3
    const fc = St * cruise / (2 * a)
    const u = ax.s.map(s => s / L)
    // whole-body swimmers carry the wave almost evenly; tail swimmers keep it for the end
    const grow = 1 + from * 2, head = und.head ?? 0.12 + 0.2 * (1 - from)
    const env = u.map(x => x < from ? head * (1 - x / Math.max(from, 1e-3)) ** 2 : head * 0.3 + (1 - head * 0.3) * ((x - from) / (1 - from)) ** grow)
    const bind = ax.joints.map(j => plan.joints[j].pos)
    // fins near the tail tip feather with the stroke
    const tipSet = new Set(ax.joints.slice(Math.floor(ax.joints.length * 0.8)))
    const vertical = und.plane === 'vertical', ref = vertical ? [1, 0, 0] : [0, 1, 0]
    const flukes = plan.chains.filter(c => (c.role === 'fin' || c.role === 'frill') && tipSet.has(c.parentJoint)).map(c => {
      const d = norm(sub(c.point(1), c.point(0))), s = dot(d, ref)
      return Math.abs(s) > 0.3 ? { j: c.base, axis: d.map(v => v * Math.sign(s)), u: u[ax.joints.indexOf(c.parentJoint)] ?? 1 } : null
    }).filter(Boolean)
    for (const c of plan.chains) if (c.role === 'tail' && ax.joints.includes(c.tip)) claim(motion, c, { weight: 0.2, hz: 4 })
    U = { ax, L, a, cruise, lambda, fc, u, env, bind, flukes, vertical, phase: 0, A: 0, T: ax.joints.map(() => [0, 0, 0]), bank: und.bank ?? 0.35 }
  }

  // ---- rowing flippers
  let R = null
  if (rowD) {
    const chains = pairedChains(plan, rowD.chains ?? rowD.chain, ['fin', 'arm', 'leg'])
    if (chains.length) {
      const zs = chains.map(c => c.point(0)[2]), zmax = Math.max(...zs), zmin = Math.min(...zs)
      R = {
        phase: 0, glide: 0,
        limbs: chains.map(c => {
          // hydrofoils stroke about a little below level, whatever their resting droop
          const d = norm(sub(c.point(1), c.point(0))), droop = Math.asin(clamp(-d[1], -1, 1))
          return { c, axes: limbAxes(plan, c), hind: zmax - zmin > size * 0.05 && c.point(0)[2] < (zmax + zmin) / 2, centre: clamp(droop - (rowD.level ?? 0.15), -0.3, 1.3) }
        }),
        heave: rowD.heave ?? 0.45, sweep: rowD.sweep ?? 0.35, feather: rowD.feather ?? 0.6, power: rowD.power ?? 0.42,
        lag: rowD.lag ?? rowD.phase ?? 0.5, stride: rowD.stride ?? 1.2, maxGlide: clamp(rowD.glide ?? 0.5, 0, 0.8)
      }
    }
  }

  // ---- ray wings
  let W = null
  if (rayD) {
    const chains = pairedChains(plan, rayD.chains, ['fin', 'wing'])
    if (chains.length) {
      const zs = chains.map(c => c.point(0)[2]), zf = Math.max(...zs), zb = Math.min(...zs)
      const span = Math.max(...chains.map(c => Math.abs(c.point(1)[0]))) * 2 || size
      const chord = Math.max(zf - zb + span * 0.15, span * 0.3)
      W = {
        phase: 0, glide: 0, span, chord,
        wings: chains.map(c => { const n = c.joints.length - 1; let shares = 0; for (let k = 1; k <= n; k++) shares += 0.2 + 0.8 * k / n; return { c, axes: limbAxes(plan, c), x: (zf - c.point(0)[2]) / chord, shares } }),
        amp: rayD.amplitude ?? 0.75, lambda: rayD.wavelength ?? 1.4, soar: rayD.glide ?? 0.5
      }
      // a living wing in air flies: beat rate, speeds and height follow flight, not swimming
      if (/air/.test(plan.skin?.medium ?? plan.info?.design?.domain ?? '')) {
        const F = flight(plan, { kind: 'ray', span: W.span, gravity: motion.gravity || 9.81, air: plan.genome?.planet?.air ?? 1 })
        W.air = { F, alt: null, avy: 0, drop: 0, up: 1 }
        if (motion.gears) { motion.gears.fly = F; delete motion.gears.swim; if (!legged) Object.assign(motion.gears, { walk: F.stall * 1.15, trot: F.cruise * 0.85, run: F.cruise * 1.15 }) }
      }
    }
  }
  if (!U && !R && !W) return null

  // In air a living wing owns its height: the host's climb, less what gliding loses and beating wins back;
  // too slow to stay up, it settles to the ground and rests there flat until asked to move.
  function airborne(Air, dt, v) {
    if (dt <= 0) return
    const F = Air.F, g = motion.gravity || 9.81, want = motion.input.velocity ?? [0, 0, 0], h = Math.hypot(v[0], v[2])
    const floor = motion.sample(state.pos[0], state.pos[2]).height - (plan.bounds?.min?.[1] ?? 0)
    if (!Air.up) {
      if (Math.hypot(want[0], want[2]) > F.stall * 1.2 || want[1] > 0.02 * size) { Air.up = 1; Air.alt = state.pos[1]; Air.avy = 0.35 * Math.sqrt(g * size) }
      else { state.pos[1] = floor; state.vel[1] = 0; state.airborne = 0; pose.root.pos = [...state.pos]; return }
    }
    if (Air.alt === null) { Air.alt = state.pos[1]; Air.avy = v[1] }
    const tooSlow = h < F.stall && !(want[1] > 0.02 * size)
    Air.avy += ((tooSlow ? -0.5 * Math.sqrt(g * size) : want[1]) - Air.avy) * (1 - Math.exp(-dt / 0.3))
    // height lost gliding is won back by beating, except on the way down, when it is simply spent
    const descending = tooSlow || want[1] < -0.02 * size
    const rate = Math.max(h, F.stall) / 6, lose = W.glide * rate, regain = !descending && Air.drop > 0 ? (1 - W.glide) * rate * 0.6 : 0
    Air.drop = descending ? 0 : Math.max(0, Air.drop + (lose - regain) * dt)
    const vy = Air.avy - lose + regain
    Air.alt += vy * dt
    if (Air.alt <= floor && vy <= 0) { Air.alt = floor; Air.up = 0; Air.drop = 0; state.vel[1] = 0 } else state.vel[1] = vy
    state.pos[1] = Math.max(floor, Air.alt); state.airborne = Air.up
    pose.root.pos = [...state.pos]
  }

  return {
    name: 'swim',
    get weight() { return weight },
    update(dt) {
      // in water? legless swimmers always are
      if (legged) {
        if (motion.water) { const w = motion.water(state.pos[0], state.pos[2]); state.submerged = w == null ? 0 : clamp((w - state.pos[1]) / (size * 0.3)) }
        const k = dt > 0 ? 1 - Math.exp(-dt / 0.35) : 1
        weight += ((state.submerged > 0.5 ? 1 : 0) - weight) * k
      }
      state.swim = weight
      if (weight < 1e-3) return
      const t = motion.time, v = state.vel ?? [0, 0, 0], speed = Math.hypot(v[0], v[1], v[2])
      const turn = state.turn ?? 0, ahead = state.accel?.[2] ?? 0
      const att = owner ? steer(motion, dt, { bank: U ? U.bank : 0.8, lag: 0.35 * lag }) : attitude(motion)
      const B = owner ? att.q : [0, 0, 0, 1]

      if (U) {
        const { L, a, cruise, fc } = U, rel = speed / (cruise * L)
        // tail amplitude is nearly constant once under way, so speed comes from beat frequency (Bainbridge's
        // fish, and Strouhal); only creeping and hanging in the water use a smaller sweep
        const burst = clamp(ahead / (L * 2), 0, 0.6)
        const Aw = a * (0.3 + 0.7 * smoothstep(0, 0.2, rel)) * (1 + burst * 0.5) * (1 + 0.12 * amp(t * 0.4))
        U.A += (Aw - U.A) * (dt > 0 ? 1 - Math.exp(-dt * 3) : 1)
        let f = Math.max(fc * 0.28, Math.min(fc * 2.6, 0.3 * speed / (2 * Math.max(U.A, a * 0.3) * L)))
        f *= (1 + burst) * (1 + 0.07 * wob(t * 0.3))
        U.phase += TAU * f * dt
        const bend = clamp(turn / 1.5, -1, 1) * 0.2 * (1 + 0.15 * turnNoise(t * 0.5))
        const n = U.vertical ? 1 : 0
        for (let i = 0; i < U.ax.joints.length; i++) {
          const x = U.u[i], h = U.A * L * U.env[i] * Math.sin(U.phase - TAU * x / U.lambda)
          const b = U.bind[i], p = [b[0] - centre[0], b[1] - centre[1], b[2] - centre[2]]
          p[n === 1 ? 1 : 0] += h * weight
          p[0] += bend * L * ((x - 0.4) / 0.6) ** 2 * weight
          // turn about the centre by the attitude
          const q = B, tx = 2 * (q[1] * p[2] - q[2] * p[1]), ty = 2 * (q[2] * p[0] - q[0] * p[2]), tz = 2 * (q[0] * p[1] - q[1] * p[0])
          const T = U.T[i]
          T[0] = centre[0] + p[0] + q[3] * tx + q[1] * tz - q[2] * ty
          T[1] = centre[1] + p[1] + q[3] * ty + q[2] * tx - q[0] * tz
          T[2] = centre[2] + p[2] + q[3] * tz + q[0] * ty - q[1] * tx
        }
        fitAxis(pose, U.ax, U.T, B, { weight })
        // flukes and caudal fins meet the water at an angle that leads the stroke
        for (const fl of U.flukes) {
          const ang = -0.45 * U.A / a * Math.cos(U.phase - TAU * fl.u / U.lambda) * weight
          pose.turn(fl.j, qAxis(fl.axis, ang))
        }
      } else if (owner) turnBody(pose, slerpTo(B, weight), centre)

      if (R) {
        const L = U?.L ?? size, cruise = U?.cruise ?? clamp(cruiseMs / L, 0.1, 5)
        const rel = speed / (cruise * L), f = Math.max(0.12 / Math.sqrt(lag), speed / (R.stride * L)) * (1 + 0.06 * wob(t * 0.27 + 9))
        R.phase += f * dt
        // glide between strokes when slow; at cruise and above the strokes run together
        const want = clamp(R.maxGlide - 0.45 * rel, 0, R.maxGlide)
        R.glide += (want - R.glide) * (dt > 0 ? 1 - Math.exp(-dt) : 1)
        const tn = clamp(turn / 1.2, -1, 1)
        for (const limb of R.limbs) {
          const cyc = R.phase - (limb.hind ? R.lag : 0), x = cyc - Math.floor(cyc)
          // stroke over the first part of the cycle, then glide with the flipper swept back and flat
          const g = R.glide, active = g > 0.01 ? x / (1 - g) : x, gl = g > 0.01 ? smoothstep(0.85, 1, active) * smoothstep(1 / (1 - g) + 0.02, 1 / (1 - g) - 0.12, active) : 0
          const psi = warp(Math.min(active, 1), R.power) * TAU
          const outer = 1 - 0.35 * tn * limb.c.side, s = (limb.hind ? 0.8 : 1) * outer * (0.55 + 0.45 * clamp(rel + 0.3))
          const glideW = g > 0.01 && active >= 1 ? 1 : gl
          limb.axes.forEach((ax, k) => {
            const lagK = k * 0.45
            let heave = (k ? 0.16 : R.heave) * s * Math.cos(psi - lagK)
            let sweep = k ? 0 : R.sweep * s * (Math.sin(psi) * 0.75 + 0.25 * Math.sin(2 * psi))
            let pitch = k ? 0 : R.feather * s * Math.sin(psi + 0.3)
            heave = heave * (1 - glideW) + (k ? 0.04 : -0.08) * glideW + (k ? 0 : limb.centre)
            sweep = sweep * (1 - glideW) + (k ? 0 : 0.55) * glideW
            pitch = pitch * (1 - glideW) + 0.04 * glideW
            pose.turn(ax.j, slerpTo(limbTurn(ax, heave * weight, sweep * weight, pitch * weight), 1))
          })
        }
      }

      if (W) {
        const Air = W.air, cruise = Air ? Air.F.cruise / W.span : clamp(cruiseMs / W.span, 0.1, 5), rel = speed / (cruise * W.span)
        const flap = smoothstep(0, 1, rel)
        // beat, beat, then glide: bouts come more often at cruise and downhill, never when climbing
        const down = v[1] < -0.05 * speed ? 0.4 : 0, climb = clamp(v[1] / Math.max(speed, 1e-3) * 2, 0, 1)
        // in air, as for any flier, glides ease off below cruise and the wings beat steadily faster
        const window = Air ? smoothstep(0.55, 0.85, rel) * (1 - smoothstep(0.95, 1.1, rel)) : smoothstep(0.5, 1.2, rel)
        const odds = clamp(W.soar * window + down - climb, 0, 0.95)
        const gate = (bout(t * 0.11) * 0.5 + 0.5) < odds ? 1 : 0
        W.glide += (gate - W.glide) * (dt > 0 ? 1 - Math.exp(-dt / 0.7) : 1)
        const f = (Air ? Air.F.beat * (0.85 + 0.3 * flap) : (0.3 + 0.55 * flap) * 1.25 / Math.sqrt(W.span)) * (1 + 0.06 * wob(t * 0.3 + 5))
        W.phase += TAU * f * dt * (1 - W.glide * 0.6)
        if (Air) { airborne(Air, dt, v); if (!Air.up) W.glide = 1 }
        // slow bodies send several waves back along the wing; fast ones flap it like a wing
        const lambda = W.lambda * (0.45 + 0.55 * flap), A = W.amp * (0.45 + 0.55 * flap) * (1 - W.glide * 0.8)
        const tn = clamp(turn / 1, -1, 1)
        for (const w of W.wings) {
          const ph = W.phase - TAU * w.x / lambda, n = w.axes.length
          w.axes.forEach((ax, k) => {
            const r = (k + 1) / n, share = (0.2 + 0.8 * r) / w.shares
            // more at the tips, which lag; the downstroke is the power stroke so it is quicker
            const psi = warp(ph / TAU - r * 0.08, 0.45) * TAU
            let lift = A * share * Math.cos(psi)
            // gliding: a slight dihedral, small trims, and the inner wing dipped into a turn
            const trim = W.glide * (0.05 + 0.04 * turnNoise(t * 0.6 + w.x * 3 + k)) * (k === 0 ? 1 : 0.3)
            lift += trim + (k === 0 ? -tn * w.c.side * 0.12 * W.glide : 0)
            const pitch = k === n - 1 ? 0.25 * A * Math.sin(psi) : 0
            pose.turn(ax.j, limbTurn(ax, lift * weight, 0, pitch * weight))
          })
        }
      }
    }
  }
}

const slerpTo = (q, w) => w >= 1 ? q : norm4([q[0] * w, q[1] * w, q[2] * w, 1 + (q[3] - 1) * w])
const norm4 = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l] }
