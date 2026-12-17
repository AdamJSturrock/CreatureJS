// Skin charts: coordinates round and along each chain, square cells everywhere.
// See docs/SURFACE.md. u is turns round the chain times K, v is distance along
// over the local circumference, summed from the base, times K.

const STEPS = 96

/** Circumference of an elliptical section, Ramanujan's approximation. */
function girth(r, w, h) {
  const a = r * w, b = r * h, q = ((a - b) / (a + b)) ** 2
  return Math.PI * (a + b) * (1 + 3 * q / (10 + Math.sqrt(4 - 3 * q)))
}

/**
 * Per-chain chart scales for a plan: K, flow and a table of v along t.
 * reference = 0.14 * plan.bodyLength, so a unit of chart is about the same patch of skin everywhere.
 */
export class Charts {
  constructor(plan) {
    this.plan = plan
    const ref = 0.14 * (plan.bodyLength ?? plan.size ?? 1)
    this.K = []; this.flow = []; this.v = []; this.C = []
    for (const c of plan.chains) {
      const C = [], P = []
      for (let i = 0; i <= STEPS; i++) { const t = i / STEPS; C.push(girth(c.radiusAt(t), c.widthAt(t), c.heightAt(t))); P.push(c.point(t)) }
      const top = Math.max(...C), K = Math.max(1, Math.round(top / ref)), floor = top * 0.12
      // v grows by arc length over circumference. Near a pointed tip the circumference is held up, so v stays finite.
      const v = [0]
      for (let i = 1; i <= STEPS; i++) {
        const a = P[i - 1], b = P[i], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        v.push(v[i - 1] + len / Math.max(floor, (C[i - 1] + C[i]) / 2))
      }
      // Trunks, necks, heads and tails: a map's down points at the tail. Limbs: towards the tip.
      const axial = ['spine', 'neck', 'head', 'tail', 'jaw', 'trunk'].includes(c.role)
      const d = [0, 1, 2].map(k => P[STEPS][k] - P[0][k]), forward = d[2] / (Math.hypot(...d) || 1)
      this.K.push(K); this.v.push(v); this.C.push(C.map(x => Math.max(floor, x)))
      this.flow.push(axial && forward > 0 ? -1 : 1)
    }
  }

  /** [u, v] on chain c at parameter t and angle theta, `over` metres past the end (negative before the base). */
  at(c, t, theta, over = 0) {
    const K = this.K[c], x = Math.min(1, Math.max(0, t)) * STEPS, i = Math.min(STEPS - 1, Math.floor(x)), f = x - i, V = this.v[c], C = this.C[c]
    let v = V[i] + (V[i + 1] - V[i]) * f
    if (over) v += over / (over > 0 ? C[STEPS] : C[0])
    return [theta / (2 * Math.PI) * K, v * K]
  }
}
