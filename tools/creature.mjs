#!/usr/bin/env node
// CreatureJS on the command line. Every command prints JSON, so it can be scripted.
//
//   node tools/creature.mjs new rex --clade stalker --seed 3
//   node tools/creature.mjs tweak rex legs.length+0.2 size=3.5
//   node tools/creature.mjs look rex --views side,quarter --out rex.png
//   node tools/creature.mjs pose rex '{"jaw.open":"80%","spine.arch":0.3}'
//   node tools/creature.mjs strip rex --action walk --out walk.png
//   node tools/creature.mjs export rex --out rex.glb --clips idle,walk,run,call,strike
//
// Creatures live as small JSON files in a workspace folder (--workspace, $CREATURE_WORKSPACE,
// or ./creature-workspace), with undo history. A creature argument may also be a path to a
// genome .json file or inline JSON such as '{"clade":"stalker","seed":3}'.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sheet, render, png, VIEWS } from './raster.mjs'
import { resolveGenome, grow, CLADES, readGene, writeGene, describeGenes } from '../src/genome/genome.js'
import '../src/clades/index.js'
import { buildBody } from '../src/body/build.js'
import { paint } from '../src/skin/paint.js'
import { Pose, skinMesh } from '../src/motion/pose.js'
import { Motion } from '../src/motion/index.js'
import { describeControls, applyControls, rigFor } from '../src/rig/controls.js'
import { compileRecipe, playRecipe, RECIPES } from '../src/rig/recipe.js'
import { norm, cross, sub } from '../src/core/math.js'

const here = dirname(fileURLToPath(import.meta.url))
const TOP = ['seed', 'size', 'age', 'sex', 'archetype', 'niche', 'domain', 'name', 'clade', 'variation']

// ---------- workspace

/** Workspace folder for creature files. */
export function workspace(dir) {
  const root = resolve(dir ?? process.env.CREATURE_WORKSPACE ?? 'creature-workspace')
  mkdirSync(root, { recursive: true })
  return root
}
const fileOf = (ws, name) => join(ws, `${cleanName(name)}.json`)
const cleanName = name => {
  const n = String(name ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(n)) throw new RangeError(`Creature names use letters, digits, '-', '_' and '.', up to 64 characters. Got "${name}"`)
  return n
}

/** A creature record: { name, genome, controls, history, redo }. */
export function loadCreature(ws, ref) {
  if (ref && typeof ref === 'object') return { name: ref.name ?? 'inline', genome: resolveGenome(ref.genome ?? ref), controls: ref.controls ?? {}, history: [], redo: [] }
  const s = String(ref ?? '')
  if (s.trim().startsWith('{')) return loadCreature(ws, JSON.parse(s))
  const path = existsSync(fileOf(ws, s)) ? fileOf(ws, s) : s.endsWith('.json') && existsSync(s) ? s : null
  if (!path) {
    const have = listCreatures(ws).map(c => c.name)
    throw new RangeError(`No creature "${s}" in ${ws}. ${have.length ? 'Have: ' + have.join(', ') : 'The workspace is empty: make one with create first'}`)
  }
  const data = JSON.parse(readFileSync(path, 'utf8'))
  if (data.genome) return { name: data.name ?? basename(path, '.json'), controls: {}, history: [], redo: [], ...data, genome: resolveGenome(data.genome) }
  return { name: basename(path, '.json'), genome: resolveGenome(data), controls: {}, history: [], redo: [] }
}

export function saveCreature(ws, c) {
  const path = fileOf(ws, c.name)
  writeFileSync(path, JSON.stringify({ name: c.name, genome: c.genome, controls: c.controls ?? {}, history: (c.history ?? []).slice(-40), redo: c.redo ?? [] }, null, 1))
  return path
}

export function listCreatures(ws) {
  return readdirSync(ws).filter(f => f.endsWith('.json')).map(f => {
    try { const d = JSON.parse(readFileSync(join(ws, f), 'utf8')); return { name: d.name ?? basename(f, '.json'), clade: d.genome?.clade, size: d.genome?.size, edits: d.history?.length ?? 0 } } catch { return null }
  }).filter(Boolean)
}

const snapshot = (c, note) => { c.history = [...(c.history ?? []), { genome: c.genome, controls: c.controls, note }]; c.redo = [] }

// ---------- creatures

/** Summary an agent can read: genes in real units next to their 0..1 setting. */
export function summary(c) {
  const g = c.genome, clade = CLADES.get(g.clade)
  const genes = Object.fromEntries(Object.entries(clade.genes).map(([id, d]) => [id, { value: round(readGene(d, g.genes[id])), setting: g.genes[id] }]))
  return { name: c.name, clade: g.clade, archetype: g.archetype, seed: g.seed, size: round(g.size), age: g.age, sex: g.sex, genes, controls: c.controls ?? {}, undo: c.history?.length ?? 0, redo: c.redo?.length ?? 0 }
}
const round = x => typeof x === 'number' ? Math.round(x * 1000) / 1000 : x

export function listClades() {
  return [...CLADES.values()].map(c => ({ id: c.id, name: c.name, medium: c.medium, size: c.size, archetypes: (c.archetypes ?? []).map(a => a.name), genes: Object.keys(c.genes).length, about: c.about ?? c.description ?? c.silhouette ?? undefined }))
}

export function genesOf(clade) { return describeGenes(clade) }

/** Make a creature and save it. opts: { name, clade, seed, size, age, archetype, genes (0..1), units (real values) } */
export function create(ws, opts = {}) {
  const { name, ...input } = opts
  const genome = resolveGenome(input)
  const c = { name: cleanName(name ?? `${genome.clade}-${genome.seed}`), genome, controls: {}, history: [], redo: [] }
  saveCreature(ws, c)
  return c
}

/**
 * Change genes and fields. edits: a list of strings or an object.
 *   'legs.length+0.2'  nudge a gene setting (0..1 scale)      'legs.length=0.8'  set the setting
 *   'legs.length:=1.2' set a gene in its real units           'size=3.5' 'age=0.2' 'seed=9' 'archetype=bruiser'
 */
export function tweak(ws, ref, edits) {
  const c = loadCreature(ws, ref), g = structuredClone(c.genome), clade = CLADES.get(g.clade), changes = []
  const list = Array.isArray(edits) ? edits : typeof edits === 'string' ? edits.split(/[\s,]+/).filter(Boolean) : Object.entries(edits ?? {}).map(([k, v]) => typeof v === 'string' && /^[+-]/.test(v) ? `${k}${v}` : `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`)
  let reresolve = false
  for (const e of list) {
    const m = String(e).match(/^\s*([A-Za-z0-9_.]+)\s*(:=|=|\+=|-=|\+|-)\s*(.+?)\s*$/)
    if (!m) throw new SyntaxError(`Cannot read edit "${e}". Use gene+0.1, gene-0.1, gene=0.7 (0..1 setting), gene:=1.2 (real units) or size=3`)
    const [, key, op, raw] = m
    if (key in clade.genes) {
      const d = clade.genes[key], before = g.genes[key]
      let x
      if (op === ':=') x = writeGene(d, d.options ? raw : Number(raw))
      else if (op === '=') x = Number(raw)
      else x = before + (op.startsWith('-') ? -1 : 1) * Number(raw)
      if (!Number.isFinite(x)) throw new TypeError(`${key}: "${raw}" is not a number`)
      g.genes[key] = Math.round(Math.min(1, Math.max(0, x)) * 1e4) / 1e4
      changes.push({ gene: key, setting: [before, g.genes[key]], value: [round(readGene(d, before)), round(readGene(d, g.genes[key]))] })
    } else if (TOP.includes(key) || key.startsWith('skin.')) {
      let v = raw
      try { v = JSON.parse(raw) } catch { }
      if (op !== '=' && op !== ':=') { if (typeof g[key] !== 'number') throw new TypeError(`${key} is not a number to nudge`); v = g[key] + (op.startsWith('-') ? -1 : 1) * Number(raw) }
      if (key.startsWith('skin.')) { const path = key.split('.').slice(1); let o = (g.skin ??= {}); while (path.length > 1) o = o[path[0]] ??= {}, path.shift(); o[path[0]] = v }
      else { changes.push({ field: key, from: g[key], to: v }); g[key] = v }
      if (key === 'archetype' || key === 'clade') reresolve = true
    } else {
      const ids = Object.keys(clade.genes), near = ids.filter(i => i.split('.')[0] === key.split('.')[0])
      throw new RangeError(`${g.clade} has no gene "${key}". ${near.length ? 'Close: ' + near.join(', ') + '. ' : ''}Genes: ${ids.join(', ')}. Fields: ${TOP.join(', ')}`)
    }
  }
  const next = reresolve ? resolveGenome({ clade: g.clade, seed: g.seed, archetype: g.archetype, size: g.size, age: g.age, sex: g.sex, skin: g.skin }) : resolveGenome(g)
  snapshot(c, list.join(' '))
  c.genome = next
  if (reresolve) c.controls = {}
  saveCreature(ws, c)
  return { creature: summary(c), changes }
}

export function undo(ws, ref, redo = false) {
  const c = loadCreature(ws, ref), from = redo ? c.redo : c.history, to = redo ? c.history : c.redo
  if (!from?.length) throw new RangeError(`Nothing to ${redo ? 'redo' : 'undo'} for ${c.name}`)
  const s = from.pop()
  to.push({ genome: c.genome, controls: c.controls, note: s.note })
  c.genome = s.genome; c.controls = s.controls ?? {}
  saveCreature(ws, c)
  return { creature: summary(c), restored: s.note }
}

// ---------- building and looking

const meshes = new Map()
/** Plan and painted mesh for a genome, cached by genome and quality. */
export function body(genome, quality = 'game') {
  const key = JSON.stringify(genome) + quality
  let hit = meshes.get(key)
  if (!hit) {
    const plan = grow(genome), mesh = buildBody(plan, quality)
    Object.assign(mesh, paint(plan, mesh))
    hit = { plan, mesh }
    if (meshes.size > 12) meshes.delete(meshes.keys().next().value)
    meshes.set(key, hit)
  }
  return hit
}

/** Set (or with merge, add to) the stored control values of a creature, and check them. */
export function pose(ws, ref, values, { merge = true } = {}) {
  const c = loadCreature(ws, ref), { plan } = body(c.genome)
  const rig = rigFor(plan).measure()
  const next = merge ? { ...rig.resolve(c.controls).values, ...rig.resolve(values, { strict: true }).values } : rig.resolve(values, { strict: true }).values
  for (const k in next) if (!next[k]) delete next[k]
  const p = new Pose(plan), report = applyControls(p, next)
  snapshot(c, 'pose')
  c.controls = next
  if (c.name !== 'inline') saveCreature(ws, c)
  return { creature: c.name, controls: next, limited: report.limited ?? [], clamped: round(report.clamped), footMiss: round(report.miss) }
}

/**
 * Render a contact sheet. opts: { views, mode, controls, quality, out, tile, columns }
 * Views: side, front, back, top, quarter, rear, low, head, head-side, head-front.
 */
export function look(ws, ref, opts = {}) {
  const c = loadCreature(ws, ref), { plan, mesh } = body(c.genome, opts.quality ?? 'game')
  const controls = { ...c.controls, ...(opts.controls ?? {}) }
  let shown = mesh
  if (Object.keys(controls).length) { const p = new Pose(plan); applyControls(p, controls); shown = skinMesh(plan, p, mesh) }
  const views = (Array.isArray(opts.views) ? opts.views : String(opts.views ?? 'side,quarter,front,head')).split(',').map(s => String(s).trim()).filter(Boolean)
  const items = views.map(view => ({ mesh: shown, plan, view, mode: opts.mode ?? 'color' }))
  const tile = opts.tile ?? [480, 380], s = sheet(items, { columns: opts.columns ?? Math.min(views.length, views.length === 4 ? 2 : 3), tile })
  const out = resolve(opts.out ?? join(ws, `${c.name}.png`))
  png(out, s.width, s.height, s.rgb)
  return { image: out, width: s.width, height: s.height, triangles: mesh.triangles, joints: plan.joints.length, views }
}

/**
 * A filmstrip of the creature moving. action: 'idle' | 'walk' | 'trot' | 'run' | a built-in recipe name | a recipe object.
 * opts: { frames, seconds, view, mode, out, speed }
 */
export function strip(ws, ref, opts = {}) {
  const c = loadCreature(ws, ref), { plan, mesh } = body(c.genome, opts.quality ?? 'game')
  const motion = new Motion(plan), action = opts.action ?? 'walk', gears = motion.gears ?? {}
  const moves = ['idle', 'walk', 'trot', 'run'], known = motion.actions ?? []
  if (typeof action === 'string' && !moves.includes(action) && !known.includes(action) && !RECIPES[action])
    throw new RangeError(`Unknown action "${action}". Use ${[...moves, ...known, ...Object.keys(RECIPES).filter(r => !known.includes(r))].join(', ')} or a recipe object`)
  const recipe = typeof action === 'object' ? action : known.includes(action) ? null : RECIPES[action]
  const speed = typeof opts.speed === 'number' ? opts.speed : moves.includes(action) ? gears[action] ?? 0 : 0
  if (Object.keys(c.controls ?? {}).length) applyControls(motion, c.controls)
  const dt = 1 / 60
  for (let t = 0; t < (opts.warm ?? 1.5); t += dt) motion.update(dt, { velocity: [0, 0, speed] })
  let compiled = null, warnings = [], acting = 0
  if (recipe) { const h = playRecipe(motion, recipe); compiled = h.compiled; warnings = compiled.warnings }
  else if (known.includes(action)) {
    // time the action on a twin, so the strip covers all of it
    const twin = new Motion(plan)
    for (let t = 0; t < 1.5; t += dt) twin.update(dt)
    twin.play(action).catch(() => { })
    while (acting < 10 && (twin.state.action === action || acting < 0.2)) { twin.update(dt); acting += dt }
    motion.play(action).catch(() => { })
  }
  const frames = opts.frames ?? 8, period = motion.state.period
  const seconds = opts.seconds ?? (compiled ? compiled.duration + 0.3 : acting ? acting + 0.2 : speed > 0 && period ? period : 2)
  const every = seconds / frames, [tw, th] = opts.tile ?? [320, 260], cols = opts.columns ?? Math.min(4, frames), rows = Math.ceil(frames / cols)
  const dir = VIEWS[opts.view ?? 'side'] ?? VIEWS.side, out = new Uint8Array(tw * cols * th * rows * 3).fill(30)
  const ext = sub(plan.bounds.max, plan.bounds.min), f = norm(dir), right = norm(cross([0, 1, 0], f)), up = cross(f, right)
  const across = Math.abs(right[0]) * ext[0] + Math.abs(right[2]) * ext[2], tall = Math.abs(up[0]) * ext[0] + Math.abs(up[1]) * ext[1] + Math.abs(up[2]) * ext[2]
  const height = Math.max(tall, across * th / tw) * 1.25
  for (let f = 0; f < frames; f++) {
    if (f) for (let t = 0; t < every - 1e-9; t += dt) motion.update(Math.min(dt, every - t), { velocity: [0, 0, speed] })
    const posed = skinMesh(plan, motion.pose, mesh), r = motion.pose.root.pos
    const target = [r[0] + (plan.bounds.min[0] + plan.bounds.max[0]) / 2, r[1] + ext[1] * 0.48, r[2] + (plan.bounds.min[2] + plan.bounds.max[2]) / 2]
    const img = render(posed, { dir, target, height, shadow: Math.max(...ext) * 1.9, ground: plan.grounded ? 0 : undefined }, tw, th, opts.mode ?? 'color')
    const ox = (f % cols) * tw, oy = Math.floor(f / cols) * th
    for (let y = 0; y < th; y++) out.set(img.subarray(y * tw * 3, (y + 1) * tw * 3), ((oy + y) * tw * cols + ox) * 3)
  }
  const file = resolve(opts.out ?? join(ws, `${c.name}-${typeof action === 'string' ? action : compiled?.name ?? 'recipe'}.png`))
  png(file, tw * cols, th * rows, out)
  return { image: file, frames, seconds: round(seconds), every: round(every), speed: round(speed), warnings }
}

export function controls(ws, ref) {
  const c = loadCreature(ws, ref), { plan } = body(c.genome)
  return { ...describeControls(plan), current: c.controls ?? {}, recipes: Object.keys(RECIPES) }
}

export async function breedCreatures(ws, a, b, opts = {}) {
  const { breed } = await import('../src/genome/breed.js')
  const A = loadCreature(ws, a), B = loadCreature(ws, b)
  const genome = breed(A.genome, B.genome, { seed: opts.seed ?? 1, mutation: opts.mutation, age: opts.age })
  return create(ws, { ...genome, name: opts.name ?? `${A.name}x${B.name}-${opts.seed ?? 1}` })
}

/** A set of creatures from one planet. Uses createBiosphere when the library has it. */
export async function planet(ws, opts = {}) {
  const lib = await import('../src/index.js').catch(() => ({}))
  const seed = opts.seed ?? 1, made = []
  let species
  if (lib.createBiosphere) species = lib.createBiosphere({ seed, world: opts.world }).species
  else {
    const { makePlanet } = await import('../src/genome/planet.js'), p = makePlanet({ seed, world: opts.world ?? 'garden' })
    const ids = [...CLADES.keys()]
    species = Array.from({ length: opts.count ?? Math.min(6, ids.length * 2) }, (_, i) => ({ clade: ids[i % ids.length], seed: `${seed}/${i}`, planet: p }))
  }
  for (const [i, s] of species.slice(0, opts.count ?? species.length).entries()) {
    const g = resolveGenome(s.genome ?? s)
    made.push(summary(create(ws, { ...g, name: `${opts.prefix ?? 'planet-' + String(seed).replace(/[^A-Za-z0-9]/g, '')}-${i}` })))
  }
  return { planet: seed, creatures: made.map(m => ({ name: m.name, clade: m.clade, size: m.size })) }
}

export async function exportCreature(ws, ref, opts = {}) {
  const { exportGLB, exportRig } = await import('../src/runtime/export.js')
  const c = loadCreature(ws, ref), out = resolve(opts.out ?? join(ws, `${c.name}.glb`))
  if (opts.rigJson) { const rig = exportRig(c.genome); writeFileSync(out, JSON.stringify(rig, null, 1)); return { file: out, bones: rig.bones.length } }
  const clips = opts.meshOnly ? [] : typeof opts.clips === 'string' ? opts.clips.split(',') : opts.clips
  const r = exportGLB(c.genome, { clips, quality: opts.quality ?? 'game', rig: !opts.meshOnly, controls: c.controls, rootMotion: !!opts.rootMotion })
  writeFileSync(out, r.glb)
  return { file: out, bytes: r.glb.byteLength, ...r.stats }
}

// ---------- command line

const HELP = `creature <command> [creature] [options]
  clades                              list clades
  genes <clade>                       genes of a clade with ranges
  new [name] --clade c --seed n [--size m --archetype a --age x]
  list                                creatures in the workspace
  show <c>                            genome and genes in real units
  tweak <c> edit...                   gene+0.1  gene-0.1  gene=0.7  gene:=1.2  size=3  archetype=x
  undo <c>  |  redo <c>
  look <c> [--views side,quarter,front,head] [--mode color|clay|silhouette] [--out f.png]
  controls <c>                        the control rig: addresses, units, safe ranges
  pose <c> '{"jaw.open":"80%"}' [--replace]   store control values (shown by look, strip, export)
  strip <c> [--action walk|trot|run|idle|call|bite|strike|threat|sniff|... |recipe.json] [--frames 8] [--view side]
  breed <a> <b> [--name n --seed s]
  planet [--seed s --world '{"gravity":0.4}' --count 6]
  export <c> [--out f.glb --clips idle,walk,run,call,strike --quality game --mesh-only --rig-json]
Options: --workspace dir (default $CREATURE_WORKSPACE or ./creature-workspace). Output is JSON.`

async function main(argv) {
  const pos = [], opt = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) { const k = a.slice(2).replace(/-(\w)/g, (_, x) => x.toUpperCase()), n = argv[i + 1]; if (n === undefined || n.startsWith('--')) opt[k] = true; else { opt[k] = n; i++ } }
    else pos.push(a)
  }
  const [cmd, ...rest] = pos, ws = workspace(opt.workspace)
  const num = k => opt[k] !== undefined && opt[k] !== true && !isNaN(+opt[k]) ? +opt[k] : opt[k]
  const json = s => typeof s === 'string' && /^[[{]/.test(s.trim()) ? JSON.parse(s) : s
  switch (cmd) {
    case 'clades': return listClades()
    case 'genes': return genesOf(rest[0] ?? opt.clade)
    case 'new': case 'create': return summary(create(ws, { name: rest[0] ?? opt.name, clade: opt.clade, seed: num('seed'), size: num('size'), age: num('age'), archetype: opt.archetype, genes: json(opt.genes), units: json(opt.units) }))
    case 'list': return listCreatures(ws)
    case 'show': return summary(loadCreature(ws, rest[0]))
    case 'tweak': return tweak(ws, rest[0], rest.slice(1))
    case 'undo': return undo(ws, rest[0])
    case 'redo': return undo(ws, rest[0], true)
    case 'look': return look(ws, rest[0], { views: opt.views, mode: opt.mode, out: opt.out, quality: opt.quality, controls: json(opt.pose) })
    case 'controls': return controls(ws, rest[0])
    case 'pose': return pose(ws, rest[0], json(rest[1] ?? opt.values ?? '{}'), { merge: !opt.replace })
    case 'strip': {
      let action = opt.action ?? 'walk'
      if (typeof action === 'string' && action.endsWith('.json')) action = JSON.parse(readFileSync(action, 'utf8'))
      return strip(ws, rest[0], { action: json(action), frames: num('frames'), view: opt.view, mode: opt.mode, out: opt.out, seconds: num('seconds') })
    }
    case 'breed': return summary(await breedCreatures(ws, rest[0], rest[1], { name: opt.name, seed: num('seed') }))
    case 'planet': return planet(ws, { seed: num('seed'), world: json(opt.world), count: num('count') })
    case 'export': return exportCreature(ws, rest[0], { out: opt.out, clips: opt.clips, quality: opt.quality, meshOnly: opt.meshOnly, rigJson: opt.rigJson })
    case 'recipe': return compileRecipe(json(rest[1]) ?? RECIPES[rest[1]], body(loadCreature(ws, rest[0]).genome).plan)
    default: return { help: HELP }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(r => { console.log(JSON.stringify(r, null, 1)) }, e => { console.log(JSON.stringify({ error: e.message })); process.exitCode = 1 })
}
export { HELP, main, here }
