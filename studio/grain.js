// One small tiling picture that stands in for noise worked out per pixel:
// red is soft noise, green is the distance to the nearest of a scatter of points.
// Reading it costs a fraction of computing it, and it blurs with distance instead of shimmering.

import { DataTexture, RGBAFormat, UnsignedByteType, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three'

/** Noise cells across one tile: sample at `position * frequency / CELLS`. */
export const CELLS = 24

const hash = (x, y, k) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const wrap = i => ((i % CELLS) + CELLS) % CELLS, ease = t => t * t * t * (t * (t * 6 - 15) + 10)

export function grainTexture(size = 384) {
  const data = new Uint8Array(size * size * 4), step = CELLS / size
  const slope = (i, j, u, v) => { const a = hash(wrap(i), wrap(j), 1) * Math.PI * 2; return Math.cos(a) * u + Math.sin(a) * v }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = (x + 0.5) * step, py = (y + 0.5) * step, i = Math.floor(px), j = Math.floor(py), u = px - i, v = py - j, a = ease(u), b = ease(v)
    const n = (slope(i, j, u, v) * (1 - a) + slope(i + 1, j, u - 1, v) * a) * (1 - b) + (slope(i, j + 1, u, v - 1) * (1 - a) + slope(i + 1, j + 1, u - 1, v - 1) * a) * b
    let near = 9
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ci = wrap(i + di), cj = wrap(j + dj)
      near = Math.min(near, (di + hash(ci, cj, 2) - u) ** 2 + (dj + hash(ci, cj, 3) - v) ** 2)
    }
    const o = (y * size + x) * 4
    data[o] = Math.max(0, Math.min(255, (n * 0.75 + 0.5) * 255)); data[o + 1] = Math.min(255, Math.sqrt(near) * 255); data[o + 3] = 255
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}
