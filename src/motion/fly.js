// Flight. Wings are chains of role 'wing': shoulder, elbow, wrist, fingers; bats add 'digit' chains.
// Gliders spread the skin between their limbs and can only come down.
//
// plan.drives entries read here (all fields optional):
//
// { type: 'flap',
//   kind: 'bird' | 'bat' | 'insect' | 'butterfly',   default from the wing's bones (see wingKind)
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
//   cruise,                    cruise speed in m/s. Default from wing loading
//   flightless }               true keeps it on the ground. Bodies too heavy to fly (canFly in gears.fly) are
//                              flightless anyway: wings folded, half spread for balance when running
//
// { type: 'glide',              skin between the limbs, spread ribs, flattened bodies
//   chains: [...],              limbs that spread the skin. Default: paired arms and legs on the trunk
//   ratio: 2.5 }                metres forward per metre down
// A body that only drifts (type 'drift') with no bell, jet or swimming drive cannot float in air, so it
// glides too.
//
// Speeds and beat rate follow the body: mass from its flesh, span from its wings, area from span and the
// kind's aspect ratio, air density and gravity from the planet. Wingbeat is Pennycuick's relation for
// cruising birds (J. Exp. Biol. 199, 1996), raised for insects, whose flight muscles beat faster. Cruise is
// the speed whose lift carries the weight, below the top speed, which is the flying hump of Hirt and others
// (Nature Ecology and Evolution 2017). Cruise stays within 0.7 to 1.4 of what animals of that weight fly at
// (Pennycuick's wing loading, about 47 W^(1/3) N/m^2). Mass is the flesh at the density of water. A flier with
// feet walks and trots on the ground; its run gear is its flight cruise, since asked to run it takes off. They are published as motion.gears.fly = { kind, beat, cruise, top, stall, mass, span, area }.
//
// The layer decides when the body is airborne: a body with feet takes off when asked to climb
// (input.velocity[1] > 0), or to run faster than it trots (unless takeoff is 'climb'), and lands when it
// reaches the ground. Flying because it was asked to run, it holds a cruising height and comes down when asked
// to walk. Wings too big to hover cannot hang still: below their stall speed they sink and land. A legless
// flier rests on the ground and takes off again when asked to move. It writes state.airborne and state.fly
// (0 folded .. 1 wings spread), so leg layers can tuck the legs.

import { qAxis, qFromTo, qSlerp, clamp, smoothstep, lerp, norm, sub } from '../core/math.js'
import { drift, attitude, steer, turnBody, centreOf } from './springs.js'
import { limbAxes, limbTurn, pairedChains } from './swim.js'
import { massOf, topSpeed } from './gait.js'

const TAU = Math.PI * 2
// Typical aspect ratio (span squared over area) and beat rate factor for each kind of wing.
const KINDS = {
  bird: { ar: 7, beat: 1, cl: 0.6 },
  bat: { ar: 6, beat: 1, cl: 0.7 },
  insect: { ar: 5, beat: 1.5, cl: 0.8 },
  butterfly: { ar: 2.5, beat: 1, cl: 0.9 },
  ray: { ar: 4, beat: 1, cl: 0.7 },
  glider: { ar: 1.6, beat: 0, cl: 0.7 }
}

/** The kind of wing a chain is, from its bones: fingers make a bat, three or more bones a bird, fewer an insect. */
export function wingKind(plan, chain) {
  if (plan.chains.some(x => x.role === 'digit' && chain.joints.includes(x.parentJoint))) return 'bat'
  return chain.joints.length - 1 >= 3 ? 'bird' : 'insect'
}

/** Fastest level flight in m/s for a body mass in kg: the flying hump of Hirt and others 2017. */
export function topFlight(kg, gravity = 9.81) {
  const kmh = 142.8 * kg ** 0.24 * (1 - Math.exp(-2.4 * kg ** -0.72))
  return kmh / 3.6 * Math.sqrt(gravity / 9.81)
}

/**
 * Flight numbers for a winged body: { kind, mass kg, span m, area m^2, beat Hz, cruise, top, stall m/s, canFly }.
 * pairs is the number of wing pairs; air the planet's air in atmospheres; area overrides the span-based area.
 */
export function flight(plan, { kind = 'bird', span, pairs = 1, gravity = 9.81, air = 1, mass, area } = {}) {
  const K = KINDS[kind] ?? KINDS.bird, rho = 1.225 * air, b = Math.max(span ?? plan.size, 1e-3), S = area ?? pairs * b * b / K.ar
  const m = mass ?? massOf(plan)
  // Pennycuick 1996: f = m^(3/8) g^(1/2) b^(-23/24) S^(-1/3) rho^(-3/8)
  const beat = K.beat * m ** 0.375 * Math.sqrt(gravity) * b ** (-23 / 24) * S ** (-1 / 3) * rho ** -0.375
  // cruise: the speed whose lift carries the weight on these wings, kept near what animals of this weight fly at
  // (Pennycuick's wing loading of about 47 W^(1/3) N/m^2), so wings far too small or large still fly sensibly
  const W = m * gravity, usual = Math.sqrt(2 * 47 * W ** (1 / 3) / (rho * 0.6))
  const cruise = clamp(Math.sqrt(2 * W / (rho * S * K.cl)), usual * 0.7, usual * 1.4), top = Math.max(topFlight(m, gravity), cruise * 1.3)
  // nothing heavier than the great pterosaurs flies (about 250 kg in our air), and no wing carries more than the
  // most heavily loaded burst fliers (a wild turkey: about 50 kg per square metre of wing); denser air carries
  // more, stronger gravity less
  const carry = air / (gravity / 9.81), canFly = m <= Math.min(300, 50 * S) * carry
  return { kind, mass: m, span: b, area: S, beat, cruise, top, stall: cruise * 0.55, canFly }
}

/** The first joint of the neck (or head) on the trunk, which turns back up when the trunk levels in flight. */
export function neckBase(plan) {
  const c = plan.chains.find(x => x.role === 'neck') ?? plan.chains.find(x => x.role === 'head')
  return c && c.parent >= 0 ? c.base : -1
}

/** How far the trunk leans nose up in its resting pose, radians: standing fliers carry it raised like a bird. */
export function trunkIncline(plan) {
  const c = plan.chains.find(x => x.role === 'spine') ?? plan.chains[0], a = c.point(0), b = c.point(1)
  const dz = b[2] - a[2], dy = b[1] - a[1]
  return Math.abs(dz) < 1e-6 ? 0 : clamp(Math.atan2(dy * Math.sign(dz), Math.abs(dz)), -0.8, 1.2)
}

export function createFly(motion) {
  const { plan } = motion
  const d = plan.drives.find(x => x.type === 'flap')
  if (d) return flapper(motion, d)
  // gliders: asked for, or drifting with nothing to float on
  const gd = plan.drives.find(x => x.type === 'glide')
  const buoyant = plan.chains.some(c => c.role === 'bell') || plan.drives.some(x => ['jet', 'undulate', 'row', 'ray', 'slither', 'arms'].includes(x.type))
  if (gd || (plan.drives.some(x => x.type === 'drift') && !buoyant)) return glider(motion, gd ?? {})
  return null
}

function flapper(motion, d) {
  const { plan, pose, state, input } = motion
  let chains = pairedChains(plan, d.chains, ['wing'])
  if (!chains.length) chains = plan.chains.filter(c => c.role === 'wing' && c.side && c.joints.length > 1)
  if (!chains.length) return null
  const size = plan.size || 1, legged = plan.contacts.length > 0, g = motion.gravity || 9.81
  const seed = (plan.genome?.seed ?? 1) + ':fly', wob = drift(seed + ':f'), amp = drift(seed + ':a'), bout = drift(seed + ':g'), trim = drift(seed + ':t'), flutter = drift(seed + ':u')
  const centre = centreOf(plan), floorOf = () => motion.sample(state.pos[0], state.pos[2]).height
  const span = Math.max(...chains.map(c => Math.abs(plan.joints[c.tip].pos[0]))) * 2 || size
  const zs = chains.map(c => c.point(0)[2]), zf = Math.max(...zs), zb = Math.min(...zs), tandem = zf - zb > size * 0.04
  const kind = d.kind ?? wingKind(plan, chains[0])
  const F = flight(plan, { kind, span, pairs: Math.max(1, Math.round(chains.length / 2)), gravity: g, air: plan.genome?.planet?.air ?? 1 })
  const cruise = d.cruise ?? F.cruise
  // publish the numbers; a body that cannot walk moves at flight speeds
  const flies = F.canFly && d.flightless !== true
  if (motion.gears) {
    const gr = motion.gears
    gr.fly = { ...F, cruise, canFly: flies }
    if (!flies) { if (!legged) { const top = topSpeed(F.mass, g); Object.assign(gr, { walk: top * 0.05, trot: top * 0.1, run: top * 0.2 }) } }
    else if (!legged) Object.assign(gr, { walk: F.stall * 1.15, trot: cruise * 0.85, run: cruise * 1.15 })
    // with feet it walks and trots on the ground; asked to run it takes off, so its run is a brisk flight
    else { gr.run = cruise * 1.15; gr.trot = Math.min(gr.trot, cruise / 1.3); gr.walk = Math.min(gr.walk, gr.trot * 0.6) }
  }
  const wings = chains.map(c => {
    const axes = limbAxes(plan, c), n = axes.length
    const digits = plan.chains.filter(x => x.role === 'digit' && c.joints.includes(x.parentJoint)).map(x => ({ c: x, axes: limbAxes(plan, x) }))
    return { c, axes, n, digits, hind: tandem && c.point(0)[2] < (zf + zb) / 2 }
  })
  const owner = attitude(motion, 'fly').owner === 'fly'
  const style = {
    bird: { up: 0.8, down: 0.65, power: 0.55, upfold: 1, eight: 0, flip: 0 },
    bat: { up: 0.75, down: 0.75, power: 0.5, upfold: 1, eight: 0.1, flip: 0 },
    insect: { up: 0.9, down: 0.7, power: 0.5, upfold: 0, eight: 0.35, flip: 0.6 },
    butterfly: { up: 1.25, down: 0.55, power: 0.6, upfold: 0, eight: 0.1, flip: 0.1 }
  }[kind] ?? {}
  const U = d.up ?? style.up, D = d.down ?? style.down, P = d.power ?? style.power, fold = d.fold ?? 1
  const upfold = d.upfold ?? (wings[0].n >= 3 ? style.upfold : 0.15), hoverPitch = d.hover ?? 0.5, soar = d.soar ?? 0.5
  // only small wings can hover; big fliers at low speed beat hard with the body nearly level, and below
  // their stall speed they come down
  const canHover = d.canHover ?? clamp(1 - (span - 0.8) / 2.5)
  // small birds bound: a few beats, then the wings shut and the body arcs on
  const bounding = kind === 'bird' && F.mass < 0.15
  let phase = 0, spread = legged ? 0 : 1, glide = 0, hover = 0, effort = 0.6, air = legged ? 0 : 1, auto = false, height = 0, alt = null, avy = 0, drop = 0
  const runToFly = (d.takeoff ?? 'run') === 'run', incline = trunkIncline(plan), neck = neckBase(plan)
  const restY = () => floorOf() - (plan.bounds?.min?.[1] ?? 0)

  return {
    name: 'fly',
    update(dt) {
      const t = motion.time, v = state.vel ?? [0, 0, 0], want = input.velocity ?? [0, 0, 0]
      const ws = Math.hypot(want[0], want[2]), gr = motion.gears ?? {}, steered = Math.abs(want[1]) > 0.02 * size
      const floor = legged ? floorOf() : restY()
      const tooSlow = canHover < 0.5 && Math.hypot(v[0], v[2]) < F.stall && !(want[1] > 0.02 * size)
      // take off: when asked to climb, or to run (feet), or to move at all (no feet, resting on the ground).
      // Too heavy to fly: it stays down, wings folded, half spread for balance when it runs
      if (!flies) {
        state.airborne = 0; state.fly = 0
        if (!legged) { state.pos[1] = floor; state.vel[1] = 0; pose.root.pos = [...state.pos] }
        const want2 = legged && ws > (gr.trot ?? size) ? 0.35 : 0
        spread += (want2 - spread) * (dt > 0 ? 1 - Math.exp(-dt / 0.3) : 1)
        if (spread < 0.01) { for (const w of wings) foldWing(w, 1); return }
        phase += F.beat * 0.5 * dt
        const psi = warp(phase, 0.5) * TAU
        for (const w of wings) {
          w.axes.forEach((ax, j) => pose.turn(ax.j, limbTurn(ax, j === 0 ? 0.25 * Math.cos(psi) * spread : 0, 0, 0)))
          foldWing(w, 1 - spread)
        }
        return
      }
      if (!air) {
        const lift = 0.35 * Math.sqrt(g * size)
        if (legged && (want[1] > 0.02 * size || state.airborne > 0.5)) { air = 1; auto = false; alt = state.pos[1]; avy = Math.max(v[1], lift) }
        else if (legged && runToFly && !steered && ws > (gr.trot ?? size) * 1.2) { air = 1; auto = true; height = Math.max(1.5, size * 1.5); alt = state.pos[1]; avy = lift }
        else if (!legged && (ws > F.stall * 1.2 || want[1] > 0.02 * size)) { air = 1; auto = false; alt = state.pos[1]; avy = lift }
        else if (!legged) { state.pos[1] = floor; state.vel[1] = 0; pose.root.pos = [...state.pos] }
      }
      if (steered) auto = false
      const k = dt > 0 ? 1 - Math.exp(-dt / (0.22 * Math.pow(size, 0.3))) : 1
      spread += (air - spread) * k
      state.fly = spread
      if (spread < 0.01 && fold > 0 && !air) {
        // folded at rest
        state.airborne = 0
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
      // glide and soar in bouts near cruise; never while hovering, climbing or sprinting. Small birds bound
      // gliding is how a flier eases off: it glides between cruise and slow flight, and beats steadily faster
      const cruising = smoothstep(0.55, 0.85, rel) * (1 - smoothstep(0.95, 1.1, rel))
      const g0 = bounding ? clamp(0.35 * cruising - climb, 0, 0.5)
        : clamp(soar * cruising * (0.6 + 0.4 * clamp(span / 3)) + sink * 0.9 - climb * 2 - hover * 3, 0, 0.95)
      const gate = g0 > 0.9 ? 1 : (bout(t * (bounding ? 0.9 : 0.12)) * 0.5 + 0.5) < g0 ? 1 : 0
      glide += (gate - glide) * (dt > 0 ? 1 - Math.exp(-dt / (bounding ? 0.08 : 0.5)) : 1)
      const beat = (1 - glide) * spread
      // in the air this layer owns the height: the host's climb, a cruising height when flying because it was
      // asked to run, a forced sink when too slow to stay up; gliding loses height and beating wins it back
      if (air && dt > 0) {
        if (alt === null) { alt = state.pos[1]; avy = v[1] }
        let goalVy = want[1], descending = want[1] < -0.02 * size
        if (tooSlow) { goalVy = -0.5 * Math.sqrt(g * size); descending = true }
        else if (auto) {
          const down = ws < (gr.walk ?? size * 0.5) * 1.5, goal = down ? floor - size * 0.05 : floor + height
          goalVy = clamp((goal - alt) / 0.9, -0.6 * Math.sqrt(g * size), 0.5 * Math.sqrt(g * size))
          descending = descending || down
        }
        avy += (goalVy - avy) * (1 - Math.exp(-dt / 0.3))
        // height lost gliding is won back by beating, except on the way down, when it is simply spent
        const ratio = { bird: 10, bat: 7, insect: 4, butterfly: 4 }[kind] ?? 8, rate = Math.max(h, F.stall) / ratio
        if (descending) drop = 0
        const lose = glide * spread * rate, regain = drop > 0 ? (1 - glide) * rate * 0.6 : 0
        drop = descending ? 0 : Math.max(0, drop + (lose - regain) * dt)
        const vy = avy - lose + regain
        alt += vy * dt
        if (alt <= floor && vy <= 0 && (legged || tooSlow || goalVy <= 0)) {
          // touch down: feet take the weight, or a legless body settles on its belly
          alt = floor; air = 0; auto = false; drop = 0; avy = 0
          state.pos[1] = floor; state.vel[1] = 0
        } else { alt = Math.max(floor, alt); state.pos[1] = alt; state.vel[1] = vy }
        pose.root.pos = [...state.pos]
      } else if (!air) alt = null
      state.airborne = air
      const f = F.beat * (0.85 + 0.3 * effort) * (1 + 0.2 * hover) * (1 + 0.05 * wob(t * 0.4)) * (kind === 'butterfly' ? 1 + 0.25 * flutter(t * 1.7) : 1)
      phase += f * dt * (0.25 + 0.75 * beat)
      // beats faster than the frames can show are drawn as a blur round the middle of the stroke
      const blur = dt > 0 ? smoothstep(0.22, 0.4, f * dt) : 0
      const tn = clamp((state.turn ?? 0) / 1.2, -1, 1), A = effort * (1 + 0.06 * amp(phase * 0.9))

      if (owner) {
        // flare: nose up and wings forward on the way down to the ground
        const floor = floorOf(), low = clamp(1 - (state.pos[1] - floor) / (size * 1.2)) * sink
        // in the air the trunk lies along the line of flight, however upright it stands on the ground
        const att = steer(motion, dt, { bank: 0.9, lag: 0.25 * Math.pow(size, 0.3), hold: (hover * hoverPitch + slow * (1 - canHover) * 0.18 + low * 0.45 - incline * (1 - hover * 0.5)) * spread })
        turnBody(pose, att.q, centre)
      }
      // the head keeps looking ahead while the trunk levels
      if (neck >= 0 && incline) pose.turn(neck, qAxis([1, 0, 0], -incline * (1 - hover * 0.5) * spread))
      // the body answers the wings: up on the downstroke, a little pitch, less on big bodies; butterflies bob
      const c0 = warp(phase, P), bobK = kind === 'butterfly' ? 0.08 : 0.022
      const bob = -Math.cos(c0 * TAU - 0.7) * bobK * span * beat * effort * Math.pow(size, -0.15) * (1 - blur)
      pose.move(0, [0, bob, 0])
      turnBody(pose, qAxis([1, 0, 0], Math.sin(c0 * TAU - 0.4) * 0.035 * beat * (1 - blur)), centre)

      for (const w of wings) {
        const ph = phase + (w.hind ? -lerp(d.tandem ?? 0.25, 0.5, hover) : 0)
        const c = warp(ph, lerp(P, 0.5, hover)), psi = c * TAU, down = c < 0.5
        const outer = 1 + 0.22 * tn * -w.c.side
        // stroke plane leans from up and down (cruise) to fore and aft (hover); insects stroke in a figure eight
        const beta = hover * (Math.PI / 2 - hoverPitch) * 0.95
        let elev = ((U - D) / 2 + (U + D) / 2 * Math.cos(psi)) * A * outer
        // butterflies clap at the top
        if (kind === 'butterfly') elev = ((U - D) / 2 + (U + D) / 2 * Math.sign(Math.cos(psi)) * Math.abs(Math.cos(psi)) ** 0.6) * A * outer
        const midElev = (U - D) / 2 * A
        elev = lerp(elev, midElev + 0.12 * (U + D) * Math.sin(t * 91.7 + w.c.side * 1.3 + (w.hind ? 2 : 0)), blur)
        const upK = down ? 0 : Math.sin(psi - Math.PI) * upfold
        const eight = style.eight * (U + D) * 0.5 * Math.sin(2 * psi) * A * (1 - blur)
        w.axes.forEach((ax, j) => {
          let lift = 0, sweep = 0, pitch = 0
          if (j === 0) {
            const e = elev * beat
            lift = e * Math.cos(beta); sweep = e * Math.sin(beta) * 1.1 + 0.12 * upK * beat + eight * beat
            // feathering: slight nose down on the downstroke, up on the recovery. Hovering, and insects always,
            // the wing turns over at each reversal so its leading edge leads both ways
            const turnOver = Math.max(hover, style.flip)
            pitch = lerp(down ? 0.12 * Math.sin(psi * 2) : -0.3 * upK, 0.5 - 0.65 * Math.tanh(Math.sin(psi) * 4), turnOver) * beat * (1 - blur)
            const gl = glide * spread
            if (bounding) { sweep += gl * 1.2; lift -= gl * 0.15 }
            else lift += gl * (0.1 + 0.04 * trim(t * 0.5 + w.c.side) - tn * w.c.side * 0.12)
            pitch += gl * (0.03 * trim(t * 0.7 + w.c.side * 3))
          } else {
            // the outer wing lags the shoulder and folds in on the upstroke
            const lagK = 0.55 * j / w.n
            lift = 0.22 * A * Math.cos(psi - 0.9 - lagK) * beat * (1 - hover * 0.6) * (1 - blur) / Math.max(1, w.n - 1)
            const z = j === 1 ? -0.55 : j === 2 ? 0.85 : 0.25
            sweep = z * upK * beat * (1 - hover)
            if (bounding) sweep += glide * spread * z * 1.4
            if (j === w.n - 1) lift += glide * spread * -0.05
          }
          pose.turn(ax.j, limbTurn(ax, lift, sweep, pitch))
        })
        // bat fingers close on the upstroke and cup on the downstroke
        for (const dg of w.digits) if (dg.axes[0]) {
          const cup = kind === 'bat' && down ? 0.15 * Math.sin(psi) * beat : 0
          pose.turn(dg.axes[0].j, limbTurn(dg.axes[0], -cup, 0.5 * upK * beat, 0))
        }
        if (spread < 0.999) foldWing(w, 1 - spread)
      }
    }
  }

  // Bird and bat wings fold in a Z against the body, bat fingers shut like an umbrella; stiff insect wings
  // lie flat back over the body; butterflies close upright over the back.
  function foldWing(w, s) {
    s *= fold
    if (s <= 0) return
    w.axes.forEach((ax, j) => {
      let lift = 0, sweep = 0, pitch = 0
      if (kind === 'butterfly') { if (j === 0) { lift = 1.35; sweep = 0.25 } }
      else if (w.n >= 3) {
        if (j === 0) { sweep = 1.35; lift = -0.2; pitch = 0.5 }
        else if (j === 1) sweep = -2.3
        else if (j === 2) sweep = 2.2
      } else if (j === 0) { sweep = 1.45; lift = 0.12; pitch = 0.2 }
      pose.turn(ax.j, limbTurn(ax, lift * s, sweep * s, pitch * s))
    })
    for (const dg of w.digits) dg.axes[0] && pose.turn(dg.axes[0].j, limbTurn(dg.axes[0], 0, 0.6 * s, 0))
  }
}

// Skin gliders: leap, spread, sink along the glide slope, bank, flare and land. They cannot climb.
function glider(motion, gd) {
  const { plan, pose, state, input } = motion
  const size = plan.size || 1, legged = plan.contacts.length > 0, g = motion.gravity || 9.81
  const trunk = new Set(plan.chains.filter(c => c.role === 'spine' || c.parent < 0).map(c => c.id))
  const limbs = (gd.chains ? gd.chains.map(n => plan.chains.find(c => c.name === n)).filter(Boolean)
    : plan.chains.filter(c => c.side && (c.role === 'arm' || c.role === 'leg') && trunk.has(c.parent))).filter(c => c.joints.length > 1)
  const centre = centreOf(plan), seed = (plan.genome?.seed ?? 1) + ':glide', trim = drift(seed + ':t'), sway = drift(seed + ':s')
  const span = limbs.length ? Math.max(...limbs.map(c => Math.abs(plan.joints[c.tip].pos[0]))) * 2 : size
  // the skin stretches between fore and hind limbs: about span times the trunk between them
  const trunkLen = limbs.length ? Math.max(...limbs.map(c => c.point(0)[2])) - Math.min(...limbs.map(c => c.point(0)[2])) : size * 0.3
  const sp = Math.max(span, size * 0.4), F = flight(plan, { kind: 'glider', span: sp, gravity: g, air: plan.genome?.planet?.air ?? 1, area: sp * Math.max(trunkLen * 1.3, sp * 0.4) })
  const ratio = gd.ratio ?? 2.5, zs = limbs.map(c => c.point(0)[2]), zmid = zs.length ? (Math.max(...zs) + Math.min(...zs)) / 2 : 0
  if (motion.gears) {
    motion.gears.fly = { ...F, ratio }
    // on the ground a glider climbs and scrambles like a small runner; its glide speeds stay in gears.fly
    if (!legged) { const top = topSpeed(F.mass, g); Object.assign(motion.gears, { walk: top * 0.15, trot: top * 0.4, run: top * 0.8 }) }
  }
  // each limb swings out to the side, the front ones reaching forward and the hind ones back
  const spreads = limbs.map(c => {
    const a = plan.joints[c.joints[0]].pos, b = plan.joints[c.joints[1]].pos, dir = norm(sub(b, a))
    const fore = c.point(0)[2] >= zmid, out = norm([c.side, -0.05, fore ? 0.55 : -0.55])
    return { j: c.joints[0], q: qFromTo(dir, out), knees: c.joints.slice(1, -1) }
  })
  const owner = attitude(motion, 'fly').owner === 'fly', incline = trunkIncline(plan), neck = neckBase(plan)
  const restY = () => motion.sample(state.pos[0], state.pos[2]).height - (legged ? 0 : plan.bounds?.min?.[1] ?? 0)
  let air = legged ? 0 : 1, spread = 0, vy = 0
  return {
    name: 'fly',
    update(dt) {
      const want = input.velocity ?? [0, 0, 0], v = state.vel ?? [0, 0, 0], ws = Math.hypot(want[0], want[2]), floor = restY()
      // on the ground a glider with feet leaps when asked to climb or run; it can never climb in the air
      if (!air && legged && dt > 0 && (want[1] > 0.02 * size || ws > (motion.gears?.trot ?? size) * 1.2)) { air = 1; vy = Math.sqrt(2 * g * size * 1.2) }
      if (!air && !legged && state.pos[1] > floor + size * 0.05) air = 1
      if (air) {
        if (dt > 0) {
          const h = Math.hypot(v[0], v[2]), sinkRate = Math.max(h, F.stall * 0.8) / ratio
          vy += (-sinkRate - vy) * (1 - Math.exp(-dt / (vy > 0 ? 0.5 : 0.35)))
          if (vy > 0) vy -= g * dt * 0.5
          state.pos[1] += vy * dt
          if (state.pos[1] <= floor) { state.pos[1] = floor; air = 0; vy = 0 }
          state.vel[1] = vy
          pose.root.pos = [...state.pos]
        }
      } else if (!legged) { state.pos[1] = floor; state.vel[1] = 0; pose.root.pos = [...state.pos] }
      state.airborne = air
      spread += (air - spread) * (dt > 0 ? 1 - Math.exp(-dt / 0.15) : 1)
      state.fly = spread
      if (spread < 0.01) return
      const t = motion.time, tn = clamp((state.turn ?? 0) / 1.2, -1, 1), height = state.pos[1] - floor
      // flare before touching down: nose up, limbs forward
      const flare = air ? clamp(1 - height / (size * 1.2)) : 0
      if (owner) {
        const att = steer(motion, dt, { bank: 0.8, lag: 0.2 * Math.pow(size, 0.3), hold: (-Math.atan(1 / ratio) * 0.6 + flare * 0.7 - incline) * spread })
        turnBody(pose, att.q, centre)
      }
      if (neck >= 0 && incline) pose.turn(neck, qAxis([1, 0, 0], -incline * spread))
      for (const s of spreads) {
        const side = plan.joints[s.j].chain, c = plan.chains[side]
        pose.turn(s.j, qSlerp([0, 0, 0, 1], s.q, spread))
        // small corrections and the inner side dipped into a turn
        const ax = limbAxes(plan, c)[0]
        pose.turn(s.j, limbTurn(ax, (0.05 * trim(t * 0.8 + c.side) - tn * c.side * 0.12 + 0.04 * sway(t * 0.3)) * spread, -0.35 * flare * spread, 0))
        for (const kj of s.knees) pose.set(kj, qSlerp(pose.get(kj), [0, 0, 0, 1], spread * 0.6))
      }
    }
  }
}

const warp = (x, p) => { x -= Math.floor(x); return x < p ? x / p * 0.5 : 0.5 + (x - p) / (1 - p) * 0.5 }
