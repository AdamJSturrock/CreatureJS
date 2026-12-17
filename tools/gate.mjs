#!/usr/bin/env node
// The gates every animal must pass, random and hand-made alike, checked fast (herd quality, four samples
// per gait). Prints pass or fail per animal with the reason and the owning area, and draws each failure
// in the pose where it fails.
//   node tools/gate.mjs [--from 900] [--count 24] [--families] [--only 1,2,5] [--out file.png] [--history file.md]
// Reference runs (every gate, the families or 50+ seeds) go to out/gate/history.md, others to runs.log.
// Gates:
//   1 flesh is one piece with no tunnel                         mesher, wild
//   2 walk and run: under 0.1% of edges past double, none past triple   mesher (weights), legs
//   3 two eyes found from the quarter view and catching light; a closed mouth closes   face
//   4 feet on the ground on flat and on a 20 degree slope; nothing else through it      legs
//   5 run speed, stride and wingbeat in the range of real animals of that mass          legs, drives
//   6 whatever flies flaps or glides; nothing hangs in the air                          drives
//   7 a budget of shapes: one module per slot, at most 60 added and 60 cut               wild
//   8 at least twelve chosen colour roles                                                skin
//   9 a mouth that suits it, working at full gape: one piece with its lip, corners that   mouths, face, wild
//     stretch without tearing, tongue, throat, teeth in gums (or beak, baleen, mandible), gape set
import { homedir } from 'node:os'
import { mkdirSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { render, frameView, png, text } from './raster.mjs'
import { labels, oklab } from './match.mjs'
import { resolveGenome, grow, CLADES } from '../src/genome/genome.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { SLOT } from '../src/body/sink.js'
import { Motion } from '../src/motion/index.js'
import * as GAIT from '../src/motion/gait.js'
import { skinMesh } from '../src/motion/pose.js'
import { slope } from '../src/motion/grounds.js'
import { norm, cross } from '../src/core/math.js'
import { mouthCheck } from '../src/clades/kit/mouths/check.js'

export const OWNER = { 1: 'mesher, wild', 2: 'mesher (weights), legs', 3: 'face', 4: 'legs', 5: 'legs, drives', 6: 'drives', 7: 'wild', 8: 'skin', 9: 'mouths, face, wild' }
export const NAME = { 1: 'one piece', 2: 'no tearing', 3: 'eyes and mouth', 4: 'on the ground', 5: 'speed', 6: 'flight', 7: 'shape budget', 8: 'colours', 9: 'mouth' }

// Hirt et al. 2017, Nature Ecology & Evolution 1, 1116: top speed v = a M^b (1 - exp(-h M^i)), km/h, M in kg.
const HIRT = { run: [25.5, 0.26, 22, -0.6], fly: [142.8, 0.24, 2.4, -0.72], swim: [11.2, 0.36, 19.5, -0.56] }
export const topSpeed = (mass, mode = 'run') => { const [a, b, h, i] = HIRT[mode]; return a * mass ** b * (1 - Math.exp(-h * mass ** i)) / 3.6 }
// Cruise speed of a flier from its weight (Tennekes, The Simple Science of Flight): wing loading
// W/S ~ 47 W^(1/3) N/m^2, and V = sqrt(2 (W/S) / (rho C_L)) with C_L ~ 0.6. A pigeon: about 14 m/s.
export const cruiseSpeed = (mass, g = 9.81, rho = 1.23) => { const W = mass * g; return Math.sqrt(2 * 47 * W ** (1 / 3) / (rho * 0.6)) }
// Pennycuick (2008, Modelling the flying bird): wingbeat f = m^3/8 g^1/2 b^-23/24 S^-1/3 rho^-3/8.
export const wingbeat = (mass, span, area, g = 9.81, rho = 1.23) => mass ** 0.375 * g ** 0.5 * span ** (-23 / 24) * area ** (-1 / 3) * rho ** -0.375

// ---- mesh helpers ----
function welded(mesh) {
  const P = mesh.position, key = new Map(), id = new Int32Array(mesh.count)
  for (let v = 0; v < mesh.count; v++) { const k = P[v * 3].toPrecision(7) + ',' + P[v * 3 + 1].toPrecision(7) + ',' + P[v * 3 + 2].toPrecision(7); let i = key.get(k); if (i === undefined) key.set(k, i = key.size); id[v] = i }
  return { id, n: key.size }
}
/**
 * Pieces and tunnels in the flesh. Tunnels are counted on the
 * main closed body; floating flesh is any other piece of field-built flesh (swept limb tubes are
 * separate surfaces by design and do not count). Also returns the main body's volume in cubic metres.
 */
export function topology(mesh, plan) {
  const { id, n } = welded(mesh), g = mesh.groups.find(g => g.slot === SLOT.flesh), P = mesh.position
  if (!g) return { pieces: 0, loose: 0, tunnels: 0, volume: 0 }
  // swept tubes are their own surfaces: leave out exactly their vertices (stats.tubes), keep all other flesh
  const tube = new Uint8Array(mesh.count), swept = new Set(mesh.stats?.swept ?? [])
  for (const [a, b] of mesh.stats?.tubes ?? []) tube.fill(1, a, b)
  const field = mesh.stats?.tubes ? v => mesh.part[v] < 0 && !tube[v]
    : v => mesh.part[v] < 0 && (!plan || (plan.chains[mesh.info[v * 4]]?.build === 'field' && !swept.has(mesh.info[v * 4])))
  const par = new Int32Array(n).map((_, i) => i), find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x }
  const E = new Map(), used = new Set(), faces = []
  for (let i = g.start; i < g.start + g.count; i += 3) {
    const a = mesh.index[i], b = mesh.index[i + 1], c = mesh.index[i + 2]
    if (!field(a) || !field(b) || !field(c)) continue
    const t = [id[a], id[b], id[c]]
    if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue
    faces.push([t, i])
    for (let k = 0; k < 3; k++) { const x = t[k], y = t[(k + 1) % 3], key = x < y ? x * 1e7 + y : y * 1e7 + x; used.add(x); E.set(key, (E.get(key) ?? 0) + 1); const r = find(x), q = find(y); if (r !== q) par[r] = q }
  }
  const comp = new Map()
  for (const v of used) { const r = find(v); if (!comp.has(r)) comp.set(r, { v: 0, e: 0, f: 0, vol: 0, loops: 0, root: r }); comp.get(r).v++ }
  // open rims (where a swept limb tube joins, left out here) are boundary loops, not tunnels: chi = 2 - 2 genus - loops
  const rim = new Int32Array(n).map((_, i) => i), rf = x => { while (rim[x] !== x) x = rim[x] = rim[rim[x]]; return x }, onRim = new Set()
  for (const [e, uses] of E) {
    const a = Math.floor(e / 1e7), b = e - a * 1e7
    comp.get(find(a)).e++
    if (uses === 1) { onRim.add(a); onRim.add(b); const x = rf(a), y = rf(b); if (x !== y) rim[x] = y }
  }
  const loops = new Set()
  for (const v of onRim) { const r = rf(v); if (!loops.has(r)) { loops.add(r); comp.get(find(v)).loops++ } }
  for (const [t, i] of faces) {
    const c = comp.get(find(t[0])), A = mesh.index[i] * 3, B = mesh.index[i + 1] * 3, C = mesh.index[i + 2] * 3
    c.f++
    c.vol += (P[A] * (P[B + 1] * P[C + 2] - P[B + 2] * P[C + 1]) - P[A + 1] * (P[B] * P[C + 2] - P[B + 2] * P[C]) + P[A + 2] * (P[B] * P[C + 1] - P[B + 1] * P[C])) / 6
  }
  const list = [...comp.values()].sort((a, b) => b.f - a.f)
  if (!list.length) return { pieces: 0, loose: 0, tunnels: 0, volume: 0 }
  const main = list[0]
  return { pieces: list.length, loose: list.length - 1, tunnels: Math.max(0, Math.round((2 - main.loops - (main.v - main.e + main.f)) / 2)), volume: Math.abs(main.vol) }
}

// Settle a motion at a speed, then call each(sample) at `samples` points over one stride.
function sample(m, speed, samples, each) {
  for (let i = 0; i < 60; i++) m.update(1 / 60, { velocity: [0, 0, speed] })
  for (let s = 0; s < samples; s++) {
    const T = Math.max(1 / 60, (m.state.period ?? 1) / samples)
    for (let t = 0; t < T; t += 1 / 60) m.update(1 / 60, { velocity: [0, 0, speed] })
    each(s)
  }
}

/**
 * Run the gates on one animal. Returns { id, pass, fails: [{ gate, why, owner, pose }], numbers }.
 * pose, when a gate fails in motion, is the skinned mesh at the worst moment, for drawing.
 */
export function gates(id, plan, { only = null, quality = 'herd', medium } = {}) {
  const want = g => !only || only.includes(g), fails = [], num = {}
  const fail = (gate, why, pose) => fails.push({ gate, why, owner: OWNER[gate], pose })
  const mesh = buildBody(plan, quality), L = plan.bodyLength ?? plan.size, design = plan.info?.design
  medium ??= design?.domain ?? CLADES.get(plan.genome?.clade ?? plan.clade)?.medium ?? 'land'
  const flier = plan.chains.some(c => c.role === 'wing') && /air/.test(medium), swimmer = /sea|water/.test(medium) || design?.plan === 'swimmer'
  // 1: one piece, no tunnel
  if (want(1)) {
    const t = topology(mesh, plan); num.topology = { pieces: t.pieces, loose: t.loose, tunnels: t.tunnels }
    if (t.tunnels) fail(1, `${t.tunnels} tunnel${t.tunnels > 1 ? 's' : ''} through the flesh`)
    if (t.loose) fail(1, `${t.loose} loose piece${t.loose > 1 ? 's' : ''} of flesh floating free`)
  }
  let m = null
  // the built body goes to Motion so feet are planted on their true soles
  const motion = env => { try { return new Motion(plan, { ...env, mesh }) } catch (e) { fail(4, `motion fails to start: ${e.message.slice(0, 80)}`); return null } }
  // 2: tearing in walk and run
  if (want(2) && plan.grounded !== false) {
    const P = mesh.position, { id: wid } = welded(mesh), g = mesh.groups.find(g => g.slot === SLOT.flesh), E = new Map()
    if (g) for (let i = g.start; i < g.start + g.count; i += 3) {
      const a = mesh.index[i], b = mesh.index[i + 1], c = mesh.index[i + 2]
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const p = wid[x], q = wid[y]; if (p !== q) E.set(p < q ? p * 1e7 + q : q * 1e7 + p, [x, y]) }
    }
    const len = [...E.values()].map(([x, y]) => [x, y, Math.hypot(P[x * 3] - P[y * 3], P[x * 3 + 1] - P[y * 3 + 1], P[x * 3 + 2] - P[y * 3 + 2])])
    const mean = len.reduce((s, l) => s + l[2], 0) / Math.max(1, len.length)
    m = motion()
    if (m && len.length) for (const gait of ['walk', 'run']) {
      const v = m.gears?.[gait] ?? (gait === 'run' ? m.gears?.trot : null) ?? plan.size * (gait === 'run' ? 2 : 0.5)
      let worst = 0, share = 0, worstPose = null, worstShare = -1
      sample(m, v, 4, () => {
        const S = skinMesh(plan, m.pose, mesh), Q = S.position
        let torn = 0, w = 0
        for (const [x, y, l] of len) { const d = Math.hypot(Q[x * 3] - Q[y * 3], Q[x * 3 + 1] - Q[y * 3 + 1], Q[x * 3 + 2] - Q[y * 3 + 2]), r = d / Math.max(l, mean * 0.5); if (r > 2) torn++; if (r > w) w = r }
        share += torn / len.length / 4; worst = Math.max(worst, w)
        if (torn / len.length > worstShare) { worstShare = torn / len.length; worstPose = { mesh: S, torn: len.filter(([x, y, l]) => Math.hypot(Q[x * 3] - Q[y * 3], Q[x * 3 + 1] - Q[y * 3 + 1], Q[x * 3 + 2] - Q[y * 3 + 2]) / Math.max(l, mean * 0.5) > 2) } }
      })
      num[gait] = { stretched: +(share * 100).toFixed(3), worst: +worst.toFixed(2) }
      if (share > 0.001 || worst > 3) fail(2, `${gait}: ${(share * 100).toFixed(2)}% of edges past double, worst ${worst.toFixed(1)}x`, worstPose)
    }
  }
  // 3: eyes found from the quarter view and catching light; mouths close
  if (want(3)) {
    const eyeTri = new Int16Array(mesh.index.length / 3).fill(-1)
    for (const g of mesh.groups) if (g.slot === SLOT.eye) for (let i = g.start; i < g.start + g.count; i += 3) eyeTri[i / 3] = mesh.part[mesh.index[i]]
    // judged on a three-quarter close-up of the head, so a small head is not lost to resolution
    const parts = [...new Set(eyeTri)].filter(p => p >= 0), W = 240, H = 180, hasHead = plan.chains.some(c => c.role === 'head')
    if (parts.length) {
      const pm = new Map(parts.map((p, k) => [p, k + 1])), lab = new Uint8Array(eyeTri.length)
      for (let t = 0; t < lab.length; t++) lab[t] = eyeTri[t] >= 0 ? pm.get(eyeTri[t]) + 1 : 1
      const v = frameView(mesh, plan, hasHead ? 'head-quarter' : 'quarter', W / H), f = norm(v.dir), r = norm(cross([0, 1, 0], f))
      const L2 = labels(mesh.position, mesh.index, lab, { ...v, dir: f, right: r, up: cross(f, r) }, W, H)
      Object.assign(mesh, paint(plan, mesh))
      const seen = new Map()
      for (let i = 0; i < W * H; i++) if (L2[i] > 2) seen.set(L2[i], (seen.get(L2[i]) ?? 0) + 1)
      // labels: other flesh 2, eye part k is k + 3 (pm is 1-based, labels() adds one)
      const found = [...seen.entries()].filter(([, n]) => n >= 2).map(([k]) => parts[k - 3])
      // each eye found is judged at its own scale: its size against the skull (ART.md: 6 to 10% of skull
      // length, under 4% only when colossal) and a highlight in a close-up from the same side
      const hc = plan.chains.find(c => c.role === 'head'), skull = hc ? Math.hypot(...[0, 1, 2].map(i => hc.point(1)[i] - hc.point(0)[i])) + hc.radiusAt(1) : L * 0.25
      let lit = 0, biggest = 0, judged = 0
      for (const p of found) {
        const vs = new Set()
        for (let t = 0; t < eyeTri.length; t++) if (eyeTri[t] === p) for (let k = 0; k < 3; k++) vs.add(mesh.index[t * 3 + k])
        const c = [0, 0, 0], P = mesh.position
        for (const x of vs) for (let k = 0; k < 3; k++) c[k] += P[x * 3 + k] / vs.size
        let rad = 0
        for (const x of vs) rad = Math.max(rad, Math.hypot(P[x * 3] - c[0], P[x * 3 + 1] - c[1], P[x * 3 + 2] - c[2]))
        biggest = Math.max(biggest, 2 * rad / skull)
        // only an eye well in view can show a catchlight; one peeking over the snout is found, not judged.
        // A seated eye shows about a quarter of a disc its size at best (survey calibration), so 12% is "in view"
        const disc = Math.PI * (rad * H / v.height) ** 2
        if ((seen.get(parts.indexOf(p) + 3) ?? 0) < disc * 0.12) continue
        judged++
        const one = new Uint8Array(eyeTri.length)
        for (let t = 0; t < one.length; t++) one[t] = eyeTri[t] === p ? 1 : 0
        // the shadow map follows the close-up, so brow and lids shade the eye at its own scale and a coarse map cannot
        const ev = { dir: f, up: cross(f, r), target: c, height: rad * 5, dist: rad * 60 }
        const EL = labels(P, mesh.index, one, { ...ev, right: r }, 64, 64), img = render(mesh, ev, 64, 64, 'color'), Ls = []
        for (let i = 0; i < 64 * 64; i++) if (EL[i] === 2) Ls.push(oklab(img[i * 3], img[i * 3 + 1], img[i * 3 + 2])[0])
        Ls.sort((x, y) => x - y)
        if (Ls.length && (Ls[Ls.length - 1] - Ls[Ls.length >> 1] > 0.12 || Ls[Ls.length - 1] > 0.85)) lit++
      }
      num.eyes = { parts: parts.length, found: found.length, judged, lit, size: +biggest.toFixed(3) }
      const colossal = (plan.genome?.size ?? plan.size ?? 1) > 6
      if (found.length < Math.min(2, parts.length)) fail(3, `${found.length} of ${parts.length} eyes show from the quarter view`)
      if (found.length && biggest < (colossal ? 0.02 : 0.035)) fail(3, `eyes too small to find: the largest is ${(biggest * 100).toFixed(1)}% of the skull's length (art guide: 6 to 10%${colossal ? ', colossal under 4%' : ''})`)
      else if (found.length && !judged) fail(3, 'no eye shows enough of itself from the quarter view to catch light')
      else if (lit < judged) fail(3, `${judged - lit} of the ${judged} eyes in full view catch no light, even close up`)
    } else if (plan.chains.some(c => c.role === 'head')) fail(3, 'a head with no eyes')
    // the main jaw is modelled open and must be closed at rest; mandibles and chelicerae are not
    for (const j of plan.chains.filter(c => c.role === 'jaw' && /^jaw/.test(c.name))) if (!(plan.rest ?? plan.restPose)?.[j.joints[0]]) { fail(3, `mouth ${j.name} is never closed at rest`); break }
  }
  // 4: feet on the ground, on flat and on a 20 degree slope
  if (want(4) && plan.grounded !== false && plan.contacts?.length) {
    for (const [name, ground] of [['flat', null], ['a 20 degree slope', slope(20 * Math.PI / 180)]]) {
      const mo = motion(ground ? { ground } : {})
      if (!mo) break
      for (let i = 0; i < 90; i++) mo.update(1 / 60, { velocity: [0, 0, 0] })
      const S = skinMesh(plan, mo.pose, mesh), Q = S.position, h = (x, z) => ground ? ground(x, z).height : 0
      const tips = plan.contacts.map(c => ({ p: mo.pose.worldP(c.joint), r: c.radius })), tol = Math.max(0.015 * L, 0.02)
      let floating = 0, sunk = 0, through = 0
      const near = new Uint8Array(mesh.count)
      for (let v = 0; v < mesh.count; v++) for (const t of tips) if (Math.hypot(Q[v * 3] - t.p[0], Q[v * 3 + 1] - t.p[1], Q[v * 3 + 2] - t.p[2]) < t.r * 3 + tol) { near[v] = 1; break }
      for (const t of tips) {
        let low = Infinity
        for (let v = 0; v < mesh.count; v++) if (near[v] && Math.hypot(Q[v * 3] - t.p[0], Q[v * 3 + 2] - t.p[2]) < t.r * 3 + tol) low = Math.min(low, Q[v * 3 + 1] - h(Q[v * 3], Q[v * 3 + 2]))
        if (low === Infinity) continue
        if (low > tol) floating++; if (low < -tol * 2) sunk++
      }
      for (let v = 0; v < mesh.count; v++) if (!near[v] && Q[v * 3 + 1] - h(Q[v * 3], Q[v * 3 + 2]) < -tol * 2) through++
      num[name === 'flat' ? 'flat' : 'slope'] = { floating, sunk, through }
      const why = [floating && `${floating} feet float`, sunk && `${sunk} feet sink`, through > 3 && `${through} vertices of body, tail or head under the ground`].filter(Boolean)
      if (why.length) fail(4, `on ${name}: ${why.join(', ')}`, { mesh: S, ground })
    }
  }
  // 5 and 6: speed against mass, stride, wingbeat; nothing hanging in the air
  if (want(5) || want(6)) {
    // mass as the motion layers reckon it (a herd mesh loses most of a flat or thin body)
    const mass = GAIT.massOf ? GAIT.massOf(plan) : (topology(mesh, plan).volume || topology(mesh).volume) * 1000, mo = m ?? motion()
    num.mass = +mass.toPrecision(3)
    if (mo && mass > 0) {
      // bells pulse like jellyfish, legless bodies slither like snakes: both well below runners and fish of their mass
      const bell = plan.chains.some(c => c.role === 'bell'), legless = !plan.chains.some(c => c.role === 'leg' || c.role === 'arm' || c.role === 'tentacle')
      const g = mo.gears ?? {}, fast = g.run ?? g.trot ?? g.walk ?? 0, mode = flier ? 'fly' : bell ? 'jet' : swimmer ? 'swim' : legless ? 'slither' : 'run'
      // fliers are held to cruise speed for their weight; Hirt's flight curve is a top speed and falls for heavy fliers
      const top = mode === 'fly' ? cruiseSpeed(mass) : topSpeed(mass, mode === 'jet' ? 'swim' : mode === 'slither' ? 'run' : mode)
      num.speed = { run: +fast.toFixed(2), top: +top.toFixed(2), mode }
      const [lo, hi] = { run: [0.35, 1.3], fly: [0.5, 1.6], swim: [0.2, 1.2], slither: [0.08, 0.8], jet: [0.02, 0.6] }[mode]
      if (want(5) && (fast < lo * top || fast > hi * top)) fail(5, `${{ fly: 'cruises', swim: 'swims', jet: 'pulses along', slither: 'slithers', run: 'runs' }[mode]} at ${fast.toFixed(1)} m/s; animals of ${mass < 1 ? (mass * 1000).toFixed(0) + ' g' : mass.toFixed(1) + ' kg'} ${mode === 'fly' ? 'cruise' : 'reach'} about ${top.toFixed(1)}; ${lo} to ${hi} of that suits it`)
      if (want(5) && mode === 'run' && plan.contacts?.length) {
        // stride against leg length (sum of the leg's segments): walkers about 1, gallopers up to 7 or 8 (cheetah, greyhound)
        const legs = plan.chains.filter(c => c.role === 'leg'), segs = c => c.points.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - c.points[i][0], p[1] - c.points[i][1], p[2] - c.points[i][2]), 0)
        const leg = legs.length ? legs.reduce((s, c) => s + segs(c), 0) / legs.length : 0
        sample(mo, fast, 1, () => {})
        const stride = fast * (mo.state.period ?? 0)
        num.stride = leg > 0 ? +(stride / leg).toFixed(2) : null
        if (leg > 0 && (stride / leg < 0.8 || stride / leg > 8)) fail(5, `stride at full speed is ${(stride / leg).toFixed(1)} leg lengths`)
      }
      if (flier) {
        const fm = motion(), wings = plan.chains.filter(c => c.role === 'wing' && c.side > 0), tip = wings[0]?.tip
        if (fm && tip !== undefined) {
          let prev = 0, up = 0, beats = 0, air = 0, climb = 0
          for (let i = 0; i < 300; i++) {
            fm.update(1 / 60, { velocity: [0, i < 150 ? 0.6 * plan.size : 0, fast] })
            if (i < 120) continue
            const y = fm.pose.worldP(tip)[1] - fm.state.pos[1], dy = y - prev
            if (dy < 0 && up > 0) beats++
            up = dy || up; prev = y; air += fm.state.airborne > 0.5 ? 1 : 0; climb += fm.state.vel?.[1] ?? 0
          }
          const secs = 180 / 60, f = beats / secs, span = wings.reduce((s, w) => Math.max(s, Math.abs(w.point(1)[0]) * 2), 0), area = span * span / 6
          const pred = span > 0 ? wingbeat(mass, span, area) : 0
          num.wing = { beats: +f.toFixed(2), predicted: +pred.toFixed(2), airborne: air / 180 }
          if (want(5) && pred > 0 && f > 0 && (f < pred * 0.5 || f > pred * 2)) fail(5, `wingbeat ${f.toFixed(1)} Hz where a flier of this mass and span beats about ${pred.toFixed(1)}`)
          if (want(6) && air / 180 > 0.5 && f < 0.3 && climb / 180 > -0.05) fail(6, 'hangs in the air: airborne without a wingbeat and not gliding down')
        }
      }
    }
  }
  // 7: shape budget
  if (want(7)) {
    const added = plan.masses.length, cut = plan.carves.length
    num.shapes = { added, cut }
    if (added > 60) fail(7, `${added} shapes added (budget 60)`)
    if (cut > 60) fail(7, `${cut} shapes cut (budget 60)`)
    const per = {}
    for (const u of design?.modules ?? []) per[u.slot] = (per[u.slot] ?? 0) + 1
    const doubled = Object.entries(per).filter(([, n]) => n > 1)
    if (doubled.length) fail(7, `more than one module in ${doubled.map(([s, n]) => `${s} (${n})`).join(', ')}`)
  }
  // 8: colour roles
  if (want(8)) {
    const roles = Object.keys(plan.skin?.palette ?? {}).length
    num.colours = roles
    if (roles < 12) fail(8, `${roles} chosen colour roles (needs 12)`)
  }
  // 9: the mouth, opened to its full gape
  if (want(9)) {
    const r = mouthCheck(plan, mesh)
    num.mouth = r.numbers
    for (const why of r.fails) fail(9, why)
  }
  return { id, pass: !fails.length, fails, numbers: num, mesh }
}

// Draw an animal in the pose where it failed: torn edges in cyan (few skins use it), the slope as the floor.
function failTile(plan, r, W, H) {
  const f = r.fails.find(f => f.pose) ?? r.fails[0], pose = f?.pose
  const mesh = pose?.mesh ? { ...r.mesh, position: pose.mesh.position, normal: pose.mesh.normal } : r.mesh
  if (!mesh.color) Object.assign(mesh, paint(plan, r.mesh))
  if (pose?.torn?.length) {
    const c = Float32Array.from(mesh.color), pc = Float32Array.from(mesh.patternColor ?? mesh.color)
    for (const [x, y] of pose.torn) for (const v of [x, y]) { c[v * 3] = pc[v * 3] = 0.02; c[v * 3 + 1] = pc[v * 3 + 1] = 0.9; c[v * 3 + 2] = pc[v * 3 + 2] = 1 }
    Object.assign(mesh, { color: c, patternColor: pc })
  }
  return render(mesh, frameView(mesh, plan, 'quarter', W / H), W, H, 'color')
}

/** Animals to gate: wild seeds from `from`, and the hand-made families. */
export async function animals({ from = 900, count = 24, families = false } = {}) {
  const out = []
  if (families) {
    await import('../src/clades/index.js')
    for (const id of CLADES.keys()) if (!['wild', 'stalker'].includes(id)) out.push({ id, make: () => grow(resolveGenome({ clade: id, archetype: CLADES.get(id).archetypes?.[0]?.name, seed: 1 })) })
  }
  if (count > 0) {
    const W = await import('../src/wild/index.js')
    for (let s = from; s < from + count; s++) out.push({ id: s, make: () => grow(resolveGenome({ clade: 'wild', seed: s, size: W.wild(s).size })) })
  }
  return out
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = {}
  for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); const v = process.argv[i + 1]; if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++ } }
  const from = +(args.from ?? 900), count = +(args.count ?? 24), only = args.only ? String(args.only).split(',').map(Number) : null, t0 = performance.now()
  const list = await animals({ from, count: args.families && !args.from && !args.count ? 0 : count, families: !!args.families })
  const results = [], tiles = [], TW = 256, TH = 192
  for (const a of list) {
    let plan, r
    try { plan = a.make(); r = gates(a.id, plan, { only }) } catch (e) { r = { id: a.id, pass: false, fails: [{ gate: 0, why: `does not build: ${e.message.split('\n')[0].slice(0, 100)}`, owner: 'wild' }], numbers: {} } }
    results.push(r)
    console.log(`${String(a.id).padEnd(12)} ${r.pass ? 'PASS' : 'FAIL'}${r.fails.map(f => `\n    ${f.gate} ${NAME[f.gate] ?? 'build'}: ${f.why} [${f.owner}]`).join('')}`)
    if (!r.pass && plan && r.mesh) try { tiles.push({ id: a.id, gates: [...new Set(r.fails.map(f => f.gate))], rgb: failTile(plan, r, TW, TH) }) } catch { }
    delete r.mesh; for (const f of r.fails) delete f.pose
  }
  // tally
  const per = {}
  for (const r of results) for (const g of new Set(r.fails.map(f => f.gate))) per[g] = (per[g] ?? 0) + 1
  const wildN = list.filter(a => typeof a.id === 'number').length
  const passed = results.filter(r => r.pass).length, label = `${args.families ? 'families' : ''}${args.families && wildN ? ' + ' : ''}${wildN ? `wild ${from}-${from + wildN - 1}` : ''}`
  const summary = `${label}${only ? ` (gates ${only.join(',')} only)` : ''}: ${passed} of ${results.length} pass | fails by gate: ${Object.keys(NAME).filter(g => !only || only.includes(+g)).map(g => `${g} ${NAME[g]} ${per[g] ?? 0}`).join(', ')}`
  console.log('\n' + summary + ` (${((performance.now() - t0) / 1000).toFixed(0)} s)`)
  // the failures, drawn
  const dir = `out/gate`, out = args.out ?? `${dir}/gate-${args.families ? 'families' : from}${only ? '-gates' + only.join('') : ''}.png`
  mkdirSync(dirname(out), { recursive: true })
  if (tiles.length) {
    const cols = Math.min(6, tiles.length), rows = Math.ceil(tiles.length / cols), SW = TW * cols, SH = TH * rows, rgb = new Uint8Array(SW * SH * 3).fill(28)
    tiles.forEach((t, k) => {
      const ox = (k % cols) * TW, oy = Math.floor(k / cols) * TH
      for (let y = 0; y < TH; y++) rgb.set(t.rgb.subarray(y * TW * 3, (y + 1) * TW * 3), ((oy + y) * SW + ox) * 3)
      const x = text(rgb, SW, SH, ox + 4, oy + 4, String(t.id), [235, 235, 235], 2)
      text(rgb, SW, SH, x + 6, oy + 4, t.gates.join(' '), [255, 110, 90], 2)
    })
    png(out, SW, SH, rgb)
    console.log(`failures drawn in ${out}`)
  }
  writeFileSync(out.replace(/\.png$/, '.json'), JSON.stringify(results, null, 1))
  // the history keeps reference runs only (every gate, the families or 50 seeds and more); the rest go to runs.log
  const line = `- ${new Date().toISOString().slice(0, 16).replace('T', ' ')} ${summary}\n`, reference = !only && (args.families || wildN >= 50)
  const hist = args.history ?? (reference ? `${dir}/history.md` : `${dir}/runs.log`)
  mkdirSync(dirname(hist), { recursive: true })
  if (!existsSync(hist)) writeFileSync(hist, reference ? '# Gate history\n\nReference runs: every gate on the families or on 50 fresh seeds or more. Smaller and partial runs are in runs.log.\n\n' : '')
  appendFileSync(hist, line)
}
