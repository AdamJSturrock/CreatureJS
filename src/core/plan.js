// The BodyPlan is the one contract in CreatureJS. A clade writes a plan with
// this builder. The mesher, the rig, the skin and the motion only read plans.
//
// Space: metres, right-handed. +Y up, +Z forward (the way three.js lookAt and
// glTF point a model), +X is the creature's LEFT.
// Every joint has an identity rotation in bind pose.

import { add, sub, scale, mad, dot, cross, dist, norm, perp, sampleList, sampleCurve, clamp, TAU } from './math.js'

/** Chain roles the motion system understands. Others are allowed and stay passive. */
export const ROLES = ['spine', 'neck', 'head', 'jaw', 'tail', 'leg', 'arm', 'wing', 'digit', 'fin',
  'tentacle', 'antenna', 'ear', 'stalk', 'lid', 'bell', 'frill', 'trunk', 'shell']

export class Chain {
  constructor(id, spec) {
    Object.assign(this, spec)
    this.id = id
  }
  /** Position on the centre line. t runs 0 to 1 by control point. */
  point(t) {
    if (this.hinge) {
      const n = this.points.length - 1, x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x))
      const a = this.points[i], b = this.points[i + 1], f = x - i
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
    }
    return sampleCurve(this.points, t)
  }
  /** Direction of travel from base to tip. */
  dir(t) { const e = 0.01; return norm(sub(this.point(clamp(t + e)), this.point(clamp(t - e)))) }
  radiusAt(t) { return sampleList(this.radius, t) }
  widthAt(t) { return sampleList(this.width, t) }
  heightAt(t) { return sampleList(this.height, t) }
  /** Local axes: `dir` along the chain, `up` at theta 0, `side` at theta +90 degrees. */
  frame(t) {
    const dir = this.dir(t), up = perp(this.up, dir)
    let side = cross(up, dir)
    const m = Math.abs(side[0]) > 0.5 ? side[0] : Math.abs(side[2]) > 0.5 ? side[2] : side[1]
    if (m < 0) side = scale(side, -1)
    return { pos: this.point(t), dir, up, side }
  }
  /** Where the flesh ends, ignoring blends and muscles. Good enough to place masses. */
  skin(t, theta = 0, lift = 1) {
    const f = this.frame(t), r = this.radiusAt(t) * lift
    const c = Math.cos(theta) * this.heightAt(t) * r, s = Math.sin(theta) * this.widthAt(t) * r
    return mad(mad(f.pos, f.up, c), f.side, s)
  }
  /** Index into `joints` of the bone that owns parameter t. */
  boneAt(t) {
    let j = 0
    while (j < this.jt.length - 2 && t >= this.jt[j + 1]) j++
    return this.joints[j]
  }
  get tip() { return this.joints[this.joints.length - 1] }
  get base() { return this.joints[0] }
}

const vec = p => [p[0], p[1], p[2]]
const SHAPES = ['ellipsoid', 'box', 'capsule', 'crease', 'hollow', 'wedge']

// The stored form of a mass or carve. Capsules and creases keep r = [r at c, r at to, r at to].
function primitive(shape, at, to, r, rot, round, depth, { up, dir, lean = 0, base } = {}) {
  if (!SHAPES.includes(shape)) throw new RangeError(`Unknown shape "${shape}". Known: ${SHAPES.join(', ')}`)
  if (shape === 'wedge') {
    if (!to) throw new TypeError('A wedge needs `to`')
    const [w0, h0, w1 = w0, h1 = h0] = typeof r === 'number' ? [r, r] : r
    const bevel = Math.min(round ?? Math.min(w0, h0, w1, h1) * 0.15, Math.min(w0, h0, w1, h1) * 0.9)
    return { shape, c: vec(at), to: vec(to), r: [Math.max(w0, w1), Math.max(h0, h1), Math.max(w0, w1)], size: [w0, h0, w1, h1], up: vec(up ?? [0, 1, 0]), round: bevel, base: base ?? Math.max(h0, h1), rot }
  }
  if (shape === 'hollow') {
    r = typeof r === 'number' ? [r, r, r] : vec(r)
    const d = dir ? norm(dir) : [0, 0, 0], reach = Math.max(...r) * 0.5 * lean
    return { shape, c: vec(at), r, rot, depth: depth ?? Math.min(...r) * 0.35, shift: scale(d, reach) }
  }
  if (shape === 'capsule' || shape === 'crease') {
    if (!to) throw new TypeError(`A ${shape} needs \`to\``)
    const [r0, r1] = typeof r === 'number' ? [r, r] : r
    const out = { shape, c: vec(at), to: vec(to), r: [r0, r1 ?? r0, r1 ?? r0], rot }
    if (shape === 'crease') out.depth = depth ?? Math.max(r0, r1 ?? r0) * 0.4
    return out
  }
  r = typeof r === 'number' ? [r, r, r] : vec(r)
  const out = { shape, c: vec(at), r, rot }
  if (shape === 'box') out.round = Math.min(round ?? Math.min(...r) * 0.25, Math.min(...r) * 0.999)
  return out
}

export class PlanBuilder {
  constructor(meta = {}) {
    this.meta = meta
    this.joints = []
    this.chains = []
    this.masses = []
    this.carves = []
    this.parts = []
    this.contacts = []
    this.sockets = {}
    this.focuses = []
    this.restPose = {}
    this.drives = []
    this.regions = ['skin']
    this.info = {}
  }

  /**
   * A run of bones with flesh round it.
   * name     unique, '.L' / '.R' suffix for sides
   * role     see ROLES
   * points   control points [x,y,z], base first
   * radius   number or list, spread evenly over the control points
   * width    multiplies radius sideways;  height  multiplies it along `up`
   * square   0 round to 1 boxy cross-section
   * up       reference for theta 0. Default +Y, or +Z for a chain that hangs or stands
   * joints   bones to spread along a smooth curve. Omit for a hinged chain (a bone per control point, straight between)
   * on, at   parent chain and the place on it (t), so the first bone hangs from the right parent bone
   * blend    how softly the flesh melts into the parent (metres)
   * soft     how far bending spreads round each joint, 0 to 1
   * build    'field' flesh, 'sweep' a clean tube (thin legs, tentacles, antennae), 'bones' no flesh
   * limits   how far each joint may turn from bind pose, so no solver can bend a knee backwards:
   *          [{ axis: [x,y,z], min, max, twist }] per joint, radians. Short lists repeat the last entry.
   *          With `axis` the joint is a hinge; without it, a cone of `max` radians.
   */
  chain(spec) {
    if (!spec.points || spec.points.length < 2) throw new TypeError(`${spec.name}: a chain needs two points`)
    if (this.chains.some(c => c.name === spec.name)) throw new Error(`Duplicate chain ${spec.name}`)
    const points = spec.points.map(vec), hinge = !spec.joints
    const d = norm(sub(points[points.length - 1], points[0]))
    const c = new Chain(this.chains.length, {
      name: spec.name, role: spec.role ?? 'spine', side: spec.name.endsWith('.L') ? 1 : spec.name.endsWith('.R') ? -1 : 0,
      order: spec.order ?? 0, points, hinge,
      radius: spec.radius ?? 0.05, width: spec.width ?? 1, height: spec.height ?? 1, square: spec.square ?? 0,
      up: spec.up ?? (Math.abs(d[1]) > 0.75 ? [0, 0, 1] : [0, 1, 0]),
      limits: spec.limits ?? null, blend: spec.blend ?? 0.05, soft: spec.soft ?? (hinge ? 0.35 : 1),
      build: spec.build ?? 'field', style: spec.style ?? {}, parent: -1, parentJoint: -1, at: 0, joints: [], jt: []
    })
    if (spec.on) {
      c.parent = spec.on.id; c.at = spec.at ?? 1
      c.parentJoint = spec.on.boneAt(c.at)
    } else if (this.chains.length) throw new Error(`${spec.name}: only the first chain may have no parent`)
    const count = hinge ? points.length - 1 : spec.joints
    for (let j = 0; j <= count; j++) {
      const t = j / count, id = this.joints.length
      this.joints.push({ id, name: `${c.name}/${j}`, parent: j ? id - 1 : c.parentJoint, pos: c.point(t), chain: c.id, t, end: j === count,
        limit: c.limits?.[Math.min(j, c.limits.length - 1)] ?? null })
      c.joints.push(id); c.jt.push(t)
    }
    this.chains.push(c)
    return c
  }

  /** Run fn for the left (+1, '.L') then the right (-1, '.R') side. Returns both results. */
  pair(fn) { return [fn(1, '.L'), fn(-1, '.R')] }

  /**
   * A muscle, belly, hump, cheek or bony landmark that melts into its chain.
   * shape   'ellipsoid' (default)  r = [x, y, z] radii before `rot` (a quaternion)
   *         'box'      a rounded box for muzzles, plates and brow shelves. r = half sizes before `rot`,
   *                    `round` the edge radius (default a quarter of the smallest half size)
   *         'capsule'  a tapered rod from `at` to `to`. r = radius, or [radius at `at`, radius at `to`].
   *                    Brow ridges, cheekbones, clavicles, scapula spines, tendons
   *         'crease'   a shallow groove from `at` to `to`: wrinkles, skin folds, muscle separation, lip lines.
   *                    r = half width, `depth` how far it cuts in (default 0.4 of r). It fades out at both ends,
   *                    so put the line on the skin. It removes flesh, so it is kept with the carves.
   *         'hollow'   a soft dent pressed into the skin: orbital and temporal fossae, the hollow under a
   *                    cheekbone or behind a shoulder blade, a tucked flank, rib troughs. r = [x, y, z] footprint
   *                    before `rot`, `depth` at the deepest point (default 0.35 of the smallest r). `dir` with
   *                    `lean` (-1..1) moves the deepest point that way, so the hollow is steep on that side, as
   *                    under a brow. Kept with the carves; it never makes a paint region.
   *         'wedge'    a keel: a tapered prism from `at` to `to` whose section is a ridge on a flat base.
   *                    r = [half width, height] or [w at at, h at at, w at to, h at to]; `up` points the ridge
   *                    (default +Y); `round` is the bevel radius (default 0.15 of the smallest size), small for
   *                    a crisp crest, snout keel, brow shelf or plate edge; `base` how far the flat base
   *                    reaches below the ridge's foot into the body (default the height).
   * blend   how softly it melts in (metres). Not used by creases.
   */
  mass({ on, at, to, r, rot = [0, 0, 0, 1], blend, shape = 'ellipsoid', round, depth, region, up, dir, lean, base }) {
    if (shape === 'crease' || shape === 'hollow') return this.carve({ on, at, to, r, rot, shape, depth, region, dir, lean })
    const m = { chain: on.id, ...primitive(shape, at, to, r, rot, round, depth, { up, base }) }
    m.k = blend ?? Math.min(...m.r) * (shape === 'box' ? 0.4 : 0.6)
    this.masses.push(m)
  }

  /**
   * Remove flesh: eye sockets, mouths, nostrils, gill slits, wrinkles. `region` names the exposed surface for the skin.
   * Takes the same shapes as mass(). `all` cuts the finished body instead of one chain.
   */
  carve({ on, at, to, r, rot = [0, 0, 0, 1], blend, region = 'skin', all = false, shape = 'ellipsoid', round, depth, up, dir, lean, base }) {
    let id = this.regions.indexOf(region)
    if (id < 0) id = this.regions.push(region) - 1
    const m = { chain: on.id, ...primitive(shape, at, to, r, rot, round, depth, { up, dir, lean, base }) }
    m.k = blend ?? Math.min(...m.r) * 0.35
    this.carves.push({ ...m, region: id, all })
  }

  /**
   * A hard or thin attachment. Built by src/body/parts. Placement is either
   *   on, t, theta          grounded on the finished flesh there, or
   *   on, at, dir           an exact place.
   * Everything else in spec belongs to the part kind.
   */
  part(kind, spec) {
    const { on, at, dir, ...rest } = spec
    this.parts.push({ kind, ...rest, chain: on.id, at: at && vec(at), dir: dir && vec(dir) })
    return this.parts.length - 1
  }

  /** The end of `chain` touches the ground. kind: paw, hoof, pad, claw, pillar, point, flipper. */
  foot(chain, { radius = 0.05, kind = 'paw', ...rest } = {}) {
    this.contacts.push({ chain: chain.id, joint: chain.tip, radius, kind, ...rest })
  }

  /** A named place for games and for the look-at, attack and voice systems: mouth, eyes, saddle, muzzle, sting, core. */
  socket(name, { on, at, t, dir = [0, 0, 1] }) {
    const joint = on.boneAt(t ?? 1)
    this.sockets[name] = { joint, pos: at ? vec(at) : on.point(t ?? 1), dir: vec(dir) }
  }

  /** Ask for finer triangles within `radius` of `at`. detail 2 is twice as fine. */
  focus(at, radius, detail = 2) { this.focuses.push({ at: vec(at), radius, detail }) }

  /** Resting rotation for a joint, Euler radians. Used to close a mouth that is modelled open. */
  rest(joint, euler) { this.restPose[joint] = vec(euler) }

  /** A motion hint: { type: 'undulate' | 'flap' | 'jet' | 'row' | 'slither' | 'roll' | 'drift' | ..., ...params } */
  drive(type, params = {}) { this.drives.push({ type, ...params }) }

  /**
   * Scale the finished plan to real metres and put it on the ground.
   * measure: 'length' (z), 'height' (y), 'span' (x) or 'largest', taken over field and sweep flesh.
   * The plan also gets bodyLength, the largest extent of the trunk in metres (spine chains, or the
   * root chain when there is no spine). Skin charts and relief scale from it.
   */
  finish({ size = 1, measure = 'length', ground = this.contacts.length > 0 } = {}) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
    for (const c of this.chains) if (c.build !== 'bones' && !c.style.ignoreSize) for (let i = 0; i <= 16; i++) {
      const p = c.point(i / 16), r = c.radiusAt(i / 16)
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k] - r); hi[k] = Math.max(hi[k], p[k] + r) }
    }
    const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]
    const s = size / ({ length: ext[2], height: ext[1], span: ext[0] }[measure] ?? Math.max(...ext))
    let floor = 0
    if (ground) {
      floor = Infinity
      for (const f of this.contacts) floor = Math.min(floor, this.joints[f.joint].pos[1] - f.radius)
    }
    const offset = [0, -floor, 0], move = p => scale(add(p, offset), s), length = x => Array.isArray(x) ? x.map(v => v * s) : x * s
    for (const j of this.joints) j.pos = move(j.pos)
    for (const c of this.chains) { c.points = c.points.map(move); c.radius = length(c.radius); c.blend *= s }
    for (const m of [...this.masses, ...this.carves]) {
      m.c = move(m.c); m.r = scale(m.r, s); m.k *= s
      if (m.to) m.to = move(m.to)
      if (m.round !== undefined) m.round *= s
      if (m.depth !== undefined) m.depth *= s
      if (m.size) m.size = m.size.map(v => v * s)
      if (m.base !== undefined) m.base *= s
      if (m.shift) m.shift = scale(m.shift, s)
    }
    for (const p of this.parts) if (p.at) p.at = move(p.at)
    for (const c of this.contacts) c.radius *= s
    for (const k in this.sockets) this.sockets[k].pos = move(this.sockets[k].pos)
    for (const f of this.focuses) { f.at = move(f.at); f.radius *= s }
    // The trunk's largest extent: spine chains, or the root chain when there is no spine.
    const spine = this.chains.filter(c => c.role === 'spine' && c.build !== 'bones'), trunk = spine.length ? spine : this.chains.slice(0, 1)
    const tlo = [1e9, 1e9, 1e9], thi = [-1e9, -1e9, -1e9]
    for (const c of trunk) for (let i = 0; i <= 16; i++) {
      const t = i / 16, p = c.point(t), r = c.radiusAt(t) * Math.max(c.widthAt(t), c.heightAt(t))
      for (let k = 0; k < 3; k++) { tlo[k] = Math.min(tlo[k], p[k] - r); thi[k] = Math.max(thi[k], p[k] + r) }
    }
    const bodyLength = Math.max(1e-6, thi[0] - tlo[0], thi[1] - tlo[1], thi[2] - tlo[2])
    return {
      version: 1, ...this.meta, size, unit: s, joints: this.joints, chains: this.chains, masses: this.masses, carves: this.carves,
      parts: this.parts, contacts: this.contacts, sockets: this.sockets, focuses: this.focuses, rest: this.restPose,
      drives: this.drives, regions: this.regions, info: this.info,
      bounds: { min: move(lo), max: move(hi) }, grounded: ground, bodyLength
    }
  }
}

/** Lengths given to parts are in builder units. Parts multiply by plan.unit when they build. */
export const chainByName = (plan, name) => plan.chains.find(c => c.name === name)
export const chainsByRole = (plan, role) => plan.chains.filter(c => c.role === role)
export { TAU, dist, dot }
