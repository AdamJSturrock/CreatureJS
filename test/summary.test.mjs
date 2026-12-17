import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, SUMMARY_VERSION } from '../src/genome/summary.js'
import { wild, CLADES } from '../src/index.js'

const keys = ['v', 'name', 'clade', 'size', 'medium', 'moves', 'posture', 'limbs', 'hands', 'diet', 'niche', 'social', 'senses', 'active', 'temper', 'home', 'planet']
test('every wild animal and every clade gives a summary with the promised fields', () => {
  const seen = new Set()
  for (let s = 3000; s < 3060; s++) { const d = wild(s), x = summarize({ clade: 'wild', seed: s, size: d.size }); assert.deepEqual(Object.keys(x), keys); assert.equal(x.v, SUMMARY_VERSION)
    assert.ok(x.size.length > 0 && x.size.height > 0 && x.size.mass > 0, JSON.stringify(x.size)); seen.add(x.posture + ' ' + x.hands) }
  for (const c of CLADES.keys()) assert.deepEqual(Object.keys(summarize({ clade: c, seed: 1 })), keys)
  assert.ok(seen.size >= 3, [...seen].join(', '))
  const lives = [3000, 3001, 3002].map(s => summarize({ clade: 'wild', seed: s }))
  assert.ok(lives.every(x => x.diet && x.home && x.senses.main), JSON.stringify(lives.map(x => [x.diet, x.home, x.senses.main])))
})
test('a summary is plain JSON and the same twice', () => {
  const a = summarize({ clade: 'wild', seed: 704 }), b = summarize({ clade: 'wild', seed: 704 })
  assert.deepEqual(JSON.parse(JSON.stringify(a)), b)
})
