// Pronounceable invented words, and a screen that keeps rude and real names out.
// No imports from genome.js, so planets can be named without a cycle.

const ONSET = ['b', 'br', 'c', 'd', 'dr', 'f', 'g', 'gr', 'h', 'k', 'kh', 'l', 'm', 'n', 'p', 'pr', 'qu', 'r', 's', 'sh', 'sk', 'st', 't', 'th', 'tr', 'v', 'vr', 'z', 'y', 'sv', 'kl', 'gl', 'ph', 'x']
const NUCLEUS = ['a', 'a', 'e', 'e', 'i', 'o', 'o', 'u', 'ae', 'ai', 'au', 'ei', 'ia', 'io', 'ou', 'y']
const CODA = ['', '', '', '', 'n', 'r', 'l', 's', 'th', 'x', 'k', 'm', 'nd', 'rn', 'sk', 'st', 'ld', 'rr', 'v']
const END = ['a', 'is', 'on', 'ar', 'eth', 'ia', 'os', 'un', 'ae', 'ith', 'ora', 'ell', 'ax', 'en']

// Substrings that must never appear, checked on the word with spaces and hyphens removed.
const RUDE = ['fuck', 'shit', 'cunt', 'cock', 'dick', 'piss', 'anus', 'anal', 'rape', 'nazi', 'slut', 'whore', 'fag', 'nigg', 'nigr',
  'kike', 'spic', 'tits', 'twat', 'wank', 'porn', 'penis', 'vagin', 'boob', 'bitch', 'bastard', 'pussy', 'jizz', 'semen', 'cum',
  'poop', 'turd', 'butt', 'arse', 'sex', 'puta', 'merd', 'scheis', 'kurwa', 'chink', 'gook', 'retard',
  'pedo', 'incest', 'orgas', 'clit', 'dildo', 'homo', 'lesb', 'tranny', 'murder', 'kkk', 'isis', 'hitler']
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
  if (parts.some(p => RUDE_WORDS.includes(p) || REAL.includes(p))) return false
  return true
}

/** Reject letter runs that are hard to say. */
function sayable(w) {
  if (/[aeiouy]{3}/.test(w)) return false
  if (/[^aeiouy]{4}/.test(w)) return false
  if (/(.)\1\1/.test(w)) return false
  if (/^(x|rr|nd|ld|rn)/.test(w)) return false
  return true
}

export const capital = s => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * An invented word, e.g. "thalvessa". `rng` is an Rng; syllables 2 to 3 by default.
 * `ending` false leaves the word open so it can take a Latin suffix.
 */
export function inventWord(rng, { syllables = rng.int(2, 3), ending = true } = {}) {
  for (let tries = 0; tries < 60; tries++) {
    let w = ''
    for (let i = 0; i < syllables; i++) {
      const on = i === 0 && rng.chance(0.2) ? '' : rng.pick(ONSET)
      const coda = i === syllables - 1 && !ending ? '' : rng.chance(0.45) ? rng.pick(CODA) : ''
      w += on + rng.pick(NUCLEUS) + coda
    }
    if (ending && rng.chance(0.55)) w = w.replace(/[aeiouy]+$/, '') + rng.pick(END)
    if (w.length >= 4 && w.length <= 11 && sayable(w) && cleanWord(w)) return w
  }
  return 'vel' + rng.pick(END)
}

/** A stem for compound Latin names: ends in a consonant, so "thal" + "o" + "ceras" reads well. */
export function inventStem(rng) {
  for (let tries = 0; tries < 60; tries++) {
    const w = inventWord(rng, { syllables: rng.int(1, 2), ending: false }).replace(/[aeiouy]+$/, '')
    if (w.length >= 3 && w.length <= 7 && /[aeiouy]/.test(w) && sayable(w) && cleanWord(w)) return w
  }
  return 'thal'
}
