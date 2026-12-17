// A radial animal with no spine: a vaulted turret head on a ring of thick boneless arms. On land the
// arms that face out to the sides arch high and drop to flared, webbed feet, and the rest are held up
// in curling S-lashes; in water every arm hangs and curls under a drifting dome. Distilled from the
// lashwalker: proportions in mantle diameters D (the hub stands about 1.2 D up), arms that keep their
// girth to the ankle, sucker rows that follow each arm's inner side round its curl, webs between the
// roots, a warty cap that flows into a narrower face, and small hooded bar-pupil eyes under fat brows.
// The kit's tentacle limb thins to a noodle and its turret head is a bowl; both are replaced here.

import { defineModule } from './index.js'
import { add, sub, scale, mad, norm, cross, dot, mix, lerp, clamp, qLook } from '../../core/math.js'
import { headFrame, cameraEye } from '../../clades/kit/head.js'
import { skinHit } from '../../clades/kit/shape.js'

const TAU = Math.PI * 2

// Rotate v about unit axis k by angle a.
function rot(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v)
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]
}

/** A curling arm traced like a turtle: curvature runs from k0 at the base to k1 at the tip. */
export function curl(p, dir, axis, L, n, k0, k1, bias = 2) {
  const out = [p.slice()], step = L / n
  let d = norm(dir)
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, k = lerp(k0, k1, f ** bias)
    d = norm(rot(d, axis, k * step))
    p = mad(p, d, step)
    out.push(p.slice())
  }
  return out
}

/**
 * Suckers in staggered double rows down the oral side of any arm. oral(t) gives that side as a vector;
 * the part takes a theta, so the arm is cut into stretches and each gets the theta its side has there.
 */
export function suckerRows(b, arm, oral, { from = 0.22, to = 0.97, n = 3, size = 1, budget = 400 } = {}) {
  for (let i = 0; i < n; i++) {
    const t0 = lerp(from, to, i / n), t1 = lerp(from, to, (i + 1) / n), t = (t0 + t1) / 2, f = arm.frame(t), o = oral(t)
    const theta = Math.atan2(dot(o, f.side), dot(o, f.up))
    b.part('suckers', { on: arm, from: t0, to: t1, theta, rows: 2, spread: 0.42, cup: 1, sides: 8, region: 'sucker', budget, size: [arm.radiusAt(t0) * 0.42 * size, arm.radiusAt(t1) * 0.42 * size] })
  }
}

export default defineModule({
  id: 'turret',
  slot: 'whole',
  tags: ['radial', 'tentacled', 'cephalopod'],
  fits(d) { return d.plan === 'radial' ? 1 : 0 },
  params: {
    dome: [0.85, 1.3],
    warts: { int: [30, 170] },
    curl: [0.7, 1.35],
    hood: [0.8, 1.4],
    web: [0.12, 0.22],
    reach: [0.9, 1.25],
    cleft: [0, 1],
    mantle: [0, 1]
  },
  why(d) { return d.domain === 'sea' ? 'a soft turret of a head drifts over a ring of curling, sucker-lined arms' : 'it walks on its arms: the side ones arch to webbed feet, the others curl up to feel and grab' },
  grow(b, parts, d, ctx) {
    const P = ctx.params, allo = ctx.allo ?? {}, g = ctx.g ?? (() => 1), asym = ctx.rng('turret/asym'), rng = ctx.rng('turret')
    const sea = d.domain === 'sea', n = clamp(d.body?.arms ?? 6, 3, 8)
    const bulk = g('body.bulk') * Math.sqrt(allo.bulk ?? 1), hs = g('head.size') * (allo.head ?? 1) ** 0.4
    const armL = (d.body?.reach ?? 1.2) / 1.2 * P.reach * g('legs.length') * (allo.limbLength ?? 1) * (1 - (allo.young ?? 0) * 0.2)
    const thick = g('legs.thick') * Math.sqrt(bulk) * (allo.limb ?? 1) ** 0.6
    // proportions in mantle diameters
    const D = 0.54 * hs * bulk, hubY = (sea ? 1.0 : 1.2) * D * (0.85 + 0.15 * armL), rimY = hubY + 0.3 * D
    const capR = [0.58 * D, 0.42 * D * P.dome * (d.body?.dome ?? 1), 0.52 * D]

    const body = b.chain({ name: 'body', role: 'spine', joints: 2, points: [[0, hubY + 0.02 * D, -0.16 * D], [0, hubY + 0.06 * D, 0], [0, hubY + 0.05 * D, 0.15 * D]], radius: [0.28 * D, 0.32 * D, 0.28 * D], width: 1.05, height: 1.15, blend: 0.06 })
    const head = b.chain({ name: 'head', role: 'head', on: body, at: 1, joints: 2, points: [[0, rimY + 0.02 * D, -0.3 * D], [0, rimY + 0.04 * D, 0], [0, rimY - 0.02 * D, 0.26 * D]], radius: [0.2 * D, 0.24 * D, 0.2 * D], width: 1.3, height: 1, blend: 0.08, limits: [{ max: 0.45, twist: 0.6 }, { max: 0.1 }] })
    b.mass({ on: head, at: [0, rimY, -0.02 * D], r: capR, blend: 0.05 })
    b.mass({ on: head, at: [0, rimY - 0.2 * D, 0.06 * D], r: [0.4 * D, 0.3 * D, 0.44 * D], blend: 0.07 })
    // a soft collar round the back and sides of the cap, open at the face, with hollows under it
    b.mass({ on: head, at: [0, rimY - 0.02 * D, -0.12 * D], r: [0.54 * D, 0.035 * D, 0.48 * D], blend: 0.04 })
    b.pair(s => b.carve({ on: head, shape: 'hollow', at: [s * 0.42 * D, rimY - 0.08 * D, -0.1 * D], r: [0.12 * D, 0.06 * D, 0.3 * D], depth: 0.025 * D }))
    // a swimmer may carry its body in a mantle sac that sweeps back and up from the cap, like a squid's
    if (sea && P.mantle > 0.45) {
      const m = (P.mantle - 0.45) / 0.55
      b.mass({ on: head, at: [0, rimY + capR[1] * 0.35, -capR[2] * (0.75 + 0.6 * m)], r: [capR[0] * (0.72 - 0.15 * m), capR[1] * (0.9 - 0.2 * m), capR[2] * (0.7 + 0.7 * m)], rot: qLook(norm([0, 0.35 * m, -1])), blend: 0.08 * D })
      b.pair(s => b.mass({ on: head, at: [s * capR[0] * 0.5, rimY + capR[1] * 0.1, -capR[2] * (1 + 0.9 * m)], r: [0.18 * D, 0.03 * D, 0.24 * D], rot: qLook([s * 0.4, 0, -1]), blend: 0.03 * D }))
    }

    // face: hooded bar-pupil eyes under fat brows, a beard of arm roots climbing under them
    const fr = headFrame(head, { origin: [0, rimY - 0.12 * D, 0], length: D, pitch: 0 })
    const lids = d.head?.temper ?? 0.6, hood = P.hood
    const temper = { cover: lerp(0.2, 0.38, lids), lower: 0.75, tilt: lerp(0, -0.14, lids), arch: lerp(0.8, 0.5, lids), brow: 1.2 * hood }
    const c = { b, P: fr.P, V: fr.V, L: D, head, temper, size: ctx.size, iris: 0.72 }
    const dark = d.life?.sense === 'touch'
    const eR = 0.1 * (dark ? 0.7 : 1) * (allo.eye ?? 1) ** 0.5
    const eyes = b.pair((s, nm) => {
      b.mass({ on: head, shape: 'capsule', at: fr.P(s * 0.05, 0.08, 0.47), to: fr.P(s * 0.36, 0.15, 0.3), r: [0.04 * D * hood, 0.055 * D * hood], blend: 0.05 * D })
      b.mass({ on: head, shape: 'capsule', at: fr.P(s * 0.13, -0.12, 0.42), to: fr.P(s * 0.3, -0.42, 0.3), r: [0.07 * D, 0.11 * D], blend: 0.06 * D })
      const e = cameraEye(c, s, nm, [0.2, 0, 0.42], [0.2, -0.06, 0.98], eR, 'bar')
      // two rings of folds round each socket
      const x = norm(cross([0, 1, 0], e.dir)), up = cross(e.dir, x)
      for (const k of [1.55, 1.95]) for (let j = 0; j < 5; j++) {
        const a0 = j / 5 * TAU + 0.3, a1 = (j + 0.8) / 5 * TAU + 0.3, at = th => mad(mad(mad(e.at, x, Math.cos(th) * k * e.radius), up, Math.sin(th) * k * e.radius * 0.85), e.dir, 0.55 * e.radius)
        b.carve({ on: head, shape: 'crease', at: at(a0), to: at(a1), r: 0.18 * e.radius, depth: 0.08 * e.radius })
      }
      return e
    })
    // a vein cleft up the forehead on some: capsule carves, so its colour stays in the groove
    if (P.cleft > 0.55) {
      const hit = (y, k) => skinHit(b, [head, body], [0, y, 0], [0, k, 1], D)
      const sp = [hit(rimY - 0.1 * D, 0), hit(rimY - 0.04 * D, 0.1), hit(rimY + 0.04 * D, 0.3), hit(rimY + 0.14 * D, 0.5)]
      for (let i = 0; i < 3; i++) b.carve({ on: head, shape: 'capsule', at: sp[i], to: sp[i + 1], r: [0.02 * D * (1 - i * 0.25), 0.02 * D * (1 - (i + 1) * 0.25)], region: 'gill', blend: 0.006 * D })
    }
    // warts packed over the cap, finer towards the rim
    if (P.warts > 0) {
      const kS = allo.ornament ?? 1
      b.part('growths', { on: head, type: 'bead', from: 0, to: 0.9, theta: 0, spread: 2.3, size: [0.026 * D * kS, 0.036 * D * kS, 0.028 * D * kS], count: P.warts, spacing: 1.5, edge: 0.5, jitter: 0.5, budget: 2200 })
    }

    if (d.hero === 'glow') for (let i = 0; i < 9; i++) {
      const a = (i + 0.5) / 9 * TAU
      b.carve({ on: head, at: [Math.sin(a) * 0.5 * D, rimY - 0.035 * D, Math.cos(a) * 0.46 * D - 0.1 * D], r: 0.035 * D, region: 'glow', blend: 0.006 * D })
    }

    // ---- the ring of arms
    const hub = [0, hubY, 0.01 * D], up = [0, 1, 0]
    const walkN = sea ? 0 : Math.min(4, n), lashN = n - walkN
    // walking arms take the four diagonals (or a tripod), lashes the gaps between, front first
    const walkYaw = walkN === 3 ? [1.05, -1.05, Math.PI] : [1.2, -1.2, 2.3, -2.3]
    const walkSide = walkN === 3 ? [1, -1, 1] : [1, -1, 1, -1]
    const limbs = []
    for (let i = 0; i < walkN; i++) {
      const yaw = walkYaw[i] + asym.range(-0.05, 0.05), s = walkSide[i], out = [Math.sin(yaw), 0, Math.cos(yaw)], front = Math.cos(yaw) > 0
      const R = D * armL * asym.range(0.97, 1.03)
      const path = front ? [[0.08, 1.33], [0.46, 1.3], [0.86, 1.16], [1.16, 0.84], [1.32, 0.46], [1.39, 0.17], [1.45, 0.06]]
        : [[0.08, 1.3], [0.36, 1.2], [0.62, 1.0], [0.75, 0.64], [0.79, 0.32], [0.78, 0.13], [0.8, 0.06]]
      const k = hubY / (1.2 * D)
      const pts = path.map(([r, y]) => [hub[0] + out[0] * r * R, Math.max(0.06 * D, y * D * k * 1.2 * 0.86), hub[2] + out[2] * r * R])
      const r0 = 0.15 * D * thick, rad = [1, 0.92, 0.85, 0.8, 0.75, 0.72, 0.86].map(f => r0 * f)
      const nm = `arm${i + 1}${s > 0 ? '.L' : '.R'}`
      const arm = b.chain({ name: nm, role: 'leg', order: front ? 0 : 2, on: body, at: front ? 0.85 : 0.15, joints: 6, points: pts, radius: rad, width: 1.05, height: 0.94, blend: 0.08, soft: 1, limits: [{ max: 0.6, twist: 0.4 }, { max: 0.55, twist: 0.3 }], style: { kit: 'tentacle' } })
      b.foot(arm, { radius: 0.05 * D, kind: 'pad' })
      b.mass({ on: body, at: [hub[0] + out[0] * 0.2 * R, hubY + 0.06 * D, hub[2] + out[2] * 0.2 * R], r: [r0 * 1.2, r0 * 1.15, r0 * 1.5], rot: qLook(out), blend: 0.07 })
      // the ankle flares into a pad with blunt toes and a web fan on the ground
      const tip = pts[pts.length - 1], side = [out[2], 0, -out[0]]
      b.mass({ on: arm, at: [tip[0], 0.06 * D, tip[2]], r: [0.14 * D, 0.06 * D, 0.14 * D], blend: 0.05 })
      for (const j of [-1, -0.35, 0.35, 1]) { const dd = norm(add(out, scale(side, j * 1.6))); b.mass({ on: arm, at: [tip[0] + dd[0] * 0.16 * D, 0.04 * D, tip[2] + dd[2] * 0.16 * D], r: [0.06 * D, 0.045 * D, 0.09 * D], rot: qLook(dd), blend: 0.035 }) }
      b.part('fan', { on: arm, at: [tip[0], 0.025 * D, tip[2]], dir: out, width: side, length: 0.3 * D, spread: 2.5, rays: 4, scallop: 0.35, pleat: 0.03, cup: 0, thickness: 0.006, ruffle: 0.05 })
      const centre = [0, hubY * 0.5, 0], fwd = [0, 0, front ? 1.1 : -0.2]
      suckerRows(b, arm, t => norm(add(norm(sub(centre, arm.point(t))), fwd)), { from: 0.3, size: 1, budget: 380 })
      limbs.push({ chain: arm, job: 'leg' })
    }
    // lashes: held up and curled on land, hanging and coiling under a swimmer
    const lashYaws = []
    for (let i = 0; i < lashN; i++) lashYaws.push(walkN ? [0, Math.PI * 0.55, -Math.PI * 0.55, Math.PI][i % 4] + asym.range(-0.15, 0.15) : (i / lashN) * TAU + asym.range(-0.1, 0.1))
    const L0 = D * armL * (sea ? 2.1 : 1.75)
    lashYaws.forEach((yaw, i) => {
      const out = [Math.sin(yaw), 0, Math.cos(yaw)], s = out[0] >= 0 ? 1 : -1
      // on land: rise, then hook; at sea: fall, then coil
      const trail = sea ? 0.6 + 0.5 * rng.next() : 0
      const d0 = sea ? norm(add(add(scale(out, 0.7), [0, -0.5, 0]), [0, 0, -trail])) : norm(add(out, [0, 0.35 + 0.4 * rng.next(), 0]))
      // in water every arm curls the same way, in under the body like a skirt; on land each lash picks its own hook
      const ax = norm(cross(d0, up)), k0 = sea ? 0.6 : 1.4 + rng.range(-0.5, 0.5), k1 = (sea ? -8 : -12 * (rng.chance(0.5) ? 1 : -1)) * P.curl / D * 0.54
      const pts = curl([out[0] * 0.14 * D, hubY + 0.05 * D, out[2] * 0.14 * D], d0, ax, L0 * asym.range(0.85, 1.1), 11, k0, k1, 1.8)
      const r0 = 0.12 * D * thick, rad = [1.1, 1, 0.92, 0.84, 0.74, 0.62, 0.5, 0.38, 0.25, 0.12].map(f => r0 * f)
      const lash = b.chain({ name: `lash${i}${Math.abs(out[0]) < 0.2 ? '' : s > 0 ? '.L' : '.R'}`, role: 'tentacle', on: body, at: 0.5, joints: 7, points: pts, radius: rad, width: 1.05, height: 0.94, blend: 0.08, soft: 1, limits: [{ max: 0.7, twist: 0.4 }, { max: 0.6, twist: 0.3 }], style: { kit: 'tentacle', ignoreSize: !sea } })
      b.mass({ on: body, at: mad([out[0] * 0.14 * D, hubY + 0.05 * D, out[2] * 0.14 * D], d0, 0.06), r: [r0 * 1.3, r0 * 1.2, r0 * 1.5], rot: qLook(d0), blend: 0.06 })
      const sign = Math.sign(k1) || 1
      suckerRows(b, lash, t => scale(cross(ax, lash.dir(t)), sign), { from: 0.2, n: 4, budget: 340 })
      limbs.push({ chain: lash, job: 'grasp' })
    })
    // webs between neighbouring roots, all the way round
    const ring = limbs.map(l => l.chain).sort((a, c) => Math.atan2(a.point(0.3)[0], a.point(0.3)[2]) - Math.atan2(c.point(0.3)[0], c.point(0.3)[2]))
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i], B = ring[(i + 1) % ring.length]
      // only between roots that sit side by side; a web across a wide gap is a torn sheet
      const gapA = Math.abs(Math.atan2(A.point(0.3)[0], A.point(0.3)[2]) - Math.atan2(B.point(0.3)[0], B.point(0.3)[2]))
      if (Math.min(gapA, TAU - gapA) < 1.7) b.part('membrane', { on: A, edges: [{ chain: A, from: 0.04, to: P.web }, { chain: B, from: 0.04, to: P.web }], scallop: 0.35, billow: 0.03, veins: 2, vein: 1.2, thickness: 0.02 })
    }

    b.socket('mouth', { on: body, at: [0, hubY - 0.28 * D, 0.02 * D], dir: [0, -1, 0] })
    b.socket('eyes', { on: head, at: mix(eyes[0].at, eyes[1].at, 0.5), dir: [0, 0, 1] })
    b.socket('saddle', { on: head, at: [0, rimY + capR[1], -0.03 * D], dir: [0, 1, 0] })
    b.socket('core', { on: body, at: [0, hubY, 0], dir: [0, 0, 1] })
    const firstLash = limbs.find(l => l.job === 'grasp')
    if (firstLash) b.socket('strike', { on: firstLash.chain, t: 1, dir: firstLash.chain.dir(1) })
    b.focus(fr.P(0, 0, 0.35), 0.35 * D, 2.4)
    b.drive('jet', { chamber: 'head', trail: limbs.map(l => l.chain.name) })
    if (sea) b.drive('drift', { bob: 0.04 })
    else b.info.gait = { style: 'sprawl' }

    const pb = { spine: body, L: 1, type: 'turret', neck: { pos: head.point(1), dir: [0, 0, 1], r: 0.2 * D, t: 1 }, tail: { pos: body.point(0), dir: [0, 0, -1], r: 0.2 * D, t: 0 }, girdle: (t, s) => ({ pos: [s * 0.25 * D, hubY, lerp(-0.15, 0.15, t) * D], t, r: 0.1 * D }) }
    pb.hip = s => pb.girdle(0.1, s); pb.shoulder = s => pb.girdle(0.9, s)
    return {
      body: pb, head, limbs, end: sea ? { ground: false } : { ground: true }, fills: ['torso', 'limb', 'foot', 'neck', 'head', 'tail'], ornaments: 'own',
      skin: { covering: { base: 'hide', roughness: 0.5, clearcoat: 0.35 }, pattern: d.skin?.scheme === 'warning' ? 'spots' : d.life?.defend === 'camouflage' ? 'marbling' : 'rosettes',
        reliefs: [{ map: 'wart', repeat: 4, depth: 0.5, mask: 0 }, { map: 'pore', repeat: 10, depth: 0.3, mask: 1 }, { map: 'fold', repeat: 3, depth: 0.4, mask: 2 }] }
    }
  }
})
