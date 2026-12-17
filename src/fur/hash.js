// Integer hashes shared by the CPU reference and the GPU kernels. Every function here has a
// twin in gpu.js written in TSL with the same unsigned 32-bit arithmetic, so a strand grows
// the same on every machine and in every renderer.

/** 32-bit integer mix (lowbias32). */
export function hash32(x) {
  x = (x ^ (x >>> 16)) >>> 0
  x = Math.imul(x, 0x7feb352d) >>> 0
  x = (x ^ (x >>> 15)) >>> 0
  x = Math.imul(x, 0x846ca68b) >>> 0
  return (x ^ (x >>> 16)) >>> 0
}

/** Uniform in [0, 1) from an integer, 24 bits. */
export const rnd = x => (hash32(x) & 0xffffff) / 16777216

/** Reverse the low `bits` bits of i. The first n slots in this order are spread evenly over all of them. */
export function bitrev(i, bits) {
  let x = i >>> 0
  x = (((x >>> 1) & 0x55555555) | ((x & 0x55555555) << 1)) >>> 0
  x = (((x >>> 2) & 0x33333333) | ((x & 0x33333333) << 2)) >>> 0
  x = (((x >>> 4) & 0x0f0f0f0f) | ((x & 0x0f0f0f0f) << 4)) >>> 0
  x = (((x >>> 8) & 0x00ff00ff) | ((x & 0x00ff00ff) << 8)) >>> 0
  x = ((x >>> 16) | (x << 16)) >>> 0
  return bits ? x >>> (32 - bits) : 0
}

/** Hash of a 3D integer cell. */
export const cellHash = (x, y, z, seed) => hash32((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ seed) >>> 0)

/**
 * Nearest feature point of a jittered 3D grid with cell size h, searched over the 2x2x2 cells
 * round p. Returns { c: [x, y, z], id } where id identifies the clump.
 */
export function clumpOf(p, h, seed) {
  const fx = p[0] / h - 0.5, fy = p[1] / h - 0.5, fz = p[2] / h - 0.5
  const bx = Math.floor(fx), by = Math.floor(fy), bz = Math.floor(fz)
  let best = Infinity, c = [0, 0, 0], id = 0
  for (let k = 0; k < 8; k++) {
    const ix = bx + (k & 1), iy = by + ((k >> 1) & 1), iz = bz + ((k >> 2) & 1), hh = cellHash(ix, iy, iz, seed)
    const qx = (ix + 0.1 + 0.8 * rnd(hh)) * h, qy = (iy + 0.1 + 0.8 * rnd(hh + 1)) * h, qz = (iz + 0.1 + 0.8 * rnd(hh + 2)) * h
    const d = (qx - p[0]) ** 2 + (qy - p[1]) ** 2 + (qz - p[2]) ** 2
    if (d < best) { best = d; c = [qx, qy, qz]; id = hh }
  }
  return { c, id }
}

/** Smooth value noise in 3D, about -1 to 1. Used for cowlicks; not needed on the GPU. */
export function noise3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  let fx = x - ix, fy = y - iy, fz = z - iz
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz)
  let s = 0
  for (let k = 0; k < 8; k++) {
    const dx = k & 1, dy = (k >> 1) & 1, dz = (k >> 2) & 1
    const v = rnd(cellHash(ix + dx, iy + dy, iz + dz, seed))
    s += v * (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz)
  }
  return s * 2 - 1
}
