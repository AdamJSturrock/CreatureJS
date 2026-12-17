# Studio

The Studio is the creature editor in the browser. It opens on a wild animal nobody designed, walking on a patch of its home ground. One button grows a new one, every time, for ever. Every animal can be edited part by part, bred, resized, moved to another planet and taken home as a link, code, JSON, a GLB or a picture.

## Open it

It is a static page with no build step. Serve the repository folder over HTTP (module workers and import maps do not work from `file://`), then open the address in Chrome, Edge, Safari or Firefox.

```sh
cd xenofauna
python3 -m http.server 8080
# or: npx http-server -p 8080
```

Then open <http://localhost:8080/>.

On GitHub Pages the same page works at `https://<user>.github.io/xenofauna/`: every path in it is relative.

The renderer is three.js `WebGPURenderer`, with its WebGL 2 backend when WebGPU is missing. Add `?webgl` to the address to force WebGL 2. Without either, the page says what the browser needs.

## Use it

| | |
| --- | --- |
| **New animal** (Space) | A fresh seed through `src/wild`: an animal invented, judged and grown in a worker. It hatches from a bud as a young animal and grows into the adult. |
| Undo, redo (Ctrl Z, Shift Ctrl Z) | Back through everything: new animals, edits, sizes, breeding. |
| Drag, wheel, pinch | Orbit and zoom. The camera follows the animal; left alone it drifts slowly round. |
| The address | Always holds the whole genome. Copy it to share the animal. |
| **Edit** | Every part with its job (leg, arm, wing, flipper, tentacle). Longer, thicker, more bent, another job, move a pair, remove, roll this part, add limbs, segments and ornaments. **Keep** a part, then press Space: a new animal grows round it. |
| **Skin** | Colour scheme, markings, covering, hue. |
| **Motion** | Pace from standing to running, actions (call, strike, sleep and others), temper from calm to fierce, voice. Its voice plays on the first click. |
| **Size** | One control from 3 cm to 100 m. A coin, a person, a bus or a tower stands beside it, and the body changes with size: thicker legs, smaller eyes, slower steps. Age from newborn to old. |
| **Breed** | A mate and six living children. Click a child to carry the line on; the family line runs along the bottom. |
| **Planet** | Move the animal to another home (forest, desert, tundra, reef and more): its body and colours adapt. Choose or tune a world (gravity, air, light, star, warmth, water); its species walk past at true scale. Click one to study it, or bring yours to that world. |
| **Take home** | Link, code, JSON, GLB with walk, run, call and strike clips, picture, field-guide card. |
| **Inside** | Skeleton, foot targets, limited joints, weights, wireframe, occlusion, curvature, thickness and pattern fields, detail levels and timings. |

## How it is built

`index.html` loads `studio/main.js` with an import map pinned to three 0.187.0 on jsDelivr. Nothing in the Studio grows or meshes a body on the main thread:

- `studio/worker.js` runs the jobs: `invent` (a wild design for a seed, or a roll round kept parts), `build` (grow, mesh and paint with the runtime's own `buildGeometry`), `thumb` (a small software-rendered picture), `probe`, `voice`, `breed`, `planet` and `glb`. Each job has a lane; when jobs of one lane queue up, only the newest runs, so a fast drag never waits on bodies nobody will see.
- Workers do not see the page's import map, so `studio/remap.js` loads the runtime's module graph in the worker with `three` rewritten to the page's URL. Studio bodies are therefore exactly what `createCreature` makes; `test/studio.test.mjs` fails if they drift.
- `studio/live.js` turns a finished build into a `Creature` on the main thread and carries the walk across rebuilds.
- `studio/stage.js` holds the renderer, light (a soft key that follows the animal as a pool of light, sky fill, strong rim, contact shadow, AgX tone mapping), ground, props from `studio/props.js`, air, water and the camera.

## The seam with the on-body editor

Direct manipulation on the animal (hover, pull a joint, pinch to thicken, drag along the spine) lives in `studio/pick.js`, `studio/handles.js` and `src/editor`. The Studio loads them after the first frame and talks to them through this contract.

**The Studio calls**

| Call | When |
| --- | --- |
| `new Picker(app)` from `studio/pick.js` | once, after the first frame; stored as `app.pick` |
| `new Handles(app)` from `studio/handles.js` | once; stored as `app.handles` |
| `app.handles.grab(event)` → `true` to take the drag | pointer down on the stage |
| `app.handles.drag(event)`, `app.handles.release(event)` | while that drag lasts |
| `app.pick.hover(app.pointer)` | at most once a frame while the pointer moves |
| `app.pick.click()` | a click that did not move |
| `app.pick.select(null)` | Escape |

Orbit happens only when `grab` returns false and the pointer moves more than 5 pixels.

**The editor may use**

| | |
| --- | --- |
| `app.creature`, `app.genome`, `app.plan` | the animal on stage (a `Creature`), its genome (`genome.skin.design` for wild animals) and plan |
| `app.stage.scene`, `app.stage.camera`, `app.stage.renderer` | three.js objects |
| `app.builder.send({ type, ... })` | a worker job, returns a promise |
| `app.on(type, fn)` | `'creature'` (a new body is on stage), `'genome'` ({ genome, reason }), `'frame'` (dt), `'select'` (part key or null) |
| `show(genome, { reason })` from `studio/main.js` | grow and put on stage. `reason: 'drag'` builds at herd quality in the drag lane, `'edit'` at full quality |
| `commit(genome, label)` | add an undo step |
| `flash(text)` | a short message under the stage |
| `edit(app, cmd)` from `studio/panels/edit.js` | run an `src/editor` command on the animal: commit, rebuild and say what changed |
| `app.wish()` | optional, set by the editor: traits to keep when Space invents a new animal. Kept parts in `design.keep` are honoured already |

`geometry.userData.info` and `geometry.userData.part` on `app.creature.mesh` hold each vertex's nearest chains and part, aligned with the geometry, for picking.

## Shape it by hand

Open the Studio as above, then click any part of the animal. The part lights up together with its mirror (both hind legs, both horns), the animal stops walking so it stays under your hand, and beads appear on the part. Pull a bead. The first few pixels of the drag choose what it does, and a tip beside the pointer says what is happening.

| Bead | Pull | What changes |
| --- | --- | --- |
| A foot | down; up on a hind foot | Longer or shorter legs. All the legs change together, so the back stays level |
| A front or middle foot | up | The foot holds the ground, then lets go: the pair lift off, become hands, and the animal walks on the rest |
| The foot of a middle pair | along the body | Slides the pair. It stops short of its neighbours so the legs never cross |
| A knee | forward or back | Bends the legs. The body drops as they fold |
| A knee or a hand | across | Thicker or slimmer |
| A hand or a wing tip | out | A longer reach |
| A hand | down to the floor, then a little further | It plants: the arms become legs and the gait changes |
| The end of the neck | along; up or down | A longer neck; a curve |
| The snout | along; across | A longer or a broader head |
| The tail tip | along; up or down | A longer tail; it lifts or drops |
| The rump | along the spine | One segment more or less for each step |
| The back | up or down; forward | A deeper or slimmer body; an arched back |
| Horns | up; across; forward | Bigger horns; a twist; a curve |
| Two fingers on a selected part | pinch | Thicker or slimmer |

The bar above **New animal** names the part and holds:

- its **job**: leg, arm, wing, flipper or tentacle. A job comes from how the limb is used, and choosing one changes the limb to match: arms end in clawed hands, a leg plants a foot, and wings make the animal a flier (skin wings on long fingers, or two pairs of veined wings on a shelled body).
- **keep**: press Space and a new animal grows round the kept parts. Roll, keep what you love, roll again.
- **roll**: a new one of just this part, in this animal's style.
- **free body**, on animals grown whole by one module (a charger, a sprawler, an arthropod): the body grows from its parts instead, so every part can be pulled. Edits that need it do this by themselves and say so.

The shelf on the left holds parts for the selected place, each pictured on this animal in its own colours. Click one to add it, or drag it on to the animal: horns, crests and heads root on the head, tails at the rump, and a pair of limbs where it lands along the trunk.

Every edit either shows on the animal or says in one line why not and what would. Some bodies dress themselves (an arthropod grows its own horns, spines and glow), and every body has room for about sixty added shapes: when a new ornament does not fit, the Studio takes off the heaviest dressing (a mane, a hide, drapes) to make room, and says so.

Every change is a command from `src/editor` (the list is `COMMANDS` in `src/editor/ops.js`), so it can be undone, replayed, stored, or sent by a program. In the browser console, `studio.editor.run({ op: 'setJob', part: 'fore', job: 'arm' })` does what lifting the front feet does. Each command keeps the animal able to live and says what it adjusted, such as moving the hips under the weight of an animal that now stands on two legs.

`app.editor` is the on-body editor: `app.editor.design` is the design on stage and `app.editor.run(cmd)` runs a command on it (commit, rebuild, message), as `edit(app, cmd)` does for the Edit panel.

## Check it

```sh
node --test test/studio.test.mjs
node studio/check.mjs --soft --steps load,evolve,edit,tabs --out /tmp/studio
```

`studio/check.mjs` drives the page in headless Chrome: it loads, presses keys, clicks, drags and takes screenshots. `--soft` renders on the CPU in a small window; without it, it uses the GPU.

## Wings for the "Pair of wings" button (for the handles agent)

`addLimbs` with `job: 'wing'` (src/editor/ops.js) should also put a wing module in `design.modules`, `{ slot: 'limb', id, params }`, with the id of the best fitting of `WING_MODULES` (src/wild/modules/wingkit.js: bird, bat, pterosaur, insect, moth) and `rollParams` for its params. The module grows real wings at the shoulders of any body, with the bones the flight layer folds, and the body's grower should then leave out the kit's stick wings (`hasWingModule(design)`). Then the button and hand edits both give true wings with no Studio change.


## A "Strangeness" slider (for the handles agent)

The skin reads a dial `strange` from 0 (could live on Earth) through 0.5 (the default: alien but believable) to 1 (impossible materials). Please add a slider called "Strangeness" in the creature panel, 0 to 1 in steps of 0.05, default 0.5, that writes `genome.strange` (and passes it as `wish.strange` when it asks `wild(seed, wish)` for a new animal), then repaints. Repainting is enough: `paint()` reads `skin.strange`, then `genome.strange`, then the design's. Higher values make strange materials (glass, opal, iron, porcelain, obsidian, living light) and display palettes likelier. See docs/SURFACE.md, "Strangeness".
