// The stage: renderer, light, ground, air and camera. One creature owns it.
// Everything scales with the animal, from a 3 cm mite to a 100 m colossus:
// lights carry no distance falloff, and the ground, props, fog and shadows are
// sized from the creature each time its size changes.

import * as THREE from 'three/webgpu'
import { mix, positionWorld, mx_noise_float, uniform, float, screenUV, smoothstep, vec2, length, time, texture, min, cameraPosition } from 'three/tsl'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { makeTerrain } from './terrain.js'
import { Props } from './props.js'
import { homeFor } from './biomes.js'
import { grainTexture, CELLS } from './grain.js'
import { Pace } from './pace.js'

/**
 * Make a renderer: WebGPU when the browser has it, else WebGPURenderer's WebGL 2 backend.
 * @returns {Promise<THREE.WebGPURenderer>}
 */
export async function makeRenderer({ antialias = true, forceWebGL = false } = {}) {
  const attempts = forceWebGL ? [true] : [false, true]
  let last
  for (const webgl of attempts) {
    try {
      const r = new THREE.WebGPURenderer({ antialias, forceWebGL: webgl, powerPreference: 'high-performance' })
      await r.init()
      return r
    } catch (e) { last = e }
  }
  throw last ?? new Error('No WebGPU or WebGL 2')
}

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3()

export class Stage {
  /** @param {THREE.WebGPURenderer} renderer  @param {HTMLElement} host */
  constructor(renderer, host) {
    this.renderer = renderer
    this.host = host
    this.backend = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
    this.pace = new Pace(renderer)
    renderer.setPixelRatio(this.pace.ratio)
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    host.append(renderer.domElement)

    const scene = this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.01, 1000)
    this.size = 1
    this.path = 4
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

    // Sky: a dark vertical gradient with a faint glow at the horizon behind the animal.
    this.sky = { top: uniform(new THREE.Color(0x06080a)), horizon: uniform(new THREE.Color(0x161b20)) }
    const v = screenUV.y, glow = smoothstep(0.75, 0.0, length(screenUV.sub(vec2(0.5, 0.42))))
    scene.backgroundNode = mix(this.sky.horizon, this.sky.top, smoothstep(0.25, 1.0, v.oneMinus())).add(this.sky.horizon.mul(glow.mul(0.35)))
    scene.fog = new THREE.Fog(0x161b20, 10, 60)

    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.18

    // Soft key as a spot: a pool of light that follows the animal, so it stands in a lit clearing.
    const key = this.key = new THREE.SpotLight(0xffe6c8, 7, 0, 0.34, 1, 0)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.bias = -0.0003
    key.shadow.radius = 6
    this.rim = new THREE.DirectionalLight(0x9cc0ff, 4.5)
    this.fill = new THREE.HemisphereLight(0x6f8098, 0x1c1814, 0.32)
    this.under = new THREE.DirectionalLight(0x6a7f99, 0.35)
    scene.add(key, key.target, this.rim, this.rim.target, this.fill, this.under, this.under.target)

    // Ground: a disc of terrain under the animal, rebuilt when the scale changes.
    this.groundTint = { low: uniform(new THREE.Color(0x1d1c1a)), high: uniform(new THREE.Color(0x2e2b27)), fleck: uniform(new THREE.Color(0x3b3a33)), scale: uniform(1), caustic: uniform(0), light: uniform(new THREE.Color(0xd8f4ff)) }
    // Dull dry ground: little specular, so back light does not glare off it.
    const gm = this.groundMat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95, metalness: 0, specularIntensity: 0.12 })
    const gp = positionWorld.xz.div(this.groundTint.scale)
    // The grain is read from one small tiling picture; noise worked out per pixel here cost most of the frame.
    // Fine grain takes two turned and unequal copies, so the tile never shows.
    const grain = grainTexture(), at = (p, f) => texture(grain, p.mul(f / CELLS)), turned = vec2(gp.x.mul(0.8).sub(gp.y.mul(0.6)), gp.x.mul(0.6).add(gp.y.mul(0.8)))
    const big = at(gp, 0.35).r, mid = at(gp, 2.3).r, cells = at(gp, 5.5).g
    const fine = at(gp, 19).r.add(at(turned, 13.1).r).sub(1).mul(0.75).add(0.5)
    gm.colorNode = mix(mix(this.groundTint.low, this.groundTint.high, big.mul(0.6).add(mid.mul(0.4))), this.groundTint.fleck, smoothstep(0.66, 0.86, fine).mul(0.32)).mul(smoothstep(0.0, 0.35, cells).mul(0.25).add(0.75))
    // Under water, light from the surface dances on the floor.
    const drift = time.mul(0.11), web = min(at(gp.add(vec2(drift, drift.mul(0.6)).div(3)), 3.1).g, at(turned.sub(vec2(drift.mul(0.7), drift).div(3)), 2.6).g)
    const caustic = smoothstep(0.3, 0.85, web).pow(2)
    gm.emissiveNode = this.groundTint.light.mul(caustic.mul(this.groundTint.caustic).mul(0.12))
    gm.roughnessNode = float(0.75).add(fine.mul(0.2))
    this.ground = null
    this.water = null
    this.terrain = makeTerrain({ size: 1 })

    // Contact shadow: a soft dark ellipse under the body, on top of the real shadow.
    const blob = document.createElement('canvas')
    blob.width = blob.height = 128
    const bc = blob.getContext('2d'), grad = bc.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'rgba(0,0,0,0.85)'); grad.addColorStop(0.45, 'rgba(0,0,0,0.45)'); grad.addColorStop(1, 'rgba(0,0,0,0)')
    bc.fillStyle = grad; bc.fillRect(0, 0, 128, 128)
    const bt = new THREE.CanvasTexture(blob)
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial({ map: bt, transparent: true, depthWrite: false, opacity: 0.75 }))
    this.contact.rotation.x = -Math.PI / 2
    this.contact.renderOrder = 1
    scene.add(this.contact)

    this.props = new Props(scene)
    this.dust = this._makeDust()
    this.home = homeFor('slate')
    this.figures = new THREE.Group()
    scene.add(this.figures)

    this.view = new CameraRig(this.camera, renderer.domElement)
    this.resize()
    addEventListener('resize', () => this.resize())
  }

  resize() {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.view.aspect = w / h
  }

  _makeDust() {
    const n = 260, geo = new THREE.IcosahedronGeometry(1, 0)
    const mat = new THREE.MeshBasicNodeMaterial({ color: 0xfff0d8, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })
    const mesh = new THREE.InstancedMesh(geo, mat, n)
    mesh.frustumCulled = false
    mesh.userData.seeds = Float32Array.from({ length: n * 4 }, (_, i) => fract(Math.sin(i * 91.7) * 43758.5453))
    this.scene.add(mesh)
    return mesh
  }

  /**
   * Set the home and scale. Rebuilds ground, props, fog and shadows for an animal of `size` metres.
   * @param {object} o { scheme, medium, grounded, size }
   */
  setHome({ scheme, medium = 'land', grounded = true, size = this.size }) {
    const home = homeFor(scheme, medium, grounded), same = home.id === this.home.id && Math.abs(Math.log(size / this.size)) < 0.25 && this.ground
    this.home = home
    this.size = size
    this.path = Math.max(size * 3.2, 0.5)
    if (same) return
    this.sky.top.value.setHex(home.sky[0]); this.sky.horizon.value.setHex(home.sky[1])
    this.scene.fog.color.setHex(home.sky[1])
    this.key.color.setHex(home.key); this.rim.color.setHex(home.rim)
    this.groundTint.low.value.setHex(home.ground[0]); this.groundTint.high.value.setHex(home.ground[1]); this.groundTint.fleck.value.setHex(home.ground[2])
    this.groundTint.scale.value = size
    const rough = home.props === 'dunes' ? 0.15 : home.props === 'ice' ? 0.35 : home.water ? 0.4 : 0.55
    this.terrain = makeTerrain({ size, rough, seed: 11 })
    this._makeGround(size, home)
    this.props.place(home, this.terrain, size, this.path)
    this.contact.visible = !!this.ground && grounded
    this.scene.environmentIntensity = home.water ? 0.1 : home.air ? 0.35 : 0.18
    this.groundTint.caustic.value = home.water ? 1 : 0
    this.groundTint.light.value.setHex(home.key)
    this.fill.intensity = home.air ? 1.1 : home.water ? 0.6 : 0.5
    // The fill is the home's own sky, so ground away from the pool of light keeps its colour.
    this.fill.color.setHex(home.sky[1]).lerp(new THREE.Color(home.key), 0.25).multiplyScalar(home.air || home.water ? 1.6 : 2.2)
    this.fill.groundColor.setHex(home.ground[0])
  }

  _makeGround(size, home) {
    if (this.ground) { this.scene.remove(this.ground); this.ground.geometry.dispose() }
    if (this.water) { this.scene.remove(this.water); this.water.geometry.dispose(); this.water = null }
    this.ground = null
    if (home.air) return
    // Fine near the walking ring, coarse far away: polar grid.
    const R = size * 60, rings = 120, segs = 180, pos = [], idx = []
    for (let i = 0; i <= rings; i++) {
      const r = R * (i / rings) ** 2.2
      for (let s = 0; s < segs; s++) {
        const a = s / segs * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r
        pos.push(x, this.terrain.height(x, z), z)
      }
    }
    for (let i = 0; i < rings; i++) for (let s = 0; s < segs; s++) {
      const a = i * segs + s, b = i * segs + (s + 1) % segs, c = a + segs, d = b + segs
      idx.push(a, b, c, b, d, c)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    this.ground = new THREE.Mesh(g, this.groundMat)
    this.ground.receiveShadow = true
    this.ground.name = 'ground'
    this.scene.add(this.ground)
    if (home.water) {
      // A dark ceiling of water far above, seen from below: a faint moving sheen.
      const wm = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false })
      const wp = positionWorld.xz.div(this.groundTint.scale)
      const ripple = mx_noise_float(wp.mul(0.8).add(time.mul(0.05))).mul(0.5).add(0.5)
      wm.colorNode = this.sky.horizon.mul(ripple.mul(1.6).add(0.6))
      // Fade the far ceiling into the haze so no hard horizon shows.
      const far = positionWorld.xz.sub(cameraPosition.xz).length().div(this.groundTint.scale)
      wm.opacityNode = float(0.55).mul(smoothstep(22, 7, far))
      this.water = new THREE.Mesh(new THREE.CircleGeometry(R, 64), wm)
      this.water.rotation.x = Math.PI / 2
      this.water.position.y = size * 6
      this.scene.add(this.water)
    }
  }

  /**
   * Follow the creature: light pool, contact shadow, fog and camera.
   * @param {number} dt
   * @param {object} c  { position, heading, centre: Vector3, radius, footprint: [w, l], grounded }
   */
  update(dt, c) {
    const s = this.size, cam = this.camera
    if (c) {
      this.view.follow(c, dt)
      const k = this.key
      k.target.position.copy(c.centre)
      // Key from the front left of the view, high; rim from behind the animal as the camera sees it.
      const viewDir = tmp.copy(cam.position).sub(c.centre).setY(0).normalize()
      const side = tmp2.set(-viewDir.z, 0, viewDir.x)
      k.position.copy(c.centre).addScaledVector(viewDir, s * 3.2).addScaledVector(side, -s * 3.6).setY(c.centre.y + s * 6.5)
      k.angle = 0.34
      k.shadow.camera.near = s * 2; k.shadow.camera.far = s * 20
      k.shadow.normalBias = s * 0.004
      this.rim.target.position.copy(c.centre)
      this.rim.position.copy(c.centre).addScaledVector(viewDir, -s * 3).addScaledVector(side, s * 1.2).setY(c.centre.y + s * 4.2)
      this.under.target.position.copy(c.centre)
      this.under.position.copy(c.centre).addScaledVector(viewDir, s * 2).setY(c.centre.y - s * 2)
      if (c.grounded && this.ground) {
        const g = this.terrain.height(c.position.x, c.position.z)
        this.contact.position.set(c.position.x, g + s * 0.004, c.position.z)
        this.contact.rotation.z = c.heading
        this.contact.scale.set(c.footprint[0] * 1.25, c.footprint[1] * 1.1, 1)
        this.contact.visible = true
      } else this.contact.visible = false
    }
    // Fog from just behind the animal to a dark distance.
    const d = cam.position.distanceTo(this.view.target)
    const haze = this.home.haze ?? 0.5
    this.scene.fog.near = d * (0.9 + (1 - haze) * 0.6)
    this.scene.fog.far = d * (3.2 + (1 - haze) * 4)
    cam.near = Math.max(0.002, d * 0.02); cam.far = d * 40
    cam.updateProjectionMatrix()
    this._moveDust(dt)
    this._makeRoom(dt)
  }

  _moveDust(dt) {
    const m = this.dust, seeds = m.userData.seeds, t = this.time = (this.time ?? 0) + (this.reduced ? dt * 0.2 : dt)
    const centre = this.view.target, s = this.size, mat = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3()
    const water = this.home.water, span = s * 3.5
    for (let i = 0; i < m.count; i++) {
      const a = seeds[i * 4], b = seeds[i * 4 + 1], c = seeds[i * 4 + 2], e = seeds[i * 4 + 3]
      const fall = water ? 0.02 : -0.01
      p.set(
        centre.x + (fract(a + t * 0.004 * (e - 0.5)) - 0.5) * span * 2,
        centre.y + (fract(b - t * fall + Math.sin(t * 0.3 + a * 9) * 0.01) - 0.4) * span * 0.9,
        centre.z + (fract(c + t * 0.003 * (a - 0.5)) - 0.5) * span * 2)
      const r = s * (water ? 0.0035 : 0.0022) * (0.5 + e)
      mat.compose(p, q, sc.set(r, r, r))
      m.setMatrixAt(i, mat)
    }
    m.instanceMatrix.needsUpdate = true
  }

  render() { this.renderer.render(this.scene, this.camera) }

  // An open panel takes the right of the screen (or the bottom on a phone); slide the picture
  // so the animal stays in the free part, without changing the perspective.
  _makeRoom(dt) {
    const el = this.renderer.domElement, w = el.clientWidth, h = el.clientHeight, panel = document.getElementById('panel')
    let x = 0, y = 0
    if (panel && !panel.hidden) {
      const r = panel.getBoundingClientRect()
      if (r.width < w * 0.7) x = Math.min(r.width * 0.55, (w - r.left + 20) / 2)
      else y = Math.min(r.height * 0.5, h * 0.25)
    }
    const k = 1 - Math.exp(-dt * 5), o = this.room ??= { x: 0, y: 0 }
    o.x += (x - o.x) * k; o.y += (y - o.y) * k
    if (Math.abs(o.x) < 0.5 && Math.abs(o.y) < 0.5) { if (this.camera.view?.enabled) this.camera.clearViewOffset(); return }
    this.camera.setViewOffset(w, h, o.x, o.y, w, h)
  }
}

const fract = x => x - Math.floor(x)

/**
 * Orbit, follow and idle drift in one. Angles are relative to the animal's heading,
 * so a walking animal stays in a three-quarter view while the ground moves under it.
 */
export class CameraRig {
  constructor(camera, dom) {
    this.camera = camera
    this.dom = dom
    this.yaw = 0.95; this.pitch = 0.2; this.zoom = 1
    this.want = { yaw: this.yaw, pitch: this.pitch, zoom: 1 }
    this.target = new THREE.Vector3()
    this.ref = 0
    this.idle = 0
    this.dist = 4
    this.aspect = 1
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.offset = new THREE.Vector3()
    this.aim = new THREE.Vector3()
    this.snap = true
  }
  /** Turn by pointer pixels. */
  orbit(dx, dy) {
    this.want.yaw -= dx * 0.006
    this.want.pitch = THREE.MathUtils.clamp(this.want.pitch + dy * 0.004, -0.15, 1.25)
    this.idle = 0
  }
  dolly(f) {
    this.want.zoom = THREE.MathUtils.clamp(this.want.zoom * f, 0.35, 3.5)
    this.idle = 0
  }
  /** Frame a radius around the animal. */
  follow(c, dt) {
    this.idle += dt
    const k = 1 - Math.exp(-dt * 3.5)
    // Follow the heading slowly, so turns read as turns.
    let dh = c.heading - this.ref
    dh -= Math.round(dh / (Math.PI * 2)) * Math.PI * 2
    this.ref += dh * (this.snap ? 1 : 1 - Math.exp(-dt * 0.6))
    if (this.idle > 6 && !this.reduced) this.want.yaw += dt * 0.07 * Math.sin(this.idle * 0.05 + 1)
    this.yaw += (this.want.yaw - this.yaw) * k
    this.pitch += (this.want.pitch - this.pitch) * k
    this.zoom += (this.want.zoom - this.zoom) * k
    const fov = this.camera.fov * Math.PI / 180, fit = c.radius / Math.sin(Math.min(fov, fov * this.aspect) / 2)
    // Room for the title above and the dock below.
    const want = fit * 1.38 * this.zoom
    this.dist = this.snap ? want : this.dist + (want - this.dist) * (1 - Math.exp(-dt * 2.2))
    const aim = this.aim.copy(c.centre).setY(c.centre.y + c.radius * 0.05)
    if (this.snap) this.target.copy(aim)
    else this.target.lerp(aim, 1 - Math.exp(-dt * 6))
    this.snap = false
    const a = this.ref + this.yaw, cp = Math.cos(this.pitch)
    this.offset.set(Math.sin(a) * cp, Math.sin(this.pitch), Math.cos(a) * cp).multiplyScalar(this.dist)
    this.camera.position.copy(this.target).add(this.offset)
    // Keep the lens above the ground.
    if (c.groundAt) this.camera.position.y = Math.max(this.camera.position.y, c.groundAt(this.camera.position.x, this.camera.position.z) + c.radius * 0.08)
    this.camera.lookAt(this.target)
  }
}
