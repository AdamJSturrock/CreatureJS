// Seeded randomness. Streams are forked by name, so adding a draw in one
// place never changes another. Only integer maths and exact float operations.

export function hash(value) {
  const s = String(value)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 16; h = Math.imul(h, 2246822507)
  h ^= h >>> 13; h = Math.imul(h, 3266489909)
  return (h ^ (h >>> 16)) >>> 0
}

export class Rng {
  constructor(seed = 0) {
    this.seed = typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 ? seed >>> 0 : hash(seed)
    this.a = hash(this.seed + ':a'); this.b = hash(this.seed + ':b')
    this.c = hash(this.seed + ':c'); this.d = 1
    for (let i = 0; i < 12; i++) this.next()
  }
  /** Uniform in [0, 1). */
  next() {
    const t = (((this.a + this.b) | 0) + this.d) | 0
    this.d = (this.d + 1) | 0
    this.a = this.b ^ (this.b >>> 9)
    this.b = (this.c + (this.c << 3)) | 0
    this.c = ((this.c << 21) | (this.c >>> 11)) + t | 0
    return (t >>> 0) / 4294967296
  }
  range(min = 0, max = 1) { return min + (max - min) * this.next() }
  int(min, max) { return min + Math.floor(this.next() * (max - min + 1)) }
  chance(p = 0.5) { return this.next() < p }
  pick(list) { return list[Math.floor(this.next() * list.length)] }
  /** Bell curve, mean 0, deviation about 1, always within ±3.5. No libm. */
  bell() {
    let s = 0
    for (let i = 0; i < 12; i++) s += this.next()
    return Math.max(-3.5, Math.min(3.5, s - 6))
  }
  /** An independent stream that depends only on this seed and the label. */
  fork(label) { return new Rng(hash(this.seed + '/' + label)) }
}
