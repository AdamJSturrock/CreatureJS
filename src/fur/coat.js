// A coat is a few numbers per species plus a field over the skin: how long the hair is at each
// vertex, which way it lies, how far it stands off, its colour and how densely it grows. Strands
// are never stored. Roots are hashed per skin triangle from these channels while drawing.
//
// No three.js here: the coat field is built in node, in workers and in the browser alike.

import { clamp, lerp, smoothstep, dot, cross, norm, sub, scale, mad, qRotate, qInv } from '../core/math.js'
import { hash } from '../core/rng.js'
import { noise3 } from './hash.js'

/**
 * Coat descriptions. Lengths are shares of the body length (plan.bodyLength) unless they say metres.
 *   length      guard hair length          under        share of strands that are undercoat
 *   underLength undercoat over guard       spacing      metres between roots at full detail (finest allowed)
 *   coverage    hair area over skin area, kept at every level of detail
 *   lift        radians off the skin at the root          fall   how much hair runs downhill (0 along the body, 1 straight down)
 *   stiffness   0 limp to 1 bristle: resists gravity, wind and the body's motion
 *   curl, waves waviness (share of length) and waves per strand
 *   clump       clump size (share of body length); pull how far guard tips gather (0..1)
 *   taper       how much of the width is lost at the tip
 *   cowlick     radians of seeded swirl in the direction field; whorls: pairs of spiral crowns
 *   agouti      colour along a hair, as multipliers of the skin colour: root, band (place, width, gain), tip
 *   regions     length multipliers: face, muzzle, ear, lowerLeg, foot, ruff, mane, belly, tail, throat
 *   lifts       extra lift for ruff, mane and belly hair
 *   kind        'feather' for contour feathers (vane: width over length, overlap: root spacing over length)
 */
export const COATS = {
  fur: {
    length: 0.03, under: 0.55, underLength: 0.6, spacing: 0.00045, coverage: 3.2, lift: 0.3, fall: 0.45, stiffness: 0.5,
    curl: 0.05, waves: 1.6, clump: 0.012, pull: 0.5, taper: 0.92, cowlick: 0.3, whorls: 1,
    agouti: { root: 0.62, band: 0.62, bandWidth: 0.16, bandGain: 1.45, tip: 0.72 },
    regions: { face: 0.4, muzzle: 0.22, ear: 0.45, lowerLeg: 0.5, foot: 0.2, ruff: 1.4, mane: 1.5, belly: 1.3, tail: 1.3, throat: 1.2 },
    lifts: { ruff: 0.3, mane: 0.25, belly: 0.05 }
  },
  // A small plush hopper: dense, soft, standing off the skin, naked shins and tail.
  tuftling: {
    length: 0.055, under: 0.6, underLength: 0.65, spacing: 0.0003, coverage: 3.6, lift: 0.55, fall: 0.3, stiffness: 0.32,
    curl: 0.08, waves: 1.3, clump: 0.016, pull: 0.45, taper: 0.95, cowlick: 0.35, whorls: 1,
    agouti: { root: 0.55, band: 0.6, bandWidth: 0.18, bandGain: 1.6, tip: 0.62 },
    regions: { face: 0.4, muzzle: 0.22, ear: 0.4, lowerLeg: 0, foot: 0, ruff: 1.45, mane: 1.2, belly: 1.25, tail: 0, throat: 1.35 },
    lifts: { ruff: 0.25, mane: 0.15, belly: 0.1 }
  },
  // Contour feathers: small curved vanes that overlap like shingles, short on the face, none on the shins.
  // overlap is the spacing of roots as a share of feather length; vane the width over the length.
  feather: {
    kind: 'feather', length: 0.045, under: 0, underLength: 0.5, spacing: 0.004, overlap: 0.3, vane: 0.42, coverage: 1, lift: 0.14, fall: 0.25, stiffness: 0.97,
    curl: 0, waves: 1, clump: 0.002, pull: 0, taper: 0, cowlick: 0.08, whorls: 0,
    agouti: { root: 0.8, band: 0.82, bandWidth: 0.08, bandGain: 1.18, tip: 0.62 },
    regions: { face: 0.32, muzzle: 0.18, ear: 0.3, lowerLeg: 0, foot: 0, ruff: 1.3, mane: 1.25, belly: 1.15, tail: 1.5, throat: 1.1 },
    lifts: { ruff: 0.15, mane: 0.1, belly: 0 }
  },
  // A shaggy knuckle-walker: long coarse guard hair that hangs in heavy locks, short on the face and knuckles.
  vaultknuckle: {
    length: 0.032, under: 0.45, underLength: 0.45, spacing: 0.0016, coverage: 3, lift: 0.3, fall: 0.85, stiffness: 0.5,
    curl: 0.06, waves: 1.2, clump: 0.022, pull: 0.72, taper: 0.9, cowlick: 0.25, whorls: 1,
    agouti: { root: 0.55, band: 0.66, bandWidth: 0.14, bandGain: 1.35, tip: 0.8 },
    regions: { face: 0.28, muzzle: 0.14, ear: 0.4, lowerLeg: 0.75, foot: 0.12, ruff: 1.9, mane: 1.5, belly: 1.6, tail: 1.2, throat: 1.5 },
    lifts: { ruff: 0.3, mane: 0.15, belly: 0.0 }
  }
}

/** Chain roles whose skin never grows hair. */
const BARE = new Set(['digit', 'tentacle', 'antenna', 'stalk', 'fin', 'wing', 'frill', 'shell', 'bell', 'trunk'])
/** Carved regions with bare skin. */
const BARE_REGION = /mouth|lip|nostril|gill|pore|vent|slit/

/**
 * The coat for a plan, or null when its skin is not fur. `skin.coat` on the plan (an object of
 * overrides, or a COATS key) wins over the defaults for its clade.
 * @param {object} plan
 * @param {object} [override]
 */
export function resolveCoat(plan, override) {
  const skin = plan.skin ?? {}, cover = typeof skin.covering === 'string' ? skin.covering : skin.covering?.base
  const asked = override ?? skin.coat
  if (cover !== 'fur' && cover !== 'feather' && !asked) return null
  const base = COATS[typeof asked === 'string' ? asked : cover === 'feather' ? 'feather' : plan.clade] ?? COATS.fur
  const extra = asked && typeof asked === 'object' ? asked : {}
  const spec = { ...COATS.fur, ...base, ...extra, agouti: { ...COATS.fur.agouti, ...base.agouti, ...extra.agouti },
    regions: { ...COATS.fur.regions, ...base.regions, ...extra.regions }, lifts: { ...COATS.fur.lifts, ...base.lifts, ...extra.lifts } }
  // Genes the clade already has for fur scale the coat.
  const genes = plan.genome?.genes ?? {}
  const g = (id, lo, hi) => genes[id] === undefined ? 1 : genes[id] < 0.5 ? lerp(lo, 1, genes[id] * 2) : lerp(1, hi, genes[id] * 2 - 1)
  spec.length *= g('fur.length', 0.55, 1.5)
  spec.regions.ruff *= g('ruff.size', 0.5, 1.4)
  spec.seed = hash(`${plan.genome?.seed ?? 1}:${plan.clade ?? ''}:coat`)
  spec.bodyLength = plan.bodyLength ?? 1
  spec.guard = spec.length * spec.bodyLength
  return spec
}

/**
 * The parts of a skinned mesh a coat needs, from buildBody's MeshData (node, tests).
 * @param {object} mesh  MeshData from src/body/build.js
 * @param {object} plan
 * @param {Float32Array} [color]  linear RGB per vertex, e.g. from paint()
 */
export function skinFromMesh(mesh, plan, color) {
  const tris = [], block = [], region = plan.regions ?? []
  for (const g of mesh.groups) {
    const ix = mesh.index.subarray(g.start, g.start + g.count)
    if (g.slot === 0) {
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i], r = region[mesh.info[a * 4 + 3] | 0] ?? 'skin', part = mesh.part[a]
        if (BARE_REGION.test(r) || (part >= 0 && plan.parts[part]?.kind !== 'lid')) continue
        tris.push(a, ix[i + 1], ix[i + 2])
      }
    } else if (g.slot !== 5) for (let i = 0; i < ix.length; i++) block.push(ix[i])
  }
  return { count: mesh.count, position: mesh.position, normal: mesh.normal, skinIndex: mesh.skinIndex, skinWeight: mesh.skinWeight,
    ao: everyFourth(mesh.field), color, triangles: Uint32Array.from(tris), blockers: Uint32Array.from(block), regionsKnown: true }
}

/**
 * The same from a creature's BufferGeometry (src/runtime/creature.js): the body group without its
 * tuft cards is skin, the other groups (horn, plate, eye, membrane) stop hair that runs into them.
 * Carved mouths, nostrils and sockets are found from the plan.
 * @param {import('three').BufferGeometry} geometry
 * @param {object} plan
 */
export function skinFromGeometry(geometry, plan) {
  const at = geometry.attributes, n = at.position.count, read = (a, k) => a.isInterleavedBufferAttribute ? unpack(a) : a.array
  const position = read(at.position), normal = read(at.normal), field = at.field ? read(at.field) : null, uv = at.uv ? read(at.uv) : null
  const color = at.color ? read(at.color) : null, index = geometry.index.array
  const tris = [], block = []
  const card = v => (field && field[v * 4 + 3] > 1e-4) || (uv && (uv[v * 2] !== 0 || uv[v * 2 + 1] !== 0))
  const carves = (plan.carves ?? []).filter(c => BARE_REGION.test(plan.regions?.[c.region] ?? ''))
  for (const g of geometry.groups) {
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2]
      if (g.materialIndex === 0) {
        if (card(a) || card(b) || card(c)) continue
        if (carves.length && inCarve(carves, position, a, b, c)) continue
        tris.push(a, b, c)
      } else block.push(a, b, c)
    }
  }
  return { count: n, position, normal, skinIndex: read(at.skinIndex), skinWeight: read(at.skinWeight), ao: field ? everyFourth(field) : null,
    color, triangles: Uint32Array.from(tris), blockers: Uint32Array.from(block), regionsKnown: false }
}

const everyFourth = f => { const o = new Float32Array(f.length / 4); for (let i = 0; i < o.length; i++) o[i] = f[i * 4]; return o }
function unpack(a) {
  const o = new Float32Array(a.count * a.itemSize)
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) o[i * a.itemSize + k] = a.getComponent ? a.getComponent(i, k) : [a.getX, a.getY, a.getZ, a.getW][k].call(a, i)
  return o
}

function inCarve(carves, P, a, b, c) {
  const p = [(P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3]
  for (const m of carves) {
    const pad = 1.12 + (m.k ?? 0) / Math.max(1e-6, Math.min(...m.r))
    if (m.to) {
      const ab = sub(m.to, m.c), t = clamp(dot(sub(p, m.c), ab) / Math.max(1e-12, dot(ab, ab))), q = mad(m.c, ab, t)
      if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < lerp(m.r[0], m.r[1], t) * pad) return true
    } else {
      const q = qRotate(qInv(m.rot ?? [0, 0, 0, 1]), sub(p, m.c))
      if ((q[0] / m.r[0]) ** 2 + (q[1] / m.r[1]) ** 2 + (q[2] / m.r[2]) ** 2 < pad * pad) return true
    }
  }
  return false
}

// Sampled centre lines with frames, so each vertex finds its place along its chain quickly.
function chainTables(plan) {
  return plan.chains.map(c => {
    const S = 24, pts = [], fr = []
    for (let i = 0; i <= S; i++) { const f = c.frame(i / S); pts.push(f.pos); fr.push(f) }
    const front = pts[S][2] > pts[0][2]
    return { c, S, pts, fr, front }
  })
}
function place(T, p) {
  let best = Infinity, t = 0
  for (let i = 0; i < T.S; i++) {
    const a = T.pts[i], b = T.pts[i + 1], ab = sub(b, a), f = clamp(dot(sub(p, a), ab) / Math.max(1e-12, dot(ab, ab)))
    const q = mad(a, ab, f), d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
    if (d < best) { best = d; t = (i + f) / T.S }
  }
  const f = T.fr[Math.round(t * T.S)], r = sub(p, f.pos)
  return { t, theta: Math.atan2(dot(r, f.side), dot(r, f.up)), dir: f.dir }
}

/**
 * Hair length, lift and density multipliers for a place on a chain.
 * Exported for tests and for anyone writing a new coat.
 */
export function regionOf(role, t, theta, spec, front = true) {
  const R = spec.regions, L = spec.lifts, a = Math.abs(theta), tf = front ? t : 1 - t
  let len = 1, lift = 0
  if (BARE.has(role)) return { len: 0, lift: 0 }
  if (role === 'spine') {
    const mane = (1 - smoothstep(0.5, 1.1, a)) * smoothstep(0.5, 0.9, tf), belly = smoothstep(2.0, 2.7, a)
    len = lerp(1, R.mane, mane); len = lerp(len, R.belly, belly)
    lift = L.mane * mane + L.belly * belly
  } else if (role === 'neck') {
    const mane = 1 - smoothstep(0.6, 1.3, a), throat = smoothstep(1.9, 2.6, a)
    len = lerp(1, R.mane, mane); len = lerp(len, R.throat, throat)
    lift = L.mane * mane + L.ruff * throat * 0.5
  } else if (role === 'head') {
    // the skull runs from the back of the crown (t 0) to the nose (t 1)
    const face = smoothstep(0.35, 0.65, t), muzzle = smoothstep(0.7, 0.95, t)
    const cheek = smoothstep(1.0, 1.6, a) * (1 - smoothstep(2.4, 2.9, a)) * smoothstep(0.15, 0.35, t) * (1 - smoothstep(0.55, 0.75, t))
    len = lerp(lerp(0.85, R.face, face), R.muzzle, muzzle)
    len = lerp(len, R.ruff, cheek)
    lift = L.ruff * cheek - 0.15 * face
  } else if (role === 'jaw') {
    const chin = smoothstep(2.0, 2.8, a) * (1 - smoothstep(0.6, 0.9, t))
    len = lerp(lerp(R.face, R.muzzle, smoothstep(0.5, 0.9, t)), R.throat * 0.8, chin)
    lift = -0.1
  } else if (role === 'leg' || role === 'arm') {
    len = lerp(1, R.lowerLeg, smoothstep(0.38, 0.62, t)); len = lerp(len, R.foot, smoothstep(0.8, 0.95, t))
  } else if (role === 'tail') len = R.tail * (1 - 0.3 * t)
  else if (role.startsWith('ear')) len = R.ear * (1 - smoothstep(0.08, 0.35, t))
  else if (role === 'lid') len = R.face * 0.35
  else len = 0.5
  return { len: Math.max(0, len), lift }
}

/**
 * The coat field: per-vertex channels and the furred triangles with their root counts.
 * Everything a renderer needs to hash roots and grow strands, in bind pose.
 *
 * Returns {
 *   spec, count, strands (total at full detail), spacing (metres between roots),
 *   vertex: Float32Array n*16 = [px py pz length | nx ny nz width | dx dy dz lift | r g b ao]
 *   skin:   Float32Array n*8 = [4 joint indices | 4 weights]
 *   triangles: Uint32Array t*3, prefix: Uint32Array t+1 (first strand slot of each triangle), area
 *   patches: [{ tri0, tri1, slot0, slots, bits, bone, centre, radius, axis, cos }] runs of triangles on one bone
 * }
 * @param {object} plan
 * @param {object} skin  from skinFromMesh or skinFromGeometry
 * @param {object} [spec]  from resolveCoat
 * @param {{ maxStrands?: number, patch?: number }} [options]  most strands at full detail; roots per patch
 */
export function coatField(plan, skin, spec = resolveCoat(plan), { maxStrands = 1 << 21, patch = 4096 } = {}) {
  if (!spec) return null
  const n = skin.count, P = skin.position, N = skin.normal, SI = skin.skinIndex, SW = skin.skinWeight
  const tables = chainTables(plan), joints = plan.joints
  const vertex = new Float32Array(n * 16), sk = new Float32Array(n * 8)
  const used = new Uint8Array(n)
  for (let i = 0; i < skin.triangles.length; i++) used[skin.triangles[i]] = 1
  const eyes = (plan.parts ?? []).filter(p => p.kind === 'eye' && p.at).map(p => ({ at: p.at, r: (p.radius ?? 0.02) * (plan.unit ?? 1) }))
  const whorls = makeWhorls(plan, spec, tables)
  const guard = spec.guard, swirl = spec.bodyLength * 0.18
  const down = [0, -1, 0]
  for (let v = 0; v < n; v++) {
    const v3 = v * 3, v4 = v * 4, o = v * 16
    const p = [P[v3], P[v3 + 1], P[v3 + 2]], nn = norm([N[v3], N[v3 + 1], N[v3 + 2]])
    // the chain whose bone moves this vertex most
    let j = SI[v4], w = SW[v4]
    for (let k = 1; k < 4; k++) if (SW[v4 + k] > w) { w = SW[v4 + k]; j = SI[v4 + k] }
    for (let k = 0; k < 4; k++) { sk[v * 8 + k] = SI[v4 + k]; sk[v * 8 + 4 + k] = SW[v4 + k] }
    vertex.set(p, o); vertex.set(nn, o + 4)
    const col = skin.color ? [skin.color[v3], skin.color[v3 + 1], skin.color[v3 + 2]] : [0.3, 0.25, 0.2]
    vertex.set(col, o + 12); vertex[o + 15] = skin.ao ? skin.ao[v] : 1
    if (!used[v]) continue
    const T = tables[joints[j]?.chain ?? 0], role = T.c.role, at = place(T, p)
    const reg = regionOf(role, at.t, at.theta, spec, T.front)
    // hair on a thin part is short: never much longer than the part is thick
    const thick = T.c.radiusAt(at.t) * Math.max(T.c.widthAt(at.t), T.c.heightAt(at.t))
    let len = Math.min(guard * reg.len, thick * 2.5), lift = spec.lift + reg.lift
    for (const e of eyes) {
      const d = Math.hypot(p[0] - e.at[0], p[1] - e.at[1], p[2] - e.at[2]) / e.r
      if (d < 3) { len *= lerp(0.08, 1, smoothstep(1.3, 3, d)); lift -= 0.2 * (1 - smoothstep(1.3, 3, d)) }
    }
    // Hair runs towards a limb's tip, and from the nose towards the tail elsewhere, then downhill.
    const tipward = role === 'leg' || role === 'arm' || role === 'tail' || role.startsWith('ear') || role === 'digit'
    let flow = tipward || at.dir[2] < 0.2 ? at.dir : scale(at.dir, -1)
    const fall = spec.fall * (role === 'head' || role === 'jaw' ? 0.35 : 1)
    flow = mad(flow, down, fall)
    let d = tangent(flow, nn)
    // seeded cowlicks: a slow swirl of the direction in the skin's plane
    const a = spec.cowlick * noise3(p[0] / swirl, p[1] / swirl, p[2] / swirl, spec.seed)
    d = rotateIn(d, nn, a)
    for (const wh of whorls) {
      const r = sub(p, wh.at), dd = Math.hypot(r[0], r[1], r[2])
      if (dd < wh.R) d = norm(lerp3(d, rotateIn(tangent(r, nn), nn, wh.spin), (1 - dd / wh.R) ** 2))
    }
    vertex[o + 3] = len
    vertex.set(d, o + 8); vertex[o + 11] = clamp(lift, 0.03, 1.3)
  }
  // Hair that would run into a plate, horn, eye or membrane stops short of it.
  if (skin.blockers?.length) blockHair(vertex, skin, n)

  // Root counts per triangle, by area and density. Shorter hair grows denser so the skin stays covered.
  const tri = skin.triangles, nt = tri.length / 3, weight = new Float64Array(nt)
  let total = 0, area = 0
  const feather = spec.kind === 'feather'
  const dens = v => { const L = vertex[v * 16 + 3]; return L > 0 ? (feather ? clamp(guard / L, 1, 4) ** 2 : clamp(Math.sqrt(guard / L), 1, 2.5)) : 0 }
  for (let t = 0; t < nt; t++) {
    const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2]
    const e1 = sub(pt(P, b), pt(P, a)), e2 = sub(pt(P, c), pt(P, a)), x = cross(e1, e2), A = 0.5 * Math.hypot(x[0], x[1], x[2])
    const D = (dens(a) + dens(b) + dens(c)) / 3
    weight[t] = A * D; total += weight[t]; if (D > 0) area += A
  }
  const want = feather ? spec.overlap * guard : spec.spacing
  const strands = Math.max(1, Math.min(maxStrands, Math.round(total / want ** 2)))
  const spacing = Math.sqrt(total / strands)
  // Patches: runs of triangles on one bone, close together, each holding about `patch` roots.
  // Renderers cull whole patches and give each its own share of strands by its distance.
  const order = patchOrder(tri, P, skin, weight, total / strands, patch)
  const triangles = new Uint32Array(tri.length), prefix = new Uint32Array(nt + 1)
  let acc = 0
  for (let i = 0; i < nt; i++) {
    const t = order.tris[i]
    triangles[i * 3] = tri[t * 3]; triangles[i * 3 + 1] = tri[t * 3 + 1]; triangles[i * 3 + 2] = tri[t * 3 + 2]
    acc += weight[t] / total * strands; prefix[i + 1] = Math.min(strands, Math.round(acc))
  }
  prefix[nt] = strands
  // Width at full detail: the coat covers `coverage` times the skin's area.
  for (let v = 0; v < n; v++) {
    const L = vertex[v * 16 + 3]
    vertex[v * 16 + 7] = L <= 0 ? 0 : feather ? spec.vane * L : Math.min(spec.coverage * spacing * spacing / (dens(v) * L), 0.25 * L)
  }
  const patches = order.runs.map(([t0, t1]) => patchInfo(t0, t1, triangles, prefix, vertex, skin))
  return { spec, count: n, strands, spacing, area, vertex, skin: sk, triangles, prefix, patches, bits: Math.ceil(Math.log2(Math.max(2, strands))) }
}

// Sort triangles by their main bone, then along a Morton curve, and cut runs of about `size` roots.
function patchOrder(tri, P, skin, weight, perRoot, size) {
  const nt = tri.length / 3, SI = skin.skinIndex, SW = skin.skinWeight
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < tri.length; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[tri[i] * 3 + k]); hi[k] = Math.max(hi[k], P[tri[i] * 3 + k]) }
  const span = Math.max(1e-9, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
  const bone = new Int32Array(nt), code = new Float64Array(nt)
  const spread = x => { let r = 0; for (let b = 0; b < 10; b++) r += ((x >> b) & 1) * 8 ** b; return r }
  for (let t = 0; t < nt; t++) {
    const a = tri[t * 3]
    let j = SI[a * 4], w = SW[a * 4]
    for (let k = 1; k < 4; k++) if (SW[a * 4 + k] > w) { w = SW[a * 4 + k]; j = SI[a * 4 + k] }
    bone[t] = j
    const q = [0, 1, 2].map(k => Math.min(1023, Math.floor((P[a * 3 + k] - lo[k]) / span * 1023)))
    code[t] = spread(q[0]) + 2 * spread(q[1]) + 4 * spread(q[2])
  }
  const tris = Array.from({ length: nt }, (_, i) => i).sort((a, b) => bone[a] - bone[b] || code[a] - code[b])
  const runs = []
  let start = 0, acc = 0
  for (let i = 0; i < nt; i++) {
    const t = tris[i]
    if (i > start && (bone[t] !== bone[tris[start]] || acc + weight[t] / perRoot > size)) { runs.push([start, i]); start = i; acc = 0 }
    acc += weight[t] / perRoot
  }
  if (nt) runs.push([start, nt])
  return { tris: Uint32Array.from(tris), runs }
}

function patchInfo(t0, t1, triangles, prefix, V, skin) {
  const slot0 = prefix[t0], slots = prefix[t1] - slot0
  let c = [0, 0, 0], ax = [0, 0, 0], m = 0, L = 0
  const SI = skin.skinIndex, SW = skin.skinWeight, votes = new Map()
  for (let i = t0 * 3; i < t1 * 3; i++) {
    const v = triangles[i] * 16
    c = [c[0] + V[v], c[1] + V[v + 1], c[2] + V[v + 2]]; ax = [ax[0] + V[v + 4], ax[1] + V[v + 5], ax[2] + V[v + 6]]; m++
    L = Math.max(L, V[v + 3])
    const a = triangles[i] * 4
    for (let k = 0; k < 4; k++) votes.set(SI[a + k], (votes.get(SI[a + k]) ?? 0) + SW[a + k])
  }
  c = scale(c, 1 / Math.max(1, m)); ax = norm(ax)
  let r = 0, cos = 1
  for (let i = t0 * 3; i < t1 * 3; i++) {
    const v = triangles[i] * 16
    r = Math.max(r, Math.hypot(V[v] - c[0], V[v + 1] - c[1], V[v + 2] - c[2]))
    cos = Math.min(cos, V[v + 4] * ax[0] + V[v + 5] * ax[1] + V[v + 6] * ax[2])
  }
  let bone = 0, best = -1
  for (const [j, w] of votes) if (w > best) { best = w; bone = j }
  return { tri0: t0, tri1: t1, slot0, slots, bits: Math.ceil(Math.log2(Math.max(1, slots))), bone, centre: c, radius: r + L * 1.2, axis: ax, cos }
}

const pt = (P, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
function tangent(v, n) { const d = dot(v, n); const t = [v[0] - n[0] * d, v[1] - n[1] * d, v[2] - n[2] * d]; const l = Math.hypot(...t); return l > 1e-9 ? scale(t, 1 / l) : norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])) }
function rotateIn(d, n, a) { const s = cross(n, d), c = Math.cos(a), si = Math.sin(a); return norm([d[0] * c + s[0] * si, d[1] * c + s[1] * si, d[2] * c + s[2] * si]) }

// Whorls: crowns where hair spirals out, mirrored left and right on the shoulders or the rump.
function makeWhorls(plan, spec, tables) {
  const out = [], n = spec.whorls | 0
  const spine = tables.find(T => T.c.role === 'spine')
  if (!spine || !n) return out
  let s = spec.seed
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return s / 4294967296 }
  for (let i = 0; i < n; i++) {
    const t = spine.front ? lerp(0.25, 0.85, r()) : lerp(0.15, 0.75, r()), th = lerp(0.7, 1.4, r()), spin = lerp(0.6, 1.2, r()) * (r() < 0.5 ? -1 : 1)
    for (const side of [1, -1]) out.push({ at: spine.c.skin(t, th * side, 1), R: spec.bodyLength * lerp(0.05, 0.09, r()), spin: spin * side })
  }
  return out
}

// Shorten hair that would run into a blocking surface. A coarse grid of blocker triangles, then rays
// along the normal and along the lifted hair direction.
function blockHair(vertex, skin, n) {
  const P = skin.position, B = skin.blockers, nb = B.length / 3
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], edge = 0
  for (let i = 0; i < B.length; i++) for (let k = 0; k < 3; k++) { const x = P[B[i] * 3 + k]; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x) }
  for (let t = 0; t < nb; t++) edge += Math.hypot(...sub(pt(P, B[t * 3]), pt(P, B[t * 3 + 1])))
  const h = Math.max(1e-4, edge / Math.max(1, nb) * 2.5), dim = [0, 1, 2].map(k => Math.max(1, Math.ceil((hi[k] - lo[k]) / h) + 1))
  if (dim[0] * dim[1] * dim[2] > 4e6) return
  const cells = new Map(), key = (x, y, z) => (z * dim[1] + y) * dim[0] + x
  for (let t = 0; t < nb; t++) {
    const a = pt(P, B[t * 3]), b = pt(P, B[t * 3 + 1]), c = pt(P, B[t * 3 + 2])
    const x0 = [0, 1, 2].map(k => Math.floor((Math.min(a[k], b[k], c[k]) - lo[k]) / h)), x1 = [0, 1, 2].map(k => Math.floor((Math.max(a[k], b[k], c[k]) - lo[k]) / h))
    for (let z = x0[2]; z <= x1[2]; z++) for (let y = x0[1]; y <= x1[1]; y++) for (let x = x0[0]; x <= x1[0]; x++) {
      const k = key(x, y, z); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(t)
    }
  }
  const stamp = new Int32Array(nb).fill(-1)
  let ray = 0
  const cast = (o, d, far) => {
    ray++
    let best = far
    for (let s = 0; s <= far + h * 0.5; s += h * 0.5) {
      const q = mad(o, d, Math.min(s, far)), c = [0, 1, 2].map(k => Math.floor((q[k] - lo[k]) / h))
      if (c.some((x, k) => x < 0 || x >= dim[k])) continue
      const l = cells.get(key(c[0], c[1], c[2]))
      if (l) for (const t of l) {
        if (stamp[t] === ray) continue
        stamp[t] = ray
        const hit = rayTri(o, d, pt(P, B[t * 3]), pt(P, B[t * 3 + 1]), pt(P, B[t * 3 + 2]))
        if (hit > 0 && hit < best) best = hit
      }
      if (best < s) break
    }
    return best
  }
  for (let v = 0; v < n; v++) {
    const o = v * 16, L = vertex[o + 3]
    if (L <= 0) continue
    const p = [vertex[o], vertex[o + 1], vertex[o + 2]], nn = [vertex[o + 4], vertex[o + 5], vertex[o + 6]], d = [vertex[o + 8], vertex[o + 9], vertex[o + 10]]
    if (p.some((x, k) => x < lo[k] - L || x > hi[k] + L)) continue
    const lift = vertex[o + 11], dir = norm(mad(scale(d, Math.cos(lift)), nn, Math.sin(lift) + 0.05))
    const start = mad(p, nn, L * 0.01)
    const a = cast(start, nn, L * 0.6), b = cast(start, dir, L)
    let keep = L
    if (a < L * 0.6) keep = Math.min(keep, a * 0.8)
    if (b < L) keep = Math.min(keep, b * 0.85)
    vertex[o + 3] = keep < L * 0.12 ? 0 : keep
  }
}
function rayTri(o, d, a, b, c) {
  const e1 = sub(b, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p)
  if (Math.abs(det) < 1e-14) return -1
  const inv = 1 / det, s = sub(o, a), u = dot(s, p) * inv
  if (u < 0 || u > 1) return -1
  const q = cross(s, e1), w = dot(d, q) * inv
  if (w < 0 || u + w > 1) return -1
  return dot(e2, q) * inv
}
