// Pronounceable invented words, and a screen that keeps rude and real names out.
// No imports from genome.js, so planets can be named without a cycle.

// Weighted inventories: [sound, weight]. Liquids and open vowels dominate, so words read smoothly.
const ONSET = [['t', 3], ['k', 3], ['s', 3], ['v', 3], ['m', 3], ['n', 2], ['l', 3], ['r', 2], ['d', 3], ['th', 2], ['sh', 1.5], ['kh', 0.6],
  ['br', 1], ['dr', 1.2], ['tr', 1], ['gr', 1], ['kr', 0.8], ['st', 0.8], ['z', 1], ['h', 1], ['f', 1], ['p', 1], ['b', 1.5], ['g', 1.2],
  ['y', 0.6], ['qu', 0.3], ['sk', 0.5], ['vr', 0.4], ['c', 1]]
const NUCLEUS = [['a', 3], ['e', 2.2], ['i', 2], ['o', 2], ['u', 1], ['ae', 0.25], ['ai', 0.25], ['au', 0.2], ['y', 0.4], ['ei', 0.15]]
const CODA = [['n', 1.5], ['r', 1.6], ['l', 1.2], ['s', 1], ['th', 0.5], ['x', 0.15], ['k', 0.5], ['m', 0.5], ['nd', 0.3], ['rn', 0.2], ['st', 0.2], ['sk', 0.15]]
const END = ['a', 'is', 'on', 'ar', 'eth', 'ia', 'os', 'un', 'ae', 'ith', 'ora', 'el', 'ax', 'en', 'iel', 'ane', 'ur', 'esh', 'oth']
const pickW = (rng, list) => {
  let t = 0
  for (const [, w] of list) t += w
  let x = rng.next() * t
  for (const [v, w] of list) { x -= w; if (x < 0) return v }
  return list[list.length - 1][0]
}

// Substrings that must never appear, checked on the word with spaces and hyphens removed.
const RUDE = ['fuck', 'shit', 'cunt', 'cock', 'dick', 'piss', 'rape', 'nazi', 'slut', 'whore', 'fag', 'nigg', 'nigr',
  'kike', 'twat', 'wank', 'porn', 'penis', 'vagin', 'boob', 'bitch', 'bastard', 'pussy', 'jizz', 'semen',
  'poop', 'turd', 'puta', 'merd', 'scheis', 'kurwa', 'chink', 'gook', 'retard',
  'pedo', 'incest', 'orgas', 'clit', 'dildo', 'lesb', 'tranny', 'murder', 'kkk', 'isis', 'hitler']
// Fragments that are fine inside Latin words (drepanus, basalticum) but not at the start of one.
const RUDE_START = ['anus', 'anal', 'ass', 'cum', 'tits', 'spic', 'homo', 'butt', 'arse', 'sex']
// Whole words that are fine as parts of longer words but not alone.
const RUDE_WORDS = ['ass', 'tit', 'fap', 'pee', 'poo', 'wee', 'bum', 'nob', 'knob', 'prat', 'twit', 'git', 'sod', 'dyke', 'coon', 'gay']
// Real names an invented one could collide with.
const REAL = ['homo', 'canis', 'felis', 'panthera', 'equus', 'bos', 'ursus', 'tyrannosaurus', 'velociraptor', 'triceratops', 'stegosaurus',
  'brontosaurus', 'diplodocus', 'octopus', 'nautilus', 'loligo', 'sepia', 'aurelia', 'physalia', 'pteranodon', 'gorilla', 'pan',
  'python', 'boa', 'naja', 'vipera', 'rana', 'bufo', 'draco', 'hydra', 'musca', 'apis', 'vespa', 'mantis', 'cancer', 'homarus',
  'limulus', 'manta', 'raja', 'orca', 'balaena', 'physeter', 'elephas', 'loxodonta', 'rhinoceros', 'hippopotamus', 'giraffa',
  'crocodylus', 'alligator', 'varanus', 'iguana', 'chamaeleo', 'gallus', 'aquila', 'corvus', 'struthio', 'dromaius', 'moloch',
  'thylacinus', 'smilodon', 'mammuthus', 'megalodon', 'carcharodon', 'architeuthis', 'medusa', 'lepus', 'vulpes', 'lynx', 'macropus']

/** True when a word is safe to show: no rude fragments and not a well known real name. */
export function cleanWord(word) {
  const w = String(word).toLowerCase(), flat = w.replace(/[^a-z]/g, '')
  if (RUDE.some(r => flat.includes(r))) return false
  const parts = w.split(/[^a-z]+/).filter(Boolean)
  if (parts.some(p => RUDE_WORDS.includes(p) || REAL.includes(p) || RUDE_START.some(r => p.startsWith(r)))) return false
  return true
}

/** Reject letter runs that are hard to say. */
function sayable(w) {
  if (/[aeiouy]{3}/.test(w)) return false
  if ((w.match(/[aeiouy]{2}/g) ?? []).length > 1) return false
  if (/(.)\1/.test(w.replace(/ll|rr|ss|nn/g, ''))) return false
  for (const run of w.match(/[^aeiouy]{3,}/g) ?? []) if (run.length > 3 || !/^([lrnsm](th|sh|kh|tr|dr|br|gr|kr|st|sk|v|d|t|k)|(th|sh|nd|st|rn)[^aeiouy])$/.test(run)) return false
  if (/[^aeiouy]{2}$/.test(w) && !/(th|sh|nd|rn|st|sk|rk|rs|ns|ld|lk)$/.test(w)) return false
  return true
}

export const capital = s => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * An invented word, e.g. "thalvessa". `rng` is an Rng; syllables 2 to 3 by default.
 * `ending` false leaves the word open so it can take a Latin suffix.
 */
export function inventWord(rng, { syllables = rng.int(2, 3), ending = true } = {}) {
  for (let tries = 0; tries < 80; tries++) {
    let w = ''
    for (let i = 0; i < syllables; i++) {
      const last = i === syllables - 1
      const on = i === 0 && rng.chance(0.15) ? '' : pickW(rng, ONSET)
      const coda = last ? (ending && rng.chance(0.45) ? pickW(rng, CODA) : '') : rng.chance(0.25) ? pickW(rng, CODA) : ''
      w += on + pickW(rng, NUCLEUS) + coda
    }
    if (ending && rng.chance(0.5)) w = w.replace(/[aeiouy]+$/, '') + rng.pick(END)
    if (w.length >= 4 && w.length <= 10 && sayable(w) && cleanWord(w)) return w
  }
  return 'vel' + rng.pick(END)
}

/** A stem for compound Latin names: ends in a consonant, so "thal" + "o" + "ceras" reads well. */
export function inventStem(rng) {
  for (let tries = 0; tries < 80; tries++) {
    const syl = rng.chance(0.7) ? 1 : 2
    let w = ''
    for (let i = 0; i < syl; i++) w += pickW(rng, ONSET) + pickW(rng, NUCLEUS) + (i === syl - 1 ? pickW(rng, CODA) : '')
    if (w.length >= 3 && w.length <= 7 && sayable(w) && cleanWord(w)) return w
  }
  return 'thal'
}
