# CreatureJS 0.1 specification

Procedural alien creatures for three.js. One small JSON genome grows the body, skeleton, skin, eyes, voice, name and movement of a creature. No models, no textures to download, no animation clips.

Two lead designers (Claude and Gemini Neon) each wrote a proposal without seeing the other's, then reviewed each other. Where they disagreed, the decision and the reason are in [Decisions](#decisions).

## Promise

> If you can describe it, it can live.

Any genome, including one made by breeding two others or by dragging sliders, gives a creature that already stands, walks, swims or flies, looks at you and has a voice.

## What exists and what we add

| Project | What it does best | What we take | What it does not do |
| --- | --- | --- | --- |
| [animaJS](https://github.com/maxliebscher/animaJS) | Measured, planted, procedural gaits for 263 real animals | Feet that hold a ground station, host-owned clock and scene, honest docs | Bodies are pre-built files |
| [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) | Everything from a recipe, with a Studio, LODs and export | Recipe + limits table + tags, Studio, LOD chain | Plants do not walk |
| [threejs-procedural-animals](https://github.com/majidmanzarpour/threejs-procedural-animals) | Distance-field animals with rigs, fur and IK | Muscles make the silhouette, patterns as per-vertex fields, eyes seen through a cornea, thin parts inflated at low detail | 24 hand-written species, 0.4 to 6 s a build, no open-ended bodies |
| [creature-machine](https://github.com/boona13/creature-machine) | Beads, trumpets and frills that look truly alien | Surface growths packed over the body | Specimens do not move about |
| [procedural-3D](https://github.com/Momeo/procedural-3D) | Monsters as data tables, hordes | Hit volumes, batching ideas | Assembled parts, not continuous bodies |
| Spore ([Hecker's notes](https://www.chrishecker.com/My_Liner_Notes_for_Spore)) | Motion authored without knowing the body | Motion reads roles (leg, jaw, wing), never species | Closed, and soft in its anatomy |
| [Infinigen](https://arxiv.org/abs/2306.09310) | Genomes as trees of parts, interpolation between species | Vestigial limbs when crossing unlike bodies | Offline, Blender |

## Why procedural creatures usually disappoint, and our rule

| Failure | Our rule |
| --- | --- |
| Sausage people: uniform tubes with parts stuck on | Masses, bony landmarks and tapers. Every hard part is dressed at the root |
| Random pet shop: independent dice for each part | A clade is an authored grammar with strong archetypes. Genes move along designed axes |
| Everything equally loud | 70% calm, 25% rhythm, 5% accent, one focal point |
| Gliding feet | Feet hold their ground station. The body answers the feet |
| Big is small scaled up | Size changes limbs, posture, eyes, head, detail and timing |
| Dead eyes | Socket, brow, lids, cornea, shaped pupil, saccades |
| No shared origin | Creatures of one planet share ancestry |

## Classification

Five independent axes, all searchable:

- **Clade**: the lineage and body grammar (below).
- **Domain**: land, sea, air, amphibious, burrower.
- **Size class**: mite (to 5 cm), small (to 50 cm), medium (to 2 m), large (to 6 m), huge (to 20 m), colossal (to 120 m). `size` is continuous, in metres.
- **Niche**: grazer, browser, hunter, ambusher, scavenger, filterer, engineer. Sets teeth, eye placement, colour strategy and temperament.
- **Covering**: fur, hide, scale, plate, feather, slick, gel, stone.

### Clades

| Clade | Silhouette | Screenshot | Moves by | Typical size |
| --- | --- | --- | --- | --- |
| **Stiltweaver** | Small teardrop body impossibly high on four double-jointed stilts, chin tendrils hanging | Looking up under a cathedral of legs at glowing feeding threads | Slow pendulum stride | 6 to 40 m |
| **Bellowsback** | Sloping mountain of shoulder with fluted resonance domes, pillar legs, low trunked head | The domes fill with light as it calls | Heavy pillar walk, belly lagging | 12 to 80 m |
| **Sicklecrest** | Two-legged arrow: blade crest, rudder tail, folded grappling arms | Banking mid-sprint, arms snapping open | Biped run, stalk | 1.5 to 4.5 m |
| **Vaultknuckle** | Huge hunched armoured shoulders, long forearms, small hips, shaggy | Rearing up to inspect something with delicate inner fingers | Knuckle-walk, rear up | 1.2 to 4 m |
| **Hexhorn** | Six-legged plated charger with a forked plough horn | Head down, plates lifting to vent glowing heat | Wave walk, tripod trot, charge | 1.5 to 14 m |
| **Tuftling** | Round furred hopper, enormous ears and eyes, tail like a seed head | A family of five looking up at once | Hop, bound, freeze | 0.1 to 0.8 m |
| **Gillmaw** | Wide flat head ringed with gill plumes, low sprawl, paddle tail | Jaw splitting in three under backlit crimson gills | Sprawled S-walk, swims | 1.5 to 10 m |
| **Shellwright** | Jewelled carapace slung between 6 to 8 high arched legs, one claw far bigger | Wing cases cracking open over stained-glass wings | Tripod scuttle, sidestep | 0.03 to 2.5 m |
| **Lashwalker** | Domed turret head on a starburst of curling arms, no spine | Climbing, colour rippling down the arms | Arms pull in turn; jets in water | 0.4 to 4 m |
| **Ribbonfang** | Whip body with pleated fin curtains and a flared hood | Backlit silk fins behind a raised strike | Travelling wave on sand, in water and in dense air | 0.5 to 15 m |
| **Veilray** | Living wing, windowed margins, twin streamers | Overhead against the sun, veins glowing | Wing waves, soaring | 2 to 45 m |
| **Casquewing** | Hollow casque head and pincer beak on four tandem wings | Hovering nose-up, head tilted | Four-wing flap, hover, perch | 0.3 to 5 m |
| **Lanternbell** | Glass bell with lit organs over skirts of frilled tentacles | Contraction waves at dusk | Bell pulse, drift, in sea or air | 0.3 to 25 m |
| **Abyssarch** | Vaulted leviathan, pleated throat, four hydrofoils, glowing lures | Rising out of the dark, throat opening | Four-flipper flight, fluke surge | 8 to 80 m |

## Planets make animals

`createBiosphere({ seed, world })`, where `world` is `{ gravity (g), air (atm), light: { flux, star }, temperature (C), water (0..1) }`, returns an ancestry, modifiers and a set of species that belong together.

**Ancestry**, shared by every creature on the planet: blood pigment (tints mouth, gills, membranes), eye plan (pairs and pupil shape), breathing port (nostrils, shoulder spiracles, neck slits, back vents), pattern family and bioluminescent signature.

**World to body** (all clamped): size limit on land `g^-0.65`, limb radius `g^0.45`, limb length `g^-0.38`, wing area `air^-0.42`, largest flier `(air/g)^0.55`, eye size `flux^-0.28`, bulk falls and ears, sails and frills grow with temperature (Bergmann and Allen), red dwarfs give dark skins, blue giants pale ones.

## Pipeline

See [CONTRACTS.md](CONTRACTS.md). A clade writes a `BodyPlan`; everything else reads plans and never asks which clade it is.

- **Flesh** is a distance field: tapered flattened segments along chains, plus muscles and carves. Meshed by surface nets on a graded grid, projected on to the true surface, normals from the field. Occlusion, curvature and thickness are baked per vertex.
- **Thin limbs** are swept tubes. At low detail, field limbs that would fall below the cell size become tubes by themselves.
- **Hard and soft attachments** are parts: horns, plates, claws, beaks, eyes, lids, membranes, fins, frills, tufts, gills and packed growths (beads, trumpets, pods).
- **Weights** come from position along the chain with a softness per chain, and cross only between parent and child.
- **Motion** layers, in order: locomotion (feet, spine, wings, bell), actions, life (breath, gaze, blinks, fidgets), springs (tails, ears, tendrils), leg IK, joint limits.
- **Materials** share one description. Stock `MeshStandardMaterial` with vertex colours works everywhere and exports to GLB. A TSL material (WebGPURenderer, both backends) and a GLSL one (WebGLRenderer) add crisp patterns, micro-relief, iridescence, backlit membranes and pulsing glow.

## Budgets

| | Target |
| --- | --- |
| Grow and mesh one creature, game quality, laptop, warm | under 100 ms |
| hero / game / herd / far | about 60k / 20k / 5k / 1.2k triangles, all included |
| Joints | 96 at most at game quality |
| Motion update, one creature | under 0.15 ms |
| Foot drift in stance | under 2 mm per metre of leg |
| Draw calls per creature | 4 at most |
| Same genome, same plan JSON | on every machine |

## API

```js
import { createCreature, breed, createBiosphere } from 'creaturejs'

const beast = createCreature({ clade: 'hexhorn', size: 5, seed: 7 })
scene.add(beast)
beast.update(dt, { velocity: [0, 0, 2], lookAt: player.position })
beast.play('call')

const child = createCreature({ ...breed(a.genome, b.genome, { seed: 1 }), age: 0.1 })
const planet = createBiosphere({ seed: 'kepler', world: { gravity: 0.4, air: 2 } })
planet.species.forEach(s => scene.add(createCreature(s)))
```

## Decisions

| Question | Neon | Claude | Decision |
| --- | --- | --- | --- |
| How to make flesh | Stitched quad cage; said a field would take 500 to 2,500 ms | Distance field, surface nets | Field. A working slice meshed a six-legged body in under a second untuned, and no limb count needs special sockets |
| Thin limbs at low detail | Would be cut off by a coarse grid | Same field, coarser grid | Neon is right: they become tubes automatically |
| Patterns | Baked into UV textures | Projected reaction-diffusion textures | Neither: smooth signed values per vertex, sharpened per pixel. Follows the body, no seams, no memory |
| Mouth | Barely open | 25 to 30 degrees open | Barely open |
| Gaits | Four locomotor styles on one foothold engine | One phase table | Neon's |
| IK | Analytic 2 and 3 bone, stateless | Iterative with a rest bias | Analytic, with joint limits |
| Bind frames | Bone-aligned | Identity | Identity inside, bone-aligned on export |
| Clades | 12, adding a biped, a knuckle-walker and a tentacle walker | 12 | Neon's 12 plus a six-legged charger and a small furred one |
| Voice | Cut | Keep | Keep. It is small, and a creature that calls is one people remember |
| Merge gate | Browser renders | CPU renders | Both: CPU sheets while working, Chrome before merge |

## Not in 0.1

Ragdolls, ecology simulation, mesh editing, FBX, plugins for other engines.
