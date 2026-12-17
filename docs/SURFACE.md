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

`src/skin/textures.js` makes tileable 512 px maps once and caches them. Two RGBA8 maps per relief: `normal` = tangent x, tangent y, height, cavity; `extra` = roughness offset, colour offset (value), island id, translucency. Reliefs: `pebble`, `shingle` (overlapping scales), `scute` (wide belly plates), `cracked` (elephant hide: bevelled islands with deep fissures), `wart`, `pore`, `fold` (long soft wrinkles running round the chain), `pleat` (grooves running along it), `chitin`, `facet`, `grain` (fur), `barb` (feather), `growth` (horn rings and fibres), `bark`.

`skin.reliefs` on the paint result lists up to three layers: `{ map, repeat (whole number), depth, mask: 0 | 1 | 2 }`. The vertex channel `relief` = `[mask0, mask1, mask2, wet]` fades each layer: folds at joints and necks, scutes on the belly, shingles on the back, fine pores on the face.

## Pattern

`pattern` stays a smooth signed value per vertex that says where the marking wants to be. The renderer adds a tileable break-up map in chart space (`skin.patternMap`, `repeat`, `amount`, `softness`) before it finds the edge, so edges are organic and fine at every mesh density.

## Colour

Final colour = vertex colour, then pattern, then `extra.value` and cavity from each relief, then wetness. Roughness = vertex roughness + relief offsets, filtered: as detail shrinks below a pixel its normal fades and its roughness rises.

## GLB

`uv` = chart A, with the first relief as a normal and roughness texture, and the rest resolved into vertex colour.
