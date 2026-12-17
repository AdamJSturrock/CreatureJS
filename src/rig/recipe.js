// Motion recipes: an action written as goals for controls over time, never as
// keyframes. Each goal is reached by a spring, so a recipe is a handful of
// numbers you can still tune: where to go, when, how springy, how long to hold.
//
//   { name: 'roar', steps: [
//       { control: 'head.aim.pitch', to: 0.35, at: 0, ease: 'smooth' },
//       { control: 'jaw.open', to: '90%', at: 0.25, ease: 'snap', hold: 0.8 },
//       { control: 'body.y', to: -0.1, at: 0.1, ease: 'spring', hold: 1 } ] }
//
// A step moves one channel towards `to` starting `at` seconds in. With `hold` the
// channel springs back to rest after arriving and holding that long. Without it the
// goal stays until a later step on the same channel. All channels start at rest.

import { rigFor, hook } from './controls.js'

/** Spring settings per ease: damping ratio and default time to arrive, in seconds. */
export const EASES = {
  spring: { damping: 0.42, time: 0.5 },
  smooth: { damping: 1, time: 0.6 },
  snap: { damping: 0.65, time: 0.14 }
}

/** Step response of a spring that starts at rest: 0 at t <= 0, settles at 1. */
export function springStep(t, damping, time) {
  if (t <= 0) return 0
  const z = damping, w = z >= 1 ? 5.8 / time : 4 / (z * time)
  if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t)
  const wd = w * Math.sqrt(1 - z * z)
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z / Math.sqrt(1 - z * z) * Math.sin(wd * t))
}

/**
 * Check a recipe and turn it into a list of target changes per channel.
 * Accepts a recipe object or a bare array of steps. Returns { name, duration, loop, tracks, warnings }.
 * @param {object|object[]} recipe
 * @param {object} [plan] BodyPlan, to resolve '%' goals and skip controls the creature does not have
 */
export function compileRecipe(recipe, plan) {
  const r = Array.isArray(recipe) ? { steps: recipe } : recipe
  if (!r || !Array.isArray(r.steps)) throw new TypeError('A recipe is { name, steps: [{ control, to, at, ease, hold }] }')
  const rig = plan ? rigFor(plan).measure() : null, warnings = [], events = new Map()
  r.steps.forEach((s, i) => {
    if (!s || typeof s.control !== 'string') throw new TypeError(`step ${i}: needs control, a channel address such as 'jaw.open' or 'spine.arch'`)
    const ease = EASES[s.ease ?? 'spring']
    if (!ease) throw new RangeError(`step ${i}: ease must be one of ${Object.keys(EASES).join(', ')}, got "${s.ease}"`)
    let address = s.control, to = s.to
    if (to !== undefined && typeof to !== 'number' && typeof to !== 'string') throw new TypeError(`step ${i}: to must be a number or a string like '60%', one channel per step`)
    if (rig) {
      const { values, unknown } = rig.resolve({ [s.control]: to ?? 0 })
      if (unknown.length) { warnings.push(`step ${i}: this creature has no "${s.control}", skipped. ${rig.suggest(s.control)}`); return }
      ;[address, to] = Object.entries(values)[0]
    } else if (typeof to === 'string') throw new TypeError(`step ${i}: '%' goals need the creature's plan`)
    to = Number(to ?? 0)
    if (!Number.isFinite(to)) throw new TypeError(`step ${i}: to must be a number or a string like '60%'`)
    const at = Math.max(0, Number(s.at ?? 0)), time = Math.max(0.02, Number(s.time ?? ease.time)), damping = Number(s.bounce !== undefined ? 1 - clamp01(s.bounce) : ease.damping)
    const list = events.get(address) ?? events.set(address, []).get(address)
    list.push({ t: at, to, damping, time, order: i })
    if (s.hold !== undefined) list.push({ t: at + time + Math.max(0, Number(s.hold)), to: 0, damping, time, order: i + 0.5 })
  })
  let end = 0
  const tracks = []
  for (const [address, list] of events) {
    list.sort((a, b) => a.t - b.t || a.order - b.order)
    let prev = 0
    const changes = list.map(e => { const d = e.to - prev; prev = e.to; end = Math.max(end, e.t + e.time * 1.15); return { t: e.t, delta: d, damping: e.damping, time: e.time } })
    tracks.push({ address, changes, final: prev })
  }
  return { name: r.name ?? 'recipe', duration: Number(r.duration ?? end), loop: !!r.loop, tracks, warnings }
}
const clamp01 = x => Math.max(0, Math.min(1, Number(x)))

/**
 * Control values of a compiled recipe at time t (seconds). Pure: same t, same values.
 * Looping recipes wrap; others hold their last goals.
 */
export function sampleRecipe(compiled, t) {
  if (!compiled.tracks) throw new TypeError('sampleRecipe takes the result of compileRecipe')
  if (compiled.loop && compiled.duration > 0) t = ((t % compiled.duration) + compiled.duration) % compiled.duration
  const out = {}
  for (const tr of compiled.tracks) {
    let v = 0
    for (const c of tr.changes) if (t > c.t) v += c.delta * springStep(t - c.t, c.damping, c.time)
    out[tr.address] = v
  }
  return out
}

/**
 * Play a recipe on a Motion, on top of whatever it is doing. Returns a handle
 * { time, done, finished (a Promise), stop() }. Goals still set at the end ease back to
 * rest over `fade` seconds. Emits 'recipe' and 'recipe-end' events on the motion.
 * After this (or applyControls) motion.play(recipe) works too.
 * @param {object} motion  Motion from src/motion
 * @param {object} recipe
 * @param {{ fade?: number, speed?: number }} [opts]
 */
export function playRecipe(motion, recipe, { fade = 0.35, speed = 1 } = {}) {
  hook(motion)
  motion.playRecipe ??= (r, o) => playRecipe(motion, r, o)
  const compiled = recipe.tracks ? recipe : compileRecipe(recipe, motion.plan)
  let finish
  const handle = {
    compiled, time: 0, done: false, weight: 1, finished: new Promise(r => { finish = r }),
    sample(dt) {
      handle.time += dt * speed
      const t = handle.time, D = compiled.duration
      if (!compiled.loop && t > D) handle.weight = Math.max(0, 1 - (t - D) / fade)
      if (handle.weight <= 0 && !handle.done) { handle.stop(); motion.emit?.('recipe-end', { name: compiled.name }) }
      const v = sampleRecipe(compiled, Math.min(t, compiled.loop ? t : D + fade))
      if (handle.weight < 1) for (const k in v) v[k] *= smooth(handle.weight)
      return v
    },
    stop() {
      if (handle.done) return
      handle.done = true
      const i = motion.rigLayers.indexOf(handle); if (i >= 0) motion.rigLayers.splice(i, 1)
      finish({ name: compiled.name, interrupted: handle.weight > 0 })
    }
  }
  motion.rigLayers.push(handle)
  motion.emit?.('recipe', { name: compiled.name })
  return handle
}

/**
 * Let motion.play take recipe objects as well as action names, before any recipe has played.
 * @returns the motion
 */
export function withRecipes(motion) {
  hook(motion)
  motion.playRecipe ??= (recipe, opts) => playRecipe(motion, recipe, opts)
  return motion
}
const smooth = x => x * x * (3 - 2 * x)

/** Recipes that read well on most bodies. Each skips controls a creature does not have. */
export const RECIPES = {
  call: { name: 'call', steps: [
    { control: 'body.y', to: '-25%', at: 0, ease: 'smooth', hold: 1.3 },
    { control: 'spine.arch', to: '-35%', at: 0, ease: 'smooth', hold: 1.4 },
    { control: 'head.aim.pitch', to: '55%', at: 0.15, ease: 'smooth', hold: 1.2 },
    { control: 'neck.lift', to: '45%', at: 0.1, ease: 'smooth', hold: 1.3 },
    { control: 'jaw.open', to: '90%', at: 0.45, ease: 'snap', hold: 1 },
    { control: 'breath', to: 1, at: 0, ease: 'smooth', time: 0.45, hold: 0.2 },
    { control: 'breath', to: -0.6, at: 0.7, ease: 'smooth', hold: 0.7 },
    { control: 'tail.lift', to: '50%', at: 0.3, ease: 'spring', hold: 1 },
    { control: 'crest', to: '90%', at: 0.35, ease: 'spring', hold: 1.1 },
    { control: 'ear.perk', to: '80%', at: 0.2, ease: 'spring', hold: 1.2 },
    { control: 'glow', to: 1, at: 0.45, ease: 'smooth', hold: 0.9 }] },
  strike: { name: 'strike', steps: [
    { control: 'body.z', to: '-45%', at: 0, ease: 'smooth', time: 0.4, hold: 0.05 },
    { control: 'body.y', to: '-35%', at: 0, ease: 'smooth', time: 0.4, hold: 0.05 },
    { control: 'head.aim.pitch', to: '-20%', at: 0, ease: 'smooth', time: 0.4, hold: 0.1 },
    { control: 'neck.lift', to: '-30%', at: 0, ease: 'smooth', time: 0.4, hold: 0.05 },
    { control: 'body.z', to: '80%', at: 0.5, ease: 'snap', hold: 0.25 },
    { control: 'neck.lift', to: '20%', at: 0.5, ease: 'snap', hold: 0.25 },
    { control: 'jaw.open', to: '95%', at: 0.45, ease: 'snap', time: 0.1, hold: 0.12 },
    { control: 'spine.arch', to: '30%', at: 0.5, ease: 'snap', hold: 0.3 },
    { control: 'tail.lift', to: '60%', at: 0.45, ease: 'spring', hold: 0.4 },
    { control: 'wing.L.flap', to: '70%', at: 0.45, ease: 'snap', hold: 0.3 },
    { control: 'wing.R.flap', to: '70%', at: 0.45, ease: 'snap', hold: 0.3 }] },
  alert: { name: 'alert', steps: [
    { control: 'head.aim.pitch', to: '30%', at: 0, ease: 'snap', hold: 1.5 },
    { control: 'head.aim.yaw', to: '40%', at: 0.05, ease: 'snap', hold: 0.6 },
    { control: 'head.aim.yaw', to: '-30%', at: 1.1, ease: 'spring', hold: 0.5 },
    { control: 'ear.perk', to: '100%', at: 0, ease: 'snap', hold: 2 },
    { control: 'body.y', to: '20%', at: 0, ease: 'spring', hold: 1.6 },
    { control: 'tail.lift', to: '40%', at: 0.05, ease: 'spring', hold: 1.6 }] },
  crouch: { name: 'crouch', steps: [
    { control: 'body.y', to: '-80%', at: 0, ease: 'smooth', time: 0.8, hold: 1.2 },
    { control: 'spine.arch', to: '25%', at: 0.1, ease: 'smooth', time: 0.8, hold: 1.1 },
    { control: 'head.aim.pitch', to: '-25%', at: 0.1, ease: 'smooth', time: 0.8, hold: 1.1 },
    { control: 'tail.lift', to: '-60%', at: 0.2, ease: 'smooth', hold: 1 }] }
}
