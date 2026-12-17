# Credits

CreatureJS learned from these projects. Where code was adapted, the file says so at the top and the licence is noted here.

| Project | Licence | Used for |
| --- | --- | --- |
| [animaJS](https://github.com/maxliebscher/animaJS) by maxliebscher | MIT | Ideas: ground stations, seekable procedural gaits |
| [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) by SamG-Coder | MIT | Ideas: recipes, limits, tags, Studio |
| [threejs-procedural-animals](https://github.com/majidmanzarpour/threejs-procedural-animals) by Majid Manzarpour | MIT | Ideas: sculpting guidance, per-vertex pattern fields, eyes. Code adapted: the iris model seen through a refracting cornea in src/materials/glsl.js and src/materials/tsl.js |
| [creature-machine](https://github.com/boona13/creature-machine) by Ibrahim Boona | MIT | Ideas: packed surface growths |
| [procedural-3D](https://github.com/Momeo/procedural-3D) by Momeo | MIT | Ideas: hit volumes, batching |
| [threejs-procedural-spider](https://github.com/majidmanzarpour/threejs-procedural-spider) by Majid Manzarpour | MIT | Ideas: reactive steps with neighbour locks, support plane from planted feet, knee swivel search, waist that conforms |
| [FLOOF](https://github.com/SamG-Coder/FLOOF-CUDA) by SamG-Coder | MIT | Strand fur in a browser. Code adapted: parts of the fur shading in src/fur/shade.js |
| three.js WebGPU skill pack (threejs-complete-set-of-skill) | ISC | Ideas: planted limbs held relative to their support |
| [three.js](https://github.com/mrdoob/three.js) | MIT | Peer dependency |

Published work: Chris Hecker and others on animating unknown bodies in Spore; Raistrick and others, *Infinite Photorealistic Worlds using Procedural Generation*; McMahon on elastic similarity; Biewener on posture and size; Alexander on dynamic similarity; Hirt and others on the hump of top speed with body mass; Kuo on the costs of walking; Cruse on the coordination of insect legs.

## Licence notices for adapted code

Parts of `src/materials/glsl.js` and `src/materials/tsl.js`: Copyright (c) 2026 Majid Manzarpour and procedural-animals contributors. Parts of `src/fur/shade.js`: Copyright (c) 2026 SamG-Coder and CUDA WebShader contributors. Both are used under the MIT License:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
