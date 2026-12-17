<h1 align="center">Xenofauna</h1>
<p align="center">Procedural alien creatures for <strong>three.js</strong></p>

One small genome grows the whole animal: body, skeleton, skin, eyes, voice and the way it moves. There are no models, textures or animation clips to download.

> **Early days.** The core works and the first clades are being built. The API will change until 0.1 is released.

- [Specification](docs/SPEC.md): what it does, the 14 clades and how planets shape them
- [Contracts](docs/CONTRACTS.md): how the modules fit together, and how to add to them

## Look at a creature without a browser

```sh
git clone https://github.com/AdamJSturrock/xenofauna.git
cd xenofauna
node tools/peek.mjs --seed 7 --out creature.png
```

## Licence

[MIT](LICENSE). The projects whose ideas shaped this one are credited in [THIRD_PARTY.md](THIRD_PARTY.md).
