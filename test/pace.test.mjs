import test from 'node:test'
import assert from 'node:assert/strict'
import { Pace } from '../studio/pace.js'

// Runs a pretend screen: `fps(ratio)` says how fast it draws at a pixel ratio.
function run(fps, seconds, o = {}) {
  const set = [], p = new Pace({ setPixelRatio: r => set.push(r) }, { ratio: 2, ...o })
  let now = 0
  while (now < seconds * 1000) { now += 1000 / fps(p.ratio); p.tick(now) }
  return { p, set }
}

test('a smooth picture is left alone', () => assert.deepEqual(run(() => 60, 30).set, []))
test('a slow card draws fewer pixels until it is smooth', () => {
  const { p } = run(r => Math.min(60, 100 / (r * r)), 60)
  assert.ok(p.ratio < 1.5 && p.fps >= 48, `${p.ratio} at ${p.fps}`)
})
test('a screen held at 30 gets its full picture back', () => {
  const { p, set } = run(() => 30, 60)
  assert.equal(p.ratio, 2); assert.equal(set.length, 2)
})
test('a hidden tab does not count as slow', () => {
  const set = [], p = new Pace({ setPixelRatio: r => set.push(r) }, { ratio: 2 })
  for (let i = 1; i < 40; i++) p.tick(i * 1000)
  assert.deepEqual(set, [])
})
