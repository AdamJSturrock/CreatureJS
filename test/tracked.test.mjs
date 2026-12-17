// A fresh clone must run: every file that the code imports is in git.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = normalize(join(dirname(fileURLToPath(import.meta.url)), '..')), tracked = new Set(execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n'))
const missing = files => {
  const out = []
  for (const f of files) {
    if (!/^(src|studio|tools|examples)\/.*\.m?js$/.test(f) || !existsSync(join(root, f))) continue
    const code = readFileSync(join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const m of code.matchAll(/(?:^|[\s;])(?:import|export)\s[^'"`]*?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]/gm)) {
      const to = normalize(join(dirname(f), m[1] ?? m[2]))
      if (/\.m?js$/.test(to) && !tracked.has(to)) out.push(`${f} imports ${to}`)
    }
  }
  return out
}
test('every imported file is committed', () => assert.deepEqual(missing(tracked), []))
test('the check can fail', () => { tracked.delete('src/core/rng.js'); assert.ok(missing(tracked).length > 5); tracked.add('src/core/rng.js') })
