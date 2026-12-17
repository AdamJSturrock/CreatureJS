// Every creature's voice is made from its body. Pitch from size, formants from
// the length of the skull, neck and trunk (the vocal tract), character from
// covering, niche and temperament: growl, hoot, boom, click train, whistle,
// trill, a choir-like double voice, or an infrasonic rumble whose overtones are
// what reaches the ear. Pure JS, so it renders the same in node and the browser.
//
//   const voice = createVoice(plan)
//   const samples = voice.renderCall('call', { sampleRate: 48000 })   // Float32Array, mono, -1..1
//   voice.describe()   // { f0, style, tract, formants, choir, rough, breathy, words }
//
// Kinds: call, threat, hurt, chirp, breath, step. options.variant picks another take of the same kind.
// The pitch and the words agree with the field guide (src/genome/fieldGuide.js).

import { Rng } from '../core/rng.js'
import { clamp, lerp, smooth } from '../core/math.js'
import { glottal, drift, formants, tube, rattle, room, finish, Band, Low } from './synth.js'
import { measurePlan, voiceOf } from '../genome/fieldGuide.js'

export { encodeWav } from './wav.js'
export const KINDS = ['call', 'threat', 'hurt', 'chirp', 'breath', 'step']
const TEMPER = { bold: 0.5, calm: 0.5, curious: 0.5, social: 0.5 }
const C = 343

const lengthOf = (plan, c) => {
  let l = 0
  for (let i = 1; i < c.joints.length; i++) { const a = plan.joints[c.joints[i - 1]].pos, b = plan.joints[c.joints[i]].pos; l += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) }
  return l
}
const chainLen = (plan, role) => plan.chains.filter(c => c.role === role && c.build !== 'bones').reduce((s, c) => Math.max(s, lengthOf(plan, c)), 0)

/**
 * Voice parameters measured from a plan. Same plan, same voice.
 * @param {object} plan a BodyPlan
 */
export function voiceParams(plan) {
  const g = plan.genome ?? {}, tm = { ...TEMPER, ...plan.temper }, rng = new Rng(g.seed ?? 1).fork('voice')
  let f0 = 300 * Math.max(0.02, plan.size) ** -1.3, words = '', facts = null
  try { facts = measurePlan(plan); const v = voiceOf(facts, { ...g, temper: tm }); f0 = v.f0; words = v.kind } catch { /* plans without a clade: keep the estimate */ }
  const cov = g.skin?.covering ?? plan.skin?.covering ?? ''
  const sea = (facts?.medium ?? g.domain) === 'sea'
  const domes = !!facts?.domes || plan.chains.some(c => c.role === 'bell') || plan.parts.some(p => p.kind === 'dome')
  const hard = cov === 'chitin' || cov === 'plate'
  // the same bands the field guide describes
  const style = f0 < 20 ? 'rumble' : f0 < 90 ? 'boom' : f0 < 400 ? (hard ? 'click' : tm.bold > 0.65 ? 'growl' : 'hoot') : f0 < 2000 ? (cov === 'chitin' ? 'click' : 'whistle') : 'trill'
  const head = chainLen(plan, 'head'), neck = plan.chains.filter(c => c.role === 'neck').reduce((s, c) => s + lengthOf(plan, c), 0)
  const tract = clamp(head * 0.6 + neck * 0.55 + chainLen(plan, 'trunk') * 0.8, plan.size * 0.03, plan.size * 0.6) || plan.size * 0.2
  const niche = String(g.niche ?? plan.info?.niche ?? '')
  const rough = clamp((style === 'growl' ? 0.6 : style === 'rumble' ? 0.45 : 0.15) + (tm.bold - 0.5) * 0.4 + (/hunt|ambush|scaveng/.test(niche) ? 0.15 : 0))
  const rattle = clamp((style === 'rumble' ? 1 : style === 'growl' ? 0.35 : style === 'boom' ? 0.2 : 0.06) + (tm.bold - 0.5) * 0.2)
  const breathy = clamp((style === 'hoot' || style === 'boom' ? 0.4 : 0.2) + (cov === 'fur' || cov === 'feather' ? 0.15 : 0) + (1 - tm.bold) * 0.1)
  const choir = clamp((domes ? 0.75 : 0) + (tm.social - 0.6) * 1.2 + (cov === 'gel' || cov === 'slick' ? 0.25 : 0) + (sea ? 0.15 : 0))
  return {
    f0: clamp(f0, 3.5, 6500), style, words, sea, tract, choir, rough, breathy, rattle, domes, temper: tm, size: plan.size,
    // losses in the tract: long throats lose their top sooner
    loss: clamp(4200 * (0.3 / tract) ** 0.25, 900, 9000),
    // formants of a tube closed at the glottis
    formants: [1, 3, 5, 7, 9].map(k => k * C / (4 * tract)),
    // call design, fixed for this individual
    syllables: style === 'rumble' ? 1 : style === 'growl' ? rng.int(1, 2) : style === 'click' || style === 'trill' ? 1 : clamp(Math.round(1 + tm.social * 2.5 + rng.range(-0.6, 0.8)), 1, 4),
    contour: rng.pick(['arch', 'arch', 'fall', 'rise', 'wave', 'step']), ratio: rng.pick([1.19, 1.26, 1.33, 1.5, 0.84, 0.75]),
    biphon: rng.pick([1.41, 1.53, 0.71, 1.17]), vibrato: rng.range(3.5, 7), shape: rng.range(-1, 1),
    space: clamp(Math.log10(Math.max(plan.size, 0.02)) * 0.35 + 0.45, 0.1, 1), height: Math.max(0.05, plan.bounds?.max?.[1] ?? plan.size * 0.5) * 0.7
  }
}

/**
 * A creature's voice.
 * @param {object} plan a BodyPlan
 * @returns {{ params: object, describe(): object, duration(kind: string): number, renderCall(kind: string, options?: { sampleRate?: number, variant?: number, intensity?: number }): Float32Array }}
 */
export function createVoice(plan) {
  const P = voiceParams(plan), seed = plan.genome?.seed ?? 1
  const T = clamp((P.size / 1.5) ** 0.3, 0.45, 3)
  const durations = { call: callLength(P, T), threat: 1.1 * T + 0.3, hurt: 0.32 * Math.sqrt(T) + 0.1, chirp: P.style === 'rumble' || P.style === 'boom' ? 0.5 * T : 0.16 * Math.sqrt(T), breath: 0.9 * T, step: 0.12 + 0.25 * T }
  return {
    params: P,
    describe: () => ({ f0: P.f0, style: P.style, tract: P.tract, formants: P.formants.slice(0, 3), choir: P.choir, rough: P.rough, breathy: P.breathy, words: P.words }),
    /** Seconds of sound before the room tail. */
    duration: kind => durations[kind] ?? 1,
    renderCall(kind = 'call', { sampleRate = 44100, variant = 0, intensity = 1 } = {}) {
      if (!KINDS.includes(kind)) throw new RangeError(`Unknown call kind "${kind}". Known: ${KINDS.join(', ')}`)
      const rng = new Rng(seed).fork(`voice/${kind}/${variant}`)
      const ctx = { P, T, sr: sampleRate, rng, dur: durations[kind] * lerp(0.9, 1.1, rng.next()), k: intensity }
      const dry = RENDER[kind](ctx)
      const wet = room(dry, sampleRate, { size: P.space, wet: kind === 'step' ? 0.08 : 0.13, height: P.height })
      return finish(wet, sampleRate, { hz: P.f0 < 20 ? 6 : 18, drive: kind === 'threat' ? 1.8 : kind === 'step' ? 1.1 : 1.3, peak: GAIN[kind] * clamp(intensity, 0.1, 1.2) })
    }
  }
}

const GAIN = { call: 0.9, threat: 0.95, hurt: 0.85, chirp: 0.55, breath: 0.3, step: 0.5 }
const callLength = (P, T) => P.style === 'click' ? 1.0 * T : P.style === 'trill' ? 0.6 * T : P.style === 'whistle' ? 0.7 * T : P.syllables * 0.55 * T + (P.style === 'rumble' ? 1.6 * T : 0.4 * T)

// one tonal syllable through the tract: f(u), a(u), jaw(u) 0..1 shut to open, stretch(u) tract scale, sub(u), chaos(u)
function phonate(c, dur, { f, a, jaw = () => 0.5, stretch = () => 1, sub = () => 0, chaos = () => 0, breath = 1, open = 0.6, vowel = () => 0.5, choir = c.P.choir }) {
  const { P, sr, rng } = c, n = Math.max(8, Math.round(dur * sr))
  const f0 = new Float32Array(n), amp = new Float32Array(n), S = new Float32Array(n), X = new Float32Array(n)
  const wob = drift(rng.fork('wob'), n, 7, sr), slow = drift(rng.fork('slow'), n, 1.3, sr)
  for (let i = 0; i < n; i++) {
    const u = i / n, t = i / sr
    f0[i] = f(u) * (1 + 0.018 * wob[i] + 0.03 * slow[i] + 0.008 * Math.sin(t * P.vibrato * 6.283))
    amp[i] = a(u); S[i] = sub(u); X[i] = chaos(u)
  }
  const src = glottal(rng.fork('glottis'), f0, amp, { jitter: 0.008 + P.rough * 0.025, shimmer: 0.05 + P.rough * 0.14, open, sub: S, chaos: X }, sr)
  const noise = rng.fork('breath'), ex = new Float32Array(n), bl = P.breathy * breath
  const crackle = P.rattle > 0.05 ? rattle(rng.fork('rattle'), src.pulses, sr, { f: clamp(P.f0 * 6, 350, 1600), decay: 0.004 + 0.006 * P.rattle }) : null
  for (let i = 0; i < n; i++) ex[i] = src.voice[i] + (noise.next() * 2 - 1) * (0.1 + src.flow[i] * 1.2) * bl * amp[i] + (crackle ? crackle[i] * P.rattle : 0)
  const shape = (x, scale) => {
    // the tract rings at its own resonances; the jaw shortens it and lets more sound out
    const t = tube(x, i => 2 * P.tract * scale * stretch(i / n) * (1 - 0.18 * jaw(i / n)) / C * sr, sr, { reflect: i => 0.93 - 0.25 * jaw(i / n), cutoff: P.loss })
    const b = new Band(), o = new Float32Array(n)
    for (let i = 0; i < n; i++) { if (!(i & 31)) b.set(Math.min(P.formants[1] * (0.7 + 0.6 * vowel(i / n)) / stretch(i / n), sr * 0.4), 2.5, sr); o[i] = t[i] + b.step(t[i]) * 1.4 }
    return o
  }
  const out = shape(ex, 1)
  // a second, independent voice at an unrelated interval through a shorter path: a choir from one throat
  if (choir > 0.15) {
    const f1 = f0.map(v => v * P.biphon), a1 = amp.map(v => v * choir * 0.6)
    const s2 = glottal(rng.fork('second'), f1, a1, { jitter: 0.012 + P.rough * 0.02, shimmer: 0.08, open: 0.7 }, sr)
    const o2 = shape(s2.voice, 0.82)
    for (let i = 0; i < n; i++) out[i] += o2[i]
  }
  return out
}

function noiseBurst(c, dur, env, shape) {
  const { P, sr, rng } = c, n = Math.max(8, Math.round(dur * sr)), x = new Float32Array(n), r = rng.fork('noise')
  for (let i = 0; i < n; i++) x[i] = (r.next() * 2 - 1) * env(i / n)
  return formants(x, i => P.formants.slice(0, 4).map((F, k) => { const f = F * (shape?.(i / n, k) ?? 1); return [f, 120 + f * 0.25] }).filter(([f]) => f < sr * 0.45), sr)
}

function whistle(c, dur, f, a, { reed = 0.25, trill = 0 } = {}) {
  const { sr, rng } = c, n = Math.max(8, Math.round(dur * sr)), out = new Float32Array(n), w = drift(rng.fork('w'), n, 9, sr), nz = rng.fork('wn')
  const band = new Band(), lp = new Low(9000, sr)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const u = i / n, fr = f(u) * (1 + 0.012 * w[i]), am = a(u) * (trill ? 0.55 + 0.45 * Math.sin(i / sr * trill * 6.283) : 1)
    ph += fr / sr
    if (!(i & 31)) band.set(fr, 9, sr)
    const tone = Math.sin(ph * 6.283) + reed * 0.5 * Math.sin(ph * 12.566 + 0.4) + reed * 0.25 * Math.sin(ph * 18.85 + 1.1)
    out[i] = lp.step(am * (tone * 0.7 + band.step(nz.next() * 2 - 1) * 2.2))
  }
  return out
}

function clicks(c, dur, rate, a, { ring, q = 7, jitter = 0.25 } = {}) {
  const { sr, rng, P } = c, n = Math.max(8, Math.round(dur * sr)), x = new Float32Array(n), r = rng.fork('clk')
  const f = ring ?? clamp(P.formants[0] * 2.5, 900, 7000)
  let i = 0
  while (i < n) {
    const u = i / n, amp = a(u) * (0.6 + 0.4 * r.next()), w = Math.round(sr * 0.0004)
    for (let k = 0; k < w && i + k < n; k++) x[i + k] += (r.next() * 2 - 1) * amp * (1 - k / w)
    i += Math.max(4, Math.round(sr / rate(u) * (1 + jitter * r.bell() * 0.5)))
  }
  const b1 = new Band(), b2 = new Band(), out = new Float32Array(n)
  b1.set(f, q, sr); b2.set(f * 1.63, q * 0.8, sr)
  for (let j = 0; j < n; j++) out[j] = b1.step(x[j]) * 3 + b2.step(x[j]) * 2 + x[j] * 0.3
  return out
}

const concat = parts => { const n = parts.reduce((s, p) => s + p.length, 0), o = new Float32Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length } return o }
const silence = (c, s) => new Float32Array(Math.max(0, Math.round(s * c.sr)))
const mixIn = (a, b, at = 0, g = 1) => { for (let i = 0; i < b.length && i + at < a.length; i++) a[i + at] += b[i] * g; return a }
const env = (u, at = 0.12, rel = 0.3) => smooth(u / at) * (1 - smooth((u - 1 + rel) / rel))

// pitch shapes over a syllable, multipliers of f0
const CONTOURS = {
  arch: u => 0.72 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.2) ** 0.8) - 0.22 * smooth((u - 0.65) / 0.35),
  fall: u => 1.25 - 0.55 * smooth(u ** 0.8),
  rise: u => 0.7 + 0.5 * smooth(u * 1.25) - 0.15 * smooth((u - 0.82) / 0.18),
  wave: u => 0.85 + 0.22 * Math.sin(u * 2 * Math.PI * 1.5 - 0.5) - 0.12 * u,
  step: u => u < 0.42 ? 0.86 + 0.06 * u : 1.18 - 0.14 * smooth((u - 0.42) / 0.58)
}

const RENDER = {
  call(c) {
    const { P, T, rng, dur } = c
    if (P.style === 'click') {
      // a hard ticking that runs into a rattle
      return clicks(c, dur, u => lerp(9, 110, u ** 1.6) / Math.sqrt(T), u => env(u, 0.05, 0.15) * (0.5 + 0.5 * u))
    }
    if (P.style === 'whistle' || P.style === 'trill') {
      const f = P.f0 * 1.4
      if (P.style === 'trill') return whistle(c, dur, u => f * (1 + 0.06 * Math.sin(u * 9)), u => env(u, 0.1, 0.25), { trill: 24 + rng.range(0, 14), reed: 0.15 })
      // a reedy two-note whistle
      const n1 = whistle(c, dur * 0.42, u => f * (0.96 + 0.06 * smooth(u)), u => env(u, 0.15, 0.25), { reed: 0.4 })
      const n2 = whistle(c, dur * 0.48, u => f * P.ratio * (1.02 - 0.08 * smooth(u)), u => env(u, 0.1, 0.4), { reed: 0.4 })
      return concat([n1, silence(c, dur * 0.08), n2])
    }
    const parts = [], syl = P.syllables, shape = CONTOURS[P.contour]
    for (let s = 0; s < syl; s++) {
      const len = (P.style === 'rumble' ? dur * 0.9 : dur / syl * 0.78) * lerp(0.9, 1.1, rng.next()), drop = 1 - s * 0.07 * (P.shape > 0 ? 1 : -0.5)
      const growl = P.style === 'growl'
      parts.push(phonate(c, len, {
        f: u => P.f0 * drop * shape(u), a: u => env(u, growl ? 0.08 : 0.15, 0.3) * (growl ? 0.75 + 0.25 * Math.sin(u * len * 6.283 * 28) : 1),
        jaw: u => P.style === 'boom' ? 0.15 : smooth(u / 0.3) * (1 - 0.6 * smooth((u - 0.6) / 0.4)), stretch: u => 1 + 0.12 * Math.sin(Math.PI * u),
        vowel: u => 0.7 - 0.5 * u, sub: u => P.rough * 0.6 * smooth((u - 0.55) / 0.3) + (growl ? 0.35 : 0), chaos: u => P.rough * 0.35 * smooth((u - 0.82) / 0.18),
        open: P.style === 'rumble' ? 0.32 : P.style === 'boom' ? 0.55 : growl ? 0.45 : 0.62, breath: P.style === 'hoot' ? 1.4 : 1
      }))
      if (s < syl - 1) parts.push(silence(c, len * lerp(0.25, 0.5, rng.next())))
    }
    // an intake of breath before the call
    const pre = noiseBurst(c, 0.14 * T, u => env(u, 0.4, 0.4) * 0.05 * P.breathy, (u, k) => 1.3)
    return concat([pre, ...parts])
  },
  threat(c) {
    const { P, dur, T } = c
    const hiss = noiseBurst(c, dur, u => env(u, 0.1, 0.25) * (0.22 + 0.1 * Math.sin(u * dur * 6.283 * 3.3)), (u, k) => 1.6 + k * 0.1)
    if (P.style === 'click') return mixIn(clicks(c, dur, u => 140 / Math.sqrt(T), u => env(u, 0.05, 0.2) * (0.7 + 0.3 * Math.sin(u * dur * 6.283 * 4))), hiss, 0, 0.8)
    if (P.style === 'whistle' || P.style === 'trill') {
      const scr = phonate(c, dur, { f: u => P.f0 * (1.1 + 0.15 * Math.sin(u * 17)), a: u => env(u, 0.05, 0.2), sub: () => 0.5, chaos: () => 0.6, open: 0.4, jaw: () => 0.9 })
      return mixIn(scr, hiss, 0, 1.2)
    }
    // a low pulsing growl with the mouth open, rough throughout, breaking at its peak
    const g = phonate(c, dur, {
      f: u => P.f0 * 0.72 * (1 + 0.08 * Math.sin(Math.PI * u)), a: u => env(u, 0.08, 0.2) * (0.7 + 0.3 * Math.sin(u * dur * 6.283 * 3.6)) * (0.8 + 0.2 * Math.sin(u * dur * 6.283 * 31)),
      jaw: () => 0.85, stretch: () => 0.95, vowel: () => 0.8, sub: () => 0.55 + P.rough * 0.4, chaos: u => 0.15 + 0.5 * smooth((u - 0.3) / 0.3) * (1 - smooth((u - 0.7) / 0.2)), open: 0.42, choir: P.choir * 0.6
    })
    return mixIn(g, hiss, 0, 0.6 + (P.style === 'rumble' ? 0 : 0.4))
  },
  hurt(c) {
    const { P, dur } = c
    if (P.style === 'click') return mixIn(clicks(c, dur, u => lerp(220, 40, u), u => env(u, 0.02, 0.5), { jitter: 0.6 }), whistle(c, dur * 0.6, u => P.f0 * 4 * (1.2 - 0.4 * u), u => env(u, 0.05, 0.5) * 0.4), 0, 1)
    if (P.style === 'whistle' || P.style === 'trill') return whistle(c, dur, u => P.f0 * 1.9 * (1.15 - 0.45 * smooth(u)), u => env(u, 0.04, 0.5), { reed: 0.7 })
    // a yelp: a jump up, a break, a falling glide
    return phonate(c, dur, {
      f: u => P.f0 * (P.style === 'rumble' ? 2.2 : 1.75) * (1.15 - 0.5 * smooth(u)), a: u => env(u, 0.04, 0.45),
      jaw: () => 0.8, vowel: u => 0.9 - 0.6 * u, sub: u => 0.3 * (1 - u), chaos: u => 0.7 * (1 - smooth(u / 0.25)) + 0.3 * smooth((u - 0.75) / 0.25), open: 0.5, choir: 0
    })
  },
  chirp(c) {
    const { P, dur } = c
    if (P.style === 'click') return clicks(c, dur, () => 45, u => env(u, 0.1, 0.3))
    if (P.style === 'whistle' || P.style === 'trill') return whistle(c, dur, u => P.f0 * 1.5 * (0.85 + 0.35 * smooth(u)), u => env(u, 0.15, 0.4), { reed: 0.3 })
    // big animals do not chirp: a short closed-mouth contact hum
    const big = P.style === 'rumble' || P.style === 'boom'
    return phonate(c, dur, {
      f: u => P.f0 * (big ? 1.2 + 0.1 * u : 1.3 + 0.35 * smooth(u)), a: u => env(u, 0.2, 0.45), jaw: () => (big ? 0.1 : 0.45), vowel: () => 0.4, open: 0.65, breath: 0.7
    })
  },
  breath(c) {
    const { dur } = c
    // in, short and bright; out, longer and lower
    const inh = noiseBurst(c, dur * 0.38, u => env(u, 0.35, 0.3) * 0.25, (u, k) => 1.25)
    const exh = noiseBurst(c, dur * 0.55, u => env(u, 0.12, 0.55) * 0.5, (u, k) => 0.85)
    return concat([inh, silence(c, dur * 0.07), exh])
  },
  step(c) {
    const { P, dur, sr, rng } = c, n = Math.round(dur * sr), out = new Float32Array(n)
    // the body's weight: a low thump that falls in pitch; the ground: a short crunch
    const f0 = clamp(95 * P.size ** -0.35, 18, 900), r = rng.fork('grit'), lp = new Low(clamp(2600 * P.size ** -0.25, 500, 9000), sr)
    let ph = 0
    for (let i = 0; i < n; i++) {
      const t = i / sr, u = i / n
      ph += f0 * (1 - 0.45 * smooth(u * 2)) / sr
      const thump = Math.sin(ph * 6.283) * Math.exp(-t / (dur * 0.22)) * (1 - Math.exp(-t * 900))
      const grit = (r.next() < 0.08 ? (r.next() * 2 - 1) : 0) * Math.exp(-t / (dur * 0.12)) * 1.4
      out[i] = thump + lp.step(grit + (r.next() * 2 - 1) * 0.15 * Math.exp(-t / (dur * 0.05)))
    }
    return out
  }
}
