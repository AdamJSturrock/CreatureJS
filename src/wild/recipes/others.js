// Builds from life for every plan but the four-legged walkers (walkers.js). Most of these set up a
// whole-body module that already grows the plan well, at the corners of its settings that real animals
// occupy, so a bell is a moon jelly or a lion's mane and not always the same jellyfish.

import { defineRecipe } from './index.js'
import { UPRIGHT_FORMS } from '../upright.js'

const between = (x, lo, hi, soft = 0.35) => x >= lo && x <= hi ? 1 : x < lo ? Math.max(0, 1 - Math.log(lo / x) / soft) : Math.max(0, 1 - Math.log(x / hi) / soft)
const any = () => 1

// --- two legs ----------------------------------------------------------------------------------

const B = ['biped']
defineRecipe({
  id: 'raptor', plans: B, about: 'a light killer balanced over its hips by a stiff tail',
  fits: L => (L.diet === 'meat' ? 1.2 : 0.3) * between(L.size, 0.4, 4),
  heads: ['long', 'narrow', 'casque'], poses: ['level', 'crouched'],
  build(d, r, k) {
    k.legs({ length: k.u(0.95, 1.1), crouch: k.u(0.3, 0.5) })
    k.neck({ length: k.u(0.45, 0.55), rise: k.u(0.5, 0.7), curve: k.u(0.6, 0.9) })
    k.head({ family: 'predator', length: k.u(0.32, 0.38), muzzle: k.u(1.1, 1.3), width: k.u(0.8, 0.9) })
    k.tail({ type: 'rudder', length: k.u(1.3, 1.5), droop: 0.1, lift: 0.1 })
  }
})
defineRecipe({
  id: 'ostrich', plans: B, about: 'long bare legs, a long neck and a small head: it outruns anything on open ground',
  fits: L => (L.diet === 'plant' || L.diet === 'omni' || L.diet === 'insect' ? 1.2 : 0.2) * between(L.size, 0.5, 4) * (['savanna', 'desert', 'steppe'].includes(L.home) ? 1.5 : 0.7),
  heads: ['tiny', 'short', 'casque'], poses: ['neckUp', 'sNeck'], extremes: ['neck', 'legs'],
  build(d, r, k) {
    k.legs({ length: k.u(1.55, 1.85), crouch: 0.1 })
    k.neck({ length: k.u(0.95, 1.15), rise: k.u(1.1, 1.25), curve: k.u(0.4, 0.7), thick: 0.8 })
    k.head({ family: 'casque', length: k.u(0.2, 0.24), muzzle: 0.9, width: 0.9 })
    k.tail({ type: 'plume', length: k.u(0.6, 0.7), droop: 0.6, lift: 0.4, tuft: 1.4 })
    k.pace('stride')
  }
})
defineRecipe({
  id: 'tyrant', plans: B, about: 'a huge head on a short thick neck, the arms shrunk to hooks',
  fits: L => (L.diet === 'meat' || L.diet === 'carrion' ? 1.3 : 0) * between(L.size, 2, 9, 0.5),
  heads: ['huge', 'wide', 'tall'], poses: ['level', 'headLow'], extremes: ['head'],
  build(d, r, k) {
    k.legs({ length: k.u(0.8, 0.95), crouch: 0.2 })
    for (const l of d.limbs) if (l.at === 'fore') Object.assign(l, { type: 'raptorial', job: 'strike', thick: 0.65 })
    k.neck({ length: k.u(0.3, 0.38), rise: k.u(0.4, 0.55), thick: 1.4, curve: 0.7 })
    k.head({ family: 'predator', length: k.u(0.5, 0.58), muzzle: 1, width: k.u(1.1, 1.25) })
    k.tail({ type: 'rudder', length: k.u(1.25, 1.4), droop: 0.15, lift: 0.1, thick: 1.3 })
    k.pace('steady')
  }
})
defineRecipe({
  id: 'hopper', plans: B, about: 'it sits up on huge coiled haunches, propped on a thick tail, and bounds',
  fits: L => (L.diet === 'plant' || L.diet === 'omni' ? 1.2 : 0.3) * between(L.size, 0.15, 2.5) * (L.home === 'desert' || L.home === 'savanna' || L.home === 'steppe' ? 1.5 : 0.8),
  heads: ['short', 'long', 'round'], poses: ['sitting'],
  build(d, r, k) {
    for (const l of d.limbs) if (l.at === 'hind') l.type = 'hopper'
    k.legs({ length: k.u(0.72, 0.85), crouch: k.u(0.65, 0.85) })
    k.torso({ slope: k.u(0.25, 0.35) })
    k.neck({ length: k.u(0.25, 0.32), rise: k.u(0.8, 1.0), curve: 0.4 })
    k.head({ family: 'grazer', length: k.u(0.3, 0.36), muzzle: k.u(0.85, 1), width: 0.9 })
    k.tail({ type: 'rudder', length: k.u(1.2, 1.4), droop: k.u(0.8, 1), lift: 0.05, thick: 1.4 })
    k.pace('leap')
  }
})
defineRecipe({
  id: 'wader', plans: B, about: 'stilt legs and an S-bent neck: it stands in the shallows and spears',
  fits: L => (L.diet === 'meat' || L.diet === 'insect' ? 1 : 0.3) * between(L.size, 0.3, 3) * (L.domain === 'marsh' || L.home === 'marsh' ? 2 : 0.5),
  heads: ['long', 'narrow', 'casque'], poses: ['sNeck', 'neckUp'], extremes: ['legs', 'neck'],
  build(d, r, k) {
    k.legs({ length: k.u(1.6, 1.95), crouch: 0.05 })
    k.neck({ length: k.u(0.8, 1), rise: k.u(1.0, 1.2), curve: k.u(0.9, 1), thick: 0.75 })
    k.head({ family: 'casque', length: k.u(0.38, 0.46), muzzle: k.u(1.3, 1.6), width: 0.75 })
    k.tail({ type: 'fan', length: k.u(0.6, 0.7) })
    k.pace('stride')
  }
})
defineRecipe({
  id: 'domehead', plans: B, about: 'a thick bony dome for butting rivals, on a sturdy two-legged frame',
  fits: L => (L.diet === 'plant' || L.diet === 'omni' ? 1 : 0.1) * between(L.size, 0.5, 5) * (L.defend === 'bluff' || L.social === 'herd' ? 1.5 : 0.7),
  heads: ['tall', 'short'], poses: ['level', 'headLow'],
  build(d, r, k) {
    k.legs({ length: k.u(0.85, 1), crouch: 0.15 })
    k.neck({ length: k.u(0.35, 0.42), rise: 0.6, thick: 1.25, curve: 0.6 })
    k.head({ family: 'dome', length: k.u(0.32, 0.36), muzzle: 0.85, width: 1.05 })
    k.tail({ type: 'rudder', length: k.u(1.2, 1.35), thick: 1.2 })
  }
})

// --- centaurs: four legs and a raised chest with arms -------------------------------------------------

const CT = ['centaur']
defineRecipe({
  id: 'lancer', plans: CT, about: 'a deer-light body on long legs, a tall chest and arms to pull down branches',
  fits: L => (L.diet === 'plant' || L.diet === 'omni' ? 1.2 : 0.3), heads: ['long', 'narrow', 'tall'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.42, 0.46), breadth: 0.75, tuck: 0.8 })
    k.legs({ hind: 'unguligrade', thick: k.u(0.9, 1), length: k.u(1, 1.15) })
    for (const l of d.limbs) if (l.at === 'arms') Object.assign(l, { type: 'knuckle', job: 'grasp', thick: 0.85, reach: k.u(0.9, 1.1) })
    k.neck({ length: k.u(0.3, 0.36), rise: 1, thick: 0.9 })
    k.head({ family: 'grazer', length: k.u(0.28, 0.32), muzzle: 1.15, width: 0.8 })
    k.tail({ type: 'plume', length: k.u(0.4, 0.5), droop: 0.8, tuft: 1.2 })
  }
})
defineRecipe({
  id: 'reaper', plans: CT, about: 'a low hunting body that rears a chest armed with folded hooks',
  fits: L => (L.diet === 'meat' ? 1.4 : 0.2), heads: ['wide', 'huge', 'short'],
  build(d, r, k) {
    k.torso({ type: 'cursorial', depth: k.u(0.4, 0.44), breadth: 1.1, tuck: 0.6, slope: -0.02 })
    k.legs({ hind: 'digitigrade', thick: k.u(1, 1.1), length: k.u(0.6, 0.72), crouch: 0.5 })
    for (const l of d.limbs) if (l.at === 'arms') Object.assign(l, { type: 'raptorial', job: 'grasp', thick: 1.2, reach: k.u(1.1, 1.3) })
    k.neck({ length: k.u(0.24, 0.3), rise: 0.6, thick: 1.15 })
    k.head({ family: 'predator', length: k.u(0.3, 0.34), muzzle: 0.9, width: 1.1 })
    k.tail({ type: 'whip', length: k.u(0.9, 1.2), droop: 0.4, lift: 0.4 })
  }
})
defineRecipe({
  id: 'bulwark', plans: CT, about: 'a heavy four-pillared hauler with a broad chest and short strong arms',
  fits: L => (L.size > 2 ? 1.3 : 0.5) * (L.diet === 'plant' || L.diet === 'omni' ? 1 : 0.4), heads: ['flatFace', 'wide', 'tall', 'round'],
  build(d, r, k) {
    k.torso({ type: 'heavy', depth: k.u(0.54, 0.58), breadth: 1.2, hump: 0.4, belly: 0.3, tuck: 0.3 })
    k.legs({ hind: 'unguligrade', thick: k.u(1.35, 1.5), length: k.u(0.65, 0.75) })
    for (const l of d.limbs) if (l.at === 'arms') Object.assign(l, { type: 'knuckle', job: 'grasp', thick: 1.2, reach: k.u(0.75, 0.9) })
    k.neck({ length: 0.2, rise: 0.5, thick: 1.4 })
    k.head({ family: 'flat', length: k.u(0.26, 0.3), muzzle: 0.7, width: 1.15 })
    k.tail({ type: 'whip', length: k.u(0.3, 0.4), thick: 0.6, droop: 0.9 })
  }
})

// --- upright -----------------------------------------------------------------------------------

const U = ['upright']
// a recipe may stand up from another animal than the inventor chose: hands, heel and tail follow the form
const upright = (id, about, form, fits, body, head, poses) => defineRecipe({ id, plans: U, form, about, fits, heads: head, poses, build(d, r, k) {
  const F = UPRIGHT_FORMS[form]
  k.body({ form, fingers: F.fingers, thumb: F.thumb, heel: F.heel, tail: F.tail, arms2: !!F.arms2, neck: k.u(...F.neck), ...body(k) })
  if (!F.head.includes(d.head.family)) d.head.family = r.pick(F.head)
  d.tail = F.tail === 'prop' ? { type: 'rudder', length: k.u(0.85, 1.1) } : F.tail ? { type: 'fan', length: 0.32 } : d.tail
  if (!F.covering.includes(d.skin?.covering)) d.skin = { ...d.skin, covering: r.pick(F.covering) }
} })
upright('gorilla', 'a heavy ape: vast shoulders, long arms, short bowed legs', 'ape', L => between(L.size, 0.9, 3.2) * (L.diet === 'plant' || L.diet === 'omni' ? 1.2 : 0.4),
  k => ({ lean: k.u(0.16, 0.22), legs: k.u(0.72, 0.8), arms: k.u(1.25, 1.4), girth: k.u(1.25, 1.4), shoulders: k.u(1.45, 1.6) }), ['flatFace', 'tall', 'wide'])
upright('gibbon', 'a slight ape with arms longer than its body, built to swing', 'ape', L => between(L.size, 0.35, 1.6) * (['forest', 'jungle'].includes(L.home) ? 1.6 : 0.5),
  k => ({ lean: k.u(0.04, 0.1), legs: k.u(0.9, 1), arms: k.u(1.45, 1.6), girth: k.u(0.8, 0.88), shoulders: k.u(1.1, 1.2), neck: 0.22 }), ['round', 'short', 'flatFace'])
upright('meerkat', 'it stands tall on short legs to watch for danger, propped on its tail', 'lizard', L => between(L.size, 0.15, 1.2) * (['desert', 'savanna', 'steppe', 'canyon'].includes(L.home) ? 1.5 : 0.5) * (L.social === 'herd' || L.social === 'pack' ? 1.5 : 0.8),
  k => ({ lean: k.u(0, 0.06), legs: k.u(0.6, 0.7), arms: k.u(0.6, 0.7), girth: k.u(0.9, 1), shoulders: k.u(0.95, 1.05), neck: k.u(0.28, 0.34) }), ['long', 'narrow', 'round'])
upright('mantis', 'it stands on its hind legs with folded striking arms held high', 'insect', L => (L.diet === 'meat' || L.diet === 'insect' ? 1.4 : 0.2) * between(L.size, 0.05, 2),
  k => ({ lean: k.u(0.25, 0.36), legs: k.u(1.05, 1.2), arms: k.u(1.05, 1.2), girth: k.u(0.75, 0.85), shoulders: k.u(0.95, 1.05), neck: k.u(0.3, 0.38) }), ['tiny', 'wide'])
upright('brute', 'a heavy, short-necked giant that stands to its full height to fight', 'bear', L => between(L.size, 1.6, 3.2, 0.5) * (L.diet === 'meat' || L.diet === 'omni' ? 1.2 : 0.6),
  k => ({ lean: k.u(0.06, 0.12), legs: k.u(0.66, 0.74), arms: k.u(1, 1.1), girth: k.u(1.4, 1.5), shoulders: k.u(1.45, 1.6), neck: 0.2 }), ['wide', 'huge', 'flatFace'])
upright('strider', 'a slight upright bird-like walker on very long legs, small hands folded', 'bird', L => between(L.size, 0.4, 2.6) * (['savanna', 'desert', 'steppe', 'tundra', 'marsh'].includes(L.home) ? 1.4 : 0.6),
  k => ({ lean: k.u(0.18, 0.28), legs: k.u(1.25, 1.4), arms: k.u(0.55, 0.65), girth: k.u(0.85, 0.95), shoulders: 1, neck: k.u(0.38, 0.45) }), ['casque', 'long', 'tiny'])
upright('fourarm', 'two legs to walk and four arms to work', 'fourarm', L => 0.8 * between(L.size, 0.6, 3), k => ({ lean: k.u(0.08, 0.16), legs: k.u(0.95, 1.1), arms: k.u(0.9, 1.1), girth: k.u(1, 1.15), shoulders: k.u(1.3, 1.4), arms2: true }), null)

// --- shells --------------------------------------------------------------------------------------

defineRecipe({ id: 'tortoise', plans: ['shelled'], form: 'tortoise', about: 'a high domed shell on elephant feet', fits: L => (L.diet === 'plant' ? 1.2 : 0.5) * (L.domain === 'land' ? 1.2 : 0.5),
  build(d, r, k) { k.body({ form: 'tortoise', dome: k.u(1, 1.12), breadth: k.u(0.9, 1), legs: k.u(0.28, 0.32), neck: k.u(0.3, 0.38), rim: k.u(0.4, 0.8) }) } })
defineRecipe({ id: 'softshell', plans: ['shelled'], form: 'tortoise', about: 'a flat leathery disc and a long snorkel neck, for lying in mud', fits: L => (L.domain === 'marsh' || L.home === 'marsh' ? 2 : 0.5) * (L.diet === 'meat' || L.diet === 'omni' ? 1.2 : 0.6),
  build(d, r, k) { k.body({ form: 'tortoise', dome: k.u(0.75, 0.8), breadth: k.u(1.1, 1.15), legs: k.u(0.22, 0.25), neck: k.u(0.4, 0.42), rim: 1 }) } })
defineRecipe({ id: 'snail', plans: ['shelled'], form: 'snail', about: 'it carries a tall coiled house over one soft foot', fits: L => (L.domain === 'marsh' || ['forest', 'jungle', 'cave'].includes(L.home) ? 1.3 : 0.6) * between(L.size, 0.03, 1),
  build(d, r, k) { k.body({ form: 'snail', coil: k.u(0.8, 1.25), whorls: 3, height: k.u(0.85, 1.2), foot: k.u(0.9, 1.15), hand: r.chance(0.85) ? 1 : -1 }) } })

// --- many legs: settings of the arthropod body ------------------------------------------------------

const C = ['hexapod', 'octopod', 'segmented']
const crawler = (id, about, fits, params, body) => defineRecipe({ id, plans: C, about, fits, whole: 'arthropod', params, build: body ?? (() => {}) })
crawler('harvestman', 'a small body slung low between very long thin legs', L => (L.plan === 'octopod' ? 1.4 : L.plan === 'hexapod' ? 0.6 : 0) * between(L.size, 0.02, 1.5),
  r => ({ arch: r.range(1.25, 1.35), span: r.range(1.18, 1.25), bulk: r.range(0.85, 0.92), spines: 0, gap: r.range(0, 0.3) }))
crawler('crab', 'a broad heavy shell on short legs, the claws carried in front', L => (L.plan === 'segmented' ? 0 : L.plan === 'octopod' ? 1.2 : 0.3) * (L.diet === 'meat' || L.diet === 'omni' ? 1 : 0) * (['reef', 'marsh', 'ocean'].includes(L.home) || L.domain === 'marsh' ? 1.6 : 0.8),
  r => ({ arch: r.range(0.75, 0.9), span: r.range(0.85, 0.95), bulk: r.range(1.15, 1.25), claw: r.range(1.2, 1.5), facets: r.range(0.5, 1) }), (d, r, k) => k.torso({ type: 'dome' }))
crawler('tank', 'a squat armoured crawler bristling with spines', L => (L.plan === 'segmented' ? 0.3 : 1) * (L.defend === 'spines' || L.defend === 'armour' ? 1.6 : 0.5),
  r => ({ arch: r.range(0.75, 0.85), span: r.range(0.85, 0.95), bulk: r.range(1.1, 1.25), spines: r.int(5, 7), facets: r.range(0.6, 1) }))
crawler('stalker', 'a lean high-stepping hunter on spined legs', L => (L.plan === 'segmented' ? 0 : 1) * (L.diet === 'meat' ? 1.4 : 0.4),
  r => ({ arch: r.range(1.1, 1.3), span: r.range(1, 1.15), bulk: r.range(0.85, 0.95), spines: r.int(2, 4), claw: r.range(1, 1.3) }))
crawler('beetle', 'a smooth domed back on six short legs', L => (L.plan === 'hexapod' ? 1.4 : 0) * (L.diet === 'plant' || L.diet === 'carrion' || L.diet === 'insect' ? 1.2 : 0),
  r => ({ arch: r.range(0.85, 1), span: r.range(0.9, 1), bulk: r.range(1.05, 1.2), spines: 0, facets: r.range(0, 0.3), gap: r.range(0.4, 1) }), (d, r, k) => k.torso({ type: 'dome' }))
crawler('millipede', 'a long chain of rings on a ripple of short legs', L => (L.plan === 'segmented' ? 1.5 : 0) * (L.diet === 'plant' || L.diet === 'carrion' ? 1.3 : 0.5),
  r => ({ arch: r.range(0.75, 0.85), span: r.range(0.85, 0.95), bulk: r.range(1.05, 1.2), spines: 0 }))
crawler('centipede', 'a flat fast hunter, a long pair of legs to every plate', L => (L.plan === 'segmented' ? 1.4 : 0) * (L.diet === 'meat' ? 1.5 : 0.4),
  r => ({ arch: r.range(1.05, 1.25), span: r.range(1.1, 1.25), bulk: r.range(0.85, 0.95), spines: r.int(0, 2) }))

crawler('scorpion', 'grasping claws in front and a venom sting carried high over its back', L => (L.plan === 'segmented' ? 0 : 1) * (L.diet === 'meat' ? 1.4 : L.diet === 'omni' ? 0.6 : 0) * (['desert', 'canyon', 'volcanic', 'cave'].includes(L.home) ? 1.5 : 0.7),
  r => ({ arch: r.range(0.8, 0.95), span: r.range(0.9, 1.05), bulk: r.range(1, 1.12), claw: r.range(1.35, 1.5), spines: r.int(0, 2), gap: 0 }),
  (d, r, k) => { k.torso({ type: 'segmented' }); k.tail({ type: 'stinger', length: k.u(1, 1.2), droop: -1.4, lift: 1.5 }) })

// --- legless ---------------------------------------------------------------------------------------

const S = ['serpent']
const snake = (id, about, fits, body, params, heads) => defineRecipe({ id, plans: S, about, fits, whole: 'serpent-coil', params, heads, build: (d, r, k) => k.body(body(k, d)) })
snake('cobra', 'it rears its forebody and spreads a hood', L => (L.diet === 'meat' ? 1.2 : 0.3) * (L.domain === 'burrow' ? 0.1 : 1),
  k => ({ form: 'snake', raise: k.u(0.26, 0.32), girth: k.u(0.9, 1) }), r => ({ hood: r.range(1.1, 1.3), coil: r.range(0.9, 1.2), girth: r.range(0.9, 1) }))
snake('viper', 'a short thick body and a broad triangular head that strikes from cover', L => (L.diet === 'meat' ? 1.2 : 0.3) * (L.hunt === 'ambush' ? 1.6 : 0.8),
  k => ({ form: 'snake', raise: k.u(0.08, 0.14), girth: k.u(1.1, 1.15), length: k.u(6.5, 7.5) }), r => ({ girth: r.range(1.1, 1.2), head: r.range(1.15, 1.25), brow: r.range(1.2, 1.4), whip: r.range(0.6, 0.8), coil: r.range(1.2, 1.4) }), ['wide', 'huge'])
snake('whipsnake', 'a long slender racer that hunts by speed', L => (L.diet === 'meat' || L.diet === 'insect' ? 1 : 0.3) * (['savanna', 'desert', 'steppe', 'forest'].includes(L.home) ? 1.3 : 0.7),
  k => ({ form: 'snake', raise: k.u(0.02, 0.08), girth: k.u(0.8, 0.86), length: k.u(10.5, 12) }), r => ({ girth: r.range(0.85, 0.9), head: r.range(0.85, 0.95), whip: r.range(1.3, 1.5), coil: r.range(0.6, 0.8) }), ['narrow', 'long'])
snake('constrictor', 'a heavy muscular body that coils and squeezes', L => (L.diet === 'meat' ? 1 : 0.3) * between(L.size, 1.5, 18, 0.6),
  k => ({ form: 'snake', raise: k.u(0, 0.06), girth: k.u(1.12, 1.15) }), r => ({ girth: r.range(1.12, 1.2), coil: r.range(1.25, 1.4), head: r.range(0.9, 1), whip: r.range(0.7, 0.9) }))
snake('worm', 'a blunt ringed body that pushes through soil', L => (L.domain === 'burrow' ? 2 : L.domain === 'marsh' ? 0.8 : 0.4) * (L.diet === 'meat' ? 0.4 : 1.2),
  k => ({ form: 'worm', raise: 0, girth: k.u(0.9, 1.1) }), r => ({ girth: r.range(0.9, 1.1) }))
snake('seasnake', 'a flattened paddle-tailed swimmer with fin curtains', L => (L.domain === 'sea' || L.domain === 'marsh' ? 2 : 0),
  k => ({ form: 'snake', raise: k.u(0, 0.05), fins: k.u(1, 1.2) }), r => ({ fins: r.range(1.1, 1.3), pleats: r.range(1, 1.4), whip: r.range(0.6, 0.8) }))

// --- swimmers: ray and whale settings; fish shapes are grown by recipes/fish.js ------------------------

defineRecipe({ id: 'manta', plans: ['swimmer'], about: 'broad wings and head lobes, it flies through open water', fits: L => (L.diet === 'filter' ? 1.5 : 0.2) * between(L.size, 1, 9, 0.5), whole: 'manta',
  params: r => ({ sweep: r.range(0.35, 0.45), disc: r.range(1.05, 1.2), lobes: r.range(1, 1.3), tail: r.range(0.8, 1.1) }), build(d, r, k) { k.body({ form: 'ray', span: k.u(1.5, 1.7) }) } })
defineRecipe({ id: 'stingray', plans: ['swimmer'], about: 'a round disc that lies on the floor, a long barbed whip of a tail', fits: L => (L.diet === 'meat' || L.diet === 'omni' ? 0.7 : 0.25) * (L.hunt === 'ambush' ? 1.3 : 0.7), whole: 'manta',
  params: r => ({ sweep: r.range(0.15, 0.22), disc: r.range(0.8, 0.9), lobes: r.range(0.6, 0.7), tail: r.range(1.4, 1.6) }), build(d, r, k) { k.body({ form: 'ray', span: k.u(1.2, 1.35) }) } })
defineRecipe({ id: 'whale', plans: ['swimmer'], about: 'a vast pleated throat and broad flukes', fits: L => between(L.size, 4, 50, 0.6) * (L.diet === 'filter' ? 1.5 : 0.7), whole: 'leviathan',
  params: r => ({ arch: r.range(0.04, 0.1), crest: r.int(0, 4), hind: 0, brow: r.range(1, 1.3), pleats: r.int(16, 20) }), build(d, r, k) { k.body({ form: 'fluke' }) } })
defineRecipe({ id: 'plesiosaur', plans: ['swimmer'], about: 'four great flippers row a barrel body; a long neck snaps at fish', fits: L => (L.diet === 'meat' ? 1.2 : 0.3) * between(L.size, 1.5, 20, 0.5), whole: 'leviathan',
  params: r => ({ arch: r.range(0, 0.04), crest: r.int(6, 14), hind: r.range(0.8, 1), brow: r.range(1.3, 1.8) }), build(d, r, k) { k.body({ form: 'flipper' }); k.neck({ length: k.u(1, 1.2), rise: 0.5 }) } })
defineRecipe({ id: 'ribbon', plans: ['swimmer'], about: 'a long ribbon of fin from head to tail lets it hang in the water', fits: L => 0.9, whole: 'eelfish',
  params: r => ({ wave: r.range(0.7, 1), fin: r.range(1.1, 1.4), snout: r.range(0.8, 1.3), crest: r.int(0, 8) }), build(d, r, k) { k.body({ form: 'eel' }) } })

// --- fliers: the body under the wings. The wing modules choose the wings from the body form ----------

const F = ['flier']
const flier = (id, about, fits, build, heads, poses) => defineRecipe({ id, plans: F, about, fits, heads, poses, build })
flier('swift', 'a short body and long narrow wings, a tiny face with a wide gape', L => (L.diet === 'insect' ? 1.6 : 0.4) * between(L.size, 0.1, 1),
  (d, r, k) => { k.body({ form: 'membrane', span: k.u(1.75, 1.9) }); k.neck({ length: 0.2, rise: 0.3 }); k.head({ family: 'round', length: k.u(0.22, 0.26), muzzle: 0.55, width: 1.15 }); k.tail({ type: 'split', length: k.u(0.6, 0.8) }) }, ['short', 'tiny'])
flier('vulture', 'broad soaring wings, a bare hooked face on a long neck', L => (L.diet === 'carrion' ? 2 : L.diet === 'meat' ? 0.7 : 0.2) * between(L.size, 0.5, 9),
  (d, r, k) => { k.body({ form: 'membrane', span: k.u(1.75, 1.9) }); k.neck({ length: k.u(0.5, 0.6), rise: 0.6, curve: 0.8 }); k.head({ family: 'casque', length: k.u(0.3, 0.34), width: 0.9 }); k.tail({ type: 'fan', length: k.u(0.5, 0.6) }) }, ['casque', 'long'])
flier('heron', 'long legs and an S-folded neck, a dagger of a beak', L => (L.diet === 'meat' ? 1 : 0.3) * (L.home === 'marsh' || L.domain === 'marsh' ? 2 : 0.6),
  (d, r, k) => { k.legs({ length: k.u(1.1, 1.3) }); k.neck({ length: k.u(0.75, 0.9), rise: 1, curve: 1 }); k.head({ family: 'casque', length: k.u(0.4, 0.48), muzzle: 1.5, width: 0.7 }); k.tail({ type: 'fan', length: 0.5 }) }, ['long', 'narrow'], ['sNeck'])
flier('owl', 'a big round flat face with forward eyes, a short tail, silent wings', L => (L.diet === 'meat' || L.diet === 'insect' ? 1.2 : 0.3) * (L.active === 'night' || L.active === 'always' ? 1.8 : 0.6),
  (d, r, k) => { k.neck({ length: 0.18, rise: 0.8 }); k.head({ family: 'flat', length: k.u(0.36, 0.42), muzzle: 0.45, width: k.u(1.4, 1.6), eyeSize: 1.4 }); k.tail({ type: 'fan', length: k.u(0.35, 0.45) }); k.torso({ depth: 0.5, breadth: 1.1 }) }, ['flatFace', 'round'], ['neckUp'])
flier('parrot', 'a deep hooked beak on a big head, a long tapering tail', L => (L.diet === 'plant' || L.diet === 'omni' ? 1.4 : 0.3) * (['jungle', 'forest'].includes(L.home) ? 1.6 : 0.6),
  (d, r, k) => { k.neck({ length: 0.22, rise: 0.8 }); k.head({ family: 'casque', length: k.u(0.4, 0.46), muzzle: 0.7, width: 1.1 }); k.tail({ type: 'whip', length: k.u(1.2, 1.5), droop: 0.4, lift: 0 }) }, ['casque', 'huge', 'tall'])
flier('hummingbird', 'a tiny hoverer with a needle bill', L => (L.diet === 'plant' || L.diet === 'insect' ? 1.4 : 0.2) * between(L.size, 0.03, 0.3),
  (d, r, k) => { k.body({ form: 'tandem' }); k.neck({ length: 0.18, rise: 0.6 }); k.head({ family: 'casque', length: k.u(0.32, 0.38), muzzle: k.u(2, 2.4), width: 0.65 }); k.tail({ type: 'fan', length: 0.4 }) }, ['tube'])
flier('bat', 'skin wings on long fingers, big ears and a pug face', L => (L.active === 'night' || L.active === 'always' ? 1.6 : 0.5) * between(L.size, 0.05, 2),
  (d, r, k) => { k.body({ form: 'membrane' }); k.neck({ length: 0.15, rise: 0.5 }); k.head({ family: 'round', length: k.u(0.28, 0.32), muzzle: 0.6, width: 1.1 }); k.tail({ type: 'whip', length: k.u(0.3, 0.5) }) }, ['flatFace', 'short', 'round'], null)
flier('pterosaur', 'a long crested head and a long beak, wings of skin on one great finger', L => (L.diet === 'meat' ? 1.2 : 0.5) * between(L.size, 0.6, 9, 0.5),
  (d, r, k) => { k.body({ form: 'membrane', span: k.u(1.8, 1.9) }); k.neck({ length: k.u(0.6, 0.75), rise: 0.7, curve: 0.5 }); k.head({ family: 'casque', length: k.u(0.55, 0.65), muzzle: 1.6, width: 0.7 }); k.tail({ type: 'whip', length: k.u(0.5, 0.7) }) }, ['long', 'casque'])
flier('moth', 'a furry body under broad soft wings, feathered feelers', L => (L.diet === 'plant' || L.diet === 'insect' ? 1.2 : 0.3) * between(L.size, 0.03, 1) * (L.active === 'night' ? 1.6 : 0.7),
  (d, r, k) => { k.body({ form: 'tandem' }); k.neck({ length: 0.15, rise: 0.4 }); k.head({ family: 'insect', length: k.u(0.22, 0.26), feelers: k.u(1, 1.3) }); k.tail(null) }, ['tiny', 'round'])
flier('beetlewing', 'a heavy armoured flier on two pairs of wings', L => (L.diet === 'plant' || L.diet === 'carrion' ? 1.2 : 0.5) * between(L.size, 0.03, 0.8),
  (d, r, k) => { k.body({ form: 'tandem' }); k.neck({ length: 0.15, rise: 0.3 }); k.head({ family: 'insect', length: k.u(0.22, 0.28) }); k.tail(null); k.torso({ depth: 0.5, breadth: 1.15 }) }, ['tiny', 'wide'])
flier('glider', 'skin between its legs lets it glide from height', L => between(L.size, 0.1, 1.5), (d, r, k) => {
  k.body({ form: 'glider' })
  d.limbs = [{ job: 'leg', type: 'digitigrade', at: 'hind', thick: k.u(0.75, 0.9) }, { job: 'leg', type: 'digitigrade', at: 'fore', thick: k.u(0.75, 0.9) }]
  d.legs = 4
}, ['round', 'short', 'flatFace'])

// --- bells: settings of the medusa body ------------------------------------------------------------

const BELL = ['bell']
const bell = (id, about, fits, params, body) => defineRecipe({ id, plans: BELL, about, fits, whole: 'medusa', params, build: (d, r, k) => k.body(body(k)) })
bell('moonjelly', 'a wide flat saucer fringed with short fine tentacles', any,
  r => ({ height: r.range(0.3, 0.34), flare: r.range(0.8, 1), crown: 'none', rim: r.int(26, 30), curtains: 3, frill: r.range(0.6, 0.8), flutes: r.int(12, 14) }), k => ({ dome: k.u(0.8, 0.9), trail: k.u(1.2, 1.4), tentacles: 12 }))
bell('lionsmane', 'a heavy lobed bell over a vast mane of curtains', any,
  r => ({ height: r.range(0.4, 0.46), flare: r.range(0.2, 0.4), crown: 'knob', rim: r.int(26, 30), curtains: 6, frill: r.range(1.3, 1.4), veins: r.range(0.6, 1) }), k => ({ dome: k.u(1.1, 1.25), trail: k.u(2.3, 2.6), tentacles: 12 }))
bell('nettle', 'a tall bell trailing a few long frilled arms', any,
  r => ({ height: r.range(0.46, 0.52), flare: r.range(0, 0.2), crown: 'none', rim: r.int(14, 18), curtains: 4, frill: r.range(1, 1.2), flutes: r.int(9, 11) }), k => ({ dome: k.u(1, 1.1), trail: k.u(1.9, 2.3), tentacles: 8 }))
bell('crown', 'a deep grooved bell with a spire on top', any,
  r => ({ height: r.range(0.48, 0.52), flare: r.range(0.4, 0.6), crown: 'spire', rim: r.int(14, 20), curtains: r.int(3, 4), frill: r.range(0.6, 0.8), flutes: 14 }), k => ({ dome: k.u(0.95, 1.05), trail: k.u(1.4, 1.8), tentacles: 10 }))
bell('balloon', 'a gas bag with a coiled crown, drifting with short tendrils', L => L.domain === 'air' ? 2 : 0.4,
  r => ({ height: r.range(0.42, 0.5), flare: r.range(0, 0.2), crown: 'coil', rim: r.int(14, 18), curtains: 3, frill: r.range(0.6, 0.8), lean: r.range(-0.6, 0.6) }), k => ({ dome: k.u(1.15, 1.3), trail: k.u(1.2, 1.5), tentacles: 6 }))

// --- radial: settings of the turret body ------------------------------------------------------------

const RAD = ['radial']
const radial = (id, about, fits, params, body) => defineRecipe({ id, plans: RAD, about, fits, whole: 'turret', params, build: (d, r, k) => k.body(body(k)) })
radial('octopus', 'a soft mantle over long curling sucker arms', any, r => ({ dome: r.range(1.1, 1.3), warts: r.int(30, 70), curl: r.range(1.1, 1.35), reach: r.range(1.1, 1.25), web: r.range(0.12, 0.15) }), k => ({ arms: 8, reach: k.u(1.9, 2.1) }))
radial('seastar', 'a low body that is all arms, five or more, warty and stiff', any, r => ({ dome: r.range(0.85, 0.9), warts: r.int(120, 170), curl: r.range(0.7, 0.8), reach: r.range(0.9, 1), hood: 0.8, web: r.range(0.18, 0.22) }), k => ({ arms: 5 + Math.round(k.u(0, 2)), dome: 0.7 }))
radial('umbrella', 'arms joined by a deep web it spreads like a cloak', any, r => ({ dome: r.range(0.95, 1.1), warts: r.int(30, 60), curl: r.range(0.9, 1.1), web: r.range(0.2, 0.22), mantle: r.range(0.6, 1) }), k => ({ arms: 6 + Math.round(k.u(0, 2)) }))
radial('tripod', 'a tall knobbed hood stalking on three or four arms', any, r => ({ dome: r.range(1.2, 1.3), hood: r.range(1.2, 1.4), warts: r.int(60, 110), curl: r.range(0.8, 1), reach: r.range(1.15, 1.25), cleft: r.range(0.6, 1) }), k => ({ arms: 3 + Math.round(k.u(0, 1)), reach: k.u(2, 2.1) }))
