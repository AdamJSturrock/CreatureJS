// Flapping flight. Wings are chains of role 'wing': shoulder, elbow, wrist, fingers.
//
// plan.drives entry read here (all fields optional):
//
// { type: 'flap',
//   chains: ['wing.L', ...],   default: every paired wing chain
//   up: 0.8, down: 0.65,       shoulder elevation above and below the bind pose at full effort, radians
//   power: 0.55,               share of the beat spent in the downstroke
//   fold: 1,                   how far the wings fold at rest (0 never, 1 fully)
//   upfold: 1,                 how much the outer wing folds in on the upstroke (0 stiff insect wings)
//   hover: 0.5,                body pitch when hovering, radians (nose up)
//   canHover,                  0..1. Default from wingspan: full below 0.8 m, none above 3.3 m
//   soar: 0.5,                 0 always flaps, 1 glides and soars whenever it can
//   tandem: 0.25,              phase of the hind pair ahead of the fore pair in forward flight, cycles
//   takeoff: 'run',            'run' flies when asked to run; 'climb' only when asked to climb
//   cruise }                   cruise speed in m/s. Default from size and gravity
//
// The layer decides when the body is airborne: legless fliers always are; a body with feet takes off when
// asked to climb (input.velocity[1] > 0), or to run faster than it trots (unless takeoff is 'climb'), and
// lands when it reaches the ground. Flying because it was asked to run, it holds a cruising height and comes
// down to land when asked to walk. It writes state.airborne,
// and state.fly (0 folded .. 1 wings spread) so leg layers can tuck the legs.

import { qAxis, qMul, clamp, smoothstep, lerp } from '../core/math.js'
import { drift, attitude, steer, turnBody, centreOf } from './springs.js'
import { limbAxes, limbTurn, pairedChains } from './swim.js'

const TAU = Math.PI * 2

export function createFly(motion) {
  const { plan, pose, state, input } = motion
  const d = plan.drives.find(x => x.type === 'flap')
  if (!d) return null
  let chains = pairedChains(plan, d.chains, ['wing'])
  if (!chains.length) chains = plan.chains.filter(c => c.role === 'wing' && c.side && c.joints.length > 1)
  if (!chains.length) return null
  const size = plan.size || 1, legged = plan.contacts.length > 0, g = motion.gravity || 9.81
  const seed = (plan.genome?.seed ?? 1) + ':fly', wob = drift(seed + ':f'), amp = drift(seed + ':a'), bout = drift(seed + ':g'), trim = drift(seed + ':t')
  const centre = centreOf(plan)
  const span = Math.max(...chains.map(c => Math.abs(plan.joints[c.tip].pos[0]))) * 2 || size
  const f0 = clamp(3.2 * Math.pow(span, -0.8) * Math.sqrt(g / 9.81), 0.3, 14)
  const cruise = d.cruise ?? clamp(3.5 * Math.sqrt(size) * Math.sqrt(g / 9.81), 0.8, 40)
  const zs = chains.map(c => c.point(0)[2]), zf = Math.max(...zs), zb = Math.min(...zs), tandem = zf - zb > size * 0.04
  const wings = chains.map(c => {
    const axes = limbAxes(plan, c), n = axes.length
    const digits = plan.chains.filter(x => x.role === 'digit' && c.joints.includes(x.parentJoint)).map(x => ({ c: x, axes: limbAxes(plan, x) }))
    return { c, axes, n, digits, hind: tandem && c.point(0)[2] < (zf + zb) / 2 }
  })
  const owner = attitude(motion, 'fly').owner === 'fly'
  const U = d.up ?? 0.8, D = d.down ?? 0.65, P = d.power ?? 0.55, fold = d.fold ?? 1
  const upfold = d.upfold ?? (wings[0].n >= 3 ? 1 : 0.15), hoverPitch = d.hover ?? 0.5, soar = d.soar ?? 0.5
  // only small wings can hover; big fliers at low speed beat hard with the body nearly level
  const canHover = d.canHover ?? clamp(1 - (span - 0.8) / 2.5)
  let phase = 0, spread = legged ? 0 : 1, glide = 0, hover = 0, effort = 0.6, air = legged ? 0 : 1, auto = false, height = 0, autoY = null, autoVy = 0
  const runToFly = (d.takeoff ?? 'run') === 'run'

  return {
    name: 'fly',
    update(dt) {
      const t = motion.time, v = state.vel ?? [0, 0, 0], want = input.velocity ?? [0, 0, 0]
      // airborne: legless fliers always; others take off when asked to climb, or to run, and land on the ground
      if (legged) {
        const floor = motion.sample(state.pos[0], state.pos[2]).height, ws = Math.hypot(want[0], want[2]), gr = motion.gears ?? {}
        const steered = Math.abs(want[1]) > 0.02 * size
        if (!air && (want[1] > 0.02 * size || state.airborne > 0.5)) { air = 1; auto = false; state.vel[1] = Math.max(state.vel[1], 0.3 * Math.sqrt(g * size)) }
        else if (!air && runToFly && !steered && ws > (gr.trot ?? size) * 1.2) { air = 1; auto = true; height = Math.max(1.5, size * 1.5) }
        else if (air && state.pos[1] <= floor + 1e-4 && v[1] <= 0) { air = 0; auto = false; state.pos[1] = floor; state.vel[1] = 0 }
        if (steered) auto = false
        // flying because it was asked to run: hold a cruising height, come down when asked to walk
        if (air && auto && dt > 0) {
          // its own height and climb rate: travel would ease them back to the host's level request
          if (autoY === null) { autoY = state.pos[1]; autoVy = state.vel[1] }
          const down = ws < (gr.walk ?? size * 0.5) * 1.5, goal = down ? floor - size * 0.05 : floor + height
          const vy = clamp((goal - autoY) / 0.9, -0.6 * Math.sqrt(g * size), 0.5 * Math.sqrt(g * size))
          autoVy += (vy - autoVy) * (1 - Math.exp(-dt / 0.3))
          autoY = Math.max(floor, autoY + autoVy * dt)
          state.pos[1] = autoY; state.vel[1] = down && autoY <= floor + 1e-4 ? 0 : autoVy
          pose.root.pos = [...state.pos]
        } else autoY = null
        if (air && state.pos[1] < floor) { state.pos[1] = floor; if (state.vel[1] < 0) state.vel[1] = 0; pose.root.pos = [...state.pos] }
        state.airborne = air
      } else state.airborne = 1
      const k = dt > 0 ? 1 - Math.exp(-dt / (0.22 * Math.pow(size, 0.3))) : 1
      spread += (air - spread) * k
      state.fly = spread
      if (spread < 0.01 && fold > 0) {
        // folded at rest
        for (const w of wings) foldWing(w, 1)
        return
      }
      const h = Math.hypot(v[0], v[2]), sp = Math.hypot(h, v[1]), rel = sp / cruise
      const climb = clamp(v[1] / (0.25 * cruise)), sink = clamp(-v[1] / (0.25 * cruise))
      const slow = 1 - smoothstep(0.12, 0.55, rel)
      hover += (slow * canHover - hover) * (dt > 0 ? 1 - Math.exp(-dt * 2.5) : 1)
      // effort: hover and climb cost most, fast level flight least
      const wantEffort = clamp(0.55 + 0.35 * slow + 0.5 * climb - 0.35 * sink + 0.15 * smoothstep(1, 1.6, rel), 0.3, 1.2)
      effort += (wantEffort - effort) * (dt > 0 ? 1 - Math.exp(-dt * 3) : 1)
      // glide and soar in bouts; never while hovering or climbing
      const g0 = clamp(soar * smoothstep(0.6, 1.1, rel) * (0.6 + 0.4 * clamp(span / 3)) + sink * 0.9 - climb * 2 - hover * 3, 0, 0.95)
      const gate = g0 > 0.9 ? 1 : (bout(t * 0.12) * 0.5 + 0.5) < g0 ? 1 : 0
      glide += (gate - glide) * (dt > 0 ? 1 - Math.exp(-dt / 0.5) : 1)
      const beat = (1 - glide) * spread
      const f = f0 * (0.85 + 0.3 * effort) * (1 + 0.2 * hover) * (1 + 0.05 * wob(t * 0.4))
      phase += f * dt * (0.25 + 0.75 * beat)
      const tn = clamp((state.turn ?? 0) / 1.2, -1, 1), A = effort * (1 + 0.06 * amp(phase * 0.9))

      if (owner) {
        const att = steer(motion, dt, { bank: 0.9, lag: 0.25 * Math.pow(size, 0.3), hold: (hover * hoverPitch + slow * (1 - canHover) * 0.18) * spread })
        turnBody(pose, att.q, centre)
      }
      // the body answers the wings: up on the downstroke, a little pitch, less on big bodies
      const c0 = warp(phase, P)
      const bob = -Math.cos(c0 * TAU - 0.7) * 0.022 * span * beat * effort * Math.pow(size, -0.15)
      pose.move(0, [0, bob, 0])
      turnBody(pose, qAxis([1, 0, 0], Math.sin(c0 * TAU - 0.4) * 0.035 * beat), centre)

      for (const w of wings) {
        const ph = phase + (w.hind ? -lerp(d.tandem ?? 0.25, 0.5, hover) : 0)
        const c = warp(ph, lerp(P, 0.5, hover)), psi = c * TAU, down = c < 0.5
        const outer = 1 + 0.22 * tn * -w.c.side
        // stroke plane leans from up and down (cruise) to fore and aft (hover)
        const beta = hover * (Math.PI / 2 - hoverPitch) * 0.95
        const elev = ((U - D) / 2 + (U + D) / 2 * Math.cos(psi)) * A * outer
        const upK = down ? 0 : Math.sin(psi - Math.PI) * upfold
        w.axes.forEach((ax, j) => {
          let lift = 0, sweep = 0, pitch = 0
          if (j === 0) {
            const e = elev * beat
            lift = e * Math.cos(beta); sweep = e * Math.sin(beta) * 1.1 + 0.12 * upK * beat
            // feathering: slight nose down on the downstroke, up on the recovery. Hovering, the wing turns
            // over at each reversal so its leading edge leads both ways
            pitch = lerp(down ? 0.12 * Math.sin(psi * 2) : -0.3 * upK, 0.5 - 0.65 * Math.tanh(Math.sin(psi) * 4), hover) * beat
            const gl = glide * spread
            lift += gl * (0.1 + 0.04 * trim(t * 0.5 + w.c.side) - tn * w.c.side * 0.12)
            pitch += gl * (0.03 * trim(t * 0.7 + w.c.side * 3))
          } else {
            // the outer wing lags the shoulder and folds in on the upstroke
            const lagK = 0.55 * j / w.n
            lift = 0.22 * A * Math.cos(psi - 0.9 - lagK) * beat * (1 - hover * 0.6) / Math.max(1, w.n - 1)
            const z = j === 1 ? -0.55 : j === 2 ? 0.85 : 0.25
            sweep = z * upK * beat * (1 - hover)
            if (j === w.n - 1) lift += glide * spread * -0.05
          }
          pose.turn(ax.j, limbTurn(ax, lift, sweep, pitch))
        })
        for (const dg of w.digits) dg.axes[0] && pose.turn(dg.axes[0].j, limbTurn(dg.axes[0], 0, 0.5 * upK * beat, 0))
        if (spread < 0.999) foldWing(w, 1 - spread)
      }
    }
  }

  // Bird-like Z fold for jointed wings, a flat sweep back over the body for stiff ones.
  function foldWing(w, s) {
    s *= fold
    if (s <= 0) return
    w.axes.forEach((ax, j) => {
      let lift = 0, sweep = 0, pitch = 0
      if (w.n >= 3) {
        if (j === 0) { sweep = 1.35; lift = -0.2; pitch = 0.5 }
        else if (j === 1) sweep = -2.3
        else if (j === 2) sweep = 2.2
      } else if (j === 0) { sweep = 1.45; lift = 0.12; pitch = 0.2 }
      pose.turn(ax.j, limbTurn(ax, lift * s, sweep * s, pitch * s))
    })
    for (const dg of w.digits) dg.axes[0] && pose.turn(dg.axes[0].j, limbTurn(dg.axes[0], 0, 0.6 * s, 0))
  }
}

const warp = (x, p) => { x -= Math.floor(x); return x < p ? x / p * 0.5 : 0.5 + (x - p) / (1 - p) * 0.5 }
void qMul
