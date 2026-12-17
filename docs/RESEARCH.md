# Research notes

What biology and graphics research says about making believable animals, and the rule each finding becomes here.

## Biology

| Finding | Source | Rule |
| --- | --- | --- |
| Horns, teeth, claws, beaks, thorns and shells follow a power cone: radius grows as a power of the distance from the tip. Wound along a spiral it gives rams' horns | [Evans and others, BMC Biology 2021](https://doi.org/10.1186/s12915-021-00990-w) | One generator for every pointed part: `r = a * d^b` plus spiral and twist. `b` near 1 is a straight spike, below 1 a blunt tooth |
| The cracks in elephant hide form in the valleys of tiny bumps, because the thickening outer skin bends there. Shrinking models give the wrong pattern | [Martins and others, Nature Communications 2018](https://www.nature.com/articles/s41467-018-06257-3) | `cracked` relief starts from a bump field and cracks along its valleys, never from plain Voronoi cells |
| Crocodile head scales are not laid out like body scales. Growing skin folds under compression into irregular polygons | [Santos-Duran and others, Nature 2025](https://doi.org/10.1038/s41586-024-08268-1) | Reptile heads get irregular folded plates; bodies get regular rows. They blend at the neck |
| Vertical slit pupils belong mostly to ambush predators whose shoulders are below 42 cm. Grazing prey have horizontal pupils and eyes at the side | [Banks and others, Science Advances 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4643806) | Pupil and eye angle follow niche and shoulder height: big hunters get round pupils, small ambushers slits, grazers bars |
| Front and hind limbs are built by shared genes and vary together. Flight and two-legged walking loosen the link | [review](https://pmc.ncbi.nlm.nih.gov/articles/PMC2840520), [primate limbs](https://pmc.ncbi.nlm.nih.gov/articles/PMC5217179) | One shared limb gene set for all legs plus a small difference per pair. The difference may be large only for fliers, climbers and bipeds |
| Mammal forelimbs vary unevenly from shoulder to hand | [eLife 2023](https://elifesciences.org/articles/81492) | Upper limb segments stay conservative. Hands and feet carry the variety |
| A spotted body can have a striped tail. A striped body with a spotted tail is not expected | [Murray](https://www.math.ttu.edu/~anpeace/files/Math5354Papers/murray_SciAm.pdf) | Patterns turn from spots to bands as a part narrows, never the other way |
| Top speed rises with size, peaks, then falls, on land, in water and in air | [Hirt and others, Nature Ecology & Evolution 2017](https://www.nature.com/articles/s41559-017-0241-4) | `motion.gears` come from a hump, so a colossal animal is never the fastest |
| A body's shape and its best gait can be solved together, and style carries over to animals never filmed | [Wampler and Popovic 2009](https://grail.cs.washington.edu/projects/animal-morphology/s2009/), [2014](https://grail.cs.washington.edu/projects/inverse_locomotion) | Tune each gait by a small search for least effort on that body, once, when the species is made |

## Parameters people can use

Rune Skovbo Johansen's [three years on procedural animals](https://blog.runevision.com/2025/01/procedural-creature-progress-2021-2024.html) reach the same conclusions from the other side:

- Statistical axes (PCA, as in [SMAL](https://arxiv.org/abs/1611.07700)) make poor sliders, because each one changes everything. Parameters must mean something to a person: tallness, bulk, how pointed the ears are.
- Ranges should be relative, so no value can break the animal: tail thickness runs from a cow's to as thick as the trunk.
- A joint sits where anatomy puts it, not in the middle of the flesh. Knees lie near the front of the leg.
- Letting an optimiser adjust the parameters until the outline matches a reference works.

## Fur

Shell fur (stacked copies of the skin with holes) is cheap and fine for plush toys. Seen edge on it breaks into layers, and it spends most of its time drawing pixels it then throws away. Film and current games draw strands.

| Work | What it shows |
| --- | --- |
| [FLOOF](https://github.com/SamG-Coder/FLOOF-CUDA) (MIT) | 28,800 to 336,000 real strands on a moving animal in a browser, with WebGPU |
| [Real-time hair rendering with hair meshes](https://www.cemyuksel.com/research/hairmesh_rendering), SIGGRAPH 2024 | Store a coarse cage and styling rules, grow strands on the GPU while drawing. A groom takes 13 to 21 KB |
| [Deferred software rasterization for hair](https://arxiv.org/abs/2607.04230), 2026 | Remove strands at random by size on screen, with a random offset per clump so nothing pops; fewer points per strand too. About four times faster than mesh shaders |
| [Real-time level-of-detail strands](https://sites.cs.ucsb.edu/~lingqi/publications/paper_egsr25_hairlod.pdf), EGSR 2025 | Replace a clump with one thick strand, but shade it as a clump. Plain thick strands look bold and dry |
| [Stochastic simplification](https://graphics.pixar.com/library/StochasticSimplification), Pixar 2007 | Keep the covered area constant: half the strands, twice the width |
| [Fur reflectance](https://cseweb.ucsd.edu/~ravir/lingqi_fur2.pdf), 2017 | Animal fur has a scattering core (medulla). Human hair shading makes fur look wet and plastic |
| [Software-rasterised hair in WebGPU](https://scthe-github-io.vercel.app/blog/hair-software-rasterize) | Working browser code for the raster step |

Our coats already have what a hair mesh provides: the body charts give direction, and the field gives roots, length and occlusion. So a coat is a few numbers, not a file.

## Other creature makers

| Tool | Bodies | Surface | Motion | Lesson |
| --- | --- | --- | --- | --- |
| [Pudgy Pals](https://github.com/nmagarino/Pudgy-Pals-Procedural-Creature-Generator) | Spline of metaballs, random limbs, raymarched | Two blended textures | Still | A charming early browser generator. A grammar on top of chance makes results more consistent |
| Spore | Any body a player builds | Painted | Retargeted to any body | Motion that reads roles, not species |
| No Man's Sky | Artist parts, picked by seed | Artist made | Shared per skeleton | Strong parts make strong animals. Growing the parts adds variety |
| threejs-procedural-animals | 24 real species, hand-written | Shell fur, feathers, scales | IK gaits and actions | Closest relative in three.js. Each species is hundreds of lines of hand-tuned code |
| FLOOF | One wolf-like animal | Best fur in a browser | Simple | Strands are affordable |
| creature-machine | Sessile forms | Beautiful | Sway only | Packed growths and light through flesh |
| MetaHuman | Humans only | Scanned | Excellent | It blends inside a library of real examples, so nothing it makes is impossible |
