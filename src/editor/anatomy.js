// How the editor reads a design as a body: the parts a person can touch, what job each limb does,
// and which grown chains belong to which part. Nothing here stores part names in the design: a
// limb is a chain with an end, and its job is read from how it is used, as in biology, where arm,
// wing, flipper and leg are one limb changed.

/** Limb jobs, with the badge text the Studio shows. */
export const JOBS = {
  leg: 'Leg: its end rests on the ground',
  arm: 'Arm: free to reach and grasp',
  wing: 'Wing: skin or feathers span it',
  flipper: 'Flipper: a flat blade for water',
  tentacle: 'Tentacle: many soft joints'
}

// limb types by what their end does (src/clades/kit/limbs.js)
const WALK = ['digitigrade', 'plantigrade', 'unguligrade', 'pillar', 'sprawled', 'arched', 'stilt', 'hopper', 'knuckle']

/**
 * The job a limb does, read from its use, unless a person has set it with `limb.as`.
 * @param {object} l  a design limb { job, type, at }
 * @returns {'leg'|'arm'|'wing'|'flipper'|'tentacle'}
 */
export function jobOf(l) {
  if (!l) return null
  if (JOBS[l.as]) return l.as
  if (l.type === 'wing' || l.job === 'fly' || l.job === 'glide') return 'wing'
  if (l.type === 'flipper' || l.job === 'swim') return 'flipper'
  if (l.type === 'tentacle') return 'tentacle'
  if (l.job === 'leg') return 'leg'
  return 'arm'
}

/** True when a limb type can put its end on the ground. */
export const walks = type => WALK.includes(type)

/**
 * The key of each limb in a design, in the grower's own chain names: 'hind', 'fore', 'arms' (a
 * centaur's chest arms grow as 'arm'), and 'mid', 'mid1', 'mid2'... for pairs placed along the trunk
 * (numbered in design order, as the grower names them). A one-sided limb adds '.L' or '.R'.
 * @param {object} d  design
 * @returns {string[]} one key per entry of d.limbs
 */
export function limbKeys(d) {
  let mid = 0
  return (d.limbs ?? []).map(l => {
    const base = typeof l.at === 'number' ? 'mid' + (mid++ || '') : l.at
    return l.side ? `${base}.${l.side > 0 ? 'L' : 'R'}` : base
  })
}

/** Index of a limb in d.limbs by key, or -1. */
export function limbIndex(d, key) {
  return limbKeys(d).indexOf(key)
}

const ORN = { horns: 'Horns', sail: 'Sail', plates: 'Back plates', spines: 'Spines', crest: 'Crest', glow: 'Glow' }
const LIMB_WORDS = { hind: 'hind', fore: 'front', arms: 'chest' }

/** A part name for people: 'hind legs', 'front arms', 'middle legs', 'neck'. */
export function partLabel(d, key) {
  if (!key) return ''
  const i = limbIndex(d, key)
  if (i >= 0) {
    const l = d.limbs[i], job = jobOf(l), where = LIMB_WORDS[l.at] ?? (limbKeys(d).filter(k => k.startsWith('mid')).length > 1 ? 'middle' : 'middle')
    const one = l.side ? (l.side > 0 ? 'left ' : 'right ') : ''
    const noun = { leg: 'leg', arm: 'arm', wing: 'wing', flipper: 'flipper', tentacle: 'tentacle' }[job]
    return `${one}${where} ${noun}${l.side ? '' : 's'}`
  }
  if (key.startsWith('module:')) { const u = d.modules?.find(x => 'module:' + x.slot === key); return u && /-wings$/.test(u.id) ? 'wings' : (u?.id ?? key.slice(7)).replace(/-/g, ' ') }
  if (ORN[key]) return ORN[key].toLowerCase()
  return { body: 'body', neck: 'neck', head: 'head', tail: 'tail', skin: 'skin', life: 'way of life', arms: 'arms', arms2: 'lower arms', legs: 'legs', tentacles: 'tentacles', fins: 'fins', wings: 'wings' }[key] ?? key
}

/**
 * Everything a person can touch on a design, front to back, with what each part is.
 * @param {object} d
 * @returns {Array<{ key, label, kind: 'body'|'limb'|'neck'|'head'|'tail'|'ornament'|'module'|'skin', job? }>}
 */
export function partsOf(d) {
  const out = [{ key: 'body', label: 'body', kind: 'body' }]
  if (d.head) out.push({ key: 'head', label: 'head', kind: 'head' })
  if (hasNeck(d)) out.push({ key: 'neck', label: 'neck', kind: 'neck' })
  limbKeys(d).forEach((key, i) => out.push({ key, label: partLabel(d, key), kind: 'limb', job: jobOf(d.limbs[i]) }))
  if (d.plan === 'upright') {
    out.push({ key: 'legs', label: 'legs', kind: 'limb', job: 'leg' }, { key: 'arms', label: 'arms', kind: 'limb', job: 'arm' })
    if (d.body?.arms2) out.push({ key: 'arms2', label: 'lower arms', kind: 'limb', job: 'arm' })
  }
  if (d.plan === 'radial') out.push({ key: 'arms', label: 'arms', kind: 'limb', job: 'tentacle' })
  if (d.plan === 'bell') out.push({ key: 'tentacles', label: 'tentacles', kind: 'limb', job: 'tentacle' })
  if (d.plan === 'swimmer') out.push({ key: 'fins', label: 'fins', kind: 'limb', job: 'flipper' })
  if (d.tail || d.plan === 'serpent') out.push({ key: 'tail', label: 'tail', kind: 'tail' })
  for (const o of d.ornaments ?? []) if (!out.some(p => p.key === o.kind)) out.push({ key: o.kind, label: ORN[o.kind]?.toLowerCase() ?? o.kind, kind: 'ornament' })
  for (const u of d.modules ?? []) out.push({ key: 'module:' + u.slot, label: /-wings$/.test(u.id) ? 'wings' : u.id.replace(/-/g, ' '), kind: 'module' })
  out.push({ key: 'skin', label: 'skin', kind: 'skin' })
  return out
}

/** True when the body has a neck a person can pull. */
export function hasNeck(d) {
  return (!!d.neck || d.plan === 'upright') && !['radial', 'bell'].includes(d.plan)
}

// Chain roles and the design part they belong to when the name says nothing more.
const BY_ROLE = { spine: 'body', shell: 'body', bell: 'body', mantle: 'body', neck: 'neck', head: 'head', jaw: 'head', lid: 'head', tail: 'tail', antenna: 'head', ear: 'head', stalk: 'head' }

/**
 * Which design part each chain of a grown plan belongs to, so hovering one leg lights its pair.
 * Reads chain names the growers write ('hind.L', 'mid1.R', 'arm.L', 'fluke0', 'head.feeler.L')
 * and falls back on roles and on the parent chain, so modules that grow their own limbs still map.
 * @param {object} plan  a grown plan (plan.info.design is the design it grew from)
 * @param {object} [d]   the design, when the plan does not carry it
 * @returns {string[]} a part key per chain
 */
export function chainParts(plan, d = plan.info?.design) {
  const keys = d ? limbKeys(d) : [], out = []
  const named = b => keys.some(k => k.replace(/\.[LR]$/, '') === b)
  const moduleLimbs = matchModuleLimbs(plan, d, keys, named)
  for (const c of plan.chains) {
    const b = base(c.name)
    let key = null
    if (named(b)) key = keys.find(k => k === `${b}.${c.side > 0 ? 'L' : 'R'}`) ?? keys.find(k => k === b) ?? keys.find(k => k.replace(/\.[LR]$/, '') === b)
    else if (d?.plan === 'upright' && ['leg', 'arm', 'arm2'].includes(b)) key = { leg: 'legs', arm: 'arms', arm2: 'arms2' }[b]
    else if (b === 'arm' && keys.includes('arms')) key = 'arms'
    else if (/^arm\d+$/.test(b) && d?.plan === 'radial') key = 'arms'
    else if (/^arm\d+$/.test(b) && d?.plan === 'bell') key = 'tentacles'
    else if (/^fluke/.test(b) || b === 'tail' || /^tail/.test(b)) key = 'tail'
    else if (b === 'chest') key = 'body'
    else if (/^head/.test(b) || /^neck2/.test(b)) key = b === 'neck2' ? 'neck' : 'head'
    else if (moduleLimbs.has(b)) key = moduleLimbs.get(b)
    // toes, claws, feelers and fins on a part belong to that part
    else if (c.parent >= 0 && out[c.parent] && out[c.parent] !== 'body') key = out[c.parent]
    else if (c.role === 'wing') key = d?.modules?.some(u => u.slot === 'limb' && /-wings$/.test(u.id)) ? 'module:limb' : 'wings'
    else if (c.role === 'fin' || c.role === 'frill') key = 'fins'
    else key = BY_ROLE[c.role] ?? (c.parent >= 0 ? out[c.parent] : 'body')
    out.push(key ?? 'body')
  }
  return out
}

const base = name => name.replace(/\.(L|R)$/, '').split('.')[0]

// Limbs a module grew under its own names (leg1, leg2, wing, pincer): matched to the design's limbs of
// the same job by rank from front to back, so the front pair of a crab still answers to 'fore'.
function matchModuleLimbs(plan, d, keys, named) {
  const out = new Map()
  if (!d?.limbs?.length) return out
  const ROLE_JOB = { leg: 'leg', arm: 'arm', wing: 'wing', fin: 'flipper', tentacle: 'tentacle' }
  const groups = new Map()
  for (const c of plan.chains) {
    const b = base(c.name), job = ROLE_JOB[c.role], parent = plan.chains[c.parent]
    if (!job || named(b) || !parent || !['spine', 'shell', 'neck'].includes(parent.role)) continue
    const z = plan.joints[c.joints[0]]?.pos[2] ?? 0, g = groups.get(b)
    if (g) g.z = Math.max(g.z, z)
    else groups.set(b, { b, job, z })
  }
  const rank = l => l.at === 'arms' ? 2 : l.at === 'fore' ? 1 : l.at === 'hind' ? -1 : +l.at
  for (const job of Object.values(ROLE_JOB)) {
    const chains = [...groups.values()].filter(g => g.job === job).sort((a, b) => b.z - a.z)
    let ks = keys.filter((k, i) => jobOf(d.limbs[i]) === job && !plan.chains.some(c => base(c.name) === k.replace(/\.[LR]$/, '')))
    ks = ks.sort((a, b) => rank(d.limbs[keys.indexOf(b)]) - rank(d.limbs[keys.indexOf(a)]))
    // a crab grown with one more leg pair than its design: the spare pairs join the nearest by rank
    chains.forEach((g, i) => { if (ks.length) out.set(g.b, ks[Math.min(ks.length - 1, Math.round(i * (ks.length - 1) / Math.max(1, chains.length - 1)))]) })
  }
  return out
}
