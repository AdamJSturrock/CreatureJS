// Legless travel on the ground. The body follows the path its head took.
//
// plan.drives entry read here (all fields optional):
//
// { type: 'slither',
//   mode: 'serpentine' | 'sidewind' | 'concertina',
//   amplitude: 0.08,     sideways reach of the path, in body lengths
//   wavelength: 0.45,    length of one S of the path, in body lengths. Thick bodies stretch the S so the
//                        sharpest bend stays above 2.5 times their thickness
//   raise: 0,            share of the body length held off the ground at the front (0.3 is a cobra)
//   rear: 1.2,           steepest angle of the raised forebody, radians
//   sway: 1 }            how much a raised forebody sways and hunts
//
// Serpentine: a lead point (the head, or the base of a raised forebody) draws a drifting S around the line
// of travel. Its trail is kept at fixed spacing, and every joint of the body axis sits on the trail at its
// own distance back, so each part passes through the same curve. The belly rests on the ground; the head
// is held steadier than the path.
// Sidewind: the body lies across the direction of travel and rolls along it, lifting where it crosses.
// Concertina: the rear bunches and holds while the front reaches, then the front holds and the rear follows.
// Speeds: walk, trot and run in motion.gears come from mass, at 0.4 of a runner's top speed.

import { qRotate, qInv, clamp, smoothstep, lerp } from '../core/math.js'
import { bodyAxis, fitAxis, drift, claim } from './springs.js'
import { massOf, topSpeed } from './gait.js'

const TAU = Math.PI * 2

export function createSlither(motion) {
  const { plan, pose, state } = motion
  const d = plan.drives.find(x => x.type === 'slither')
  if (!d) return null
  const ax = bodyAxis(plan), L = ax.length, n = ax.joints.length
  if (n < 4) return null
  const mode = d.mode ?? 'serpentine'
  // a thick body cannot bend tighter than a few times its own thickness without folding its flesh:
  // keep the shape of the S and stretch it until the sharpest bend fits
  const thick = Math.max(...ax.joints.map(j => { const J = plan.joints[j], c = plan.chains[J.chain]; return c.radiusAt(J.t) * Math.max(c.widthAt(J.t), c.heightAt(J.t)) }))
  const shape = (d.amplitude ?? 0.08) / (d.wavelength ?? 0.45)
  const lam = Math.max((d.wavelength ?? 0.45) * L, 4 * Math.PI * Math.PI * shape * 2.5 * thick), A = shape * lam
  const seed = (plan.genome?.seed ?? 1) + ':slither', wob = drift(seed + ':w'), amp = drift(seed + ':a'), sway = drift(seed + ':s'), hunt = drift(seed + ':h')
  // how far each joint's centre line sits above the belly
  const clear = ax.joints.map(j => { const J = plan.joints[j], c = plan.chains[J.chain]; return c.radiusAt(J.t) * c.heightAt(J.t) })
  const bind = ax.joints.map(j => plan.joints[j].pos)
  const head = plan.chains.find(c => c.role === 'head')
  const headLen = head ? Math.max(0, ...ax.joints.map((j, i) => plan.joints[j].chain === head.id ? ax.s[i] : 0)) : 0
  const raise = clamp(d.raise ?? 0, 0, 0.6), sLead = Math.min(L * 0.7, Math.max(headLen, raise * L))
  const lead = ax.s.findIndex(s => s >= sLead - 1e-9)
  // snakes reach well under half the top speed of a runner of their mass (Hirt and others 2017 for runners)
  if (motion.gears) {
    const top = topSpeed(massOf(plan), motion.gravity) * 0.4
    Object.assign(motion.gears, { walk: top * 0.25, trot: top * 0.55, run: top, slither: { top } })
  }
  const zLead = bind[lead][2], zMid = bind.reduce((a, p) => a + p[2], 0) / bind.length
  // the body lies on the head's path: no follow-through on it
  for (const c of plan.chains) if ((c.role === 'tail' || c.role === 'neck') && ax.joints.includes(c.tip) || c.role === 'neck' && ax.joints.includes(c.base)) claim(motion, c, { weight: 0, owner: 'slither' })

  // the trail: world x, z at fixed spacing, newest at `top`
  const step = L / 96, cap = Math.ceil(L * 1.7 / step) + 8, tx = new Float64Array(cap), tz = new Float64Array(cap)
  let top = 0, count = 0, phase = 0, live = [0, 0], ready = false
  const push = (x, z) => { top = (top + 1) % cap; tx[top] = x; tz[top] = z; count = Math.min(cap, count + 1) }
  const advance = (x, z) => {
    let px = tx[top], pz = tz[top], dd = Math.hypot(x - px, z - pz)
    while (dd >= step) { px += (x - px) * step / dd; pz += (z - pz) * step / dd; push(px, pz); dd = Math.hypot(x - px, z - pz) }
    live = [x, z]
  }
  /** Point on the trail s metres behind the live lead. */
  const at = s => {
    const d0 = Math.hypot(live[0] - tx[top], live[1] - tz[top])
    if (s <= d0 && d0 > 1e-9) { const f = s / d0; return [lerp(live[0], tx[top], f), lerp(live[1], tz[top], f)] }
    const k = (s - d0) / step, i = Math.floor(k), f = k - i
    if (i + 1 < count) {
      const a = (top - i + cap) % cap, b = (top - i - 1 + cap) % cap
      return [lerp(tx[a], tx[b], f), lerp(tz[a], tz[b], f)]
    }
    // past the end of the trail: carry on straight
    const a = (top - count + 1 + cap * 2) % cap, b = (top - count + 2 + cap * 2) % cap, e = s - d0 - (count - 1) * step
    const dx = tx[a] - tx[b], dz = tz[a] - tz[b], l = Math.hypot(dx, dz) || 1
    return [tx[a] + dx / l * e, tz[a] + dz / l * e]
  }
  const yaw = () => [Math.sin(state.heading), Math.cos(state.heading)]
  const leadAt = ph => {
    const [fx, fz] = yaw(), side = A * Math.sin(ph) * (1 + 0.15 * amp(ph * 0.21))
    const r = pose.root.pos
    return [r[0] + fz * side + fx * zLead, r[2] - fx * side + fz * zLead]
  }
  // lay a trail as if the body had already been travelling, so it starts in a natural S
  function seedTrail() {
    const [fx, fz] = yaw(), base = leadAt(phase)
    const back = (D, ph) => { const side = A * Math.sin(ph); return [base[0] - fx * D + fz * (side - A * Math.sin(phase)), base[1] - fz * D - fx * (side - A * Math.sin(phase))] }
    count = 0; top = 0
    const far = L * 1.6, fine = step / 4
    let p = back(far, phase - TAU * far / lam)
    tx[0] = p[0]; tz[0] = p[1]; count = 1
    for (let D = far - fine; D >= 0; D -= fine) { p = back(D, phase - TAU * D / lam); advance(p[0], p[1]) }
    advance(base[0], base[1])
    ready = true
  }

  const T = ax.joints.map(() => [0, 0, 0]), toRoot = (w, out) => {
    const r = pose.root.pos, v = qRotate(qInv(pose.root.q), [w[0] - r[0], w[1] - r[1], w[2] - r[2]])
    out[0] = v[0]; out[1] = v[1]; out[2] = v[2]
  }
  let cycle = 0, anchor = null, last = null, held = -1

  return {
    name: 'slither',
    update(dt) {
      const t = motion.time, speed = state.speed ?? 0
      // in water the swim layer has the body; start a fresh trail on the way out
      if ((state.swim ?? 0) > 0.5) { ready = false; anchor = null; last = null; return }
      if (mode === 'sidewind') return sidewind(dt, speed, t)
      if (mode === 'concertina') return concertina(dt, speed, t)
      if (!ready) seedTrail()
      // drifting rhythm: the S is never quite the same twice
      phase += TAU * speed * dt / lam * (1 + 0.12 * wob(t * 0.13))
      const p = leadAt(phase)
      if (Math.hypot(p[0] - live[0], p[1] - live[1]) > L * 0.5) { seedTrail() } else advance(p[0], p[1])
      // the body, from the lead back, on the trail and on the ground
      for (let i = lead; i < n; i++) {
        const q = at(ax.s[i] - sLead), g = motion.sample(q[0], q[1]).height
        const w = [q[0], g + clear[i], q[1]]
        toRoot(w, T[i])
      }
      // the front: head held steadier than the path, raised if asked
      const a0 = at(0), a1 = at(Math.min(step * 4, L * 0.05)), [fx, fz] = yaw()
      let dx = a0[0] - a1[0], dz = a0[1] - a1[1]; const dl = Math.hypot(dx, dz) || 1
      dx = lerp(dx / dl, fx, 0.55); dz = lerp(dz / dl, fz, 0.55)
      const rise = raise > 0 ? (d.rear ?? 1.2) : 0.08, sw = (d.sway ?? 1) * (raise > 0 ? 0.25 : 0.05)
      const turnA = sw * sway(t * 0.35) + sw * 0.6 * hunt(t * 0.9) * smoothstep(0.2, 0, speed / L)
      const c = Math.cos(turnA), s = Math.sin(turnA), hx = dx * c + dz * s, hz = -dx * s + dz * c, hl = Math.hypot(hx, hz) || 1
      const lw = [live[0], 0, live[1]], g0 = motion.sample(live[0], live[1]).height
      let px = lw[0], py = 0, pz = lw[2], prevS = sLead
      for (let i = lead - 1; i >= 0; i--) {
        const ds = prevS - ax.s[i], mid = (sLead - (prevS + ax.s[i]) / 2) / Math.max(sLead, 1e-9)
        // pitch rises then levels so the head ends horizontal
        const al = rise * Math.pow(Math.sin(Math.PI * clamp(mid)), 0.8) * (raise > 0 ? 1 : 0.4)
        px += hx / hl * Math.cos(al) * ds; pz += hz / hl * Math.cos(al) * ds; py += Math.sin(al) * ds
        const ground = raise > 0 ? g0 : motion.sample(px, pz).height
        toRoot([px, ground + clear[i] + py, pz], T[i])
        prevS = ax.s[i]
      }
      fitAxis(pose, ax, T)
    }
  }

  // Sidewinding: the body lies across the line of travel; a horizontal and a vertical wave a quarter
  // cycle apart lift each part as it crosses, so the resting parts stay put.
  function sidewind(dt, speed, t) {
    const lamS = lam * 1.4, ang = 1.0, Aw = A * 1.3, H = 0.07 * L
    phase += TAU * speed * dt / lamS * 1.6 * (1 + 0.08 * wob(t * 0.2))
    const c = Math.cos(ang), s = Math.sin(ang), mid = ax.s.map(x => x - L / 2)
    for (let i = 0; i < n; i++) {
      const u = ax.s[i] / lamS * TAU - phase, x = Aw * Math.sin(u), y = H * Math.max(0, Math.cos(u)) ** 1.5
      // body line across the travel direction
      const bz = -mid[i], lx = x, lz = bz
      const wx = lx * c + lz * s, wz = -lx * s + lz * c
      const r = pose.root.pos, [fx, fz] = yaw(), gx = r[0] + fz * wx + fx * wz, gz = r[2] - fx * wx + fz * wz
      toRoot([gx, motion.sample(gx, gz).height + clear[i] + y, gz], T[i])
    }
    fitAxis(pose, ax, T)
  }

  // Concertina: alternately the rear and the front bunch into holding folds while the other part moves.
  function concertina(dt, speed, t) {
    const lamC = lam * 0.6, folds = 0.9, ext = 0.2
    // one cycle moves the body by about the difference between bunched and stretched halves
    const gain = Math.max(L * 0.5 * (bunched(ext) - bunched(folds)), L * 0.05)
    const r = pose.root.pos, [fx, fz] = yaw()
    // keep the body centred on the travel position by running slightly faster or slower
    let err = 0, ex = 0, ez = 0
    if (last) {
      let cx = 0, cz = 0; for (const p of last) { cx += p[0]; cz += p[1] }
      ex = r[0] + fx * zMid - cx / n; ez = r[2] + fz * zMid - cz / n; err = (ex * fx + ez * fz) / L
    }
    cycle += speed * dt / gain * clamp(1 + 2 * err, 0.3, 3) * (1 + 0.1 * wob(t * 0.3))
    const c = cycle - Math.floor(cycle), front = c < 0.5
    const fr = front ? lerp(folds, ext, smoothstep(0, 0.5, c)) : lerp(ext, folds, smoothstep(0.5, 1, c))
    const rr = front ? folds : lerp(folds, ext, Math.sin(Math.PI * smoothstep(0.5, 1, c)))
    const pos = [[0, 0]]
    for (let i = 1; i < n; i++) {
      const u = ax.s[i] / L, th = lerp(fr, rr, smoothstep(0.35, 0.65, u)) * Math.sin(TAU * ax.s[i] / lamC), ds = ax.s[i] - ax.s[i - 1]
      pos.push([pos[i - 1][0] + Math.sin(th) * ds, pos[i - 1][1] - Math.cos(th) * ds])
    }
    // the folds lean the body a little off its line; turn it so head and tail lie on the heading
    {
      const cx = pos[n - 1][0] - pos[0][0], cz = pos[n - 1][1] - pos[0][1], a = Math.atan2(cx, -cz), ca = Math.cos(a), sa = Math.sin(a)
      for (const p of pos) { const x = p[0], z = p[1]; p[0] = x * ca + z * sa; p[1] = -x * sa + z * ca }
    }
    // the holding end stays where it is in the world
    const hold = front ? n - 1 : 0
    if (!last || hold !== held || Math.hypot(last[hold][0] - r[0], last[hold][1] - r[2]) > L * 2) {
      if (last && Math.hypot(last[hold][0] - r[0], last[hold][1] - r[2]) <= L * 2) anchor = last[hold]
      else {
        let cx = 0, cz = 0; for (const p of pos) { cx += p[0]; cz += p[1] }
        const bx = pos[hold][0] - cx / n, bz = pos[hold][1] - cz / n + zLead
        anchor = [r[0] + fz * bx + fx * bz, r[2] - fx * bx + fz * bz]
      }
      held = hold
    }
    // asked to go faster than folds can carry it: the holding part slides rather than fall behind
    const off = Math.hypot(ex, ez) / L, over = off > 0.25 ? (off - 0.25) / off * Math.min(1, dt * 6) : 0
    if (over) anchor = [anchor[0] + ex * over, anchor[1] + ez * over]
    last = last ?? pos.map(() => [0, 0])
    for (let i = 0; i < n; i++) {
      const bx = pos[i][0] - pos[hold][0], bz = pos[i][1] - pos[hold][1]
      const gx = anchor[0] + fz * bx + fx * bz, gz = anchor[1] - fx * bx + fz * bz
      last[i] = [gx, gz]
      toRoot([gx, motion.sample(gx, gz).height + clear[i], gz], T[i])
    }
    fitAxis(pose, ax, T)
  }
  function bunched(a) { let z = 0; for (let k = 0; k < 64; k++) z += Math.cos(a * Math.sin(TAU * k / 64)) / 64; return z }
}
