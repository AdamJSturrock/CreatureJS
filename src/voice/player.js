// A thin WebAudio player: renders each kind once per creature (a few takes, so
// repeats differ), then plays it from a point in space through an HRTF panner.
// Works with a plain AudioContext; with three.js, pass the AudioListener's context.

import { createVoice } from './index.js'

/**
 * @param {AudioContext} audio
 * @param {{ destination?: AudioNode, takes?: number, refDistance?: number, rolloff?: number }} [options]
 */
export function createVoicePlayer(audio, { destination = audio.destination, takes = 3, refDistance = 2, rolloff = 1 } = {}) {
  const voices = new WeakMap()
  const buffers = new Map()
  let count = 0
  const voiceOf = plan => voices.get(plan) ?? voices.set(plan, createVoice(plan)).get(plan)
  const buffer = (plan, kind, take) => {
    const key = `${voiceOf(plan).id ?? (voiceOf(plan).id = ++count)}/${kind}/${take}`
    if (!buffers.has(key)) {
      const data = voiceOf(plan).renderCall(kind, { sampleRate: audio.sampleRate, variant: take })
      const b = audio.createBuffer(1, data.length, audio.sampleRate)
      b.copyToChannel(data, 0)
      buffers.set(key, b)
    }
    return buffers.get(key)
  }
  const turns = new Map()
  return {
    /**
     * Play a kind of call for a plan at a world position [x, y, z]. Returns { stop(), ended: Promise }.
     * options: position, gain, take (else the next of `takes`), rate (playback speed)
     */
    play(plan, kind = 'call', { position = [0, 0, 0], gain = 1, take, rate = 1 } = {}) {
      const k = `${voiceOf(plan).id ?? 0}/${kind}`, t = take ?? ((turns.get(k) ?? -1) + 1) % takes
      turns.set(k, t)
      const src = audio.createBufferSource(), g = audio.createGain(), p = audio.createPanner()
      src.buffer = buffer(plan, kind, t); src.playbackRate.value = rate
      g.gain.value = gain
      Object.assign(p, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: refDistance * Math.max(1, plan.size / 2), rolloffFactor: rolloff })
      const [x, y, z] = Array.isArray(position) ? position : [position.x, position.y, position.z]
      if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z } else p.setPosition(x, y, z)
      src.connect(g).connect(p).connect(destination)
      src.start()
      return { stop: () => src.stop(), ended: new Promise(r => { src.onended = r }) }
    },
    /** Play every 'voice' event a Motion emits (from actions and life). Returns a function that stops listening. */
    listen(motion, { gain = 1 } = {}) {
      return motion.on('voice', e => this.play(motion.plan, e.kind, { position: e.position, gain: gain * (e.intensity ?? 1) }))
    },
    /** Render ahead of time so the first call does not wait. */
    warm(plan, kinds = ['call', 'threat', 'hurt', 'chirp']) { for (const kind of kinds) buffer(plan, kind, 0) }
  }
}
