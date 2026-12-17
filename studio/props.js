// Procedural props for a patch of home ground: rocks, blades, glowing stalks,
// crystals. Instanced, seeded, sized as a share of the animal so the diorama
// composes at any scale.

import * as THREE from 'three/webgpu'
import { mix, positionWorld, positionLocal, mx_noise_float, uniform, vec3, float, instanceIndex, smoothstep, normalWorld, normalView, positionViewDirection, dot } from 'three/tsl'
import { Rng } from '../src/core/rng.js'

function rockGeometry(seed, detail = 3) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, r = new Rng(seed)
  const f = [r.range(0.8, 1.6), r.range(0.8, 1.6), r.range(0.8, 1.6)], ph = [r.range(0, 9), r.range(0, 9), r.range(0, 9)]
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    let d = 1 + 0.22 * Math.sin(v.x * f[0] * 3 + ph[0]) * Math.sin(v.y * f[1] * 3 + ph[1]) + 0.12 * Math.sin(v.z * f[2] * 5 + ph[2])
    // Facets: flatten towards a few planes so it reads as stone, not a blob.
    d *= 1 - 0.18 * Math.max(0, Math.abs(v.y) - 0.55)
    v.multiplyScalar(d)
    v.y = v.y < -0.2 ? -0.2 + (v.y + 0.2) * 0.3 : v.y
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

// A tapered, bent blade or stalk along +Y, 1 unit tall.
function bladeGeometry({ sides = 4, rings = 8, radius = 0.03, bend = 0.35, flat = 1 } = {}) {
  const pos = [], idx = [], nrm = []
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, r = radius * (1 - t * 0.92), x = bend * t * t, y = t
    for (let s = 0; s < sides; s++) {
      const a = s / sides * Math.PI * 2, cx = Math.cos(a) * r, cz = Math.sin(a) * r * flat
      pos.push(x + cx, y, cz); nrm.push(Math.cos(a), 0.2, Math.sin(a))
    }
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < sides; s++) {
    const a = i * sides + s, b = i * sides + (s + 1) % sides, c = a + sides, d = b + sides
    idx.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function crystalGeometry() {
  const g = new THREE.CylinderGeometry(0.0, 0.32, 1, 6, 1, false)
  g.translate(0, 0.5, 0)
  const body = new THREE.CylinderGeometry(0.32, 0.36, 0.6, 6, 1, false)
  body.translate(0, -0.05, 0)
  const merged = mergeGeometries([g, body])
  merged.computeVertexNormals()
  return merged
}

function mergeGeometries(list) {
  const pos = [], nrm = [], idx = []
  let off = 0
  for (const g of list) {
    const ng = g.index ? g : g
    const p = ng.attributes.position, n = ng.attributes.normal
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nrm.push(n.getX(i), n.getY(i), n.getZ(i)) }
    const ix = ng.index ? ng.index.array : [...Array(p.count).keys()]
    for (const i of ix) idx.push(i + off)
    off += p.count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  out.setIndex(idx)
  return out
}

const KINDS = {
  rocks: { rocks: 1, blades: 0.25, stalks: 0.1 },
  fronds: { rocks: 0.6, blades: 0.4, stalks: 1 },
  grass: { rocks: 0.4, blades: 1.6, stalks: 0 },
  dunes: { rocks: 0.25, blades: 0.15, stalks: 0 },
  ice: { rocks: 0.9, blades: 0, stalks: 0, crystals: 0.5 },
  vents: { rocks: 1, blades: 0, stalks: 0.2, glowRocks: 1 },
  reeds: { rocks: 0.3, blades: 1.3, stalks: 0.3 },
  crystals: { rocks: 0.5, blades: 0.1, stalks: 0, crystals: 1 },
  bones: { rocks: 0.6, blades: 0.2, stalks: 0, crystals: 0.15 },
  fungus: { rocks: 0.6, blades: 0, stalks: 1.2 },
  coral: { rocks: 0.6, blades: 0.6, stalks: 1.2 },
  clouds: { clouds: 1 },
  none: {}
}

/** A set of instanced props. Call place() whenever the animal or its home changes. */
export class Props {
  constructor(scene) {
    this.group = new THREE.Group()
    this.group.name = 'props'
    scene.add(this.group)
    this.tint = { ground: uniform(new THREE.Color(0x2e2b27)), fleck: uniform(new THREE.Color(0x3b3a33)), glow: uniform(new THREE.Color(0x58e0c0)) }
    const stone = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 })
    this.scaleU = uniform(1)
    const p = positionWorld.div(this.scaleU)
    const grain = mx_noise_float(p.mul(3.1)).mul(0.5).add(0.5), fine = mx_noise_float(p.mul(17)).mul(0.5).add(0.5)
    stone.colorNode = mix(this.tint.ground.mul(1.15), this.tint.fleck.mul(1.25), grain.mul(0.7).add(fine.mul(0.3))).mul(smoothstep(-0.4, 0.9, normalWorld.y).mul(0.35).add(0.75))
    stone.roughnessNode = float(0.8).add(fine.mul(0.15))
    this.stone = stone
    const plant = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 })
    plant.colorNode = mix(this.tint.ground.mul(0.8), this.tint.fleck.mul(1.6), positionLocal.y.clamp(0, 1))
    this.plant = plant
    const glow = new THREE.MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0 })
    glow.colorNode = this.tint.glow.mul(0.4)
    glow.emissiveNode = this.tint.glow.mul(float(1.4).add(mx_noise_float(vec3(float(instanceIndex).mul(0.37), 0, 0)).mul(0.8)))
    this.glowMat = glow
    const crystal = new THREE.MeshStandardNodeMaterial({ roughness: 0.18, metalness: 0.1 })
    crystal.colorNode = this.tint.fleck.mul(1.3)
    crystal.emissiveNode = this.tint.glow.mul(positionLocal.y.add(0.35).clamp(0, 1).pow(2).mul(0.5))
    this.crystalMat = crystal
    this.geo = {
      rocks: [rockGeometry(1), rockGeometry(2), rockGeometry(3)],
      blade: bladeGeometry({ sides: 3, rings: 6, radius: 0.04, bend: 0.3, flat: 0.35 }),
      stalk: bladeGeometry({ sides: 5, rings: 10, radius: 0.05, bend: 0.22 }),
      bead: new THREE.IcosahedronGeometry(1, 1),
      crystal: crystalGeometry(),
      puff: new THREE.IcosahedronGeometry(1, 3)
    }
    // Clouds for fliers: soft, lit from above, fading at the rim so they read as vapour.
    const cloud = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false })
    const rimFade = dot(normalView, positionViewDirection).abs().pow(1.4)
    cloud.colorNode = mix(this.tint.ground.mul(0.75), this.tint.fleck.mul(1.25), normalWorld.y.mul(0.5).add(0.5))
    cloud.opacityNode = rimFade.mul(0.92)
    this.cloudMat = cloud
    this.meshes = []
  }

  clear() {
    for (const m of this.meshes) { this.group.remove(m); m.dispose?.() }
    this.meshes = []
  }

  /**
   * Scatter props for an animal of `size` metres walking a ring of radius `path` round the origin.
   * @param {object} home  from homeFor()
   * @param {object} terrain  from makeTerrain()
   */
  place(home, terrain, size, path, seed = 3) {
    this.clear()
    this.scaleU.value = size
    this.tint.ground.value.setHex(home.ground[1]); this.tint.fleck.value.setHex(home.ground[2]); this.tint.glow.value.setHex(home.glow ?? 0x58e0c0)
    const k = KINDS[home.props] ?? KINDS.rocks, rng = new Rng(seed)
    const spot = (r, minR, maxR, clear) => {
      for (let tries = 0; tries < 20; tries++) {
        const a = r.range(0, Math.PI * 2), d = Math.sqrt(r.range(minR * minR, maxR * maxR))
        if (Math.abs(d - path) < clear) continue
        return [Math.cos(a) * d, Math.sin(a) * d]
      }
      return null
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3()
    const inner = Math.max(0, path - size * 7), outer = path + size * 7
    if (k.rocks) {
      for (let v = 0; v < 3; v++) {
        const n = Math.round(26 * k.rocks), mesh = new THREE.InstancedMesh(this.geo.rocks[v], this.stone, n), r = rng.fork('rock' + v)
        let used = 0
        for (let i = 0; i < n; i++) {
          // Mostly small stones, a few boulders, rare crags far off.
          const band = r.next(), sc = band < 0.7 ? r.range(0.03, 0.12) : band < 0.94 ? r.range(0.18, 0.5) : r.range(0.8, 2.2)
          const at = spot(r, inner, outer + (band > 0.94 ? size * 6 : 0), size * (0.7 + sc))
          if (!at) continue
          const h = terrain.height(at[0], at[1])
          s.set(sc * r.range(0.8, 1.5), sc * r.range(0.45, 0.9), sc * r.range(0.8, 1.4)).multiplyScalar(size)
          e.set(r.range(-0.2, 0.2), r.range(0, 6.28), r.range(-0.2, 0.2)); q.setFromEuler(e)
          p.set(at[0], h + s.y * 0.05, at[1])
          mesh.setMatrixAt(used++, m4.compose(p, q, s))
        }
        mesh.count = used
        this._add(mesh, true)
      }
    }
    if (k.glowRocks) {
      const n = 40, mesh = new THREE.InstancedMesh(this.geo.bead, this.glowMat, n), r = rng.fork('ember')
      for (let i = 0; i < n; i++) {
        const at = spot(r, inner, outer, size * 0.6), sc = r.range(0.004, 0.012) * size
        if (!at) { mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue }
        mesh.setMatrixAt(i, m4.compose(p.set(at[0], terrain.height(at[0], at[1]), at[1]), q.identity(), s.set(sc * 2, sc * 0.5, sc * 2)))
      }
      this._add(mesh, false)
    }
    if (k.blades) {
      const n = Math.round(900 * k.blades), mesh = new THREE.InstancedMesh(this.geo.blade, this.plant, n), r = rng.fork('blade')
      let used = 0
      for (let tuft = 0; tuft < n / 12; tuft++) {
        const at = spot(r, inner, outer, size * 0.55)
        if (!at) continue
        const h0 = r.range(0.06, 0.22) * size * (home.props === 'reeds' ? 2.2 : 1)
        for (let i = 0; i < 12 && used < n; i++) {
          const x = at[0] + r.range(-1, 1) * h0 * 0.5, z = at[1] + r.range(-1, 1) * h0 * 0.5
          e.set(r.range(-0.35, 0.35), r.range(0, 6.28), r.range(-0.35, 0.35)); q.setFromEuler(e)
          const hh = h0 * r.range(0.5, 1.2)
          mesh.setMatrixAt(used++, m4.compose(p.set(x, terrain.height(x, z) - hh * 0.05, z), q, s.set(hh, hh, hh)))
        }
      }
      mesh.count = used
      this._add(mesh, false)
    }
    if (k.stalks) {
      const n = Math.round(60 * k.stalks), mesh = new THREE.InstancedMesh(this.geo.stalk, this.plant, n), tips = new THREE.InstancedMesh(this.geo.bead, this.glowMat, n), r = rng.fork('stalk')
      let used = 0
      for (let cl = 0; cl < n / 5; cl++) {
        const at = spot(r, inner, outer, size * 0.6)
        if (!at) continue
        const h0 = r.range(0.2, 0.6) * size
        for (let i = 0; i < 5 && used < n; i++) {
          const x = at[0] + r.range(-1, 1) * h0 * 0.25, z = at[1] + r.range(-1, 1) * h0 * 0.25, hh = h0 * r.range(0.45, 1.1)
          e.set(r.range(-0.25, 0.25), r.range(0, 6.28), r.range(-0.25, 0.25)); q.setFromEuler(e)
          const base = p.set(x, terrain.height(x, z), z).clone()
          mesh.setMatrixAt(used, m4.compose(base, q, s.set(hh, hh, hh)))
          // Glowing bead at the tip, where the bent blade ends.
          const tip = new THREE.Vector3(0.22, 1, 0).multiplyScalar(hh).applyQuaternion(q).add(base), br = hh * 0.022
          tips.setMatrixAt(used, m4.compose(tip, q, s.set(br, br * 1.3, br)))
          used++
        }
      }
      mesh.count = tips.count = used
      this._add(mesh, false); this._add(tips, false)
    }
    if (k.clouds) {
      // A sea of cloud below the flier, in banks of overlapping puffs.
      const n = 260, mesh = new THREE.InstancedMesh(this.geo.puff, this.cloudMat, n), r = rng.fork('cloud')
      let used = 0
      for (let bank = 0; bank < 26 && used < n; bank++) {
        const a = r.range(0, Math.PI * 2), d = Math.sqrt(r.range(0, 1)) * size * 26, bx = Math.cos(a) * d, bz = Math.sin(a) * d
        const by = -size * r.range(2.2, 4.5), w = size * r.range(1.5, 4)
        for (let i = 0; i < 10 && used < n; i++) {
          const sc = w * r.range(0.25, 0.6)
          p.set(bx + r.range(-1, 1) * w, by + r.range(-0.2, 0.35) * sc, bz + r.range(-1, 1) * w * 0.6)
          mesh.setMatrixAt(used++, m4.compose(p, q.identity(), s.set(sc * 1.4, sc * 0.6, sc)))
        }
      }
      mesh.count = used
      this._add(mesh, false)
    }
    if (k.crystals) {
      const n = Math.round(30 * k.crystals), mesh = new THREE.InstancedMesh(this.geo.crystal, this.crystalMat, n), r = rng.fork('crystal')
      let used = 0
      for (let cl = 0; cl < n / 4; cl++) {
        const at = spot(r, inner, outer, size * 0.7)
        if (!at) continue
        const h0 = r.range(0.12, 0.5) * size
        for (let i = 0; i < 4 && used < n; i++) {
          e.set(r.range(-0.5, 0.5), r.range(0, 6.28), r.range(-0.5, 0.5)); q.setFromEuler(e)
          const hh = h0 * r.range(0.4, 1)
          mesh.setMatrixAt(used++, m4.compose(p.set(at[0] + r.range(-1, 1) * h0 * 0.2, terrain.height(at[0], at[1]), at[1] + r.range(-1, 1) * h0 * 0.2), q, s.set(hh * 0.5, hh, hh * 0.5)))
        }
      }
      mesh.count = used
      this._add(mesh, true)
    }
  }

  _add(mesh, shadows) {
    mesh.castShadow = shadows; mesh.receiveShadow = true
    mesh.frustumCulled = false
    this.group.add(mesh)
    this.meshes.push(mesh)
  }
}

