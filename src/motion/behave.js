// Behaviours: states that run until told otherwise, built from short action pieces
// (crop, chew, lookup, lap, lie, scan) chosen by temperament and diet, so they never
// loop the same way twice.
//
//   motion.setBehaviour('graze' | 'drink' | 'rest' | 'alert' | 'wander' | 'sleep' | null, options)
//
// graze   head down, cropping bites with small tugs, a slow step or two with the head low, chewing with the
//         head half raised, now and then up to look and listen (more often when nervous). Browsers reach up for
//         leaves, filterers sweep, meat eaters tear at a carcass braced with a foreleg.
// drink   forebody lowered (forelegs splayed for long legs), muzzle at the surface, gulps that travel up the
//         throat, a look up with a pause and a drip.
// rest    lying down awake, head up, looking about.   alert  tall and still, scanning.
// wander  slow walking with stops to sniff and look. It drives input.velocity; a host velocity wins.
// sleep   asleep until set to something else, then it wakes.
// An action played by the host interrupts the behaviour, which carries on afterwards.
// Emits 'behaviour' { name, piece }.

const PIECES = {
  graze: ['crop', 'crop', 'step', 'chew', 'lookup'],
  drink: ['lap', 'lookup'],
  rest: ['lie', 'lie', 'liescan'],
  alert: ['scan', 'scan', 'stand'],
  wander: ['walk', 'walk', 'sniff', 'lookup', 'pause'],
  sleep: ['sleep']
}

/**
 * @param {import('./index.js').Motion} motion
 * @param {{ play: Function, current: string | null, rig: object, T: number, tm: object, eats: string }} actions
 */
export function createBehaviour(motion, actions) {
  const rng = motion.rng.fork('behaviour'), { rig, T, tm } = actions
  let name = null, piece = null, last = null, wait = 0, wrote = null, heading = null
  const nervous = 1 - (tm.calm ?? 0.5)
  const play = (p, o = {}) => {
    piece = p
    motion.emit('behaviour', { name, piece: p })
    actions.play(p, { ...o, behaviour: name }).catch(() => {})
  }
  // the next piece: weighted by temperament, never the same look twice in a row
  function next() {
    if (name === 'graze') {
      if (piece === null || piece === 'lookup' || piece === 'chew') return 'crop'
      const r = rng.next()
      if (r < 0.15 + nervous * 0.3) return 'lookup'
      if (r < 0.4 + nervous * 0.2) return 'chew'
      if (r < 0.62) return 'step'
      return 'crop'
    }
    if (name === 'drink') return piece === 'lap' && rng.chance(0.45 + nervous * 0.3) ? 'lookup' : 'lap'
    if (name === 'rest') return piece === 'lie' && rng.chance(0.3 + nervous * 0.3) ? 'liescan' : 'lie'
    if (name === 'alert') return piece === 'scan' && rng.chance(0.3) ? 'stand' : 'scan'
    if (name === 'wander') return piece === 'walk' ? rng.pick(['pause', 'sniff', 'lookup', 'walk']) : 'walk'
    return name
  }
  const api = {
    /** Where life should look during the current piece, or null. */
    look: null,
    get name() { return name },
    set(n, o = {}) {
      if (n && !PIECES[n]) throw new RangeError(`Unknown behaviour "${n}". Known: ${Object.keys(PIECES).join(', ')}`)
      const was = name
      name = n ?? null; piece = null; wait = 0; api.look = null
      if (wrote) { motion.input.velocity = [0, 0, 0]; wrote = null }
      if ((was === 'sleep' || was === 'rest') && name !== was) actions.play('wake').catch(() => {})
      motion.emit('behaviour', { name, piece: null })
      void o
    },
    update(dt) {
      if (!name) return
      const cur = actions.current
      // the host's own action wins; the behaviour carries on after it
      if (cur && !PIECES[name].includes(cur) && cur !== 'sleep' && cur !== 'wake' && cur !== piece) return
      if (name === 'sleep') { if (piece !== 'sleep') play('sleep'); return }
      if (name === 'wander' && piece === 'walk') steer(dt)
      if (cur) return
      if ((wait -= dt) > 0) return
      const p = next()
      api.look = p === 'lookup' || p === 'liescan' || p === 'scan' ? lookAround() : null
      if (p === 'walk') { heading = motion.state.heading; wait = 0; walkFor = (3 + rng.next() * 5) * Math.sqrt(T) }
      else if (wrote) { motion.input.velocity = [0, 0, 0]; wrote = null }
      play(p, { duration: p === 'walk' ? walkFor : p === 'crop' || p === 'lap' ? (2 + rng.next() * 3) * Math.sqrt(T) : undefined, side: rng.chance() ? 1 : -1 })
      last = p
      void last
    }
  }
  let walkFor = 0
  function lookAround() {
    const s = motion.state, yaw = s.heading + (rng.next() * 2 - 1) * 1.3, d = rig.length * (3 + rng.next() * 6)
    return [s.pos[0] + Math.sin(yaw) * d, rig.hip + rig.length * 0.3 * rng.next(), s.pos[2] + Math.cos(yaw) * d]
  }
  // a slow meander: heading drifts, speed below a walk; a host velocity overrides it
  function steer(dt) {
    const inp = motion.input, v = inp.velocity
    if (wrote && (v[0] !== wrote[0] || v[2] !== wrote[2])) { wrote = null; return }
    walkFor -= dt
    heading += (rng.next() - 0.5) * dt * 0.8 / Math.sqrt(T)
    const speed = (motion.gears?.walk ?? 1) * (walkFor > 0 ? 0.55 : 0)
    wrote = [Math.sin(heading) * speed, 0, Math.cos(heading) * speed]
    inp.velocity = wrote
  }
  return api
}
