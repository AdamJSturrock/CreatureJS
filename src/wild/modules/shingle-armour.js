// Shingled armour: rows of thick keratin plates over the back, each laid like a roof tile so its
// free edge laps the plate behind it, with notched worn rims, a keel down the midline that may rise
// into a backward hook, and on animals of hot or dark places a seam of heat glowing under every
// edge. The plates run on over the neck and down the tail, so the armour reads as one carapace and
// never as pads strapped on.
//
// Distilled from the hexhorn: the plates sit low (a lifted plate reads as a saddle), the middle row
// is keeled and widest, the side rows are staggered back by a fifth of a plate so seams never line
// up, the lowest rows only cover the forequarters, and the hooks grow towards the front.

import { defineModule } from './index.js'
import { clamp, lerp, norm } from '../../core/math.js'
import { chainLength, girth, walks, glowHome, plateTone } from './body-tools.js'

export default defineModule({
  id: 'shingle-armour',
  slot: 'armour',
  tags: ['armour', 'plates', 'heavy'],
  fits(d) {
    if (!walks(d) && d?.plan !== 'biped') return 0
    let f = d.plan === 'biped' ? 0.15 : 0.2
    if (d.life?.defend === 'armour') f = 1
    if (d.hero === 'plates') f = 1
    if (d.plan === 'hexapod') f = Math.max(f, 0.55)
    if (d.pace === 'heavy') f += 0.2
    if (d.skin?.covering === 'fur') f *= 0.6
    if (d.ornaments?.some(o => o.kind === 'plates' || o.kind === 'sail')) f *= 0.2
    return clamp(f)
  },
  params: {
    rows: { int: [5, 9] },
    cols: { int: [1, 2] },          // rows of plates down each side, beside the keel row
    size: [0.85, 1.25],
    lift: [0, 0.6],                 // how far each free edge stands off the next plate
    hooks: [0, 1.3],                // keel hooks, growing towards the shoulders
    wear: [0.25, 0.7],
    seams: ['dark', 'dark', 'glow'] // heat in the seams, only where the animal's home asks for it
  },
  why: d => d.life?.defend === 'armour' ? 'overlapping plates turn teeth and claws' : 'a roof of plates sheds blows and sun',
  grow(b, parts, d, ctx) {
    const P = ctx.params, spine = parts.body?.spine
    if (!spine) return {}
    const len = chainLength(spine), orn = ctx.allo?.ornament ?? 1, rows = P.rows, size = P.size
    const glow = P.seams === 'glow' && glowHome(d)
    const plate = (on, t, theta, o) => b.part('plate', {
      on, t: clamp(t, 0.02, 0.98), theta, dome: 0.12, tilt: 0.28 + 0.3 * P.lift, lift: 0.008 + 0.03 * P.lift, square: 2.3, lip: 0.6,
      scallop: 0.24, scallops: 3, wear: P.wear, glow, ...o
    })
    // the trunk: front rows a little bigger, the keel row widest
    for (let i = 0; i < rows; i++) {
      const f = (i + 0.5) / rows, t = lerp(0.05, 0.95, f), plen = len / rows * 1.55 * size * lerp(0.92, 1.1, f)
      const r = girth(spine, t) * 1.15, T = clamp(plen * 0.06, 0.008, 0.03), dt = plen / 2 / len
      const cols = [{ th: 0, half: 0.45, k: 1 }]
      for (let c = 1; c <= P.cols; c++) {
        // the lowest row only over the forequarters, where the back is broad
        if (c === 2 && f < 0.4) continue
        const th = c === 1 ? 0.8 : 1.42, half = c === 1 ? 0.4 : 0.33
        cols.push({ th, half, k: 0.9 - 0.1 * c }, { th: -th, half, k: 0.9 - 0.1 * c })
      }
      for (const C of cols) {
        const side = C.th !== 0, wob = Math.sin(i * 12.99 + C.th * 78.2) * 0.05
        plate(spine, t - (side ? dt * 0.22 : 0), C.th + (side ? wob * 0.3 : 0), {
          length: plen * C.k * (1 + wob), width: C.half * 2.5 * r, thickness: T * (side ? 0.85 : 1),
          keel: side ? 0.5 : 1.2 + P.hooks, point: side ? 0.15 : 0.3, cells: side ? 3 : 4
        })
      }
      if (P.hooks > 0.1) {
        const hl = plen * (0.18 + 0.35 * f * f) * P.hooks * orn, rise = T * 2.2, hr = Math.max(0.006, plen * 0.07)
        b.part('horn', { on: spine, t: clamp(t - dt * 0.7), theta: 0, dir: norm([0, 1, -1.05]), bend: [0, -0.5, -1], length: hl + rise, radius: hr,
          sink: -rise * 0.8 / hr, curve: 1.0, flat: 0.3, keel: 0.5, base: 0.35, ridge: 0, sides: 6, rings: 5, collar: false })
      }
    }
    // on over the neck, smaller towards the head
    if (parts.neck) {
      const nl = chainLength(parts.neck)
      for (const [t, k] of [[0.3, 1], [0.72, 0.85]]) {
        plate(parts.neck, t, 0, { length: nl * 0.5 * size * k, width: girth(parts.neck, t) * 2.4 * k, thickness: clamp(nl * 0.04, 0.01, 0.04), keel: 1.2, point: 0.3, cells: 3 })
      }
    }
    // and down the tail, shrinking to the tip
    if (parts.tail && parts.tail.build !== 'sweep') {
      const tl = chainLength(parts.tail), n = Math.max(2, Math.round(tl / (len / rows) * 0.8))
      for (let i = 0; i < Math.min(n, 6); i++) {
        const t = 0.08 + i * (0.7 / Math.min(n, 6)), r = girth(parts.tail, t)
        if (r < 0.012) break
        plate(parts.tail, t, 0, { length: tl / n * 1.4 * size, width: r * 2.5, thickness: clamp(r * 0.25, 0.006, 0.03), keel: 1.2, point: 0.35, cells: 3, scallops: 2 })
      }
    }
    return { skin: plateTone(d, 0.4, { molten: glow }) }
  }
})
