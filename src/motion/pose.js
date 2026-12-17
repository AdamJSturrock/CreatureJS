// A pose is plain arrays in joint order. Layers write local rotations; fk() turns them into space.

import { qMul, qRotate, qEuler, qNorm } from '../core/math.js'

export class Pose {
  constructor(plan) {
    const n = plan.joints.length
    this.plan = plan
    /** Local rotation per joint, xyzw. Identity is the bind pose. */
    this.q = new Float32Array(n * 4)
    /** Local offset per joint in metres, added to the bind offset. */
    this.p = new Float32Array(n * 3)
    /** Uniform scale of the flesh round a joint. Does not move its children. */
    this.s = new Float32Array(n)
    /** Where the creature's origin is in the world (or in its parent object). */
    this.root = { pos: [0, 0, 0], q: [0, 0, 0, 1] }
    /** 0..1 channels any material or host may read. */
    this.glow = 0; this.blink = 0; this.breath = 0; this.flush = 0
    this.restQ = new Float32Array(n * 4)
    for (let j = 0; j < n; j++) this.restQ.set(plan.rest[j] ? qEuler(...plan.rest[j]) : [0, 0, 0, 1], j * 4)
    this.offset = new Float32Array(n * 3)
    for (const j of plan.joints) { const o = j.parent >= 0 ? plan.joints[j.parent].pos : [0, 0, 0]; this.offset.set([j.pos[0] - o[0], j.pos[1] - o[1], j.pos[2] - o[2]], j.id * 3) }
    /** World rotation and position per joint, filled by fk(). */
    this.Q = new Float32Array(n * 4); this.P = new Float32Array(n * 3)
    this.reset()
  }
  reset() { this.q.set(this.restQ); this.p.fill(0); this.s.fill(1); this.glow = this.blink = this.flush = 0 }
  get(j) { const o = j * 4; return [this.q[o], this.q[o + 1], this.q[o + 2], this.q[o + 3]] }
  set(j, q) { this.q.set(q, j * 4) }
  /** Turn joint j by q in its parent's axes, on top of what earlier layers did. */
  turn(j, q) { this.set(j, qNorm(qMul(q, this.get(j)))) }
  move(j, v) { const o = j * 3; this.p[o] += v[0]; this.p[o + 1] += v[1]; this.p[o + 2] += v[2] }
  worldQ(j) { const o = j * 4; return [this.Q[o], this.Q[o + 1], this.Q[o + 2], this.Q[o + 3]] }
  worldP(j) { const o = j * 3; return [this.P[o], this.P[o + 1], this.P[o + 2]] }

  /** Forward kinematics for all joints, or from joint `from` onwards (parents always come first). */
  fk(from = 0) {
    const { joints } = this.plan
    for (let j = from; j < joints.length; j++) {
      const a = joints[j].parent, o3 = j * 3, off = [this.offset[o3] + this.p[o3], this.offset[o3 + 1] + this.p[o3 + 1], this.offset[o3 + 2] + this.p[o3 + 2]]
      const pq = a < 0 ? this.root.q : this.worldQ(a), pp = a < 0 ? this.root.pos : this.worldP(a), r = qRotate(pq, off)
      this.P.set([pp[0] + r[0], pp[1] + r[1], pp[2] + r[2]], o3)
      this.Q.set(qMul(pq, this.get(j)), j * 4)
    }
    return this
  }
}

/** CPU skinning, for tests and tools/peek. Returns a copy of `mesh` with moved positions and normals. */
export function skinMesh(plan, pose, mesh) {
  const n = mesh.count, position = new Float32Array(n * 3), normal = new Float32Array(n * 3)
  const bind = plan.joints.map(j => j.pos), Q = bind.map((_, j) => pose.worldQ(j)), P = bind.map((_, j) => pose.worldP(j))
  for (let v = 0; v < n; v++) {
    const p = [mesh.position[v * 3], mesh.position[v * 3 + 1], mesh.position[v * 3 + 2]], m = [mesh.normal[v * 3], mesh.normal[v * 3 + 1], mesh.normal[v * 3 + 2]]
    let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0
    for (let k = 0; k < 4; k++) {
      const w = mesh.skinWeight[v * 4 + k]
      if (!w) continue
      const j = mesh.skinIndex[v * 4 + k], s = pose.s[j], o = bind[j]
      const r = qRotate(Q[j], [(p[0] - o[0]) * s, (p[1] - o[1]) * s, (p[2] - o[2]) * s]), t = qRotate(Q[j], m)
      x += w * (P[j][0] + r[0]); y += w * (P[j][1] + r[1]); z += w * (P[j][2] + r[2]); a += w * t[0]; b += w * t[1]; c += w * t[2]
    }
    const l = Math.sqrt(a * a + b * b + c * c) || 1
    position.set([x, y, z], v * 3); normal.set([a / l, b / l, c / l], v * 3)
  }
  return { ...mesh, position, normal }
}
