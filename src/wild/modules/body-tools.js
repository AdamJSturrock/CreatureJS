// Small measurements the armour, shoulder and hand modules share. Not a module itself.

import { sub, clamp } from '../../core/math.js'
import { palette } from '../../skin/palette.js'
import { mixLab, toHex } from '../../skin/color.js'

/** Length of a chain along its centre line. */
export function chainLength(c) {
  let s = 0, p = c.point(0)
  for (let i = 1; i <= 16; i++) { const q = c.point(i / 16); s += Math.hypot(...sub(q, p)); p = q }
  return s
}

/** A fair guess at the radius of the flesh round a chain at t: its section, swollen a little by the masses on it. */
export const girth = (c, t) => c.radiusAt(clamp(t)) * (c.heightAt(clamp(t)) + c.widthAt(clamp(t))) * 0.5

/** Builder units per body length for this plan, read from the kit body (1 when unknown). */
export const bodyLength = parts => parts?.body?.L ?? 1

/** Forelimbs, middle limbs and hind limbs that were grown, by where they hang. */
export function limbsBy(parts) {
  const all = (parts?.limbs ?? []).filter(l => l?.chain)
  const where = l => l.where ?? (l.chain.name.startsWith('fore') ? 'fore' : l.chain.name.startsWith('hind') ? 'hind' : 'mid')
  return { fore: all.filter(l => where(l) === 'fore'), mid: all.filter(l => where(l) === 'mid'), hind: all.filter(l => where(l) === 'hind'), all }
}

/** Living things that walk on legs and have a trunk the modules can dress. */
export const walks = d => !!d && d.legs >= 4 && ['quadruped', 'hexapod', 'centaur'].includes(d.plan) && d.torso?.type !== 'segmented'

/** Homes where a seam of heat makes sense: volcanic ground, where the scheme's glow is molten orange. */
export const glowHome = d => d?.life?.home === 'volcanic'

/**
 * Armour reads as one carapace when its plates stay in the body's dark keratin and only their worn
 * lips lighten. The skin ramps every hard part from 'hard' at the root to a pale 'hardTip', which
 * suits a horn but turns a plate's whole rim chalk white, so armoured animals take a tip only part
 * way up that ramp. Returns a skin fragment for a module to hand back.
 */
export function plateTone(d, share = 0.4, { molten = false } = {}) {
  const pal = palette({ scheme: d?.skin?.scheme, vary: 0, medium: d?.domain === 'sea' ? 'sea' : 'land' }), L = pal.linear
  const out = { ...(d?.skin?.palette ?? {}), hardTip: toHex(mixLab(L.hard, L.hardTip, share)) }
  // heat in the seams is the colour of hot rock, whatever the scheme's own glow
  if (molten) out.glow = 0xff7a1e
  return { palette: out }
}
