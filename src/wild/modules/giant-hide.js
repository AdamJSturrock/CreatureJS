// The skin of a giant: weathered hide in the mid values of stone and earth, cracked into plates by
// the sun, with only quiet mottling. A colossus in warning stripes or chalk white looks like a toy;
// one in dusty grey-brown with deep cracks looks old and heavy. Distilled from the bellowsback.

import { defineModule } from './index.js'
import { clamp } from '../../core/math.js'
import { palette } from '../../skin/palette.js'

// schemes that make a giant look small: too pale, too bright, or patterned for a little animal
const TOY = ['warning', 'bone', 'tundra', 'desert', 'reef', 'jewel', 'kestrel']
const EARTH = {
  cold: ['slate', 'ash', 'bellows'],
  hot: ['canyon', 'ochre', 'rust', 'savanna', 'bellows'],
  wet: ['marsh', 'mudlash', 'lichen', 'forest'],
  dark: ['dusk', 'ash', 'slate'],
  mild: ['bellows', 'slate', 'forest', 'lichen', 'dusk', 'rust']
}
const QUIET = ['none', 'speckle', 'marbling']
// schemes whose marks light up: on a giant one glowing organ is enough, so these carry no marks
const LIT = ['fungal', 'abyss', 'volcanic']

export default defineModule({
  id: 'giant-hide',
  slot: 'covering',
  tags: ['giant'],
  fits(d) {
    if (d.domain === 'sea' || d.domain === 'air' || ['bell', 'radial', 'segmented', 'octopod'].includes(d.plan)) return 0
    return clamp(d.size > 6 ? 1 : d.size > 4 ? 0.5 : 0)
  },
  params: { cracks: [0.7, 1.1], mottle: [0, 1] },
  why: 'its hide is cracked and dusty from a long life under the sun',
  grow(b, parts, d, ctx) {
    const r = ctx.rng('giant-hide'), { cracks, mottle } = ctx.params, home = d.life?.home ?? d.home
    const was = d.skin ?? {}
    const pool = ['tundra', 'steppe'].includes(home) ? EARTH.cold : ['desert', 'savanna', 'canyon', 'volcanic'].includes(home) ? EARTH.hot
      : ['marsh', 'jungle'].includes(home) ? EARTH.wet : ['cave'].includes(home) ? EARTH.dark : EARTH.mild
    const scheme = TOY.includes(was.scheme) || !was.scheme ? r.pick(pool) : was.scheme
    const keep = ['plate', 'chitin', 'stone', 'fur'].includes(was.covering) || d.hero === 'plates'
    const covering = keep ? was.covering : { base: 'hide', reliefs: [['cracked', 0.009 * cracks, 1, 'body'], ['fold', 0.045, 0.85, 'folds'], ['cracked', 0.045 * cracks, 0.7, 'body']] }
    const pattern = LIT.includes(scheme) ? 'none' : QUIET.includes(was.pattern) ? was.pattern : mottle > 0.5 ? { kind: 'speckle', coverage: 0.35, size: 0.6 } : 'none'
    // pillar legs keep the body's colour to the ground: dark feet on a giant read as boots, and so
    // does a dust line drawn at a third of the hip height when the hip is ten metres up
    const roles = palette({ scheme, seed: 1, vary: 0 }).roles
    return { skin: { scheme, covering, pattern, palette: { ...(was.palette ?? {}), limb: roles.flank, extremity: roles.flank, dust: roles.flank } } }
  }
})
