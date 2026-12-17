// Torsos: ribcage, waist and pelvis on one spine chain, with the bony landmarks
// that break a silhouette (shoulder blades, withers, hip crests, keel) and the
// hollows between them. The spine runs from the rump (t 0) to the chest (t 1).

import { qEuler, lerp, clamp } from '../../core/math.js'
import { slab, skinHit, fold, hollow, ruck, add, scale, mad, mix, norm, sub, side } from './shape.js'

/** Preset proportions. Every value can be overridden in the options. */
export const TORSOS = {
  cursorial: { depth: 0.46, breadth: 0.78, tuck: 0.85, belly: 0.1, hump: 0, arch: 0.1, slope: 0.04, ribs: 0.55, ridge: 0.3, chest: 1, hips: 1, keel: 0.5, folds: 0, sag: 0, pleats: 0 },
  heavy: { depth: 0.56, breadth: 1.3, tuck: 0.1, belly: 0.8, hump: 0.55, arch: 0.03, slope: 0.14, ribs: 0, ridge: 0.2, chest: 1.08, hips: 1, keel: 0.1, folds: 0.5, sag: 0.5, pleats: 0.4 },
  hunched: { depth: 0.54, breadth: 1.1, tuck: 0.45, belly: 0.3, hump: 0.8, arch: 0.05, slope: 0.24, ribs: 0.15, ridge: 0.25, chest: 1.3, hips: 0.7, keel: 0.3, folds: 0.3, sag: 0.25, pleats: 0 },
  sprawled: { depth: 0.26, breadth: 1.6, tuck: 0.15, belly: 0.45, hump: 0, arch: 0.015, slope: 0.0, ribs: 0.35, ridge: 0.6, chest: 1, hips: 1, keel: 0, folds: 0.3, sag: 0.4, pleats: 0.6 },
  segmented: { depth: 0.3, breadth: 1, segments: 3, waist: 0.55, belly: 0.4, arch: 0.04, slope: 0.02, ridge: 0.5 },
  dome: { depth: 0.36, breadth: 1, belly: 0.2, arch: 0, slope: 0, ridge: 0.3, rim: 0.5 }
}

/** Safe ranges for every option, for genes and sliders. */
export const TORSO_RANGES = {
  length: [0.3, 3], depth: [0.2, 0.65], breadth: [0.6, 1.8], tuck: [0, 1], belly: [0, 1], hump: [0, 1], arch: [-0.08, 0.2],
  slope: [-0.2, 0.35], ribs: [0, 1], ridge: [0, 1], chest: [0.8, 1.4], hips: [0.6, 1.3], keel: [0, 1], folds: [0, 1], sag: [0, 1], pleats: [0, 1],
  segments: [2, 4], waist: [0.3, 0.9], rim: [0, 1]
}

const fit = (o, k, v) => { const r = TORSO_RANGES[k]; return r ? clamp(v, r[0], r[1]) : v }

/**
 * Build a torso.
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} o  type (see TORSOS), hip (height of the hip joint above the ground, builder units),
 *   length (hip to shoulder), and any preset value: depth, breadth, tuck, belly, hump, arch, slope,
 *   ribs, ridge, chest, hips, keel, folds. Ranges in TORSO_RANGES.
 * @returns {object} { spine, L, hip(s), shoulder(s), girdle(t, s), neck, tail, marks }
 */
export function torso(b, o = {}, ctx = {}) {
  const type = o.type ?? 'cursorial', base = TORSOS[type]
  if (!base) throw new RangeError(`Unknown torso "${type}". Known: ${Object.keys(TORSOS).join(', ')}`)
  const p = { ...base }
  for (const k in o) if (o[k] !== undefined) p[k] = fit(p, k, o[k])
  const L = p.length ?? 1, H = o.hip ?? 0.7 * L, name = o.name ?? 'spine'
  if (type === 'segmented') return segmented(b, p, L, H, name, ctx)
  if (type === 'dome') return dome(b, p, L, H, name, ctx)
  return quadruped(b, p, L, H, name, ctx, type)
}

function quadruped(b, p, L, H, name, ctx, type) {
  const terrain = ctx.allo?.terrain ?? 0
  const W = p.breadth, yh = H + 0.07 * L, yw0 = yh + p.slope * L
  // keep daylight under the chest: the brisket may come down to a fifth of the shoulder height
  const sh = yw0 - p.depth * L * 0.5
  const clear = { cursorial: 0.42, heavy: 0.36, hunched: 0.36, sprawled: 0.12 }[type] ?? 0.3
  const depth = Math.min(p.depth, (yw0 - clear * sh) / (0.98 * L))
  const yw = yw0 + p.hump * 0.03 * L, A = p.arch * L
  const zs = [-0.62, -0.42, -0.16, 0.1, 0.36, 0.56].map(z => z * L)
  // the back is an S: up over the loin, a dip behind the withers that deepens with sag, up again at the withers
  const sag = clamp((p.sag ?? 0) + terrain * 0.4), dip = (0.012 + 0.03 * sag) * L
  const ys = [yh - 0.035 * L, yh, yh + A + p.slope * 0.28 * L - sag * 0.015 * L, yh + A * 0.55 + p.slope * 0.68 * L - dip, yw, yw - 0.05 * L]
  const spine = b.chain({
    name, role: 'spine', joints: 6, points: zs.map((z, i) => [0, ys[i], z]),
    radius: [0.095, 0.105, 0.09, 0.1, 0.105, 0.1].map(r => r * L * (0.85 + W * 0.15)),
    width: [0.95, 1.15, 1.0, 0.95, 0.9, 1.0].map(w => w * W), height: [1, 1, 1.05, 1.1, 1.15, 1.1], square: type === 'sprawled' ? 0.25 : 0.1
  })
  const yAt = z => { let i = 0; while (i < zs.length - 2 && z > zs[i + 1]) i++; return lerp(ys[i], ys[i + 1], clamp((z - zs[i]) / (zs[i + 1] - zs[i]))) }
  const tOf = z => clamp((z - zs[0]) / (zs[5] - zs[0]))
  const D = depth * L, C = p.chest, P = p.hips

  // ribcage: deep and keeled at the front, its rear edge flaring at the last ribs
  const chestY = yw - D * 0.47, chestBottom = chestY - D * 0.5
  b.mass({ on: spine, at: [0, chestY, 0.25 * L], r: [0.155 * W * C * L, D * 0.5, 0.34 * L * Math.sqrt(C)], rot: qEuler(0.12, 0, 0), blend: 0.09 * L })
  b.mass({ on: spine, at: [0, chestY + D * 0.12, 0.0], r: [0.15 * W * L, D * 0.32, 0.12 * L], blend: 0.08 * L })
  // the point of the chest between the shoulders
  b.mass({ on: spine, at: [0, chestY + D * 0.05, 0.54 * L], r: [0.075 * W * C * L, D * 0.26, 0.07 * L], blend: 0.05 * L })

  // abdomen: tucked to the loin in runners, hanging below the chest in heavy animals
  const yl = yAt(-0.14 * L), drop = 0.4 + p.belly * 0.24 - p.tuck * 0.22 + sag * 0.06, ry = 0.36 + p.belly * 0.22 - p.tuck * 0.17 + sag * 0.03
  b.mass({ on: spine, at: [0, yl - D * drop, -0.13 * L], r: [0.11 * W * (1 + p.belly * 0.45) * L, D * ry, 0.25 * L], rot: qEuler(-0.08 * p.tuck, 0, 0), blend: 0.12 * L })

  // pelvis, croup and the bony points of the hip
  b.mass({ on: spine, at: [0, yh - 0.02 * L, -0.42 * L], r: [0.115 * W * P * L, 0.11 * P * L, 0.17 * L], rot: qEuler(-0.32, 0, 0), blend: 0.06 * L })
  const crest = 0.6 + p.tuck * 0.4
  b.pair(s => {
    b.mass({ on: spine, at: side(s, [0.088 * W * P * L, yh + 0.05 * L, -0.29 * L]), r: [0.034 * L * crest, 0.03 * L, 0.044 * L], blend: 0.028 * L })
    b.mass({ on: spine, at: side(s, [0.052 * W * P * L, yh + 0.005 * L, -0.58 * L]), r: 0.03 * L * P, blend: 0.025 * L })
  })

  // withers and hump over the shoulder blades
  b.mass({ on: spine, at: [0, yw + 0.06 * L, 0.3 * L], r: [0.035 * L, 0.055 * L, 0.13 * L], rot: qEuler(0.18, 0, 0), blend: 0.04 * L })
  // a hump is long and low, highest over the withers and running out along the back
  if (p.hump > 0.02) {
    const hz = (0.3 - p.slope * 0.15) * L, hh = (0.035 + 0.075 * p.hump) * L
    b.mass({ on: spine, at: [0, yw + hh * 0.35, hz], r: [0.1 * W * (0.7 + p.hump * 0.4) * L, hh + 0.05 * L, (0.2 + 0.1 * p.hump) * L], rot: qEuler(0.18, 0, 0), blend: 0.12 * L })
    b.mass({ on: spine, at: [0, yw - 0.01 * L, hz - 0.22 * L], r: [0.1 * W * L, 0.06 * L + hh * 0.4, 0.2 * L], rot: qEuler(0.1, 0, 0), blend: 0.12 * L })
  }

  // shoulder blades: flat, sloping back from the point of the shoulder to the withers
  const shoulderY = yw - D * 0.52, sx = 0.145 * W * C * L
  const shoulderAt = s => side(s, [sx, shoulderY, 0.47 * L])
  b.pair(s => {
    const top = side(s, [0.06 * W * L, yw + 0.06 * L, 0.24 * L]), foot = mad(shoulderAt(s), [0, 1, 0], 0.04 * L)
    slab(b, spine, top, foot, { wide: 0.075 * L * C, thick: 0.03 * L, face: [s, 0.25, -0.1], blend: 0.04 * L, extra: 1.05 })
    // the spine of the blade: a sharp ridge standing out of the flat plate
    const out = norm([s, 0.25, -0.1]), onBlade = k => mad(skinHit(b, [spine], mad(mix(top, foot, k), out, -0.06 * L), out, L), out, -0.004 * L)
    b.mass({ on: spine, shape: 'wedge', at: onBlade(0.1), to: onBlade(0.8), r: [0.01 * L, 0.012 * L, 0.012 * L, 0.006 * L], up: out, round: 0.004 * L, blend: 0.012 * L })
  })

  // keel along the brisket
  if (p.keel > 0.02) {
    // a crisp keel: a ridge with flat flanks standing down from the brisket
    const kr = 0.022 * L * (0.4 + p.keel), under = z => mad(skinHit(b, [spine], [0, chestY, z], [0, -1, 0], L), [0, 1, 0], kr * 0.3)
    const k0 = under(0.44 * L), k1 = under(0.28 * L), k2 = under(0.1 * L)
    b.mass({ on: spine, shape: 'wedge', at: k0, to: k1, r: [kr * 0.75, kr * 0.8, kr * 0.85, kr], up: [0, -1, 0.15], round: kr * 0.3, blend: 0.025 * L })
    b.mass({ on: spine, shape: 'wedge', at: k1, to: k2, r: [kr * 0.85, kr, kr * 0.4, kr * 0.2], up: [0, -1, 0], round: kr * 0.3, blend: 0.025 * L })
  }

  // vertebral ridge, faint in runners, a row of knuckles in reptiles
  if (p.ridge > 0.02) {
    const n = 11
    for (let i = 0; i < n; i++) {
      const z = lerp(0.34, -0.5, i / (n - 1)) * L, top = skinHit(b, [spine], [0, yAt(z), z], [0, 1, 0], L)
      b.mass({ on: spine, at: mad(top, [0, 1, 0], -0.01 * L), r: [0.014 * L, 0.018 * L * p.ridge + 0.006 * L, 0.022 * L], blend: 0.014 * L })
    }
  }

  // hollows and grooves, carved into the finished flesh of the trunk
  const flank = (s, z, up) => side(s, [0, lerp(chestY, yAt(z), up), z])
  const gaunt = clamp(p.tuck * 0.6 + p.ribs * 0.4 - p.belly * 0.5)
  b.pair(s => {
    // flank hollow between the last rib and the hip crest, under the loin
    hollow(b, spine, [spine], [0, yl - D * 0.12, -0.18 * L], [s, 0.25, 0], { r: [0.075 * L, 0.12 * L, 0.1 * L], depth: (0.008 + 0.022 * gaunt) * L })
    // the hollow behind the shoulder blade, where the triceps meets the ribs
    hollow(b, spine, [spine], [0, chestY + D * 0.18, 0.16 * L], [s, 0.1, -0.15], { r: [0.1 * L, 0.1 * L, 0.05 * L], along: [0, -0.3, -1], depth: (0.006 + 0.012 * gaunt) * L })
    // the costal arch: the line where the last ribs give way to the belly
    fold(b, spine, [spine], [flank(s, 0.02 * L, 0.75), flank(s, -0.02 * L, 0.25), flank(s, 0.02 * L, -0.35), side(s, [0.02 * L, chestBottom + D * 0.12, 0.08 * L])], [[s, 0.2, 0], [s, 0, 0], [s, -0.4, 0], [s * 0.4, -1, 0]], { width: 0.04 * L, depth: (0.004 + 0.014 * gaunt) * L })
  })
  if (p.ribs > 0.05) b.pair(s => {
    // troughs between the ribs, deepest on gaunt runners
    for (let i = 0; i < 5; i++) {
      const z = (0.2 - i * 0.075) * L
      fold(b, spine, [spine], [flank(s, z, 0.6), flank(s, z - 0.03 * L, 0.2), flank(s, z - 0.05 * L, -0.3)], [s, 0.15, 0], { width: 0.03 * L, depth: (0.004 + 0.012 * gaunt) * L * p.ribs })
    }
  })
  // belly pleats: grooves running along the underside of heavy and sprawling bodies
  if (p.pleats > 0.05) {
    const n = 3 + Math.round(p.pleats * 4), low = yl - D * (drop + ry)
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * 0.18 * W * L, dirs = [[x * 2, -1, 0], [x * 2, -1, 0], [x * 2, -1, 0]]
      fold(b, spine, [spine], [[x, chestY, 0.3 * L], [x, low + D * 0.3, -0.05 * L], [x, low + D * 0.3, -0.3 * L]], dirs, { width: 0.018 * L, depth: 0.007 * L * p.pleats })
    }
  }
  // hanging folds with an undercut, on the lower flank and behind the shoulder of heavy animals
  if (p.folds > 0.05) b.pair(s => {
    // geometry carries only the big folds; fine wrinkles are the skin's relief maps.
    // A long drape hangs along the lower flank from behind the elbow to the stifle.
    const r = (0.028 + 0.016 * p.folds + 0.01 * terrain) * L, low = yl - D * (drop + ry * 0.55)
    const path = [0.12, 0.0, -0.12, -0.24].map(z => side(s, [0, lerp(chestBottom + D * 0.3, low, (0.12 - z) / 0.36), z * L]))
    ruck(b, spine, [spine], path, [s, -0.45, 0], { r, hang: [0, -1, 0] })
    ruck(b, spine, [spine], [side(s, [0, yw - D * 0.12, 0.17 * L]), side(s, [0, chestY, 0.13 * L]), side(s, [0, chestBottom + D * 0.18, 0.16 * L])], [[s, 0.3, 0], [s, 0, 0], [s, -0.5, 0.2]], { r: r * 1.2, hang: [0, 0, -1] })
  })

  const hipAt = s => side(s, [0.092 * W * P * L, H, -0.4 * L])
  const at = (z, s) => ({ pos: side(s, [lerp(0.1, 0.13, tOf(z)) * W * L, lerp(H, shoulderY, tOf(z)), z]), t: tOf(z), r: 0.1 * W * L })
  return {
    type, spine, L, H, depth: D, breadth: W, chestBottom, belly: yl - D * (drop + ry), bulk: { fore: Math.sqrt(W * C / 0.8) * clamp(Math.sqrt(depth / 0.46), 0.85, 1.25), hind: Math.sqrt(W * P / 0.8) * clamp(Math.sqrt(depth / 0.46), 0.85, 1.25) },
    hip: s => ({ pos: hipAt(s), t: tOf(-0.4 * L), r: 0.11 * W * P * L, top: yh + 0.08 * L }),
    shoulder: s => ({ pos: shoulderAt(s), t: tOf(0.47 * L), r: 0.12 * W * C * L, top: yw + 0.06 * L }),
    girdle: (t, s) => at(lerp(zs[0], zs[5], t), s),
    neck: { pos: [0, yw - 0.02 * L, 0.6 * L], dir: norm([0, 0.55 + p.slope, 1]), r: 0.11 * L * Math.sqrt(W * C), t: 1 },
    tail: { pos: [0, yh + 0.02 * L, -0.6 * L], dir: norm([0, 0.05, -1]), r: 0.062 * L * Math.sqrt(W * P), t: 0 },
    marks: { withers: [0, yw + 0.1 * L, 0.3 * L], croup: [0, yh + 0.08 * L, -0.42 * L], keel: [0, chestBottom, 0.3 * L], loin: [0, yl + 0.08 * L, -0.15 * L] }
  }
}

// Arthropod tagmata: thorax segments in a row, then a swollen abdomen, each one ringed by a groove.
function segmented(b, p, L, H, name, ctx) {
  const n = Math.round(p.segments), W = p.breadth, D = p.depth * L, A = p.arch * L
  const zs = [-0.7, -0.4, -0.1, 0.18, 0.42, 0.6].map(z => z * L)
  const ys = zs.map((z, i) => H + A * Math.sin(i / 5 * Math.PI) + (i - 2) * p.slope * 0.2 * L)
  const spine = b.chain({ name, role: 'spine', joints: 6, points: zs.map((z, i) => [0, ys[i], z]), radius: 0.075 * L, width: Math.max(1, W), height: 1, square: 0.2 })
  const tOf = z => clamp((z - zs[0]) / (zs[5] - zs[0]))
  // thorax: n plates from the front back to the waist
  const front = 0.62 * L, back = 0.02 * L, step = (front - back) / n
  const centres = []
  for (let i = 0; i < n; i++) {
    const z = front - step * (i + 0.5), t = tOf(z), y = lerp(ys[0], ys[5], t) + 0.01 * L
    const r = [0.13 * W * L * (0.85 + 0.15 * i / n), D * 0.42, step * 0.62]
    b.mass({ on: spine, shape: 'box', at: [0, y, z], r, round: Math.min(r[0], r[1]) * 0.75, rot: qEuler(-0.05, 0, 0), blend: 0.015 * L })
    centres.push([0, y, z])
    if (i) fold(b, spine, [spine], [[0.13 * W * L, y, z + step / 2], [0, y + D * 0.4, z + step / 2], [-0.13 * W * L, y, z + step / 2]], [[1, 0.3, 0], [0, 1, 0], [-1, 0.3, 0]], { width: 0.016 * L, depth: 0.012 * L })
  }
  // petiole and abdomen
  const wz = back - 0.06 * L, wy = lerp(ys[0], ys[5], tOf(wz))
  b.mass({ on: spine, at: [0, wy, wz], r: [0.06 * W * L * p.waist, D * 0.22 * p.waist, 0.06 * L], blend: 0.02 * L })
  const az = -0.38 * L, ay = lerp(ys[0], ys[5], tOf(az)) + D * (0.05 - p.belly * 0.15)
  b.mass({ on: spine, at: [0, ay, az], r: [0.17 * W * L * (1 + p.belly * 0.3), D * (0.55 + p.belly * 0.2), 0.3 * L], rot: qEuler(-0.2 - p.arch, 0, 0), blend: 0.04 * L })
  for (let i = 0; i < 4; i++) {
    const z = az + (0.16 - i * 0.1) * L
    fold(b, spine, [spine], [[0.16 * W * L, ay, z], [0.1 * W * L, ay + D * 0.45, z], [0, ay + D * 0.58, z], [-0.1 * W * L, ay + D * 0.45, z], [-0.16 * W * L, ay, z]], [[1, 0, 0], [0.7, 0.7, 0], [0, 1, 0], [-0.7, 0.7, 0], [-1, 0, 0]], { width: 0.014 * L, depth: 0.01 * L })
  }
  const girdle = (t, s) => {
    const z = lerp(front - step * 0.5, back + step * 0.5, t), y = lerp(ys[0], ys[5], tOf(z))
    return { pos: [s * 0.12 * W * L, y - D * 0.1, z], t: tOf(z), r: 0.05 * L }
  }
  return {
    type: 'segmented', spine, L, H, depth: D, breadth: W, chestBottom: H - D * 0.42, belly: ay - D * 0.6, plates: centres,
    hip: s => girdle(1, s), shoulder: s => girdle(0, s), girdle,
    neck: { pos: [0, ys[5], 0.62 * L], dir: [0, 0.2, 1], r: 0.08 * L, t: 1 },
    tail: { pos: [0, ay, az - 0.28 * L], dir: [0, -0.3, -1], r: 0.05 * L, t: 0 },
    marks: { withers: [0, ys[4] + D * 0.42, 0.4 * L], croup: [0, ay + D * 0.6, az], keel: [0, H - D * 0.42, 0.3 * L], loin: [0, wy, wz] }
  }
}

// A low vault: carapace on top, flat underside, limbs from the rim. rim(angle) places radial limbs.
function dome(b, p, L, H, name, ctx) {
  const W = p.breadth, D = p.depth * L
  const spine = b.chain({ name, role: 'spine', joints: 4, points: [[0, H, -0.45 * L], [0, H + 0.02 * L, 0], [0, H, 0.45 * L]], radius: 0.1 * L, width: W * 1.4, height: 0.95 })
  b.mass({ on: spine, at: [0, H + D * 0.15, 0], r: [0.42 * W * L, D * 0.62, 0.5 * L], blend: 0.06 * L })
  b.mass({ on: spine, at: [0, H - D * 0.1, 0], r: [0.36 * W * L, D * 0.35 * (1 + p.belly), 0.42 * L], blend: 0.08 * L })
  // rim lip where the vault overhangs the body
  if (p.rim > 0.02) b.mass({ on: spine, at: [0, H + D * 0.05, 0], r: [0.46 * W * L, D * 0.16 * p.rim + 0.022 * L, 0.54 * L], blend: 0.035 * L })
  const rim = a => ({ pos: [Math.sin(a) * 0.32 * W * L, H - D * 0.05, Math.cos(a) * 0.36 * L], t: clamp(0.5 + Math.cos(a) * 0.4), r: 0.06 * L, angle: a })
  return {
    type: 'dome', spine, L, H, depth: D, breadth: W, chestBottom: H - D * 0.4, belly: H - D * 0.45, rim,
    hip: s => rim(Math.PI - s * 0.9), shoulder: s => rim(s * 0.9), girdle: (t, s) => rim(s * lerp(0.6, 2.5, 1 - t)),
    neck: { pos: [0, H + D * 0.1, 0.5 * L], dir: [0, 0.1, 1], r: 0.1 * L, t: 1 },
    tail: { pos: [0, H, -0.5 * L], dir: [0, -0.2, -1], r: 0.06 * L, t: 0 },
    marks: { withers: [0, H + D * 0.77, 0], croup: [0, H + D * 0.5, -0.3 * L], keel: [0, H - D * 0.45, 0], loin: [0, H + D * 0.7, -0.15 * L] }
  }
}

/**
 * A neck from the chest to the head: an S-curve leaving the thorax at `rise` radians, a broad
 * muscular base set high in the chest that tapers to under half its width behind the jaw, with a
 * crest of muscle along the top, bands to the points of the shoulders and the windpipe below.
 * @param {import('../../core/plan.js').PlanBuilder} b
 * @param {object} body  the result of torso()
 * @param {object} o  length (body lengths, 0.15 to 1.4), rise (0.1 to 1.3), thick (0.6 to 1.5), curve (0 to 1),
 *   crest (0 to 1), droop (head end turns down, 0 to 1), pleats (grooves along the throat, 0 to 1),
 *   folds (hanging throat folds, 0 to 1; heavy torsos default to 0.7), name
 * @returns {object} { chain, tip, dir, r }  attach the head with head(b, { on: chain })
 */
export function neck(b, body, o = {}, ctx = {}) {
  const L = body.L, len = clamp(o.length ?? 0.45, 0.15, 1.4) * L, rise = clamp(o.rise ?? 0.85, 0.1, 1.3)
  const thick = clamp(o.thick ?? 1, 0.6, 1.5), curve = clamp(o.curve ?? 0.5, 0, 1), crest = clamp(o.crest ?? 0.5, 0, 1), droop = clamp(o.droop ?? 0.4, 0, 1)
  const r0 = body.neck.r * thick * 1.2, base = mad(body.neck.pos, [0, -1, 0], r0 * 0.2)
  // the S: steeper in the middle than at either end
  const ang = [rise * (1 - curve * 0.2), rise * (1 + curve * 0.2), rise * (1 - curve * 0.7), rise * (1 - curve * 1.7) - droop * 0.4]
  const pts = [base]
  for (let i = 0; i < 4; i++) pts.push(mad(pts[i], [0, Math.sin(ang[i]), Math.cos(ang[i])], len / 4))
  const chain = b.chain({
    name: o.name ?? 'neck', role: 'neck', on: body.spine, at: body.neck.t ?? 1, joints: 4, points: pts,
    radius: [r0, r0 * 0.8, r0 * 0.64, r0 * 0.52, r0 * 0.45], height: [1.15, 1.2, 1.15, 1.1, 1.05], width: [1.05, 0.9, 0.85, 0.85, 0.9],
    blend: o.blend ?? r0 * 1.2, limits: [{ max: 0.6, twist: 0.3 }]
  })
  const mid = chain.frame(0.35), up = mid.up
  // crest of muscle from the withers up the top of the neck
  if (crest > 0.02) slab(b, chain, mad(chain.point(0.05), [0, 1, 0], r0 * 0.75), mad(chain.point(0.7), up, chain.radiusAt(0.7) * 0.85), { wide: r0 * 0.45, thick: r0 * (0.25 + crest * 0.3), face: up, blend: r0 * 0.3 })
  // the bands that run down each side from behind the jaw towards the point of the shoulder, lying on the skin
  b.pair(s => {
    const on = t => { const f = chain.frame(t), d = norm(add(scale(f.side, s), scale(f.up, -0.35))); return mad(skinHit(b, [chain], f.pos, d, r0 * 4), d, -chain.radiusAt(t) * 0.12) }
    b.mass({ on: chain, shape: 'capsule', at: on(0.8), to: on(0.12), r: [chain.radiusAt(0.8) * 0.22, r0 * 0.3], blend: r0 * 0.25 })
  })
  // the base widens into the chest instead of plugging into it
  b.mass({ on: chain, at: mad(chain.point(0.04), [0, -1, 0.3], r0 * 0.15), r: [r0 * 1.25, r0 * 1.1, r0 * 0.9], blend: r0 * 0.6 })
  // windpipe under the throat
  const low = t => mad(chain.point(t), chain.frame(t).up, -chain.radiusAt(t) * chain.heightAt(t) * 0.85)
  b.mass({ on: chain, shape: 'capsule', at: low(0.25), to: low(0.92), r: [r0 * 0.14, r0 * 0.1], blend: r0 * 0.2 })
  // the jugular groove either side of the windpipe
  const ring = (t, th) => { const f = chain.frame(t); return norm(add(scale(f.up, Math.cos(th) * chain.heightAt(t)), scale(f.side, Math.sin(th) * chain.widthAt(t)))) }
  b.pair(s => hollow(b, chain, [chain], chain.point(0.45), ring(0.45, s * 2.3), { r: [r0 * 0.22, r0 * 0.4, r0 * 0.9], along: chain.dir(0.45), depth: r0 * 0.07 }))
  // pleats running along the throat
  const pleats = clamp(o.pleats ?? { heavy: 0.3, sprawled: 0.5 }[body.type] ?? 0)
  if (pleats > 0.05) {
    const n = 3 + Math.round(pleats * 5)
    for (let i = 0; i < n; i++) {
      const th = Math.PI + (i / (n - 1) - 0.5) * 1.6, ts = [0.12, 0.45, 0.88]
      fold(b, chain, [chain], ts.map(t => chain.point(t)), ts.map(t => ring(t, th)), { width: r0 * 0.09, depth: r0 * 0.045 * pleats })
    }
  }
  // heavy throats hang in layered folds, each tucked over the next
  const folds = clamp(o.folds ?? { heavy: 0.7 }[body.type] ?? 0)
  if (folds > 0.05) {
    const n = 2 + Math.round(folds * 2), r = Math.max(0.028 * L, r0 * 0.16)
    for (let i = 0; i < n; i++) {
      const t = lerp(0.25, 0.8, i / Math.max(1, n - 1)), c = chain.point(t), ths = [-1.15, -0.55, 0, 0.55, 1.15].map(k => Math.PI + k)
      ruck(b, chain, [chain], ths.map(() => c), ths.map(th => ring(t, th)), { r: r * (1 - i * 0.12), hang: scale(chain.dir(t), -1) })
    }
  }
  const tip = pts[4]
  return { chain, tip, dir: norm(sub(pts[4], pts[3])), r: r0 * 0.42 }
}
