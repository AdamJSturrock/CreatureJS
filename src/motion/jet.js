// Jet propulsion (bells and mantles) and buoyant drifting.
//
// plan.drives entries read here (all fields optional):
//
// { type: 'jet',
//   chain: 'bell',          the chain that squeezes (also read as `bell` or `chamber`).
//                           Default: the first 'bell' chain, else the root chain
//   skirt: ['rib0', ...],   chains that close and flare with it. Default: frills, tentacles, arms and fins on it
//   trail: ['arm0', ...],   chains that stream behind while it jets
//   lead: [0, 1, 0],        body direction that leads when jetting. Default: away from the tentacles
//   squeeze: 0.28,          how much the bell narrows at the margin
//   stretch: 0.12,          how much it lengthens as it narrows, in bell lengths
//   power: 0.22,            share of the pulse spent snapping shut; the rest drifts open
//   stroke: 0.7 }           body lengths travelled per pulse at speed
//
// { type: 'drift',          buoyant bob and sway, for bodies that float: a bell, a jet or a swimmer.
//   bob: 0.03,              vertical bob, in body lengths. A drifting body with nothing to float on glides
//   sway: 0.07 }            roll and pitch sway, radians      instead (see fly.js)
//
// Skirts, frills and tentacles on the bell close with the squeeze and flare on the refill a moment late;
// the surge of each pulse moves the body, so the springs layer trails them behind. Bodies that also walk (on
// feet or arms) jet only when submerged and moving fast; state.jet (0..1) tells the arms layer to let go.

import { qAxis, qFromTo, qSlerp, qRotate, qInv, cross, norm, sub, dot, clamp, smoothstep, lerp } from '../core/math.js'
import { drift as noise, claim, attitude, turnBody, centreOf } from './springs.js'
import { massOf } from './gait.js'
import { topSwim } from './swim.js'

const TAU = Math.PI * 2

export function createJet(motion) {
  const { plan, pose, state } = motion
  const jd = plan.drives.find(d => d.type === 'jet'), dd = plan.drives.find(d => d.type === 'drift')
  if (!jd && !dd) return null
  const size = plan.size || 1, seed = (plan.genome?.seed ?? 1) + ':jet', lag = plan.allo?.lag ?? Math.pow(size / 1.5, 0.45)
  const wob = noise(seed + ':f'), bobN = noise(seed + ':b'), swayA = noise(seed + ':s'), swayB = noise(seed + ':r'), sideN = noise(seed + ':x')
  const centre = centreOf(plan), walker = plan.drives.some(d => d.type === 'arms') || plan.contacts.length > 0
  const owner = attitude(motion, 'jet').owner === 'jet'
  // only something that floats can drift: a bell, a jet or a swimmer; any other drifting body glides (fly.js)
  const buoyant = !!jd || plan.chains.some(c => c.role === 'bell') || plan.drives.some(d => ['undulate', 'row', 'ray'].includes(d.type))
  if (!jd && !buoyant) return null
  // jets are slower than fish: bells crawl along at a body length a second at most, mantles (squid,
  // octopus) manage about eight, both under the swimming hump of their mass
  if (jd && motion.gears && !motion.gears.swim) {
    const bellBody = plan.chains.some(c => c.role === 'bell'), kg = massOf(plan), top = Math.min(topSwim(kg), (bellBody ? 1 : 8) * size)
    motion.gears.swim = { mass: kg, cruise: top * 0.3, top }
    if (!walker) Object.assign(motion.gears, { walk: top * 0.12, trot: top * 0.3, run: top * (bellBody ? 0.5 : 0.8) })
  }

  let J = null
  if (jd) {
    const named = jd.chain ?? jd.bell ?? jd.chamber, byName = n => plan.chains.find(c => c.name === n)
    const bell = byName(named) ?? plan.chains.find(c => c.role === 'bell') ?? plan.chains[0]
    const kids = jd.skirt ? jd.skirt.map(byName).filter(Boolean) : plan.chains.filter(c => c.parent === bell.id)
    const base = bell.point(0), tip = bell.point(1), mid = bell.point(0.5)
    let lead = jd.lead
    if (!lead) {
      // the limbs that trail when it jets: named ones, else anything hanging from the chamber
      const hang = jd.trail ? jd.trail.map(byName).filter(Boolean) : plan.chains.filter(c => c.parent === bell.id && ['tentacle', 'frill', 'arm', 'leg'].includes(c.role))
      if (hang.length) {
        const g = [0, 0, 0]
        for (const c of hang) { const p = c.point(1); g[0] += p[0] / hang.length; g[1] += p[1] / hang.length; g[2] += p[2] / hang.length }
        lead = norm(sub(mid, g))
      } else lead = norm(sub(tip, base))
    }
    lead = norm(lead)
    // the margin is the end of the bell that trails
    const axisDir = norm(sub(tip, base)), marginAtBase = dot(axisDir, lead) > 0
    const n = bell.joints.length, bellLen = Math.hypot(...sub(tip, base))
    const joints = bell.joints.map((j, i) => ({ j, m: marginAtBase ? 1 - i / Math.max(1, n - 1) : i / Math.max(1, n - 1) }))
    // children that open and close with the bell
    const skirts = kids.filter(c => ['frill', 'tentacle', 'arm', 'fin'].includes(c.role)).map(c => {
      // the radial direction from the chain's far end: ribs that start on the axis still know which way is out
      const b = c.point(0), dir = norm(sub(c.point(Math.min(1, 0.3)), b)), off = sub(c.point(1), mid)
      const radial = sub(off, lead.map(v => v * dot(off, lead)))
      const rl = Math.hypot(...radial)
      if (rl < 1e-6) return null
      const axis = cross(dir, radial.map(v => v / rl)), al = Math.hypot(...axis)
      return al > 1e-3 ? { c, j: c.base, axis: axis.map(v => v / al), role: c.role } : null
    }).filter(Boolean)
    // named trailing chains stream behind when it jets
    for (const n of jd.trail ?? []) { const c = byName(n); if (c && !skirts.some(s => s.c === c)) claim(motion, c, { stream: 0.8, drag: 2 }) }
    for (const s of skirts) claim(motion, s.c, s.role === 'frill' ? { hz: 1.2, zeta: 0.9, drag: 1, sag: 0.05 } : { hz: 0.55, zeta: 1.1, drag: 1.5, sag: 0.08 })
    J = { bell, lead, joints, skirts, bellLen, phase: 0, align: [0, 0, 0, 1], k: 0, squeeze: jd.squeeze ?? 0.28, stretch: jd.stretch ?? 0.12, power: jd.power ?? 0.22, stroke: jd.stroke ?? 0.7 }
  }
  let weight = walker ? 0 : 1

  // contraction over the cycle: a quick squeeze, a slow refill, a short rest
  const squeezeAt = (c, p) => { c -= Math.floor(c); return c < p ? smoothstep(0, p, c) : c < 0.88 ? 1 - smoothstep(p, 0.88, c) ** 0.7 : 0 }
  // how far the body has surged, relative to steady travel, over the cycle
  const surgeAt = (c, p) => { c -= Math.floor(c); const e = p + 0.15; return c < e ? smoothstep(0, e, c) - 0.5 : 0.5 - (c - e) / (1 - e) }

  return {
    name: 'jet',
    update(dt) {
      const t = motion.time, v = state.vel ?? [0, 0, 0], speed = Math.hypot(v[0], v[1], v[2])
      if (walker) {
        if (motion.water) { const w = motion.water(state.pos[0], state.pos[2]); state.submerged = w == null ? 0 : clamp((w - state.pos[1]) / (size * 0.3)) }
        const wet = state.submerged ?? 0
        const want = wet > 0.5 ? smoothstep(0.25, 0.7, speed / size) : 0
        weight += (want - weight) * (dt > 0 ? 1 - Math.exp(-dt / 0.4) : 1)
        state.jet = weight
      }
      if (J && weight > 1e-3) {
        const f0 = 0.75 * Math.pow(size, -0.35)
        const f = clamp(f0 * 0.55 + speed / (J.stroke * size), f0 * 0.4, f0 * 2.6) * (1 + 0.08 * wob(t * 0.25))
        J.phase += f * dt
        const c = J.phase, k = squeezeAt(c, J.power) * weight, late = squeezeAt(c - 0.07, J.power) * weight
        // turn the leading end into the direction of travel (in the body's own frame)
        const lv = qRotate(qInv(pose.root.q), v), ll = Math.hypot(...lv)
        const goal = ll > 1e-4 ? qSlerp([0, 0, 0, 1], qFromTo(J.lead, lv.map(x => x / ll)), smoothstep(0.03, 0.3, speed / size) * weight) : [0, 0, 0, 1]
        J.align = qSlerp(J.align, goal, dt > 0 ? 1 - Math.exp(-dt / (0.6 * lag)) : 1)
        if (owner) turnBody(pose, J.align, centre)
        // squeeze the bell: narrower at the margin, a little longer along the lead
        for (const { j, m } of J.joints) {
          pose.s[j] *= 1 - J.squeeze * k * (0.3 + 0.7 * m)
          const o = J.lead.map(x => x * J.stretch * J.bellLen * k * (1 - m) * 0.5)
          pose.move(j, o)
        }
        // skirts close with the squeeze and flare on the refill, a moment late
        for (const s of J.skirts) {
          const amt = (s.role === 'frill' ? 0.55 : 0.07) * (0.25 - late * 1.1) * weight
          pose.turn(s.j, qAxis(s.axis, amt))
        }
        // the surge: quick forward on the squeeze, coasting back to the mean on the refill
        const reach = (speed / Math.max(f, 1e-3)) * 0.35 + size * 0.04
        const sg = surgeAt(c, J.power) * reach * weight, dir = qRotate(J.align, J.lead)
        pose.move(0, dir.map(x => x * sg))
        J.k = k
        pose.breath = Math.max(pose.breath ?? 0, k)
      }
      if (dd) {
        const calm = 1 - 0.7 * smoothstep(0.1, 0.5, speed / size), fb = 0.16 * Math.pow(size, -0.3)
        const bob = (dd.bob ?? 0.03) * size * calm * (0.65 * Math.sin(TAU * fb * t + 1.3) + 0.35 * bobN(t * fb * 0.8))
        const side = 0.02 * size * calm
        pose.move(0, [side * sideN(t * fb * 0.5), bob, side * sideN(t * fb * 0.5 + 40)])
        const sw = (dd.sway ?? 0.07) * calm
        turnBody(pose, qAxis(norm([swayA(t * fb * 0.9), 0, swayB(t * fb * 0.7)]), sw * Math.hypot(swayA(t * fb * 0.9), swayB(t * fb * 0.7))), centre)
      }
    }
  }
}
void lerp
