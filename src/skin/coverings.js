import { Rng } from '../core/rng.js'

// What the skin is made of, as data for the materials.
// roughness 0..1 (dry hide 0.8 to 0.9, damp skin 0.4 to 0.55, keratin 0.5 to 0.65), sheen (soft rim of fur
// and down), clearcoat (wet or lacquered layer), iridescence (thin-film colour), translucency (light through
// thin parts), wet (0 dry .. 1 always wet), detail: the first-generation micro-relief kind, size: its spacing.
//
// reliefs: up to three layers [map, spacing, depth 0..1, mask]. Spacing is metres on a 1.5 m animal, or, when negative,
// a share of body length (middle-sized forms such as folds keep their place on the body at any size). The map is a relief
// from textures.js; the mask names where the layer shows (see MASKS in paint.js):
//   body   everywhere, easing off in folds       back   all but belly, throat and shins
//   belly  belly, throat and plated shins        shins  the fronts of lower legs
//   folds  rings where joints bend, necks, trunks, limb roots, throats
//   face   head and thin skin                    all    everywhere
//   head   head and jaw, fading down the neck: folded head plates meet the body's rows there

export const COVERINGS = {
  fur: { family: 'fur', strange: 0, why: 'hair keeps the warmth in', roughness: 0.88, sheen: 0.65, clearcoat: 0, iridescence: 0, translucency: 0.12, wet: 0, detail: 'fur', size: 0.005, depth: 0.35,
    reliefs: [['grain', 0.004, 0.55, 'body'], ['fold', -0.03, 0.45, 'folds'], ['pore', 0.002, 0.35, 'face']] },
  hide: { family: 'skin', strange: 0, why: 'thick skin for a big body', roughness: 0.85, sheen: 0.06, clearcoat: 0, iridescence: 0, translucency: 0.18, wet: 0, detail: 'wrinkle', size: 0.035, depth: 0.55,
    reliefs: [['cracked', 0.009, 1, 'body'], ['fold', -0.025, 1, 'folds'], ['cracked', 0.045, 0.7, 'body']] },
  scale: { family: 'skin', strange: 0, why: 'keratin scales keep the water in', roughness: 0.58, sheen: 0.03, clearcoat: 0.1, iridescence: 0.04, translucency: 0.08, wet: 0, detail: 'pebble', size: 0.011, depth: 0.6,
    reliefs: [['shingle', 0.011, 0.85, 'back'], ['scute', 0.022, 0.85, 'belly'], ['plate', 0.024, 0.85, 'head']] },
  plate: { family: 'skin', strange: 0, why: 'bony plates for armour', roughness: 0.6, sheen: 0, clearcoat: 0.15, iridescence: 0, translucency: 0.02, wet: 0, detail: 'overlap', size: 0.03, depth: 0.7,
    reliefs: [['shingle', 0.03, 0.9, 'back'], ['scute', 0.05, 0.85, 'belly'], ['fold', -0.028, 0.8, 'folds']] },
  feather: { family: 'feather', strange: 0, why: 'feathers for warmth, display and flight', roughness: 0.8, sheen: 0.45, clearcoat: 0, iridescence: 0.12, translucency: 0.15, wet: 0, detail: 'barbs', size: 0.007, depth: 0.3,
    reliefs: [['barb', 0.012, 0.25, 'body'], ['scute', 0.006, 0.75, 'shins'], ['pore', 0.002, 0.3, 'face']] },
  slick: { family: 'skin', strange: 0, why: 'a damp skin that breathes', roughness: 0.48, sheen: 0, clearcoat: 0.45, iridescence: 0.02, translucency: 0.3, wet: 0.6, detail: 'pores', size: 0.006, depth: 0.3,
    reliefs: [['wart', 0.022, 0.75, 'back'], ['fold', -0.022, 0.8, 'folds'], ['pore', 0.003, 0.5, 'all']] },
  gel: { family: 'glass', strange: 0.2, why: 'a body of water held together', transmission: 0.82, ior: 1.34, roughness: 0.22, sheen: 0, clearcoat: 1, iridescence: 0.05, translucency: 0.85, wet: 1, detail: 'pores', size: 0.004, depth: 0.08,
    reliefs: [['pore', 0.004, 0.25, 'all']] },
  stone: { family: 'skin', strange: 0.6, why: 'mineral grown into the skin of a slow giant', roughness: 0.9, sheen: 0, clearcoat: 0, iridescence: 0, translucency: 0, wet: 0, detail: 'cracked', size: 0.08, depth: 0.85,
    reliefs: [['bark', 0.07, 1, 'back'], ['cracked', 0.02, 0.8, 'body'], ['fold', -0.03, 0.8, 'folds']] },
  chitin: { family: 'shell', strange: 0, why: 'an outside skeleton of lacquered chitin', roughness: 0.42, sheen: 0, clearcoat: 0.6, iridescence: 0.15, translucency: 0.06, wet: 0, detail: 'chitin', size: 0.009, depth: 0.3,
    reliefs: [['chitin', 0.02, 0.35, 'body'], ['pleat', 0.004, 0.7, 'folds'], ['facet', 0.004, 0.4, 'face']] }
}

/**
 * Leathers: real animals' skins, each a covering of its own family with its own relief.
 * Beyond nature: materials no Earth animal grows, each with a reason in its world. They still bend at joints.
 * Extra fields for the materials: family (the shared material program: skin, shell, glass, metal, fur, feather),
 * metalness, transmission and ior, emissive (0..1, light from the mark colour), palette (OKLCH role hints),
 * pattern (a pattern that belongs to the material), strange (0 Earth, 0.5 alien but believable, 1 impossible).
 */
export const LEATHERS = {
  elephant: { base: 'hide', why: 'deep cracks hold water and mud to cool a huge body', reliefs: [['cracked', 0.009, 1, 'body'], ['fold', -0.022, 1, 'folds'], ['cracked', 0.045, 0.8, 'body']] },
  rhino: { base: 'hide', why: 'thick folded shields over shoulder and hip', roughness: 0.82, reliefs: [['cracked', 0.02, 0.8, 'body'], ['fold', -0.035, 1, 'folds'], ['bark', 0.06, 0.5, 'back']] },
  pangolin: { base: 'plate', why: 'overlapping keratin scales roll into a ball', roughness: 0.55, reliefs: [['shingle', 0.035, 1, 'back'], ['pore', 0.003, 0.4, 'belly'], ['growth', 0.03, 0.4, 'back']] },
  crocodile: { base: 'scale', why: 'bone plates in the back skin, soft scutes below', roughness: 0.6, reliefs: [['osteoderm', 0.045, 1, 'back'], ['scute', 0.025, 0.85, 'belly'], ['plate', 0.024, 0.85, 'head']] },
  ostrich: { base: 'hide', why: 'quill knobs where feathers grew, scales on the legs', roughness: 0.75, reliefs: [['quill', 0.014, 0.8, 'body'], ['scute', 0.008, 0.8, 'shins'], ['fold', -0.02, 0.7, 'folds']] },
  shark: { base: 'scale', why: 'tiny tooth scales smooth the water', roughness: 0.62, reliefs: [['denticle', 0.0015, 0.6, 'body'], ['pleat', -0.02, 0.6, 'folds'], ['pore', 0.002, 0.3, 'face']] },
  toad: { base: 'slick', why: 'warts carry poison glands', roughness: 0.62, wet: 0.35, reliefs: [['wart', 0.02, 0.95, 'back'], ['fold', -0.02, 0.8, 'folds'], ['pore', 0.003, 0.5, 'all']] },
  snake: { base: 'scale', why: 'rows of scales and wide belly plates to push along the ground', roughness: 0.38, reliefs: [['shingle', 0.008, 0.9, 'back'], ['scute', 0.016, 0.9, 'belly'], ['plate', 0.02, 0.85, 'head']] },
  blubber: { base: 'slick', why: 'fat under a smooth skin keeps the sea out', roughness: 0.32, wet: 0.7, reliefs: [['blubber', 0.04, 0.8, 'body'], ['pleat', -0.018, 0.9, 'belly'], ['pore', 0.003, 0.3, 'face']] },
  salamander: { base: 'slick', why: 'wet skin breathes; grooves between the ribs', roughness: 0.3, wet: 0.9, reliefs: [['pore', 0.002, 0.6, 'all'], ['fold', -0.02, 0.9, 'folds'], ['pleat', -0.025, 0.6, 'back']] }
}

export const STRANGE = {
  glass: { family: 'glass', strange: 0.8, why: 'a silica skin grown in a sand sea, clear so it is hard to see', roughness: 0.06, transmission: 0.85, ior: 1.5, clearcoat: 1, translucency: 0.9, wet: 0.2, reliefs: [['crackle', 0.06, 0.2, 'body']], palette: { dorsal: [0.85, 0.02, 200], flank: [0.88, 0.02, 200], ventral: [0.92, 0.01, 200] } },
  crystal: { family: 'glass', strange: 0.9, why: 'mineral faces grown from the ground it eats', roughness: 0.1, transmission: 0.6, ior: 1.6, iridescence: 0.4, reliefs: [['facet', 0.05, 0.9, 'back'], ['crackle', 0.04, 0.3, 'body']], palette: { dorsal: [0.7, 0.06, 300], flank: [0.78, 0.05, 280] } },
  opal: { family: 'shell', strange: 0.7, why: 'layered silica plays with light to flash at rivals', roughness: 0.18, clearcoat: 1, iridescence: 1, reliefs: [['pore', 0.004, 0.2, 'body']], palette: { dorsal: [0.82, 0.03, 220], flank: [0.86, 0.02, 180], ventral: [0.9, 0.02, 60] } },
  iron: { family: 'metal', strange: 0.5, why: 'iron sulphide plates, as a real deep-sea snail grows', metalness: 0.9, roughness: 0.45, reliefs: [['shingle', 0.03, 0.8, 'back'], ['cracked', 0.02, 0.5, 'body']], palette: { dorsal: [0.42, 0.01, 60], flank: [0.48, 0.012, 50] } },
  chrome: { family: 'metal', strange: 1, why: 'a liquid-metal skin that mirrors its world to vanish', metalness: 1, roughness: 0.06, reliefs: [['pore', 0.006, 0.1, 'body']], palette: { dorsal: [0.85, 0.005, 240], flank: [0.88, 0.005, 240], ventral: [0.9, 0.005, 240] } },
  ceramic: { family: 'shell', strange: 0.6, why: 'a fired-clay shell against heat', roughness: 0.25, clearcoat: 0.8, reliefs: [['crackle', 0.05, 0.6, 'body']], palette: { dorsal: [0.6, 0.04, 40], flank: [0.66, 0.035, 45] } },
  porcelain: { family: 'shell', strange: 0.9, why: 'a white glaze mended with metal where it cracked', roughness: 0.15, clearcoat: 1, reliefs: [['crackle', 0.05, 0.5, 'body']], pattern: { kind: 'reticulated', invert: true, color: 'accent', metal: true, coverage: 0.3 }, palette: { dorsal: [0.9, 0.01, 80], flank: [0.92, 0.008, 80], ventral: [0.94, 0.005, 80], accent: [0.78, 0.12, 85] } },
  obsidian: { family: 'shell', strange: 0.8, why: 'volcanic glass, hot inside, cracks glowing', roughness: 0.08, clearcoat: 1, emissive: 0.8, reliefs: [['crackle', 0.05, 0.6, 'body']], pattern: { kind: 'reticulated', invert: true, color: 'glow', glow: 0.9, coverage: 0.35 }, palette: { dorsal: [0.12, 0.005, 280], flank: [0.15, 0.006, 280], ventral: [0.2, 0.006, 280], glow: [0.7, 0.17, 45] } },
  ice: { family: 'glass', strange: 0.8, why: 'frozen water grown in plates, for a world below freezing', roughness: 0.12, transmission: 0.55, ior: 1.31, reliefs: [['crackle', 0.04, 0.5, 'body'], ['facet', 0.06, 0.4, 'back']], palette: { dorsal: [0.82, 0.04, 220], flank: [0.86, 0.035, 215], ventral: [0.9, 0.02, 210] } },
  amber: { family: 'glass', strange: 0.8, why: 'hardened resin from the trees it lives in', roughness: 0.15, transmission: 0.5, ior: 1.54, clearcoat: 1, reliefs: [['pore', 0.005, 0.2, 'body']], palette: { dorsal: [0.5, 0.12, 60], flank: [0.6, 0.12, 65], ventral: [0.7, 0.1, 75] } },
  moss: { family: 'skin', strange: 0.6, why: 'a slow animal that lets plants grow on it for cover', roughness: 0.98, sheen: 0.4, reliefs: [['polyp', 0.006, 0.9, 'back'], ['grain', 0.003, 0.5, 'body'], ['fold', -0.025, 0.7, 'folds']], palette: { dorsal: [0.42, 0.06, 125], flank: [0.46, 0.05, 115] } },
  coral: { family: 'skin', strange: 0.6, why: 'a shell of living polyps on a sea grazer', roughness: 0.85, reliefs: [['polyp', 0.01, 1, 'back'], ['pore', 0.003, 0.4, 'belly']], palette: { dorsal: [0.62, 0.09, 30], flank: [0.66, 0.08, 40], ventral: [0.78, 0.04, 60] } },
  oilfilm: { family: 'shell', strange: 0.5, why: 'a thin film that flashes rainbow and confuses a hunter', roughness: 0.2, clearcoat: 1, iridescence: 1, reliefs: [['chitin', 0.02, 0.3, 'body']], palette: { dorsal: [0.16, 0.01, 280], flank: [0.2, 0.012, 260] } },
  velvet: { family: 'skin', strange: 0.5, why: 'black that drinks light so one bright mark burns', roughness: 1, sheen: 0.6, reliefs: [['grain', 0.002, 0.4, 'body']], palette: { dorsal: [0.17, 0.006, 280], flank: [0.19, 0.006, 280], ventral: [0.24, 0.006, 280] } },
  livinglight: { family: 'skin', strange: 0.7, why: 'light runs in waves along its skin to talk', roughness: 0.4, emissive: 1, glowMode: 'wave', reliefs: [['pore', 0.003, 0.4, 'all']], pattern: { kind: 'bands', color: 'glow', glow: 1, coverage: 0.4 }, palette: { dorsal: [0.18, 0.02, 250], flank: [0.22, 0.02, 250] } },
  paper: { family: 'skin', strange: 0.9, why: 'thin chewed-fibre skin, light and dry, like a wasp nest', roughness: 0.95, translucency: 0.6, reliefs: [['grain', 0.004, 0.6, 'body'], ['fold', -0.03, 1, 'folds'], ['crackle', 0.08, 0.2, 'body']], palette: { dorsal: [0.78, 0.02, 80], flank: [0.82, 0.02, 75] }, pattern: { kind: 'bands', coverage: 0.4, size: 0.5 } }
}

/** Every covering by name: the families, the leathers and the strange ones. */
export const ALL_COVERINGS = { ...COVERINGS, ...LEATHERS, ...STRANGE }
/** The material program a covering is drawn with. */
export const familyOf = name => { const c = ALL_COVERINGS[name]; return c?.family ?? COVERINGS[c?.base]?.family ?? 'skin' }

/** Keratin and enamel of hard parts: roughness, and the relief their materials may use. */
export const HARD = { horn: 0.6, claw: 0.55, tusk: 0.45, tooth: 0.35, beak: 0.52, plate: 0.58, spine: 0.55, relief: ['growth', 0.012, 0.7] }

/**
 * Resolve a covering for a plan. `name` is a key of COVERINGS or an object of overrides with `base`.
 * Detail spacing grows with the square root of size (plan.allo.detail), so a colossal animal
 * carries many more scales than a small one, each of them larger in metres.
 */
export function covering(name = 'hide', plan = {}) {
  const spec = typeof name === 'string' ? { base: name } : { base: 'hide', ...name }
  // A leather or a strange material sits on one of the families: start from the family, then the kind.
  const kind = ALL_COVERINGS[spec.base] ?? COVERINGS.hide, fam = kind.base ? COVERINGS[kind.base] : null
  const base = { ...(fam ?? {}), ...kind }
  const DEFAULT = { roughness: 0.6, sheen: 0, clearcoat: 0, iridescence: 0, translucency: 0.1, wet: 0, detail: 'pores', size: 0.01, depth: 0.4 }
  const out = { name: ALL_COVERINGS[spec.base] ? spec.base : 'hide', ...DEFAULT, ...base, ...spec }
  out.family = out.family ?? fam?.family ?? 'skin'
  delete out.base
  const grow = plan.allo?.detail ?? 1
  out.size = (out.size ?? 0.01) * grow
  const body = plan.bodyLength ?? plan.size ?? 1
  out.reliefs = (spec.reliefs ?? base.reliefs).map(([map, size, depth, mask]) => ({ map, size: size < 0 ? -size * body : size * grow, depth, mask }))
  return out
}

/** Strange materials that make sense in each home. */
const STRANGE_BY_HOME = {
  desert: ['glass', 'crystal', 'ceramic'], canyon: ['iron', 'ceramic', 'crystal'], volcanic: ['obsidian', 'ceramic', 'iron'],
  tundra: ['ice', 'crystal', 'porcelain'], forest: ['moss', 'amber', 'paper'], jungle: ['moss', 'amber', 'livinglight'],
  marsh: ['moss', 'oilfilm'], savanna: ['paper', 'ceramic', 'velvet'], steppe: ['velvet', 'iron', 'porcelain'],
  cave: ['crystal', 'porcelain', 'livinglight'], reef: ['coral', 'opal', 'glass'], ocean: ['opal', 'chrome', 'glass'],
  abyss: ['livinglight', 'iron', 'velvet'], sky: ['opal', 'paper', 'chrome']
}

/**
 * The coverings an animal wears and where, by use: one main covering, and up to three more in zones:
 *   back   armour above          belly  soft below            legs   scaled legs under feathers, padded feet
 *   face   bare face and hands   mane   a crest of hair on neck and back
 * life: a wild design or { covering, home, plan, domain, size, defend }. strange 0..1 (default 0.5) makes
 * strange materials likelier. Returns { main, zones: [{ zone, kind }] } with kinds from ALL_COVERINGS.
 */
export function layoutFor(life = {}, { strange = 0.5, seed = 1 } = {}) {
  const r = new Rng(seed).fork('layout'), given = typeof life.covering === 'object' ? life.covering.base : life.covering ?? life.skin?.covering ?? 'hide'
  const size = life.size ?? 1, sea = life.domain === 'sea', home = life.home ?? life.life?.home, armour = life.defend === 'armour'
  let main = given
  // A family becomes a leather by the animal's life, unless a kind was asked for.
  if (main === 'hide') main = size > 4 ? r.pick(['elephant', 'rhino', 'hide']) : life.plan === 'biped' ? r.pick(['ostrich', 'hide']) : 'hide'
  else if (main === 'scale') main = sea ? 'shark' : life.plan === 'serpent' ? 'snake' : armour || size > 3 ? r.pick(['crocodile', 'scale']) : 'scale'
  else if (main === 'slick') main = sea && size > 3 ? 'blubber' : life.defend === 'warning' ? 'toad' : r.pick(['salamander', 'slick', 'toad'])
  else if (main === 'plate') main = r.pick(['pangolin', 'plate'])
  // Strange worlds grow strange skins, with a reason from home.
  if (!ALL_COVERINGS[given]?.family || COVERINGS[given]) if (r.chance(strange * strange * 0.45) && main !== 'gel') main = r.pick(STRANGE_BY_HOME[home] ?? ['opal', 'ceramic'])
  const zones = [], famOf = k => ALL_COVERINGS[k]?.family ?? COVERINGS[ALL_COVERINGS[k]?.base]?.family
  const fam = famOf(main)
  if (fam === 'feather') { zones.push({ zone: 'legs', kind: 'scale' }); zones.push({ zone: 'face', kind: r.chance(0.5) ? 'hide' : 'scale' }) }
  else if (fam === 'fur') { zones.push({ zone: 'face', kind: 'hide' }); if (r.chance(0.35)) zones.push({ zone: 'legs', kind: 'hide' }) }
  if ((armour || (size > 6 && r.chance(0.3))) && (fam === 'skin' || fam === 'fur')) zones.push({ zone: 'back', kind: strange > 0.7 && r.chance(0.5) ? r.pick(['iron', 'ceramic', 'crystal']) : given === 'scale' || main === 'crocodile' ? 'crocodile' : 'pangolin' })
  if ((fam === 'skin' || fam === 'shell') && !sea && r.chance(fam === 'skin' && size > 0.5 ? 0.22 : 0.08)) zones.push({ zone: 'mane', kind: 'fur' })
  if (fam === 'shell' || fam === 'metal' || fam === 'glass') zones.push({ zone: 'belly', kind: fam === 'glass' ? 'gel' : 'slick' })
  return { main, zones: zones.slice(0, 3) }
}
