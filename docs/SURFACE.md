# Surface contract

How skin gets relief, pattern and gloss per pixel. The mesher writes the coordinates, the skin module supplies maps and masks, and every renderer (TSL, GLSL, the CPU preview and GLB export) reads the same thing.

## Body charts

Every flesh and sweep vertex carries two sets of coordinates, one for each of its two nearest chains, in the channel `chart` = `[uA, vA, uB, vB]`, and the share of B in `info[2]`.

- `u` is the angle round the chain in turns, times a whole number `K` for that chain. `v` is the distance along the chain divided by the local circumference, summed from the base, times the same `K`. Cells are therefore square everywhere and shrink towards tips, as real scales and spots do.
- `K = max(1, round(circumference at the thickest point / reference))`, with `reference = 0.14 * plan.bodyLength` (largest extent of the trunk). So one unit of chart is about the same patch of skin on every chain.
- Within a triangle the pair (A, B) never changes and `u` never wraps. The mesher duplicates vertices along chain borders and along the belly seam (theta = pi) to guarantee that. Positions, normals and weights of duplicates are identical, so nothing cracks.
- `u` runs to the creature's left, `v` towards the chain's tip. On the trunk a map's "down" is set to point at the tail with `flow` = +1 or -1 in `chartFlow` (per vertex, constant per chain).

A renderer samples a map at A and at B and blends by the share. No projection, no seams, no smearing on slanted skin. The normal is perturbed with the derivative frame of each chart.

## Maps

`src/skin/textures.js` makes tileable 512 px maps once and caches them. Two RGBA8 maps per relief: `normal` = tangent x, tangent y, height, cavity (1 on open skin); `extra` = roughness offset, colour offset (value), island id, translucency; both offsets are centred on 128 and average to zero. Reliefs: `pebble`, `shingle` (overlapping scales), `scute` (wide belly plates), `cracked` (elephant hide: cracks grown in the valleys of a bump field), `plate` (folded head plates), `wart`, `pore`, `fold` (long soft wrinkles running round the chain), `pleat` (grooves running along it), `chitin`, `facet`, `grain` (fur), `barb` (feather), `growth` (horn rings and fibres), `bark`, `osteoderm` (crocodile back), `denticle` (shark), `quill` (ostrich knobs), `blubber`, `crackle` (glaze, ice, obsidian), `polyp` (coral and moss). `FEATURES[name]` is the number of features across one tile.

`skin.reliefs` on the paint result lists up to three layers: `{ map, repeat (whole number), depth, mask: 0 | 1 | 2 }`. The vertex channel `relief` = `[mask0, mask1, mask2, wet]` fades each layer: folds at joints and necks, scutes on the belly, shingles on the back, fine pores on the face.

## Coverings

A covering is data (`src/skin/coverings.js`): roughness, sheen, clearcoat, iridescence, translucency, wetness, up to three reliefs, and a `family`, the material program that draws it. There is one program per family, shared by every animal; everything that differs between animals is a uniform or a vertex attribute, never a new shader.

| Family | Coverings |
| --- | --- |
| `skin` | hide, scale, plate, slick, stone; leathers: elephant, rhino, crocodile, ostrich, shark, toad, snake, blubber, salamander; moss, coral, velvet, living light, paper |
| `shell` | chitin, pangolin, opal, ceramic, porcelain (gold in its cracks), obsidian (glowing cracks), oil film |
| `glass` | gel, glass, crystal, ice, amber: `transmission`, `ior` |
| `metal` | iron (as a real deep-sea snail grows), chrome: `metalness` |
| `fur`, `feather` | drawn by `src/fur` as strands and vanes over a skin of the `skin` family |

Every non-natural covering has a reason in the animal's world (`why`) and a strangeness from 0 (Earth) to 1 (impossible). Strange materials may bring body colours (`palette`) and a marking of their own (`pattern`).

### Several coverings on one animal

Real animals wear two to four coverings by use. `layoutFor(life, { strange, seed })` gives a main covering, refined into a leather by the animal's life (a big hide is elephant or rhino, a sea scale is shark, a serpent's is snake), and up to three zone coverings:

| Zone | Where | Typical |
| --- | --- | --- |
| `back` | armour above the flanks | crocodile osteoderms or pangolin scales on a hide |
| `belly` | soft below | slick skin under a shell |
| `legs` | lower legs | scales under feathers, bare hide under fur |
| `face` | muzzle, hands and feet | bare skin on furred and feathered animals |
| `mane` | top of neck and shoulders | fur on a scaled or hairless body |

Borders between coverings are clean lines with a small ragged break-up, not blends. Paint gives the main covering relief layer 0 and each zone covering the next free layer, so the `relief` channel's masks follow the zones.

### Channels for mixed coverings

- `finish` = `[metalness, clearcoat, sheen, transmission]` per vertex: the zone-weighted finish, so one program per family can draw iron armour on a hide body from attributes.
- `coat` = `[hair, length]` per vertex: where hair or feathers grow (0 on bare faces, scaled legs and armour) and a length multiplier (a mane is longer). `src/fur` reads it with the vertex colour.
- `surface.x` roughness is already zone-weighted.
- `material.family`, `material.families`, `metalness`, `transmission`, `ior`, `emissive`, `velvet` and `glowMode` describe the main covering for the program and its uniforms.

## Colour by purpose

`livingPalette(life)` makes every colour role by rule from home, covering, blood, diet, defence and size. Each animal has a purpose:

- `hide`: earthy, low chroma, ragged countershading, marks quiet and darker than the flank.
- `warn`: black with one loud colour, or loud with black marks.
- `show`: two or three colours from real displays (kingfisher, mandarin fish, bird of paradise, peacock spider, nudibranch, sunbird) and, with more strangeness, pearl, light-drinking black with one burning colour, free split complements. Display marks are bold. Big animals show off in their marks, not their whole body.
- `mimic`: a softer copy of a warning.
- `glow`: a dark body whose marks are light organs.

At the default strangeness about a third of animals wear something other than camouflage. No body is darker than L 0.17, so black still shows form.

## Strangeness

`strange` runs from 0 (could live on Earth) through 0.5 (the default: alien but believable) to 1 (impossible materials). It is read from `skin.strange`, then `genome.strange`, then the wild design. It raises the odds of strange materials, of display palettes, and how far display hues may stray from real animals. The Studio shows it as a slider called "Strangeness".

## Looking at coverings

`node tools/coverings.mjs [--only a,b] [--quality hero]` draws every covering on one plain body at ten body lengths, two body lengths and a hand's width, twelve to a sheet.

## Pattern

`pattern` stays a smooth signed value per vertex that says where the marking wants to be. The renderer adds a tileable break-up map in chart space (`skin.patternMap`, `repeat`, `amount`, `softness`) before it finds the edge, so edges are organic and fine at every mesh density.

## Colour

Final colour = vertex colour, then pattern, then `extra.value` and cavity from each relief, then wetness. Roughness = vertex roughness + relief offsets, filtered: as detail shrinks below a pixel its normal fades and its roughness rises.

## GLB

`uv` = chart A, with the first relief as a normal and roughness texture, and the rest resolved into vertex colour.
