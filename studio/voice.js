// The creature's voice, rendered from its body in a worker and played from its
// mouth through a spatial panner. Audio starts on the first touch, as browsers require.

export class Voice {
  constructor(app) {
    this.app = app
    this.ctx = null
    this.cache = new Map()
    this.muted = false
  }

  /** Create the audio context. Call from a user gesture. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext
    if (!AC) return
    this.ctx = new AC()
    this.out = this.ctx.createGain()
    this.out.gain.value = 0.9
    // A gentle limiter so big animals never clip.
    const comp = this.ctx.createDynamicsCompressor()
    comp.threshold.value = -10; comp.ratio.value = 6
    this.out.connect(comp).connect(this.ctx.destination)
  }

  /** Render (or reuse) and play a call kind for the current creature. */
  async play(kind = 'call', creature = this.app.creature) {
    if (!this.ctx || this.muted || !creature) return
    const g = creature.genome, key = JSON.stringify([g.clade, g.seed, g.size, g.age, g.genes, kind])
    let buf = this.cache.get(key)
    if (!buf) {
      const variant = Math.floor((this.turn = (this.turn ?? 0) + 1) % 3)
      const res = await this.app.builder.send({ type: 'voice', genome: g, kind, sampleRate: this.ctx.sampleRate, variant, lane: 'voice' }).catch(e => { console.warn(e); return null })
      if (!res?.samples) return
      buf = this.ctx.createBuffer(1, res.samples.length, res.sampleRate)
      buf.copyToChannel(res.samples, 0)
      this.cache.set(key, buf)
      if (this.cache.size > 24) this.cache.delete(this.cache.keys().next().value)
    }
    const src = this.ctx.createBufferSource(), pan = this.ctx.createPanner()
    src.buffer = buf
    Object.assign(pan, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: Math.max(1, creature.genome.size), rolloffFactor: 0.6 })
    const mouth = creature.getSocket('mouth') ?? creature
    const p = mouth.getWorldPosition(creature.position.clone())
    this.listen()
    if (pan.positionX) { pan.positionX.value = p.x; pan.positionY.value = p.y; pan.positionZ.value = p.z } else pan.setPosition(p.x, p.y, p.z)
    src.connect(pan).connect(this.out)
    src.start()
  }

  /** Put the listener at the camera. */
  listen() {
    const L = this.ctx?.listener, cam = this.app.stage.camera
    if (!L) return
    const p = cam.position, f = cam.getWorldDirection(p.clone()), u = cam.up
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z
      L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z) }
  }
}
