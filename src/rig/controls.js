// The control rig: a few dozen named numbers that are all zero at rest and
// mean the same thing on every creature. Animate these, never raw joints.
//
//   const rig = describeControls(plan)          // what there is, units, safe ranges
//   applyControls(pose, { 'spine.arch': 0.3, 'jaw.open': 0.5, 'foot.fore.L.lift': 0.1 })
//   applyControls(motion, { 'head.aim.yaw': 0.6 })   // added on top of procedural motion
//
// Values are addressed `control.channel`. A control with one channel is addressed by
// its name alone ('jaw.open', 'breath'). Nested objects work too: { spine: { arch: 0.3 } }.
// A string such as '60%' means that share of the safe range in the sign's direction.

import { Pose } from '../motion/pose.js'
import { sub, add, dot, cross, len, norm, perp, scale, clamp, qAxis, qMul, qInv, qRotate, qNorm } from '../core/math.js'
import { clampJoints, clampRotation, qAngle, boneDir } from './limits.js'
import { solveLimb, bendAxes } from './ik.js'
import { shortName, boneNames } from './names.js'
import { playRecipe } from './recipe.js'

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]
const ch = (key, unit, min, max, about) => ({ key, unit, min, max, about })

/** Bind axes of the bone that starts at chain.joints[k]. Rotating about `lift` by +a moves its tip towards `up`. */
function boneAxes(plan, chain, k) {
  const J = chain.joints, i = Math.min(k, J.length - 2)
  const dir = norm(sub(plan.joints[J[i + 1]].pos, plan.joints[J[i]].pos)), up = perp(chain.up, dir)
  return { dir, up, lift: norm(cross(dir, up)), toward: v => norm(cross(dir, perp(v, dir))) }
}
const towardAxis = (dir, v) => norm(cross(dir, perp(v, dir)))
const bones = chain => chain.joints.slice(0, -1)
const chainDir = (plan, c) => norm(sub(plan.joints[c.tip].pos, plan.joints[c.base].pos))

/** The direction from the middle of the parent chain out to this chain's root, square to the chain. */
function outward(plan, c) {
  const p = plan.chains[c.parent], base = plan.joints[c.base].pos, dir = chainDir(plan, c)
  if (!p) return null
  const v = sub(base, p.point(c.at)), o = sub(v, scale(dir, dot(v, dir)))
  return len(o) > 1e-3 * plan.size ? norm(o) : null
}

function rootChainMid(plan) {
  const c = plan.chains[0], J = c.joints
  return J[Math.floor((J.length - 1) / 2)]
}

/**
 * Build the control rig of a plan. Cached per plan; use describeControls for the public view.
 */
export class Rig {
  constructor(plan) {
    this.plan = plan
    this.names = boneNames(plan)
    this.controls = []
    this.channels = new Map()
    this.dirs = plan.joints.map(j => boneDir(plan, j.id))
    this.bends = new Map()
    this.limbs = []
    this.#build()
    this.ranged = false
  }

  #add(control) {
    if (this.controls.some(c => c.name === control.name)) { let i = 2; while (this.controls.some(c => c.name === `${control.name}${i}`)) i++; control.name += i }
    control.joints = [...new Set(control.joints ?? control.chains?.flatMap(c => bones(c)) ?? [])]
    control.chainNames = control.chains?.map(c => c.name) ?? []
    for (const c of control.channels) {
      c.address = c.key ? `${control.name}.${c.key}` : control.name
      c.control = control
      c.natural = [c.min, c.max]
      this.channels.set(c.address, c)
    }
    this.controls.push(control)
  }

  #build() {
    const { plan } = this, size = plan.size, role = r => plan.chains.filter(c => c.role === r)
    const contacts = new Map(plan.contacts.map(f => [f.chain, f]))
    const hipH = plan.contacts.length ? plan.contacts.reduce((s, f) => s + plan.joints[plan.chains[f.chain].base].pos[1], 0) / plan.contacts.length : size * 0.25
    this.hipH = hipH
    const turn = (ctx, j, axis, a) => { if (a) { ctx.pose.turn(j, qAxis(axis, a)); ctx.touched.add(j) } }
    this.turn = turn

    // body: the whole creature about its middle, feet stay planted
    const root = plan.chains[0].base, mid = rootChainMid(plan)
    this.#add({
      name: 'body', about: 'Move and turn the whole body about its middle. Planted feet stay where they are, so body.y below 0 is a crouch.',
      joints: [root],
      channels: [
        ch('x', 'm', -0.3 * hipH, 0.3 * hipH, '+ shifts the body to its left'), ch('y', 'm', -0.45 * hipH, 0.2 * hipH, '+ raises, - crouches'),
        ch('z', 'm', -0.3 * hipH, 0.3 * hipH, '+ shifts forward'), ch('yaw', 'rad', -0.6, 0.6, '+ turns to its left'),
        ch('pitch', 'rad', -0.45, 0.45, '+ raises the front'), ch('roll', 'rad', -0.35, 0.35, '+ raises the left side')],
      run(ctx, v) {
        const { pose } = ctx
        const R = qNorm(qMul(qAxis(Y, v.yaw ?? 0), qMul(qAxis([-1, 0, 0], v.pitch ?? 0), qAxis(Z, v.roll ?? 0))))
        const o = root * 3, P0 = [pose.offset[o] + pose.p[o], pose.offset[o + 1] + pose.p[o + 1], pose.offset[o + 2] + pose.p[o + 2]]
        const C = qRotate(qInv(pose.root.q), sub(pose.worldP(mid), pose.root.pos))
        const moved = add(add(C, qRotate(R, sub(P0, C))), [v.x ?? 0, v.y ?? 0, v.z ?? 0])
        pose.move(root, sub(moved, P0))
        pose.turn(root, R)
        ctx.touched.add(root); ctx.moved = true
      }
    })

    // spine: S-curves spread along the back, with the hips answering the shoulders
    const spines = role('spine').filter(c => c.joints.length > 2)
    if (spines.length) this.#add({
      name: 'spine', about: 'Curve the back. Spread along every spine bone; the hips counter-turn so the body keeps its line.',
      chains: spines,
      channels: [ch('bend', 'rad', -0.7, 0.7, '+ curves the front of the body to its left'), ch('arch', 'rad', -0.6, 0.6, '+ humps the back up, - sags it'),
        ch('twist', 'rad', -0.4, 0.4, '+ rolls the shoulders left side up against the hips')],
      run(ctx, v) {
        for (const c of spines) {
          const B = bones(c), m = B.length
          B.forEach((j, k) => {
            const a = boneAxes(plan, c, k), w = k === 0 ? -0.5 : 1 / Math.max(1, m - 1)
            turn(ctx, j, a.toward(X), (v.bend ?? 0) * w)
            turn(ctx, j, a.lift, -(v.arch ?? 0) * w)
            turn(ctx, j, a.dir, (v.twist ?? 0) * w)
          })
        }
        ctx.moved = true
      }
    })

    const spread = (name, chains, about, channels, axisFor) => chains.length && this.#add({
      name, about, chains, channels,
      run(ctx, v) {
        for (const c of chains) {
          const B = bones(c)
          B.forEach((j, k) => { for (const chn of channels) { const x = v[chn.key]; if (x) { const [axis, w] = axisFor(c, k, B.length, chn.key); turn(ctx, j, axis, x * w) } } })
        }
        ctx.moved = true
      }
    })

    // neck
    const necks = role('neck')
    spread('neck', necks, 'Bend the neck, spread evenly over its bones. The head rides on the end.',
      [ch('bend', 'rad', -0.9, 0.9, '+ swings the head to its left'), ch('lift', 'rad', -0.8, 0.8, '+ raises the head'), ch('twist', 'rad', -0.5, 0.5, '+ rolls the neck left side up')],
      (c, k, m, key) => { const a = boneAxes(plan, c, k); return [key === 'bend' ? a.toward(X) : key === 'lift' ? a.lift : a.dir, 1 / m] })

    // head
    const heads = role('head')
    if (heads.length) {
      const head = heads[0], hb = head.base
      this.#add({
        name: 'head', about: 'Turn the head alone on the end of the neck.', joints: [hb], chains: [head],
        channels: [ch('turn', 'rad', -0.7, 0.7, '+ turns to its left'), ch('nod', 'rad', -0.6, 0.6, '+ tips the chin down'), ch('tilt', 'rad', -0.5, 0.5, '+ raises the left side')],
        run(ctx, v) { turn(ctx, hb, Y, v.turn ?? 0); turn(ctx, hb, X, v.nod ?? 0); turn(ctx, hb, Z, v.tilt ?? 0) }
      })
      const aimNeck = necks.flatMap(c => bones(c))
      this.#add({
        name: 'head.aim', about: 'Look somewhere. Spread over the neck and head the way an animal looks, most of it in the head.',
        joints: [...aimNeck, hb],
        channels: [ch('yaw', 'rad', -1.3, 1.3, '+ looks to its left'), ch('pitch', 'rad', -0.8, 0.8, '+ looks up')],
        run(ctx, v) {
          const wn = aimNeck.length ? 0.55 / aimNeck.length : 0, wh = aimNeck.length ? 0.45 : 1
          for (const j of aimNeck) { turn(ctx, j, Y, (v.yaw ?? 0) * wn); turn(ctx, j, [-1, 0, 0], (v.pitch ?? 0) * wn) }
          turn(ctx, hb, Y, (v.yaw ?? 0) * wh); turn(ctx, hb, [-1, 0, 0], (v.pitch ?? 0) * wh)
        }
      })
    }

    // jaws open away from the middle of the head, so split jaws open like a flower
    const jaws = role('jaw')
    if (jaws.length) {
      const axes = jaws.map(c => {
        const dir = chainDir(plan, c), h = plan.chains[c.parent] ?? heads[0]
        let open = scale(perp(h ? h.up : Y, dir), -1)
        if (h) {
          const a = h.point(0), b = h.point(1), ax = norm(sub(b, a)), m = c.point(0.5), v = sub(m, a), off = sub(v, scale(ax, dot(v, ax)))
          const o = sub(off, scale(dir, dot(off, dir)))
          if (len(o) > 0.02 * h.radiusAt(0.5)) open = norm(o)
        }
        return norm(cross(dir, open))
      })
      this.#add({
        name: 'jaw.open', about: 'Open the mouth. 0 is the closed resting mouth.', chains: jaws, joints: jaws.map(c => c.base),
        channels: [ch('', 'rad', 0, 0.8, '+ opens')],
        run(ctx, v) { jaws.forEach((c, i) => turn(ctx, c.base, axes[i], v[''] ?? 0)) }
      })
    }

    // tail: lift at the root, curl growing towards the tip, sway along it
    const tails = role('tail')
    if (tails.length) this.#add({
      name: 'tail', about: 'Pose the tail. Curl grows towards the tip; lift turns it at the root.', chains: tails,
      channels: [ch('curl', 'rad', -1.6, 1.6, '+ curls the tip up and over'), ch('sway', 'rad', -1, 1, '+ swings it to its left'), ch('lift', 'rad', -0.6, 0.7, '+ raises it at the root')],
      run(ctx, v) {
        for (const c of tails) {
          const B = bones(c), m = B.length, total = (m * (m + 1)) / 2, sw = B.reduce((s, _, k) => s + Math.sqrt(k + 1), 0)
          B.forEach((j, k) => {
            const a = boneAxes(plan, c, k)
            turn(ctx, j, a.lift, (v.curl ?? 0) * (k + 1) / total + (k === 0 ? v.lift ?? 0 : 0))
            turn(ctx, j, a.toward(X), (v.sway ?? 0) * Math.sqrt(k + 1) / sw)
          })
        }
        ctx.moved = true
      }
    })

    // feet and hands: IK goals, solved after everything above has moved
    for (const c of plan.chains) {
      const contact = contacts.get(c.id)
      if (!contact && c.role !== 'leg' && c.role !== 'arm') continue
      const kind = contact || c.role === 'leg' ? 'foot' : 'hand', L = bones(c).reduce((s, j, k) => s + len(sub(plan.joints[c.joints[k + 1]].pos, plan.joints[j].pos)), 0)
      const limb = { chain: c, contact, kind, bends: bendAxes(plan, c), length: L }
      this.limbs.push(limb)
      const s = shortName(c) || c.name
      this.#add({
        name: `${kind}.${s}`, about: kind === 'foot'
          ? `IK goal for the ${c.name} foot, measured from where it stands. A planted foot stays put when the body moves.`
          : `IK goal for the ${c.name} hand, measured from where it is.`,
        chains: [c], limb,
        channels: [ch('lift', 'm', kind === 'foot' ? 0 : -0.4 * L, 0.45 * L, '+ raises it'), ch('forward', 'm', -0.35 * L, 0.35 * L, '+ moves it forward'),
          ch('out', 'm', -0.25 * L, 0.3 * L, '+ moves it away from the midline'), ch('roll', 'rad', -0.5, 0.9, kind === 'foot' ? '+ lifts the heel, - lifts the toe' : '+ flexes the wrist up'),
          ch('yaw', 'rad', -0.5, 0.5, '+ turns the toe outward')],
        run() { }
      })
      limb.control = this.controls.at(-1)
    }

    // wings
    for (const c of role('wing')) {
      const dir = chainDir(plan, c), flap = towardAxis(dir, Y), sweep = towardAxis(dir, Z), tw = scale(dir, dot(dir, [-1, 0, 0]) >= 0 ? 1 : -1)
      const B = bones(c), s = shortName(c) || (c.side > 0 ? 'L' : c.side < 0 ? 'R' : c.name)
      this.#add({
        name: `wing.${s}`, about: `The ${c.name} wing. Flap and sweep turn it at the shoulder; fold closes it against the body.`, chains: [c],
        channels: [ch('fold', 'fraction', 0, 1, '1 folds it fully back along the body'), ch('sweep', 'rad', -0.8, 0.8, '+ swings the tip forward'),
          ch('flap', 'rad', -1, 1.1, '+ raises the tip'), ch('twist', 'rad', -0.6, 0.6, '+ raises the leading edge')],
        run(ctx, v) {
          const f = v.fold ?? 0
          turn(ctx, B[0], flap, (v.flap ?? 0) - 0.15 * f)
          turn(ctx, B[0], sweep, (v.sweep ?? 0) - 0.45 * f)
          turn(ctx, B[0], tw, v.twist ?? 0)
          for (let k = 1; k < B.length && f; k++) { const a = boneAxes(plan, c, k); turn(ctx, B[k], a.toward(k % 2 ? [0, 0, -1] : Z), f * (k % 2 ? 1.7 : 2.3)) }
        }
      })
    }

    // tentacles: curl, sway and reach (straighten or coil the bind curve)
    role('tentacle').forEach((c, i) => {
      const B = bones(c), bends = bendAxes(plan, c), s = shortName(c) || String(i)
      this.#add({
        name: `tentacle.${s}`, about: `The ${c.name} tentacle. Curl grows towards the tip.`, chains: [c],
        channels: [ch('curl', 'rad', -2.5, 2.5, '+ coils towards its upper side'), ch('sway', 'rad', -1.5, 1.5, '+ swings to its left'),
          ch('reach', 'fraction', -1, 1, '+1 straightens it, -1 doubles its resting curl')],
        run(ctx, v) {
          const m = B.length, total = B.reduce((t, _, k) => t + (k + 1) ** 0.7, 0)
          B.forEach((j, k) => {
            const a = boneAxes(plan, c, k), w = (k + 1) ** 0.7 / total
            turn(ctx, j, a.lift, (v.curl ?? 0) * w); turn(ctx, j, a.toward(X), (v.sway ?? 0) * 1 / m)
            if (v.reach && bends[k]) turn(ctx, j, bends[k].axis, -v.reach * bends[k].angle)
          })
        }
      })
    })

    // fins, crests, ears, antennae, stalks: one control each for the whole set, mirrored
    const flare = (name, chains, about, extra = []) => chains.length && this.#add({
      name, about, chains,
      channels: [ch('flare', 'rad', -0.4, 0.8, '+ spreads them away from the body'), ch('sweep', 'rad', -0.6, 0.6, '+ swings the tips back'), ...extra],
      run(ctx, v) {
        for (const c of chains) {
          const dir = chainDir(plan, c), o = outward(plan, c), fa = o ? towardAxis(dir, o) : boneAxes(plan, c, 0).lift, sa = towardAxis(dir, [0, 0, -1])
          const B = bones(c)
          B.forEach((j, k) => { const w = k === 0 ? 0.6 : 0.4 / Math.max(1, B.length - 1); turn(ctx, j, fa, (v.flare ?? 0) * w); turn(ctx, j, sa, (v.sweep ?? 0) * w) })
        }
      }
    })
    flare('fin', role('fin'), 'Every fin at once: spread them out or lay them back.')
    flare('crest', plan.chains.filter(c => c.role === 'frill' || /crest|hood|sail/i.test(c.name)), 'Crests, hoods and frills: raise them to display or lay them flat.')
    const lifted = (name, chains, about) => chains.length && this.#add({
      name, about, chains,
      channels: [ch('perk', 'rad', -0.6, 0.6, '+ raises the tips'), ch('spread', 'rad', -0.5, 0.6, '+ swings them away from the midline')],
      run(ctx, v) {
        for (const c of chains) {
          const dir = chainDir(plan, c), side = c.side || 1, pa = towardAxis(dir, Y), sa = towardAxis(dir, [side, 0, 0]), B = bones(c)
          B.forEach((j, k) => { const w = k === 0 ? 0.7 : 0.3 / Math.max(1, B.length - 1); turn(ctx, j, pa, (v.perk ?? 0) * w); turn(ctx, j, sa, (v.spread ?? 0) * w) })
        }
      }
    })
    lifted('ear', role('ear'), 'Both ears: prick them up or swing them out.')
    lifted('antenna', role('antenna'), 'Antennae and feelers.')
    lifted('stalk', role('stalk'), 'Eye stalks.')
    spread('trunk', role('trunk'), 'Trunks and probosces. Curl grows towards the tip.',
      [ch('curl', 'rad', -2, 2, '+ curls the tip towards its upper side'), ch('sway', 'rad', -1, 1, '+ swings it to its left'), ch('lift', 'rad', -0.6, 0.8, '+ raises it from the root')],
      (c, k, m, key) => { const a = boneAxes(plan, c, k); return key === 'curl' ? [a.lift, (k + 1) / (m * (m + 1) / 2)] : key === 'sway' ? [a.toward(X), 1 / m] : [a.lift, k === 0 ? 1 : 0] })

    // channels that are not bones
    this.#add({ name: 'lids', about: 'Close the eyelids. 1 is shut.', joints: [], channels: [ch('', 'fraction', 0, 1, '+ closes')], run(ctx, v) { ctx.pose.blink = Math.max(ctx.pose.blink, clamp(v[''] ?? 0)) } })
    const chest = spines.flatMap(c => bones(c).slice(Math.floor(c.joints.length / 3)))
    this.#add({
      name: 'breath', about: 'Fill or empty the chest. Swells the front of the trunk.', joints: [], channels: [ch('', 'fraction', -1, 1, '+ breathes in')],
      run(ctx, v) { const b = v[''] ?? 0; for (const j of chest) ctx.pose.s[j] *= 1 + 0.045 * b; ctx.pose.breath = clamp(ctx.pose.breath + Math.max(0, b)) }
    })
    this.#add({ name: 'glow', about: 'Brighten the bioluminescent organs and markings.', joints: [], channels: [ch('', 'fraction', 0, 1, '+ brighter')], run(ctx, v) { ctx.pose.glow = clamp(ctx.pose.glow + (v[''] ?? 0)) } })
  }

  /** Turn any accepted value form into { address: number }. Throws on unknown addresses when strict. */
  resolve(values, { strict = false } = {}) {
    const flat = {}, unknown = []
    const put = (k, v) => {
      let c = this.channels.get(k)
      if (!c) { const ctl = this.controls.find(x => x.name === k); if (ctl && typeof v !== 'object') c = ctl.channels[0] }
      if (!c) { unknown.push(k); return }
      if (typeof v === 'string' && v.trim().endsWith('%')) { const p = parseFloat(v) / 100; v = p >= 0 ? p * c.max : -p * c.min }
      v = Number(v)
      if (!Number.isFinite(v)) throw new TypeError(`${k}: expected a number, got ${JSON.stringify(v)}`)
      flat[c.address] = (flat[c.address] ?? 0) + v
    }
    for (const [k, v] of Object.entries(values ?? {})) {
      if (v && typeof v === 'object' && !Array.isArray(v)) for (const [c, x] of Object.entries(v)) put(c ? `${k}.${c}` : k, x)
      else put(k, v)
    }
    if (unknown.length && strict) throw new RangeError(`Unknown control ${unknown.map(u => `"${u}"`).join(', ')}. ${this.suggest(unknown[0])}`)
    return { values: flat, unknown }
  }

  suggest(name) {
    const head = String(name).split('.')[0], near = [...this.channels.keys()].filter(a => a.startsWith(head))
    return near.length ? `Did you mean ${near.slice(0, 8).join(', ')}?` : `This creature has: ${this.controls.map(c => c.name).join(', ')}.`
  }

  /**
   * Apply control values to a pose that already holds a motion result (or the rest pose).
   * Returns { clamped (radians removed by joint limits), miss (metres a foot is off its goal), unknown }.
   */
  apply(pose, values, { ground = () => 0, strict = false, limit = true } = {}) {
    const { values: flat, unknown } = this.resolve(values, { strict })
    const report = { clamped: 0, miss: 0, unknown, values: flat }
    const per = new Map()
    for (const [a, v] of Object.entries(flat)) {
      if (!v) continue
      const c = this.channels.get(a), x = limit ? clamp(v, c.min, c.max) : v
      if (x !== v) report.limited = [...(report.limited ?? []), a]
      const o = per.get(c.control) ?? per.set(c.control, {}).get(c.control)
      o[c.key] = (o[c.key] ?? 0) + x
    }
    pose.fk()
    if (!per.size) return report
    const groundAt = (x, z) => { const g = ground(x, z); return typeof g === 'number' ? g : g?.height ?? 0 }
    const ctx = { pose, touched: new Set(), moved: false }
    const ref = this.limbs.map(l => {
      const J = l.chain.joints, n = J.length - 1, tip = pose.worldP(J[n]), ankle = pose.worldP(J[Math.max(0, n - 1)])
      const r = l.contact?.radius ?? 0
      return { tip, ankle, foot: sub(tip, ankle), footQ: pose.worldQ(J[Math.max(0, n - 1)]), planted: !!l.contact && tip[1] - groundAt(tip[0], tip[2]) <= r * 1.6 + 0.004 * this.plan.size }
    })
    for (const [control, v] of per) control.run(ctx, v)
    if (limit) report.clamped = clampJoints(pose, ctx.touched, this.dirs)
    pose.fk()
    this.limbs.forEach((l, i) => {
      const v = per.get(l.control) ?? {}, own = Object.values(v).some(Boolean), r = ref[i]
      if (!own && !(r.planted && ctx.moved)) return
      const J = l.chain.joints, n = J.length - 1, side = l.chain.side || 1
      const off = qRotate(pose.root.q, [(v.out ?? 0) * side, v.lift ?? 0, v.forward ?? 0])
      const ankle = J[Math.max(0, n - 1)]
      let foot = r.planted ? r.foot : sub(pose.worldP(J[n]), pose.worldP(ankle)), footQ = r.planted ? r.footQ : pose.worldQ(ankle)
      let base = r.planted ? r.tip : pose.worldP(J[n])
      const roll = v.roll ?? 0, yaw = v.yaw ?? 0
      if (roll) {
        const h = norm([foot[0], 0, foot[2]]), R = qAxis(norm(cross(Y, h)), roll)
        if (roll < 0 && r.planted) { const heel = sub(base, foot); foot = qRotate(R, foot); base = add(heel, foot) }
        else foot = qRotate(R, foot)
        footQ = qMul(R, footQ)
      }
      if (yaw) { const R = qAxis(Y, yaw * side); foot = qRotate(R, foot); footQ = qMul(R, footQ) }
      const goal = add(base, off), floor = groundAt(goal[0], goal[2]) + (l.contact?.radius ?? 0.004 * this.plan.size)
      if (goal[1] < floor) goal[1] = floor
      const miss = solveLimb(pose, l.chain, goal, { footQ: n >= 2 ? footQ : null, bends: l.bends })
      if (limit) {
        const c = clampJoints(pose, bones(l.chain), this.dirs)
        report.clamped = Math.max(report.clamped, c)
        if (c) pose.fk()
      }
      report.miss = Math.max(report.miss, c0(miss, pose, J[n], goal))
    })
    return report
  }

  /** Work out the safe range of every channel from joint limits and leg reach. Runs once per plan. */
  measure() {
    if (this.ranged) return this
    this.ranged = true
    const pose = new Pose(this.plan), tol = 0.004 * this.plan.size
    const ok = (a, v) => {
      pose.reset()
      const r = this.apply(pose, { [a]: v }, { limit: false })
      if (r.miss > tol) return false
      for (const j of pose.plan.joints) {
        if (!j.limit) continue
        const q = pose.get(j.id), rest = pose.restQ.subarray(j.id * 4, j.id * 4 + 4)
        if (Math.abs(q[0] - rest[0]) + Math.abs(q[1] - rest[1]) + Math.abs(q[2] - rest[2]) + Math.abs(q[3] - rest[3]) < 1e-9) continue
        if (clampedOf(q, j.limit, this.dirs[j.id]) > 0.01) return false
      }
      return true
    }
    for (const [a, c] of this.channels) {
      if (!c.control.joints.length && !c.control.limb) continue
      for (const end of ['min', 'max']) {
        const far = c.natural[end === 'min' ? 0 : 1]
        if (!far || ok(a, far)) continue
        let lo = 0, hi = far
        for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (ok(a, m)) lo = m; else hi = m }
        c[end] = Math.round(lo * 1000) / 1000
      }
    }
    return this
  }
}

const clampedOf = (q, lim, dir) => qAngle(q, clampRotation(q, lim, dir))
const c0 = (miss, pose, j, goal) => Math.max(miss, len(sub(pose.worldP(j), goal)))

const cache = new WeakMap()
/** The rig of a plan, built once. */
export function rigFor(plan) {
  let r = cache.get(plan)
  if (!r) cache.set(plan, r = new Rig(plan))
  return r
}

/**
 * Every control of a creature, for people and agents to read.
 * Each channel has an address, a unit, a safe range (from joint limits and leg reach) and what + means.
 * @param {object} plan BodyPlan
 * @returns {{ creature: object, axes: string, controls: object[] }}
 */
export function describeControls(plan) {
  const rig = rigFor(plan).measure()
  return {
    creature: { clade: plan.clade, size: plan.size, joints: plan.joints.length },
    axes: 'Creature space: +x is the creature\'s left, +y up, +z forward. Angles in radians, lengths in metres. Every value is 0 at rest.',
    controls: rig.controls.map(c => ({
      name: c.name, about: c.about, chains: c.chainNames, bones: c.joints.map(j => rig.names[j]),
      channels: c.channels.map(x => ({ address: x.address, unit: x.unit, min: round(x.min), max: round(x.max), plus: x.about }))
    }))
  }
}
const round = x => Math.round(x * 1000) / 1000

/** Every channel at zero: { address: 0 }. */
export function zeroControls(plan) {
  return Object.fromEntries([...rigFor(plan).channels.keys()].map(a => [a, 0]))
}

/**
 * Apply control values.
 * - To a Pose: composes on top of whatever the pose holds (a motion result, or rest after pose.reset()).
 *   Returns a report { clamped, miss, unknown }.
 * - To a Motion: stores the values and applies them after the procedural layers on every update, until
 *   replaced. Pass {} to clear. Returns the motion.
 * Joint limits always hold and planted feet stay on the ground.
 * @param {object} target  Pose or Motion
 * @param {object} values  { 'spine.arch': 0.2, 'jaw.open': '50%', foot: ... }
 * @param {{ ground?: Function, strict?: boolean }} [opts]
 */
export function applyControls(target, values, opts = {}) {
  if (target && target.pose && typeof target.update === 'function') {
    hook(target)
    target.controls = values ?? {}
    target.update(0)
    return target
  }
  return rigFor(target.plan).apply(target, values, opts)
}

/**
 * Make a Motion apply its control values and recipes after its own layers, and let
 * motion.play take a recipe object as well as an action name. Idempotent.
 * Recipes are added by src/rig/recipe.js through motion.rigLayers.
 */
export function hook(motion) {
  if (motion.rigHooked) return motion
  const update = motion.update.bind(motion), rig = rigFor(motion.plan)
  motion.rigHooked = true
  motion.controls ??= {}
  motion.rigLayers ??= []
  // motion.play also takes a recipe object: { name, steps: [...] }
  const play = motion.play?.bind(motion)
  motion.play = (what, opts) => {
    if (what && typeof what === 'object') return playRecipe(motion, what, opts).finished
    if (play) return play(what, opts)
    return Promise.reject(new RangeError(`This motion has no actions layer; pass a recipe object { steps: [...] }`))
  }
  motion.update = (dt, input) => {
    update(dt, input)
    let values = motion.controls
    if (motion.rigLayers.length) {
      values = { ...rig.resolve(values).values }
      for (const layer of [...motion.rigLayers]) for (const [a, v] of Object.entries(layer.sample(dt))) values[a] = (values[a] ?? 0) + v
    }
    motion.rigReport = rig.apply(motion.pose, values, { ground: (x, z) => motion.sample(x, z).height })
    return motion.pose
  }
  return motion
}

