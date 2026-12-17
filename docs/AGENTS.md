# CreatureJS for AI agents and artists

Grow a creature, look at it, change it, pose it, animate it and export a rigged file, each in one step, from an MCP client or the command line. Both keep creatures as small JSON files in a workspace folder, with undo.

## Connect

The server is `tools/mcp.mjs`: stdio, no dependencies beyond the library itself. Use absolute paths.

**Claude Code**

```sh
claude mcp add creaturejs -- node /path/to/CreatureJS/tools/mcp.mjs --workspace /path/to/creatures
```

Or check it into a project as `.mcp.json`:

```json
{ "mcpServers": { "creaturejs": { "command": "node", "args": ["/path/to/CreatureJS/tools/mcp.mjs", "--workspace", "/path/to/creatures"] } } }
```

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.creaturejs]
command = "node"
args = ["/path/to/CreatureJS/tools/mcp.mjs", "--workspace", "/path/to/creatures"]
```

**Claude Desktop, Cursor and other MCP clients** take the same `command` and `args` in their `mcpServers` settings.

**No MCP?** Every tool has a command-line twin that prints JSON: `node tools/creature.mjs help`. Pictures are written to files; open them with whatever reads images.

The workspace defaults to `$CREATURE_WORKSPACE`, then `./creature-workspace`.

## Tools

| Tool | What it does |
| --- | --- |
| `list_clades` | Families you can grow, with size ranges and archetypes. Start here |
| `describe_genes` | A clade's genes: id, real range, typical value |
| `create_creature` | Grow and save one. `look: true` returns its picture too |
| `tweak_creature` | Edit genes and fields, undoable. `look: true` returns the result |
| `undo` | Step back (or `redo: true` forward) through edits and poses |
| `look` | Contact sheet PNG: side, quarter, front, head close-up, ... |
| `filmstrip` | Frames of it walking, running or acting, in one PNG |
| `describe_controls` | Its control rig: addresses, units, safe ranges, what + means |
| `pose` | Hold a pose made of control values. `look: true` to see it |
| `play_recipe` | Try a custom action written as goals over time; returns a filmstrip |
| `breed` | Child of two saved creatures |
| `create_biosphere` | A family of creatures from one planet |
| `export_glb` | Rigged GLB for Blender, Godot, Unity, three.js; or `rig_json` |
| `save`, `load` | Copy to or from a genome file, or reopen an exported GLB |
| `list_creatures` | What is in the workspace |

## The loop

An agent needs a tight loop: one call to edit, one to look. Better still, one call that does both: `tweak_creature` and `pose` take `look: true` and return the picture with the result.

1. `create_creature` with a clade and a seed. Try three or four seeds before touching a gene: the seed picks the individual, and some are simply better animals.
2. `look`. Judge it (below). Name the single worst thing.
3. `tweak_creature` one or two genes by about 0.1 of their setting, with `look: true`. Settings run 0 to 1 with 0.5 typical, so 0.1 is clear but modest. Big jumps make it hard to tell which change did what.
4. Repeat. `undo` anything that made it worse.
5. Pose and animate with controls, never raw joints: `describe_controls`, then `pose` or `play_recipe`. Write values as percentages of the safe range (`"60%"`) and they fit any body size.
6. `export_glb`.

Edits: `"legs.length+0.1"` nudges a setting, `"legs.length=0.8"` sets it, `"legs.length:=1.2"` sets the real value, `"size=3.5"`, `"age=0.2"`, `"seed=9"`, `"archetype=ironcrest"`. A misspelt gene fails with the list of real ones.

## A worked example

A session with a two-legged hunter, as a client sends it (results shortened).

```
create_creature { "name": "blade", "clade": "sicklecrest", "seed": 4 }
  -> fenstalker, 2.3 m. neck.length 1.28 (setting 1), legs.length 1.117 (0.793), tail.length 1.047 (0.593) ...
look { "name": "blade" }
  -> a long-necked biped standing very tall on straight legs. The neck is at the top of its range and the
     tail reads short against it: the silhouette tips forward.
tweak_creature { "name": "blade", "edits": ["neck.length-0.15", "legs.length-0.1", "tail.length+0.15"], "look": true }
  -> neck 1.28 -> 1.196, legs 1.117 -> 1.077, tail 1.047 -> 1.122. Better balanced over the hips.
describe_controls { "name": "blade" }
  -> body.y [-0.455 to 0.125 m], spine.arch [-0.38 to 0.38 rad], tail.lift [-0.21 to 0.21 rad],
     foot.L.forward [-0.504 to 0.504 m], hand.L.lift [-0.127 to 0.133 m], ...
pose { "name": "blade", "look": true, "values": {
  "body.y": "-60%", "spine.arch": "40%", "neck.lift": "-35%", "head.aim.pitch": "-30%",
  "tail.lift": "60%", "hand.L.lift": "80%", "hand.R.lift": "80%",
  "foot.L.forward": "40%", "foot.L.roll": "60%" } }
  -> clamped 0, footMiss 0.005 m. A stalk: hips down, back humped, the left foot stepping forward on to
     its toes, the right foot planted where it stood. The head droops nose-down too far: it reads tired.
pose { "name": "blade", "values": { "head.aim.pitch": "10%" }, "look": true }
  -> merged into the stored pose (clamped 0.041: a neck joint touched its limit). The head lifts and the
     snout points ahead instead of at the feet; the stalk now reads as intent.
play_recipe { "name": "blade", "recipe": { "name": "lunge", "steps": [
  { "control": "body.z", "to": "-40%", "at": 0, "ease": "smooth", "time": 0.4, "hold": 0.1 },
  { "control": "body.z", "to": "80%", "at": 0.5, "ease": "snap", "hold": 0.2 },
  { "control": "jaw.open", "to": "100%", "at": 0.45, "ease": "snap", "hold": 0.15 } ] } }
  -> an 8-frame filmstrip: draws back, then snaps forward with the jaw open
export_glb { "name": "blade" }
  -> blade.glb: about 35k triangles, 72 bones, 6 sockets, clips idle, walk, run, call, strike and pose
```

## What makes a creature look good

Judge every picture the way a senior creature artist would. The full list is in [CONTRACTS.md](CONTRACTS.md#art-rules-a-reviewer-answers-pass-or-fail-on-every-sheet) and the numbers in [ART.md](ART.md). The ones that matter most when tuning:

- **Silhouette first.** Look at `mode: "silhouette"`. Head, limbs and the family's signature should read at once, with clear space under the belly and chin. If the black shape is a blob, no colour will save it.
- **Calm, rhythm, accent.** About 70% of the body plain, 25% one repeated rhythm (stripes, plates, spines), 5% a single accent. One focal point, usually the head. More ornament is rarely better.
- **No sausages.** Neck, trunk, limbs and tail should taper and swell, breaking at bony landmarks: shoulder, hip, knee, knuckle. Uniform tubes look like toys.
- **A living face.** Eyes sit in shadowed sockets under a brow, with lids and a highlight. Big round staring eyes read as goofy unless the animal is tiny.
- **Weight and scale.** Big animals have heavy limbs, small eyes and slow, deep folds; small ones have big eyes and crisp joints. A large creature that looks like a scaled-up small one is wrong.
- **Feet on the ground, knees the right way.** Check a `filmstrip` of `walk` from the side: planted feet must not slide or sink.
- **Gesture.** Spines are curves with counter-curves. A pose with the back humped and the head low and level reads as intent; everything straight reads as a mannequin.

Posing tips: change two or three controls at a time and look. Push the main line of action (spine, neck, tail) first, then the head, then hands and feet. Asymmetry (one foot forward, the head turned a little) brings a pose to life. A `pose` report with `limited` or a large `clamped` means a value hit its range or a joint limit; ease it back.

## Files

A creature file is `{ name, genome, controls, history, redo }`. The genome is the whole creature: `{ clade, seed, size, age, sex, genes: { id: 0..1 } }` plus a few fields. Share the genome and anyone gets the same animal. `save` writes a genome file; `load` reads one back, or reopens a GLB from `export_glb`, which carries its genome inside.

For the rig, controls, recipes and export format see [RIG.md](RIG.md).
