// Checks that a mouth works: open it to its full gape and look at what moves.
//
//   import { mouthCheck } from './mouths/check.js'
//   const { pass, fails, numbers } = mouthCheck(plan, buildBody(plan, 'herd'))
//
// An animal with a head must have a mouth (a jaw chain), and every jaw must say how far it opens
// (style.gape). A hinged jaw must also:
//   - be one piece with its lower lip: in front of the corner, no skin is shared between jaw and skull
//   - fold at the corners instead of tearing: at full gape the cheek may stretch smoothly, but no
//     edge round the mouth stretches past four times its length (a seam where skin tears), and few
//     past two and a half
//   - have a tongue and a throat (a dark 'mouth' region) inside it
//   - have teeth that sit in gums, or their stand-in: beak, baleen, mandible
//   - close without the teeth of one jaw passing through those of the other

import { qEuler, qRotate, sub, add, scale, dot, norm, qAxis } from '../../../core/math.js'
import { Pose, skinMesh } from '../../../motion/pose.js'

const STAND_IN = ['beak', 'baleen', 'mandible', 'molars']

/**
 * Judge the mouth of a grown plan. mesh (optional) is its built body; without it the checks that
 * need flesh (lip, corners) are left out.
 * Returns { pass, fails: [string], numbers }.
 */
export function mouthCheck(plan, mesh) {
  const fails = [], num = {}
  const head = plan.chains.find(c => c.role === 'head')
  const jaws = plan.chains.filter(c => c.role === 'jaw')
  if (!head) return { pass: true, fails, numbers: num }
  if (!jaws.length) return { pass: false, fails: ['a head with no mouth'], numbers: num }
  for (const j of jaws) if (typeof j.style?.gape !== 'number') { fails.push(`jaw ${j.name} does not say how far it opens (style.gape)`); break }
  const main = jaws.find(j => j.name === 'jaw')
  const hard = plan.parts.filter(p => p.kind === 'tooth' && (p.chain === head.id || jaws.some(j => j.id === p.chain)))
  const stand = plan.parts.some(p => STAND_IN.includes(p.kind)) || jaws.some(j => j.style?.mandible)
  num.teeth = hard.length
  if (!hard.length && !stand) fails.push('no teeth and nothing in their place (beak, baleen, mandible)')
  const bare = hard.filter(p => !p.collar || p.collar.region !== 'gum').length
  if (bare) fails.push(`${bare} teeth stand bare, with no gum`)
  if (main) {
    if (!plan.chains.some(c => c.role === 'tongue' && plan.chains[c.parent]?.role === 'jaw')) fails.push('no tongue')
    const mouthRegion = plan.regions.indexOf('mouth')
    if (mouthRegion < 0 || !plan.carves.some(k => k.region === mouthRegion)) fails.push('no throat or palate: nothing inside is dark')
    const clash = toothClash(plan, head, main)
    num.clash = clash
    if (clash) fail(`${clash} teeth pass through teeth of the other jaw when it shuts`)
    if (mesh) Object.assign(num, flesh(plan, mesh, head, main, fails))
  }
  function fail(why) { fails.push(why) }
  return { pass: !fails.length, fails, numbers: num }
}

// Upper and lower teeth as capsules, with the jaw shut at rest. A clash is a pair closer than the
// sum of their radii.
function toothClash(plan, head, jaw) {
  const unit = plan.unit ?? 1, base = plan.joints[jaw.joints[0]].pos, rest = plan.rest?.[jaw.joints[0]]
  const q = rest ? qEuler(...rest) : [0, 0, 0, 1]
  const shut = p => add(base, qRotate(q, sub(p, base)))
  const caps = (chain, close) => plan.parts.filter(p => p.kind === 'tooth' && p.chain === chain && p.at && p.dir).map(p => {
    const len = (p.length ?? 0.03) * unit, d = norm(p.dir), a = p.at, b = add(a, scale(d, len * (1 - (p.sink ?? 0.3) * 0.5)))
    return { a: close ? shut(a) : a, b: close ? shut(b) : b, r: (p.radius ?? 0.01) * unit * 0.6 }
  })
  const up = caps(head.id, false), lo = caps(jaw.id, true)
  let n = 0
  for (const u of up) for (const l of lo) if (segDist(u.a, u.b, l.a, l.b) < u.r + l.r) n++
  return n
}

// Open the jaw to its full gape and measure the flesh: skin shared in front of the corner (a lip
// left behind on the skull), and edges stretched round the mouth (a torn corner).
function flesh(plan, mesh, head, jaw, fails) {
  const jj = new Set(jaw.joints), hinge = plan.joints[jaw.joints[0]].pos, chin = jaw.point(1)
  const axisDir = sub(chin, hinge), len = Math.hypot(...axisDir), along = p => dot(sub(p, hinge), axisDir) / (len * len)
  const corner = jaw.style?.corner ?? 0.5, P = mesh.position, n = mesh.count
  const w = new Float32Array(n)
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) if (jj.has(mesh.skinIndex[v * 4 + k])) w[v] += mesh.skinWeight[v * 4 + k]
  let split = 0, near = 0
  for (let v = 0; v < n; v++) {
    if (mesh.part[v] >= 0 || w[v] < 0.02) continue
    near++
    const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], a = along(p)
    // only the lip half of the jaw: skin under the jaw shares with the throat and stretches, as it should
    const f = jaw.frame(Math.min(1, Math.max(0, a))), top = dot(sub(p, f.pos), f.up) > 0
    if (top && a > Math.max(corner + 0.15, 0.25) && a < 1.05 && w[v] > 0.15 && w[v] < 0.85) split++
  }
  const out = { split, jawSkin: near }
  if (near && split / near > 0.03) fails.push(`the lower lip is torn between jaw and skull: ${split} vertices in front of the corner share both`)
  // stretch at full gape against the modelled pose
  const pose = new Pose(plan)
  pose.turn(jaw.joints[0], qAxis(norm(jaw.style.axis ?? [1, 0, 0]), jaw.style.gape ?? 0.75))
  pose.fk()
  const S = skinMesh(plan, pose, mesh).position, I = mesh.index, flesh = mesh.groups.find(g => g.slot === 0)
  if (!flesh) return out
  let edges = 0, over2 = 0, worst = 0, total = 0, sum = 0
  for (let i = flesh.start; i < flesh.start + flesh.count; i += 3) for (let e = 0; e < 3; e++) {
    const x = I[i + e], y = I[i + (e + 1) % 3]
    sum += Math.hypot(P[x * 3] - P[y * 3], P[x * 3 + 1] - P[y * 3 + 1], P[x * 3 + 2] - P[y * 3 + 2]); total++
  }
  const mean = sum / Math.max(1, total)
  for (let i = flesh.start; i < flesh.start + flesh.count; i += 3) for (let e = 0; e < 3; e++) {
    const x = I[i + e], y = I[i + (e + 1) % 3]
    if (Math.abs(w[x] - w[y]) < 0.02 && w[x] < 0.02) continue
    const l = Math.hypot(P[x * 3] - P[y * 3], P[x * 3 + 1] - P[y * 3 + 1], P[x * 3 + 2] - P[y * 3 + 2])
    const d = Math.hypot(S[x * 3] - S[y * 3], S[x * 3 + 1] - S[y * 3 + 1], S[x * 3 + 2] - S[y * 3 + 2]), r = d / Math.max(l, mean * 0.5)
    edges++; if (r > 2.5) over2++; if (r > worst) worst = r
  }
  Object.assign(out, { edges, over2, worst: +worst.toFixed(2) })
  if (worst > 4 || (edges && over2 / edges > 0.03)) fails.push(`the corners tear at full gape: ${over2} edges past 2.5 times, worst ${worst.toFixed(1)}x`)
  return out
}

function segDist(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r)
  let s, t
  if (a < 1e-12 && e < 1e-12) return Math.hypot(...r)
  if (a < 1e-12) { s = 0; t = Math.min(1, Math.max(0, f / e)) } else {
    const c = dot(d1, r)
    if (e < 1e-12) { t = 0; s = Math.min(1, Math.max(0, -c / a)) } else {
      const b = dot(d1, d2), den = a * e - b * b
      s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0
      t = (b * s + f) / e
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)) } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)) }
    }
  }
  return Math.hypot(...sub(add(p1, scale(d1, s)), add(p2, scale(d2, t))))
}
