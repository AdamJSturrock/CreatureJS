// One continuous level of detail for a coat, from how large it is on screen.
//
// Strands are dropped in a fixed order spread evenly over the body (bit-reversed slots), the rest
// widen so the hair covers the same area, points per strand fall with the square root of the
// share, and a strand that stands for several is shaded as a clump. When hair gets shorter than a
// few pixels the strands give way to silhouette fins, then to the grain relief on the skin alone.
// Every weight below is a smooth function of size, so nothing switches.

/**
 * @param {object} coat         from coatField
 * @param {number} pxPerMetre   pixels per metre at the animal's distance
 * @param {object} [o]
 * @param {number} [o.spacing]  pixels wanted between visible roots (default 1.4)
 * @param {number} [o.budget]   0..1 extra scale on the strand share from the time budget
 * @param {number} [o.points]   most points per strand (default 12)
 * Returns { share, count, widthScale, points, clump, strands, fins, guardPx }
 *   share      0..1 of the strands drawn            count   strands drawn
 *   widthScale how much wider each drawn strand is  points  points per strand
 *   clump      how many strands one drawn strand stands for (shading)
 *   strands    0..1 weight of the strand layer (coverage)   fins  0..1 weight of silhouette fins
 */
export function coatLod(coat, pxPerMetre, { spacing = 1.4, budget = 1, points = 12 } = {}) {
  const guardPx = coat.spec.guard * pxPerMetre, spacingPx = coat.spacing * pxPerMetre
  // strands give way to fins as the guard hair falls from 5 to 2.2 pixels long
  const strands = smooth(2.2, 5, guardPx), fins = smooth(0.6, 1.6, guardPx) * (1 - smooth(5, 9, guardPx))
  let share = Math.min(1, (spacingPx / spacing) ** 2) * budget
  share = Math.max(share, Math.min(1, 64 / coat.strands)) * (strands > 0 || fins > 0 ? 1 : 0)
  const count = Math.round(share * coat.strands)
  const widthScale = 1 / Math.max(share, 1e-6)
  return {
    share, count, widthScale, strands, fins, guardPx,
    points: Math.max(3, Math.min(points, Math.round(points * Math.sqrt(share)), Math.round(guardPx / 3) + 2)),
    clump: widthScale
  }
}

/** Pixels per metre at distance d for a perspective camera. */
export function pxPerMetre(distance, fovDeg, heightPx) {
  return heightPx / (2 * Math.max(1e-6, distance) * Math.tan(fovDeg * Math.PI / 360))
}

/**
 * Steer the strand share so the measured GPU time of all coats stays inside the budget.
 * Call update() once per frame with the last measured milliseconds (or null when unknown).
 */
export class TimeBudget {
  constructor(ms = 4) { this.ms = ms; this.scale = 1; this.seen = 0 }
  update(measured) {
    if (!(measured > 0)) return this.scale
    this.seen = this.seen ? this.seen * 0.85 + measured * 0.15 : measured
    // strand time is close to linear in the share; move a little each frame so it never pumps
    const want = this.scale * this.ms / this.seen
    this.scale = Math.min(1, Math.max(0.02, this.scale + (want - this.scale) * 0.08))
    return this.scale
  }
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
