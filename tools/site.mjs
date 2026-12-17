#!/usr/bin/env node
// Pack the website into a few files: node tools/site.mjs --out out/site
// The library needs no build step; this only makes the public pages load quickly and surely.
// Every page and the build worker become one file each, with the content's hash in the name,
// so a browser never mixes files from two versions.
import { build } from 'esbuild'
import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), at = process.argv.indexOf('--out')
const out = resolve(at > 0 ? process.argv[at + 1] : join(root, 'out/site'))
await rm(out, { recursive: true, force: true }); await mkdir(join(out, 'assets'), { recursive: true })

const swap = (text, from, to, where) => {
  if (text.split(from).length !== 2) throw new Error(`site: expected exactly one "${from.slice(0, 60)}" in ${where}`)
  return text.replace(from, () => to)
}
const three = kind => ({
  three: join(root, 'node_modules/three/build', kind === 'webgpu' ? 'three.webgpu.js' : 'three.module.js'),
  'three/webgpu': join(root, 'node_modules/three/build/three.webgpu.js'), 'three/tsl': join(root, 'node_modules/three/build/three.tsl.js'),
  'three/addons': join(root, 'node_modules/three/examples/jsm'), creaturejs: join(root, 'src/index.js')
})
const common = { bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'eof', metafile: true, outdir: join(out, 'assets'), entryNames: '[name]-[hash]', chunkNames: 'part-[hash]', absWorkingDir: root, logLevel: 'warning' }
const entryOf = (r, name) => {
  const hit = Object.keys(r.metafile.outputs).map(k => k.split('/').pop()).filter(f => new RegExp(`^${name}-[A-Z0-9]+\\.js$`).test(f))
  if (hit.length !== 1) throw new Error(`site: ${hit.length} files named ${name}`)
  return hit[0]
}

// The worker. By itself it rewrites imports as it starts, because import maps do not reach workers; packed, it has nothing to rewrite.
const BODY = '../body/build.js', REMAP = './remap.js'
const keep = { name: 'keep-mesh', setup (b) {
  b.onLoad({ filter: /studio\/worker\.js$/ }, async a => ({ loader: 'js', contents: swap(await readFile(a.path, 'utf8'), `import('${REMAP}').then(m => m.importMapped(entry, map, { [build]: shim }))`, "import('../src/runtime/creature.js')", a.path) }))
  b.onResolve({ filter: /body\/build\.js$/ }, a => a.importer.endsWith('src/runtime/creature.js') ? { path: 'kept-build', namespace: 'kept' } : undefined)
  b.onLoad({ filter: /.*/, namespace: 'kept' }, () => ({ loader: 'js', resolveDir: join(root, 'src/runtime'), contents: `import { buildBody as b } from '${BODY}'\nexport * from '${BODY}'\nexport function buildBody (...a) { const m = b(...a); self.__studioKeep?.(m); return m }` }))
} }
const worker = entryOf(await build({ ...common, splitting: true, entryPoints: [join(root, 'studio/worker.js')], alias: three('webgl'), plugins: [keep] }), 'worker')
const named = { name: 'worker-name', setup (b) {
  b.onLoad({ filter: /studio\/builder\.js$/ }, async a => ({ loader: 'js', contents: swap(await readFile(a.path, 'utf8'), "new URL('./worker.js', import.meta.url)", `new URL('./${worker}', import.meta.url)`, a.path) }))
} }

async function page (file) {
  let html = await readFile(join(root, file), 'utf8')
  const map = html.match(/\s*<script type="importmap">([\s\S]*?)<\/script>/), name = file.replace(/^.*\//, '').replace('.html', '').replace('index', 'studio')
  const alias = three(/"three": *"[^"]*three\.webgpu\.js"/.test(map?.[1] ?? '') ? 'webgpu' : 'webgl')
  const tag = html.match(/<script type="module"(?: src="([^"]+)")?>([\s\S]*?)<\/script>/)
  if (!tag) throw new Error('site: no module script in ' + file)
  const dir = dirname(join(root, file))
  const r = await build({ ...common, splitting: true, alias, plugins: [named], ...(tag[1] ? { entryPoints: { [name]: join(dir, tag[1]) } } : { entryPoints: { [name]: 'page:' + name }, plugins: [named, { name: 'page', setup (b) {
    b.onResolve({ filter: /^page:/ }, a => ({ path: a.path, namespace: 'page' }))
    b.onLoad({ filter: /.*/, namespace: 'page' }, () => ({ contents: tag[2], loader: 'js', resolveDir: dir }))
  } }] }) })
  const entry = entryOf(r, name), up = relative(dir, root), base = (up ? up + '/' : '') + 'assets/'
  // What the entry needs before it can start is asked for at once, not when it is discovered.
  const first = Object.entries(r.metafile.outputs).find(([k]) => k.endsWith(entry))[1].imports.filter(i => i.kind === 'import-statement').map(i => i.path.split('/').pop())
  const links = [...new Set(first)].map(f => `<link rel="modulepreload" href="${base}${f}">`).join('\n')
  html = html.replace(map?.[0] ?? '', () => '\n' + links).replace(tag[0], () => `<script type="module" src="${base}${entry}" onerror="const k = 'again' + location.pathname, n = +(sessionStorage[k] ?? 0); if (n < 2) { sessionStorage[k] = n + 1; location.reload() }"></script>`)
  html = swap(html, '</body>', `<script>setTimeout(() => { if (document.querySelector('canvas')) return sessionStorage.removeItem('again' + location.pathname)
const p = document.createElement('p'); p.style.cssText = 'position:fixed;inset:auto 0 45% 0;margin:auto;text-align:center;color:#eceae4;font:16px system-ui;z-index:99'
p.innerHTML = 'This is taking longer than it should. <a href="" style="color:inherit">Reload the page</a>'; document.body.append(p) }, 12000)</script></body>`, file)
  await mkdir(dirname(join(out, file)), { recursive: true }); await writeFile(join(out, file), html)
  return entry
}
const pages = ['index.html', ...(await readdir(join(root, 'examples'))).filter(f => f.endsWith('.html')).map(f => 'examples/' + f)]
for (const p of pages) console.log(p, '->', await page(p))
await mkdir(join(out, 'studio'), { recursive: true })
await cp(join(root, 'studio/studio.css'), join(out, 'studio/studio.css')); await cp(join(root, 'LICENSE'), join(out, 'LICENSE')); await cp(join(root, 'THIRD_PARTY.md'), join(out, 'THIRD_PARTY.md')); await writeFile(join(out, '.nojekyll'), '')
console.log('worker ->', worker)
