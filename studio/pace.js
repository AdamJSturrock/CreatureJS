// Keeps the picture smooth on slow graphics cards by drawing fewer pixels rather than fewer frames.
// If fewer pixels do not help (a screen or battery saver that holds 30 frames a second), the full
// picture comes back for good.

export class Pace {
  /**
   * @param {object} renderer  anything with setPixelRatio()
   * @param {object} [o]  { ratio: the ratio to start from, least: the lowest to go to, want: frames a second that count as smooth }
   */
  constructor(renderer, { ratio = Math.min(globalThis.devicePixelRatio ?? 1, 2), least = 0.8, want = 48 } = {}) {
    Object.assign(this, { renderer, ratio, least, want, slow: 0, trial: null, settled: false, frames: 0, time: 0, last: 0, fps: 0 })
  }

  /** Call once a frame with performance.now(). `busy` while something is loading, when slow frames mean nothing. */
  tick(now, busy = false) {
    const dt = now - this.last
    this.last = now
    // A long gap is a hidden tab or a pause, not a slow card.
    if (dt > 400) { this.frames = this.time = 0; return false }
    this.frames++; this.time += dt
    if (this.time < 1000) return false
    this.fps = this.frames * 1000 / this.time
    this.frames = this.time = 0
    if (!busy && !this.settled) this._judge()
    return true
  }

  _judge() {
    if (this.trial) {
      if (++this.trial.wait < 3) return
      if (this.fps < this.trial.fps * 1.12) { this._set(this.trial.ratio); this.settled = true }
      this.trial = null; this.slow = 0
      return
    }
    this.slow = this.fps < this.want ? this.slow + 1 : 0
    if (this.slow < 3 || this.ratio <= this.least) return
    this.trial = { fps: this.fps, ratio: this.ratio, wait: 0 }
    this._set(Math.max(this.least, this.ratio * 0.8))
  }

  _set(r) { this.ratio = r; this.renderer.setPixelRatio(r) }
}
