# Body kit

`src/clades/kit` is a library of designed anatomy for writing clades. Each function takes a `PlanBuilder`, grows chains, masses, creases and parts into it, and returns handles and landmarks for the next function. A clade calls them from `grow()`, so its genes move along designed axes instead of rolling dice for every bump.

```js
import { build, neck, tail, dress } from './kit/index.js'
import { head } from './kit/head.js'

grow(b, g, ctx) {
  const { body } = build(b, {
    torso: { type: 'cursorial', arch: g('back.arch'), tuck: g('waist.tuck') },
    fore: { type: 'digitigrade', foot: 'padded' },
    hind: { type: 'digitigrade', crouch: g('legs.crouch') },
    legs: g('legs.length')
  }, ctx)
  const n = neck(b, body, { length: 0.45, rise: 0.85 }, ctx)
  const h = head(b, { on: n.chain, family: 'predator', length: body.L * 0.3, allo: ctx.allo })
  tail(b, body, { type: 'rudder' }, ctx)
  dress(b, [{ kind: 'horns', type: 'swept', on: h.head, tier: 'accent' }, { kind: 'spines', on: body.spine, tier: 'rhythm' }], ctx)
}
```

Everything is measured in builder units where the torso's hip-to-shoulder length is `length` (1 by default); `finish()` scales the plan to metres. Every option is clamped to the range listed below, and both ends of every range are meant to look designed. Limbs read `ctx.allo` for load (`limb`), posture (`upright`) and folds (`terrain`); ornaments read `ctx.allo.ornament`, so young animals carry little.

Plates below are clay renders made with `tools/raster.mjs`, read left to right, top to bottom.

## Torsos

![Torsos](parts/torsos.png)

`torso(b, options, ctx)` builds a spine chain from the rump (t 0) to the chest (t 1) and lays the trunk over it: masses for a ribcage deep at the keel, a waist, a pelvis, shoulder blades sloping back to the withers, hip crests and seat bones, a keel along the brisket and a vertebral ridge; carved hollows for the flank, behind the shoulder blade, between the ribs and along the costal arch, deepest on gaunt runners. The back is an S, with a dip behind the withers that deepens as the trunk sags between its legs. Heavy bodies hang one drape along each lower flank and a fold behind each shoulder, each a roll of skin with a groove under it, and can run pleats under the belly. Shapes are few and large: a quadruped's trunk, limbs and neck together stay near 30 added and 30 cut. It keeps daylight under the chest: the brisket never comes lower than a set share of the shoulder height.

| Type | Use it for |
| --- | --- |
| `cursorial` | Runners and stalkers: deep narrow chest, tucked belly, arched loin |
| `heavy` | Grazers and giants: barrel, hump over the withers, hanging belly with folds |
| `hunched` | Knuckle-walkers and bruisers: massive forequarters, shoulders high, small hips |
| `sprawled` | Lizard and salamander bodies: low, flat and wide |
| `segmented` | Arthropods: thorax plates ringed by grooves, a waist and a swollen abdomen |
| `dome` | Radial and shelled bodies: a vault on a flat underside, limbs from the rim |

| Option | Range | What it does |
| --- | --- | --- |
| `hip` | builder units | Height of the hip joint above the ground. `build()` sets it from `legs` |
| `length` | 0.3 to 3 | Hip to shoulder |
| `depth` | 0.2 to 0.65 | Chest depth in body lengths |
| `breadth` | 0.6 to 1.8 | Width of the trunk; limbs thicken with it |
| `tuck` | 0 to 1 | How high the belly is drawn up behind the ribs |
| `belly` | 0 to 1 | How far the abdomen hangs |
| `hump` | 0 to 1 | A long, low hump over the withers |
| `arch` | -0.08 to 0.2 | Bow of the back |
| `slope` | -0.2 to 0.35 | Withers above (+) or below (-) the hips |
| `ribs` | 0 to 1 | Depth of the rib grooves |
| `ridge` | 0 to 1 | Size of the vertebral knuckles along the back |
| `chest`, `hips` | 0.8 to 1.4, 0.6 to 1.3 | Mass of the fore and hind quarters |
| `keel` | 0 to 1 | Ridge along the brisket |
| `folds` | 0 to 1 | Hanging folds on the lower flank and behind the shoulder |
| `sag` | 0 to 1 | How far the trunk sags between its girdles; `allo.terrain` adds to it |
| `pleats` | 0 to 1 | Grooves along the underside of the belly |
| `segments`, `waist` | 2 to 4, 0.3 to 0.9 | Segmented only: thorax plates and petiole width |
| `rim` | 0 to 1 | Dome only: overhang of the vault |

It returns `{ spine, L, H, depth, breadth, chestBottom, belly, bulk, hip(s), shoulder(s), girdle(t, s), neck, tail, marks }`. `hip(s)` and `shoulder(s)` give `{ pos, t, r, top }` for side `s` (+1 left, -1 right); `girdle(t, s)` places extra limbs along the trunk; `dome` adds `rim(angle)`. `marks` holds the withers, croup, keel and loin.

`neck(b, body, options, ctx)` grows an S-curved neck from the chest: a broad base set high in the chest, a crest of muscle along the top, bands down each side, the windpipe below and the jugular groove beside it. Options: `length` (0.15 to 1.4 body lengths), `rise` (0.1 to 1.3 radians), `thick` (0.6 to 1.5), `curve` (0 to 1), `crest` (0 to 1), `droop` (0 to 1), `pleats` (grooves along the throat, 0 to 1), `folds` (layered folds hanging under the throat, 0 to 1; heavy torsos default to 0.7). It returns `{ chain, tip, dir, r }`; pass `chain` to `head()`.

## Limbs

![Limbs](parts/limbs.png)

`limb(b, body, options, ctx)` lays a hinged chain from a girdle down to the ground and dresses it. Joint limits come from the bind pose: every hinge folds the way it is already bent, about the axis of that bend, and can fold further than it can straighten. Load-bearing limbs register their foot as a contact; free limbs (raptorial, wing, flipper, tentacle) do not.

Each bone's section is written into the chain itself, so it holds whether the mesher keeps the limb as flesh or sweeps a thin shin as a tube: a bony end wider than it is deep, a muscle belly high on the bone (a thin shin or forearm carries its calf or forearm muscles in the profile), a pinch of tendon above the next joint that fades on thick limbs, a foot that is broad and low. Pillars stay columns. Stilt bones are narrowest mid-shaft and flare like trumpets into joints wider side to side than front to back. Arthropod segments start narrow and end in a flared cup that holds the next one; the thigh is a blade and the last segment runs along the ground to a pair of claws.

A few rules keep any combination sound. The upper bone lies inside the trunk's outline: the elbow comes down to the brisket and the stifle to the belly line, and the lower bones share the rest of the drop. Under a heavy trunk the lower bones thicken towards a column, most at the foot. No muscle swells past 1.3 times the limb it sits on or grows wider than half the bone it spans. Small animals' legs are slimmer, but never sticks.

The dressing is a few large, clear shapes: one upper muscle (the thigh with the hamstrings, or the upper arm with deltoid and triceps), one lower muscle (calf or forearm), and a flat-faced bony end with one fold inside it at the joint that bends most; on big animals the fold is a roll with a groove under it. Every muscle stays within the limb's own space and below its root joint: flesh above the pivot is skinned to the leg and would swing the opposite way to it, tearing away from the trunk at every stride. The trunk carries its own croup and blades, and the armpit and groin are carved into it. There are no webs from knee or elbow to the body: skinned to the leg, they tore away and became struts when the leg swung; the limb's blend fills its root.

| Type | Use it for |
| --- | --- |
| `digitigrade` | Runners on their toes, Z-folded hind leg |
| `plantigrade` | Walkers on the whole sole: bears, apes, burrowers |
| `unguligrade` | Hoofed runners: long cannon, fetlock, pastern |
| `pillar` | Columns under heavy bodies, narrowing to the ankle above a round foot |
| `sprawled` | Out to the side, then down: lizards, salamanders |
| `arched` | Arthropod legs with the knee above the body. Thin enough to be tubes |
| `stilt` | Very long, thin legs with hard round knobs at each joint |
| `hopper` | A hind leg with a huge thigh and a long foot on the ground. Pairs well with `digitigrade` fore legs |
| `knuckle` | Long, heavy arms that walk on the knuckles; elbows out |
| `raptorial` | A folded striking arm with spines on the inner edge. Free |
| `wing` | A wing arm with three finger chains and a membrane between them. Free |
| `flipper` | A flattened paddle. Free |
| `tentacle` | A boneless arm that droops and curls, suckers underneath. Free, or `grounded: true` |

| Option | Range | What it does |
| --- | --- | --- |
| `side` | +1 or -1 | Left or right |
| `at` | `'fore'`, `'hind'` or a girdle t | Where it leaves the trunk. A number places middle legs |
| `thick` | 0.55 to 1.7 | Radius multiplier, on top of the torso's bulk and `allo.limb` |
| `crouch` | 0 to 1 | Deepens the zigzag. Defaults from `allo.upright`, so big animals stand straighter |
| `splay` | 0 to 1 | Pushes the feet out |
| `yaw` | -1.2 to 1.2 | Turns the leg's plane forward or back (arthropods default to a spread) |
| `reach` | 0.2 to 2.5 | Length of a free limb in body lengths |
| `muscle` | 0 to 1.5 | Muscle mass; 0 leaves the bare chain |
| `knobs` | 0 to 2.5 | Swelling at the hinges (stilts default to 1.9) |
| `segments` | 0.5 to 1.8 each | Length multipliers for the upper, middle and lower bones; the last carries on to the foot |
| `foot` | a foot type, `{ type, ... }` or `false` | See Feet |
| `name`, `order`, `root`, `role`, `build`, `grounded` | | Overrides |

It returns `{ chain, points, dirs, s, L, R, type, where, grounded, root, build, foot, marks }`. `marks` holds the hip, knee, hock and crest, or the shoulder, elbow and wrist. `pair(b, body, options, ctx)` grows both sides.

`webs(b, limbs, { to, scallop, ring })` stretches a scalloped membrane between neighbouring limbs from their roots out to `to`: the umbrella between radial arms, or skin between splayed fingers.

`build(b, { torso, fore, hind, mid, tail, legs, webs }, ctx)` grows a whole walking body in one call. The legs set the trunk's posture when the torso does not say otherwise: hopper hind legs tip the back up, knuckle arms raise the shoulders and choose a hunched trunk, stilts slim the trunk, pillars choose a heavy one, sprawled and arched legs choose their trunks. `legs` (0.25 to 2.5) is the leg length in body lengths and sets the hip height. When every limb is a tentacle, the arms are joined at the root by webs.

## Feet

![Feet](parts/feet.png)

`foot(b, leg, options, ctx)` is called by `limb()`; call it yourself only for a limb you laid by hand. Toes are chains: each rises over its knuckle and comes down to the ground, so they survive coarse detail as tubes and can grip. Every claw and nail meets its toe through a cuticle; hooves use the `hoof` part with its coronet. The ground presses every standing pad flat, and heavier animals splay their toes wider.

| Type | Use it for |
| --- | --- |
| `clawed` | A splayed paw: knuckled toes in an arc, grooves between them, long curved claws, a dewclaw |
| `padded` | A cat or dog paw: big heel pad, short claws |
| `bird3` | Three long toe chains forward and a hallux behind, talons |
| `bird2` | Two forward toe chains, like a running bird |
| `cloven` | A split hoof with dewclaws |
| `hoof` | A single hoof |
| `pillar` | A columnar cushion pressed flat by the ground, short blunt nails set into its front under rolls of skin |
| `webbed` | Long splayed toe chains with a scalloped web between them |
| `sucker` | A disc with a cupped underside (region `sucker`) |
| `pincer` | Two opposed hooks at the tip of an arthropod leg |
| `hook` | One curved hook at the tip of an arthropod leg |
| `knuckles` | Fingers that roll over on to their middle knuckles and curl back under the palm, a thumb set back |
| `flipper` | A flattened paddle tip |

| Option | Range | What it does |
| --- | --- | --- |
| `toes` | 1 to 6 | Number of toes |
| `spread` | 0 to 2 | Fan of the toes in radians |
| `toe` | 0.6 to 1.6 | Toe length |
| `claw` | 0 to 4 | Claw length in toe radii |
| `curve` | 0 to 2 | Claw curl |
| `size` | 0.6 to 1.8 | Foot size |

## Tails

![Tails](parts/tails.png)

`tail(b, body, options, ctx)` grows one chain from the rump with a gesture: it sags (`droop`), recovers (`lift`, the counter-curve) and curls at the tip. The root swells into the rump.

| Type | Use it for |
| --- | --- |
| `whip` | A long lash that tapers to a filament |
| `rudder` | A stiff, deep counterbalance for runners |
| `club` | A bony mace with spikes |
| `fan` | A fan of rays at the tip, for display |
| `paddle` | An oar with fins above and below |
| `plume` | A thin stalk ending in a brush of locks |
| `prehensile` | A long tail that coils at the tip |
| `stinger` | Arches up over the back to a bulb and a barb |
| `split` | Forks into two |

| Option | Range | What it does |
| --- | --- | --- |
| `length` | 0.15 to 3 | Body lengths |
| `thick` | 0.3 to 1.8 | Root radius multiplier |
| `droop`, `lift` | -1.5 to 1.5 | Sag and counter-curve |
| `curl` | 0 to 2 | Tip curl |
| `taper` | 0.6 to 3 | How fast it thins |
| `deep` | 0.6 to 2.2 | Height of the section (rudder, paddle) |
| `knob`, `rays`, `fin`, `tuft`, `sting`, `fork` | | Size of each type's ending |
| `ignoreSize` | | Leave the tail out when the plan is scaled to `size` |

## Ornaments

![Ornaments](parts/ornaments.png)

The plate shows the seven horn sets, then crest, spines, sail, plates, throat sac, dewlap, mane, ruff and glow organs.

| Function | Use it for | Options |
| --- | --- | --- |
| `horns(b, { type, on, size, unit, t, theta, ... })` | Horn sets on the `horn` part. Types: `swept`, `spiral` (ram), `forked` (plough-fork tines), `antler`, `plough` (a midline blade), `crown` (a ring of short spikes), `nasal` (rhino). Any `horn` part option overrides the set | `size` 0.2 to 2.5 in head lengths |
| `crest(b, { on, from, to, height, thin, overhang, rake, shape })` | A blade of flesh along the top of a head or neck, swept back past its end. `shape`: `rise`, `arch`, `fall` | `height` in chain radii |
| `spines(b, { on, from, to, count, length, lean, curve, envelope })` | A row of spines down the midline | `length` builder units |
| `sail(b, { on, from, to, height, rays, lean, shape })` | A pleated fin of skin on rays along the back | `height` builder units |
| `plates(b, { on, from, to, count, size, pairs, keel, tilt })` | Overlapping armour plates in one row or two | `size` builder units |
| `throatSac(b, { on, t, size, pleats })` | An inflatable sac under the throat with pleats | `size` builder units |
| `dewlap(b, { on, from, to, depth })` | A fold of skin hanging under the neck | `depth` builder units |
| `mane(b, { on, from, to, length, spread })` | Locks along the top of the neck and back | `length` builder units |
| `ruff(b, { on, t, length, span, rays })` | A frilled collar | `length` builder units |
| `glow(b, { on, from, to, count, size, theta, pair })` | Photophores: domes with a lit pit (region `glow`). Keep them under 15% of the body | `size` builder units |

`dress(b, items, ctx)` applies the 70/25/5 rule. Each item is `{ kind, tier, ...options }` with `tier` `'accent'` (one focal ornament, full size), `'rhythm'` (one repeated family, 0.62) or `'calm'` (0.38). A second accent is demoted to rhythm and a second rhythm to calm. It returns what it placed and at which tier.

## Wings

![Bird, bat, pterosaur, dragonfly, bee and moth wings on the same body, from above](parts/wings.png)

Limb modules in `src/wild/modules` (builders in `wingkit.js`). Each grows a pair of true wings at the shoulders of any body with a trunk (a kit torso, a flier body, or any chain of role `spine`), on the bones the flight layer (`src/motion/fly.js`) beats and folds, and adds the matching `flap` drive. A flier body (`skin-wing`, `four-wing`) leaves the limb slot open and grows no wings of its own when the design carries one of these.

| Module | Bones | Skin | Folds | Fits |
| --- | --- | --- | --- | --- |
| `bird-wings` | shoulder, elbow, wrist, hand (Z fold) | a plumaged surface with a shaft line per feather; primaries fanned at the hand, slotted when it soars | Z against the flank | feathered fliers |
| `bat-wings` | the arm and three long fingers from the wrist, a thumb claw | thin skin panels between fingers, each skinned across both, the great panel to the flank | fingers close like an umbrella (`style.fold` on each digit) | furred and bare fliers under 2 m |
| `pterosaur-wings` | the arm and one giant wing finger; three clawed fingers at the wrist | skin from arm and finger back to the flank | the finger folds back along the forearm to walk on | skin and scale fliers over 1.2 m |
| `insect-wings` | stiff blades on one hinge | veined glass: `dragonfly` (two long pairs splayed in an X), `fly` (one broad pair and knobbed halteres), `bee` (a small hind pair), `lacewing` (two veiny pairs) | flat back over the body | four-winged fliers |
| `moth-wings` | two broad blades a side | opaque, painted like the body and its pattern | upright over the back (clap) | small four-winged plant and nectar feeders |

Params (each module's `params`): `span` (half span in trunk lengths), `raise`, `sweep`, `at` (where along the trunk), and per kind `primaries`, `slots`, `fingers`, `cup`, `droop`, `shape`, `chord`, `hind`. Membranes take their colour from the animal's own living palette: warm thin skin for bats and pterosaurs, smoky glass for insects (`membraneSkin` in `flight.js`).

The sheets are the `wingsheet` part (`src/wild/modules/sheets.js`): a cambered membrane between a leading and a trailing edge with a rounded spar, a wedge that thins a fleshy root into the skin, raised veins, open windows, a sagging free edge, and skin weights that move across the chord to a second bone (`across`), so a panel follows both fingers.

## Middle-sized forms

`forms(b, ctx, options)` is for bodies sculpted by hand. Call it at the end of `grow()`: it reads the roles of the chains built so far and adds the forms that sit between the big masses and the skin's relief maps.

- **Slender limbs** get one groove where the front and back muscle groups of each upper bone meet, and a tendon standing off the back of each lower bone.
- **Stout columns** fold instead: stacked rolls on the inside of every bend, more on big animals (`allo.terrain`).
- **Every bend** gets folds that wrap round the inside of the joint and fade out at their ends; joints tucked against the trunk are left alone.
- **Necks** get the jugular groove and folds under the head.

Every form is sized against the hero flesh grid, and the grid is refined round the limbs (`focus`, 1 to 2.5, default 1.7) so the forms hold. Limbs grown by the kit, and chains with `style.forms === false`, are skipped. Options: `strength` (0.5 to 1.5), `tendons`, `edges`, `folds`, `necks` (false to leave one kind out), `skip` (chain names). It returns counts of what it added.

## Limb genes

Front and hind limbs are built by shared genes and vary together. `limbGenes({ prefix, pairs, loose })` returns gene definitions to spread into a clade's `genes`: one set for every pair plus a small difference per pair, wide only with `loose` (fliers, climbers, bipeds). `limbOptions(g, pair)` reads them for one pair and returns options for `limb()`, or numbers for a limb laid by hand: `length` multiplies the reach or the hip height, `segments` the bone lengths.

| Gene | Range | What it does |
| --- | --- | --- |
| `limbs.length` | 0.8 to 1.25 | Leg length |
| `limbs.thick` | 0.75 to 1.35 | Leg bulk |
| `limbs.crouch` | 0 to 0.8 | How bent the legs stand |
| `limbs.splay` | 0 to 0.6 | How far the feet stand out |
| `limbs.upper` | 0.93 to 1.08 | Thigh and upper arm: conservative |
| `limbs.middle` | 0.85 to 1.2 | Shin and forearm |
| `limbs.lower` | 0.65 to 1.45 | Cannon, hand and foot: where the variety is |
| `limbs.toe`, `limbs.claw`, `limbs.spread` | 0.75 to 1.35, 0.5 to 1.6, 0.7 to 1.35 | Multipliers on the foot type's own toes, claws and spread |
| `limbs.<pair>.length`, `limbs.<pair>.thick` | 0.9 to 1.1 (0.6 to 1.5 when loose) | That pair against the others |

Every gene multiplies a designed default and every result is clamped, so no random genome breaks a leg. Kit legs keep the knee near the front of the leg, with the heads of the calf filling in behind it.

## Helpers

`shape.js` holds the tools the kit is built from, for clades that sculpt their own anatomy.

| Helper | What it does |
| --- | --- |
| `slab(b, on, a, c, { wide, thick, face, blend, extra })` | A flat ellipsoid from `a` to `c`, its flat side looking along `face`: shoulder blades, thighs |
| `belly(b, on, at, dir, front, r, blend)` | A muscle belly along `dir`, its front towards `front` |
| `skinHit(b, chains, from, dir, reach)` | The first point on the finished flesh of `chains` walking from `from` along `dir` |
| `fold(b, on, chains, path, out, { width, depth })` | A crease laid on the skin along a path, in overlapping pieces so the groove stays even |
| `hollow(b, on, chains, from, dir, { r, depth, along, toward, lean })` | A soft dent pressed into the skin where a ray from `from` meets it, on the plan's `hollow` shape; `toward` and `lean` make one wall steep. Carves `on` only, so a hollow on the trunk never bites a limb |
| `ruck(b, on, chains, path, out, { r, hang })` | A fold with depth: a roll of skin along the path with a smooth groove tucked under it on the `hang` side, fading out at both ends. A piece whose ends miss the skin or whose chord leaves the flesh is left out, so a fold never floats off the body. Lay the path as a fan of rays round a limb so it follows the curve. Keep `r` above about two flesh cells; finer wrinkles belong to the skin's relief maps |
| `depthAt(b, chains, p)` | Signed distance from `p` to the flesh of `chains` built so far |
| `side(s, p)` | Mirror `[out, up, forward]` to side `s` |
