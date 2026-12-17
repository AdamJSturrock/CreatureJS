// Coats out of CreatureJS: strands as curves for tools that take grooms (USD BasisCurves, read by
// Blender, Houdini, Maya and Unreal), ribbons as plain triangles, and hair cards with a baked lock
// atlas for engines that draw neither. All in bind pose, from the same coat field the renderers use.
// No three.js here.

import { strandAt, curvePoint, widthAt, colorAt } from './strand.js'
import { bitrev, hash32, rnd } from './hash.js'

/**
 * Slots of the first `count` strands in level-of-detail order: spread evenly over every patch,
 * the same strands a renderer keeps at that share.
 */
export function strandSlots(coat, share = 1) {
  const out = []
  for (const p of coat.patches) {
    const full = 1 << p.bits, n = Math.min(full, Math.ceil(share * full))
    for (let j = 0; j < n; j++) { const l = bitrev(j, p.bits); if (l < p.slots) out.push(p.slot0 + l) }
  }
  return out
}

/**
 * Strands as polylines. Returns { count, points (per strand), position Float32Array, width (per point, metres),
 * color and normal (the skin's at the root) per strand }.
 * @param {object} coat  from coatField
 * @param {object} [o]   { share 0..1, points per strand, env (see curvePoint), widthScale }
 */
export function strandCurves(coat, { share = 0.25, points = 8, env, widthScale = 1 / Math.max(share, 1e-6) } = {}) {
  const slots = strandSlots(coat, share).filter(s => strandAt(coat, s).length > 0)
  const position = new Float32Array(slots.length * points * 3), width = new Float32Array(slots.length * points), color = new Float32Array(slots.length * 3), normal = new Float32Array(slots.length * 3)
  slots.forEach((slot, i) => {
    const st = strandAt(coat, slot), c = colorAt(st, 0.6, coat.spec.agouti)
    color.set(c, i * 3); normal.set(st.normal, i * 3)
    for (let k = 0; k < points; k++) {
      const s = k / (points - 1), p = curvePoint(st, s, env)
      position.set(p, (i * points + k) * 3)
      width[i * points + k] = Math.min(widthAt(st, s, coat.spec.taper) * widthScale, st.length * 0.3)
    }
  })
  return { count: slots.length, points, position, width, color, normal }
}

/** A groom as USD text (BasisCurves, linear, widths per point, colour per curve). Save as .usda. */
export function toUsda(curves, name = 'fur') {
  const f = x => +x.toFixed(6)
  const pts = [], wid = [], col = []
  for (let i = 0; i < curves.position.length; i += 3) pts.push(`(${f(curves.position[i])}, ${f(curves.position[i + 1])}, ${f(curves.position[i + 2])})`)
  for (const w of curves.width) wid.push(f(w))
  for (let i = 0; i < curves.color.length; i += 3) col.push(`(${f(curves.color[i])}, ${f(curves.color[i + 1])}, ${f(curves.color[i + 2])})`)
  return `#usda 1.0
(
    defaultPrim = "${name}"
    metersPerUnit = 1
    upAxis = "Y"
)

def BasisCurves "${name}"
{
    uniform token type = "linear"
    int[] curveVertexCounts = [${new Array(curves.count).fill(curves.points).join(', ')}]
    point3f[] points = [${pts.join(', ')}]
    float[] widths = [${wid.join(', ')}] (
        interpolation = "vertex"
    )
    color3f[] primvars:displayColor = [${col.join(', ')}] (
        interpolation = "uniform"
    )
}
`
}

/**
 * Strands as flat ribbons facing `toward` (a direction, or a point when `eye` is true), as triangles.
 * minWidth keeps them visible at a given pixel size; skinNormal lights them with the skin's normal at the root.
 * Returns { position, normal, color, along, index }.
 */
export function strandRibbons(coat, { share = 0.25, points = 6, env, toward = [0, 0, 1], eye = false, minWidth = 0, skinNormal = false } = {}) {
  const c = strandCurves(coat, { share, points, env }), n = c.count * points * 2
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), color = new Float32Array(n * 3), along = new Float32Array(n)
  const index = new Uint32Array(c.count * (points - 1) * 6)
  let o = 0
  for (let i = 0; i < c.count; i++) {
    const st = { color: [c.color[i * 3], c.color[i * 3 + 1], c.color[i * 3 + 2]], under: false }
    for (let k = 0; k < points; k++) {
      const q = (i * points + k) * 3, p = [c.position[q], c.position[q + 1], c.position[q + 2]]
      const a = Math.max(0, k - 1), b = Math.min(points - 1, k + 1), qa = (i * points + a) * 3, qb = (i * points + b) * 3
      const t = unit([c.position[qb] - c.position[qa], c.position[qb + 1] - c.position[qa + 1], c.position[qb + 2] - c.position[qa + 2]])
      const v = eye ? unit([toward[0] - p[0], toward[1] - p[1], toward[2] - p[2]]) : unit(toward)
      const side = unit(cross(t, v)), w = Math.max(minWidth, c.width[i * points + k]) * 0.5, s = k / (points - 1)
      const col = colorAt(st, s, coat.spec.agouti), nn = skinNormal ? [c.normal[i * 3], c.normal[i * 3 + 1], c.normal[i * 3 + 2]] : unit(cross(side, t))
      for (const sgn of [-1, 1]) {
        const vi = (i * points + k) * 2 + (sgn > 0 ? 1 : 0)
        position.set([p[0] + side[0] * w * sgn, p[1] + side[1] * w * sgn, p[2] + side[2] * w * sgn], vi * 3)
        normal.set(nn, vi * 3); color.set(col, vi * 3); along[vi] = s
      }
      if (k < points - 1) { const a0 = (i * points + k) * 2; index.set([a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2], o); o += 6 }
    }
  }
  return { position, normal, color, along, index }
}

/**
 * Hair cards: one bent quad strip per clump, its texture a lock from a baked atlas.
 * Returns { position, normal, uv, color, index, atlas: { width, height, rgba } } with `tiles` lock variants in a row.
 */
export function furCards(coat, { share = 0.02, points = 5, tiles = 4, size = 256, env } = {}) {
  const slots = strandSlots(coat, share).filter(s => strandAt(coat, s).length > 0)
  const verts = slots.length * points * 2, position = new Float32Array(verts * 3), normal = new Float32Array(verts * 3)
  const uv = new Float32Array(verts * 2), color = new Float32Array(verts * 3), index = new Uint32Array(slots.length * (points - 1) * 6)
  const clumpWidth = coat.spec.clump * coat.spec.bodyLength
  let o = 0
  slots.forEach((slot, i) => {
    const st = strandAt(coat, slot), tile = hash32(slot) % tiles, side = unit(cross(st.normal, st.dir))
    const w = Math.min(clumpWidth, st.length * 0.8) * 0.5
    for (let k = 0; k < points; k++) {
      const s = k / (points - 1), p = curvePoint(st, s, env), ww = w * (1 - 0.6 * s * s), col = colorAt(st, 0.6, coat.spec.agouti)
      for (const sgn of [-1, 1]) {
        const vi = (i * points + k) * 2 + (sgn > 0 ? 1 : 0)
        position.set([p[0] + side[0] * ww * sgn, p[1] + side[1] * ww * sgn, p[2] + side[2] * ww * sgn], vi * 3)
        normal.set(st.normal, vi * 3); color.set(col, vi * 3)
        uv[vi * 2] = (tile + (sgn > 0 ? 1 : 0)) / tiles; uv[vi * 2 + 1] = s
      }
      if (k < points - 1) { const a0 = (i * points + k) * 2; index.set([a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2], o); o += 6 }
    }
  })
  return { position, normal, uv, color, index, atlas: lockAtlas(coat, { tiles, size }) }
}

/**
 * A lock atlas: `tiles` locks side by side, each a fan of tapered hairs drawn root (v 0) to tip (v 1).
 * RGB is the agouti gain along the hair times a little variation (multiply by the card colour),
 * alpha is coverage.
 */
export function lockAtlas(coat, { tiles = 4, size = 256 } = {}) {
  const W = size * tiles, H = size, rgba = new Uint8Array(W * H * 4), a = coat.spec.agouti
  const acc = new Float32Array(W * H * 2)
  for (let t = 0; t < tiles; t++) {
    const hairs = 90
    for (let h = 0; h < hairs; h++) {
      const seed = hash32(t * 1000 + h + coat.spec.seed), x0 = 0.15 + 0.7 * rnd(seed), bend = (rnd(seed + 1) - 0.5) * 0.25, len = 0.7 + 0.3 * rnd(seed + 2)
      const wave = (rnd(seed + 3) - 0.5) * 0.06, tone = 0.8 + 0.4 * rnd(seed + 4)
      for (let y = 0; y < H * len; y++) {
        const s = y / H / len, x = (x0 + (0.5 - x0) * 0.55 * s * s + bend * s * s + wave * Math.sin(s * 9 + h)) * size + t * size
        const half = Math.max(0.6, size * 0.006 * (1 - 0.85 * s))
        for (let xx = Math.floor(x - half - 1); xx <= Math.ceil(x + half + 1); xx++) {
          if (xx < t * size || xx >= (t + 1) * size) continue
          const cov = Math.max(0, Math.min(1, half + 0.5 - Math.abs(xx + 0.5 - x)))
          if (cov <= 0) continue
          const i = y * W + xx, g = gain(s, a) * tone
          acc[i * 2] = acc[i * 2] * (1 - cov) + g * cov; acc[i * 2 + 1] = 1 - (1 - acc[i * 2 + 1]) * (1 - cov)
        }
      }
    }
  }
  for (let i = 0; i < W * H; i++) {
    const g = Math.min(1, acc[i * 2] * 0.6)
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = Math.round(g * 255); rgba[i * 4 + 3] = Math.round(acc[i * 2 + 1] * 255)
  }
  return { width: W, height: H, rgba }
}

function gain(s, a) {
  const root = a.root + (1 - a.root) * smooth(0, 0.35, s), band = 1 + (a.bandGain - 1) * Math.exp(-(((s - a.band) / a.bandWidth) ** 2)), tip = 1 - (1 - a.tip) * smooth(0.78, 1, s)
  return root * band * tip
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0] }
