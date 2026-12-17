// The ground guard, the last word on every pose: no tail, head, neck, hanging arm or shell
// goes through the ground. It runs after the joint limits, because a tail that bends a little
// past its range looks far better than one buried in a hillside. Legs are planted by the feet
// layer and the trunk is lifted by the body, so this only turns what hangs from them.

import { dot, cross, norm, qAxis, qMul, qInv, qNorm } from '../core/math.js'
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
    if (!leg) guard.push({ c, path: pose.path(...c.joints) })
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
      for (const { c, path } of guard) {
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
        if (!worst) continue
        lift(c.joints[0], worst.p, worst.s.normal, need)
        for (const j of c.joints) pose.fkJoint(j)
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

