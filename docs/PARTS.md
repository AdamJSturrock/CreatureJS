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

`torso(b, options, ctx)` builds a spine chain from the rump (t 0) to the chest (t 1) and lays the trunk over it as masses: a ribcage deep at the keel, a waist, a pelvis, shoulder blades sloping back to the withers, hip crests and seat bones, a keel along the brisket, a vertebral ridge and grooves for ribs, the flank hollow and skin folds. It keeps daylight under the chest: the brisket never comes lower than a set share of the shoulder height.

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
| `folds` | 0 to 1 | Skin folds on the belly and behind the shoulder |
| `segments`, `waist` | 2 to 4, 0.3 to 0.9 | Segmented only: thorax plates and petiole width |
| `rim` | 0 to 1 | Dome only: overhang of the vault |

It returns `{ spine, L, H, depth, breadth, chestBottom, belly, bulk, hip(s), shoulder(s), girdle(t, s), neck, tail, marks }`. `hip(s)` and `shoulder(s)` give `{ pos, t, r, top }` for side `s` (+1 left, -1 right); `girdle(t, s)` places extra limbs along the trunk; `dome` adds `rim(angle)`. `marks` holds the withers, croup, keel and loin.

`neck(b, body, options, ctx)` grows an S-curved neck from the chest: a broad base set high in the chest, a crest of muscle along the top, bands down each side and the windpipe below. Options: `length` (0.15 to 1.4 body lengths), `rise` (0.1 to 1.3 radians), `thick` (0.6 to 1.5), `curve` (0 to 1), `crest` (0 to 1), `droop` (0 to 1). It returns `{ chain, tip, dir, r }`; pass `chain` to `head()`.

## Limbs

![Limbs](parts/limbs.png)

`limb(b, body, options, ctx)` lays a hinged chain from a girdle down to the ground and dresses it. Joint limits come from the bind pose: every hinge folds the way it is already bent, about the axis of that bend, and can fold further than it can straighten. Load-bearing limbs register their foot as a contact; free limbs (raptorial, wing, flipper, tentacle) do not.

The dressing is what makes a limb read as anatomy. Mammal limbs get a thigh that starts at the hip crest and croup, hamstrings curving to the stifle, quadriceps, a calf and an Achilles tendon standing off the shin to the point of the hock, a tendon down the cannon; forelimbs get a deltoid lapping onto the blade, a triceps filling the angle behind the shoulder, the point of the elbow, a forearm that tapers to a knobbed wrist, and a fold where the arm leaves the chest. Every hinge gets a bony flare outside and skin folds inside, more of them on big animals. Muscle bellies never get shorter than they are thick, so stout limbs never grow balls.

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
| `foot` | a foot type, `{ type, ... }` or `false` | See Feet |
| `name`, `order`, `root`, `role`, `build`, `grounded` | | Overrides |

It returns `{ chain, points, dirs, s, L, R, type, where, grounded, root, build, foot, marks }`. `marks` holds the hip, knee, hock and crest, or the shoulder, elbow and wrist. `pair(b, body, options, ctx)` grows both sides.

`build(b, { torso, fore, hind, mid, tail, legs }, ctx)` grows a whole walking body in one call. The legs set the trunk's posture when the torso does not say otherwise: hopper hind legs tip the back up, knuckle arms raise the shoulders and choose a hunched trunk, stilts slim the trunk, pillars choose a heavy one, sprawled and arched legs choose their trunks. `legs` (0.25 to 2.5) is the leg length in body lengths and sets the hip height.

## Feet

![Feet](parts/feet.png)

`foot(b, leg, options, ctx)` is called by `limb()`; call it yourself only for a limb you laid by hand. Every claw and nail meets its toe through a cuticle; hooves use the `hoof` part with its coronet. On slender legs, where flesh toes would be lost at coarse detail, toes become chains of their own.

| Type | Use it for |
| --- | --- |
| `clawed` | A splayed paw: knuckled toes in an arc, grooves between them, long curved claws, a dewclaw |
| `padded` | A cat or dog paw: big heel pad, short claws |
| `bird3` | Three long toe chains forward and a hallux behind, talons |
| `bird2` | Two forward toe chains, like a running bird |
| `cloven` | A split hoof with dewclaws |
| `hoof` | A single hoof |
| `pillar` | An elephantine cushion as wide as the shin, nails round the front |
| `webbed` | Long splayed toe chains with a scalloped web between them |
| `sucker` | A disc with a cupped underside (region `sucker`) |
| `pincer` | Two opposed hooks at the tip of an arthropod leg |
| `hook` | One curved hook at the tip of an arthropod leg |
| `knuckles` | Fingers curled under, weight on the knuckle pads, a thumb set back |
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

## Helpers

`shape.js` holds the tools the kit is built from, for clades that sculpt their own anatomy.

| Helper | What it does |
| --- | --- |
| `slab(b, on, a, c, { wide, thick, face, blend, extra })` | A flat ellipsoid from `a` to `c`, its flat side looking along `face`: shoulder blades, thighs |
| `belly(b, on, at, dir, front, r, blend)` | A muscle belly along `dir`, its front towards `front` |
| `skinHit(b, chains, from, dir, reach)` | The first point on the finished flesh of `chains` walking from `from` along `dir` |
| `fold(b, on, chains, path, out, { width, depth })` | A crease laid on the skin along a path, in overlapping pieces so the groove stays even |
| `side(s, p)` | Mirror `[out, up, forward]` to side `s` |
