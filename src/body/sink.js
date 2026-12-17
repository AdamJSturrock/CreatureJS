// Collects vertices from every builder into one indexed, skinned mesh.

/** Material slots. One draw group each. */
export const SLOT = { flesh: 0, hard: 1, membrane: 2, eye: 3, gel: 4, strand: 5 }
export const SLOTS = Object.keys(SLOT)

const CH = { position: 3, normal: 3, uv: 2, skinIndex: 4, skinWeight: 4, chainT: 4, info: 4, field: 4, chart: 4, chartFlow: 1, relief: 4 }

/**
 * Per-vertex channels, all plain numbers:
 * position, normal   bind pose, metres
 * uv                 part-local. Eyes: iris disc. Strands: x across, y along. Flesh: unused
 * skinIndex/Weight   joints
 * chainT             [tA, thetaA, tB, thetaB] place along and round the two nearest chains
 * info               [chainA, chainB, mixB, region]  region indexes plan.regions
 * field              [ao 0..1, curvature -1..1, thickness 0..1, along 0 base..1 tip of a part]
 * chart              [uA, vA, uB, vB] skin coordinates on chains A and B (info[0], info[1]), see docs/SURFACE.md.
 *                    u: turns round the chain times K, towards the creature's left. v: distance along over the local
 *                    circumference, from the base, times K. Constant chain pair and no wrap of u inside a triangle.
 *                    B's share is info[2]. Parts may leave it zero
 * chartFlow          +1 when a map's down runs with v (towards the chain tip), -1 against it (trunks: towards the tail)
 * relief             [mask0, mask1, mask2, wet] fades the skin's relief layers, written by the skin; zero from the body
 * part               index into plan.parts, or -1 for flesh
 */
export class Sink {
  constructor(size = 4096) {
    this.count = 0; this.cap = size
    for (const k in CH) this[k] = new Float32Array(size * CH[k])
    this.part = new Int16Array(size)
    this.tris = SLOTS.map(() => [])
    this.slot = 0; this.partId = -1
  }
  grow() {
    this.cap *= 2
    for (const k in CH) { const a = new Float32Array(this.cap * CH[k]); a.set(this[k]); this[k] = a }
    const p = new Int16Array(this.cap); p.set(this.part); this.part = p
  }
  /** s = { joints:[..4], weights:[..4] } or a single joint id. m = { uv, chainT, info, field, chart, flow, relief } */
  vert(p, n, s, m = {}) {
    if (this.count === this.cap) this.grow()
    const i = this.count++, i3 = i * 3, i4 = i * 4
    this.position[i3] = p[0]; this.position[i3 + 1] = p[1]; this.position[i3 + 2] = p[2]
    this.normal[i3] = n[0]; this.normal[i3 + 1] = n[1]; this.normal[i3 + 2] = n[2]
    if (m.uv) { this.uv[i * 2] = m.uv[0]; this.uv[i * 2 + 1] = m.uv[1] }
    if (typeof s === 'number') { this.skinIndex[i4] = s; this.skinWeight[i4] = 1 }
    else for (let k = 0; k < s.joints.length && k < 4; k++) { this.skinIndex[i4 + k] = s.joints[k]; this.skinWeight[i4 + k] = s.weights[k] }
    if (m.chainT) this.chainT.set(m.chainT, i4)
    if (m.info) this.info.set(m.info, i4)
    if (m.chart) this.chart.set(m.chart, i4)
    if (m.flow) this.chartFlow[i] = m.flow
    if (m.relief) this.relief.set(m.relief, i4)
    const f = m.field
    this.field[i4] = f ? f[0] ?? 1 : 1; this.field[i4 + 1] = f?.[1] ?? 0; this.field[i4 + 2] = f?.[2] ?? 0.5; this.field[i4 + 3] = f?.[3] ?? 0
    this.part[i] = this.partId
    return i
  }
  tri(a, b, c, slot = this.slot) { this.tris[slot].push(a, b, c) }
  quad(a, b, c, d, slot = this.slot) { this.tris[slot].push(a, b, c, a, c, d) }
  finish() {
    const n = this.count, out = { count: n, groups: [] }
    for (const k in CH) out[k] = this[k].slice(0, n * CH[k])
    out.part = this.part.slice(0, n)
    const total = this.tris.reduce((s, t) => s + t.length, 0)
    out.index = new (n > 65535 ? Uint32Array : Uint16Array)(total)
    let o = 0
    this.tris.forEach((t, slot) => { if (t.length) { out.index.set(t, o); out.groups.push({ slot, start: o, count: t.length }); o += t.length } })
    out.triangles = total / 3
    return out
  }
}
