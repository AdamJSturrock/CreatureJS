// Bells other than the round jellyfish. Drifting animals solved the same problem many ways:
//   box       a square bell with a stiff paddle at each corner, a bunch of long tentacles from every paddle
//   comb      an egg of jelly with eight rows of beating combs and two long fishing tentacles, no bell at all
//   chain     a colony on one stem: a small float, a column of swimming bells, then a curtain of tentacles
//   cassiopea an upside-down jelly lying on the floor, its frilled oral arms held up to the light
//   manowar   a gas float with a sail along its crest, riding the surface, tentacles trailing under one end
// The jelly is thick at the middle and thin at the margin; tentacles are swept tubes; pulses come from the
// 'jet' drive on the chain named 'bell'.

import { defineModule } from '../modules/index.js'
import { defineRecipe } from './index.js'
import { add, scale, norm, mad, lerp, qEuler } from '../../core/math.js'

const TAU = Math.PI * 2, PI = Math.PI
const SHAPES = ['box', 'comb', 'chain', 'cassiopea', 'manowar']

/** A hanging tentacle from a point: falls, drifts sideways, thins to a thread. */
function hang(b, on, at, name, root, len, out, r0, sway = 0.05) {
  const side = norm([out[2], 0, -out[0]])
  const p = [root, add(root, [out[0] * sway, -len * 0.3, out[2] * sway]), add(add(root, scale(side, sway)), [0, -len * 0.64, 0]), add(add(root, scale(side, -sway * 0.8)), [-out[0] * sway, -len, -out[2] * sway])]
  return b.chain({ name, role: 'tentacle', on, at, joints: 5, points: p, radius: [r0, r0 * 0.6, r0 * 0.35, r0 * 0.12], build: 'sweep', blend: r0 * 0.4, limits: [{ max: 0.7 }], style: { ignoreSize: true } })
}
const side = a => Math.sin(a) >= 0 ? '.L' : '.R'

export const bells = defineModule({
  id: 'bells', slot: 'whole', tags: ['bell', 'sea', 'air', 'drift'],
  // grown only when a bell recipe asks for it
  fits: d => d.plan === 'bell' && BUILDS.has(d.recipe) ? 1 : 0,
  params: { shape: SHAPES, trail: [0.8, 1.3], bulk: [0.9, 1.12], count: { int: [3, 5] } },
  why: d => ABOUT[d.recipe] ?? 'it drifts and pulses',
  grow(b, parts, d, ctx) {
    const p = ctx.params, shape = p.shape, T = p.trail * Math.min(1.3, Math.max(0.8, (d.body?.trail ?? 1.8) / 1.8)), K = p.bulk
    let spine, limbs = [], end = { ground: false, measure: 'height' }

    if (shape === 'box') {
      // a squared bell, a little taller than wide, its margin turned in to a velum
      const R = 0.2 * K, top = 1.25 + T * 0.4, H = R * 1.25
      spine = b.chain({ name: 'bell', role: 'bell', joints: 3, points: [[0, top - H, 0], [0, top - H * 0.45, 0], [0, top, 0]], radius: [R, R * 1.02, R * 0.72], width: 1, height: 1, square: 0.72, up: [0, 0, 1], soft: 1 })
      b.carve({ on: spine, shape: 'hollow', at: [0, top - H * 1.55, 0], r: [R * 0.72, R * 0.6, R * 0.72], depth: R * 0.35, region: 'inner' })
      // ridges down each corner and a paddle hanging from it, each fringed with tentacles
      for (let i = 0; i < 4; i++) {
        const a = (i + 0.5) / 4 * TAU, out = [Math.sin(a), 0, Math.cos(a)], c = [out[0] * R * 1.05, top - H * 0.95, out[2] * R * 1.05]
        b.mass({ on: spine, shape: 'capsule', at: add(c, [0, H * 0.75, 0]), to: c, r: [R * 0.12, R * 0.1], blend: R * 0.08 })
        const pad = add(c, [out[0] * R * 0.05, -R * 0.28, out[2] * R * 0.05])
        b.mass({ on: spine, at: pad, r: [R * 0.14, R * 0.3, R * 0.14], rot: qEuler(0, a, 0), blend: R * 0.08 })
        for (let j = 0; j < p.count; j++) {
          const f = (j - (p.count - 1) / 2) * 0.18, o = norm([out[0] + Math.cos(a) * f, 0, out[2] - Math.sin(a) * f])
          limbs.push({ chain: hang(b, spine, 0, `arm${i}_${j}${side(a)}`, add(pad, [0, -R * 0.25, 0]), T * (0.9 + 0.1 * j / p.count), o, 0.012 * K, 0.04) })
        }
      }
    } else if (shape === 'comb') {
      // an egg of clear jelly, narrower at the mouth below, with eight comb rows from pole to pole
      const R = 0.24 * K, top = 1.2 + T * 0.3, H = R * 2.3
      spine = b.chain({ name: 'bell', role: 'bell', joints: 3, points: [[0, top - H, 0], [0, top - H * 0.55, 0], [0, top - H * 0.15, 0], [0, top, 0]], radius: [R * 0.55, R, R * 0.92, R * 0.35], width: 1, height: 0.92, up: [0, 0, 1], soft: 1 })
      b.carve({ on: spine, at: [0, top - H * 1.02, 0], r: [R * 0.3, R * 0.2, R * 0.15], region: 'mouth' })
      for (let i = 0; i < 8; i++) b.part('fin', { on: spine, from: 0.12, to: 0.92, theta: (i + 0.5) / 8 * TAU - PI, height: [0.5, 1, 1, 0.5].map(h => h * R * 0.13), lean: 0, rays: 28, scallop: 0.5, thickness: 0.002, rows: 30, pleats: 14, pleat: 0.3 })
      // two fishing tentacles from pouches on the sides, trailing far behind and below
      for (const s of [1, -1]) {
        const root = [s * R * 0.92, top - H * 0.5, 0]
        b.mass({ on: spine, at: root, r: [R * 0.14, R * 0.3, R * 0.14], blend: R * 0.1 })
        limbs.push({ chain: hang(b, spine, 0.5, `arm${s > 0 ? 0 : 1}${s > 0 ? '.L' : '.R'}`, add(root, [s * R * 0.1, -R * 0.2, 0]), T * 1.1, [s, 0, 0], 0.01 * K, 0.12) })
      }
    } else if (shape === 'chain') {
      // a float, a column of swimming bells, then the fishing stem
      const R = 0.07 * K, top = 1.3 + T * 0.4, L = 0.55
      spine = b.chain({ name: 'bell', role: 'bell', joints: 5, points: [[0, top, 0], [0, top - L * 0.3, 0.01], [0, top - L * 0.6, -0.01], [0, top - L, 0]], radius: [R * 0.9, R * 0.35, R * 0.32, R * 0.3], width: 1, height: 1, up: [0, 0, 1], soft: 1 })
      b.mass({ on: spine, at: [0, top + R * 0.5, 0], r: [R * 0.75, R * 1.4, R * 0.75], blend: R * 0.3 })
      const n = 6
      for (let i = 0; i < n; i++) {
        const s = i % 2 ? 1 : -1, y = top - L * (0.12 + 0.13 * i), at = [s * R * 1.1, y, (i % 3 - 1) * R * 0.3]
        b.mass({ on: spine, at, r: [R * 1.05, R * 1.25, R * 1], rot: qEuler(0, 0, s * 0.5), blend: R * 0.25 })
        b.carve({ on: spine, shape: 'hollow', at: add(at, [s * R * 0.9, -R * 0.7, 0]), r: [R * 0.5, R * 0.45, R * 0.5], depth: R * 0.25, region: 'inner' })
      }
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU, out = [Math.sin(a), 0, Math.cos(a)], y = top - L * (0.82 + 0.03 * (i % 3))
        limbs.push({ chain: hang(b, spine, 0.9, `arm${i}${side(a)}`, [out[0] * R * 0.3, y, out[2] * R * 0.3], T * (0.8 + 0.25 * ((i * 5) % 8) / 8), out, 0.007 * K, 0.06) })
      }
    } else if (shape === 'cassiopea') {
      // upside down on the floor: a flat saucer, rim down, a bush of frilled arms on its upturned face
      const R = 0.42 * K, Y = R * 0.16
      // the disc is a flat lens of jelly; the chain is only its thick middle
      spine = b.chain({ name: 'bell', role: 'bell', joints: 2, points: [[0, Y * 0.5, 0], [0, Y, 0], [0, Y * 1.5, 0]], radius: [R * 0.22, R * 0.26, R * 0.2], width: 1, height: 1, up: [0, 0, 1], soft: 1 })
      b.mass({ on: spine, at: [0, Y, 0], r: [R, R * 0.16, R], blend: R * 0.15 })
      b.mass({ on: spine, at: [0, Y * 1.35, 0], r: [R * 0.4, R * 0.14, R * 0.4], blend: R * 0.12 })
      for (let i = 0; i < 8; i++) {
        const a = (i + 0.5) / 8 * TAU, out = [Math.sin(a), 0, Math.cos(a)], root = [out[0] * R * 0.22, Y * 1.6, out[2] * R * 0.22]
        const len = R * (1 + 0.2 * (i % 2)), up = norm([out[0] * 0.7, 1, out[2] * 0.7])
        const pts = [root, mad(root, up, len * 0.4), add(mad(root, up, len * 0.75), scale(out, len * 0.12)), add(mad(root, up, len * 0.9), scale(out, len * 0.35))]
        const arm = b.chain({ name: `arm${i}${side(a)}`, role: 'tentacle', on: spine, at: 1, joints: 3, points: pts, radius: [0.05, 0.04, 0.03, 0.018].map(r => r * K), blend: 0.03 * K, limits: [{ max: 0.5 }], style: { ignoreSize: true } })
        limbs.push({ chain: arm })
        // ruffled frills along each arm, the colour of the algae living in them
        for (const t of [0.45, 0.75, 1]) b.part('fan', { on: arm, t, theta: 0, dir: norm(add(up, scale(out, 0.8))), length: R * 0.3, spread: 2.6, rays: 9, scallop: 0.35, ruffle: 0.4, cup: 0.4 })
      }
      // it lies where it was built, on the floor: grounding needs feet, and it has none
      end = { ground: false, measure: 'length' }
    } else {
      // man o' war: a long tilted float with a crested sail, tentacles hanging under the low end
      const R = 0.15 * K, top = 1.1 + T * 0.5, L = 0.62
      spine = b.chain({ name: 'bell', role: 'bell', joints: 4, points: [[0, top - 0.03, -L * 0.5], [0, top, -L * 0.15], [0, top + 0.04, L * 0.2], [0, top + 0.1, L * 0.5]], radius: [R * 0.8, R, R * 0.92, R * 0.5], width: 0.85, height: 0.95, soft: 1 })
      b.part('fin', { on: spine, from: 0.1, to: 0.95, theta: 0, height: [0.5, 1.4, 1.6, 0.8].map(h => h * R), lean: -0.15, rays: 18, scallop: 0.25, pleats: 6, pleat: 0.2, rows: 24, cup: 0.15 })
      for (let i = 0; i < 9; i++) {
        const z = lerp(-L * 0.45, -L * 0.05, (i % 5) / 4), x = (i - 4) * R * 0.12, a = Math.atan2(x, 1)
        limbs.push({ chain: hang(b, spine, 0.25, `arm${i}${x >= 0 ? '.L' : '.R'}`, [x, top - R * 0.8, z], T * (0.8 + 0.3 * ((i * 4) % 9) / 9), [Math.sin(a), 0, -0.3], 0.008 * K, 0.07) })
      }
      // a cluster of short polyps under the float
      for (let i = 0; i < 5; i++) b.mass({ on: spine, at: [(i - 2) * R * 0.25, top - R * 0.9, -L * 0.25 + (i % 2) * R * 0.3], r: R * 0.16, blend: R * 0.12 })
    }
    b.drive('jet', { chain: 'bell', squeeze: shape === 'cassiopea' ? 0.12 : shape === 'manowar' ? 0.02 : 0.25 })
    if (!end.ground) b.drive('drift', { bob: shape === 'manowar' ? 0.02 : 0.04 })
    b.socket('core', { on: spine, t: 0.5 })
    // clear pale jelly unless the animal has a coat of its own; the man o' war's float is tinted blue-violet
    const jelly = shape === 'manowar' ? [0x8a9fd0, 0xb8c4e8, 0xd6dcf0, 0x6f7fb8] : shape === 'cassiopea' ? [0x8c8a6a, 0xa8a27c, 0xc8c4a8, 0x5d6b48] : [0xb9c6cf, 0xcdd6dc, 0xe2e7ea, 0x9fb0bc]
    const palette = d.skin?.coat ? {} : { dorsal: jelly[0], flank: jelly[1], ventral: jelly[2], limb: jelly[3], extremity: jelly[3], membrane: jelly[1] }
    return { body: { spine, L: 1 }, limbs, head: null, end, ornaments: 'own', skin: { covering: 'gel', gelGlow: 0.9, gelTint: 0.9, palette } }
  }
})

const ABOUT = {
  boxjelly: 'a square bell with a paddle at each corner, every paddle trailing a bunch of stinging tentacles',
  combjelly: 'an egg of clear jelly rowed by eight shimmering rows of combs, fishing with two long tentacles',
  siphonophore: 'a colony on one stem: a float, a column of swimming bells and a curtain of fishing threads',
  cassiopea: 'it lies upside down on the floor and holds its frilled arms up to the light',
  manowar: 'a gas float with a sail rides the wind; its tentacles trail far below'
}
const BUILDS = new Set(Object.keys(ABOUT))
const SHAPE = { boxjelly: 'box', combjelly: 'comb', siphonophore: 'chain', cassiopea: 'cassiopea', manowar: 'manowar' }
const FITS = {
  boxjelly: L => L.domain === 'sea' ? (L.home === 'reef' ? 1.5 : 1) : 0.15,
  combjelly: L => L.domain === 'sea' ? (L.home === 'abyss' || L.home === 'ocean' ? 1.4 : 0.9) : 0.1,
  siphonophore: L => L.domain === 'sea' ? (L.home === 'abyss' ? 1.6 : 1) : 0.3,
  cassiopea: L => L.domain === 'sea' && L.home === 'reef' ? 1.6 : L.domain === 'sea' ? 0.5 : 0,
  manowar: L => L.domain === 'air' ? 1.6 : L.home === 'ocean' ? 1.2 : 0.4
}
for (const id of BUILDS) defineRecipe({
  id, plans: ['bell'], about: ABOUT[id], fits: FITS[id], whole: 'bells',
  params: r => ({ shape: SHAPE[id], trail: r.range(0.85, 1.25), bulk: r.range(0.92, 1.1), count: r.int(3, 5) }),
  build(d, r, k) { k.body({ trail: k.u(1.4, 2.4) }) }
})
