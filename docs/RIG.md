# Rig, controls and export

Every creature comes with a skeleton grown from its body plan and a **control rig**: a few dozen named numbers that are all 0 at rest and mean the same thing on every body. Pose and animate with controls, never with raw joints. Joint limits always hold, and planted feet stay on the ground whatever you ask for.

```js
import { describeControls, applyControls } from 'creaturejs/rig/controls'
import { playRecipe, withRecipes } from 'creaturejs/rig/recipe'
import { exportGLB } from 'creaturejs/runtime/export'

const rig = describeControls(plan)                 // what this body has, units, safe ranges
applyControls(pose, { 'body.y': '-40%', 'jaw.open': 0.5 })   // a still pose
applyControls(motion, { 'head.aim.yaw': 0.6 })     // added on top of walking, every update
withRecipes(motion).play({ steps: [{ control: 'jaw.open', to: '90%', at: 0.2, ease: 'snap', hold: 0.6 }] })
const { glb } = exportGLB({ clade: 'hexhorn', seed: 7 })   // Uint8Array, node or browser
```

## Space and units

Metres, seconds, radians. **+Y up, +Z forward, +X is the creature's left.** Every value is 0 at rest. Sideways channels on paired parts are mirrored: `foot.fore.L.out` and `foot.fore.R.out` both move the foot away from the midline, so a symmetric pose uses the same number on both sides.

## Addresses

A value is addressed `control.channel`, such as `spine.arch` or `foot.hind.L.lift`. A control with one channel is addressed by its name: `jaw.open`, `lids`, `breath`, `glow`. All of these are the same:

```js
{ 'spine.arch': 0.3 }
{ spine: { arch: 0.3 } }
{ 'spine.arch': '50%' }        // half the safe range, in the sign's direction
```

Unknown addresses are skipped (with `strict: true` they throw, naming the nearest ones). Values outside the safe range are clamped, and the report says which.

## Controls

Which controls a body has depends on its chains. `describeControls(plan)` lists them with units, safe ranges and what a positive value does. The ranges are measured: each channel is pushed until a joint limit is reached or a planted foot can no longer hold its ground.

| Control | Channels | + means | Acts on |
| --- | --- | --- | --- |
| `body` | `x y z` (m), `yaw pitch roll` (rad) | left, up, forward; turn left, front up, left side up | the root bone, turning about the middle of the body. Planted feet stay, so `body.y < 0` is a crouch |
| `spine` | `bend arch twist` (rad) | front curves left; back humps up; shoulders roll left side up | spread over every spine bone, the hips counter-turning by half so the body keeps its line |
| `neck` | `bend lift twist` (rad) | head swings left; head rises; left side up | spread evenly over the neck |
| `head` | `turn nod tilt` (rad) | turn left; chin down; left side up | the head bone alone |
| `head.aim` | `yaw pitch` (rad) | look left; look up | 55% spread over the neck, 45% in the head, as an animal looks |
| `jaw.open` | (rad) | opens | every jaw, each away from the middle of the head, so split jaws open like a flower. 0 is the closed resting mouth |
| `tail` | `curl sway lift` (rad) | tip curls up and over; swings left; rises at the root | curl grows towards the tip, sway along it, lift at the root |
| `foot.<chain>` | `lift forward out` (m), `roll yaw` (rad) | up, forward, away from the midline; heel up (toe up when negative); toe outward | an IK goal measured from where the foot stands |
| `hand.<chain>` | same as feet | wrist flexes up for `roll` | arms that are not standing on the ground |
| `wing.<side>` | `fold` (0..1), `sweep flap twist` (rad) | folded back; tip forward; tip up; leading edge up | flap and sweep at the shoulder, fold zig-zags the outer joints back and forward |
| `tentacle.<n>` | `curl sway` (rad), `reach` (-1..1) | coils towards its upper side; left; straightens (+1) or doubles its resting curl (-1) | curl grows towards the tip |
| `fin`, `crest` | `flare sweep` (rad) | spread away from the body; tips back | every fin, or every frill, hood, sail and crest |
| `ear`, `antenna`, `stalk` | `perk spread` (rad) | tips up; away from the midline | |
| `trunk` | `curl sway lift` (rad) | | |
| `lids` | 0..1 | shut | the pose's blink channel |
| `breath` | -1..1 | breathe in | swells the front of the trunk |
| `glow` | 0..1 | brighter | the pose's glow channel |

Feet are named after their chain without its role: chain `fore.L` gives `foot.fore.L`, chain `leg.hind.R` gives `foot.hind.R`.

### How limbs solve

Feet and hands use an IK made for bodies nobody designed by hand. Every inner joint keeps the bend direction it has in the bind pose, and one factor scales all those bends together until the limb is the right length; joints with a hinge limit bend about their hinge and stop at its ends while the rest keep folding. Then the root of the limb swings the tip on to its goal, and a planted foot keeps its whole orientation (if its ankle limit forbids that, the foot tilts as little as it must and the leg re-solves so the toe stays put). Knees never flip, a zig-zag insect leg stays a zig-zag, and a three-segment stilt folds like a stilt. A planted foot is any foot within about one and a half pad radii of the ground when the control is applied. It holds its world position while the body moves above it. A six-legged body applies a full set of controls in about 0.15 to 0.25 ms.

### Composing with Motion

`applyControls(motion, values)` stores the values on the motion and applies them after every update, on top of locomotion, actions and life, until you replace them (`{}` clears). Feet that the gait has planted stay planted; the legs re-solve under the moved body. `applyControls(pose, values)` works once on whatever the pose holds: a motion result, or the rest pose after `pose.reset()`. It returns `{ clamped, miss, limited, unknown }`: the largest correction a joint limit made (radians), how far a foot ended from its goal (metres), which values were clamped to their range, and which addresses this body lacks.

## Limits

A joint limit turns away from the bind pose in the parent bone's axes. With `axis` it is a hinge from `min` to `max`, plus up to `swing` (default 0.15) off the axis; without it is a cone of `max` about the bone, plus `twist` (default 0.6). The rig and the motion limits layer use the same clamp, so a pose made with controls and one made by locomotion obey the same rules.

## Recipes

An action written as goals over time, never keyframes. Each goal is reached by a spring, so the action stays a handful of numbers you can tune.

```json
{ "name": "roar", "steps": [
  { "control": "body.y", "to": "-30%", "at": 0, "ease": "smooth", "hold": 1.2 },
  { "control": "head.aim.pitch", "to": "60%", "at": 0.1, "ease": "smooth", "hold": 1.1 },
  { "control": "jaw.open", "to": "95%", "at": 0.35, "ease": "snap", "hold": 0.8 },
  { "control": "breath", "to": 1, "at": 0, "time": 0.4, "hold": 0.1 }
] }
```

| Field | Meaning |
| --- | --- |
| `control` | one channel address |
| `to` | goal in the channel's unit, or `'60%'` of its safe range |
| `at` | seconds after the start |
| `ease` | `spring` (damping 0.42, overshoots a little, 0.5 s), `smooth` (critically damped, 0.6 s), `snap` (damping 0.65, 0.14 s) |
| `time` | seconds to arrive, overriding the ease's |
| `bounce` | 0 to 1, overriding the ease's damping (damping = 1 - bounce) |
| `hold` | spring back to rest after arriving and holding this long. Without it the goal stays until a later step on the same channel |

A recipe may also set `duration` and `loop`. Each goal change is a spring step response and they add up, so a recipe can be sampled at any time without running it from the start, and gives the same numbers on every machine (`compileRecipe`, `sampleRecipe`). Steps for controls the body lacks are skipped with a warning, so one recipe serves many bodies. Built in: `call`, `strike`, `alert`, `crouch` (`RECIPES`). The richer built-in actions of the motion system (`call`, `bite`, `strike`, `threat`, `sniff`, `eat`, `sleep`, `die`, ...) still play by name through `motion.play(name)`.

## Bones in an export

- **Names**: role, chain without its role, index from the base: `spine_0`, `neck_2`, `head_0`, `jaw_0`, `leg_fore_L_2`, `tail_7`, `wing_L_1`, `tentacle_3_5`. Unique and safe in Blender, Godot, Unity and three.js. The last joint of each chain is its tip.
- **Root**: a bone called `root` at the ground, under everything. Clips are baked in place unless `rootMotion: true`, which keeps the travel and heading on `root`.
- **Axes** (`boneFrames: 'aligned'`, the default): each bone's +Y runs from its head to its child, and +Z points to the chain's up side, as Blender expects. `'identity'` keeps every bone in the creature's axes, as the library does inside.
- **Node extras**: `{ chain, role, index, limit }` on every bone, so engines can rebuild limits.
- **Sockets**: empty nodes `socket_mouth`, `socket_eyes`, `socket_saddle`, ... under the bone that carries them, their +Z along the socket.

## Export options

`exportGLB(input, opts)` takes a genome (partial is fine), a `Creature`, or `{ plan, mesh }`, and returns `{ glb, json, stats }`. It runs in node, workers and the browser.

| Option | Default | |
| --- | --- | --- |
| `clips` | `['idle', 'walk', 'run', 'call', 'strike']` | also `trot`, any action name the body knows, recipe names or recipe objects. `[]` for none |
| `quality` | `'game'` | `hero`, `game`, `herd`, `far` |
| `boneFrames` | `'aligned'` | or `'identity'` |
| `rig` | `true` | `false` writes a plain mesh with no skin, bones or clips |
| `rootMotion` | `false` | keep travel on the root bone |
| `controls` | `{}` | control values added to every clip, and baked as a one-frame `pose` clip |
| `fps` | `30` | |

Strides are recorded from where the gait clock wraps for exactly one cycle, with the small seam that springs leave spread over the cycle, so they loop. Idle crossfades its end into its start. Actions run until the animal has recovered.

The mesh has up to four primitives (`creature.body`, `creature.hard`, `creature.clear`, `creature.eye`) sharing one vertex buffer: positions, normals, `TEXCOORD_0`, vertex colours in `COLOR_0` (linear), and `_SURFACE` (roughness, glow, detail strength, pattern mask) for custom shaders. Materials are metallic-roughness with clearcoat on hard parts and eyes. Blender connects the vertex colours to the base colour on import. The genome is in `scenes[0].extras.creaturejs`, so `load` can reopen the creature from the file.

`exportRig(input)` gives the same skeleton as JSON: bones with parent, head, tail, axes, chain, role and limit; sockets; feet; and the controls. `readGLB(bytes)` reads a GLB back for checks.

The command line and the MCP server wrap all of this: see [AGENTS.md](AGENTS.md).
