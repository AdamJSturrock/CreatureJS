#!/usr/bin/env node
// Drive the Studio in real Chrome: load, click, drag, type, and take screenshots.
//   node studio/check.mjs --out out/studio --steps load,evolve,phone
// Run it under the GPU slot on shared machines. three is served from node_modules
// in place of the CDN, so it runs offline and fast.
import http from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { extname, join, normalize, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = {}
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i].replace(/^--/, ''), v = process.argv[i + 1]
  if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++ }
}
const out = resolve(String(args.out ?? '/tmp/studio-check'))
const steps = String(args.steps ?? 'load').split(',')
const hash = args.hash ? '#' + args.hash : ''
await mkdir(out, { recursive: true })

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const file = normalize(join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)))
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return }
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(body) }
  catch { res.writeHead(404); res.end() }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/`

// --soft renders on the CPU (SwiftShader): slow, but it needs no GPU slot. It uses a small window.
const launch = () => chromium.launch({
  channel: 'chrome', headless: !args.headed,
  args: args.soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox']
    : ['--use-angle=metal', '--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-features=WebGPU', '--disable-gpu-sandbox']
})
let browser = await launch()
// A GPU process that crashes on page close takes the browser with it: start a fresh one for the next step.
const fresh = async () => { if (!browser.isConnected()) browser = await launch() }
const W = args.soft ? 1100 : 1440, H = args.soft ? 690 : 900
const errors = [], log = []
const report = {}
async function page(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 1, hasTouch: !!opts.touch, isMobile: !!opts.touch, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' })
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.187\.0\/(.*)$/, async route => {
    const rel = route.request().url().replace(/^.*three@0\.187\.0\//, '')
    try { await route.fulfill({ body: await readFile(join(root, 'node_modules/three', rel)), contentType: 'text/javascript' }) } catch { await route.fulfill({ status: 404 }) }
  })
  if (args.offline) await ctx.route(/fonts|fontsource/, r => r.fulfill({ body: '', contentType: 'text/css' }))
  const p = await ctx.newPage()
  p.on('console', m => { const t = m.text(); if (m.type() === 'error') errors.push(t); else if (args.verbose || m.type() === 'warning') log.push(m.type() + ': ' + t) })
  p.on('pageerror', e => errors.push(String(e.stack ?? e)))
  p.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(`HTTP ${r.status()} ${r.url()}`) })
  await p.goto(base + (opts.query ?? '') + (opts.hash ?? hash))
  await p.waitForFunction(() => window.studio?.creature || document.querySelector('#fail:not([hidden])'), null, { timeout: args.soft ? 240000 : 60000 })
  const failed = await p.evaluate(() => !document.querySelector('#fail').hidden && document.querySelector('#fail').textContent)
  if (failed) throw new Error('Studio failed: ' + failed)
  return p
}
const shot = async (p, name) => { const f = join(out, name + '.png'); await p.screenshot({ path: f, timeout: args.soft ? 180000 : 30000 }); console.log('wrote', f); return f }
const settle = (p, ms) => p.waitForTimeout(ms)
const stats = p => p.evaluate(() => ({ fps: Math.round(studio.stats.fps), name: document.querySelector('#name').textContent, genome: studio.genome.clade + '/' + studio.genome.seed, tris: studio.stats.build.triangles, quality: studio.stats.build.quality, ms: studio.stats.build.ms, motionMs: +studio.stats.motionMs.toFixed(3), backend: studio.stage.backend, material: studio.creature.materialKind }))

// Screen position of a body part, from the creature's hit capsules.
const partXY = (p, role) => p.evaluate(role => {
  const c = studio.creature, cam = studio.stage.camera, V = studio.THREE.Vector3
  const h = c.worldHitVolumes().filter(v => v.role === role).sort((a, b) => b.radius - a.radius)[0]
  if (!h) return null
  const m = h.a.clone().add(h.b).multiplyScalar(0.5).project(cam), r = studio.stage.renderer.domElement.getBoundingClientRect()
  void V
  return { x: r.left + (m.x + 1) / 2 * r.width, y: r.top + (1 - m.y) / 2 * r.height }
}, role)

try {
  for (const step of steps) {
    const t0 = Date.now()
    try { await fresh(); await run(step) } catch (e) { errors.push(`[${step}] ` + String(e.stack ?? e)); for (const c of browser.contexts()) await c.close().catch(() => {}) }
    console.log(step, 'done in', Date.now() - t0, 'ms')
  }
} catch (e) {
  errors.push(String(e.stack ?? e))
} finally {
  await browser.close()
  server.close()
}

async function run(step) {
    if (step === 'load') {
      const p = await page({ width: W, height: H })
      await settle(p, args.soft ? 9000 : 3500)
      report.load = await stats(p)
      await shot(p, 'desktop')
      await p.close()
    } else if (step === 'evolve') {
      const p = await page({ width: W, height: H })
      await settle(p, 1500)
      for (let i = 0; i < 3; i++) {
        const before = await p.evaluate(() => studio.genome.seed)
        await p.keyboard.press('Space')
        if (args.soft) {
          // Frames are slow on the CPU: wait for each stage of the growth instead of for time.
          await p.waitForFunction(b => studio.genome.seed !== b && studio.stats.build.quality === 'far', before, { timeout: 120000 }).catch(() => {})
          await shot(p, `evolve-${i}-young`)
          await p.waitForFunction(b => studio.genome.seed !== b && studio.stats.build.quality === 'game', before, { timeout: 120000 })
          await settle(p, 6000); await shot(p, `evolve-${i}-adult`)
        } else {
          await settle(p, 250); await shot(p, `evolve-${i}-a`)
          await settle(p, 700); await shot(p, `evolve-${i}-b`)
          await settle(p, 2600); await shot(p, `evolve-${i}-c`)
        }
        report['evolve' + i] = await stats(p)
      }
      await p.keyboard.press('Control+z'); await settle(p, 2500)
      report.undo = await stats(p)
      await shot(p, 'undo')
      await p.close()
    } else if (step === 'phone') {
      const p = await page({ width: 390, height: 844 }, { touch: true, dpr: 2 })
      await settle(p, 3500)
      report.phone = await stats(p)
      await shot(p, 'phone')
      await p.tap('#tabs button[data-tab="shape"]'); await settle(p, 1500)
      await shot(p, 'phone-shape')
      await p.close()
    } else if (step === 'pick') {
      const p = await page({ width: W, height: H })
      await settle(p, 2500)
      for (const role of ['head', 'leg', 'tail', 'spine']) {
        const xy = await partXY(p, role)
        if (!xy) continue
        await p.mouse.move(xy.x, xy.y); await settle(p, 400)
        await shot(p, 'hover-' + role)
        await p.mouse.click(xy.x, xy.y); await settle(p, 1800)
        await shot(p, 'select-' + role)
        report['select-' + role] = await p.evaluate(() => ({ selected: studio.pick?.selected?.id, handles: studio.handles?.list?.map(h => h.id) }))
      }
      await p.close()
    } else if (step === 'drag') {
      const p = await page({ width: W, height: H })
      await settle(p, 2500)
      const xy = await partXY(p, 'leg')
      await p.mouse.click(xy.x, xy.y); await settle(p, 2000)
      // On-body handles belong to studio/handles.js; skip quietly when its API has moved on.
      const h = await p.evaluate(() => { try { const s = studio.handles?.screen?.(); return Array.isArray(s) ? s[0] : null } catch { return null } })
      if (!h) { report.drag = 'skipped: no handle positions from studio/handles.js'; await p.close(); return }
      const before = await p.evaluate(() => JSON.stringify(studio.genome.genes))
      // Count long frames while dragging.
      await p.evaluate(() => { window.__frames = []; let last = performance.now(); const f = t => { window.__frames.push(t - last); last = t; if (window.__frames.length < 400) requestAnimationFrame(f) }; requestAnimationFrame(f) })
      await p.mouse.move(h.x, h.y); await p.mouse.down()
      for (let i = 1; i <= 30; i++) { await p.mouse.move(h.x + h.dx * i * 4, h.y + h.dy * i * 4); await settle(p, 30) }
      await shot(p, 'drag-mid')
      await p.mouse.up(); await settle(p, 2500)
      const after = await p.evaluate(() => JSON.stringify(studio.genome.genes))
      const frames = await p.evaluate(() => window.__frames)
      report.drag = { changed: before !== after, handle: h.id, long: frames.filter(f => f > 50).length, worst: Math.round(Math.max(...frames)), frames: frames.length }
      await shot(p, 'drag-after')
      await p.close()
    } else if (step === 'edit') {
      const p = await page({ width: W, height: H })
      await settle(p, args.soft ? 6000 : 2000)
      await p.click('#tabs button[data-tab="edit"]'); await settle(p, 800)
      const before = await p.evaluate(() => JSON.stringify(studio.genome.skin.design))
      // Open a part with tools (a tail or a limb) and make it longer.
      const heads = await p.locator('.part-head').count()
      await p.locator('.part-head').nth(Math.min(heads - 1, 3)).click(); await settle(p, 400)
      await shot(p, 'edit-open')
      await p.locator('.part-tools button', { hasText: 'Longer' }).click()
      await p.waitForFunction(b => JSON.stringify(studio.genome.skin.design) !== b, before, { timeout: 20000 })
      await settle(p, args.soft ? 9000 : 2500)
      await shot(p, 'edit-longer')
      const after = await p.evaluate(() => ({ undo: !document.querySelector('#undo').disabled, hint: document.querySelector('#hint').textContent, tris: studio.stats.build.triangles }))
      // Keep a part and roll a new animal round it.
      await p.locator('.part-tools button', { hasText: 'Keep' }).click(); await settle(p, 800)
      const kept = await p.evaluate(() => studio.genome.skin.design.keep)
      await p.keyboard.press('Space'); await settle(p, args.soft ? 14000 : 4000)
      const rolled = await p.evaluate(() => ({ name: document.querySelector('#name').textContent, keep: studio.genome.skin.design?.keep }))
      await shot(p, 'edit-rolled')
      await p.keyboard.press('Control+z'); await settle(p, args.soft ? 9000 : 2500)
      report.edit = { ...after, kept, rolled, undone: await p.evaluate(b => JSON.stringify(studio.genome.skin.design) !== b, before) }
      await p.close()
    } else if (step === 'tabs') {
      const p = await page({ width: W, height: H })
      await settle(p, args.soft ? 8000 : 2000)
      for (const tab of String(args.tabs ?? 'edit,skin,motion,size,breed,planet,share,inside').split(',')) {
        await p.click(`#tabs button[data-tab="${tab}"]`, { timeout: args.soft ? 120000 : 30000 }); await settle(p, +(args.wait ?? 2500))
        report['tab-' + tab] = await p.evaluate(() => ({ fps: Math.round(studio.stats.fps), crowd: studio.crowd.items.filter(i => i.creature).length, motionMs: +studio.stats.motionMs.toFixed(2) }))
        await shot(p, 'tab-' + tab)
      }
      await p.close()
    } else if (step === 'webgl') {
      const p = await page({ width: 1280, height: 800 }, { query: '?webgl' })
      await settle(p, 3000)
      report.webgl = await stats(p)
      await shot(p, 'webgl')
      await p.close()
    } else if (step === 'reduced') {
      const p = await page({ width: 1280, height: 800 }, { reduced: true })
      await settle(p, 2000)
      await p.keyboard.press('Space'); await settle(p, 2500)
      report.reduced = await stats(p)
      await shot(p, 'reduced')
      await p.close()
    } else if (step.startsWith('size')) {
      const p = await page({ width: W, height: H })
      await settle(p, args.soft ? 8000 : 1500)
      await p.click('#tabs button[data-tab="size"]', { timeout: args.soft ? 120000 : 30000 }); await settle(p, 800)
      for (const v of [0, 0.35, 0.7, 1]) {
        // Waits for the rebuilt body at the new size before the picture.
        await p.evaluate(v => studio.setSizeFraction?.(v), v)
        await p.waitForFunction(() => studio.creature.genome.size === studio.genome.size && studio.stats.build.quality === 'game', null, { timeout: 120000 })
        await settle(p, args.soft ? 5000 : 3500)
        report['size-' + v] = await p.evaluate(() => ({ size: studio.genome.size, figure: studio.figures.group.children.find(o => o.visible)?.name ?? null, versus: document.querySelector('.versus')?.textContent }))
        await shot(p, `size-${v}`)
      }
      await p.close()
    } else if (step === 'script') {
      const p = await page({ width: W, height: H })
      await settle(p, 1500)
      report.script = await p.evaluate(String(args.js))
      await settle(p, +(args.wait ?? 2500))
      await shot(p, 'script')
      await p.close()
    }
}
await writeFile(join(out, 'report.json'), JSON.stringify({ report, errors, log }, null, 1))
console.log(JSON.stringify(report, null, 1))
for (const l of new Set(log)) console.log(l)
for (const e of new Set(errors)) console.error('\x1b[31mERROR:\x1b[0m', e)
process.exit(errors.length ? 1 : 0)
