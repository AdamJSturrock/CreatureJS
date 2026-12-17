// Human-readable names for bones, controls and sockets. Same plan, same names.

const clean = s => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

/** A chain name without a leading copy of its role: 'leg.fore.L' -> 'fore.L', 'wing.L' -> 'L'. */
export function shortName(chain) {
  const n = chain.name, r = chain.role
  if (n === r) return ''
  return n.startsWith(r + '.') || n.startsWith(r + '_') ? n.slice(r.length + 1) : n
}

/**
 * Bone name per plan joint, role first then chain then index: `leg_fore_L_2`, `spine_0`, `tail_7`.
 * Every name is unique and safe in Blender, Godot, Unity and three.js.
 * @param {object} plan BodyPlan
 * @returns {string[]}
 */
export function boneNames(plan) {
  const seen = new Set()
  return plan.joints.map(j => {
    const c = plan.chains[j.chain], s = shortName(c), k = c.joints.indexOf(j.id)
    let name = clean(`${c.role}${s ? '_' + s : ''}_${k}`)
    if (seen.has(name)) { let i = 2; while (seen.has(`${name}_${i}`)) i++; name = `${name}_${i}` }
    seen.add(name)
    return name
  })
}

/** Socket node name: 'mouth' -> 'socket_mouth'. */
export const socketName = name => 'socket_' + clean(name)
