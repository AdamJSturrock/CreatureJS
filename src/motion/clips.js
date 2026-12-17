// Bake procedural motion into plain joint tracks, for export and for engines
// that want clips. The motion is still solved, never keyframed by hand: the clip
// is a recording of one steady stride.

import { Motion } from './index.js'
import { qMul, qInv, qSlerp } from '../core/math.js'

/**
 * Record one cycle of steady locomotion.
 * opts.gait   'auto' or a gait name ('walk', 'trot', 'gallop', ...); 'idle' or speed 0 records standing
 * opts.speed  m/s, or a gear name of this body ('walk', 'trot', 'run'); default 'walk'
 * opts.fps    samples per second, default 30
 * opts.duration  seconds to record when standing, default 2
 * opts.skip   layers to leave out; default ['life', 'actions'] for strides so they loop cleanly
 * Returns { name, fps, duration, period, gait, speed, times, joints: [{ joint, name, rotation: [x,y,z,w,...], position: [x,y,z,...] }], root: { position: [...], rotation: [...] } }.
 * Rotations and positions are local to each joint's parent, positions include the bind offset.
 * The root track is the creature's origin; set opts.inPlace to remove the forward travel.
 */
export function bakeClip(plan, { gait = 'auto', speed = 'walk', fps = 30, duration = 2, inPlace = false, warm, env, skip } = {}) {
  const idle = gait === 'idle' || speed === 0
  const m = new Motion(plan, { ...env, skip: skip ?? (idle ? [] : ['life', 'actions']) })
  const g = m.gears, v = gait === 'idle' ? 0 : typeof speed === 'string' ? g[speed] ?? 0 : speed
  const input = { velocity: [0, 0, v], heading: 0, gait: gait === 'idle' ? 'auto' : gait }
  const dt = 1 / 120
  // settle into a steady stride
  const settle = warm ?? Math.max(3, 6 * (m.state.period ?? 1))
  for (let t = 0; t < settle; t += dt) m.update(dt, input)
  // start where the stride clock wraps, so the clip loops
  const moving = v > 0 && m.layer('gait')
  if (moving) {
    let last = m.state.phase
    for (let i = 0; i < 2000; i++) { m.update(dt, input); if (m.state.phase < last) break; last = m.state.phase }
  }
  const period = moving ? m.state.period : duration
  const frames = Math.max(2, Math.round(period * fps) + 1), step = period / (frames - 1)
  const n = plan.joints.length, pose = m.pose
  const joints = plan.joints.map(j => ({ joint: j.id, name: j.name, rotation: new Array(frames * 4), position: new Array(frames * 3) }))
  const root = { position: new Array(frames * 3), rotation: new Array(frames * 4) }, times = []
  const start = [...pose.root.pos]
  for (let f = 0; f < frames; f++) {
    if (f) for (let t = 0; t < step - 1e-9; t += Math.min(dt, step - t)) m.update(Math.min(dt, step - t), input)
    times.push(f * step)
    for (let j = 0; j < n; j++) {
      const o4 = j * 4, o3 = j * 3, J = joints[j]
      for (let k = 0; k < 4; k++) J.rotation[f * 4 + k] = pose.q[o4 + k]
      for (let k = 0; k < 3; k++) J.position[f * 3 + k] = pose.offset[o3 + k] + pose.p[o3 + k]
    }
    const p = pose.root.pos
    root.position.splice(f * 3, 3, ...(inPlace ? [p[0] - start[0], p[1], p[2] - start[2] - v * times[f]] : [p[0], p[1], p[2]]))
    root.rotation.splice(f * 4, 4, ...pose.root.q)
  }
  // spread what is left of the seam (springs never repeat exactly) over the cycle, so the clip loops cleanly
  if (moving) {
    const F = frames - 1
    for (const J of joints) {
      const r = J.rotation, a = [r[0], r[1], r[2], r[3]], z = [r[F * 4], r[F * 4 + 1], r[F * 4 + 2], r[F * 4 + 3]]
      const fix = qMul(a, qInv(z))
      for (let f = 1; f <= F; f++) {
        const q = qMul(qSlerp([0, 0, 0, 1], fix, f / F), [r[f * 4], r[f * 4 + 1], r[f * 4 + 2], r[f * 4 + 3]])
        if (f === F) q.splice(0, 4, ...a)
        for (let k = 0; k < 4; k++) r[f * 4 + k] = q[k]
      }
      const p = J.position
      for (let k = 0; k < 3; k++) { const d = p[k] - p[F * 3 + k]; for (let f = 1; f <= F; f++) p[f * 3 + k] += d * f / F }
    }
  }
  return { name: moving ? m.state.gait : 'idle', fps, duration: period, period, gait: m.state.gait, speed: v, times, joints, root }
}
