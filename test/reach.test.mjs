// Work nobody can see is not finished: every module in src/ must be reached from the library's
// entry or from the public pages. Fur and mouths were both built, tested and never connected.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const START = ['src/index.js', 'studio/main.js', 'studio/worker.js']
// Modules a developer imports by name, with the reason.
const ALONE = {
  'src/runtime/export.js': 'GLB export, imported when somebody exports',
  'src/rig/': 'rig tools for developers and agents',
  'src/body/check.js': 'used by tests and tools', 'src/body/validate.js': 'used by tests and tools', 'src/motion/grounds.js': 'slopes for tests and tools',
  'src/clades/kit/mouths/check.js': 'used by the gates'
}
// Built, not connected yet. Connect it and take it off this list; add nothing to it lightly.
const WAITING = ['src/fur/', 'src/clades/kit/mouths/']
const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"\n]+)\1/g

export function unreached(start = START) {
  const seen = new Set(), go = f => {
    if (seen.has(f) || !existsSync(join(root, f))) return
    seen.add(f)
    const text = readFileSync(join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const m of text.matchAll(SPEC)) go(relative(root, resolve(dirname(join(root, f)), m[2])))
  }
  start.forEach(go)
  const all = readdirSync(join(root, 'src'), { recursive: true }).filter(f => f.endsWith('.js')).map(f => join('src', f))
  return all.filter(f => !seen.has(f) && !Object.keys(ALONE).some(a => f.startsWith(a)))
}

test('every module is used by the library or the public pages', () => {
  const all = unreached(), lost = all.filter(f => !WAITING.some(w => f.startsWith(w)))
  assert.deepEqual(lost, [], 'built but not connected:\n  ' + lost.join('\n  '))
})
test('the waiting list holds only what still waits', () => {
  const all = unreached()
  assert.deepEqual(WAITING.filter(w => !all.some(f => f.startsWith(w))), [], 'connected now, so take it off the list')
})
test('the check can fail', () => assert.ok(unreached(['src/core/math.js']).length > 50))
