import test from 'node:test'
import assert from 'node:assert/strict'

// A pretend Worker: the first `broken` of them fail to start, the rest answer.
let broken = 0, made = 0
globalThis.Worker = class {
  constructor() { this.bad = made++ < broken; if (this.bad) setTimeout(() => this.onerror?.({ message: 'a file did not arrive' }), 5) }
  postMessage(job) { if (!this.bad) setTimeout(() => this.onmessage?.({ data: { id: job.id, answer: job.genome.seed } }), 10) }
  terminate() { this.onmessage = this.onerror = null }
}
const { Builder } = await import('../studio/builder.js')
const ask = async n => { broken = n; made = 0; const b = new Builder(4); const warn = console.warn; console.warn = () => {}; try { return { b, got: await Promise.all([1, 2, 3].map(seed => b.send({ type: 'build', genome: { clade: 'hexhorn', seed }, quality: 'far', lane: 'l' + seed }))) } } finally { console.warn = warn } }

test('jobs waiting on a worker that never started are sent again', async () => {
  const { got } = await ask(1)
  assert.deepEqual(got.map(g => g.answer), [1, 2, 3]); assert.equal(made, 8)
})
test('when the second pool fails too, the main thread grows the bodies', async () => {
  const { b, got } = await ask(99)
  assert.equal(b.workers.length, 0); assert.ok(got.every(g => g.triangles > 500))
})
