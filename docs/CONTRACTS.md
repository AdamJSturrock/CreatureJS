# Contracts

These are the seams between modules. Changing one breaks other people, so propose it first (see "When a contract is wrong").

## Space and units

Metres, seconds, radians. Right-handed, **+Y up, +Z forward, +X is the creature's left**. Every joint has an identity rotation in bind pose. Colours are linear RGB inside the library, hex in genomes and palettes. `src/core`, `src/body`, `src/genome`, `src/clades`, `src/skin` (except textures handed to three) and `src/motion` never import three.js, so they run in node and in workers.

## Flow

```
resolveGenome(partial) -> Genome          src/genome/genome.js     small JSON, genes 0..1
grow(genome)           -> BodyPlan        src/core/plan.js         joints, chains, masses, carves, parts, contacts, sockets, drives, skin
buildBody(plan, q)     -> MeshData        src/body/build.js        one skinned mesh, typed arrays (channels: src/body/sink.js)
paint(plan, mesh)      -> { color, surface, pattern, ... }  src/skin/paint.js
new Motion(plan, env)  -> .update(dt, input) -> Pose        src/motion/index.js, pose.js
createCreature(genome) -> THREE.Object3D   src/runtime/creature.js
```

The JSDoc in `src/core/plan.js` and `src/body/sink.js` is the authority for fields.

## Fine print

- **Groups.** One vertex buffer and one skeleton, up to six material groups (`SLOT` in `src/body/sink.js`): flesh, hard, membrane, eye, gel, strand. Membrane and gel may be transparent. A finished creature uses at most four draw calls.
- **Limits.** A joint limit is a turn away from the bind pose, in the parent bone’s axes. With `axis` it is a hinge from `min` to `max` radians; without, a cone of `max` radians about the bone, plus `twist` about it. A `b.rest()` pose must lie inside the limits.
- **Size.** `size` is metres along the clade’s `measure` (length, height or span). Chains with `style.ignoreSize` (whip tails, streamers, beards) do not count.
- **Age.** 0 newborn, 0.35 grown, 0.6 adult, 1 elder. It reaches clades through `ctx.age` and `ctx.allo`.
- **Joints.** At most 96. Fine skirts, barbs and tendrils beyond that share the joints of their neighbours.

## Rules that keep it fast, stable and good looking

1. **Seeded only.** `Rng` from `src/core/rng.js`, forked by label. Never `Math.random` or the clock.
2. **A chain melts into its parent and nobody else.** Thighs do not merge with thighs.
3. **Thin things are tubes.** Anything thinner than about 2.5% of body length (insect legs, antennae, tentacles, streamers) uses `build: 'sweep'`. Sweeps may have a smaller radius at each joint and swell between, which reads as a joint.
4. **Mouths are modelled barely open** (about 12 degrees) and closed with `b.rest(jaw.base, ...)`, so there is a real mouth inside and the cheeks are not crushed at rest.
5. **No keyframes.** Motion is a path for a foot, wingtip or head, plus constraints. IK does the rest. Every leg, arm, wing and jaw chain should carry `limits`.
6. **Patterns are fields.** `paint` writes a smooth signed value per vertex (below 0 is inside a spot or stripe). Materials sharpen the edge per pixel. No texture, crisp at any distance, same in every LOD because it is evaluated from position on the body.
7. **Hard parts are dressed.** Every horn, tooth, claw, plate and eye meets flesh through a collar, gum, cuticle or socket.

## Art rules (a reviewer answers pass or fail on every sheet)

1. Black silhouette: head, limbs and the clade's signature read at once, with clear negative space under belly and chin.
2. 70/25/5: most of the body is calm, one medium rhythm, one small accent. One focal point.
3. No sausages. Trunk, neck, limbs and tail all taper, swell and break at bony landmarks (shoulder blade, hip crest, knee, knuckle, keel).
4. Hard parts are dressed at the root.
5. The face is alive: eyes sit in shadowed sockets under a brow, with lids, a wet highlight and contrast round them.
6. Values work in greyscale: countershading, and a focal point that separates.
7. Pattern follows the body and shrinks towards the extremities.
8. Every standing foot is on the ground. Knees bend the way they should.
9. No pinched joints or torn armpits in walk, run, call and strike.
10. Scale is honest. Colossal: heavy limbs, small eyes, deep folds. Mite: big eyes, crisp joints.
11. Membranes and gills glow when lit from behind.
12. Bioluminescence is an organ or a marking, under 15% of the body.
13. Spine lines are curves with counter-curves. A creature should have a gesture even when it stands still.

The numbers behind rules 3, 5 and 13 are in [ART.md](ART.md).

## Look at your work

`node tools/peek.mjs --clade stalker --seed 3 --out /tmp/x.png` draws six views in about two seconds, in node. Then open the PNG and look at it. `--mode silhouette`, `--mode clay`, `--seeds 1,2,3,4,5,6` and `--archetype` are there for a reason. Never report a visual result you have not looked at.

## When a contract is wrong

Additive changes (a new optional field) are fine: make them, document the field in JSDoc, and say so in your report. Anything that renames, removes or changes the meaning of something: write it in `docs/PROPOSALS.md` and work round it.

## For code outside CreatureJS: `summarize(genome)`
Games, city and vehicle builders and AI agents should read `summarize(genome)` (exported from `creaturejs`, version in `SUMMARY_VERSION`) instead of reaching into genomes and designs, which change. It returns plain JSON: `size` (length, height, width in metres, mass in kg), `medium`, `moves`, `posture`, `limbs` (legs, arms, wings, fins, tentacles), `hands` (none, hooks, grasp, grasp-thumb), `diet`, `niche`, `social` (solitary, pair, group, colony), `senses` (main, eyes), `active`, `temper` (bold, calm, curious, social, 0 to 1), `home` and `planet` (gravity, air, light, temperature, water). These names stay; new fields may be added beside them.
