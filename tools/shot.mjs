#!/usr/bin/env node
// Browser renders of creatures: PBR, environment light, soft shadows, filmic tone mapping.
// Runs headless Chrome on the real GPU and fails loudly on console errors or an empty picture.
//   node tools/shot.mjs --clade stalker --seed 3 --out /tmp/a.png
//   --views side,quarter,front,top,head,head-side   --seeds 1,2,3,4,5,6 (one quarter view each)
//   --backend webgl|webgl2|webgpu   webgl is WebGLRenderer with GLSL materials, webgl2 and webgpu are WebGPURenderer with TSL
//   --light studio|rim|dusk   --pose stand|walk@0.3|trot@0.5|run@0.2|call@0.8   --human   --mode color|clay
//   --material auto|stock|glsl|tsl   --quality hero|game|herd|far   --size 3   --archetype name   --genes '{...}'   --age 0.1
//   --tile 640x500   --columns 3   --keep (leave the browser open for 60 s, for debugging)
import http from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { extname, join, normalize, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = {}
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i].replace(/^--/, ''), v = process.argv[i + 1]
  if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++ }
}
const cfg = {
  clade: args.clade, archetype: args.archetype, size: args.size ? +args.size : undefined, age: args.age ? +args.age : undefined,
  genes: args.genes ? JSON.parse(args.genes) : undefined, seeds: args.seeds ? String(args.seeds).split(',').map(Number) : [+(args.seed ?? 1)],
  views: String(args.views ?? (args.seeds ? 'quarter' : 'side,quarter,front,top,head,head-side')).split(','),
  backend: args.backend ?? 'webgl', light: args.light ?? 'studio', pose: args.pose ?? 'stand', human: !!args.human, mode: args.mode ?? 'color',
  material: args.material ?? 'auto', quality: args.quality ?? 'game', tile: String(args.tile ?? '640x500').split('x').map(Number)
}
cfg.columns = +(args.columns ?? Math.min(3, cfg.seeds.length > 1 ? cfg.seeds.length : cfg.views.length))
const out = args.out ?? 'shot.png'

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png' }
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__shot.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page()); return }
  const file = normalize(join(root, decodeURIComponent(url.pathname)))
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return }
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(body) }
  catch { res.writeHead(404); res.end() }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const port = server.address().port

const browser = await chromium.launch({
  channel: 'chrome', headless: !args.keep,
  args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-features=WebGPU', '--disable-gpu-sandbox']
})
const errors = [], warnings = []
let code = 0
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 })
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); else if (m.type() === 'warning') warnings.push(m.text()); else if (args.verbose) console.log('page:', m.text()) })
  page.on('pageerror', e => errors.push(String(e.stack ?? e)))
  page.on('requestfailed', r => errors.push('request failed: ' + r.url()))
  page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(`HTTP ${r.status()} ${r.url()}`) })
  await page.goto(`http://127.0.0.1:${port}/__shot.html`)
  await page.waitForFunction(() => window.shoot || window.loadError, null, { timeout: 30000 })
  const result = await page.evaluate(c => window.loadError ? { error: window.loadError } : window.shoot(c), cfg)
  if (result.error) errors.push(result.error)
  else {
    await writeFile(out, Buffer.from(result.png.split(',')[1], 'base64'))
    for (const s of result.stats) console.log(s)
    console.log(`backend ${result.backend}, ${result.width}x${result.height}, wrote ${out}`)
    for (const t of result.tiles) if (t.coverage < 0.004) errors.push(`empty picture: tile ${t.index} (${t.label}) covers ${(t.coverage * 100).toFixed(2)}%`)
    for (const s of result.stats) if (s.draws > 4) errors.push(`${s.name}: ${s.draws} draw calls, the budget is 4`)
  }
  if (args.keep) await new Promise(r => setTimeout(r, 60000))
} catch (e) {
  errors.push(String(e.stack ?? e))
} finally {
  await browser.close()
  server.close()
}
for (const w of new Set(warnings)) console.warn('\x1b[33mwarning:\x1b[0m', w)
if (errors.length) {
  for (const e of new Set(errors)) console.error('\x1b[31mERROR:\x1b[0m', e)
  code = 1
}
process.exit(code)

// ---------------------------------------------------------------------------------------------
// The page. Plain module code, run in Chrome.

function page() {
  return `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{ "imports": {
  "three": "/node_modules/three/build/three.module.js",
  "three/webgpu": "/node_modules/three/build/three.webgpu.js",
  "three/tsl": "/node_modules/three/build/three.tsl.js",
  "three/addons/": "/node_modules/three/examples/jsm/",
  "xenofauna": "/src/index.js" } }</script>
<style>body { margin: 0; background: #222 }</style></head><body>
<script type="module">
try {
  const THREE = await import('three')
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js')
  const X = await import('xenofauna')
  window.shoot = cfg => shoot(THREE, RoomEnvironment, X, cfg)
} catch (e) { window.loadError = String(e.stack ?? e) }

const LIGHTS = {
  studio: { bg: 0x6c6f73, floor: 0x5d5e60, env: 0.55, key: [0xfff3e6, 2.6, [3, 5, 4]], rim: [0xcfe0ff, 2.2, [-3, 3.5, -4]], fill: [0xbcc8d6, 0x4a4540, 0.35], exposure: 1 },
  rim: { bg: 0x16181c, floor: 0x222326, env: 0.12, key: [0xffe2c4, 0.9, [2.5, 2, 4]], rim: [0xffd6a8, 7, [-0.5, 2.4, -5]], fill: [0x6070a0, 0x101010, 0.15], exposure: 1.1 },
  dusk: { bg: 0x2c3548, floor: 0x3a3630, env: 0.3, key: [0xff9a55, 3.2, [-6, 1.6, 3]], rim: [0x7f9cff, 1.6, [3, 3, -4]], fill: [0x5a6e9a, 0x2a1e18, 0.5], exposure: 1.05 }
}
const VIEWS = { side: [1, 0.08, 0], front: [0, 0.1, 1], back: [0, 0.25, -1], top: [0.001, 1, 0.0001], quarter: [0.75, 0.32, 0.85], rear: [0.8, 0.4, -0.8], low: [0.6, -0.12, 0.9] }
const GAITS = { walk: 0.25, trot: 0.9, run: 2.2, gallop: 3 }

async function shoot(THREE, RoomEnvironment, X, cfg) {
  const [tw, th] = cfg.tile, gpu = cfg.backend !== 'webgl'
  let renderer, W = THREE
  if (gpu) {
    W = await import('three/webgpu')
    renderer = new W.WebGPURenderer({ antialias: true, forceWebGL: cfg.backend === 'webgl2' })
    await renderer.init()
  } else renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(tw, th)
  document.body.append(renderer.domElement)
  const L = LIGHTS[cfg.light] ?? LIGHTS.studio
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = L.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const backend = gpu ? (renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2 (WebGPURenderer)') : 'webgl'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(L.bg)
  const pmrem = new W.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = L.env
  const hemi = new THREE.HemisphereLight(L.fill[0], L.fill[1], L.fill[2])
  const key = new THREE.DirectionalLight(L.key[0], L.key[1]), rim = new THREE.DirectionalLight(L.rim[0], L.rim[1])
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 5
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  scene.add(hemi, key, key.target, rim, rim.target)
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ color: L.floor, roughness: 0.92 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const sheet = document.createElement('canvas'), cols = cfg.columns
  const items = []
  for (const seed of cfg.seeds) for (const view of (cfg.seeds.length > 1 ? [cfg.views[0]] : cfg.views)) items.push({ seed, view })
  const rows = Math.ceil(items.length / cols)
  sheet.width = tw * cols; sheet.height = th * rows
  const ctx = sheet.getContext('2d', { willReadFrequently: true })
  const stats = [], tiles = [], made = new Map()

  const human = cfg.human ? makeHuman(THREE) : null
  if (human) scene.add(human)

  for (const [n, it] of items.entries()) {
    let c = made.get(it.seed)
    if (!c) {
      const t0 = performance.now()
      c = X.createCreature({ clade: cfg.clade, archetype: cfg.archetype, size: cfg.size, age: cfg.age, genes: cfg.genes, seed: it.seed }, { quality: cfg.quality, material: 'stock', renderer })
      const t1 = performance.now()
      const want = cfg.mode === 'clay' ? 'stock' : cfg.material === 'auto' ? (gpu ? 'tsl' : 'glsl') : cfg.material
      let used = want
      try { await c.setMaterial(want) } catch (e) { used = 'stock (' + want + ' failed: ' + e.message + ')'; c.materialKind = null; await c.setMaterial('stock') }
      if (cfg.mode === 'clay') c.mesh.material = c.mesh.material.map(() => new THREE.MeshStandardMaterial({ color: 0xa8a29a, roughness: 0.75 }))
      posed(c, cfg.pose)
      checkFinite(c)
      scene.add(c)
      // Draw calls of the creature alone, without shadows.
      const solo = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, tw / th, 0.01, 1000)
      solo.environment = scene.environment
      const parent = c.parent
      solo.add(c); c.updateMatrixWorld(true)
      frame(THREE, cam, c, 'quarter', null, tw / th)
      renderer.shadowMap.enabled = false
      renderer.info.reset(); renderer.info.autoReset = false
      renderer.render(solo, cam)
      const draws = renderer.info.render.drawCalls ?? renderer.info.render.calls
      renderer.info.autoReset = true
      renderer.shadowMap.enabled = true
      parent.add(c)
      stats.push({ name: c.genome.clade + '/' + c.genome.archetype + ' seed ' + it.seed, size: +c.genome.size.toFixed(2), triangles: c.triangles, joints: c.bones.length, draws, material: used, buildMs: Math.round(t1 - t0), pose: cfg.pose })
      made.set(it.seed, c)
    }
    for (const o of made.values()) o.visible = o === c
    const cam = new THREE.PerspectiveCamera(30, tw / th, 0.01, 2000)
    const box = new THREE.Box3()
    c.updateMatrixWorld(true); c.skeleton.update()
    box.setFromObject(c.mesh, true)
    if (human) placeHuman(human, box, it.view)
    const all = box.clone()
    if (human) all.union(new THREE.Box3().setFromObject(human))
    frame(THREE, cam, c, it.view, all, tw / th)
    // Ground, shadows and lights follow the creature.
    const centre = all.getCenter(new THREE.Vector3()), span = all.getSize(new THREE.Vector3()).length()
    floor.position.set(centre.x, 0, centre.z); floor.scale.setScalar(span * 6)
    const sc = key.shadow.camera, r = span * 0.75
    sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.near = 0.01; sc.far = span * 6; sc.updateProjectionMatrix()
    const k = new THREE.Vector3(...L.key[2]).normalize().multiplyScalar(span * 2), rr = new THREE.Vector3(...L.rim[2]).normalize().multiplyScalar(span * 2)
    key.position.copy(centre).add(k); key.target.position.copy(centre)
    rim.position.copy(centre).add(rr); rim.target.position.copy(centre)
    // Background plate first, then the creature, so an empty picture is caught.
    c.visible = false
    if (human) human.visible = false
    renderer.render(scene, cam)
    const ox = (n % cols) * tw, oy = Math.floor(n / cols) * th
    ctx.drawImage(renderer.domElement, ox, oy)
    const plate = ctx.getImageData(ox, oy, tw, th).data
    c.visible = true
    if (human) human.visible = true
    renderer.render(scene, cam)
    ctx.drawImage(renderer.domElement, ox, oy)
    const img = ctx.getImageData(ox, oy, tw, th).data
    let diff = 0
    for (let i = 0; i < img.length; i += 4) if (Math.abs(img[i] - plate[i]) + Math.abs(img[i + 1] - plate[i + 1]) + Math.abs(img[i + 2] - plate[i + 2]) > 18) diff++
    tiles.push({ index: n, label: it.view + ' seed ' + it.seed, coverage: diff / (tw * th) })
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '13px system-ui, sans-serif'
    ctx.fillText(it.view + (cfg.seeds.length > 1 ? '  seed ' + it.seed : ''), ox + 10, oy + 20)
  }
  const first = [...made.values()][0]
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '13px system-ui, sans-serif'
  ctx.fillText(first.genome.clade + '/' + first.genome.archetype + '  ' + first.genome.size.toFixed(2) + ' m  ' + cfg.light + '  ' + backend + '  ' + cfg.pose + (cfg.human ? '  figure 1.8 m' : ''), 10, sheet.height - 10)
  return { png: sheet.toDataURL('image/png'), width: sheet.width, height: sheet.height, backend, stats, tiles }
}

function posed(c, pose) {
  const [name, at] = String(pose).split('@'), x = at === undefined ? 0 : +at, dt = 1 / 60
  c.update(dt)
  if (name === 'stand' || !name) { for (let i = 0; i < 90; i++) c.update(dt); return }
  if (name in GAITS) {
    const hip = Math.max(0.05, c.plan.bounds.max[1] * 0.55), g = c.motion.gravity ?? 9.81
    const v = c.motion.gears?.[name] ?? Math.sqrt(GAITS[name] * g * hip)
    for (let i = 0; i < 240; i++) c.update(dt, { velocity: [0, 0, v] })
    // Then run on to the asked phase of the stride, when motion reports one.
    const ph = () => c.motion.state.phase % 1
    if (typeof c.motion.state.phase === 'number' && c.motion.state.phase !== 0) {
      let last = ph(), steps = 0
      while (steps++ < 600) { c.update(dt, { velocity: [0, 0, v] }); const p = ph(); if ((last <= x && p >= x) || (last > p && (x >= last || x <= p))) break; last = p }
    } else for (let i = 0; i < Math.round(x * 60); i++) c.update(dt, { velocity: [0, 0, v] })
    return
  }
  for (let i = 0; i < 30; i++) c.update(dt)
  c.play(name)
  for (let i = 0; i < Math.round(x * 60); i++) c.update(dt)
}

function checkFinite(c) {
  for (const [k, a] of Object.entries(c.mesh.geometry.attributes)) for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) throw new Error('non-finite ' + k + ' at ' + i)
  for (const b of c.bones) if (!Number.isFinite(b.position.x + b.position.y + b.position.z + b.quaternion.w + b.scale.x)) throw new Error('non-finite bone ' + b.name)
  if (!Number.isFinite(c.mesh.boundingSphere.radius)) throw new Error('non-finite bounding sphere')
}

function frame(THREE, cam, c, view, box, aspect) {
  const head = view.startsWith('head'), dir = new THREE.Vector3(...(VIEWS[head ? view.slice(5) || 'quarter' : view] ?? VIEWS.quarter)).normalize()
  let centre, w, h, depth
  if (head || !box) {
    const hc = c.plan.chains.find(k => k.role === 'head') ?? c.plan.chains[0]
    const pts = hc.joints.map(j => c.bones[j].getWorldPosition(new THREE.Vector3()))
    const b = new THREE.Box3().setFromPoints(pts), R = Math.max(hc.radiusAt(0), hc.radiusAt(0.5), hc.radiusAt(1)) * 1.6
    b.expandByScalar(R)
    if (!head) b.setFromObject(c.mesh, true)
    box = b
  }
  centre = box.getCenter(new THREE.Vector3())
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize()
  if (right.lengthSq() < 0.5) right.set(1, 0, 0)
  const up = new THREE.Vector3().crossVectors(dir, right)
  const s = box.getSize(new THREE.Vector3())
  const ext = v => Math.abs(v.x) * s.x + Math.abs(v.y) * s.y + Math.abs(v.z) * s.z
  w = ext(right); h = ext(up); depth = ext(dir)
  const fov = cam.fov * Math.PI / 180, need = Math.max(h, w / aspect) * (head ? 1.25 : 1.12)
  const dist = need / 2 / Math.tan(fov / 2) + depth / 2
  cam.position.copy(centre).addScaledVector(dir, dist)
  cam.up.copy(Math.abs(dir.y) > 0.99 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0))
  cam.lookAt(centre)
  cam.near = Math.max(0.005, dist - depth * 2); cam.far = dist + depth * 4 + 10
  cam.updateProjectionMatrix()
}

// A plain 1.8 m figure for scale.
function makeHuman(THREE) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x9a9690, roughness: 0.8 })
  const cap = (r, l, x, y, z, rz = 0) => { const s = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 12), m); s.position.set(x, y, z); s.rotation.z = rz; s.castShadow = s.receiveShadow = true; g.add(s) }
  cap(0.065, 0.78, 0.1, 0.47, 0, 0.02); cap(0.065, 0.78, -0.1, 0.47, 0, -0.02)
  cap(0.16, 0.42, 0, 1.18, 0); cap(0.05, 0.62, 0.24, 1.12, 0, 0.08); cap(0.05, 0.62, -0.24, 1.12, 0, -0.08)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), m); head.scale.set(0.9, 1.15, 1); head.position.set(0, 1.67, 0); head.castShadow = true; g.add(head)
  g.name = 'human 1.8 m'
  return g
}
function placeHuman(h, box, view) {
  const pad = 0.5
  if (view.startsWith('side') || view === 'top') h.position.set(0, 0, box.max.z + pad + 0.3)
  else h.position.set(box.max.x + pad + 0.25, 0, (box.min.z + box.max.z) / 2)
  h.rotation.y = view.startsWith('side') ? Math.PI / 2 : 0
}
</script></body></html>`
}
