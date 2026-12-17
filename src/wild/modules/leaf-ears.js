// Leaf ears: one or two pairs of big veined pinnae from the back of the crown, each a membrane
// stretched between two rim chains either side of a midrib, furred at the root. Distilled from the
// tuftling. They suit small, warm-country, night-active or hearing animals (Allen's rule: hot
// places grow big thin ears to shed heat; quiet hunters and prey hear with them).
//
// Rules that make it work on any head:
//  - size from the skull, and never count towards body length (ignoreSize), or a big ear shrinks the animal
//  - the root sits on the skin of the crown, found with skinHit, so it never floats on a narrow skull
//  - one bone per ear: springs swing the whole leaf, the rim and midrib follow it rigidly
//  - the leaf faces sideways and is pointed: a sine-shaped outline with the widest part 40% along

import { defineModule } from './index.js'
import { headFrame, seat, add, sub, scale, mad, norm, cross, perp } from './frames.js'

const LEGGED = ['quadruped', 'biped', 'centaur', 'flier']

function leaf(b, head, name, n, root, dir, out, { length: L, width: W, curl, rim, fur }) {
  const d = norm(dir), o = norm(perp(out, d)), up = norm(cross(d, o))
  const at = (s, w) => {
    const bow = Math.sin(Math.PI * s) * 0.06 * L, hook = s ** 3 * curl * L * 0.18
    return add(add(add(root, scale(d, s * L)), scale(up, bow - hook)), scale(o, w))
  }
  const half = s => W / 2 * Math.sin(Math.PI * Math.min(1, s ** 0.8)) ** 0.9
  const sl = [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1], rr = [rim * 1.4, rim * 0.8, rim * 0.6, rim * 0.45, rim * 0.25]
  const lead = b.chain({ name: name + n, role: 'ear', build: 'sweep', on: head, at: 0.3, joints: 1, points: sl.map(s => add(at(s, 0), scale(up, half(s)))), radius: rr,
    style: { sides: 5, ignoreSize: true }, limits: [{ max: 0.6, twist: 0.3 }] })
  const trail = b.chain({ name: name + 'Rim' + n, role: 'earRim', build: 'sweep', on: lead, at: 0, joints: 1, points: sl.map(s => sub(at(s, 0), scale(up, half(s)))), radius: rr, style: { sides: 5, ignoreSize: true } })
  const rib = b.chain({ name: name + 'Rib' + n, role: 'earRim', build: 'sweep', on: lead, at: 0, joints: 1, points: sl.map(s => add(at(s, 0), scale(o, 0.03 * W * Math.sin(Math.PI * s)))),
    radius: [rim * 2, rim * 1.3, rim, rim * 0.7, rim * 0.3], style: { sides: 5, ignoreSize: true } })
  b.part('membrane', { on: lead, edges: [{ chain: lead.id }, { chain: rib.id }, { chain: trail.id }], rows: 16, cols: 6, scallop: 0, billow: 0.1, veins: 4, vein: 2.8, thickness: Math.max(0.002, L * 0.004) })
  if (fur > 0.05) for (const c of [lead, trail]) b.part('tuft', { on: c, from: 0, to: 0.32, theta: 0, spread: 3.1, length: [0.05 * L * fur, 0.03 * L * fur], width: 0.009 * L, lift: 0.25, droop: 0.1, clump: 0.5, count: 14, flow: 1 })
  return lead
}

export default defineModule({
  id: 'leaf-ears',
  slot: 'organ',
  tags: ['hearing', 'small', 'warm', 'membrane'],
  fits(d) {
    if (!LEGGED.includes(d.plan) || d.domain === 'sea' || ['insect', 'turret', 'serpent', 'shovel'].includes(d.head?.family)) return 0
    if (d.size > 3) return 0.02
    let f = 0.12
    if (d.life?.sense === 'hearing') f += 0.55
    if (d.life?.active === 'night' || d.life?.active === 'dusk') f += 0.2
    if (d.pace === 'leap') f += 0.35
    if (['desert', 'savanna', 'jungle', 'canyon'].includes(d.life?.home)) f += 0.2
    if (d.diet === 'plant' || d.diet === 'insect' || d.diet === 'omni') f += 0.15
    if (d.size < 0.8) f += 0.15
    if (d.skin?.covering === 'fur') f += 0.15
    if (d.ornaments?.some(o => o.kind === 'horns' || o.kind === 'crest')) f *= 0.3
    return f
  },
  params: {
    length: [1.6, 3.2],   // ear length in skull lengths
    width: [0.24, 0.36],  // leaf breadth as a share of its length
    pairs: { int: [1, 2] },
    lift: [-0.15, 0.45],  // carriage: low and swept back to pricked up
    splay: [0.25, 0.55],  // how far out from the midline
    curl: [0.15, 0.5]     // recurve at the tip
  },
  why: 'big thin ears hear faint sounds and shed heat',
  grow(b, parts, d, ctx) {
    const head = parts.head
    if (!head) return {}
    const p = { length: 2.4, width: 0.3, pairs: 1, lift: 0.1, splay: 0.4, curl: 0.3, ...ctx.params }
    const H = headFrame(head), app = ctx.allo?.appendage ?? 1, young = ctx.allo?.young ?? 0
    const L = H.L * p.length * Math.sqrt(app) * (1 - young * 0.15), fur = d.skin?.covering === 'fur' ? 1 : 0.4
    const ears = []
    b.pair((s, n) => {
      // the root: on the skin of the crown, behind the eyes and out to the side
      const out = norm(add(scale(H.S, s * 0.75), scale(H.U, 0.75)))
      const root = seat(b, [head], H.at(0.24), out, H.R * 0.12, H.L * 2)
      // a furred boss the ear grows from
      b.mass({ on: head, at: root, r: [H.R * 0.32, H.R * 0.36, H.R * 0.42], blend: H.R * 0.25 })
      const lowDir = norm(add(add(scale(H.back, 1), scale(H.S, s * p.splay)), [0, -0.05 + p.lift, 0]))
      ears.push(leaf(b, head, 'earA', n, root, lowDir, [s, 0.25, 0], { length: L, width: L * p.width, curl: p.curl, rim: L * 0.006, fur }))
      if (p.pairs > 1) {
        const r2 = seat(b, [head], H.at(0.3), norm(add(scale(H.S, s * 0.45), scale(H.U, 1))), H.R * 0.12, H.L * 2)
        const hiDir = norm(add(add(scale(H.back, 1), scale(H.S, s * p.splay * 0.75)), [0, 0.36 + p.lift, 0]))
        ears.push(leaf(b, head, 'earB', n, r2, hiDir, [s, 0.1, 0.2], { length: L * 0.72, width: L * 0.72 * p.width * 0.8, curl: p.curl * 1.4, rim: L * 0.005, fur }))
      }
    })
    return { ears }
  }
})
