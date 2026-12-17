// Small tileable micro-relief maps made in code: height, normal and cavity.
// Plain typed arrays so they run anywhere; the runtime wraps them in textures.
// Every map tiles: noise lattices and cell grids wrap at the edge.

const cache = new Map()

/** Map kinds, matching coverings.js detail names. */
export const DETAILS = ['pebble', 'overlap', 'wrinkle', 'pores', 'chitin', 'fur', 'barbs', 'cracked']

function hash2(x, y, seed) {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ seed
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15
  return h >>> 0
}
const mod = (a, n) => ((a % n) + n) % n
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)

// Lattices and cell points are built once per map, so the per-pixel work is plain arithmetic.
/** Gradient lattice of px by py cells (powers of two); stretched noise still tiles. */
function lat(px, seed, py = px) {
  const g = { x: new Float32Array(px * py), y: new Float32Array(px * py), px, py }
  for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) { const a = (hash2(i, j, seed) & 1023) / 1023 * 6.283185307; g.x[j * px + i] = Math.cos(a); g.y[j * px + i] = Math.sin(a) }
  return g
}
/** Periodic gradient noise on [0, 1)^2, about -1 to 1. */
function noise(G, x, y) {
  const px = G.px, py = G.py
  x *= px; y *= py
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const mx = px - 1, my = py - 1, i0 = ix & mx, i1 = (ix + 1) & mx, j0 = (iy & my) * px, j1 = ((iy + 1) & my) * px
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const a = G.x[j0 + i0] * fx + G.y[j0 + i0] * fy, b = G.x[j0 + i1] * (fx - 1) + G.y[j0 + i1] * fy
  const c = G.x[j1 + i0] * fx + G.y[j1 + i0] * (fy - 1), d = G.x[j1 + i1] * (fx - 1) + G.y[j1 + i1] * (fy - 1)
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.4
}
const octaves = (p, seed, n) => Array.from({ length: n }, (_, o) => lat(p << o, seed + o * 131))
function fbm(L, x, y) {
  let s = 0, a = 1, n = 0
  for (const G of L) { s += noise(G, x, y) * a; n += a; a *= 0.5 }
  return s / n
}
/** Jittered cell points, p by p (a power of two). */
function pts(p, seed, jitter) {
  const q = { x: new Float32Array(p * p), y: new Float32Array(p * p), id: new Float32Array(p * p), p }
  for (let j = 0; j < p; j++) for (let i = 0; i < p; i++) {
    const h = hash2(i, j, seed), o = j * p + i
    q.x[o] = 0.5 + ((h & 1023) / 1023 - 0.5) * jitter; q.y[o] = 0.5 + ((h >>> 10 & 1023) / 1023 - 0.5) * jitter; q.id[o] = (h >>> 20) / 4096
  }
  return q
}
/** Periodic cells: nearest and second distances in cell units, and the nearest cell's hash. */
function cells(Q, x, y, out) {
  const p = Q.p, m = p - 1
  x *= p; y *= p
  const ix = Math.floor(x), iy = Math.floor(y)
  let f1 = 9, f2 = 9, id = 0
  for (let j = -1; j <= 1; j++) {
    const row = ((iy + j) & m) * p
    for (let i = -1; i <= 1; i++) {
      const o = row + ((ix + i) & m), dx = x - (ix + i + Q.x[o]), dy = y - (iy + j + Q.y[o]), d = dx * dx + dy * dy
      if (d < f1) { f2 = f1; f1 = d; id = Q.id[o] } else if (d < f2) f2 = d
    }
  }
  out.f1 = Math.sqrt(f1); out.f2 = Math.sqrt(f2); out.id = id
  return out
}

const C = {}, C2 = {}
/** Height makers: given a seed, a function of (x, y) in [0,1)^2, roughly 0 (deep) to 1 (high). */
const HEIGHT = {
  // Domed, slightly irregular pebble scales with grooves between them (lizards, gila monsters).
  pebble(s) {
    const Q = pts(16, s, 0.75), N = lat(64, s + 1)
    return (x, y) => { const c = cells(Q, x, y, C), edge = smooth((c.f2 - c.f1) / 0.22); return edge * (0.55 + 0.45 * (1 - c.f1 * c.f1 * 1.2)) * (0.85 + 0.15 * c.id) + noise(N, x, y) * 0.04 }
  },
  // Overlapping shingles in staggered rows, rising to a free edge (snakes, fish, pangolins).
  overlap(s) {
    const n = 10, R = 0.62, W = lat(4, s + 3), N = lat(32, s)
    return (x, y) => {
      const w = noise(W, x, y) * 0.08
      let best = 0
      for (let k = 0; k < 3; k++) {
        const row = Math.floor(y * n) + k - 1, off = row & 1 ? 0.5 : 0
        for (let i = -1; i <= 1; i++) {
          const col = Math.floor(x * n - off) + i, cx = (col + 0.5 + off) / n, cy = (row + 0.5) / n
          const dx = (x - cx) * n + w, dy = (y - cy) * n, d2 = dx * dx + dy * dy * 1.3225
          if (d2 > R * R) continue
          const h = (0.35 + 0.65 * smooth((dy + R) / (2 * R))) * smooth((R - Math.sqrt(d2)) / 0.12)
          if (h > best) best = h
        }
      }
      return best + noise(N, x, y) * 0.03
    }
  },
  // Wrinkled hide: ridged noise stretched along the body, with fine creases (elephants, rhinos).
  wrinkle(s) {
    const A = lat(8, s, 4), B = lat(16, s + 7, 8), F = lat(32, s + 3)
    return (x, y) => { const r = 1 - Math.abs(noise(A, x, y) + noise(B, x, y) * 0.35), fine = 1 - Math.abs(noise(F, x, y)); return r * r * 0.75 + fine * fine * 0.25 }
  },
  // Soft skin with small pores (amphibians, whales, slick and gel coverings).
  pores(s) {
    const Q = pts(32, s, 1), F = octaves(8, s + 2, 3)
    return (x, y) => { const c = cells(Q, x, y, C); return 0.8 + fbm(F, x, y) * 0.12 - (c.id > 0.35 ? smooth(1 - c.f1 / 0.22) * 0.5 : 0) }
  },
  // Lacquered chitin: smooth with sparse round pits and faint sutures (beetles, crabs).
  chitin(s) {
    const Big = pts(4, s + 9, 0.9), Q = pts(16, s, 0.9), N = lat(8, s + 4)
    return (x, y) => {
      const b = cells(Big, x, y, C2), sut = smooth((b.f2 - b.f1) / 0.05), c = cells(Q, x, y, C)
      return 0.85 + noise(N, x, y) * 0.05 - (c.id > 0.55 ? smooth(1 - c.f1 / 0.16) * 0.45 : 0) - (1 - sut) * 0.25
    }
  },
  // Fur grain: fine streaks along one direction, tufts breaking them up.
  fur(s) {
    const T = lat(8, s), A = lat(64, s + 1, 8), B = lat(32, s + 2, 8)
    return (x, y) => { const tuft = noise(T, x, y) * 0.5; return 0.5 + noise(A, x + tuft * 0.04, y) * 0.35 + noise(B, x, y + tuft * 0.05) * 0.2 }
  },
  // Feather barbs: slanted parallel lines either side of a shaft, with splits.
  barbs(s) {
    const W = lat(8, s), S = lat(16, s + 5)
    return (x, y) => {
      const side = x - 0.5, shaft = smooth(1 - Math.abs(side) / 0.03)
      const line = 0.5 + 0.5 * Math.cos((y * 24 + Math.abs(side) * 10 + noise(W, x, y) * 0.6) * 6.283185307), split = noise(S, x, y) > 0.45 ? 0.5 : 1
      return Math.max(shaft, line ** 1.5 * split * 0.8 + 0.1)
    }
  },
  // Cracked stone: plates split by deep crevices, rough faces (stone-skinned giants).
  cracked(s) {
    const Q = pts(8, s, 0.95), N = lat(16, s + 1), F = octaves(8, s + 2, 3)
    return (x, y) => { const c = cells(Q, x, y, C), crack = smooth((c.f2 - c.f1) / (0.07 + 0.04 * noise(N, x, y))); return crack * (0.7 + fbm(F, x, y) * 0.25 + c.id * 0.1) }
  }
}

/**
 * A tileable detail map. kind: one of DETAILS. size: pixels per side, a power of two. strength: normal steepness.
 * Returns { kind, size, height: Float32Array, normal: Uint8Array RGBA (xyz tangent-space normal, a = height),
 * cavity: Uint8Array (0 deep crevice .. 255 open) }. Cached by kind, size, seed and strength.
 */
export function detailMap(kind, { size = 256, seed = 1, strength = 3 } = {}) {
  const key = `${kind}:${size}:${seed}:${strength}`
  if (cache.has(key)) return cache.get(key)
  if (!HEIGHT[kind]) throw new RangeError(`Unknown detail "${kind}". Known: ${DETAILS.join(', ')}`)
  const n = size, height = new Float32Array(n * n), fn = HEIGHT[kind](seed * 7919 | 0)
  let lo = Infinity, hi = -Infinity
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const h = fn(i / n, j / n); height[j * n + i] = h; if (h < lo) lo = h; if (h > hi) hi = h }
  const span = hi - lo || 1
  for (let i = 0; i < n * n; i++) height[i] = (height[i] - lo) / span
  // A wrapped box blur gives the local mean; below it is a crevice.
  const blur = new Float32Array(n * n), tmp = new Float32Array(n * n), r = Math.max(2, n >> 6)
  for (let j = 0; j < n; j++) { let acc = 0; for (let k = -r; k <= r; k++) acc += height[j * n + mod(k, n)]; for (let i = 0; i < n; i++) { tmp[j * n + i] = acc / (2 * r + 1); acc += height[j * n + mod(i + r + 1, n)] - height[j * n + mod(i - r, n)] } }
  for (let i = 0; i < n; i++) { let acc = 0; for (let k = -r; k <= r; k++) acc += tmp[mod(k, n) * n + i]; for (let j = 0; j < n; j++) { blur[j * n + i] = acc / (2 * r + 1); acc += tmp[mod(j + r + 1, n) * n + i] - tmp[mod(j - r, n) * n + i] } }
  const normal = new Uint8Array(n * n * 4), cavity = new Uint8Array(n * n), k = strength * n / 256
  const m = n - 1
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i
    const dx = (height[j * n + ((i + 1) & m)] - height[j * n + ((i - 1) & m)]) * k, dy = (height[((j + 1) & m) * n + i] - height[((j - 1) & m) * n + i]) * k
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1)
    normal[o * 4] = (-dx * l * 0.5 + 0.5) * 255 + 0.5 | 0; normal[o * 4 + 1] = (-dy * l * 0.5 + 0.5) * 255 + 0.5 | 0
    normal[o * 4 + 2] = (l * 0.5 + 0.5) * 255 + 0.5 | 0; normal[o * 4 + 3] = height[o] * 255 + 0.5 | 0
    const cv = 0.75 + (height[o] - blur[o]) * 3
    cavity[o] = (cv < 0 ? 0 : cv > 1 ? 1 : cv) * 255 + 0.5 | 0
  }
  const out = { kind, size: n, height, normal, cavity }
  cache.set(key, out)
  return out
}

/** Forget cached maps. */
export function clearDetailCache() { cache.clear() }
