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
    this.parents = Int32Array.from(plan.joints, j => j.parent)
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
    const n = this.plan.joints.length
    for (let j = from; j < n; j++) this.fkJoint(j)
    return this
  }
  /** Forward kinematics for a list of joints only, in the order given (parents before children). */
  fkList(list) {
    for (let i = 0; i < list.length; i++) this.fkJoint(list[i])
    return this
  }
  /** World rotation and position of one joint from its parent's. */
  fkJoint(j) {
    const a = this.parents[j], Q = this.Q, P = this.P, o3 = j * 3, o4 = j * 4
    let qx, qy, qz, qw, px, py, pz
    if (a < 0) { const r = this.root.q, t = this.root.pos; qx = r[0]; qy = r[1]; qz = r[2]; qw = r[3]; px = t[0]; py = t[1]; pz = t[2] }
    else { const a4 = a * 4, a3 = a * 3; qx = Q[a4]; qy = Q[a4 + 1]; qz = Q[a4 + 2]; qw = Q[a4 + 3]; px = P[a3]; py = P[a3 + 1]; pz = P[a3 + 2] }
    const off = this.offset, p = this.p, vx = off[o3] + p[o3], vy = off[o3 + 1] + p[o3 + 1], vz = off[o3 + 2] + p[o3 + 2]
    const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx)
    P[o3] = px + vx + qw * tx + qy * tz - qz * ty
    P[o3 + 1] = py + vy + qw * ty + qz * tx - qx * tz
    P[o3 + 2] = pz + vz + qw * tz + qx * ty - qy * tx
    const q = this.q, bx = q[o4], by = q[o4 + 1], bz = q[o4 + 2], bw = q[o4 + 3]
    Q[o4] = qw * bx + qx * bw + qy * bz - qz * by
    Q[o4 + 1] = qw * by - qx * bz + qy * bw + qz * bx
    Q[o4 + 2] = qw * bz + qx * by - qy * bx + qz * bw
    Q[o4 + 3] = qw * bw - qx * bx - qy * by - qz * bz
  }
  /** Joints from the root down to j, parents first. Handy for fkList. */
  path(...ends) {
    const set = new Set()
    for (let j of ends) while (j >= 0 && !set.has(j)) { set.add(j); j = this.parents[j] }
    return Int32Array.from([...set].sort((a, b) => a - b))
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
