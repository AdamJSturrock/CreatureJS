// Tileable relief maps made in code, for skin seen up close: scales, scutes, cracked hide,
// warts, pores, folds, pleats, chitin, facets, fur grain, feather barbs, horn growth and bark.
// Plain typed arrays so they run anywhere; renderers wrap them in textures (see docs/SURFACE.md).
// Every map tiles: noise lattices and cell grids have power-of-two periods and wrap at the edge.
//
// Map orientation, in chart terms: x is u (round the chain), y is v (along it, towards the tip).
// Shingles and scutes have their free edge towards +y; folds run along x; pleats, grain and bark along y.

const cache = new Map()

/** Relief names, see docs/SURFACE.md. */
export const RELIEFS = ['pebble', 'shingle', 'scute', 'cracked', 'wart', 'pore', 'fold', 'pleat', 'chitin', 'facet', 'grain', 'barb', 'growth', 'bark']

/** Features across one tile of each relief (cells, rows or folds), to choose a repeat for an absolute size. */
export const FEATURES = { pebble: 16, shingle: 8, scute: 4, cracked: 12, wart: 8, pore: 64, fold: 6, pleat: 10, chitin: 8, facet: 16, grain: 64, barb: 16, growth: 8, bark: 6, breakup: 4 }

/** How steep each relief's normal is, and how strongly its cavity reads. */
const STRENGTH = { pebble: 4, shingle: 4.5, scute: 3.5, cracked: 6, wart: 4, pore: 2.5, fold: 4, pleat: 3.5, chitin: 2.5, facet: 3, grain: 2, barb: 2.5, growth: 3, bark: 6 }

function hash2(x, y, seed) {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ seed
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15
  return h >>> 0
}
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
const fract = x => x - Math.floor(x)
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x

// Lattices and cell points are built once per map, so the per-pixel work is plain arithmetic.
/** Gradient lattice of px by py cells (powers of two). */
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
const octaves = (p, seed, n, py = p) => Array.from({ length: n }, (_, o) => lat(p << o, seed + o * 131, py << o))
function fbm(L, x, y) {
  let s = 0, a = 1, n = 0
  for (const G of L) { s += noise(G, x, y) * a; n += a; a *= 0.5 }
  return s / n
}
/** Jittered cell points on a px by py grid (powers of two). Cells are square in (x * px, y * py). */
function pts(px, seed, jitter, py = px) {
  const q = { x: new Float32Array(px * py), y: new Float32Array(px * py), id: new Float32Array(px * py), px, py }
  for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) {
    const h = hash2(i, j, seed), o = j * px + i
    q.x[o] = 0.5 + ((h & 1023) / 1023 - 0.5) * jitter; q.y[o] = 0.5 + ((h >>> 10 & 1023) / 1023 - 0.5) * jitter; q.id[o] = (h >>> 20) / 4096
  }
  return q
}
/** Periodic cells: f1, f2 (cell units), id of the nearest, and the offset from its point. */
function cells(Q, x, y, out) {
  const px = Q.px, py = Q.py, mx = px - 1, my = py - 1
  x *= px; y *= py
  const ix = Math.floor(x), iy = Math.floor(y)
  let f1 = 9, f2 = 9, id = 0, ox = 0, oy = 0
  for (let j = -1; j <= 1; j++) {
    const row = ((iy + j) & my) * px
    for (let i = -1; i <= 1; i++) {
      const o = row + ((ix + i) & mx), dx = x - (ix + i + Q.x[o]), dy = y - (iy + j + Q.y[o]), d = dx * dx + dy * dy
      if (d < f1) { f2 = f1; f1 = d; id = Q.id[o]; ox = dx; oy = dy } else if (d < f2) f2 = d
    }
  }
  out.f1 = Math.sqrt(f1); out.f2 = Math.sqrt(f2); out.id = id; out.dx = ox; out.dy = oy
  return out
}

/*
 * Relief makers. Each takes a seed and returns (x, y, o) that writes, for a point of the tile:
 *   o.h  height, 0 deep .. 1 high          o.r  roughness offset, -1 .. 1
 *   o.c  colour (value) offset, -1 .. 1    o.id island id, 0 .. 1        o.t  translucency, 0 .. 1
 */
const A = {}, B = {}, Cc = {}
const MAKERS = {
  // Domed polygonal scales of mixed size, grooves between (lizard flanks, gila backs).
  pebble(s) {
    const Q = pts(16, s, 0.85), W = octaves(4, s + 1, 2), F = lat(64, s + 2)
    return (x, y, o) => {
      const wx = fbm(W, x, y) * 0.012, wy = fbm(W, x + 0.37, y + 0.71) * 0.012
      const c = cells(Q, x + wx, y + wy, A), e = c.f2 - c.f1, groove = smooth(e / 0.2)
      const dome = Math.sqrt(clamp01(1 - (c.f1 / 0.8) ** 2))
      o.h = groove ** 0.55 * (0.55 + 0.35 * dome + 0.1 * c.id) + noise(F, x, y) * 0.025
      o.c = (c.id - 0.5) * 0.22 - (1 - groove) * 0.35 + dome * 0.06
      o.r = (1 - groove) * 0.35 - dome * 0.12
      o.id = c.id; o.t = 0
    }
  },
  // Overlapping scales in staggered rows, keeled, free edge towards +y (snakes, fish, pangolins).
  shingle(s) {
    const n = 8, R = 0.66, F = lat(64, s + 2), W = lat(8, s + 3)
    return (x, y, o) => {
      const X = x * n + noise(W, x, y) * 0.06, Y = y * n
      let best = -1, h = 0, idv = 0, edge = 0, keel = 0
      const row0 = Math.floor(Y)
      // Rows with a smaller index lie on top, so their free edges overlap the next row's bases.
      for (let jr = row0 - 1; jr <= row0 + 1 && best < 0; jr++) {
        const off = (jr & 1) ? 0.5 : 0
        for (let i = -1; i <= 1; i++) {
          const col = Math.floor(X - off) + i, cx = col + 0.5 + off, cy = jr + 0.35
          const dx = X - cx, dy = Y - cy, d = Math.hypot(dx, dy * 0.85)
          if (d > R || dy < -R * 0.75) continue
          best = jr; idv = hash2(((col % n) + n) % n, ((jr % n) + n) % n, s) / 4294967296
          const t = clamp01((dy + R * 0.75) / (R * 1.75))
          edge = smooth((R - d) / 0.12)
          keel = Math.exp(-((dx / 0.07) ** 2)) * t * 0.12
          h = (0.25 + 0.75 * t ** 0.8) * edge + keel
          break
        }
      }
      if (best < 0) { h = 0.05; idv = 0 }
      o.h = h + noise(F, x, y) * 0.015
      o.c = (idv - 0.5) * 0.14 + (edge < 0.9 ? 0.08 * (1 - edge) : 0) - (1 - Math.min(1, h * 2)) * 0.3
      o.r = (1 - edge) * -0.1 + (h < 0.3 ? 0.25 : 0)
      o.id = idv; o.t = 0.05
    }
  },
  // Wide belly plates stacked along the body, each lipped over the next, with a seam now and then.
  scute(s) {
    const n = 4, W = lat(8, s + 1), F = lat(32, s + 2), G = lat(4, s + 4, 64)
    return (x, y, o) => {
      const Y = y * n + noise(W, x, y) * 0.04, row = Math.floor(Y), f = Y - row
      const rise = smooth(f / 0.88) * 0.8 + 0.2, lip = smooth((1 - f) / 0.07)
      const sx = (fract(x + 0.5 + noise(W, x + 0.3, y) * 0.03 + (row & 1) * 0.25) - 0.5) / 0.012, seam = 1 - Math.exp(-sx * sx)
      const crease = noise(G, x, y) * 0.04
      o.h = rise * lip * (0.85 + 0.15 * seam) + crease + noise(F, x, y) * 0.015
      o.id = hash2(((row % n) + n) % n, 0, s) / 4294967296
      o.c = (o.id - 0.5) * 0.08 + (1 - lip) * -0.35 + f * 0.06 - (1 - seam) * 0.15
      o.r = (1 - lip) * 0.25 - f * 0.08
      o.t = 0.08
    }
  },
  // Elephant hide: a criss-cross lattice of deep crevices round bumpy, wrinkled islands, a few long creases across.
  cracked(s) {
    const Small = pts(16, s + 7, 1, 8), Big = pts(4, s, 0.9), W = octaves(4, s + 1, 3), M = octaves(32, s + 9, 2), R = lat(16, s + 11), L = lat(8, s + 13, 4)
    return (x, y, o) => {
      const wx = fbm(W, x, y) * 0.05, wy = fbm(W, x + 0.41, y + 0.23) * 0.05
      // Two families of slanted creases make the diamond lattice; cells break it into islands of uneven size.
      const l1 = fract((x + wx) * 6 + (y + wy) * 4), l2 = fract((x + wx) * 6 - (y + wy) * 4 + 0.5)
      const d1 = Math.min(l1, 1 - l1) * 2, d2 = Math.min(l2, 1 - l2) * 2
      const b = cells(Small, x + wx * 0.7, y + wy * 0.7, B), dc = (b.f2 - b.f1) * 0.5
      const width = 0.07 + 0.05 * noise(R, x, y)
      const g1 = smooth(d1 / width), g2 = smooth(d2 / width), g3 = smooth(dc / (width * 1.2))
      const fade1 = smooth(noise(L, x, y) * 2 + 0.5), fade2 = smooth(noise(L, x + 0.5, y + 0.5) * 2 + 0.5)
      const net = Math.min(1 - (1 - g1) * fade1, 1 - (1 - g2) * fade2, g3)
      const a = cells(Big, x + wx, y + wy, A), crease = smooth((a.f2 - a.f1) / 0.04)
      const wrinkle = fbm(M, x, y)
      const top = 1 - b.f1 * b.f1 * 0.25
      o.h = (0.08 + 0.92 * net ** 0.6) * (0.5 + 0.5 * crease ** 0.7) * top + wrinkle * 0.07
      o.c = -(1 - net) * 0.32 - (1 - crease) * 0.3 + net * top * 0.06 + (b.id - 0.5) * 0.06
      o.r = (1 - net) * 0.2 + (1 - crease) * 0.15
      o.id = b.id; o.t = 0
    }
  },
  // Warts of many sizes, flattened and lumpy, crowded in clusters over a bumpy base (toads, salamanders).
  wart(s) {
    const L1 = pts(4, s, 0.9), L2 = pts(8, s + 1, 0.95), L3 = pts(16, s + 2, 1), L4 = pts(32, s + 4, 1), F = octaves(32, s + 3, 2), D = octaves(16, s + 5, 2), K = lat(4, s + 6)
    return (x, y, o) => {
      let h = 0, top = 0, id = 0
      const crowd = noise(K, x, y) * 0.5 + 0.5, wob = fbm(D, x, y) * 0.18
      const lay = (Q, k, rad, keep) => {
        const c = cells(Q, x, y, A)
        if (c.id > keep * (0.6 + 0.8 * crowd)) return
        const r = rad * (0.55 + 0.6 * c.id), d = c.f1 / r + wob
        if (d >= 1) return
        const dome = (1 - d * d) ** 0.6 * k
        if (dome > h) { h = dome; top = d < 0.3 ? 1 - d / 0.3 : 0; id = c.id }
      }
      lay(L1, 0.8, 0.36, 0.4); lay(L2, 0.6, 0.4, 0.6); lay(L3, 0.42, 0.42, 0.7); lay(L4, 0.25, 0.42, 0.8)
      const base = fbm(F, x, y) * 0.5 + 0.5
      o.h = h * 0.82 + base * 0.18
      o.c = top * 0.1 - (h < 0.04 ? 0.08 : 0) + (id - 0.5) * 0.08
      o.r = -top * 0.15 + (h < 0.04 ? 0.1 : 0)
      o.id = id; o.t = 0.1
    }
  },
  // Fine pores and faint creases (faces, damp skin, gel).
  pore(s) {
    const P = pts(64, s, 1), K = pts(16, s + 1, 0.9), F = octaves(16, s + 2, 3)
    return (x, y, o) => {
      const c = cells(P, x, y, A), k = cells(K, x, y, B)
      const pit = c.id > 0.45 ? smooth(1 - c.f1 / (0.14 + 0.12 * c.id)) : 0
      const crease = 1 - smooth((k.f2 - k.f1) / 0.06)
      o.h = 0.75 + fbm(F, x, y) * 0.2 - pit * 0.45 - crease * 0.12
      o.c = -pit * 0.15 - crease * 0.06
      o.r = pit * 0.2 + crease * 0.05
      o.id = k.id; o.t = 0.15
    }
  },
  // Long soft wrinkles running round the chain (necks, trunks, the insides of joints).
  fold(s) {
    const n = 6, W = lat(4, s, 8), V = lat(8, s + 1, 4), D = lat(8, s + 2, 2), Small = pts(32, s + 5, 0.9), F = lat(64, s + 3)
    return (x, y, o) => {
      const ph = y * n + noise(W, x, y) * 0.6 + noise(V, x, y) * 0.2
      const c = fract(ph), crease = Math.min(c, 1 - c) * 2
      const depth = 0.55 + 0.45 * noise(D, x, y)
      const fine = fract(ph * 2 + 0.5), crease2 = Math.min(fine, 1 - fine) * 2, split = smooth(noise(V, x + 0.5, y + 0.25) * 2)
      let h = 1 - (1 - smooth(crease) ** 0.6) * depth
      h -= (1 - smooth(crease2) ** 0.7) * 0.35 * split
      const r = cells(Small, x, y, A), net = 1 - smooth((r.f2 - r.f1) / 0.1)
      o.h = h - net * 0.08 + noise(F, x, y) * 0.02
      o.c = -(1 - smooth(crease)) * depth * 0.35 + smooth(crease) * 0.05 - net * 0.05
      o.r = (1 - smooth(crease)) * 0.2
      o.id = 0; o.t = 0.1
    }
  },
  // Grooves running along the chain, nearly parallel, now and then merging (whale throats, gill pleats).
  pleat(s) {
    const n = 8, W = lat(2, s, 4), M = lat(4, s + 1, 4), F = lat(64, s + 3), G = lat(32, s + 4, 2)
    return (x, y, o) => {
      const ph = x * n + noise(W, x, y) * 0.12 + noise(G, x, y) * 0.03
      const c = fract(ph), t = Math.min(c, 1 - c) * 2
      const merge = smooth(noise(M, x, y) * 1.6 - 0.2)
      const c2 = fract(ph * 2 + 0.5), t2 = Math.min(c2, 1 - c2) * 2
      const groove = 1 - Math.sqrt(smooth(t / 0.7))
      o.h = 1 - groove * 0.85 - (1 - Math.sqrt(smooth(t2 / 0.7))) * 0.3 * merge + noise(F, x, y) * 0.02
      o.c = -groove * 0.32 + (1 - groove) * 0.04
      o.r = groove * 0.15
      o.id = 0; o.t = 0.12
    }
  },
  // Lacquered chitin: hammered dimples, sparse bristle pits, a faint suture now and then.
  chitin(s) {
    const D = pts(8, s, 0.9), P = pts(32, s + 1, 0.9), S = pts(2, s + 2, 0.85), F = lat(32, s + 3), H = octaves(16, s + 4, 2)
    return (x, y, o) => {
      const d = cells(D, x, y, A), p = cells(P, x, y, B), su = cells(S, x, y, Cc)
      const dimple = (1 - Math.min(1, d.f1 / 0.75) ** 2) * 0.32
      const pit = p.id > 0.72 ? smooth(1 - p.f1 / 0.13) : 0
      const suture = (1 - smooth((su.f2 - su.f1) / 0.02)) * 0.6
      o.h = 0.85 - dimple - pit * 0.35 - suture * 0.25 + fbm(H, x, y) * 0.03 + noise(F, x, y) * 0.01
      o.c = -pit * 0.2 - suture * 0.15 + (d.id - 0.5) * 0.05
      o.r = pit * 0.3 + suture * 0.15 - 0.05 + dimple * 0.3
      o.id = su.id; o.t = 0.12
    }
  },
  // Hexagonal facets, each domed, with sharp seams (compound eyes, faceted carapace).
  facet(s) {
    const n = 16, m = 18, F = lat(32, s + 1)
    return (x, y, o) => {
      const Y = y * m, row = Math.floor(Y)
      let f1 = 9, f2 = 9, idv = 0
      for (let j = row - 1; j <= row + 1; j++) {
        const off = (j & 1) ? 0.5 : 0, X = x * n - off, col = Math.floor(X)
        for (let i = col - 1; i <= col + 1; i++) {
          const dx = (X - (i + 0.5)), dy = (Y - (j + 0.5)) * (m / n) / 0.866
          const d = Math.hypot(dx, dy * 0.866)
          if (d < f1) { f2 = f1; f1 = d; idv = hash2(((i % n) + n) % n, ((j % m) + m) % m, s) / 4294967296 } else if (d < f2) f2 = d
        }
      }
      const seam = smooth((f2 - f1) / 0.12), dome = 1 - f1 * f1 * 1.3
      o.h = seam ** 0.5 * (0.6 + 0.4 * dome) + noise(F, x, y) * 0.01
      o.c = (idv - 0.5) * 0.08 - (1 - seam) * 0.3 + dome * 0.05
      o.r = (1 - seam) * 0.2 - dome * 0.08
      o.id = idv; o.t = 0.1
    }
  },
  // Fur grain: fine strands along y, gathered into soft tufts.
  grain(s) {
    const T = lat(8, s, 4), A1 = lat(128, s + 1, 8), A2 = lat(64, s + 2, 4), A3 = lat(32, s + 4, 2), P = lat(8, s + 3)
    return (x, y, o) => {
      const bend = noise(T, x, y) * 0.03
      const strand = noise(A1, x + bend + noise(P, x, y) * 0.01, y), clump = noise(A2, x + bend * 1.5, y), tuft = noise(A3, x + bend, y)
      o.h = 0.5 + strand * 0.25 + clump * 0.2 + tuft * 0.15
      o.c = strand * 0.1 + clump * 0.06 + tuft * 0.05
      o.r = strand * 0.08
      o.id = tuft * 0.5 + 0.5; o.t = 0.15
    }
  },
  // Feather vane: shaft down the middle, barbs slanting away from it, splits here and there.
  barb(s) {
    const W = lat(8, s), S = lat(16, s + 5, 64), F = lat(128, s + 2, 8)
    return (x, y, o) => {
      const side = x - 0.5, shaft = smooth(1 - Math.abs(side) / 0.025)
      const p = y * 32 + Math.abs(side) * 14 + noise(W, x, y) * 0.5
      const line = 0.5 + 0.5 * Math.cos(p * 6.283185307), split = smooth((noise(S, x, y) - 0.35) * 6)
      const vane = line ** 1.6 * (1 - split * 0.7)
      o.h = Math.max(shaft * 0.9, vane * 0.7 + 0.15) + noise(F, x, y) * 0.03
      o.c = shaft * 0.1 - split * 0.12 + line * 0.04
      o.r = -shaft * 0.15 + split * 0.1
      o.id = 0; o.t = 0.3 * (1 - shaft)
    }
  },
  // Horn and claw keratin: growth rings across, fine fibres along, a chip here and there.
  growth(s) {
    const n = 8, W = lat(4, s, 8), Fi = lat(128, s + 1, 4), Fi2 = lat(64, s + 3, 8), C = pts(4, s + 2, 0.9, 16)
    return (x, y, o) => {
      const ph = y * n + noise(W, x, y) * 0.35, f = fract(ph)
      const ring = f < 0.85 ? f / 0.85 : (1 - f) / 0.15
      const fib = noise(Fi, x, y) * 0.5 + noise(Fi2, x, y) * 0.25
      const ch = cells(C, x, y, A), chip = ch.id > 0.85 ? smooth(1 - ch.f1 / 0.3) * 0.5 : 0
      o.h = 0.4 + ring * 0.4 + fib * 0.18 - chip * 0.12
      o.c = (ring - 0.5) * 0.12 + fib * 0.1 + chip * 0.1
      o.r = (1 - ring) * 0.12 + Math.abs(fib) * 0.05 + chip * 0.2
      o.id = Math.floor(ph) / n % 1; o.t = 0.2
    }
  },
  // Bark: long plates split by deep fissures along y, cross-cracked (stone giants, ancient hides).
  bark(s) {
    const P = pts(8, s, 0.9, 2), X = pts(16, s + 1, 0.9, 8), W = octaves(4, s + 2, 2, 8), F = lat(64, s + 3)
    return (x, y, o) => {
      const wx = fbm(W, x, y) * 0.04
      const p = cells(P, x + wx, y, A), q = cells(X, x + wx * 0.5, y, B)
      const fis = smooth((p.f2 - p.f1) / 0.22), cross = smooth((q.f2 - q.f1) / 0.08)
      o.h = (0.1 + 0.9 * fis ** 0.7) * (0.75 + 0.25 * cross) + noise(F, x, y) * 0.05
      o.c = -(1 - fis) * 0.45 - (1 - cross) * 0.12 + (p.id - 0.5) * 0.1
      o.r = (1 - fis) * 0.25 + 0.05
      o.id = p.id; o.t = 0
    }
  },
  // Break-up for pattern edges (not a relief): organic multi-scale noise, see breakupMap().
  breakup(s) {
    const F = octaves(4, s, 4), C = pts(16, s + 1, 1), G = lat(64, s + 2, 8)
    return (x, y, o) => {
      const n = fbm(F, x, y), c = cells(C, x + n * 0.02, y, A)
      o.h = n * 0.5 + 0.5
      o.c = c.f1
      o.r = noise(G, x, y) * 0.5 + 0.5
      o.id = c.id; o.t = 0
    }
  }
}

const byte = x => (x < 0 ? 0 : x > 1 ? 1 : x) * 255 + 0.5 | 0
const P0 = { h: 0, r: 0, c: 0, id: 0, t: 0 }

/**
 * A tileable relief. name: one of RELIEFS. size: pixels per side, a power of two (default 512).
 * Returns { name, size, features, height: Float32Array,
 *   normal: Uint8Array RGBA (tangent-space normal x, y, height, cavity),
 *   extra: Uint8Array RGBA (roughness offset, value offset, island id, translucency; offsets centred on 128) }.
 * Cached by name, size and seed.
 */
export function reliefMap(name, { size = 512, seed = 1 } = {}) {
  const key = `${name}:${size}:${seed}`
  if (cache.has(key)) return cache.get(key)
  if (!MAKERS[name]) throw new RangeError(`Unknown relief "${name}". Known: ${RELIEFS.join(', ')}`)
  const n = size, fn = MAKERS[name](seed * 7919 | 0), height = new Float32Array(n * n), extra = new Uint8Array(n * n * 4), o = P0
  const rough = new Float32Array(n * n), value = new Float32Array(n * n)
  let lo = Infinity, hi = -Infinity, mr = 0, mv = 0
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    o.h = 0; o.r = 0; o.c = 0; o.id = 0; o.t = 0
    fn((i + 0.5) / n, (j + 0.5) / n, o)
    const k = j * n + i
    height[k] = o.h; if (o.h < lo) lo = o.h; if (o.h > hi) hi = o.h
    rough[k] = o.r; value[k] = o.c; mr += o.r; mv += o.c
    extra[k * 4 + 2] = byte(o.id); extra[k * 4 + 3] = byte(o.t)
  }
  // Offsets average to zero, so a relief seen from far away keeps the skin's colour and gloss.
  mr /= n * n; mv /= n * n
  for (let k = 0; k < n * n; k++) { extra[k * 4] = byte(0.5 + (rough[k] - mr) * 0.5); extra[k * 4 + 1] = byte(0.5 + (value[k] - mv) * 0.5) }
  const span = hi - lo || 1
  for (let i = 0; i < n * n; i++) height[i] = (height[i] - lo) / span
  const normal = new Uint8Array(n * n * 4), m = n - 1, kz = (STRENGTH[name] ?? 3) * n / 256
  // Cavity: 1 on open skin, darker where a point sits below its surroundings (from a wrapped box blur).
  const blur = boxBlur(height, n, Math.max(2, n >> 6))
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o4 = (j * n + i) * 4, k = j * n + i
    const dx = (height[j * n + ((i + 1) & m)] - height[j * n + ((i - 1) & m)]) * kz, dy = (height[((j + 1) & m) * n + i] - height[((j - 1) & m) * n + i]) * kz
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), low = 1 - height[k]
    normal[o4] = byte(-dx * l * 0.5 + 0.5); normal[o4 + 1] = byte(-dy * l * 0.5 + 0.5); normal[o4 + 2] = byte(height[k])
    normal[o4 + 3] = byte(1 - Math.max(0, blur[k] - height[k]) * 3.2 - low * low * 0.3)
  }
  const out = { name, size: n, features: FEATURES[name], height, normal, extra }
  cache.set(key, out)
  return out
}

/** The pattern break-up map: RGBA = organic fbm, cell distance, fine fibrous noise, cell id. Tile it in chart space. */
export function breakupMap({ size = 256, seed = 1 } = {}) {
  const key = `breakup:${size}:${seed}`
  if (cache.has(key)) return cache.get(key)
  const n = size, fn = MAKERS.breakup(seed * 7919 | 0), data = new Uint8Array(n * n * 4), o = P0
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    fn((i + 0.5) / n, (j + 0.5) / n, o)
    const k = (j * n + i) * 4
    data[k] = byte(o.h); data[k + 1] = byte(o.c); data[k + 2] = byte(o.r); data[k + 3] = byte(o.id)
  }
  const out = { name: 'breakup', size: n, features: FEATURES.breakup, data }
  cache.set(key, out)
  return out
}

function boxBlur(src, n, r) {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), m = n - 1, w = 1 / (2 * r + 1)
  for (let j = 0; j < n; j++) {
    let acc = 0
    for (let k = -r; k <= r; k++) acc += src[j * n + (k & m)]
    for (let i = 0; i < n; i++) { tmp[j * n + i] = acc * w; acc += src[j * n + ((i + r + 1) & m)] - src[j * n + ((i - r) & m)] }
  }
  for (let i = 0; i < n; i++) {
    let acc = 0
    for (let k = -r; k <= r; k++) acc += tmp[(k & m) * n + i]
    for (let j = 0; j < n; j++) { out[j * n + i] = acc * w; acc += tmp[((j + r + 1) & m) * n + i] - tmp[((j - r) & m) * n + i] }
  }
  return out
}

// ---- The first-generation detail API, kept for renderers that project in bind space.

/** Old detail names, each served by a relief. */
export const DETAILS = ['pebble', 'overlap', 'wrinkle', 'pores', 'chitin', 'fur', 'barbs', 'cracked']
const OLD = { pebble: 'pebble', overlap: 'shingle', wrinkle: 'cracked', pores: 'pore', chitin: 'chitin', fur: 'grain', barbs: 'barb', cracked: 'cracked' }

/**
 * A tileable detail map in the first format: { kind, size, height, normal: RGBA (x, y, z, height), cavity }.
 * Prefer reliefMap for new code.
 */
export function detailMap(kind, { size = 256, seed = 1 } = {}) {
  const key = `detail:${kind}:${size}:${seed}`
  if (cache.has(key)) return cache.get(key)
  if (!OLD[kind]) throw new RangeError(`Unknown detail "${kind}". Known: ${DETAILS.join(', ')}`)
  const r = reliefMap(OLD[kind], { size, seed }), n = r.size, normal = new Uint8Array(n * n * 4), cavity = new Uint8Array(n * n)
  for (let i = 0; i < n * n; i++) {
    const x = r.normal[i * 4] / 127.5 - 1, y = r.normal[i * 4 + 1] / 127.5 - 1
    normal[i * 4] = r.normal[i * 4]; normal[i * 4 + 1] = r.normal[i * 4 + 1]
    normal[i * 4 + 2] = byte(Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 0.5 + 0.5); normal[i * 4 + 3] = r.normal[i * 4 + 2]
    cavity[i] = r.normal[i * 4 + 3]
  }
  const out = { kind, size: n, height: r.height, normal, cavity }
  cache.set(key, out)
  return out
}

/** Forget cached maps. */
export function clearDetailCache() { cache.clear() }
