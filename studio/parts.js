// Body parts as a visitor thinks of them (head, legs, tail, horns), found from
// chain roles and part kinds, and the genes that belong to each, found from gene
// names. Works for any clade: nothing here knows a clade by name.

export const GROUPS = [
  { id: 'head', label: 'Head', roles: ['head', 'jaw', 'lid'], kinds: ['tooth', 'teeth', 'beak', 'mouth', 'tongue', 'whisker', 'nostril', 'lip', 'baleen', 'gum'],
    words: ['head', 'snout', 'jaw', 'jaws', 'skull', 'muzzle', 'beak', 'casque', 'mouth', 'face', 'brow', 'teeth', 'tooth', 'lips', 'cheek', 'cheeks', 'chin', 'nose', 'baleen', 'throat', 'tusks', 'tusk', 'mandible', 'mandibles'] },
  { id: 'eyes', label: 'Eyes', roles: [], kinds: ['eye', 'eyes'], words: ['eye', 'eyes', 'pupil', 'pupils', 'iris'] },
  { id: 'neck', label: 'Neck', roles: ['neck'], kinds: [], words: ['neck'] },
  { id: 'torso', label: 'Body', roles: ['spine', 'shell', 'bell', 'mantle'], kinds: ['shell', 'carapace'],
    words: ['body', 'torso', 'trunk', 'spine', 'chest', 'belly', 'hump', 'back', 'shell', 'carapace', 'bell', 'mantle', 'hips', 'hip', 'shoulder', 'shoulders', 'waist', 'keel', 'girth', 'bulk', 'pose', 'posture', 'withers', 'rump', 'domes', 'dome'] },
  { id: 'legs', label: 'Legs', roles: ['leg', 'digit'], kinds: ['claw', 'hoof', 'nail', 'toe', 'pad', 'foot', 'feet', 'talon'],
    words: ['legs', 'leg', 'limbs', 'limb', 'fore', 'hind', 'feet', 'foot', 'toes', 'toe', 'claws', 'claw', 'stilt', 'stilts', 'hooves', 'hoof', 'knee', 'knees', 'thigh', 'shin', 'stance', 'pads', 'talons', 'ankle'] },
  { id: 'arms', label: 'Arms', roles: ['arm'], kinds: ['pincer', 'chela', 'hand'], words: ['arms', 'arm', 'hands', 'hand', 'fingers', 'forearm', 'forearms', 'pincer', 'pincers', 'chela', 'claw.big', 'grapple', 'knuckles'] },
  { id: 'tail', label: 'Tail', roles: ['tail'], kinds: ['club', 'stinger', 'telson'], words: ['tail', 'fluke', 'flukes', 'club', 'stinger', 'telson', 'rudder'] },
  { id: 'wings', label: 'Wings', roles: ['wing'], kinds: ['wing', 'membrane', 'elytra', 'wingcase'], words: ['wings', 'wing', 'membrane', 'membranes', 'elytra', 'flight'] },
  { id: 'fins', label: 'Fins', roles: ['fin', 'frill'], kinds: ['fin', 'frill', 'sail', 'gill', 'gills', 'plume'],
    words: ['fins', 'fin', 'frill', 'frills', 'sail', 'sails', 'hood', 'gill', 'gills', 'plume', 'plumes', 'flipper', 'flippers', 'paddle', 'skirt', 'veil'] },
  { id: 'horns', label: 'Horns', roles: ['antenna'], kinds: ['horn', 'antler', 'crest', 'casque', 'antenna'], words: ['horns', 'horn', 'antlers', 'antler', 'crest', 'crests', 'antenna', 'antennae'] },
  { id: 'ornament', label: 'Spines', roles: [], kinds: ['spine', 'quill', 'plate', 'plates', 'spike', 'bead', 'trumpet', 'pod', 'growth', 'growths', 'scute', 'osteoderm', 'knob', 'lure', 'glow'],
    words: ['spines', 'quills', 'plates', 'spikes', 'armour', 'armor', 'growths', 'ridge', 'ridges', 'osteoderms', 'scutes', 'knobs', 'lures', 'lure', 'glow', 'beads', 'ornament', 'ornaments', 'barbs'] },
  { id: 'tentacles', label: 'Tentacles', roles: ['tentacle', 'trunk', 'stalk'], kinds: ['tendril', 'sucker'], words: ['tentacles', 'tentacle', 'trunk', 'stalk', 'stalks', 'tendrils', 'tendril', 'suckers', 'feeding', 'threads'] },
  { id: 'ears', label: 'Ears', roles: ['ear'], kinds: ['ear', 'pinna'], words: ['ear', 'ears', 'pinna', 'pinnae'] }
]
export const BY_ID = Object.fromEntries(GROUPS.map(g => [g.id, g]))

const words = id => id.toLowerCase().replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^a-z]+/).filter(Boolean)

/** The group a chain belongs to, by role. */
export function groupOfRole(role) {
  return GROUPS.find(g => g.roles.includes(role))?.id ?? 'torso'
}
/** The group a part belongs to, by kind; falls back to its chain's group. */
export function groupOfPart(kind, chainRole) {
  const k = String(kind).toLowerCase()
  return GROUPS.find(g => g.kinds.includes(k))?.id ?? GROUPS.find(g => g.kinds.some(w => k.includes(w)))?.id ?? groupOfRole(chainRole)
}

/**
 * The group a gene belongs to, from its id and its describeGenes group.
 * The first word decides when it names a part ('legs.length'); otherwise any word that does.
 */
export function groupOfGene(id, group) {
  const first = words(group ?? id)[0], all = words(id)
  for (const g of GROUPS) if (g.words.includes(first)) return g.id
  for (const w of all) for (const g of GROUPS) if (g.words.includes(w)) return g.id
  return 'torso'
}

/** Skin genes go to the Skin tool rather than a body part. */
export const isSkinGene = id => /(^|\.)(colou?r|hue|scheme|pattern|patterns|covering|skin|tint|shade)(\.|$)/i.test(id)

/**
 * The groups present on a grown plan, in display order, with their chains and parts.
 * @param {object} plan
 * @returns {Array<{ id, label, chains: number[], parts: number[] }>}
 */
export function groupsOf(plan) {
  const found = new Map()
  const get = id => { if (!found.has(id)) found.set(id, { id, label: BY_ID[id].label, chains: [], parts: [] }); return found.get(id) }
  for (const c of plan.chains) if (c.build !== 'bones') get(groupOfRole(c.role)).chains.push(c.id)
  plan.parts.forEach((p, i) => get(groupOfPart(p.kind, plan.chains[p.chain]?.role)).parts.push(i))
  return GROUPS.filter(g => found.has(g.id)).map(g => found.get(g.id))
}

/**
 * Per-vertex group index into GROUPS, from the mesh's chain and part channels.
 * @param {object} plan
 * @param {Float32Array} info  [chainA, chainB, mixB, region] per vertex
 * @param {Int16Array} part  part index per vertex, or -1
 */
export function vertexGroups(plan, info, part) {
  const n = part.length, out = new Uint8Array(n)
  const chainG = plan.chains.map(c => GROUPS.findIndex(g => g.id === groupOfRole(c.role)))
  const partG = plan.parts.map(p => GROUPS.findIndex(g => g.id === groupOfPart(p.kind, plan.chains[p.chain]?.role)))
  for (let v = 0; v < n; v++) out[v] = part[v] >= 0 ? partG[part[v]] ?? 0 : chainG[info[v * 4]] ?? 3
  return out
}
