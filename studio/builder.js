// A small pool of build workers with promises. Each lane sticks to one worker so
// that lane's newest job always wins. Falls back to building on the main thread
// when module workers are not available.

let seq = 0

export class Builder {
  /** @param {number} [size] workers in the pool */
  constructor(size = Math.max(2, Math.min(4, (navigator.hardwareConcurrency ?? 4) - 1))) {
    this.workers = []
    this.pending = new Map()
    this.lanes = new Map()
    this.next = 0
    this.times = { far: [], herd: [], game: [], hero: [] }
    try {
      for (let i = 0; i < size; i++) {
        const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
        w.onmessage = e => this._done(e.data)
        w.onerror = e => this._fail(e)
        this.workers.push(w)
      }
    } catch (e) {
      console.warn('Studio: build workers unavailable, building on the main thread', e)
      this.workers = []
    }
  }

  _fail(e) {
    console.error('Studio: build worker failed', e.message ?? e)
    // Reject everything sent so far; later jobs go to the main thread.
    for (const [, p] of this.pending) p.reject(new Error(e.message ?? 'Build worker failed'))
    this.pending.clear()
    for (const w of this.workers) w.terminate()
    this.workers = []
  }

  _done(msg) {
    const p = this.pending.get(msg.id)
    if (!p) return
    this.pending.delete(msg.id)
    if (msg.skipped) p.resolve(null)
    else if (msg.error) p.reject(new Error(msg.error))
    else {
      if (msg.ms && p.quality && this.times[p.quality]) { const t = this.times[p.quality]; t.push(msg.ms.mesh + msg.ms.paint + msg.ms.grow); if (t.length > 8) t.shift() }
      p.resolve(msg)
    }
  }

  _worker(lane) {
    if (lane && this.lanes.has(lane)) return this.workers[this.lanes.get(lane) % this.workers.length]
    const i = this.next++ % this.workers.length
    if (lane) this.lanes.set(lane, i)
    return this.workers[i]
  }

  /**
   * Send a job: { type: 'build' | 'thumb' | 'probe', genome, quality, lane, ... }.
   * Resolves with the worker's answer, or null when a newer job of the same lane replaced it.
   */
  send(job) {
    if (!this.workers.length) return this._local(job)
    const id = ++seq
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, quality: job.quality })
      this._worker(job.lane).postMessage({ ...job, id })
    })
  }

  /** Typical milliseconds a build of this quality takes here, or null before the first one. */
  typical(quality) {
    const t = this.times[quality]
    if (!t?.length) return null
    return [...t].sort((a, b) => a - b)[t.length >> 1]
  }

  async _local(job) {
    const [{ grow, resolveGenome }, , { buildBody }, { paint }, { renderThumb }] = await Promise.all([
      import('../src/genome/genome.js'), import('../src/clades/index.js'), import('../src/body/build.js'), import('../src/skin/paint.js'), import('./raster.js')])
    if (job.type === 'probe') return { probes: [], size: resolveGenome(job.genome).size }
    const t0 = performance.now(), plan = grow(job.genome), mesh = buildBody(plan, job.quality ?? 'far'), skin = paint(plan, mesh), ms = performance.now() - t0
    const image = job.type === 'thumb' || job.thumb ? { w: job.w ?? job.thumb.w, h: job.h ?? job.thumb.h, rgba: renderThumb(mesh, skin.color, job.w ?? job.thumb.w, job.h ?? job.thumb.h, { view: job.view ?? job.thumb?.view }) } : null
    if (job.type === 'thumb') return { image }
    const arrays = {}, paints = {}
    for (const [k, v] of Object.entries(mesh)) if (ArrayBuffer.isView(v)) arrays[k] = v
    for (const [k, v] of Object.entries(skin)) if (ArrayBuffer.isView(v)) paints[k] = v
    return { mesh: { arrays, groups: mesh.groups, count: mesh.count, triangles: mesh.triangles, stats: mesh.stats }, paints, info: { palette: skin.palette, material: skin.material }, ms: { grow: 0, mesh: ms, paint: 0 }, image }
  }
}

/** RGBA bytes from a worker to an object URL for an <img>. */
export async function imageURL(image) {
  if (!image) return null
  const c = document.createElement('canvas')
  c.width = image.w; c.height = image.h
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.w, image.h), 0, 0)
  const blob = await new Promise(r => c.toBlob(r, 'image/png'))
  return URL.createObjectURL(blob)
}
