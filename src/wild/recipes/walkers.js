// Four-legged builds from life. Each one is a way of being a quadruped that real animals found more than
// once: the deep chest and long legs of a pursuit runner, the low crouch of a stalker, the columns of a giant.

import { defineRecipe } from './index.js'

const between = (x, lo, hi, soft = 0.35) => x >= lo && x <= hi ? 1 : x < lo ? Math.max(0, 1 - Math.log(lo / x) / soft) : Math.max(0, 1 - Math.log(x / hi) / soft)
const Q = ['quadruped']

defineRecipe({
  id: 'hound', plans: Q, about: 'a deep chest, a tucked waist and long legs run prey down',
  fits: L => between(L.size, 0.3, 3) * (L.diet === 'meat' || L.diet === 'carrion' ? 1 : L.diet === 'omni' ? 0.4 : 0.05) * (L.hunt === 'chase' || L.pace === 'fleet' ? 1.3 : 0.6),
  whole: 'plan', heads: ['long', 'narrow', 'wide', 'huge'], poses: ['level', 'headLow', 'crouched'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.48, 0.54), breadth: k.u(0.66, 0.76), tuck: k.u(0.9, 1), slope: k.u(0, 0.05), ribs: k.u(0.4, 0.7), arch: k.u(0.04, 0.1) })
    k.legs({ hind: 'digitigrade', thick: k.u(0.85, 0.95), length: k.u(0.85, 1.02), crouch: k.u(0.05, 0.2) })
    k.neck({ length: k.u(0.38, 0.48), rise: k.u(0.5, 0.7), thick: k.u(0.85, 0.95), curve: k.u(0.3, 0.6) })
    k.head({ family: 'predator', length: k.u(0.32, 0.37), muzzle: k.u(1.15, 1.35), width: k.u(0.8, 0.9) })
    k.tail({ type: 'whip', length: k.u(0.75, 1), droop: k.u(0.5, 0.8), lift: k.u(0.1, 0.35), curl: 0.1 })
    k.pace('fleet')
  }
})

defineRecipe({
  id: 'cat', plans: Q, about: 'it creeps low on soft feet and springs from a crouch',
  fits: L => between(L.size, 0.2, 3.5) * (L.diet === 'meat' ? 1 : L.diet === 'insect' ? 0.4 : 0.05) * (L.hunt === 'stalk' || L.hunt === 'ambush' ? 1.4 : 0.6),
  whole: 'plan', heads: ['short', 'round', 'wide', 'flatFace'], poses: ['crouched', 'tailUp', 'level'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.4, 0.45), breadth: k.u(0.78, 0.9), tuck: k.u(0.6, 0.75), arch: k.u(0.05, 0.12), slope: k.u(-0.02, 0.03) })
    k.legs({ hind: 'digitigrade', thick: k.u(0.95, 1.1), length: k.u(0.55, 0.68), crouch: k.u(0.45, 0.65) })
    k.neck({ length: k.u(0.26, 0.32), rise: k.u(0.35, 0.5), thick: k.u(1, 1.15), curve: k.u(0.2, 0.5) })
    k.head({ family: 'round', length: k.u(0.24, 0.28), muzzle: k.u(0.65, 0.8), width: k.u(1.05, 1.2) })
    k.tail({ type: 'whip', length: k.u(1.1, 1.45), droop: k.u(0.6, 0.8), lift: k.u(0.7, 1.1), curl: k.u(0.3, 0.6) })
    k.pace('lurk')
  }
})

defineRecipe({
  id: 'bear', plans: Q, about: 'a heavy hump of shoulder over flat feet that dig, climb and swat',
  fits: L => between(L.size, 0.6, 5) * (L.diet === 'omni' ? 1.2 : L.diet === 'meat' || L.diet === 'insect' ? 0.6 : 0.25),
  whole: 'plan', heads: ['wide', 'short', 'huge', 'flatFace'], poses: ['headLow', 'hunched', 'level'],
  build(d, r, k) {
    k.torso({ type: 'hunched', depth: k.u(0.54, 0.6), breadth: k.u(1.15, 1.3), hump: k.u(0.6, 0.85), slope: k.u(0.06, 0.12), tuck: k.u(0.25, 0.4), belly: k.u(0.3, 0.5) })
    k.legs({ hind: 'plantigrade', thick: k.u(1.3, 1.45), length: k.u(0.5, 0.6), crouch: k.u(0.1, 0.25) })
    k.neck({ length: k.u(0.24, 0.3), rise: k.u(0.3, 0.45), thick: k.u(1.25, 1.4), curve: k.u(0.1, 0.3), droop: 0.5 })
    k.head({ family: 'flat', length: k.u(0.28, 0.32), muzzle: k.u(0.9, 1.05), width: k.u(1.05, 1.2) })
    k.tail({ type: 'whip', length: k.u(0.15, 0.22), droop: 0.3, lift: 0, thick: 1.1 })
    k.pace('steady')
  }
})

defineRecipe({
  id: 'antelope', plans: Q, about: 'a light body on long thin legs, built to bound away',
  fits: L => between(L.size, 0.4, 3.2) * (L.diet === 'plant' ? 1.2 : L.diet === 'omni' ? 0.2 : 0) * (L.defend === 'flee' || L.hunt === 'graze' ? 1.3 : 0.7),
  whole: 'plan', heads: ['long', 'narrow', 'short', 'tall'], poses: ['neckUp', 'level', 'headLow'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.42, 0.46), breadth: k.u(0.66, 0.74), tuck: k.u(0.8, 0.9), slope: k.u(0.03, 0.1), ribs: k.u(0.2, 0.4) })
    k.legs({ hind: 'unguligrade', thick: k.u(0.85, 0.95), length: k.u(1, 1.2), crouch: k.u(0.05, 0.15) })
    k.neck({ length: k.u(0.55, 0.68), rise: k.u(0.95, 1.15), thick: k.u(0.8, 0.9), curve: k.u(0.2, 0.4) })
    k.head({ family: 'grazer', length: k.u(0.28, 0.32), muzzle: k.u(1.05, 1.2), width: k.u(0.75, 0.85) })
    k.tail({ type: 'plume', length: k.u(0.22, 0.3), droop: 0.3, lift: 0.6, tuft: 0.8 })
    k.pace('fleet')
  }
})

defineRecipe({
  id: 'boar', plans: Q, about: 'a barrel on short hard legs, its snout a plough for roots',
  fits: L => between(L.size, 0.3, 2.6) * (L.diet === 'omni' ? 1.3 : L.diet === 'plant' ? 0.6 : 0.1) * (L.hunt === 'dig' || L.hunt === 'forage' ? 1.3 : 0.8),
  whole: 'plan', heads: ['long', 'wide', 'tall', 'huge'], poses: ['headLow', 'level'],
  build(d, r, k) {
    k.torso({ type: 'heavy', depth: k.u(0.52, 0.58), breadth: k.u(1.05, 1.2), belly: k.u(0.4, 0.6), hump: k.u(0.2, 0.4), tuck: k.u(0.15, 0.3), slope: k.u(0.06, 0.14), sag: 0.1 })
    k.legs({ hind: 'unguligrade', thick: k.u(1.15, 1.3), length: k.u(0.42, 0.5), crouch: 0.05 })
    k.neck({ length: k.u(0.16, 0.2), rise: k.u(0.15, 0.3), thick: k.u(1.4, 1.5), curve: 0.2, droop: 0.6 })
    k.head({ family: 'grazer', length: k.u(0.36, 0.42), muzzle: k.u(1.25, 1.45), width: k.u(0.85, 0.95) })
    k.tail({ type: 'whip', length: k.u(0.22, 0.3), droop: 0.1, lift: 0.9, curl: k.u(1.4, 1.9), thick: 0.6 })
    k.pace('steady')
  }
})

defineRecipe({
  id: 'badger', plans: Q, about: 'low, broad and short-legged, with digging claws and a pointed face',
  fits: L => between(L.size, 0.2, 1.6) * (L.diet === 'omni' || L.diet === 'insect' ? 1.1 : L.diet === 'meat' ? 0.6 : 0.2) * (L.domain === 'burrow' || L.hunt === 'dig' || L.defend === 'burrow' ? 1.6 : 0.7),
  whole: 'plan', heads: ['long', 'narrow', 'tiny', 'wide'], poses: ['headLow', 'level', 'hunched'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.38, 0.42), breadth: k.u(1.25, 1.4), tuck: k.u(0.2, 0.35), slope: k.u(-0.03, 0.02), arch: k.u(0.08, 0.14), belly: 0.3 })
    k.legs({ hind: 'plantigrade', thick: k.u(1.25, 1.4), length: k.u(0.3, 0.36), crouch: 0.2 })
    k.neck({ length: k.u(0.18, 0.22), rise: k.u(0.2, 0.35), thick: k.u(1.25, 1.35), curve: 0.2 })
    k.head({ family: 'predator', length: k.u(0.29, 0.33), muzzle: k.u(1.1, 1.25), width: k.u(0.9, 1) })
    k.tail({ type: 'whip', length: k.u(0.25, 0.35), droop: 0.3, lift: 0.1, thick: 1.2 })
    k.pace('steady')
  }
})

defineRecipe({
  id: 'otter', plans: Q, about: 'a long supple body on short legs, a thick tail that steers in water',
  fits: L => between(L.size, 0.2, 2) * (L.diet === 'meat' || L.diet === 'omni' ? 1 : 0.2) * (L.domain === 'marsh' ? 1.8 : ['marsh', 'ocean', 'reef', 'tundra'].includes(L.home) ? 1.2 : 0.5),
  whole: 'plan', heads: ['flatFace', 'short', 'wide', 'round'], poses: ['level', 'headLow', 'neckUp'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', length: k.u(1.3, 1.45), depth: k.u(0.32, 0.36), breadth: k.u(0.82, 0.95), tuck: k.u(0.3, 0.45), arch: k.u(0.1, 0.16) })
    k.legs({ hind: 'plantigrade', thick: k.u(0.95, 1.05), length: k.u(0.3, 0.36), crouch: 0.15 })
    k.neck({ length: k.u(0.4, 0.5), rise: k.u(0.3, 0.45), thick: k.u(1.15, 1.3), curve: 0.4 })
    k.head({ family: 'flat', length: k.u(0.22, 0.26), muzzle: k.u(0.75, 0.85), width: k.u(1.05, 1.15) })
    k.tail({ type: 'rudder', length: k.u(0.9, 1.1), droop: k.u(0.15, 0.3), lift: 0.15, thick: 1.15 })
    k.pace('fleet')
  }
})

defineRecipe({
  id: 'elephant', plans: Q, about: 'columns of leg under a great barrel, and a trunk instead of a long neck',
  fits: L => between(L.size, 3, 30, 0.5) * (L.diet === 'plant' ? 0.9 : L.diet === 'omni' ? 0.3 : 0),
  whole: 'plan', heads: ['huge', 'tall', 'trunk'], poses: ['level', 'headLow'], extremes: ['ears', 'head', 'legs'],
  build(d, r, k) {
    k.torso({ type: 'heavy', depth: k.u(0.56, 0.62), breadth: k.u(1.15, 1.25), hump: k.u(0.25, 0.45), slope: k.u(0.08, 0.14), belly: k.u(0.25, 0.4), tuck: k.u(0.3, 0.4) })
    // straight columns: an unguligrade leg held straight and thick, not the kit's swollen pillar
    k.legs({ hind: 'unguligrade', thick: k.u(1.4, 1.55), length: k.u(0.8, 0.92), crouch: 0 })
    k.neck({ length: k.u(0.15, 0.18), rise: k.u(0.35, 0.5), thick: k.u(1.35, 1.5), curve: 0.1 })
    k.head({ family: 'dome', length: k.u(0.4, 0.46), muzzle: k.u(0.85, 0.95), width: k.u(1.05, 1.2), trunk: k.u(1, 1.3) })
    k.tail({ type: 'whip', length: k.u(0.3, 0.4), droop: 0.9, lift: 0, thick: 0.55 })
    k.pace('heavy')
  }
})

defineRecipe({
  id: 'giraffe', plans: Q, about: 'stilt legs and a tower of neck reach leaves nothing else can',
  fits: L => between(L.size, 1.2, 9, 0.5) * (L.diet === 'plant' ? 1.2 : 0) * (L.hunt === 'browse' ? 1.6 : 0.5),
  whole: 'plan', heads: ['short', 'narrow', 'long', 'tall'], poses: ['neckUp', 'sNeck'], extremes: ['neck', 'legs'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.42, 0.46), breadth: k.u(0.7, 0.78), slope: k.u(0.24, 0.32), tuck: k.u(0.6, 0.75), ribs: 0.2 })
    k.legs({ hind: 'unguligrade', thick: k.u(1.05, 1.15), length: k.u(1.2, 1.4), crouch: 0 })
    k.neck({ length: k.u(1.15, 1.35), rise: k.u(1.1, 1.25), thick: k.u(0.8, 0.9), curve: k.u(0.1, 0.25) })
    k.head({ family: 'grazer', length: k.u(0.24, 0.28), muzzle: k.u(1.05, 1.2), width: k.u(0.72, 0.8) })
    k.tail({ type: 'plume', length: k.u(0.45, 0.6), droop: 0.9, lift: 0, thick: 0.5, tuft: 1.2 })
    k.pace('stride')
  }
})

defineRecipe({
  id: 'anteater', plans: Q, about: 'a long tube of a face and digging claws break open nests',
  fits: L => between(L.size, 0.3, 2.4) * (L.diet === 'insect' ? 1.6 : L.diet === 'omni' ? 0.3 : 0) * (L.hunt === 'probe' || L.hunt === 'dig' ? 1.4 : 0.8),
  whole: 'plan', heads: ['tube'], poses: ['headLow'], extremes: ['tail', 'head'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.48, 0.54), breadth: k.u(0.85, 0.95), slope: k.u(0, 0.04), tuck: k.u(0.25, 0.4), hump: 0.2 })
    k.legs({ hind: 'plantigrade', fore: 'knuckle', thick: k.u(1.05, 1.15), foreThick: k.u(1.2, 1.35), length: k.u(0.52, 0.6), crouch: 0.15 })
    k.neck({ length: k.u(0.3, 0.36), rise: k.u(0.12, 0.25), thick: k.u(1.1, 1.2), curve: 0.2, droop: 0.8 })
    k.head({ family: 'grazer', length: k.u(0.48, 0.56), muzzle: k.u(1.8, 2.1), width: k.u(0.5, 0.58) })
    k.tail({ type: 'plume', length: k.u(0.9, 1.1), droop: k.u(0.2, 0.4), lift: 0.1, thick: 1.2, tuft: k.u(1.4, 1.8) })
    k.pace('steady')
  }
})

defineRecipe({
  id: 'sloth', plans: Q, about: 'a hunched giant on hooked forelimbs, a small blunt face',
  fits: L => between(L.size, 0.8, 7, 0.5) * (L.diet === 'plant' ? 1 : L.diet === 'omni' ? 0.5 : 0) * (L.hunt === 'browse' ? 1.3 : 0.6) * (L.pace === 'fleet' ? 0.3 : 1),
  whole: 'plan', heads: ['short', 'round', 'flatFace', 'tiny'], poses: ['hunched', 'reared'],
  build(d, r, k) {
    k.torso({ type: 'hunched', depth: k.u(0.56, 0.62), breadth: k.u(1.1, 1.2), hump: k.u(0.45, 0.65), slope: k.u(0.18, 0.28), belly: 0.45, tuck: 0.3, chest: 1.25, hips: 1.1 })
    k.legs({ hind: 'plantigrade', fore: 'knuckle', thick: k.u(1.35, 1.5), foreThick: k.u(1.2, 1.35), length: k.u(0.52, 0.62), crouch: 0.25 })
    k.neck({ length: k.u(0.3, 0.36), rise: k.u(0.5, 0.7), thick: k.u(1.15, 1.25), curve: 0.4 })
    k.head({ family: 'round', length: k.u(0.22, 0.26), muzzle: k.u(0.55, 0.7), width: k.u(0.95, 1.05) })
    k.tail({ type: 'club', length: k.u(0.35, 0.5), droop: 0.6, lift: 0, thick: 1.4, knob: 0.5 })
    k.pace('steady')
  }
})

defineRecipe({
  id: 'chameleon', plans: Q, about: 'a tall thin body on clasping feet, a helmeted head and a coiled tail',
  fits: L => between(L.size, 0.08, 0.9) * (L.diet === 'insect' ? 1.4 : L.diet === 'meat' ? 0.5 : 0.1) * (['jungle', 'forest'].includes(L.home) ? 1.4 : 0.6),
  whole: 'plan', heads: ['casque', 'tall'], poses: ['level', 'hunched'], extremes: ['tail', 'eyes'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.58, 0.64), breadth: k.u(0.55, 0.62), arch: k.u(0.16, 0.2), tuck: k.u(0.1, 0.25), slope: 0.04, ridge: 0.8, keel: 0.8 })
    k.legs({ hind: 'plantigrade', thick: k.u(0.75, 0.85), length: k.u(0.52, 0.6), crouch: 0.3 })
    k.neck({ length: k.u(0.15, 0.18), rise: k.u(0.25, 0.4), thick: 1.1, curve: 0.2 })
    k.head({ family: 'casque', length: k.u(0.38, 0.44), muzzle: k.u(0.85, 0.95), width: k.u(0.85, 0.95) })
    k.tail({ type: 'prehensile', length: k.u(1, 1.2), droop: k.u(0.6, 0.8), lift: 0.1, curl: k.u(1.6, 2), thick: 0.9 })
    k.pace('steady')
  }
})

defineRecipe({
  id: 'frog', plans: Q, about: 'it sits on folded hind legs, a wide mouth under bulging eyes, and leaps',
  fits: L => between(L.size, 0.03, 0.8) * (L.diet === 'insect' || L.diet === 'meat' ? 1.2 : 0.3) * (L.domain === 'marsh' || ['marsh', 'jungle'].includes(L.home) ? 1.6 : 0.6),
  whole: 'plan', heads: ['wide', 'flatFace'], poses: ['sitting'], extremes: ['eyes', 'head', 'belly'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.42, 0.48), breadth: k.u(1.35, 1.55), slope: k.u(0.14, 0.2), tuck: 0, belly: k.u(0.45, 0.65), arch: 0.12, ribs: 0 })
    for (const l of d.limbs) if (l.at === 'hind') l.type = 'hopper'
    k.legs({ hind: 'hopper', fore: 'plantigrade', thick: k.u(1.1, 1.25), foreThick: k.u(0.85, 0.95), length: k.u(0.48, 0.56), crouch: k.u(0.7, 0.9) })
    k.neck({ length: 0.15, rise: k.u(0.2, 0.35), thick: 1.4, curve: 0 })
    k.head({ family: 'flat', length: k.u(0.36, 0.42), muzzle: k.u(0.5, 0.6), width: k.u(1.45, 1.65) })
    k.tail(null)
    k.pace('leap')
  }
})

defineRecipe({
  id: 'hyena', plans: Q, about: 'high shoulders, a sloping back and bone-cracking jaws',
  fits: L => between(L.size, 0.5, 2.5) * (L.diet === 'carrion' ? 2 : L.diet === 'meat' ? 0.7 : L.diet === 'omni' ? 0.4 : 0),
  whole: 'plan', heads: ['wide', 'huge', 'short'], poses: ['headLow', 'level'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.52, 0.58), breadth: k.u(0.85, 0.95), slope: k.u(0.18, 0.26), tuck: k.u(0.5, 0.7), hump: 0.3, chest: 1.2, hips: 0.85 })
    k.legs({ hind: 'digitigrade', thick: k.u(0.9, 1), foreThick: k.u(1.1, 1.25), length: k.u(0.72, 0.85), crouch: 0.2 })
    k.neck({ length: k.u(0.36, 0.42), rise: k.u(0.45, 0.6), thick: k.u(1.25, 1.4), curve: 0.4, crest: 0.8 })
    k.head({ family: 'predator', length: k.u(0.34, 0.38), muzzle: k.u(0.85, 0.95), width: k.u(1.05, 1.15) })
    k.tail({ type: 'plume', length: k.u(0.35, 0.45), droop: 0.8, lift: 0.1, tuft: 1 })
    k.pace('steady')
  }
})

defineRecipe({
  id: 'horse', plans: Q, about: 'a long face, an arched neck and long single-toed legs for open ground',
  fits: L => between(L.size, 0.8, 4.5) * (L.diet === 'plant' ? 1.2 : 0) * (L.hunt === 'graze' ? 1.4 : 0.6) * (L.social === 'herd' ? 1.3 : 0.8),
  whole: 'plan', heads: ['long', 'tall', 'narrow'], poses: ['sNeck', 'neckUp', 'level'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.48, 0.52), breadth: k.u(0.82, 0.9), tuck: k.u(0.45, 0.6), slope: k.u(0.04, 0.08), ribs: 0.2 })
    k.legs({ hind: 'unguligrade', thick: k.u(1, 1.1), length: k.u(0.92, 1.05), crouch: 0.05 })
    k.neck({ length: k.u(0.58, 0.68), rise: k.u(0.8, 0.95), thick: k.u(1.05, 1.15), curve: k.u(0.6, 0.85), crest: 0.9 })
    k.head({ family: 'grazer', length: k.u(0.4, 0.45), muzzle: k.u(1.25, 1.4), width: k.u(0.75, 0.82) })
    k.tail({ type: 'plume', length: k.u(0.6, 0.75), droop: k.u(0.9, 1.1), lift: 0, thick: 0.8, tuft: 1.6 })
    k.pace('fleet')
  }
})

defineRecipe({
  id: 'mole', plans: Q, about: 'spade hands, a pointed snout, eyes almost gone: it lives in the dark underground',
  fits: L => between(L.size, 0.05, 1) * (L.domain === 'burrow' ? 2.5 : L.hunt === 'dig' ? 0.8 : 0.05) * (L.diet === 'insect' || L.diet === 'omni' ? 1.2 : 0.6),
  whole: 'plan', heads: ['narrow', 'tube', 'tiny'], poses: ['headLow'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', length: k.u(1.1, 1.25), depth: k.u(0.4, 0.44), breadth: k.u(1.15, 1.3), tuck: 0.1, arch: 0.12, slope: -0.02 })
    k.legs({ hind: 'plantigrade', thick: k.u(1, 1.1), foreThick: k.u(1.45, 1.6), length: k.u(0.27, 0.32), crouch: 0.3 })
    k.neck({ length: 0.15, rise: 0.15, thick: 1.4, curve: 0 })
    k.head({ family: 'grazer', length: k.u(0.3, 0.34), muzzle: k.u(1.35, 1.6), width: k.u(0.62, 0.72), eyeSize: 0.45 })
    k.tail({ type: 'whip', length: k.u(0.15, 0.25), droop: 0.2, lift: 0.2, thick: 0.8 })
    k.pace('steady')
  }
})

// Builds a whole-body module already makes well: the recipe only points at it and sets it up.
defineRecipe({
  id: 'rhino', plans: Q, about: 'it lowers a horned head and charges',
  fits: L => between(L.size, 1, 12, 0.5) * (L.diet === 'plant' ? 1 : 0.2) * (L.defend === 'armour' || L.defend === 'size' ? 1.4 : 0.6),
  whole: 'charger', heads: ['tall', 'huge', 'wide'],
  params: r => ({ wedge: r.range(0.18, 0.26), drop: r.range(0.6, 1), legs: r.range(0.8, 0.95) }),
  build(d, r, k) {
    k.legs({ hind: 'unguligrade', thick: k.u(1.2, 1.35), length: k.u(0.55, 0.65) })
    k.head({ family: r.chance(0.5) ? 'dome' : 'grazer', length: k.u(0.36, 0.42) })
    k.tail({ type: 'whip', length: k.u(0.3, 0.4) })
    k.pace('heavy')
  }
})

defineRecipe({
  id: 'crocodile', plans: Q, about: 'a long low armoured body on sprawled legs, waiting at the water',
  fits: L => between(L.size, 0.3, 9, 0.5) * (L.diet === 'meat' ? 1.2 : 0.3) * (L.domain === 'marsh' ? 1.8 : L.pace === 'lurk' ? 1.2 : 0.4),
  whole: 'sprawler', heads: ['long', 'flatFace', 'wide'],
  params: r => ({ head: r.pick(['long', 'spade', 'broad']), length: r.range(1.05, 1.3), bulk: r.range(0.9, 1.1), stance: r.range(0.85, 1) }),
  build(d, r, k) { k.legs({ hind: 'sprawled', length: k.u(0.27, 0.34) }); k.torso({ type: 'sprawled' }); k.tail({ type: 'paddle', length: k.u(0.9, 1.1) }); k.pace('lurk') }
})

defineRecipe({
  id: 'gecko', plans: Q, about: 'a low quick lizard on splayed toes, a round head and big eyes',
  fits: L => between(L.size, 0.05, 1.2) * (L.diet === 'insect' ? 1.4 : L.diet === 'omni' ? 0.6 : 0.3) * (['desert', 'canyon', 'jungle', 'volcanic'].includes(L.home) ? 1.3 : 0.6),
  whole: 'sprawler', heads: ['round', 'short', 'wide'],
  params: r => ({ head: 'broad', length: r.range(0.85, 1), bulk: r.range(0.88, 0.98), stance: r.range(1.05, 1.15), warts: r.range(0.3, 0.8) }),
  build(d, r, k) { k.legs({ hind: 'sprawled', length: k.u(0.3, 0.36) }); k.torso({ type: 'sprawled' }); k.head({ length: k.u(0.3, 0.36), eyeSize: 1.4 }); k.tail({ type: 'whip', length: k.u(0.8, 1.1) }); k.pace('fleet') }
})

defineRecipe({
  id: 'ape', plans: Q, about: 'it walks on its knuckles and rears up to handle food with its hands',
  fits: L => between(L.size, 0.6, 4) * (L.diet === 'plant' || L.diet === 'omni' ? 1 : 0.4) * (['forest', 'jungle', 'canyon'].includes(L.home) ? 1.3 : 0.5),
  whole: 'knuckle-walker', heads: ['flatFace', 'round', 'wide'],
  params: r => ({ hunch: r.range(0.95, 1.2), arms: r.range(1, 1.25), shoulders: r.range(1, 1.3) }),
  build(d, r, k) { k.legs({ hind: 'plantigrade', fore: 'knuckle', length: k.u(0.5, 0.62) }); k.torso({ type: 'hunched' }); k.head({ family: 'flat' }); k.pace('steady') }
})
