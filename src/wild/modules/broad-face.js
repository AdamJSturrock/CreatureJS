// The broad thoughtful face of a knuckle-walker or a big forager: a heavy brow bar over close-set
// eyes, a flat face, a broad nose pad with flared nostrils, folds from the nose to the corners of
// a downturned mouth, arcs of skin under the eyes, soft cheek ruffs and, on armoured animals, a
// visor plate overhanging the brow. It turns any short-faced head into one that seems to think.
//
// Distilled from the vaultknuckle. What made that face read: the eyes forward under a bar (not on
// the sides), the nose pad standing off a flat face rather than a snout, the frown folds, and a
// face lit a little lighter than the fur round it.

import { defineModule } from './index.js'
import { clamp } from '../../core/math.js'
import { faceFrame, browShelf, nosePad, faceFolds } from '../../clades/kit/head.js'
import { walks, plateTone } from './body-tools.js'

export default defineModule({
  id: 'broad-face',
  slot: 'head',
  tags: ['face', 'ape', 'forager'],
  fits(d) {
    if (!walks(d)) return 0
    const knuckle = d.limbs?.some(l => l.type === 'knuckle')
    // a knuckle-walker's body plan gives it a short broad skull whatever the inventor first said
    if (!knuckle && !['flat', 'round', 'dome', 'grazer'].includes(d.head?.family)) return 0
    let f = 0.15
    if (knuckle) f = 1
    else if (d.torso?.type === 'hunched') f = 0.7
    if (d.diet === 'omni' || d.diet === 'plant') f += 0.15
    if (d.diet === 'meat') f *= 0.5
    return clamp(f)
  },
  params: {
    brow: [0.8, 1.3],
    nose: [0.8, 1.25],
    folds: [0.6, 1.2],
    ruff: [0, 1.2],
    visor: [0, 1]
  },
  why: d => d.limbs?.some(l => l.type === 'knuckle') ? 'a broad face with eyes forward judges what its hands hold' : 'a heavy brow shades eyes that watch carefully',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head) return {}
    const P = ctx.params, c = faceFrame(b, head), L = c.L
    const eye = b.parts.find(p => p.kind === 'eye' && p.chain === head.id && p.at && p.side > 0)
    const [ex, ey, ez] = eye ? c.local(eye.at) : [0.15, 0.1, 0.7], er = eye ? eye.radius / L : 0.05
    // the brow bar: across both eyes when they are close, one ridge over each when far apart
    browShelf(c, { at: [ex + er * 0.9, ey + er * 1.25, ez + er * 0.3], thick: 0.045 * P.brow, overhang: 0.04 * P.brow, across: ex < 0.24, span: er * 1.3 })
    // the nose pad on the front of the face, its folds running down to the corners of the mouth
    const ny = ey - 0.13, corner = [ex * 1.1, ny - 0.13, Math.min(0.92, ez + 0.12)]
    nosePad(c, { at: [0, ny, 0.93], width: 0.085 * P.nose, height: 0.055 * P.nose, stand: 0.035, nostril: 0.028 * P.nose, lip: ny - 0.12, corner })
    // the mouth corners turned down: a short groove from each corner towards the jaw
    b.pair(s => b.carve({ on: head, shape: 'crease', at: c.P(s * corner[0], corner[1], corner[2]), to: c.P(s * corner[0] * 1.15, corner[1] - 0.07, corner[2] - 0.1), r: 0.012 * L, depth: 0.008 * L * P.folds }))
    faceFolds(c, {
      eye: { at: [ex, ey, ez], r: er * 1.1, count: 2, depth: 0.006 * P.folds },
      cheek: { from: [ex + 0.05, ey - 0.06, ez - 0.06], to: [ex + 0.08, ey - 0.2, ez + 0.12], count: 2, spread: 0.04, depth: 0.007 * P.folds }
    })
    // soft cheek ruffs framing the face
    if (P.ruff > 0.2) b.pair(s => b.part('tuft', { on: head, from: 0.3, to: 0.75, theta: s * 1.8, spread: 0.9, length: 0.22 * L * P.ruff, width: 0.06 * L, count: 18,
      flow: [s * 0.5, -0.6, -0.5], droop: 0.8, lift: 0.3, clump: 0.8, curl: 0.1, rows: 3 }))
    // a visor of armour over the brow on an armoured animal
    const armoured = d.life?.defend === 'armour' || d.hero === 'plates'
    if (armoured || P.visor > 0.7) {
      b.part('plate', { on: head, t: clamp(ez - 0.05, 0.2, 0.85), theta: 0, length: 0.3 * L, width: Math.max(0.5, ex * 3.2) * L, thickness: 0.03 * L, dome: 0.25, keel: 1.4, tilt: 0.4, lift: 0.04,
        shed: 1, point: 0.4, scallop: 0.12, scallops: 3, square: 2.6, cells: 4, wear: 0.5 })
      return { skin: plateTone(d) }
    }
    return {}
  }
})
