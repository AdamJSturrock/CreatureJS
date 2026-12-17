// A small piece of home for each skin scheme: ground, props, light and air.
// Kept dark and quiet so the animal stays the brightest thing on screen.

/**
 * ground: [low, high, fleck] colours; props: what grows or lies about;
 * sky: [zenith, horizon]; key and rim: light colours; haze: how thick the air is (0..1).
 */
export const BIOMES = {
  basalt: { ground: [0x1d1c1a, 0x2e2b27, 0x3b3a33], props: 'rocks', sky: [0x06080a, 0x161b20], key: 0xffe6c8, rim: 0x9cc0ff, haze: 0.5 },
  moss: { ground: [0x161a12, 0x262b1d, 0x3a4126], props: 'fronds', sky: [0x05080a, 0x111a17], key: 0xfff0d6, rim: 0xa6d7c4, haze: 0.6 },
  steppe: { ground: [0x3a3022, 0x55462f, 0x6b5a3d], props: 'grass', sky: [0x0b0a0c, 0x2a2420], key: 0xffe2b8, rim: 0xb8c8ff, haze: 0.45 },
  sand: { ground: [0x5a4c38, 0x7a6a50, 0x8f7e60], props: 'dunes', sky: [0x0c0b10, 0x302a28], key: 0xffe0b0, rim: 0xa9b9ff, haze: 0.4 },
  redrock: { ground: [0x3b2219, 0x5a3424, 0x6e4430], props: 'rocks', sky: [0x0b0708, 0x2a1915], key: 0xffd9b0, rim: 0x9fc4ff, haze: 0.45 },
  snow: { ground: [0x8e959c, 0xb7bec4, 0xd5dade], props: 'ice', sky: [0x06090d, 0x1e2731], key: 0xfff4e6, rim: 0x9cc4ff, haze: 0.55 },
  slate: { ground: [0x25282a, 0x3a3e40, 0x4f5a45], props: 'rocks', sky: [0x06080a, 0x181d22], key: 0xffecd6, rim: 0xa8c8ff, haze: 0.5 },
  embers: { ground: [0x121010, 0x1f1b19, 0x3a2a22], props: 'vents', sky: [0x080505, 0x1d0f0b], key: 0xffc896, rim: 0xff8a50, haze: 0.6 },
  mire: { ground: [0x1a1c12, 0x2a2b1a, 0x3d3a22], props: 'reeds', sky: [0x05070a, 0x161a14], key: 0xffefd0, rim: 0xb0d0b0, haze: 0.75 },
  dusk: { ground: [0x15121a, 0x211b25, 0x312a37], props: 'crystals', sky: [0x07060c, 0x231a2c], key: 0xffd6c2, rim: 0xb3a2ff, haze: 0.5 },
  bone: { ground: [0x6b6457, 0x8a8170, 0xa39a86], props: 'bones', sky: [0x0b0a0a, 0x2b2824], key: 0xfff0dc, rim: 0xb4c6ff, haze: 0.4 },
  cave: { ground: [0x121114, 0x1d1b20, 0x2e2a33], props: 'fungus', sky: [0x030304, 0x0c0b10], key: 0xe8f0ff, rim: 0x8cffd2, haze: 0.7 },
  ochre: { ground: [0x4a2a1a, 0x6a3f26, 0x86573a], props: 'rocks', sky: [0x0b0807, 0x2e1d16], key: 0xffdcb4, rim: 0x9cc2ff, haze: 0.45 },
  reef: { ground: [0x1a2a30, 0x2a3e44, 0x3d5a5c], props: 'coral', sky: [0x02101a, 0x0b3a52], key: 0xd8f4ff, rim: 0x7fe0ff, haze: 0.8, water: true },
  deep: { ground: [0x07090c, 0x0e1216, 0x161c22], props: 'vents', sky: [0x010305, 0x04101a], key: 0x9fd8ff, rim: 0x4fd8ff, haze: 0.9, water: true },
  open: { ground: [0x0d1a24, 0x14283a, 0x1e3a50], props: 'none', sky: [0x02142a, 0x1a5a88], key: 0xe0f4ff, rim: 0x9fe8ff, haze: 0.85, water: true },
  sky: { ground: [0x5c6a7a, 0x8a9aac, 0xb6c4d2], props: 'clouds', sky: [0x0a1428, 0x6a7fa0], key: 0xffe4c4, rim: 0xb0d0ff, haze: 0.35, air: true }
}

const BY_SCHEME = {
  forest: 'moss', jungle: 'moss', savanna: 'steppe', desert: 'sand', canyon: 'redrock', tundra: 'snow', slate: 'slate',
  abyss: 'deep', pelagic: 'open', reef: 'reef', volcanic: 'embers', marsh: 'mire', dusk: 'dusk', warning: 'basalt',
  bone: 'bone', oilslick: 'basalt', ochre: 'ochre', glacier: 'snow', fungal: 'cave', ash: 'embers', rust: 'redrock', lichen: 'slate',
  // homes of wild animals (src/wild/invent.js HOMES)
  steppe: 'steppe', cave: 'cave', ocean: 'open', sky: 'sky'
}

/**
 * The home for a creature: its home or skin scheme picks the ground, its medium the air or water.
 * @param {string} scheme  a wild animal's home, or a palette scheme name
 * @param {'land'|'sea'|'air'|'amphibious'|'burrower'} medium
 * @param {boolean} grounded  whether the body has feet on the ground
 */
export function homeFor(scheme, medium = 'land', grounded = true) {
  let id = BY_SCHEME[scheme] ?? 'basalt'
  if (medium === 'sea' && !BIOMES[id].water) id = scheme === 'abyss' || scheme === 'fungal' ? 'deep' : scheme === 'reef' || scheme === 'warning' ? 'reef' : 'open'
  if (medium === 'sea' && grounded && id === 'open') id = 'reef'
  if (medium === 'air' && !grounded) id = 'sky'
  return { id, ...BIOMES[id] }
}
