// Ground that looks the same at every scale: fractal value noise whose bumps are
// a fixed share of their wavelength, so a mite and a colossus each walk on
// hills that suit them. The same function shapes the mesh and the footholds.

const fade = t => t * t * (3 - 2 * t)
function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function value(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi)
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s)
  return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * 2 - 1
}

/**
 * A terrain around an animal of `size` metres. Relief is a share of size, so the
 * creature always meets ground in proportion; `rough` 0 flat to 1 broken.
 */
export function makeTerrain({ size = 1, rough = 0.5, seed = 7 } = {}) {
  const base = size * 6, amp = size * (0.04 + rough * 0.1)
  const height = (x, z) => {
    let h = 0, w = base, a = amp
    for (let o = 0; o < 5; o++) { h += value(x / w + 17.3 * o, z / w - 9.1 * o, seed + o) * a; w *= 0.47; a *= 0.42 }
    return h
  }
  const e = size * 0.02
  return {
    size, height,
    /** Motion's ground: height and normal under (x, z). */
    sample(x, z) {
      const h = height(x, z), dx = (height(x + e, z) - height(x - e, z)) / (2 * e), dz = (height(x, z + e) - height(x, z - e)) / (2 * e)
      const l = Math.hypot(dx, 1, dz)
      return { height: h, normal: [-dx / l, 1 / l, -dz / l] }
    }
  }
}
