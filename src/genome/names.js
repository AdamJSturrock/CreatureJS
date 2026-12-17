// Common names and Latin-style binomials, built from the creature's real
// traits: its most striking proportions, size within its clade, colour scheme,
// pattern, covering, niche, blood colour and eye plan. A NameBook keeps names
// unique within a planet. Every result passes the rude-word screen.

import { Rng, hash } from '../core/rng.js'
import { CLADES, resolveGenome, readGene } from './genome.js'
import { inventStem, inventWord, cleanWord, capital } from './words.js'

// Folk nouns and a Greek or Latin stem (with its grammatical gender) per clade.
const CLADE_WORDS = {
  stiltweaver: { nouns: ['Stiltweaver', 'Strider', 'Stiltwalker'], stem: 'bates', gender: 'm' },
  bellowsback: { nouns: ['Bellowsback', 'Bellower', 'Domeback'], stem: 'physa', gender: 'f' },
  sicklecrest: { nouns: ['Sicklecrest', 'Runner', 'Bladecrest'], stem: 'drepanus', gender: 'm' },
  vaultknuckle: { nouns: ['Vaultknuckle', 'Knuckler', 'Shieldback'], stem: 'cheirus', gender: 'm' },
  hexhorn: { nouns: ['Hexhorn', 'Plougher', 'Charger'], stem: 'ceras', gender: 'n' },
  tuftling: { nouns: ['Tuftling', 'Hopper', 'Seedtail'], stem: 'lagus', gender: 'm' },
  gillmaw: { nouns: ['Gillmaw', 'Plumehead', 'Mawfin'], stem: 'stoma', gender: 'n' },
  shellwright: { nouns: ['Shellwright', 'Scuttler', 'Glasscase'], stem: 'aspis', gender: 'f' },
  lashwalker: { nouns: ['Lashwalker', 'Turret', 'Creeper'], stem: 'teuthis', gender: 'f' },
  ribbonfang: { nouns: ['Ribbonfang', 'Hoodwhip', 'Silkfang'], stem: 'taenia', gender: 'f' },
  veilray: { nouns: ['Veilray', 'Skyveil', 'Glider'], stem: 'pteryx', gender: 'f' },
  casquewing: { nouns: ['Casquewing', 'Helmwing', 'Hoverbeak'], stem: 'korys', gender: 'f' },
  lanternbell: { nouns: ['Lanternbell', 'Bell', 'Drifter'], stem: 'lychnus', gender: 'm' },
  abyssarch: { nouns: ['Abyssarch', 'Deepvault', 'Throatwhale'], stem: 'bythus', gender: 'm' },
  stalker: { nouns: ['Stalker', 'Prowler'], stem: 'dromus', gender: 'm' }
}
const wordsFor = clade => CLADE_WORDS[clade.id] ?? { nouns: [clade.name], stem: 'zoon', gender: 'n' }

// Latin endings by declension: 'a' us/a/um, 'is' is/is/e, 'fer' fer/fera/ferum, 'inv' unchanged.
const END = { a: { m: 'us', f: 'a', n: 'um' }, is: { m: 'is', f: 'is', n: 'e' }, fer: { m: 'fer', f: 'fera', n: 'ferum' }, inv: { m: '', f: '', n: '' } }
const decline = ([stem, type], gender) => stem + END[type][gender]

// Body parts: the adjective for "X-ed" and epithets for high or low values.
// Keys are words that may appear in a gene id. long/short for lengths, big/small for sizes, many/none for counts.
const PARTS = {
  leg: { word: 'legged', long: ['Long-legged', ['longipes', 'inv']], short: ['Short-legged', ['brevipes', 'inv']], big: ['Thick-legged', ['crassipes', 'inv']], small: ['Thin-legged', ['tenuipes', 'inv']] },
  stilt: { word: 'legged', long: ['Stilt-legged', ['longipes', 'inv']], short: ['Short-legged', ['brevipes', 'inv']], big: ['Thick-legged', ['crassipes', 'inv']], small: ['Thin-legged', ['tenuipes', 'inv']] },
  arm: { word: 'armed', long: ['Long-armed', ['longimanus', 'inv']], short: ['Short-armed', ['brevimanus', 'inv']], big: ['Heavy-armed', ['crassimanus', 'inv']] },
  neck: { word: 'necked', long: ['Long-necked', ['longicoll', 'is']], short: ['Short-necked', ['brevicoll', 'is']], big: ['Thick-necked', ['crassicoll', 'is']] },
  tail: { word: 'tailed', long: ['Whip-tailed', ['longicaudat', 'a']], short: ['Stub-tailed', ['brevicaudat', 'a']], big: ['Broad-tailed', ['laticaud', 'a']] },
  horn: { word: 'horned', many: ['Many-horned', ['multicorn', 'is']], none: ['Hornless', ['mutic', 'a']], big: ['Great-horned', ['megacer', 'a']], long: ['Long-horned', ['longicorn', 'is']] },
  spines: { word: 'spined', many: ['Spine-backed', ['spinos', 'a']], none: ['Smooth-backed', ['lev', 'is']], big: ['Spine-backed', ['spinos', 'a']] },
  spike: { word: 'spiked', many: ['Spiked', ['aculeat', 'a']], big: ['Spiked', ['aculeat', 'a']] },
  head: { word: 'headed', big: ['Great-headed', ['macrocephal', 'a']], small: ['Small-headed', ['microcephal', 'a']] },
  snout: { word: 'snouted', long: ['Long-snouted', ['longirostr', 'is']], short: ['Blunt-snouted', ['brevirostr', 'is']] },
  jaw: { word: 'jawed', big: ['Heavy-jawed', ['crassignath', 'a']], long: ['Long-jawed', ['longignath', 'a']] },
  body: { word: 'bodied', big: ['Heavy', ['robust', 'a']], small: ['Slender', ['gracil', 'is']] },
  bulk: { word: 'bodied', big: ['Heavy', ['robust', 'a']], small: ['Slender', ['gracil', 'is']] },
  crest: { word: 'crested', big: ['Crested', ['cristat', 'a']], long: ['Tall-crested', ['cristat', 'a']], small: ['Low-crested', ['humilicrist', 'a']] },
  frill: { word: 'frilled', big: ['Frilled', ['fimbriat', 'a']], many: ['Frilled', ['fimbriat', 'a']] },
  sail: { word: 'sailed', big: ['Sail-backed', ['veli', 'fer']] },
  fin: { word: 'finned', big: ['Broad-finned', ['latipinn', 'is']], long: ['Long-finned', ['longipinn', 'is']] },
  glow: { word: 'lit', big: ['Lantern', ['photophor', 'a']], many: ['Lantern', ['photophor', 'a']] },
  lure: { word: 'lured', many: ['Lantern', ['photophor', 'a']], big: ['Lantern', ['photophor', 'a']] },
  ear: { word: 'eared', big: ['Long-eared', ['aurit', 'a']], long: ['Long-eared', ['aurit', 'a']], small: ['Short-eared', ['brachyot', 'a']] },
  eye: { word: 'eyed', big: ['Great-eyed', ['megalops', 'inv']], small: ['Small-eyed', ['microps', 'inv']] },
  wing: { word: 'winged', big: ['Broad-winged', ['macropter', 'a']], long: ['Long-winged', ['longipenn', 'is']], small: ['Short-winged', ['brachypter', 'a']] },
  plume: { word: 'plumed', big: ['Plumed', ['plumos', 'a']], many: ['Plumed', ['plumos', 'a']] },
  gill: { word: 'gilled', big: ['Plume-gilled', ['branchiat', 'a']], many: ['Plume-gilled', ['branchiat', 'a']] },
  tentacle: { word: 'armed', many: ['Many-armed', ['polybrachi', 'a']], long: ['Long-armed', ['longibrachi', 'a']] },
  tendril: { word: 'bearded', long: ['Long-bearded', ['barbat', 'a']], many: ['Bearded', ['barbat', 'a']] },
  dome: { word: 'domed', many: ['Many-domed', ['multitholat', 'a']], big: ['Great-domed', ['megathol', 'a']] },
  plate: { word: 'plated', big: ['Plated', ['loricat', 'a']], many: ['Plated', ['loricat', 'a']] },
  claw: { word: 'clawed', big: ['Great-clawed', ['megachel', 'a']], long: ['Sickle-clawed', ['falcat', 'a']] },
  beak: { word: 'beaked', long: ['Long-beaked', ['longirostr', 'is']], big: ['Heavy-beaked', ['crassirostr', 'is']] },
  casque: { word: 'helmeted', big: ['Helmeted', ['galeat', 'a']] },
  hood: { word: 'hooded', big: ['Hooded', ['cucullat', 'a']] },
  streamer: { word: 'tailed', long: ['Streamer-tailed', ['taeniur', 'a']] },
  tusk: { word: 'tusked', big: ['Tusked', ['dentat', 'a']], long: ['Long-tusked', ['dentat', 'a']] },
  mane: { word: 'maned', big: ['Maned', ['jubat', 'a']], long: ['Maned', ['jubat', 'a']] },
  tuft: { word: 'tufted', big: ['Tufted', ['penicillat', 'a']], long: ['Tufted', ['penicillat', 'a']] }
}
const PART_KEYS = Object.keys(PARTS)
// Parts whose size and length mean the same thing to an observer; others never swap one for the other.
const FLEX = new Set(['horn', 'crest', 'ear', 'tusk', 'mane', 'tuft', 'fin', 'frill', 'plume', 'gill', 'dome', 'claw', 'beak', 'wing', 'tentacle', 'tendril', 'spines', 'spike', 'glow', 'lure', 'casque', 'hood', 'sail'])
const singular = w => w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1')

const SCHEME = {
  forest: [['Bark', 'Moss'], ['silvatic', 'a']], jungle: [['Jade', 'Shade'], ['virid', 'is']], savanna: [['Tawny', 'Gold'], ['fulv', 'a']],
  desert: [['Sand', 'Dune'], ['arenari', 'a']], canyon: [['Red', 'Canyon'], ['ruf', 'a']], tundra: [['Snow', 'Grey'], ['nival', 'is']],
  slate: [['Slate', 'Stone'], ['schistace', 'a']], abyss: [['Black', 'Abyssal'], ['abyssal', 'is']], pelagic: [['Blue', 'Open-water'], ['pelagic', 'a']],
  reef: [['Cobalt', 'Barred'], ['caerule', 'a']], volcanic: [['Ember', 'Cinder'], ['cinere', 'a']], marsh: [['Mire', 'Fen'], ['palustr', 'is']],
  dusk: [['Dusk', 'Gloaming'], ['crepuscular', 'is']], warning: [['Painted', 'Banded'], ['pict', 'a']], bone: [['Bone', 'Ivory'], ['eburne', 'a']],
  oilslick: [['Sheen', 'Oilback'], ['iridescens', 'inv']], ochre: [['Ochre', 'Clay'], ['ochrace', 'a']], glacier: [['Ice', 'Glacier'], ['glacial', 'is']],
  fungal: [['Pale', 'Cave'], ['pallid', 'a']], ash: [['Ash', 'Smoke'], ['cinere', 'a']], rust: [['Rust', 'Iron'], ['ferrugine', 'a']],
  lichen: [['Lichen', 'Grey-green'], ['muscos', 'a']]
}
const PATTERN = {
  bands: ['Banded', ['fasciat', 'a']], saddle: ['Saddled', ['ephippiat', 'a']], stripes: ['Striped', ['striat', 'a']], spots: ['Spotted', ['maculat', 'a']],
  rosettes: ['Rosetted', ['rosace', 'a']], marbling: ['Marbled', ['marmorat', 'a']], reticulated: ['Netted', ['reticulat', 'a']],
  ocelli: ['Eyed', ['ocellat', 'a']], speckle: ['Freckled', ['punctat', 'a']], flankStripe: ['Lined', ['lineat', 'a']], veins: ['Veined', ['venos', 'a']],
  mask: ['Masked', ['larvat', 'a']], tailRings: ['Ring-tailed', ['annulat', 'a']], socks: ['Pale-footed', ['leucopus', 'inv']], bellyLine: ['Pale-bellied', ['leucogaster', 'inv']]
}
const COVERING = {
  fur: ['Shaggy', ['villos', 'a']], hide: ['Leathery', ['coriace', 'a']], scale: ['Scaled', ['squamos', 'a']], plate: ['Armoured', ['loricat', 'a']],
  feather: ['Feathered', ['plumos', 'a']], slick: ['Sleek', ['lubric', 'a']], gel: ['Glass', ['hyalin', 'a']], stone: ['Stone', ['lapide', 'a']], chitin: ['Lacquered', ['laccat', 'a']]
}
const NICHE = {
  hunter: ['Hunting', ['venator', 'inv']], ambusher: ['Lurking', ['insidians', 'inv']], grazer: ['Grazing', ['pascens', 'inv']],
  browser: ['Browsing', ['carpens', 'inv']], scavenger: ['Carrion', ['necrophag', 'a']], filterer: ['Sieving', ['colans', 'inv']], engineer: ['Builder', ['faber', 'inv']]
}
const HABITAT = {
  land: [['Plains', 'Ridge', 'Scrub', 'Highland', 'Steppe', 'Scree'], ['campestr', 'is']], sea: [['Reef', 'Deep', 'Shoal', 'Kelp', 'Current'], ['marin', 'a']],
  air: [['Cliff', 'Sky', 'Canopy', 'Updraft'], ['aeri', 'a']], amphibious: [['Marsh', 'Tide', 'River', 'Fen', 'Delta'], ['fluvial', 'is']],
  burrower: [['Burrow', 'Warren', 'Loam'], ['fodiens', 'inv']]
}
const BLOOD = { haem: ['Crimson', ['sanguine', 'a']], cyanin: ['Blue', ['cyane', 'a']], erythrin: ['Violet', ['purpure', 'a']], chloro: ['Green', ['virid', 'is']], vanadin: ['Gold', ['flav', 'a']] }
const EYES = { 2: ['Four-eyed', ['tetrophthalm', 'a']], 3: ['Six-eyed', ['hexophthalm', 'a']] }

/** Tracks names in use on one planet, so none repeats. */
export class NameBook {
  constructor(seed = 1) { this.seed = seed; this.common = new Set(); this.binomial = new Set(); this.genus = new Map(); this.genera = new Set(); this.words = new Map() }
  /** The genus for a clade on this planet: sister species share it. */
  genusFor(clade) {
    if (this.genus.has(clade.id)) return this.genus.get(clade.id)
    const w = wordsFor(clade), rng = new Rng(hash(`genus/${this.seed}/${clade.id}`))
    let g = ''
    for (let i = 0; i < 30 && (!g || this.genera.has(g) || !cleanWord(g)); i++) {
      const stem = inventStem(rng)
      g = capital(stem.replace(/[aeiouy]$/, '') + (/^[aeiouy]/.test(w.stem) ? '' : 'o') + w.stem)
    }
    this.genus.set(clade.id, g); this.genera.add(g)
    return g
  }
}

/**
 * Traits worth naming, strongest first. Each is { common, latin: [stem, declension], kind, score }.
 * `plan` is optional; when given, eye pairs and glow come from the grown body.
 */
export function nameTraits(genome) {
  const g = resolveGenome(genome), clade = CLADES.get(g.clade), out = []
  const one = list => Array.isArray(list) ? list[hash(`${g.seed}/${list[0]}`) % list.length] : list
  for (const [id, def] of Object.entries(clade.genes)) {
    if (def.options) continue
    const x = g.genes[id], score = Math.abs(x - 0.5)
    if (score < 0.16) continue
    const words = id.toLowerCase().split(/[^a-z]+/).filter(Boolean).map(singular)
    const part = words.find(w => PART_KEYS.includes(w)) ?? (words.includes('bulk') ? 'bulk' : null)
    if (!part) continue
    const attr = words[words.length - 1], hi = x > 0.5
    const real = readGene(def, x)
    let key
    if (/^(count|number|pair|row)$/.test(attr)) key = real === 0 ? 'none' : hi ? 'many' : null
    else if (/^(length|long|reach|height|span|tall)$/.test(attr)) key = hi ? 'long' : 'short'
    else key = hi ? 'big' : 'small'
    const entry = key && (PARTS[part][key] ?? (!FLEX.has(part) ? null : key === 'long' ? PARTS[part].big : key === 'big' ? PARTS[part].long : null))
    if (entry) out.push({ common: entry[0], latin: entry[1], kind: 'body', part, score: score + (key === 'none' ? 0.1 : 0) })
  }
  out.sort((a, b) => b.score - a.score)
  const s = clade.size, pos = (Math.log(g.size) - Math.log(s.min)) / Math.max(1e-9, Math.log(s.max) - Math.log(s.min))
  if (pos > 0.85) out.push({ common: g.size > 20 ? 'Giant' : 'Greater', latin: g.size > 20 ? ['gigas', 'inv'] : ['maxim', 'a'], kind: 'size', score: pos - 0.5 })
  else if (pos < 0.15) out.push({ common: pos < 0.05 ? 'Pygmy' : 'Lesser', latin: pos < 0.05 ? ['pusill', 'a'] : ['minor', 'inv'], kind: 'size', score: 0.5 - pos })
  const skin = g.skin ?? {}, sch = SCHEME[skin.scheme]
  if (sch) out.push({ common: one(sch[0]), latin: sch[1], kind: 'colour', score: 0.2 })
  const pat = [].concat(skin.patterns ?? skin.pattern ?? [])[0], pk = typeof pat === 'string' ? pat : pat?.kind
  if (PATTERN[pk]) out.push({ common: PATTERN[pk][0], latin: PATTERN[pk][1], kind: 'pattern', score: 0.2 })
  const cov = COVERING[skin.covering ?? clade.covering]
  if (cov) out.push({ common: cov[0], latin: cov[1], kind: 'covering', score: 0.1 })
  if (NICHE[g.niche]) out.push({ common: NICHE[g.niche][0], latin: NICHE[g.niche][1], kind: 'niche', score: 0.12 })
  const dom = HABITAT[g.domain ?? (clade.medium === 'air' ? 'air' : clade.medium === 'sea' ? 'sea' : clade.medium === 'amphibious' ? 'amphibious' : 'land')]
  if (dom) out.push({ common: one(dom[0]), latin: dom[1], kind: 'habitat', score: 0.08 })
  const an = g.planet?.ancestry
  if (an && BLOOD[an.blood?.id]) out.push({ common: BLOOD[an.blood.id][0], latin: BLOOD[an.blood.id][1], kind: 'blood', score: 0.1 })
  if (an && EYES[an.eyes?.pairs]) out.push({ common: EYES[an.eyes.pairs][0], latin: EYES[an.eyes.pairs][1], kind: 'eyes', score: 0.15 })
  if (g.axes.robust > 0.55) out.push({ common: 'Stout', latin: ['robust', 'a'], kind: 'build', score: g.axes.robust * 0.3 })
  if (g.axes.robust < -0.55) out.push({ common: 'Slender', latin: ['gracil', 'is'], kind: 'build', score: -g.axes.robust * 0.3 })
  if (g.axes.ornate > 0.6) out.push({ common: 'Ornate', latin: ['ornat', 'a'], kind: 'build', score: g.axes.ornate * 0.25 })
  return out
}

/**
 * A common name and a binomial for a genome, e.g.
 * { common: 'Long-legged Strider', binomial: 'Vodranobates longipes' }.
 * book: a NameBook shared by one planet, so names never repeat there.
 */
export function nameSpecies(genome, book = new NameBook()) {
  const g = resolveGenome(genome), clade = CLADES.get(g.clade), w = wordsFor(clade)
  const rng = new Rng(hash(`name/${g.seed}/${g.clade}`)), traits = nameTraits(g)
  const nouns = [w.nouns[0], ...w.nouns.slice(1).filter(() => rng.chance(0.35))]
  const noun = nouns[rng.int(0, nouns.length - 1)]
  const fits = t => !noun.toLowerCase().includes(t.common.toLowerCase().replace(/-.*$/, '').replace(/ed$/, '')) && !(t.part && noun.toLowerCase().includes(t.part))
  const pickWord = t => t.common
  const body = traits.filter(t => t.kind === 'body' && fits(t)), other = traits.filter(t => t.kind !== 'body' && fits(t))
  const candidates = []
  const add = s => { if (s && !candidates.includes(s)) candidates.push(s) }
  const size = traits.find(t => t.kind === 'size'), lead = body[0]
  const style = rng.next()
  if (style < 0.5 && lead) add(`${lead.common} ${noun}`)
  if (style >= 0.5 && style < 0.75) for (const t of other.filter(t => ['colour', 'pattern', 'blood', 'eyes'].includes(t.kind))) add(`${pickWord(t)}${t.kind === 'blood' ? '-throated' : ''} ${noun}`)
  if (style >= 0.75 && size && lead) add(`${size.common} ${lead.common} ${noun}`)
  if (style >= 0.9) for (const t of other.filter(t => t.kind === 'habitat')) add(`${pickWord(t)} ${noun}`)
  for (const t of body) add(`${t.common} ${noun}`)
  for (const t of other) add(`${pickWord(t)}${t.kind === 'blood' ? '-throated' : ''} ${noun}`)
  if (size) for (const t of body) add(`${size.common} ${t.common} ${noun}`)
  for (const n of w.nouns) for (const t of [...body, ...other]) add(`${pickWord(t)}${t.kind === 'blood' ? '-throated' : ''} ${n}`)
  // Prefer a leading word the planet has not used yet, so ten species are not all "Great-eyed".
  const opener = c => c.split(' ')[0]
  const ranked = candidates.map((c, i) => [c, i + (book.words.get(opener(c)) ?? 0) * 6]).sort((a, b) => a[1] - b[1]).map(x => x[0])
  let common = ranked.find(c => !book.common.has(c) && cleanWord(c))
  for (let i = 0; !common && i < 40; i++) {
    const c = `${capital(inventWord(rng, { syllables: 2 }))}'s ${noun}`
    if (!book.common.has(c) && cleanWord(c)) common = c
  }
  book.common.add(common)
  book.words.set(opener(common), (book.words.get(opener(common)) ?? 0) + 1)

  const genus = book.genusFor(clade), gender = w.gender
  const lat = traits.filter(t => t.kind !== 'habitat' || traits.length < 3)
  // The epithet prefers a different trait from the common name, so the two names say more together.
  const used = traits.find(t => common.includes(t.common))
  const order = [...lat.filter(t => t !== used), ...(used ? [used] : [])]
  let binomial = ''
  for (const t of order) {
    const b = `${genus} ${decline(t.latin, gender)}`
    if (!book.binomial.has(b) && cleanWord(b)) { binomial = b; break }
  }
  for (let i = 0; !binomial && i < 40; i++) {
    const b = `${genus} ${inventStem(rng)}${END.a[gender]}`
    if (!book.binomial.has(b) && cleanWord(b)) binomial = b
  }
  book.binomial.add(binomial)
  return { common, binomial }
}
