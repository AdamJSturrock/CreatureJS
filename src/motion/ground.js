// The ground guard, the last word on every pose: no tail, head, neck, hanging arm or shell
// goes through the ground. It runs after the joint limits, because a tail that bends a little
// past its range looks far better than one buried in a hillside. Legs are planted by the feet
// layer and the trunk is lifted by the body, so this only turns what hangs from them.

import { dot, cross, norm, qAxis, qMul, qInv, qNorm, qRotate } from '../core/math.js'
import { upOf, surfaceAt, underside } from './frame.js'

/** The ground guard layer, for bodies that stand on legs. */
export function createGround(m) {
  const g = m.layer('gait')
  if (!g?.analysis || !m.plan.grounded) return null
  const plan = m.plan, pose = m.pose, legSet = new Set(g.analysis.legs.map(l => l.chain.id)), trunk = plan.joints[0].chain, guard = []
  for (const c of plan.chains) {
    if (c.id === trunk || c.build === 'bones' || ['lid', 'ear', 'eye'].includes(c.role)) continue
    let up = c, leg = false
    while (up && !leg) { leg = legSet.has(up.id); up = plan.chains[up.parent] }
    if (!leg) guard.push({ c, path: pose.path(...c.joints), probes: [] })
  }
  // the far points of horns, fans and other parts carried by a guarded chain, kept on the bone that carries them
  const J = plan.joints
  for (const p of plan.parts) {
    const gch = guard.find(g => g.c.id === p.chain)
    if (!gch || !p.dir) continue
    const c = gch.c, at = p.at ?? (p.t !== undefined ? c.point(p.t) : null)
    if (!at) continue
    let k = 0, best = Infinity
    for (let i = 0; i < c.joints.length - 1; i++) { const q = J[c.joints[i]].pos, e = Math.hypot(at[0] - q[0], at[1] - q[1], at[2] - q[2]); if (e < best) { best = e; k = i } }
    const o = J[c.joints[k]].pos, len = (p.length ?? 0) * (plan.unit ?? 1)
    // a fan spreads either side of its direction, in the plane it lies in
    const turns = p.spread && p.plane ? [0, p.spread / 2, -p.spread / 2] : [0]
    for (const a of turns) {
      const dir = norm(a ? qRotate(qAxis(norm(p.plane), a), p.dir) : p.dir), tip = [at[0] + dir[0] * len, at[1] + dir[1] * len, at[2] + dir[2] * len]
      gch.probes.push({ k, off: [tip[0] - o[0], tip[1] - o[1], tip[2] - o[2]] })
    }
  }
  // with the built body at hand, the surest probes are its own vertices: for each bone the few that hang
  // lowest in bind or reach furthest from the joint, whatever part or bulge they belong to
  if (m.mesh) {
    const mesh = m.mesh, P = mesh.position, owner = new Map()
    for (const g of guard) {
      g.probes = []
      g.c.joints.forEach((j, i) => owner.set(j, { g, k: Math.min(i, g.c.joints.length - 2) }))
    }
    const best = new Map()
    for (let v = 0; v < mesh.count; v++) {
      if (mesh.skinWeight[v * 4] < 0.5) continue
      const j = mesh.skinIndex[v * 4], o = owner.get(j)
      if (!o) continue
      const kj = o.g.c.joints[o.k], q = J[kj].pos, off = [P[v * 3] - q[0], P[v * 3 + 1] - q[1], P[v * 3 + 2] - q[2]]
      const list = best.get(kj) ?? best.set(kj, { g: o.g, k: o.k, low: [], far: [] }).get(kj)
      list.low.push({ y: P[v * 3 + 1], off }); list.far.push({ d: Math.hypot(...off), off })
      if (list.low.length > 12) { list.low.sort((a, b) => a.y - b.y); list.low.length = 4 }
      if (list.far.length > 12) { list.far.sort((a, b) => b.d - a.d); list.far.length = 4 }
    }
    for (const { g, k, low, far } of best.values()) {
      low.sort((a, b) => a.y - b.y); far.sort((a, b) => b.d - a.d)
      for (const e of [...low.slice(0, 3), ...far.slice(0, 2)]) g.probes.push({ k, off: e.off })
    }
  }
  if (!guard.length) return null
  // how far below the ground the end of bone k of chain c is, with the flesh round it (negative when clear)
  const depth = (c, k, up) => {
    const p = pose.worldP(c.joints[k]), r = underside(plan, c)[k]
    const s = surfaceAt(m, p, up, plan.size * 0.3)
    return { p, s, d: r - dot([p[0] - s.point[0], p[1] - s.point[1], p[2] - s.point[2]], s.normal) }
  }
  // turn joint j about the axis that lifts `from` along `n`, by `angle`
  const lift = (j, from, n, angle) => {
    const o = pose.worldP(j), arm = [from[0] - o[0], from[1] - o[1], from[2] - o[2]], axis = cross(arm, n)
    if (Math.hypot(...axis) < 1e-9) return
    const R = qAxis(norm(axis), angle), a = plan.joints[j].parent, Qp = a < 0 ? pose.root.q : pose.worldQ(a)
    pose.set(j, qNorm(qMul(qMul(qInv(Qp), qMul(R, Qp)), pose.get(j))))
  }
  return {
    name: 'ground',
    update() {
      if ((m.state.slack ?? 0) > 0.5 || m.state.airborne > 0.5) return
      const up = upOf(m)
      for (const { c, path, probes } of guard) {
        pose.fkList(path)
        // first lift the whole chain from its root by the steepest angle any point needs
        let need = 0, worst = null
        for (let k = 1; k < c.joints.length; k++) {
          const q = depth(c, k, up)
          if (q.d <= 0) continue
          const o = pose.worldP(c.joints[0]), reach = Math.hypot(q.p[0] - o[0], q.p[1] - o[1], q.p[2] - o[2])
          if (reach < 1e-6) continue
          const a = Math.min(1.2, q.d / reach * 1.1)
          if (a > need) { need = a; worst = q }
        }
        if (worst) {
          lift(c.joints[0], worst.p, worst.s.normal, need)
          for (const j of c.joints) pose.fkJoint(j)
        }
        // the parts it carries: turn the bone that holds each one up until its far point clears
        for (const { k, off } of probes) {
          const j = c.joints[k], o = pose.worldP(j), w = qRotate(pose.worldQ(j), off), p = [o[0] + w[0], o[1] + w[1], o[2] + w[2]]
          const s = surfaceAt(m, p, up, plan.size * 0.3), d = -dot([p[0] - s.point[0], p[1] - s.point[1], p[2] - s.point[2]], s.normal)
          if (d <= 0) continue
          lift(j, p, s.normal, Math.min(1, d / (Math.hypot(...off) || 1) * 1.1))
          for (let i = k; i < c.joints.length; i++) pose.fkJoint(c.joints[i])
        }
        // then any bone that still dips, base first
        for (let k = 1; k < c.joints.length; k++) {
          const q = depth(c, k, up)
          if (q.d <= 0) continue
          const o = pose.worldP(c.joints[k - 1]), reach = Math.hypot(q.p[0] - o[0], q.p[1] - o[1], q.p[2] - o[2])
          if (reach < 1e-6) continue
          lift(c.joints[k - 1], q.p, q.s.normal, Math.min(1.2, q.d / reach * 1.05))
          for (let i = k - 1; i < c.joints.length; i++) pose.fkJoint(c.joints[i])
        }
      }
    }
  }
}

