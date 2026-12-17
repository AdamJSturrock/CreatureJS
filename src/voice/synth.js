// Sound sources and filters for animal voices, on plain Float32Arrays.
// Source and filter: glottal pulses with jitter, shimmer, subharmonics and fry,
// breath noise gated by the glottal cycle, a cascade of formant resonators whose
// frequencies glide as the jaw opens and the neck stretches, then a short room.

import { clamp, lerp, smooth, TAU } from '../core/math.js'

/** Two-pole resonator with unity gain at 0 Hz (Klatt). Coefficients can change every block. */
export class Resonator {
  constructor() { this.y1 = 0; this.y2 = 0; this.a = 1; this.b = 0; this.c = 0 }
  set(f, bw, sr) {
    const r = Math.exp(-Math.PI * bw / sr)
    this.c = -r * r; this.b = 2 * r * Math.cos(TAU * Math.min(f, sr * 0.47) / sr); this.a = 1 - this.b - this.c
  }
  step(x) { const y = this.a * x + this.b * this.y1 + this.c * this.y2; this.y2 = this.y1; this.y1 = y; return y }
}

/** Two-pole band-pass with peak gain 1, for whistles, clicks and shell ring. */
export class Band {
  constructor() { this.y1 = 0; this.y2 = 0; this.x1 = 0; this.x2 = 0 }
  set(f, q, sr) {
    const w = TAU * Math.min(f, sr * 0.47) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al
    this.b0 = al / a0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - al) / a0
  }
  step(x) { const y = this.b0 * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y }
}

/** One-pole low-pass, cutoff in Hz. */
export class Low {
  constructor(f, sr) { this.k = 1 - Math.exp(-TAU * f / sr); this.y = 0 }
  step(x) { return (this.y += this.k * (x - this.y)) }
}

/**
 * Glottal source: Rosenberg pulses, differentiated (radiation at the lips), one period at a time
 * so jitter, shimmer and period doubling act per cycle like a real larynx.
 * p: { jitter, shimmer, open (open quotient), skew, sub (0..1 period doubling), chaos (0..1), breath }
 * Returns { voice, flow } arrays.
 */
export function glottal(rng, f0, amp, p, sr) {
  const n = f0.length, voice = new Float32Array(n), flow = new Float32Array(n), pulses = new Float32Array(n)
  let i = 0, odd = false, prev = 0, wander = 0
  while (i < n) {
    const f = Math.max(f0[i], 1), sub = p.sub?.[i] ?? 0, chaos = p.chaos?.[i] ?? 0
    wander = wander * 0.7 + rng.bell() * 0.3
    const jit = (p.jitter + chaos * 0.12) * rng.bell() + wander * p.jitter * 0.6
    odd = !odd
    const per = Math.max(2, Math.round(sr / f * (1 + jit) * (1 + (odd ? 1 : -1) * sub * 0.22)))
    const a = amp[i] * Math.max(0, 1 + (p.shimmer + chaos * 0.3) * rng.bell()) * (1 + (odd ? -1 : 1) * sub * 0.45)
    // slow voices open briefly and stay shut: separate pulses, like fry, not a smooth hum
    const open = Math.min(clamp((p.open ?? 0.6) + chaos * 0.1 * rng.bell(), 0.25, 0.95), (p.maxOpen ?? 0.012) * sr / per), tp = open * (p.skew ?? 0.66), tn = open - tp
    if (i + Math.round(open * per) < n) pulses[i + Math.round(open * per)] = a
    const gain = a * Math.max(tn * per, 1) * 0.64
    for (let k = 0; k < per && i < n; k++, i++) {
      const u = k / per
      const g = u < tp ? 0.5 * (1 - Math.cos(Math.PI * u / tp)) : u < open ? Math.cos(Math.PI / 2 * (u - tp) / tn) : 0
      voice[i] = (g - prev) * gain
      flow[i] = g * a
      prev = g
    }
  }
  return { voice, flow, pulses }
}

/**
 * A vocal tract as a tube closed at the glottis and open at the mouth: a delay line whose wave comes back
 * inverted and a little darker each trip, so it rings at c/4L, 3c/4L, 5c/4L ... up the whole spectrum.
 * delay(i) gives the round trip in samples; reflect(i) how much the mouth sends back (less when it opens wide).
 */
export function tube(x, delay, sr, { reflect = () => 0.85, cutoff = 3000, block = 32 } = {}) {
  const n = x.length, out = new Float32Array(n)
  let size = 1, D = Math.max(2, delay(0)), r = reflect(0)
  for (let i = 0; i < n; i += block) size = Math.max(size, delay(i) + 4)
  let m = 1; while (m < size) m <<= 1
  const buf = new Float32Array(m), mask = m - 1, k = 1 - Math.exp(-TAU * cutoff / sr)
  let lp = 0
  for (let i = 0; i < n; i++) {
    if (!(i % block)) { D = Math.max(2, delay(i)); r = reflect(i) }
    const at = i - D, a = Math.floor(at), f = at - a
    const back = a < 0 ? 0 : buf[a & mask] * (1 - f) + buf[(a + 1) & mask] * f
    lp += k * (back - lp)
    const y = x[i] - r * lp
    buf[i & mask] = y
    out[i] = y
  }
  return out
}

/** A train of short noise crackles, one per glottal pulse: the dry rattle of slack tissue. */
export function rattle(rng, pulses, sr, { decay = 0.006, f = 900, q = 1.2 } = {}) {
  const n = pulses.length, out = new Float32Array(n), b = new Band(), d = Math.exp(-1 / (decay * sr))
  b.set(f, q, sr)
  let e = 0
  for (let i = 0; i < n; i++) { if (pulses[i]) e = Math.max(e, pulses[i]); e *= d; out[i] = b.step((rng.next() * 2 - 1) * e) * 3 }
  return out
}

/** Smooth noise in [-1, 1] at about `hz`, for pitch drift and tremor. */
export function drift(rng, n, hz, sr) {
  const out = new Float32Array(n), step = Math.max(1, Math.round(sr / hz))
  let a = rng.range(-1, 1), b = rng.range(-1, 1)
  for (let i = 0; i < n; i++) {
    const k = i % step
    if (!k && i) { a = b; b = rng.range(-1, 1) }
    out[i] = lerp(a, b, smooth(k / step))
  }
  return out
}

/** A cascade of formant resonators over `x`, frequencies and bandwidths per block from fn(i) -> [[f, bw], ...]. */
export function formants(x, fn, sr, block = 32) {
  const n = x.length, out = new Float32Array(n)
  let rs = null
  for (let i = 0; i < n; i += block) {
    const fs = fn(i)
    if (!rs) rs = fs.map(() => new Resonator())
    fs.forEach(([f, bw], k) => rs[k].set(f, bw, sr))
    const end = Math.min(n, i + block)
    for (let j = i; j < end; j++) { let y = x[j]; for (const r of rs) y = r.step(y); out[j] = y }
  }
  return out
}

/**
 * A short outdoor room: one ground reflection and a small damped reverb tail.
 * size 0..1 (bigger, longer, darker). Returns a new, longer array.
 */
export function room(x, sr, { size = 0.5, wet = 0.16, height = 1 } = {}) {
  const tail = Math.round(sr * (0.25 + size * 0.6)), n = x.length + tail, y = new Float32Array(n)
  y.set(x)
  // the ground bounce: a darker copy a few milliseconds late
  const d = Math.max(1, Math.round(sr * clamp(2 * height / 343, 0.0008, 0.03))), lp = new Low(2500 - size * 1500, sr)
  for (let i = d; i < n; i++) y[i] += lp.step(x[i - d] ?? 0) * 0.42
  // Schroeder: four damped combs into two all-passes
  const T60 = 0.3 + size * 1.0, combs = [0.0297, 0.0371, 0.0411, 0.0437].map(s => {
    const len = Math.round(sr * s * (0.8 + size * 0.7))
    return { buf: new Float32Array(len), i: 0, g: Math.pow(10, -3 * len / sr / T60), lp: 0, damp: 0.25 + size * 0.35 }
  })
  const aps = [0.0050, 0.0017].map(s => ({ buf: new Float32Array(Math.round(sr * s)), i: 0, g: 0.7 }))
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const s = y[i]
    let r = 0
    for (const c of combs) {
      const o = c.buf[c.i]
      c.lp = o * (1 - c.damp) + c.lp * c.damp
      c.buf[c.i] = s + c.lp * c.g
      c.i = (c.i + 1) % c.buf.length
      r += o
    }
    r *= 0.25
    for (const a of aps) { const wd = a.buf[a.i], w = r + a.g * wd; a.buf[a.i] = w; a.i = (a.i + 1) % a.buf.length; r = wd - a.g * w }
    out[i] = s + r * wet
  }
  return out
}

/** Remove DC and rumble below `hz`, then a soft clip with drive, then fades at both ends. */
export function finish(x, sr, { hz = 10, drive = 1, peak = 0.9, fade = 0.004 } = {}) {
  const k = Math.exp(-TAU * hz / sr)
  let px = 0, py = 0, max = 1e-9
  for (let i = 0; i < x.length; i++) { const y = x[i] - px + k * py; px = x[i]; py = y; x[i] = y; max = Math.max(max, Math.abs(y)) }
  const f = Math.round(sr * fade)
  for (let i = 0; i < x.length; i++) {
    let v = Math.tanh(x[i] / max * drive) / Math.tanh(drive)
    if (i < f) v *= i / f
    if (i > x.length - f) v *= (x.length - i) / f
    x[i] = v * peak
  }
  return x
}
