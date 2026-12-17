// Head kit: skulls, eyes, lids and mouths that every clade grows from its neck.
//
//   import { head } from './kit/head.js'
//   const h = head(b, { on: neck, family: 'predator', length: 0.34, temper: 'menacing', allo })
//   h.head, h.jaw, h.eyes[0].eye, h.surf(z, theta), h.point(x, y, z)
//
// A head is built in a local frame measured in head lengths: x to the creature's left, y up,
// z forward from the back of the skull (0) to the tip of the snout (1). The skull is pitched
// nose down by `pitch`. `h.point` turns local numbers into builder space and `h.surf(z, theta)`
// finds the skin of the skull at a place, so a clade can hang horns, frills or ears on it.
// Clades that sculpt their own skull can still use headFrame() and cameraEye().
//
// Families: predator, grazer, shovel, serpent, flat, casque, round, insect, turret, dome.
// Jaws: single, split, petal, beak, mandibles, baleen, trunk.
//
// Skin regions (plan.regions), for src/skin:
//   socket    the hollow round an eye, under the brow. Darker, a little wet
//   lid       eyelid margins and the tear line along the lower lid (written by the eye part). Dark, wet
//   mouth     inside of the mouth: palate, tongue bed, throat. Dark, blood tinted, wet
//   lip       the lip line where the mouth closes. Darker than the face, often pigmented
//   gum       the flesh teeth sit in (tooth collars). Blood tinted, wet
//   nostril   inside a nostril or a trunk tip. Very dark
//   ear       an ear hole or tympanum. Dark
//   pit       heat pits and whisker pits along the lip. Dark dots
//   beak      keratin of a beak, baleen and casque rims. Hard, takes the `hard` colours, low roughness
//
// Joints for motion:
//   role 'jaw'    jaws (also split halves, petals, mandibles). Closed at rest with b.rest();
//                 style.open is the modelled opening in radians, style.axis the axis it opens about
//   role 'eye'    one bone per eyeball, base at the ball's centre, pointing along the gaze
//   role 'lid'    one bone per lid, base at the ball's centre. style.blink = { axis, angle }: turning
//                 the base joint by qAxis(axis, angle * blink) closes the lid. style.eye is the eye chain id
//   role 'tongue', 'trunk', 'stalk'   passive chains that springs may drive
//
// Sockets: mouth, eyes, muzzle, throat.

import { add, scale, mad, norm, cross, perp, dot, mix, clamp, lerp, smoothstep, qAxis, qLook, TAU } from '../../core/math.js'
import { Field } from '../../body/field.js'

const D = Math.PI / 180

/**
 * Lid and brow settings per temperament. cover: share of the iris the upper lid hides at rest.
 * lower: how far up the lower lid reaches (1 is tangent to the iris). tilt: slant of the upper
 * lid in radians, positive drops the inner corner (a hard, angry look). arch: 1 a round upper
 * margin, 0.5 a flat one. brow: weight of the brow ridge.
 */
export const TEMPERS = {
  calm: { cover: 0.2, lower: 0.95, tilt: 0.03, arch: 0.85, brow: 0.8 },
  wary: { cover: 0.27, lower: 0.9, tilt: 0.05, arch: 0.8, brow: 1 },
  menacing: { cover: 0.33, lower: 0.86, tilt: 0.13, arch: 0.72, brow: 1.3 }
}

// A family is a skull profile in head lengths and the landmarks that make it read.
//   skull    control points of the head chain: [y, z, radius, width, height]
//   jaw      mandible, designed closed: [y, z, radius, width, height] from hinge to chin
//   eye      z, theta (angle round the skull from the top), gaze [x outwards, y, z], radius, depth (recess)
//   gape     share of the skull length the mouth opens along
const FAMILIES = {
  predator: {
    skull: [[0.06, -0.02, 0.17, 1.05, 0.95], [0.08, 0.25, 0.19, 1.2, 0.92], [0.07, 0.52, 0.155, 1.0, 0.9], [0.045, 0.76, 0.125, 0.85, 0.92], [0.025, 0.9, 0.108, 0.85, 0.92]],
    square: 0.6, jawSquare: 0.6, pitch: 0.22,
    jaw: [[-0.1, 0.16, 0.1, 1.4, 1.1], [0, 0.55, 0.08, 1.02, 0.88], [0, 0.9, 0.065, 0.92, 0.82]],
    eye: { z: 0.5, theta: 0.72, gaze: [0.42, 0.04, 0.9], radius: 0.052, depth: 0.45 },
    gape: 0.62, brow: 1, cheek: 1.1, temple: 1, masseter: 1.2, crest: 0.6, muzzle: 'planes', nostril: { z: 0.97, theta: 0.55 }, ear: { z: 0.12, theta: 1.35 }
  },
  grazer: {
    skull: [[0.07, 0, 0.14, 1, 1], [0.085, 0.22, 0.15, 1.02, 0.98], [0.04, 0.45, 0.12, 0.9, 1.08], [-0.05, 0.74, 0.092, 0.74, 1.12], [-0.11, 1, 0.085, 0.82, 1]],
    square: 0.2, pitch: 0.55,
    jaw: [[-0.06, 0.16, 0.1, 1.25, 1.3], [-0.155, 0.55, 0.07, 0.9, 1.05], [-0.2, 0.93, 0.055, 1, 0.8]],
    eye: { z: 0.36, theta: 1.08, gaze: [0.94, 0.2, 0.28], radius: 0.042, depth: 0.42 },
    gape: 0.32, brow: 0.55, cheek: 0.8, temple: 0.4, masseter: 1.35, crest: 0, muzzle: 'soft', nostril: { z: 0.97, theta: 1.0 }, ear: { z: 0.1, theta: 1.0 }
  },
  shovel: {
    skull: [[0.02, 0, 0.14, 1.3, 0.75], [0.04, 0.25, 0.155, 1.6, 0.62], [0.035, 0.55, 0.15, 1.75, 0.52], [0.012, 0.8, 0.13, 1.8, 0.45], [-0.008, 1, 0.1, 1.6, 0.42]],
    square: 0.55, pitch: 0.08,
    jaw: [[-0.05, 0.15, 0.11, 2.1, 0.5], [-0.07, 0.55, 0.11, 2.05, 0.38], [-0.068, 0.97, 0.085, 1.75, 0.38]],
    eye: { z: 0.44, theta: 0.42, gaze: [0.4, 0.9, 0.2], radius: 0.038, depth: 0.45 },
    gape: 0.85, brow: 0.8, cheek: 0.35, temple: 0, masseter: 0.6, crest: 0, muzzle: 'flat', nostril: { z: 0.93, theta: 0.25 }, ear: null
  },
  serpent: {
    skull: [[0.03, 0, 0.13, 1.4, 0.75], [0.05, 0.25, 0.15, 1.45, 0.62], [0.045, 0.55, 0.12, 1.3, 0.62], [0.02, 0.8, 0.09, 1.1, 0.66], [0.0, 0.94, 0.07, 1.0, 0.66]],
    square: 0.45, jawSquare: 0.4, pitch: 0.05,
    jaw: [[-0.06, 0.12, 0.1, 1.8, 0.55], [0, 0.55, 0.075, 1.5, 0.55], [0, 0.92, 0.05, 1.2, 0.6]],
    eye: { z: 0.6, theta: 1.0, gaze: [0.85, 0.2, 0.5], radius: 0.04, depth: 0.4 },
    gape: 0.88, brow: 1.4, cheek: 0.5, temple: 0.2, masseter: 0.8, crest: 0, occiput: 0, muzzle: 'planes', nostril: { z: 0.96, theta: 0.8 }, alar: 0, ear: null, pits: true
  },
  flat: {
    skull: [[0.08, 0, 0.21, 1.05, 0.95], [0.12, 0.26, 0.25, 1.1, 0.92], [0.08, 0.6, 0.22, 1.06, 0.86], [0.0, 0.86, 0.17, 0.98, 0.78], [-0.05, 1, 0.13, 0.95, 0.75]],
    square: 0.3, pitch: 0.12,
    jaw: [[-0.08, 0.34, 0.12, 1.5, 0.8], [-0.17, 0.66, 0.1, 1.3, 0.72], [-0.19, 0.92, 0.08, 1.15, 0.8]],
    eye: { z: 0.74, theta: 0.72, gaze: [0.3, 0.02, 0.95], radius: 0.055, depth: 0.5 },
    gape: 0.5, brow: 1.45, cheek: 1.2, temple: 0.5, masseter: 0.8, crest: 0, muzzle: 'soft', nostril: { z: 0.985, theta: 0.5 }, ear: { z: 0.3, theta: 1.4 }
  },
  casque: {
    skull: [[0.06, 0, 0.14, 0.92, 1], [0.11, 0.2, 0.155, 0.9, 1.04], [0.09, 0.42, 0.13, 0.84, 1.04], [0.02, 0.6, 0.1, 0.8, 1], [-0.04, 0.72, 0.075, 0.8, 1]],
    square: 0.15, pitch: 0.1,
    jaw: [[-0.07, 0.2, 0.075, 1.35, 0.85], [-0.12, 0.55, 0.05, 1, 0.8], [-0.17, 0.95, 0.018, 0.8, 0.7]],
    eye: { z: 0.36, theta: 1.0, gaze: [0.75, 0.12, 0.65], radius: 0.055, depth: 0.45 },
    gape: 0.4, brow: 0.7, cheek: 0.45, temple: 0.3, masseter: 0.5, crest: 0, muzzle: 'beak', nostril: { z: 0.66, theta: 0.65 }, ear: null, casque: true
  },
  round: {
    skull: [[0.1, 0, 0.24, 1, 1], [0.15, 0.27, 0.29, 1.05, 0.96], [0.12, 0.56, 0.26, 1.06, 0.93], [0.03, 0.82, 0.19, 0.96, 0.88], [-0.04, 1, 0.12, 0.88, 0.85]],
    square: 0.08, pitch: 0.1,
    jaw: [[-0.08, 0.38, 0.13, 1.4, 0.78], [-0.17, 0.68, 0.095, 1.15, 0.7], [-0.18, 0.92, 0.07, 1, 0.75]],
    eye: { z: 0.66, theta: 0.95, gaze: [0.62, 0.06, 0.78], radius: 0.072, depth: 0.42 },
    gape: 0.4, brow: 0.85, cheek: 0.9, temple: 0, masseter: 0.6, crest: 0, muzzle: 'soft', nostril: { z: 0.99, theta: 0.45 }, ear: { z: 0.3, theta: 1.3 }
  },
  insect: {
    skull: [[0.04, 0, 0.2, 1, 0.95], [0.07, 0.25, 0.26, 1.1, 0.92], [0.06, 0.55, 0.26, 1.1, 0.9], [0.02, 0.78, 0.22, 1.05, 0.85], [-0.04, 0.9, 0.15, 0.95, 0.8]],
    square: 0.18, pitch: 0.35,
    jaw: null,
    eye: { z: 0.52, theta: 1.1, gaze: [0.92, 0.25, 0.3], radius: 0.12, depth: 0.62 },
    gape: 0, brow: 0, cheek: 0, temple: 0, masseter: 0, crest: 0, muzzle: 'clypeus', nostril: null, ear: null
  },
  turret: {
    skull: [[0.06, 0, 0.26, 0.95, 1.1], [0.2, 0.2, 0.36, 0.95, 1.15], [0.24, 0.5, 0.38, 0.92, 1.15], [0.12, 0.78, 0.3, 0.9, 1.05], [-0.02, 0.9, 0.2, 0.9, 0.95]],
    square: 0.05, pitch: 0,
    jaw: [[-0.06, 0.5, 0.1, 1.3, 0.7], [-0.12, 0.7, 0.08, 1.1, 0.7], [-0.14, 0.84, 0.06, 1, 0.7]],
    eye: { z: 0.7, theta: 1.25, gaze: [0.75, -0.05, 0.66], radius: 0.085, depth: 0.25 },
    gape: 0.25, brow: 1.5, cheek: 0, temple: 0, masseter: 0, crest: 0, muzzle: 'none', nostril: null, ear: null, hood: true
  },
  dome: {
    skull: [[0.1, 0, 0.2, 1.05, 1], [0.17, 0.25, 0.23, 1.1, 1.02], [0.12, 0.5, 0.2, 1.05, 0.98], [0.02, 0.78, 0.15, 0.95, 0.95], [-0.04, 1, 0.11, 0.9, 0.9]],
    square: 0.3, pitch: 0.35,
    jaw: [[-0.08, 0.2, 0.11, 1.55, 1.05], [-0.16, 0.58, 0.085, 1.25, 0.9], [-0.17, 0.95, 0.065, 1.1, 0.85]],
    eye: { z: 0.55, theta: 1.0, gaze: [0.6, 0.0, 0.8], radius: 0.04, depth: 0.5 },
    gape: 0.48, brow: 1.6, cheek: 1.1, temple: 0.6, masseter: 1.2, crest: 0, muzzle: 'planes', nostril: { z: 0.97, theta: 0.6 }, ear: { z: 0.15, theta: 1.3 }, boss: true
  }
}
export const FAMILY_NAMES = Object.keys(FAMILIES)

// Some families change shape with body size, as real ones do. Each entry is a list of
// [size in metres, profile]; head() blends the two profiles either side of the animal's size.
// Grazers: short round rodent faces when small, long deep faces in the middle, broad heavy bovid
// heads when big. All end in a soft nose pad, never a bare tube.
const BY_SIZE = {
  grazer: [
    [0.35, {
      skull: [[0.08, 0, 0.25, 1.0, 1.0], [0.13, 0.3, 0.29, 1.05, 0.96], [0.08, 0.6, 0.23, 1.0, 0.95], [-0.02, 0.85, 0.16, 0.95, 0.95], [-0.05, 0.98, 0.115, 0.95, 0.92]],
      square: 0.1, pitch: 0.3,
      jaw: [[-0.08, 0.36, 0.12, 1.3, 0.85], [0, 0.66, 0.09, 1.05, 0.8], [0, 0.92, 0.065, 0.95, 0.8]],
      eye: { z: 0.5, theta: 1.0, gaze: [0.9, 0.15, 0.42], radius: 0.085, depth: 0.42 },
      gape: 0.22, brow: 0.45, cheek: 0.9, temple: 0, masseter: 1.0, crest: 0, muzzle: 'pad', pad: { width: 0.065, height: 0.05, stand: 0.03, nostril: 0.016, split: true }, nostril: null, ear: { z: 0.28, theta: 1.25 }
    }],
    [1.6, {
      skull: [[0.07, 0, 0.15, 1.0, 1.0], [0.085, 0.22, 0.16, 1.0, 1.0], [0.05, 0.45, 0.13, 0.88, 1.12], [-0.03, 0.74, 0.112, 0.8, 1.2], [-0.08, 0.96, 0.108, 0.88, 1.12]],
      square: 0.2, pitch: 0.55,
      jaw: [[-0.06, 0.16, 0.11, 1.25, 1.4], [0, 0.55, 0.085, 0.85, 1.25], [0, 0.92, 0.072, 0.95, 0.95]],
      eye: { z: 0.37, theta: 1.08, gaze: [0.94, 0.2, 0.28], radius: 0.05, depth: 0.42 },
      gape: 0.3, brow: 0.6, cheek: 0.9, temple: 0.4, masseter: 1.35, crest: 0, muzzle: 'pad', pad: { width: 0.09, height: 0.07, stand: 0.04, nostril: 0.03 }, nostril: null, ear: { z: 0.1, theta: 1.0 }
    }],
    [8, {
      skull: [[0.1, 0, 0.2, 1.15, 1.0], [0.14, 0.25, 0.22, 1.25, 0.98], [0.08, 0.5, 0.18, 1.2, 1.05], [0.0, 0.76, 0.155, 1.15, 1.05], [-0.04, 0.95, 0.145, 1.22, 1.0]],
      square: 0.35, pitch: 0.45,
      jaw: [[-0.08, 0.2, 0.13, 1.45, 1.3], [0, 0.58, 0.1, 1.2, 1.1], [0, 0.93, 0.088, 1.15, 0.95]],
      eye: { z: 0.45, theta: 1.0, gaze: [0.85, 0.1, 0.5], radius: 0.036, depth: 0.5 },
      gape: 0.36, brow: 1.4, cheek: 1.1, temple: 0.5, masseter: 1.3, crest: 0, muzzle: 'pad', pad: { width: 0.15, height: 0.085, stand: 0.045, nostril: 0.04 }, nostril: null, ear: { z: 0.12, theta: 1.25 }, shelf: true
    }]
  ]
}

// Hunters: short-faced weasel and cat heads with big forward eyes when small, the wolf-like wedge in
// the middle, deep heavy-jawed heads with small eyes and big jaw muscles when big.
BY_SIZE.predator = [
  [0.3, {
    skull: [[0.07, 0, 0.22, 1.05, 1.0], [0.11, 0.28, 0.25, 1.12, 0.95], [0.07, 0.55, 0.19, 1.0, 0.92], [0.025, 0.8, 0.13, 0.9, 0.9], [0.005, 0.95, 0.1, 0.9, 0.88]],
    square: 0.45, jawSquare: 0.45, pitch: 0.18,
    jaw: [[-0.08, 0.25, 0.1, 1.4, 1.0], [0, 0.6, 0.075, 1.0, 0.85], [0, 0.92, 0.06, 0.9, 0.8]],
    eye: { z: 0.56, theta: 0.68, gaze: [0.34, 0.04, 0.94], radius: 0.068, depth: 0.42 },
    gape: 0.55, brow: 0.8, cheek: 1, temple: 0.6, masseter: 1.1, crest: 0.2, muzzle: 'planes', nostril: { z: 0.97, theta: 0.5 }, ear: { z: 0.2, theta: 1.3 }
  }],
  [1.5, FAMILIES.predator],
  [8, {
    skull: [[0.08, -0.02, 0.19, 1.1, 1.05], [0.11, 0.25, 0.21, 1.25, 1.05], [0.09, 0.52, 0.18, 1.1, 1.0], [0.055, 0.76, 0.15, 0.95, 1.0], [0.035, 0.92, 0.13, 0.9, 0.98]],
    square: 0.6, jawSquare: 0.6, pitch: 0.18,
    jaw: [[-0.12, 0.16, 0.12, 1.45, 1.25], [0, 0.55, 0.1, 1.05, 1.0], [0, 0.9, 0.085, 0.95, 0.92]],
    eye: { z: 0.47, theta: 0.78, gaze: [0.45, 0.04, 0.89], radius: 0.036, depth: 0.5 },
    gape: 0.66, brow: 1.4, cheek: 1.3, temple: 1.1, masseter: 1.5, crest: 0.8, muzzle: 'planes', nostril: { z: 0.97, theta: 0.55 }, ear: { z: 0.12, theta: 1.35 }
  }]
]

// The battering dome is a grazer's face under a bony boss and a heavier brow.
BY_SIZE.dome = BY_SIZE.grazer.map(([size, f]) => [size, { ...f, boss: true, brow: f.brow * 1.6 + 0.4, eye: { ...f.eye, radius: f.eye.radius * 0.85, depth: 0.5 }, pitch: f.pitch * 0.8 }])

const mixVal = (a, b, t) => typeof a === 'number' && typeof b === 'number' ? lerp(a, b, t)
  : Array.isArray(a) && Array.isArray(b) && a.length === b.length ? a.map((v, i) => mixVal(v, b[i], t))
  : a && b && typeof a === 'object' && typeof b === 'object' ? Object.fromEntries(Object.keys(t < 0.5 ? a : b).map(k => [k, k in a && k in b ? mixVal(a[k], b[k], t) : (t < 0.5 ? a : b)[k]]))
  : t < 0.5 ? a : b

/**
 * Small seeded differences in a profile, so two animals of one family and size are not twins:
 * skull thickness and depth, snout taper, eye place and size, brow, cheek and gape.
 */
function vary(F, rng) {
  if (!rng) return F
  const r = rng.fork('shape'), k = a => 1 + r.bell() * a
  const thick = k(0.05), deep = k(0.06), taper = k(0.08)
  const skull = F.skull.map(([y, z, rad, w, h], i) => [y, z, rad * thick * (i === F.skull.length - 1 ? taper : 1), w * k(0.025), h * deep])
  return {
    ...F, skull, pitch: F.pitch + r.bell() * 0.05,
    eye: { ...F.eye, z: F.eye.z + r.bell() * 0.02, theta: F.eye.theta + r.bell() * 0.04, radius: F.eye.radius * k(0.08) },
    brow: F.brow * k(0.2), cheek: F.cheek * k(0.15), masseter: F.masseter * k(0.12), gape: clamp(F.gape * k(0.06), 0, 0.95)
  }
}

/** A family's profile for an animal of this size (metres). */
function familyAt(family, size) {
  const list = BY_SIZE[family]
  if (!list) return FAMILIES[family]
  const x = Math.log(size)
  if (x <= Math.log(list[0][0])) return list[0][1]
  for (let i = 0; i < list.length - 1; i++) {
    const a = Math.log(list[i][0]), b = Math.log(list[i + 1][0])
    if (x <= b) return mixVal(list[i][1], list[i + 1][1], smoothstep(a, b, x))
  }
  return list[list.length - 1][1]
}
/** Head names from docs/ART.md mapped to families. */
export const ALIASES = { 'wedge-arrow': 'predator', 'shovel-flat': 'shovel', 'battering-dome': 'dome', 'beaked-helm': 'casque', 'vault-baleen': 'grazer', 'radial-turret': 'turret', 'drop-snout': 'grazer', 'orb-pinnae': 'round', beaked: 'casque', 'flat face': 'flat' }

const DEFAULTS = {
  predator: { jaw: 'single', diet: 'meat', pupil: 'slit', temper: 'menacing' },
  grazer: { jaw: 'single', diet: 'plant', pupil: 'bar', temper: 'calm' },
  shovel: { jaw: 'single', diet: 'meat', pupil: 'slit', temper: 'wary' },
  serpent: { jaw: 'single', diet: 'meat', pupil: 'slit', temper: 'menacing' },
  flat: { jaw: 'single', diet: 'omni', pupil: 'round', temper: 'calm' },
  casque: { jaw: 'beak', diet: 'omni', pupil: 'round', temper: 'wary' },
  round: { jaw: 'single', diet: 'plant', pupil: 'round', temper: 'wary' },
  insect: { jaw: 'mandibles', diet: 'insect', pupil: 'facets', temper: 'calm', eyes: 'compound' },
  turret: { jaw: 'petal', diet: 'meat', pupil: 'w', temper: 'menacing' },
  dome: { jaw: 'single', diet: 'plant', pupil: 'bar', temper: 'wary' }
}

/**
 * The frame of a head: origin at the back of the skull, nose along local +z, pitched nose down.
 * Returns { P(x, y, z) local -> builder, V(x, y, z) local direction -> builder, local(p), O, F, U, S, L }.
 */
export function headFrame(on, { at = 1, length = 0.3, pitch = 0.2, origin } = {}) {
  const O = origin ?? on.point(at), F = [0, -Math.sin(pitch), Math.cos(pitch)], U = [0, Math.cos(pitch), Math.sin(pitch)], S = [1, 0, 0]
  const P = (x, y, z) => [O[0] + (S[0] * x + U[0] * y + F[0] * z) * length, O[1] + (S[1] * x + U[1] * y + F[1] * z) * length, O[2] + (S[2] * x + U[2] * y + F[2] * z) * length]
  const V = (x, y, z) => norm([S[0] * x + U[0] * y + F[0] * z, S[1] * x + U[1] * y + F[1] * z, S[2] * x + U[2] * y + F[2] * z])
  const local = p => { const d = [p[0] - O[0], p[1] - O[1], p[2] - O[2]]; return [dot(d, S) / length, dot(d, U) / length, dot(d, F) / length] }
  return { O, F, U, S, P, V, local, L: length, pitch }
}

/** Make sure a skin region exists in the plan, for surfaces that parts write (lid margins). */
export function region(b, name) {
  const i = b.regions.indexOf(name)
  return i < 0 ? b.regions.push(name) - 1 : i
}

/** Euler angles for b.rest() (X, then Y, then Z in parent space) from a quaternion. */
export function eulerOf([x, y, z, w]) {
  const r00 = 1 - 2 * (y * y + z * z), r10 = 2 * (x * y + w * z), r20 = 2 * (x * z - w * y), r21 = 2 * (y * z + w * x), r22 = 1 - 2 * (x * x + y * y)
  return [Math.atan2(r21, r22), Math.asin(clamp(-r20, -1, 1)), Math.atan2(r10, r00)]
}

const temperOf = t => typeof t === 'number'
  ? Object.fromEntries(Object.keys(TEMPERS.calm).map(k => [k, t < 0.5 ? lerp(TEMPERS.calm[k], TEMPERS.wary[k], t * 2) : lerp(TEMPERS.wary[k], TEMPERS.menacing[k], t * 2 - 1)]))
  : typeof t === 'object' ? { ...TEMPERS.wary, ...t } : TEMPERS[t] ?? TEMPERS.wary

/**
 * Grow a head on the end of a neck.
 * spec:
 *   on, at       parent chain and place on it (default its tip)
 *   family       see FAMILY_NAMES (ALIASES accepted)
 *   length       head length in builder units, back of skull to snout tip
 *   pitch        nose down, radians (family default 0 to 0.55)
 *   width, depth, muzzle   multipliers on breadth, height and snout length
 *   temper       'calm' | 'wary' | 'menacing', 0..1, or an object like TEMPERS.wary
 *   diet         'meat' | 'plant' | 'omni' | 'insect' | 'filter': teeth
 *   jaw          'single' | 'split' | 'petal' | 'beak' | 'mandibles' | 'baleen' | 'trunk'
 *   eyes         { pairs 1..4, size, pupil, kind: 'camera' | 'compound' | 'stalk' | 'ocelli', ocelli, stalk }
 *   open         modelled mouth opening in radians (default 12 degrees)
 *   allo         ctx.allo, so big animals get small eyes
 *   rng          an Rng for tooth counts
 *   name, blend  head chain name and how softly it melts into the neck
 * Returns { head, jaw, jaws, eyes, frame, point, dir, surf, normal, family, temper, diet }.
 */
export function head(b, spec) {
  const family = ALIASES[spec.family] ?? spec.family ?? 'predator'
  // body size: given, or read back from the allometry (lag grows as size ** 0.45 from 1.5 m)
  const size = spec.size ?? (spec.allo?.lag ? 1.5 * spec.allo.lag ** (1 / 0.45) : 2)
  const F = FAMILIES[family] && vary(familyAt(family, size), spec.rng)
  if (!F) throw new RangeError(`Unknown head family "${spec.family}". Known: ${FAMILY_NAMES.join(', ')}`)
  const def = DEFAULTS[family], L = spec.length ?? 0.3, W = spec.width ?? 1, M = spec.muzzle ?? 1, H = spec.depth ?? 1
  const fr = headFrame(spec.on, { at: spec.at ?? 1, length: L, pitch: spec.pitch ?? F.pitch, origin: spec.origin })
  // Muzzle length stretches the skull in front of the eyes only.
  const zs = z => z <= 0.45 ? z : 0.45 + (z - 0.45) * M
  const P = (x, y, z) => fr.P(x * W, y * H, zs(z)), V = (x, y, z) => fr.V(x * W, y * H, z)
  const temper = temperOf(spec.temper ?? def.temper), diet = spec.diet ?? def.diet, jawKind = spec.jaw ?? (F.jaw ? def.jaw : 'mandibles')
  const c = { b, F, P, V, fr, L, W, M, H, size, temper, diet, rng: spec.rng, allo: spec.allo ?? { eye: 1 }, open: spec.open ?? 12 * D, family, spec }

  const head = b.chain({ name: spec.name ?? 'head', role: 'head', on: spec.on, at: spec.at ?? 1, joints: 1, points: F.skull.map(([y, z]) => P(0, y, z)),
    radius: F.skull.map(s => s[2] * L), width: F.skull.map(s => s[3] * W / H), height: F.skull.map(s => s[4]), square: F.square, blend: spec.blend ?? 0.12 * L })
  c.head = head
  // t on the head chain for a local z, so landmarks follow the skull whatever its proportions.
  const tz = [], nz = 48
  for (let i = 0; i <= nz; i++) tz.push(fr.local(head.point(i / nz))[2])
  c.tAt = z => { const q = zs(z); let i = 0; while (i < nz - 1 && tz[i + 1] < q) i++; return clamp((i + clamp((q - tz[i]) / ((tz[i + 1] - tz[i]) || 1), -1, 2)) / nz) }
  /** The skin of the skull at local z and angle theta round it (0 top, +pi/2 the creature's left). lift > 1 is outside. */
  c.surf = (z, theta, lift = 1) => head.skin(c.tAt(z), theta, lift)
  c.normal = (z, theta) => { const t = c.tAt(z), f = head.frame(t); return norm(add(scale(f.up, Math.cos(theta) / head.heightAt(t)), scale(f.side, Math.sin(theta) / head.widthAt(t)))) }

  const eyes = eyePlan(c, spec.eyes ?? {}, def)
  skull(c, eyes)
  const jaws = mouth(c, jawKind)

  const tip = c.surf(1, 0, 0)
  b.focus(P(0, 0.02, 0.55), 0.62 * L, 2.2)
  b.socket('mouth', { on: jaws[0] ?? head, at: P(0, F.skull[4][0] - 0.06, F.skull[4][1] - 0.08), dir: fr.F })
  const mid = eyes.length > 1 ? scale(add(eyes[0].at, eyes[1].at), 0.5) : eyes[0]?.at ?? P(0, 0.1, 0.5)
  b.socket('eyes', { on: head, at: mid, dir: fr.F })
  b.socket('muzzle', { on: head, at: tip, dir: fr.F })
  if (F.jaw) b.socket('throat', { on: jaws[0] ?? head, at: P(0, F.jaw[0][0] - 0.12, F.jaw[0][1] + 0.08), dir: fr.V(0, -1, 0.3) })
  return { head, jaw: jaws[0] ?? null, jaws, eyes, frame: fr, point: P, dir: V, surf: c.surf, normal: c.normal, family, temper, diet }
}

// --- skull -----------------------------------------------------------------

function skull(c, eyes) {
  const { b, F, L, head, temper } = c
  for (const e of eyes) {
    if (!e.lids || e.pair > 0) continue
    const s = e.side, R = e.radius, up = c.V(0, 1, 0), out = c.V(s, 0, 0), fwd = c.fr.F
    // Brow ridge: a capsule over the eye, pushed forward so its shadow falls across the top of the ball.
    // A menacing brow is heavier and lower at the inner end.
    // Lower orbital rim and zygomatic arch: one bony line from under the eye back to the jaw hinge.
    if (F.cheek && F.jaw) {
      const a = mad(mad(e.at, up, -R * 1.05), e.dir, R * 0.15), hinge = c.surf(F.jaw[0][1] + 0.02, s * 1.75, 0.98)
      b.mass({ on: head, shape: 'capsule', at: a, to: mix(a, hinge, 0.55), r: [R * 0.3 * F.cheek, R * 0.4 * F.cheek], blend: R * 0.35 })
      b.mass({ on: head, shape: 'capsule', at: mix(a, hinge, 0.5), to: hinge, r: [R * 0.4 * F.cheek, R * 0.32 * F.cheek], blend: R * 0.4 })
    }
    // Temporal hollow behind the eye, above the arch, where the jaw muscle runs.
    if (F.temple) {
      const z = (F.eye.z + (F.jaw?.[0][1] ?? 0.2)) / 2 - 0.04
      b.carve({ on: head, at: c.surf(z, s * 1.1, 1.08), r: [R * 0.7, R * 0.9, R * 2], rot: qLook(fwd), blend: R * 0.6 * F.temple })
    }
  }
  // Occiput: the bony back of the skull stands proud of the neck.
  if (F.occiput !== 0) b.mass({ on: head, at: c.surf(0.04, 0, 0.72), r: [0.12 * L * c.W, 0.08 * L, 0.1 * L], blend: 0.06 * L })
  if (F.crest) b.mass({ on: head, shape: 'capsule', at: c.surf(0.02, 0, 0.92), to: c.surf(F.eye.z - 0.1, 0, 0.94), r: [0.026 * F.crest * L, 0.012 * F.crest * L], blend: 0.03 * L })
  // Battering dome: a thick rounded boss over the brain case and a shelf of bone over the eyes.
  if (F.boss) {
    b.mass({ on: head, at: c.surf(0.36, 0, 0.82), r: [0.2 * L * c.W, 0.13 * L, 0.24 * L], blend: 0.07 * L })
    b.mass({ on: head, shape: 'capsule', at: c.surf(F.eye.z + 0.02, 0.95, 1.02), to: c.surf(F.eye.z + 0.02, -0.95, 1.02), r: 0.05 * L, blend: 0.04 * L })
  }
  muzzle(c)
  if (F.ear) b.pair(s => b.carve({ on: head, at: c.surf(F.ear.z, s * F.ear.theta, 1), r: [0.022 * L, 0.03 * L, 0.022 * L], region: 'ear', blend: 0.01 * L }))
  if (F.casque) casque(c)
  if (F.hood) hood(c, eyes.filter(e => e.lids))
  if (F.pits) b.pair(s => { for (let i = 0; i < 3; i++) b.carve({ on: head, at: c.surf(0.92 - i * 0.07, s * 2.05, 1), r: 0.01 * L, region: 'pit', blend: 0.004 * L }) })
}

function muzzle(c) {
  const { b, F, L, head } = c, n = F.nostril
  if (F.muzzle === 'planes') {
    // Nasal plane on top, flat side planes and a crisp edge between them.
    b.mass({ on: head, shape: 'capsule', at: c.surf(0.55, 0, 0.9), to: c.surf(0.97, 0, 0.9), r: [0.03 * L, 0.024 * L], blend: 0.03 * L })
    b.pair(s => b.carve({ on: head, shape: 'crease', at: c.surf(0.56, s * 1.2, 1), to: c.surf(0.94, s * 1.25, 1), r: 0.03 * L, depth: 0.006 * L }))
  } else if (F.muzzle === 'pad') {
    // A soft nose pad at the tip with nostrils, a split lip on small animals, and the upper lip
    // swelling under it: a herbivore's face, not a bare tube.
    const p = F.pad, tip = c.fr.local(c.surf(0.97, 0.55, 1)), corner = c.fr.local(c.surf(0.78, 2.2, 1))
    nosePad({ ...c, P: c.fr.P }, { at: [0, tip[1], tip[2]], width: p.width, height: p.height, stand: p.stand, nostril: p.nostril, flare: 0.55, lip: p.split ? tip[1] - p.height * 2.2 : undefined, corner, depth: 0.012 })
    b.mass({ on: head, at: c.surf(0.9, Math.PI * 0.82, 0.9), r: [p.width * 0.8 * L, p.height * 0.6 * L, p.width * 0.75 * L], blend: p.height * 0.6 * L })
    if (F.shelf) browShelf({ ...c, P: c.fr.P }, { at: c.fr.local(c.surf(F.eye.z + 0.02, F.eye.theta - 0.3, 1)).map((v, i) => i === 0 ? Math.abs(v) : v), thick: 0.04, overhang: 0.035, across: false, span: F.eye.radius * 1.4 })
  } else if (F.muzzle === 'soft') {
    b.mass({ on: head, at: c.surf(0.93, 0.6, 0.55), r: [0.08 * L, 0.06 * L, 0.08 * L], blend: 0.05 * L })
  } else if (F.muzzle === 'flat') {
    b.mass({ on: head, shape: 'box', at: c.surf(0.8, 0, 0.5), r: [0.2 * L, 0.025 * L, 0.18 * L], round: 0.02 * L, blend: 0.04 * L })
  } else if (F.muzzle === 'clypeus') {
    b.mass({ on: head, shape: 'box', at: c.surf(0.85, Math.PI, 0.6), r: [0.12 * L, 0.05 * L, 0.06 * L], round: 0.03 * L, blend: 0.03 * L })
  }
  if (n) {
    const q = c.fr.local(c.surf(n.z, n.theta, 1))
    nostrils({ ...c, P: c.fr.P }, { at: q, dir: [0.5, 0.15, 1], size: F.alar === 0 ? 0.014 : 0.019, crease: F.alar === 0 ? 0 : 0.16 })
  }
}

function casque(c) {
  const { b, L, head } = c
  // a hornbill's casque: low, over the root of the bill and in front of the eyes, never a helmet over them
  b.mass({ on: head, shape: 'capsule', at: c.surf(0.25, 0, 0.95), to: c.surf(0.62, 0, 0.95), r: [0.045 * L, 0.025 * L], blend: 0.05 * L })
  b.part('casque', { on: head, from: c.tAt(Math.max(0.4, c.F.eye.z + 0.12)), to: c.tAt(0.74), height: (c.spec.casque ?? 0.12) * L, peak: 0.6, lean: 0.1, crest: 0.15 })
}

function hood(c, eyes) {
  const { b, head, L } = c
  // the mantle: rows of papillae over the dome and soft folds round its base, so it is skin, not a ball
  for (let row = 0; row < 3; row++) {
    const y = 0.42 - row * 0.1, z0 = 0.15 + row * 0.04, z1 = 0.78 - row * 0.06
    tubercles({ ...c, P: c.fr.P }, { from: [0.06 + row * 0.12, y, z0], to: [0.05 + row * 0.1, y - 0.04, z1], count: 6 - row, size: 0.028 - row * 0.004, rng: c.rng })
  }
  faceFolds({ ...c, P: c.fr.P }, { ring: { chain: head, from: 0.15, to: 0.35, count: 3, depth: 0.012 } })
  // A heavy shelf round the dome, overhanging the eyes like a helmet rim.
  for (const e of eyes) {
    const R = e.radius, up = c.V(0, 1, 0), out = c.V(e.side, 0, 0), f = mad(e.at, e.dir, R * 0.6)
    b.mass({ on: head, shape: 'capsule', at: mad(mad(f, up, R * 1.0), out, -R * 0.7), to: mad(mad(mad(f, up, R * 0.75), out, R * 0.6), e.dir, -R * 0.5), r: [R * 0.6, R * 0.45], blend: R * 0.6 })
  }
}

// --- face helpers for clades that sculpt their own skull ---------------------
//
// Each takes the same context as cameraEye, c = { b, P, V, L, head }, and points in head lengths
// (x on the creature's left; pairs are mirrored). Points are snapped on to the flesh built so far,
// so they need only be near the skin. Every ridge comes with the hollow beside it: a face reads as
// bone under skin through its shadows, not through added lumps.

/** Move a point on to the zero surface of the flesh built so far. */
function onSkin(f, p, e) {
  let q = p
  for (let i = 0; i < 4; i++) {
    const d = f.eval(...q), n = norm([f.eval(q[0] + e, q[1], q[2]) - f.eval(q[0] - e, q[1], q[2]), f.eval(q[0], q[1] + e, q[2]) - f.eval(q[0], q[1] - e, q[2]), f.eval(q[0], q[1], q[2] + e) - f.eval(q[0], q[1], q[2] - e)])
    q = mad(q, n, -d)
  }
  return q
}
const skinOf = c => { const f = new Field(c.b), e = 0.004 * c.L; return (x, y, z) => onSkin(f, c.P(x, y, z), e) }

/**
 * Bony planes of a skull. Each option is optional:
 *   bridge  { from: [y, z], to: [y, z], width }   nasal bridge: a low keel down the midline with
 *           the break to the side planes cut as a crease on each side
 *   cheek   { from: [x, y, z], to: [x, y, z], r } zygomatic arch from under the eye to the jaw
 *           joint, with the hollow under it carved
 *   temple  { at: [x, y, z], r }                  temporal hollow behind the eye
 *   angle   { jaw, at: [x, y, z], r }             the jaw angle: a corner of bone on the jaw chain
 *           with the hollow of the cheek cut in front of it
 */
export function skullPlanes(c, { bridge, cheek, temple, angle } = {}) {
  const { b, L, head } = c, at = skinOf(c)
  if (bridge) {
    const [y0, z0] = bridge.from, [y1, z1] = bridge.to, w = bridge.width ?? 0.08
    b.mass({ on: head, shape: 'capsule', at: at(0, y0, z0), to: at(0, y1, z1), r: [w * 0.4 * L, w * 0.28 * L], blend: w * 0.35 * L })
    b.pair(s => b.carve({ on: head, shape: 'crease', at: at(s * w, y0 - w * 0.25, z0), to: at(s * w * 0.75, y1 - w * 0.3, z1), r: w * 0.4 * L, depth: w * 0.14 * L }))
  }
  if (cheek) b.pair(s => {
    const a = cheek.from, e = cheek.to, r = cheek.r ?? 0.03, pa = at(s * a[0], a[1], a[2]), pe = at(s * e[0], e[1], e[2])
    b.mass({ on: head, shape: 'capsule', at: pa, to: pe, r: [r * L, r * 0.8 * L], blend: r * 0.5 * L })
    b.carve({ on: head, shape: 'crease', at: at(s * a[0], a[1] - r * 2, a[2] - r), to: at(s * e[0], e[1] - r * 2, e[2] + r), r: r * 1.2 * L, depth: r * 0.5 * L })
  })
  if (temple) b.pair(s => {
    const r = temple.r ?? 0.06
    b.carve({ on: head, at: at(s * temple.at[0], temple.at[1], temple.at[2]), r: [r * 0.55 * L, r * 0.75 * L, r * 1.3 * L], rot: qLook(c.V(0, 0, 1), c.V(0, 1, 0)), blend: r * 0.6 * L })
  })
  if (angle) b.pair(s => {
    const r = angle.r ?? 0.05, p = at(s * angle.at[0], angle.at[1], angle.at[2])
    b.mass({ on: angle.jaw, at: p, r: [r * 0.6 * L, r * 0.8 * L, r * L], rot: qAxis([1, 0, 0], 0.5), blend: r * 0.5 * L })
    b.carve({ on: angle.jaw, shape: 'crease', at: at(s * angle.at[0], angle.at[1] + r * 0.6, angle.at[2] + r * 1.4), to: at(s * angle.at[0] * 0.9, angle.at[1] - r * 0.8, angle.at[2] + r * 1.8), r: r * 0.7 * L, depth: r * 0.25 * L })
  })
}

/**
 * The whole jaw line, from the tip of the snout back to the corner of the mouth: a dark mouth slot
 * cut through head and jaw (only a shadow line if `jaw` is given, since a jaw modelled open already
 * parts the lips), a rolled upper lip rim over it and a lower lip rim under it. Points
 * [x, y, z] in head lengths on the line where the lips meet. The line should fall a little
 * towards the corner. Or give line: a list of points from the tip back to the corner, for a mouth
 * that curves. depth: how far the slot cuts in (head lengths).
 */
export function jawLine(c, { jaw, tip, corner, line, depth = 0.03, rim = 0.016 } = {}) {
  const { b, L, head } = c, at = skinOf(c), pts = line ?? [0, 1, 2, 3, 4].map(k => [0, 1, 2].map(j => lerp(tip[j], corner[j], k / 4))), n = pts.length - 1
  b.pair(s => {
    for (let i = 0; i < n; i++) {
      const a = pts[i], e = pts[i + 1], w = 1 - 0.35 * (i / n)
      const A = at(s * a[0], a[1], a[2]), E = at(s * e[0], e[1], e[2])
      // With a jaw chain the lips already part, so the slot is only a shadow line in the upper lip;
      // on a skull carved from one mass it is the mouth itself, cut through everything.
      if (jaw) b.carve({ on: head, all: true, shape: 'crease', at: A, to: E, r: rim * 0.7 * L, depth: rim * 0.8 * L, region: 'lip' })
      else b.carve({ on: head, all: true, shape: 'crease', at: A, to: E, r: rim * 0.9 * L, depth: depth * w * L, region: 'mouth' })
      b.carve({ on: head, shape: 'crease', at: at(s * a[0], a[1] + rim * 1.6, a[2]), to: at(s * e[0], e[1] + rim * 1.6, e[2]), r: rim * 0.8 * L, depth: rim * 0.25 * L, region: 'lip' })
      // lip rims: a thin roll just above (on the skull) and just below (on the jaw)
      b.mass({ on: head, shape: 'capsule', at: at(s * a[0], a[1] + rim * 0.8, a[2]), to: at(s * e[0], e[1] + rim * 0.8, e[2]), r: rim * 0.6 * L, blend: rim * 0.5 * L })
      if (jaw) b.mass({ on: jaw, shape: 'capsule', at: at(s * a[0] * 0.97, a[1] - rim * 0.9, a[2]), to: at(s * e[0] * 0.97, e[1] - rim * 0.9, e[2]), r: rim * 0.5 * L, blend: rim * 0.45 * L })
    }
  })
}

/**
 * Paired nostrils: a pit cut along `dir`, a crescent rim on its outer side and the crease that
 * runs from it back along the muzzle. at [x, y, z] in head lengths, size in head lengths.
 */
export function nostrils(c, { at: p, dir = [0.4, 0.3, 1], size = 0.02, crease = 0.18 } = {}) {
  const { b, L, head } = c, at = skinOf(c)
  b.pair(s => {
    const q = at(s * p[0], p[1], p[2]), d = c.V(s * dir[0], dir[1], dir[2])
    b.carve({ on: head, at: q, r: [size * 0.75 * L, size * 0.5 * L, size * 1.2 * L], rot: qLook(d, c.V(0, 1, 0)), region: 'nostril', blend: size * 0.25 * L })
    b.mass({ on: head, shape: 'capsule', at: at(s * (p[0] + size * 0.9), p[1] + size * 0.5, p[2] - size * 0.6), to: at(s * (p[0] + size * 0.8), p[1] - size * 0.7, p[2] - size * 0.2), r: size * 0.45 * L, blend: size * 0.4 * L })
    if (crease) b.carve({ on: head, shape: 'crease', at: at(s * (p[0] + size), p[1] - size * 0.5, p[2] - size * 1.5), to: at(s * (p[0] + size * 2.5), p[1] - size * 3, p[2] - crease), r: size * 0.6 * L, depth: size * 0.25 * L })
  })
}

/**
 * Throat and cheek framing: parallel throat creases under the jaw from the chin back (pleats when
 * `count` is high), and a jowl fold from behind the mouth corner down the neck. Points in head
 * lengths: chin and throat on the midline underneath, jowl [x, y, z] behind the corner.
 * Returns the cheek points where a ruff, frill or tuft can be hung: [{ at, dir }].
 */
export function throatFrame(c, { chain, chin, throat, count = 3, spread = 0.12, jowl, depth = 0.012 } = {}) {
  const { b, L, head } = c, at = skinOf(c), on = chain ?? head, out = []
  if (chin && throat) for (let i = 0; i < count; i++) {
    const x = count === 1 ? 0 : (i / (count - 1) - 0.5) * 2 * spread
    b.carve({ on, shape: 'crease', at: at(x * 0.6, chin[0], chin[1]), to: at(x, throat[0], throat[1]), r: depth * 1.6 * L, depth: depth * L })
  }
  if (jowl) b.pair(s => {
    const j = at(s * jowl[0], jowl[1], jowl[2])
    b.carve({ on: head, shape: 'crease', at: j, to: at(s * jowl[0] * 0.92, jowl[1] - 0.12, jowl[2] - 0.1), r: depth * 1.5 * L, depth: depth * 1.1 * L })
    out.push({ at: j, dir: c.V(s, -0.2, -0.4) })
  })
  return out
}

/**
 * A face frame read from any head chain: origin at its base, z along it (kept in the midplane),
 * y up, lengths in units of the chain's own length. Gives the context the face helpers take, so a
 * recipe means the same thing whether a clade calls it or a test applies it to a finished skull.
 */
export function faceFrame(b, head, { jaw, temper } = {}) {
  const O = head.point(0), e = head.point(1), d = [0, e[1] - O[1], e[2] - O[2]], F = norm(d), U = perp([0, 1, 0], F), S = [1, 0, 0]
  let L = 0
  for (let i = 0; i < 16; i++) { const a = head.point(i / 16), q = head.point((i + 1) / 16); L += Math.hypot(a[0] - q[0], a[1] - q[1], a[2] - q[2]) }
  const P = (x, y, z) => [O[0] + (S[0] * x + U[0] * y + F[0] * z) * L, O[1] + (S[1] * x + U[1] * y + F[1] * z) * L, O[2] + (S[2] * x + U[2] * y + F[2] * z) * L]
  const V = (x, y, z) => norm([S[0] * x + U[0] * y + F[0] * z, S[1] * x + U[1] * y + F[1] * z, S[2] * x + U[2] * y + F[2] * z])
  const local = p => { const q = [p[0] - O[0], p[1] - O[1], p[2] - O[2]]; return [dot(q, S) / L, dot(q, U) / L, dot(q, F) / L] }
  return { b, P, V, L, head, jaw, local, temper: temper ?? TEMPERS.wary, O, F, U, S }
}

/**
 * A nose pad: a broad, flattened pad of flesh standing off the face, nostril pits in its lower
 * front, a rim round each, a philtrum down to the lip and the folds from the nose wings to the
 * corners of the mouth. Ape, boar, rodent and trunk-tip noses. at [x(0), y, z] is the centre of
 * the pad on the face; width and height its half sizes; stand how far it stands off (head
 * lengths); lip [y] where the philtrum ends; corner [x, y, z] the mouth corners for the folds.
 */
export function nosePad(c, { at: p, width = 0.08, height = 0.05, stand = 0.04, nostril = 0.032, flare = 0.4, lip, corner, depth = 0.012 } = {}) {
  const { b, L, head } = c, at = skinOf(c), q = at(0, p[1], p[2]), n = c.V(0, -0.15, 1)
  b.mass({ on: head, at: mad(q, n, stand * 0.25 * L), r: [width * L, height * L, stand * L], rot: qLook(n, c.V(0, 1, 0)), blend: stand * 0.6 * L })
  b.pair(s => {
    const np = mad(at(s * width * 0.5, p[1] - height * 0.45, p[2]), n, stand * 0.9 * L)
    b.carve({ on: head, at: np, r: [nostril * 0.85 * L, nostril * 0.55 * L, nostril * 1.1 * L], rot: qLook(c.V(s * flare, -0.45, 1), c.V(0, 1, 0)), region: 'nostril', blend: nostril * 0.25 * L })
    // the wing of the nose: a rim round the outer side of the nostril
    b.mass({ on: head, shape: 'capsule', at: mad(np, c.V(s, 0.5, -0.3), nostril * 1.1 * L), to: mad(np, c.V(s, -0.7, -0.2), nostril * 1.05 * L), r: nostril * 0.5 * L, blend: nostril * 0.4 * L })
    if (corner) b.carve({ on: head, shape: 'crease', at: at(s * width * 1.05, p[1] - height * 0.2, p[2] - stand * 0.2), to: at(s * corner[0], corner[1], corner[2]), r: depth * 1.7 * L, depth: depth * L })
  })
  if (lip !== undefined) b.carve({ on: head, shape: 'crease', at: at(0, p[1] - height * 0.9, p[2] + stand * 0.6), to: at(0, lip, p[2]), r: depth * 1.4 * L, depth: depth * 0.6 * L })
}

/**
 * Rows of knobs: tubercles on a snout, bosses along a jaw, warts round an eye. Each knob is a
 * small mass snapped on to the skin. from and to [x, y, z] in head lengths (pairs mirrored unless
 * x is 0 at both ends); count along the row; size the radius of the largest; jitter 0..1.
 */
export function tubercles(c, { from, to, count = 6, size = 0.025, jitter = 0.4, rng, chain } = {}) {
  const { b, L, head } = c, at = skinOf(c), mid = from[0] === 0 && to[0] === 0
  const one = s => {
    for (let i = 0; i < count; i++) {
      const k = count === 1 ? 0.5 : i / (count - 1), j = rng ? rng.range(-1, 1) : Math.sin(i * 12.9898 + s) * 0.9
      const q = at(s * lerp(from[0], to[0], k), lerp(from[1], to[1], k) + j * jitter * size, lerp(from[2], to[2], k)), r = size * (0.7 + 0.3 * Math.abs(Math.cos(i * 2.3))) * L
      b.mass({ on: chain ?? head, at: q, r: [r, r * 0.75, r * 1.1], rot: qLook(c.V(0, 0, 1), c.V(0, 1, 0)), blend: r * 0.5 })
    }
  }
  if (mid) one(1); else b.pair(one)
}

/**
 * Folds of a face, the middle-sized forms between the skull and the fine skin relief. All
 * optional, points in head lengths, pairs mirrored:
 *   eye     { at: [x, y, z], r, count, depth }   arcs of skin folds under and behind the eye
 *   cheek   { from, to, count, spread, depth }    parallel folds down the cheek or jowl
 *   muzzle  { from: [y, z], to: [y, z], count, width, depth }  transverse wrinkles across the bridge
 *   ring    { chain, from, to, count, depth }   rings round a trunk, snout or neck chain between
 *           t = from and t = to on it, cut all the way round (no snapping needed)
 */
export function faceFolds(c, { eye, cheek, muzzle, ring } = {}) {
  const { b, L, head } = c, at = skinOf(c)
  if (eye) b.pair(s => {
    const n = eye.count ?? 3, r0 = eye.r ?? 0.06, dp = eye.depth ?? 0.006
    for (let i = 0; i < n; i++) {
      const r = r0 * (1.25 + 0.42 * i), a0 = 0.55 * Math.PI + i * 0.08, a1 = 1.45 * Math.PI - i * 0.05, seg = 3
      for (let k = 0; k < seg; k++) {
        const u = a0 + (a1 - a0) * k / seg, v = a0 + (a1 - a0) * (k + 1) / seg
        const p = a => at(s * (eye.at[0] + r * 0.25 * Math.abs(Math.sin(a))), eye.at[1] + r * Math.sin(a), eye.at[2] + r * Math.cos(a))
        b.carve({ on: head, shape: 'crease', at: p(u), to: p(v), r: dp * 1.6 * L, depth: dp * (1 - i * 0.18) * L })
      }
    }
  })
  if (cheek) b.pair(s => {
    const n = cheek.count ?? 3, sp = cheek.spread ?? 0.05, dp = cheek.depth ?? 0.008, f = cheek.from, t = cheek.to
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * sp
      b.carve({ on: cheek.chain ?? head, shape: 'crease', at: at(s * f[0], f[1] + o, f[2] - o * 0.4), to: at(s * t[0], t[1] + o, t[2] - o * 0.4), r: dp * 1.8 * L, depth: dp * (1 - Math.abs(o) / (sp * n)) * L })
    }
  })
  if (muzzle) {
    const n = muzzle.count ?? 4, w = muzzle.width ?? 0.08, dp = muzzle.depth ?? 0.005
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0.5 : i / (n - 1), y = lerp(muzzle.from[0], muzzle.to[0], k), z = lerp(muzzle.from[1], muzzle.to[1], k), bow = 0.15 * w * Math.sin(i * 2.1)
      b.carve({ on: head, shape: 'crease', at: at(-w, y - w * 0.3, z + bow), to: at(w, y - w * 0.3, z - bow), r: dp * 1.6 * L, depth: dp * L })
    }
  }
  if (ring) {
    const n = ring.count ?? 6, dp = ring.depth ?? 0.006, on = ring.chain ?? head, t0 = ring.from ?? 0.2, t1 = ring.to ?? 0.9
    for (let i = 0; i < n; i++) {
      const t = lerp(t0, t1, n === 1 ? 0.5 : i / (n - 1)), lift = 0.98, k = 6
      for (let j = 0; j < k; j++) b.carve({ on, shape: 'crease', at: on.skin(t, j / k * TAU, lift), to: on.skin(t + 0.006 * Math.sin(j * 1.7), (j + 1) / k * TAU, lift), r: dp * 1.6 * L, depth: dp * L })
    }
  }
}

/**
 * A heavy brow shelf across both eyes: a bar of bone that overhangs them, an undercut beneath it
 * so it throws a hard shadow, and a notch at the midline. at [x, y, z] is the outer end over the
 * eye; thick its radius and overhang how far it stands forward (head lengths). across: false gives
 * one ridge over each eye, span wide on either side of it, for eyes set far apart.
 */
export function browShelf(c, { at: p, thick = 0.05, overhang = 0.04, notch = true, across = true, span = 0.08 } = {}) {
  const { b, L, head } = c, at = skinOf(c)
  if (!across) {
    // one ridge over each eye, for eyes set far apart on a broad head
    b.pair(s => {
      const a = at(s * (p[0] - span), p[1] + thick * 0.2, p[2] + overhang * 0.5), e = at(s * (p[0] + span), p[1] - thick * 0.3, p[2] - overhang * 0.3)
      b.mass({ on: head, shape: 'capsule', at: mad(a, c.V(0, 0, 1), overhang * 0.6 * L), to: mad(e, c.V(s * 0.4, 0, 1), overhang * 0.4 * L), r: [thick * L, thick * 0.8 * L], blend: thick * 0.8 * L })
      b.carve({ on: head, shape: 'crease', at: at(s * (p[0] - span), p[1] - thick * 1.2, p[2] + overhang * 0.4), to: at(s * (p[0] + span * 1.1), p[1] - thick * 1.4, p[2] - overhang * 0.3), r: thick * 0.6 * L, depth: thick * 0.4 * L, region: 'socket' })
    })
    return
  }
  const outer = s => at(s * p[0], p[1], p[2]), mid = at(0, p[1] + thick * 0.4, p[2] + overhang * 0.5)
  // the sloping forehead the shelf grows out of, so it reads as bone and not as a bar laid on
  b.mass({ on: head, at: at(0, p[1] + thick * 1.6, p[2] - thick * 2.2), r: [p[0] * 1.05 * L, thick * 1.3 * L, thick * 2.6 * L], rot: qLook(c.V(0, 0.45, 1), c.V(0, 1, 0)), blend: thick * 1.2 * L })
  b.pair(s => {
    b.mass({ on: head, shape: 'capsule', at: mad(mid, c.V(0, 0, 1), overhang * L * 0.6), to: mad(outer(s), c.V(s * 0.3, 0, 1), overhang * L), r: [thick * 0.85 * L, thick * L], blend: thick * 0.8 * L })
    b.carve({ on: head, shape: 'crease', at: at(s * p[0] * 0.25, p[1] - thick * 1.1, p[2] + overhang * 0.6), to: at(s * p[0] * 1.05, p[1] - thick * 1.2, p[2] - overhang * 0.2), r: thick * 0.6 * L, depth: thick * 0.4 * L, region: 'socket' })
  })
  if (notch) b.carve({ on: head, shape: 'crease', at: at(0, p[1] + thick, p[2] - thick), to: at(0, p[1] - thick * 0.6, p[2] + overhang), r: thick * 0.35 * L, depth: thick * 0.2 * L })
}

// --- mouths ----------------------------------------------------------------

const TEETH = {
  meat: { count: 8, upper: 0.05, lower: 0.042, fang: 1.6, curve: 0.45, flat: 0.75 },
  omni: { count: 7, upper: 0.034, lower: 0.03, fang: 1.35, curve: 0.25, flat: 0.8 },
  plant: { count: 6, upper: 0.024, lower: 0.024, fang: 1, curve: 0.05, flat: 1.3, blunt: 0.6 },
  insect: { count: 0 },
  filter: { count: 0 }
}

function mouth(c, kind) {
  if (kind === 'mandibles') return mandibles(c)
  if (kind === 'petal') return petal(c)
  if (kind === 'split') return splitJaw(c)
  const jaw = singleJaw(c, kind)
  if (kind === 'trunk') trunk(c)
  return [jaw]
}

/** Turn a local point about the jaw hinge by `a` (positive opens: the chin drops). */
function swing(hinge, a) {
  const cs = Math.cos(a), sn = Math.sin(a)
  return (x, y, z) => { const dy = y - hinge[0], dz = z - hinge[1]; return [x, hinge[0] + dy * cs - dz * sn, hinge[1] + dy * sn + dz * cs] }
}

// The jaw is designed closed. Every point after the hinge is moved up or down so its top meets
// the palate with a little overlap: the closed mouth is a clean seam whatever the proportions.
function fitJaw(c) {
  const J = c.F.jaw.map(j => j.slice()), lap = c.spec.lap ?? c.F.lap ?? 0.055
  for (let i = 1; i < J.length; i++) {
    const [, z, r, , h] = J[i], palate = c.fr.local(c.surf(z, Math.PI, 1))[1]
    J[i][0] = (palate + lap - r * h) / c.H
  }
  return J
}

function hingeOf(c) {
  const J = c.J, rot = swing([J[0][0], J[0][1]], c.open)
  c.Q = (x, y, z) => c.P(...rot(x, y, z))
  c.QV = (x, y, z) => { const a = rot(x, y, z), o = rot(0, 0, 0); return c.V(a[0] - o[0], a[1] - o[1], a[2] - o[2]) }
}

function singleJaw(c, kind) {
  const { b, L, head, open } = c, F = c.F, J = c.J = fitJaw(c)
  hingeOf(c)
  const jaw = b.chain({ name: 'jaw', role: 'jaw', on: head, at: 0.15, joints: 1, points: J.map(([y, z]) => c.Q(0, y, z)), radius: J.map(j => j[2] * L), width: J.map(j => j[3] * c.W / c.H),
    height: J.map(j => j[4]), square: F.jawSquare ?? 0.3, blend: 0.06 * L, style: { open, axis: [1, 0, 0] }, limits: [{ axis: [1, 0, 0], min: -0.05 - open, max: 0.95 }] })
  b.rest(jaw.base, [-open, 0, 0])
  c.jaw = jaw
  // Jaw angle and the chewing muscle behind the mouth corner.
  // Jaw angle and the chewing muscle that fills the cheek behind the mouth corner: they break the
  // line from chin to neck, so the head reads as a head and leaves a notch under the throat.
  const hy = J[0][0], hz = J[0][1], hw = J[0][2] * J[0][3] * c.W
  if (F.masseter) b.pair(s => {
    b.mass({ on: jaw, at: c.Q(s * hw * 0.62, hy - J[0][2] * J[0][4] * 0.55, hz - 0.02), r: [0.05 * L, 0.05 * L, 0.075 * L], rot: qAxis([1, 0, 0], 0.5), blend: 0.04 * L })
    b.mass({ on: jaw, at: c.Q(s * hw * 0.78, hy - 0.02, hz + 0.1), r: [0.045 * L, 0.095 * F.masseter * L, 0.1 * F.masseter * L], rot: qAxis([1, 0, 0], -0.55), blend: 0.045 * L })
  })
  // Chin.
  b.mass({ on: jaw, at: jaw.skin(0.9, Math.PI, 0.6), r: [0.04 * L, 0.025 * L, 0.05 * L], blend: 0.025 * L })
  lips(c, kind)
  if (kind !== 'beak') {
    // Creases under the throat, from the chin back.
    const fc = { ...c, P: c.fr.P }
    throatFrame(fc, { chain: jaw, chin: [J[J.length - 1][0] - J[J.length - 1][2] * 0.8, J[J.length - 1][1] - 0.08].map((v, i) => i ? v * c.M : v * c.H), throat: [J[0][0] - J[0][2] * 1.1, J[0][1] + 0.05], count: 3, spread: 0.06, depth: 0.008 })
  }
  if (kind === 'beak') beak(c)
  else if (kind === 'baleen') baleen(c)
  else teeth(c, TEETH[c.diet] ?? TEETH.omni)
  tongue(c)
  return jaw
}

// The lip line is a crease along the seam with a slight fall to the rear corner, never an
// upward curl. Behind the corner, the cheek closes the side of the mouth.
function lips(c, kind) {
  const { b, F, L, head, jaw } = c, J = c.J
  const corner = lerp(1, J[0][1] + 0.05, F.gape), last = F.skull[F.skull.length - 1][1], edge = 2.25
  b.pair(s => {
    if (kind !== 'beak') {
      b.carve({ on: head, shape: 'crease', at: c.surf(corner, s * edge, 1.0), to: c.surf(last - 0.03, s * (edge - 0.1), 1.0), r: 0.012 * L, depth: 0.006 * L, region: 'lip' })
      // The lower lip: the rim of the jaw that shows under the overhang takes the lip colour, not the mouth's.
      const ta = clamp((corner - J[0][1]) / (J[J.length - 1][1] - J[0][1]))
      b.carve({ on: jaw, shape: 'crease', at: jaw.skin(ta, s * 0.95, 1), to: jaw.skin(0.97, s * 0.8, 1), r: 0.01 * L, depth: 0.003 * L, region: 'lip' })
    }
    // The cheek closes the gape behind the corner, so the mouth is only as long as the family says.
    if (F.gape < 0.55) b.mass({ on: head, shape: 'capsule', at: c.surf(J[0][1] + 0.06, s * 1.95, 0.85), to: c.surf(corner, s * 2.15, 0.8), r: [0.05 * L, 0.03 * L], blend: 0.03 * L })
  })
  // Inside: palate and tongue bed marked as mouth so an open mouth is dark and wet.
  // Each is a shallow flat cut whose whole face takes the region, kept well inside the lip line.
  const n = 3, z0 = corner + 0.07, z1 = last - 0.05, up = c.fr.U
  for (let i = 0; i < n; i++) {
    const za = lerp(z0, z1, i / n), zb = lerp(z0, z1, (i + 1) / n), zm = (za + zb) / 2, seg = (zb - za) * c.M * 0.62 * L
    const palate = c.surf(zm, Math.PI, 1), hw = Math.abs(c.fr.local(c.surf(zm, Math.PI / 2, 1))[0]) * L
    b.carve({ on: head, at: mad(palate, up, -0.022 * L), r: [hw * 0.45, 0.028 * L, seg], rot: qLook(c.fr.F, up), region: 'mouth', blend: 0.006 * L })
    const t = clamp((zm - J[0][1]) / (J[J.length - 1][1] - J[0][1])), f = jaw.frame(t), jw = jaw.radiusAt(t) * jaw.widthAt(t)
    b.carve({ on: jaw, at: mad(jaw.skin(t, 0, 1), f.up, 0.024 * L), r: [jw * 0.3, 0.028 * L, seg], rot: qLook(f.dir, f.up), region: 'mouth', blend: 0.006 * L })
  }
  // Throat: a dark pocket behind the tongue where the gape ends.
  // Kept narrow and inside the head, so its colour cannot bleed on to cheeks and jowls round the corner.
  b.carve({ on: head, all: true, at: c.Q(0, J[0][0] + 0.04, J[0][1] + 0.14), r: [0.025 * L, 0.022 * L, 0.06 * L], region: 'mouth', blend: 0.01 * L })
}

function teeth(c, T) {
  const { b, F, L, head, jaw, rng } = c, J = c.J
  if (!T.count) return
  const corner = lerp(1, J[0][1] + 0.08, F.gape), last = F.skull[F.skull.length - 1][1]
  const n = T.count + (rng ? rng.int(-1, 1) : 0)
  // No tooth may be longer than the jaw it closes into is deep, or it would show through the skin.
  const lap = (c.spec.lap ?? F.lap ?? 0.055) * L, room = (ch, t) => Math.max(0.2 * ch.radiusAt(t), (2 * ch.radiusAt(t) * ch.heightAt(t) - lap) * 0.6)
  b.pair(s => {
    for (let i = 0; i < n; i++) {
      // the row stops short of the mouth corner, so no gum shows outside where the lips meet
      const f = i / Math.max(1, n - 1), z = lerp(last - 0.035, corner + 0.07, f), fang = i === 1 ? T.fang : 1
      const lt = clamp((z - J[0][1]) / (J[J.length - 1][1] - J[0][1]))
      const up = Math.min(T.upper * fang * L * (1 - f * 0.3), room(jaw, lt))
      b.part('tooth', { on: head, at: c.surf(z, s * lerp(2.95, 2.75, f), 0.97), dir: c.V(s * 0.12, -1, 0.15), length: up, radius: Math.min(T.upper * 0.28 * fang ** 0.5 * L, up * 0.45),
        curve: T.curve, flat: T.flat, blunt: T.blunt, sink: 0.35, bend: c.V(0, 0, -1) })
      if (i === n - 1) continue
      // Lower teeth sit inside the upper row, so the upper lip and teeth close over them.
      const lo = Math.min(T.lower * (i === 0 ? T.fang * 0.75 : 1) * L * (1 - f * 0.25), room(head, c.tAt(z)))
      b.part('tooth', { on: jaw, at: jaw.skin(lt, s * lerp(0.3, 0.45, f), 0.97), dir: c.QV(s * 0.08, 1, 0.12), length: lo, radius: Math.min(T.lower * 0.28 * L, lo * 0.45),
        curve: T.curve * 0.6, flat: T.flat, blunt: T.blunt, sink: 0.35, bend: c.V(0, 0, -1) })
    }
  })
}

function tongue(c) {
  const { b, L, jaw } = c
  const a = jaw.skin(0.15, 0, 0.55), e = jaw.skin(0.72, 0, 0.75)
  b.chain({ name: 'tongue', role: 'tongue', on: jaw, at: 0.3, joints: 2, points: [a, mix(a, e, 0.5), e], radius: [0.035 * L, 0.03 * L, 0.018 * L], width: 1.35, height: 0.42, blend: 0.015 * L })
  b.carve({ on: jaw, shape: 'crease', at: mix(a, e, 0.2), to: e, r: 0.02 * L, depth: 0.004 * L, region: 'mouth' })
}

function beak(c) {
  const { b, F, L, head, jaw } = c, last = F.skull[F.skull.length - 1][1]
  // Keratin bills sheath the ends of the skull and the jaw; the lower half sits inside the upper.
  const t0 = c.tAt(last * 0.55 + 0.25)
  b.part('beak', { on: head, t: t0, length: (1.08 - (last * 0.55 + 0.25)) * c.M * L, hook: c.spec.hook ?? 0.9, cere: { region: 'beak' } })
  b.part('beak', { on: jaw, t: 0.42, lower: true, length: (1.02 - lerp(c.J[0][1], c.J[c.J.length - 1][1], 0.42)) * c.M * L, hook: 0.1 })
}

function baleen(c) {
  const { b, F, L, head } = c, J = F.jaw, last = F.skull[F.skull.length - 1][1]
  b.pair(s => b.part('baleen', { on: head, at: c.surf(last - 0.06, s * 2.6, 0.95), row: c.V(s * 0.25, 0.05, -1), span: (last - J[0][1] - 0.15) * L, dir: c.V(s * 0.3, -1, 0), count: 22, length: 0.08 * L, width: 0.9, fringe: 0.4 }))
}

function trunk(c) {
  const { b, F, P, L } = c, last = F.skull[F.skull.length - 1]
  const pts = [P(0, last[0], last[1] - 0.05), P(0, last[0] - 0.08, last[1] + 0.1), P(0, last[0] - 0.32, last[1] + 0.17), P(0, last[0] - 0.58, last[1] + 0.14), P(0, last[0] - 0.76, last[1] + 0.2)]
  const t = b.chain({ name: 'trunk', role: 'trunk', on: c.head, at: 1, joints: 6, points: pts, radius: [0.085 * L, 0.065 * L, 0.052 * L, 0.044 * L, 0.04 * L], width: 1.05, height: 0.9, blend: 0.06 * L,
    limits: [{ max: 0.5 }] })
  b.pair(s => b.carve({ on: t, at: mad(pts[4], c.V(s, 0, 0), 0.015 * L), r: [0.012 * L, 0.012 * L, 0.02 * L], region: 'nostril', blend: 0.005 * L }))
  return t
}

function splitJaw(c) {
  const { b, L, head, open } = c, J = c.J = fitJaw(c)
  hingeOf(c)
  const T = TEETH[c.diet] ?? TEETH.omni
  const out = b.pair((s, n) => {
    const pts = J.map(([y, z], i) => c.Q(s * [0.1, 0.06, 0.022][i], y, z))
    const jaw = b.chain({ name: 'jaw' + n, role: 'jaw', on: head, at: 0.15, joints: 1, points: pts, radius: J.map(j => j[2] * L * 0.72), width: 0.85, height: J.map(j => j[4] * 1.1), blend: 0.05 * L,
      style: { open, axis: [1, 0, 0], split: s }, limits: [{ max: 0.9 }] })
    b.rest(jaw.base, [-open, 0, 0])
    for (let i = 0; i < 6; i++) b.part('tooth', { on: jaw, t: lerp(0.94, 0.4, i / 5), theta: s * 0.7, dir: c.V(-s * 0.5, 1, 0.25), length: Math.max(0.03, T.lower || 0.03) * L, radius: 0.011 * L, curve: 0.4, sink: 0.35 })
    return jaw
  })
  c.jaw = out[0]
  b.carve({ on: head, all: true, at: c.Q(0, J[0][0] + 0.02, J[0][1] + 0.12), r: [0.035 * L, 0.03 * L, 0.08 * L], region: 'mouth', blend: 0.012 * L })
  return out
}

function mandibles(c) {
  const { b, F, P, L, head, open } = c, last = F.skull[F.skull.length - 1]
  // Two hard jaws that close sideways in front of the mouth, like shears. Each is a hard part bound
  // to its own bone, which turns about the vertical to open and close them.
  return b.pair((s, n) => {
    const a = open * 1.6, base = P(s * 0.11, last[0] - 0.1, last[1] - 0.08)
    const dir = c.V(s * (Math.sin(a) * 0.9 + 0.1), -0.25, Math.cos(a)), tip = mad(base, dir, 0.3 * L)
    const m = b.chain({ name: 'mandible' + n, role: 'jaw', build: 'bones', on: head, at: 0.95, points: [base, tip],
      style: { open: a, axis: [0, s, 0], mandible: s }, limits: [{ axis: [0, 1, 0], min: -0.7, max: 0.5 }] })
    b.rest(m.base, [0, -s * a, 0])
    b.mass({ on: head, at: base, r: [0.05 * L, 0.04 * L, 0.05 * L], blend: 0.02 * L })
    b.part('mandible', { on: head, at: base, dir, bend: c.V(-s, 0, 0), length: (c.spec.mandible ?? 0.4) * L, radius: 0.07 * L, joint: m.base, teeth: 4 })
    return m
  })
}

function petal(c) {
  const { b, F, P, L, head, open } = c, last = F.skull[F.skull.length - 1], n = c.spec.petals ?? 4
  const centre = [0, last[0] - 0.06, last[1] - 0.04], out = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.PI / n, ca = Math.cos(a), sa = Math.sin(a), r0 = 0.075, spread = open * 1.4
    const pts = [[0, 0], [0.1, 0.6], [0.15, 1]].map(([z, k]) => [centre[0] + sa * r0 * (1 - k * 0.65 + spread * k), centre[1] + ca * r0 * (1 - k * 0.65 + spread * k), centre[2] + z])
    const name = 'petal' + i + (sa > 0.2 ? '.L' : sa < -0.2 ? '.R' : '')
    const p = b.chain({ name, role: 'jaw', on: head, at: 0.95, joints: 1, points: pts.map(q => P(...q)), radius: [0.05 * L, 0.036 * L, 0.01 * L], width: 1.25, height: 0.5, blend: 0.025 * L,
      up: c.V(sa, ca, 0), style: { open: Math.atan(r0 * spread / 0.15), axis: c.V(-ca, sa, 0), petal: i }, limits: [{ max: 0.8 }] })
    b.rest(p.base, eulerOf(qAxis(p.style.axis, -p.style.open)))
    for (let k = 0; k < 3; k++) b.part('tooth', { on: p, t: 0.4 + k * 0.2, theta: Math.PI, dir: c.V(-sa, -ca, 0.4), length: 0.022 * L, radius: 0.007 * L, sink: 0.4, curve: 0.3 })
    out.push(p)
  }
  b.carve({ on: head, all: true, at: P(...centre), r: [0.05 * L, 0.05 * L, 0.07 * L], region: 'mouth', blend: 0.015 * L })
  return out
}

// --- eyes ------------------------------------------------------------------

function eyePlan(c, opts, def) {
  const { F } = c, kind = opts.kind ?? def.eyes ?? 'camera', pairs = clamp(Math.round(opts.pairs ?? 1), 1, 4)
  const size = (opts.size ?? 1) * (c.allo.eye ?? 1) ** 0.5 * eyeSize(F.eye.radius, c.size) / F.eye.radius, pupil = opts.pupil ?? def.pupil, out = []
  if (kind === 'compound') {
    c.b.pair(s => out.push(compoundEye(c, s, F.eye, size)))
    if (opts.ocelli !== 0) ocelli(c, opts.ocelli ?? 3, size)
    return out
  }
  if (kind === 'ocelli') { ocelli(c, opts.ocelli ?? 6, size * 1.6); return out }
  for (let p = 0; p < pairs; p++) {
    // Extra pairs step back and down along the skull, smaller each time.
    const E = p === 0 ? F.eye : { ...F.eye, z: F.eye.z - 0.12 * p, theta: F.eye.theta + 0.22 * p, gaze: [F.eye.gaze[0] + 0.3 * p, F.eye.gaze[1] - 0.05 * p, F.eye.gaze[2] - 0.25 * p], radius: F.eye.radius * (0.62 - 0.07 * p) }
    c.b.pair((s, n) => {
      if (kind === 'stalk' && p === 0) return out.push(stalkEye(c, s, n, E, size, pupil, opts.stalk ?? 0.35))
      const R = E.radius * size * c.L, gaze = c.V(s * E.gaze[0], E.gaze[1], E.gaze[2])
      // Recessed: the front of the ball sits `depth` radii under the skin, under the brow.
      const C = mad(c.surf(E.z, s * E.theta, 1), c.normal(E.z, s * E.theta), -R * E.depth)
      out.push({ ...placeEye({ ...c, brow: p ? 0.5 * F.brow : F.brow, cheek: p ? 0 : F.cheek, recess: c.spec.recess }, s, n + (p ? String(p + 1) : ''), C, gaze, R, pupil, true), pair: p })
    })
  }
  return out
}

/**
 * Eye radius in head lengths, kept where an eye reads as an animal's: a ball much bigger than
 * about 7% of the skull is a cartoon, one under 4.5% loses its pupil and its glint at a distance. The ceiling is soft, so a clade
 * that wants big eyes still gets bigger ones. size (metres, optional) moves both bounds: small
 * animals have relatively big eyes, colossal ones small eyes.
 */
export function eyeSize(radius, size) {
  // the floor holds at every size: below it an eye cannot show a pupil or a highlight in a
  // three-quarter close-up, however big the animal
  const k = size ? clamp((size / 2) ** -0.18, 0.6, 1.6) : 1, hi = 0.07 * k, lo = 0.045
  return radius > hi ? hi + (radius - hi) * 0.35 : Math.max(lo, radius)
}

/**
 * Eye plan by way of life and size: radius (head lengths), gaze (x outwards), temper and pupil.
 * shoulder: height at the shoulder in metres (default about a third of the length).
 * Hunters look forward 15 to 30 degrees off the nose under a hard brow; prey look out sideways
 * 65 to 80 degrees with calm lids; deep and filter feeders have small, side-set eyes.
 */
export function eyeLook({ diet = 'omni', niche, size = 2, shoulder } = {}) {
  const role = niche === 'hunter' || niche === 'ambusher' || diet === 'meat' ? 'hunter' : niche === 'filterer' || diet === 'filter' ? 'filter' : diet === 'plant' || niche === 'grazer' || niche === 'browser' ? 'prey' : 'omni'
  const k = clamp((size / 2) ** -0.18, 0.6, 1.6), low = (shoulder ?? size * 0.35) < 0.42
  // Banks and others 2015: slits belong to ambushers with shoulders under about 42 cm, big hunters
  // have round pupils, grazers horizontal bars with eyes at the side.
  const base = {
    hunter: { radius: 0.042, angle: 22, lift: 0.02, temper: 'menacing', pupil: low && niche !== 'pursuer' ? 'slit' : 'round' },
    prey: { radius: 0.05, angle: 72, lift: 0.12, temper: 'calm', pupil: 'bar' },
    omni: { radius: 0.046, angle: 40, lift: 0.05, temper: 'wary', pupil: 'round' },
    filter: { radius: 0.034, angle: 78, lift: 0, temper: 'calm', pupil: 'round' }
  }[role]
  const a = base.angle * D
  return { radius: base.radius * k, gaze: [Math.sin(a), base.lift, Math.cos(a)], temper: base.temper, pupil: base.pupil, role }
}

/**
 * A camera eye for clades that sculpt their own skull. c = { b, P, V, L, head, temper }, as from
 * headFrame(): at is the centre of the eye in head lengths (x mirrored by side s), gaze in the same
 * frame, radius in head lengths (governed by eyeSize; pass c.size in metres for the size bounds).
 * Adds a socket carve, an eye bone, two lid bones and the eye part.
 * The gaze is turned to at most c.gazeMax (default 32 degrees) off the nose and a little up, so both eyes can be
 * found from a three-quarter view; c.gaze = false keeps it exactly.
 * The ball is seated c.recess radii (default 0.6) under the flesh built so far, so the clade's
 * centre is a hint; set c.recess = false to keep it exactly. c.brow and c.cheek scale or (0) drop
 * the brow ridge and the infraorbital rim.
 */
export function cameraEye(c, s, suffix, at, gaze, radius, pupil = 'round', lids = true) {
  const R = eyeSize(radius, c.size) * c.L, dir = c.V(s * gaze[0], gaze[1], gaze[2]), C = mad(c.P(s * at[0], at[1], at[2]), dir, -0.18 * R)
  return placeEye({ ...c, temper: temperOf(c.temper) }, s, suffix, C, dir, R, pupil, lids)
}

/**
 * Move an eye's centre so it sits `depth` radii under the flesh built so far, whatever the clade
 * asked for: a ball that stands proud of the skin reads as a cartoon, one too deep as a hole.
 */
function seat(b, C, R, depth, field) {
  const f = field ?? new Field(b), e = R * 0.05, d = f.eval(...C)
  const n = norm([f.eval(C[0] + e, C[1], C[2]) - f.eval(C[0] - e, C[1], C[2]), f.eval(C[0], C[1] + e, C[2]) - f.eval(C[0], C[1] - e, C[2]), f.eval(C[0], C[1], C[2] + e) - f.eval(C[0], C[1], C[2] - e)])
  // d is negative inside: -d is how deep the centre already is.
  const move = -d - depth * R
  return Math.abs(move) > 0.08 * R ? mad(C, n, move) : C
}

/**
 * Step an eye up and forward over the side of the head, seated in the skin at each step, until its
 * front can be seen from the three-quarter view on the far side (the view that looks across the
 * face at it): eyes move towards the upper corners of the skull, as a horse's sit, and are seen
 * across the forehead (a ray's end up on top). At most about 9 radii up and 2 forward along the skin; if no place is
 * clear the eye stays where it was. Flesh built later is handled when the eye is meshed.
 */
function across(b, c, C, gaze, R, s, depth = 0.6) {
  const f = new Field(b), F = c.V(0, 0, 1), U = c.V(0, 1, 0), far = norm([-s * 0.75, 0.32, 0.85])
  const seen = P => {
    const p = mad(P, gaze, R * 1.05)
    for (let t = 0.15; t < 8; t += 0.2) { const q = mad(p, far, R * t); if (f.eval(q[0], q[1], q[2]) < 0) return false }
    return true
  }
  if (seen(C)) return C
  // climb the side of the head towards the brow and the front, keeping the ball seated in the skin
  let P = C
  for (let k = 1; k <= 20; k++) {
    P = seat(b, mad(mad(P, U, R * 0.45), F, R * 0.1), R, depth, f)
    if (seen(P)) return P
  }
  return C
}

/** The eye itself: socket, bones and part. C and R in builder units. */
/**
 * Turn a gaze towards the nose until it is no more than `max` radians off it (measured in the
 * head's side-to-front plane). An eye set further back shows its iris to nobody looking at the
 * face from the front or three-quarter, so the far eye of a quarter view would be lost.
 */
export function faceGaze(c, gaze, max = 32 * D, lift = 0.1) {
  if (!c.V) return gaze
  const F = c.V(0, 0, 1), S = c.V(1, 0, 0), U = c.V(0, 1, 0), f = dot(gaze, F), x = dot(gaze, S), h = Math.hypot(f, x), a = Math.min(max, Math.atan2(Math.abs(x), f))
  // a little up as well, towards a viewer's eye line and the light, so the wet ball catches it
  const y = Math.max(dot(gaze, U), lift * h)
  return norm(add(add(scale(F, Math.cos(a) * h), scale(S, Math.sign(x) * Math.sin(a) * h)), scale(U, y)))
}

function placeEye(c, s, suffix, C, gaze, R, pupil, lids) {
  const { b, head, temper } = c
  if (c.gaze !== false) gaze = faceGaze(c, gaze, c.gazeMax ?? 32 * D)
  // Seat the ball under the skin, so it can never bulge out of the face.
  if (c.recess !== false) C = seat(b, C, R, c.recess ?? 0.6)
  // Both eyes must be found from a three-quarter view of the face, the far one across the bridge of
  // the nose. If the head hides this eye from the far side, move it up and forward on the face.
  if (c.across !== false) C = across(b, c, C, gaze, R, s, c.recess === false ? 0.6 : c.recess ?? 0.6)
  // the brow stands a little back from the front of the ball, so it shades the upper lid but leaves
  // the wet ball in the light: an eye with no highlight reads as dead
  const x = norm(cross(perp([0, 1, 0], gaze), gaze)), up = cross(gaze, x), out = scale(x, s), front = mad(C, gaze, 0.45 * R)
  // The orbital fossa: a hollow cut in front of the ball along the gaze. Its walls are the socket
  // the lids grow into, its upper rim carries the brow.
  b.carve({ on: head, all: true, at: mad(C, gaze, 0.75 * R), r: [1.22 * R, 1.0 * R, 1.25 * R], rot: qLook(gaze, up), region: 'socket', blend: 0.22 * R })
  // Supraorbital ridge: bone along the upper rim of the fossa, pushed forward so it overhangs the
  // ball and shades its top. A menacing brow is heavier and drops at the inner end.
  const brow = (c.brow ?? 1) * temper.brow
  if (brow > 0) {
    const inner = mad(mad(front, up, R * (1.22 - temper.tilt * 1.5)), out, -R * 0.8), outer = mad(mad(mad(front, up, R * 1.02), out, R * 0.95), gaze, -R * 0.4)
    b.mass({ on: head, shape: 'capsule', at: inner, to: outer, r: [R * 0.34 * brow, R * 0.24 * brow], blend: R * 0.3 })
  }
  // Infraorbital rim: a low shelf under the fossa that the lower lid rests on.
  if (c.cheek !== 0) b.mass({ on: head, shape: 'capsule', at: mad(mad(front, up, -R * 1.02), out, -R * 0.55), to: mad(mad(mad(front, up, -R * 0.9), out, R * 0.85), gaze, -R * 0.45), r: [R * 0.2, R * 0.26], blend: R * 0.3 })
  b.focus(C, 2.4 * R, 2.5)
  const eye = b.chain({ name: 'eye' + suffix, role: 'eye', build: 'bones', on: head, at: 0.5, points: [C, mad(C, gaze, R)], limits: [{ max: 0.45 }] })
  const iris = c.iris ?? 0.66, top = iris * (1 - 2 * temper.cover) * 90 * D, bottom = -iris * temper.lower * 90 * D
  let L = null
  if (lids) {
    const meet = lerp(bottom, top, 0.3)
    region(b, 'lid')
    const U = b.chain({ name: 'lidU' + suffix, role: 'lid', build: 'bones', on: head, at: 0.5, points: [C, mad(C, up, R)], style: { blink: { axis: x, angle: top - meet }, eye: eye.id } })
    const Lo = b.chain({ name: 'lidD' + suffix, role: 'lid', build: 'bones', on: head, at: 0.5, points: [C, mad(C, up, -R)], style: { blink: { axis: x, angle: -(meet - bottom) }, eye: eye.id } })
    L = { upper: U.base, lower: Lo.base, top, bottom, tilt: temper.tilt, arch: temper.arch, iris }
  }
  const part = b.part('eye', { on: head, at: C, dir: gaze, radius: R, joint: eye.base, side: s, form: 'camera', iris, pupil, lids: L })
  return { at: C, dir: gaze, radius: R, eye, lids: L, side: s, part }
}

function compoundEye(c, s, E, size) {
  const { b, L, head } = c, R = E.radius * size * L
  const C = mad(c.surf(E.z, s * E.theta, 1), c.normal(E.z, s * E.theta), -R * Math.max(E.depth, 0.3)), dir = c.V(s * E.gaze[0], E.gaze[1], E.gaze[2])
  b.carve({ on: head, at: C, r: R * 0.97, region: 'socket', blend: 0.05 * R })
  // the ocular rim: a hard ring of cuticle round the eye, so it sits in the head and not on it
  const x = norm(cross(perp([0, 1, 0], dir), dir)), up = cross(dir, x)
  for (let k = 0; k < 6; k++) {
    const a0 = k / 6 * TAU, a1 = (k + 1) / 6 * TAU, ring = a => mad(mad(mad(C, x, Math.cos(a) * R * 1.02), up, Math.sin(a) * R * 1.02), dir, R * 0.12)
    b.mass({ on: head, shape: 'capsule', at: ring(a0), to: ring(a1), r: R * 0.09, blend: R * 0.12 })
  }
  const eye = b.chain({ name: 'eye' + (s > 0 ? '.L' : '.R'), role: 'eye', build: 'bones', on: head, at: 0.5, points: [C, mad(C, dir, R)], limits: [{ max: 0 }] })
  const part = b.part('eye', { on: head, at: C, dir, radius: R, joint: eye.base, side: s, form: 'compound', pupil: 'facets', iris: 1 })
  return { at: C, dir, radius: R, eye, lids: null, side: s, part, pair: 0 }
}

function ocelli(c, n, size) {
  const { b, L, head } = c
  // A tight cluster on the forehead: a big central pair, smaller ones round them, like a spider's.
  for (let i = 0; i < n; i++) {
    const ring = i < 2 ? 0 : 1, k = ring ? i - 2 : i, m = ring ? n - 2 : 2, ang = ring ? (k / Math.max(1, m - 1) - 0.5) * 2.4 : (k - 0.5) * 0.5
    const a = ring ? Math.sin(ang) * 0.75 : ang, z = ring ? 0.62 - Math.cos(ang) * 0.09 : 0.66
    const p = c.surf(z, a, 1), d = c.normal(z, a), R = (ring ? 0.011 : 0.017) * size * L
    b.carve({ on: head, at: p, r: R * 1.15, region: 'socket', blend: R * 0.4 })
    b.part('eye', { on: head, at: mad(p, d, -R * 0.35), dir: d, radius: R, form: 'ocellus', pupil: 'pinhole', iris: 0.3 })
  }
}

function stalkEye(c, s, n, E, size, pupil, length) {
  const { b, L, head } = c, R = E.radius * size * L * 0.95
  const base = c.surf(E.z - 0.05, s * E.theta * 0.6, 0.9), tip = add(base, scale(c.V(s * 0.45, 1, 0.3), length * L))
  const stalk = b.chain({ name: 'stalk' + n, role: 'stalk', build: 'sweep', on: head, at: c.tAt(E.z), joints: 3, points: [base, mix(base, tip, 0.5), tip], radius: [R * 0.6, R * 0.38, R * 0.5], style: { sides: 8 } })
  const dir = c.V(s * E.gaze[0] * 0.6, 0.15, 0.8)
  const eye = b.chain({ name: 'eye' + n, role: 'eye', build: 'bones', on: stalk, at: 1, points: [tip, mad(tip, dir, R)], limits: [{ max: 0.6 }] })
  region(b, 'lid')
  const part = b.part('eye', { on: stalk, at: mad(tip, dir, R * 0.25), dir, radius: R, joint: eye.base, side: s, form: 'camera', iris: 0.8, pupil, collar: true })
  return { at: tip, dir, radius: R, eye, lids: null, side: s, part, stalk, pair: 0 }
}
