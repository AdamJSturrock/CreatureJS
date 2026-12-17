import test from 'node:test'
import assert from 'node:assert/strict'
import { PlanBuilder } from '../src/core/plan.js'
import { Field } from '../src/body/field.js'

// A plain rod along +Z with one primitive on it, at unit scale.
function rod(add) {
  const b = new PlanBuilder()
  const c = b.chain({ name: 'body', points: [[0, 0, -1], [0, 0, 1]], radius: 0.2 })
  add(b, c)
  return b.finish({ size: 2.4, measure: 'length', ground: false })
}

test('box mass is flat sided with rounded edges', () => {
  const plan = rod((b, on) => b.mass({ on, shape: 'box', at: [0, 0, 0], r: [0.5, 0.3, 0.3], round: 0.05, blend: 0.001 }))
  const f = new Field(plan), u = plan.unit
  // Flat face: the same distance across most of the face.
  assert.ok(Math.abs(f.eval(0.5 * u, 0, 0)) < 1e-3)
  assert.ok(Math.abs(f.eval(0.5 * u, 0.2 * u, 0.2 * u)) < 1e-3)
  // Rounded corner: the sharp corner is outside by about round * (sqrt(3) - 1).
  const corner = f.eval(0.5 * u, 0.3 * u, 0.3 * u)
  assert.ok(corner > 0.02 * u && corner < 0.05 * u, `corner ${corner}`)
})

test('capsule mass tapers between its two radii', () => {
  const plan = rod((b, on) => b.mass({ on, shape: 'capsule', at: [0.2, 0, -0.5], to: [0.2, 0, 0.5], r: [0.3, 0.1], blend: 0.001 }))
  const f = new Field(plan), u = plan.unit
  assert.ok(Math.abs(f.eval(0.5 * u, 0, -0.5 * u)) < 2e-3)
  assert.ok(Math.abs(f.eval(0.3 * u, 0, 0.5 * u)) < 2e-3)
  assert.throws(() => rod((b, on) => b.mass({ on, shape: 'capsule', at: [0, 0, 0], r: 0.1 })), /needs `to`/)
})

test('crease cuts a shallow groove that fades at its ends', () => {
  const depth = 0.03, plain = new Field(rod(() => {}))
  const plan = rod((b, on) => b.mass({ on, shape: 'crease', at: [0, 0.2, -0.6], to: [0, 0.2, 0.6], r: 0.05, depth }))
  const f = new Field(plan), u = plan.unit
  assert.equal(plan.masses.length, 0)
  assert.equal(plan.carves.length, 1)
  const cut = f.eval(0, 0.2 * u, 0) - plain.eval(0, 0.2 * u, 0)
  assert.ok(Math.abs(cut - depth * u) < 1e-4, `cut ${cut}`)
  // Nothing beyond its width, nothing at its ends.
  assert.ok(Math.abs(f.eval(0.1 * u, 0.2 * u, 0) - plain.eval(0.1 * u, 0.2 * u, 0)) < 1e-9)
  assert.ok(Math.abs(f.eval(0, 0.2 * u, 0.6 * u) - plain.eval(0, 0.2 * u, 0.6 * u)) < 1e-9)
})

test('unknown shapes throw', () => {
  assert.throws(() => rod((b, on) => b.mass({ on, shape: 'blob', at: [0, 0, 0], r: 0.1 })), /Unknown shape/)
})
