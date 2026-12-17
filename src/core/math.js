// Small vector helpers on plain arrays. The kernel does not import three.

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t) }
export const smoothstep = (a, b, x) => smooth((x - a) / (b - a))
export const remap = (x, a, b, c, d) => c + (d - c) * clamp((x - a) / (b - a))
export const TAU = Math.PI * 2

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = a => Math.sqrt(dot(a, a))
export const dist = (a, b) => len(sub(a, b))
export const norm = a => { const l = len(a); return l > 1e-12 ? scale(a, 1 / l) : [0, 1, 0] }
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
/** The part of `v` at right angles to unit `axis`, normalised. */
export function perp(v, axis) {
  const p = mad(v, axis, -dot(v, axis))
  if (len(p) > 1e-5) return norm(p)
  return perp(Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], axis)
}

/** Interpolate a list of numbers at t in [0, 1], smooth and without overshoot. */
export function sampleList(list, t) {
  if (typeof list === 'number') return list
  const n = list.length - 1
  if (n <= 0) return list[0]
  const x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i
  const p0 = list[Math.max(0, i - 1)], p1 = list[i], p2 = list[i + 1], p3 = list[Math.min(n, i + 2)]
  let m1 = (p2 - p0) / 2, m2 = (p3 - p1) / 2
  const d = p2 - p1
  if (d * m1 <= 0) m1 = 0; else if (Math.abs(m1) > 3 * Math.abs(d)) m1 = 3 * d
  if (d * m2 <= 0) m2 = 0; else if (Math.abs(m2) > 3 * Math.abs(d)) m2 = 3 * d
  const f2 = f * f, f3 = f2 * f
  return (2 * f3 - 3 * f2 + 1) * p1 + (f3 - 2 * f2 + f) * m1 + (3 * f2 - 2 * f3) * p2 + (f3 - f2) * m2
}

/** Centripetal-style Catmull-Rom through points, t in [0, 1] by control point. */
export function sampleCurve(points, t) {
  const n = points.length - 1
  if (n <= 0) return points[0].slice()
  const x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i
  const p1 = points[i], p2 = points[i + 1]
  const p0 = points[i - 1] ?? mad(p1, sub(p2, p1), -1), p3 = points[i + 2] ?? mad(p2, sub(p2, p1), 1)
  const out = [0, 0, 0], f2 = f * f, f3 = f2 * f
  for (let k = 0; k < 3; k++)
    out[k] = 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f2 +
      (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f3)
  return out
}

// Quaternions as [x, y, z, w].
export const qIdentity = () => [0, 0, 0, 1]
export function qAxis(axis, angle) {
  const s = Math.sin(angle / 2)
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}
export function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
}
export const qInv = q => [-q[0], -q[1], -q[2], q[3]]
export function qNorm(q) { const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l] }
export function qRotate(q, v) {
  const [x, y, z, w] = q
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0])
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]
}
/** Shortest rotation taking unit a onto unit b. */
export function qFromTo(a, b) {
  const d = dot(a, b)
  if (d < -0.999999) return [...perp([1, 0, 0], a), 0]
  const c = cross(a, b)
  return qNorm([c[0], c[1], c[2], 1 + d])
}
export function qSlerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const s = d < 0 ? -1 : 1; d *= s
  let u = 1 - t, v = t * s
  if (d < 0.9995) { const o = Math.acos(d), i = 1 / Math.sin(o); u = Math.sin(u * o) * i; v = Math.sin(t * o) * i * s }
  return qNorm([a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v, a[3] * u + b[3] * v])
}
/** Euler angles in radians, applied X then Y then Z in parent space. */
export function qEuler(x, y, z) {
  return qMul(qAxis([0, 0, 1], z), qMul(qAxis([0, 1, 0], y), qAxis([1, 0, 0], x)))
}
/** Rotation whose +Z is `forward` and whose +Y is as near `up` as possible. */
export function qLook(forward, up = [0, 1, 0]) {
  const z = norm(forward), y = perp(up, z), x = cross(y, z)
  const t = x[0] + y[1] + z[2]
  let q
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4] }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s] }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s] }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s] }
  return qNorm(q)
}
