// Seeded lattice noise for skin patterns: gradient noise, fbm and cellular (Worley) noise.
// Integer hashing only, so the same seed gives the same pattern everywhere.

/** Hash of an integer lattice point and a seed, in [0, 1). */
export function hash3(x, y, z, seed) {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ seed
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

const fade = t => t * t * t * (t * (t * 6 - 15) + 10)
const tables = new Map()
let lastSeed = NaN, lastTable = null
/** A shuffled 256-entry table per seed, doubled to skip the wrap. */
function perm(seed) {
  if (seed === lastSeed) return lastTable
  let p = tables.get(seed)
  if (!p) {
    p = new Uint8Array(512)
    const a = new Uint8Array(256).map((_, i) => i)
    for (let i = 255; i > 0; i--) { const j = Math.floor(hash3(i, 0, 0, seed) * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t }
    for (let i = 0; i < 512; i++) p[i] = a[i & 255]
    if (tables.size > 64) tables.clear()
    tables.set(seed, p)
  }
  lastSeed = seed; lastTable = p
  return p
}
// Perlin's twelve edge gradients (and four repeats), picked by the low bits of the hash.
const g = (h, x, y, z) => {
  h &= 15
  const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v)
}

/** Gradient noise, about -1 to 1. */
export function noise3(x, y, z, seed = 0) {
  const p = perm(seed | 0)
  const fx0 = Math.floor(x), fy0 = Math.floor(y), fz0 = Math.floor(z)
  const X = fx0 & 255, Y = fy0 & 255, Z = fz0 & 255, fx = x - fx0, fy = y - fy0, fz = z - fz0
  const u = fade(fx), v = fade(fy), w = fade(fz)
  const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z
  const a = g(p[AA], fx, fy, fz), b = g(p[BA], fx - 1, fy, fz), c = g(p[AB], fx, fy - 1, fz), d = g(p[BB], fx - 1, fy - 1, fz)
  const e = g(p[AA + 1], fx, fy, fz - 1), f = g(p[BA + 1], fx - 1, fy, fz - 1), h = g(p[AB + 1], fx, fy - 1, fz - 1), k = g(p[BB + 1], fx - 1, fy - 1, fz - 1)
  const x1 = a + (b - a) * u, x2 = c + (d - c) * u, x3 = e + (f - e) * u, x4 = h + (k - h) * u
  const y1 = x1 + (x2 - x1) * v, y2 = x3 + (x4 - x3) * v
  return (y1 + (y2 - y1) * w) * 1.1
}

/** Fractal sum of noise3, about -1 to 1. */
export function fbm3(x, y, z, seed = 0, octaves = 4, gain = 0.5) {
  let s = 0, a = 1, n = 0
  for (let o = 0; o < octaves; o++) { s += noise3(x, y, z, seed + o * 1013) * a; n += a; a *= gain; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; z = z * 2.03 + 3.3 }
  return s / n
}

/**
 * Cellular noise. Writes into `out`: f1, f2 (nearest and second distances), id (hash of the nearest cell, 0..1),
 * and dx, dy, dz (offset from the nearest feature point to x, y, z).
 * jitter 0 gives a grid, 1 a fully random scatter.
 */
export function cells3(x, y, z, seed = 0, jitter = 0.9, out = {}) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  let f1 = 9, f2 = 9, id = 0, dx = 0, dy = 0, dz = 0
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, cz = iz + k
    let h = Math.imul(cx, 0x8da6b343) ^ Math.imul(cy, 0xd8163841) ^ Math.imul(cz, 0xcb1ab31f) ^ seed
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15
    const px = cx + 0.5 + ((h & 1023) / 1024 - 0.5) * jitter, py = cy + 0.5 + ((h >>> 10 & 1023) / 1024 - 0.5) * jitter, pz = cz + 0.5 + ((h >>> 20 & 1023) / 1024 - 0.5) * jitter
    const ex = x - px, ey = y - py, ez = z - pz, d = ex * ex + ey * ey + ez * ez
    if (d < f1) { f2 = f1; f1 = d; id = h; dx = ex; dy = ey; dz = ez } else if (d < f2) f2 = d
  }
  id = Math.imul(id ^ (id >>> 13), 0x5bd1e995); id ^= id >>> 15
  out.f1 = Math.sqrt(f1); out.f2 = Math.sqrt(f2); out.id = (id >>> 0) / 4294967296; out.dx = dx; out.dy = dy; out.dz = dz
  return out
}

/** Cellular noise in a plane. Same outputs as cells3, with dz = 0. */
export function cells2(x, y, seed = 0, jitter = 0.9, out = {}) {
  const ix = Math.floor(x), iy = Math.floor(y)
  let f1 = 9, f2 = 9, id = 0, dx = 0, dy = 0
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j
    let h = Math.imul(cx, 0x8da6b343) ^ Math.imul(cy, 0xd8163841) ^ seed
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15
    const px = cx + 0.5 + ((h & 1023) / 1024 - 0.5) * jitter, py = cy + 0.5 + ((h >>> 10 & 1023) / 1024 - 0.5) * jitter
    const ex = x - px, ey = y - py, d = ex * ex + ey * ey
    if (d < f1) { f2 = f1; f1 = d; id = h; dx = ex; dy = ey } else if (d < f2) f2 = d
  }
  id = Math.imul(id ^ (id >>> 13), 0x5bd1e995); id ^= id >>> 15
  out.f1 = Math.sqrt(f1); out.f2 = Math.sqrt(f2); out.id = (id >>> 0) / 4294967296; out.dx = dx; out.dy = dy; out.dz = 0
  return out
}
