// Per-vertex colour and surface from the plan. Baseline version: the skin
// module owns this file and will replace the body of paint().
// Output: color (linear rgb) and surface [roughness, glow, detail strength, pattern mask].

import { clamp, lerp, smoothstep } from '../core/math.js'
import { SLOT } from '../body/sink.js'

export const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
export const hex = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map(toLinear)

export const BASE = { dorsal: 0x3f5a5c, flank: 0x7d8f7a, ventral: 0xd9cfb0, limb: 0x2f3f42, accent: 0xe8743b, inner: 0x8a2f3a, hard: 0x2b2522, hardTip: 0xd8c7a2, membrane: 0xc9755a, glow: 0x54f0d8, iris: 0xf0b429 }

export function paint(plan, mesh) {
  const pal = {}
  for (const k in BASE) pal[k] = hex(plan.skin?.palette?.[k] ?? BASE[k])
  const n = mesh.count, color = new Float32Array(n * 3), surface = new Float32Array(n * 4), slotOf = new Uint8Array(n)
  for (const g of mesh.groups) for (let i = g.start; i < g.start + g.count; i++) slotOf[mesh.index[i]] = g.slot
  const tone = (chain, t, theta, out) => {
    const c = plan.chains[chain], d = Math.cos(theta)
    if (c.role === 'leg' || c.role === 'arm' || c.role === 'digit') { const k = smoothstep(0.15, 0.75, t); for (let i = 0; i < 3; i++) out[i] = lerp(lerp(pal.flank[i], pal.dorsal[i], 0.4), pal.limb[i], k); return out }
    const up = smoothstep(0.1, 0.8, d), down = smoothstep(0.15, -0.7, d)
    for (let i = 0; i < 3; i++) out[i] = lerp(lerp(pal.flank[i], pal.dorsal[i], up), pal.ventral[i], down)
    return out
  }
  const A = [0, 0, 0], B = [0, 0, 0]
  for (let v = 0; v < n; v++) {
    const v3 = v * 3, v4 = v * 4, slot = slotOf[v], ao = mesh.field[v4], along = mesh.field[v4 + 3]
    if (slot === SLOT.hard) { for (let i = 0; i < 3; i++) A[i] = lerp(pal.hard[i], pal.hardTip[i], along * along) }
    else if (slot === SLOT.eye) { const r = Math.hypot(mesh.uv[v * 2], mesh.uv[v * 2 + 1]); for (let i = 0; i < 3; i++) A[i] = r < 0.2 ? 0.003 : r < 0.55 ? pal.iris[i] * lerp(1.2, 0.5, r / 0.55) : 0.02 }
    else if (slot === SLOT.membrane) for (let i = 0; i < 3; i++) A[i] = pal.membrane[i]
    else if (slot === SLOT.gel) for (let i = 0; i < 3; i++) A[i] = pal.glow[i]
    else {
      tone(mesh.info[v4], mesh.chainT[v4], mesh.chainT[v4 + 1], A)
      const m = mesh.info[v4 + 2]
      if (m > 0.01) { tone(mesh.info[v4 + 1], mesh.chainT[v4 + 2], mesh.chainT[v4 + 3], B); for (let i = 0; i < 3; i++) A[i] = lerp(A[i], B[i], m) }
      if (mesh.info[v4 + 3] > 0) for (let i = 0; i < 3; i++) A[i] = lerp(A[i], pal.inner[i], 0.75)
    }
    const dark = lerp(0.35, 1, clamp(ao))
    for (let i = 0; i < 3; i++) color[v3 + i] = A[i] * (slot === SLOT.eye ? 1 : dark)
    surface[v4] = slot === SLOT.eye ? 0.06 : slot === SLOT.hard ? 0.35 : 0.65
    surface[v4 + 1] = slot === SLOT.gel ? 1 : 0; surface[v4 + 2] = 1
  }
  return { color, surface }
}
