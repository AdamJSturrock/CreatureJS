// Import a module graph inside a worker, where import maps do not apply.
// Modules that (directly or through their imports) use a bare specifier such as
// 'three' are fetched, their specifiers rewritten to full URLs, and loaded from
// blob URLs. Everything else loads from its own URL, so module instances (and
// registries such as the clade list) stay shared with the rest of the worker.

const SPEC = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\2/g

/**
 * @param {string} entry  absolute URL of the module to load
 * @param {object} map    bare specifier to URL, e.g. { three: 'https://.../three.module.js' }; keys ending in '/' map prefixes
 * @param {object} [shims] absolute URL to module source used in its place by rewritten modules
 * @returns {Promise<object>} the module namespace
 */
export async function importMapped(entry, map, shims = {}) {
  const bare = s => !/^(\.|\/|[a-z]+:)/i.test(s)
  // Specifiers quoted in comments (usage examples) are not imports.
  const commented = (text, i) => /^\s*(\/\/|\*|\/\*)/.test(text.slice(text.lastIndexOf('\n', i) + 1, i))
  const resolveBare = s => {
    if (map[s]) return map[s]
    const e = Object.entries(map).find(([k]) => k.endsWith('/') && s.startsWith(k))
    return e ? e[1] + s.slice(e[0].length) : undefined
  }
  const src = new Map(), deps = new Map(), direct = new Set(), queue = [entry]
  // Fetch the whole graph reachable from the entry.
  while (queue.length) {
    const batch = queue.splice(0).filter(u => !src.has(u))
    for (const u of batch) src.set(u, null)
    await Promise.all(batch.map(async u => {
      const text = await (await fetch(u)).text()
      src.set(u, text)
      const out = []
      for (const m of text.matchAll(SPEC)) {
        const s = m[3]
        if (commented(text, m.index)) continue
        if (bare(s)) { if (resolveBare(s)) direct.add(u); continue }
        const abs = new URL(s, u).href
        out.push(abs)
        if (!src.has(abs)) queue.push(abs)
      }
      deps.set(u, out)
    }))
  }
  // Which modules need rewriting: those that reach a bare specifier.
  const needs = new Set(direct)
  for (let changed = true; changed;) {
    changed = false
    for (const [u, ds] of deps) if (!needs.has(u) && ds.some(d => needs.has(d))) { needs.add(u); changed = true }
  }
  const blobs = new Map(), busy = new Set()
  const blobOf = u => {
    if (blobs.has(u)) return blobs.get(u)
    if (busy.has(u)) throw new Error(`Import cycle through ${u}`)
    busy.add(u)
    const text = src.get(u).replace(SPEC, (all, pre, q, s, i, whole) => {
      if (commented(whole, i)) return all
      if (bare(s)) { const r = resolveBare(s); return r ? pre + q + r + q : all }
      const abs = new URL(s, u).href
      if (shims[abs]) return pre + q + (blobs.get('shim:' + abs) ?? blobs.set('shim:' + abs, URL.createObjectURL(new Blob([shims[abs]], { type: 'text/javascript' }))).get('shim:' + abs)) + q
      return pre + q + (needs.has(abs) ? blobOf(abs) : abs) + q
    })
    const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
    blobs.set(u, url); busy.delete(u)
    return url
  }
  return import(needs.has(entry) ? blobOf(entry) : entry)
}
