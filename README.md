<h1 align="center">CreatureJS</h1>
<p align="center">Alien animals nobody has designed, for <strong>three.js</strong></p>

<p align="center">
  <a href="https://adamjsturrock.github.io/CreatureJS/"><strong>Open the Studio</strong></a> &nbsp;·&nbsp;
  <a href="https://adamjsturrock.github.io/CreatureJS/examples/wild.html"><strong>Watch them move</strong></a> &nbsp;·&nbsp;
  <a href="docs/STUDIO.md">Guide</a> &nbsp;·&nbsp;
  <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="https://adamjsturrock.github.io/CreatureJS/"><img src="docs/media/trundler.jpg" width="49%" alt="A six-legged beetle-like animal with a ridged shell in a desert"></a>
  <a href="https://adamjsturrock.github.io/CreatureJS/"><img src="docs/media/drifter.jpg" width="49%" alt="A translucent floating bell with long trailing arms in the clouds"></a>
</p>

A seed goes in and an animal comes out: body, skeleton, skin, eyes, voice, name, and a way of moving that is worked out from the body itself. It first decides how the animal lives, and the shape follows from that. There are no models, textures or animation clips to download.

> **Early version.** It grows every kind of body, but plenty of animals still come out odd: faces, hands and feet are the weakest parts. The API will change until 0.1.

## Play with it

In the [Studio](https://adamjsturrock.github.io/CreatureJS/), press **Space** for a new animal. Open **Edit** to lengthen a limb or give it another job. Turn the front legs into arms and the animal stands up and walks on two. Breed it, change its size from 3 cm to 100 m, or send it to another planet.

<p align="center"><img src="docs/media/edit.jpg" width="60%" alt="The Studio with the edit panel open beside a horned two-legged animal"></p>

[Nine animals on the move](https://adamjsturrock.github.io/CreatureJS/examples/wild.html) walk, run, graze, attack and fly across open country. Double-click one to follow it.

## Use it

```js
import { createCreature } from 'creaturejs'

const beast = createCreature({ seed: 704 }, { renderer })
scene.add(beast)

// every frame
beast.update(dt, { velocity: [0, 0, 1.2], lookAt: player.position })
beast.play('call')
```

```sh
npm install three AdamJSturrock/CreatureJS
```

It installs from GitHub; the npm package called `creaturejs` is a different project. You can also clone it and import `src/index.js`. [A complete page](examples/minimal.html) shows the import map. It works with `WebGPURenderer` and `WebGLRenderer`, and needs no build step.

## Without a browser

```sh
git clone https://github.com/AdamJSturrock/CreatureJS.git
cd CreatureJS && npm install
node tools/peek.mjs --seed 7 --out creature.png
node tools/mcp.mjs        # lets an AI agent grow, edit, look at and export animals
```

## Read more

| | |
| --- | --- |
| [Studio](docs/STUDIO.md) | Everything the editor does |
| [Parts](docs/PARTS.md) | Torsos, limbs, feet, tails and ornaments, with pictures |
| [Traits](docs/TRAITS.md) | Life on Earth, and which of its ideas are here |
| [Genomes and planets](docs/GENOME.md) | Seeds, breeding, worlds |
| [Rigs](docs/RIG.md), [agents](docs/AGENTS.md) | Controls, GLB export, the MCP server |
| [How it works](docs/SPEC.md) | The whole design |

## Licence

[MIT](LICENSE). Credits for the projects and papers behind it are in [THIRD_PARTY.md](THIRD_PARTY.md).
