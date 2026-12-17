#!/usr/bin/env node
// CreatureJS as an MCP server over stdio, with no dependencies.
//   claude mcp add creaturejs -- node /path/to/CreatureJS/tools/mcp.mjs --workspace /path/to/creatures
// Creatures are saved as small JSON files in the workspace, with undo history.
// See docs/AGENTS.md.

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import * as X from './creature.mjs'
import { RECIPES, compileRecipe } from '../src/rig/recipe.js'

// stdout carries protocol messages only
console.log = console.error
const argv = process.argv.slice(2), arg = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : undefined }
const ws = X.workspace(arg('workspace'))
const VERSION = '0.1.0'

const str = { type: 'string' }, num = { type: 'number' }, bool = { type: 'boolean' }
const name = { type: 'string', description: 'Creature name in the workspace, as given to create_creature (see list_creatures).' }
const VIEWS = 'Comma-separated views: side, front, back, top, quarter, rear, low, head (close-up, quarter), head-side, head-front. Default "side,quarter,front,head".'
const look = { type: 'boolean', description: 'Also return a picture of the result (same as calling look). Default false.' }

const TOOLS = [
  { name: 'list_clades', description: 'List the creature families (clades) you can grow, with their size range in metres, archetypes and gene count. Start here.', inputSchema: { type: 'object', properties: {} },
    run: () => text(X.listClades()) },
  { name: 'describe_genes', description: 'The genes of one clade: id, label, kind, real-unit range (min, typical, max) and options. Genomes store each gene as a setting from 0 to 1, where 0.5 is the typical value; tweak_creature accepts either form.',
    inputSchema: { type: 'object', properties: { clade: { type: 'string', description: 'Clade id from list_clades.' } }, required: ['clade'] },
    run: a => text(X.genesOf(a.clade)) },
  { name: 'list_creatures', description: 'Creatures saved in the workspace, with clade, size and number of undoable edits.', inputSchema: { type: 'object', properties: {} },
    run: () => text({ workspace: ws, creatures: X.listCreatures(ws) }) },
  { name: 'create_creature', description: 'Grow a new creature and save it under `name` (overwrites a creature of that name). Only `clade` matters to start; the seed picks the individual, so try several seeds before tuning genes. Returns its genes in real units. Set look: true to see it in the same call.',
    inputSchema: { type: 'object', properties: {
      name: { type: 'string', description: 'Name to save it as: letters, digits, - _ . Default "<clade>-<seed>".' },
      clade: { type: 'string', description: 'Clade id from list_clades.' }, seed: { description: 'Number or string. Same seed, same creature.', type: ['number', 'string'] },
      size: { type: 'number', description: 'Size in metres along the clade\'s main measure. Stays inside the clade\'s range.' },
      archetype: str, age: { type: 'number', description: '0 newborn, 0.35 grown, 0.6 adult, 1 elder.' },
      genes: { type: 'object', description: 'Gene settings 0..1 by id, e.g. {"legs.length": 0.8}.' }, units: { type: 'object', description: 'Gene values in real units by id, e.g. {"legs.length": 1.2}.' },
      look, views: { type: 'string', description: VIEWS } }, required: ['clade'] },
    run: a => { const c = X.create(ws, a); return withLook(X.summary(c), a, c.name) } },
  { name: 'tweak_creature', description: 'Edit a saved creature. Each edit is a string: "legs.length+0.1" or "legs.length-0.1" nudges a gene setting (settings run 0..1, so 0.1 is a clear but modest change), "legs.length=0.8" sets the setting, "legs.length:=1.2" sets the real value, "size=3.5", "age=0.2", "seed=9", "archetype=bruiser". Unknown ids fail with the list of genes. Every edit is undoable with undo. Set look: true to see the result in the same call.',
    inputSchema: { type: 'object', properties: { name, edits: { type: 'array', items: str, description: 'Edits applied in order, e.g. ["neck.length+0.15", "size=3"].' }, look, views: { type: 'string', description: VIEWS } }, required: ['name', 'edits'] },
    run: a => withLook(X.tweak(ws, a.name, a.edits), a, a.name) },
  { name: 'undo', description: 'Undo the last tweak or pose of a creature. With redo: true, redo it instead.', inputSchema: { type: 'object', properties: { name, redo: bool, look }, required: ['name'] },
    run: a => withLook(X.undo(ws, a.name, !!a.redo), a, a.name) },
  { name: 'look', description: 'Render a contact sheet of a creature (software renderer, about 1 to 3 seconds the first time, faster after) and return it as a PNG. Includes its stored pose (see pose). Judge it like a creature artist: readable silhouette with space under the belly and chin, tapering limbs, eyes in shadowed sockets, feet on the ground, one focal point.',
    inputSchema: { type: 'object', properties: { name, views: { type: 'string', description: VIEWS }, mode: { type: 'string', enum: ['color', 'clay', 'silhouette'], description: 'clay shows form without colour; silhouette is the black-shape test.' },
      controls: { type: 'object', description: 'Extra control values for this picture only, e.g. {"jaw.open": "80%"}.' } }, required: ['name'] },
    run: a => picture(X.look(ws, a.name, { views: a.views, mode: a.mode, controls: a.controls, tile: [400, 320] })) },
  { name: 'filmstrip', description: 'Run the creature\'s procedural motion and return frames in one PNG, left to right then down. action: idle, walk, trot or run; an action the body knows (call, bite, strike, startle, threat, hurt, eat, drink, sniff, sleep, wake, die); or a built-in recipe (alert, crouch). Use it to check feet stay planted, knees bend the right way and nothing tears.',
    inputSchema: { type: 'object', properties: { name, action: { type: 'string', description: 'Default walk. See the tool description for the list.' }, frames: { type: 'number', description: 'Default 8.' },
      view: { type: 'string', enum: ['side', 'quarter', 'front', 'top', 'rear', 'low'] }, mode: { type: 'string', enum: ['color', 'clay', 'silhouette'] } }, required: ['name'] },
    run: a => picture(X.strip(ws, a.name, { action: a.action, frames: a.frames, view: a.view, mode: a.mode })) },
  { name: 'describe_controls', description: 'The control rig of a creature: every channel you can animate or pose, by address (such as "spine.arch", "jaw.open", "foot.fore.L.lift", "head.aim.yaw"), with unit, safe min and max from joint limits and leg reach, and what a positive value does. All channels are 0 at rest. Read this before pose or play_recipe; addresses differ between body plans.',
    inputSchema: { type: 'object', properties: { name }, required: ['name'] },
    run: a => { const d = X.controls(ws, a.name); return text({ ...d, controls: d.controls.map(c => ({ name: c.name, about: c.about, channels: c.channels.map(x => `${x.address} [${x.min} to ${x.max} ${x.unit}] ${x.plus}`) })) }) } },
  { name: 'pose', description: 'Hold the creature in a pose made of control values, e.g. {"body.y": "-40%", "spine.arch": 0.3, "jaw.open": "80%", "head.aim.yaw": 0.5}. A string like "80%" means that share of the safe range in that direction. Values merge into the stored pose unless replace is true; set a value to 0 to drop it; {} with replace clears the pose. Joint limits always hold and planted feet stay on the ground. The pose shows in look, filmstrip and export_glb (as a "pose" clip).',
    inputSchema: { type: 'object', properties: { name, values: { type: 'object', description: 'Control address to number or percent string.' }, replace: bool, look, views: { type: 'string', description: VIEWS } }, required: ['name', 'values'] },
    run: a => withLook(X.pose(ws, a.name, a.values, { merge: !a.replace }), a, a.name) },
  { name: 'play_recipe', description: 'Try a custom action and return a filmstrip of it. A recipe is goals for controls over time, never keyframes: {"name": "roar", "steps": [{"control": "jaw.open", "to": "90%", "at": 0.3, "ease": "snap", "hold": 0.8}, ...]}. Each step moves one channel towards `to` starting `at` seconds in; ease is "spring" (overshoots a little), "smooth" or "snap" (fast); `time` overrides how long it takes to arrive; with `hold` it springs back to rest after holding that many seconds, otherwise it stays until a later step on the same channel. Steps for controls the creature lacks are skipped with a warning. Give `recipe` as an object or a built-in name: ' + Object.keys(RECIPES).join(', ') + '.',
    inputSchema: { type: 'object', properties: { name, recipe: { type: ['object', 'string'], description: 'Recipe object, or a built-in name.' }, frames: { type: 'number', description: 'Default 8.' }, view: { type: 'string', enum: ['side', 'quarter', 'front', 'top', 'rear', 'low'] } }, required: ['name', 'recipe'] },
    run: a => {
      const recipe = typeof a.recipe === 'string' ? RECIPES[a.recipe] ?? JSON.parse(a.recipe) : a.recipe
      const c = X.loadCreature(ws, a.name), compiled = compileRecipe(recipe, X.body(c.genome).plan)
      return picture(X.strip(ws, a.name, { action: recipe, frames: a.frames, view: a.view }), { duration: Math.round(compiled.duration * 100) / 100, channels: compiled.tracks.map(t => t.address), warnings: compiled.warnings })
    } },
  { name: 'breed', description: 'Breed two saved creatures into a new one, saved under `child` (default "<a>x<b>-<seed>"). Unlike clades can cross; the child keeps the first parent\'s body plan.',
    inputSchema: { type: 'object', properties: { a: name, b: name, child: str, seed: { type: ['number', 'string'] }, look }, required: ['a', 'b'] },
    run: async a => { const c = await X.breedCreatures(ws, a.a, a.b, { name: a.child, seed: a.seed }); return withLook(X.summary(c), a, c.name) } },
  { name: 'create_biosphere', description: 'Grow a set of related creatures for one planet and save them as "<prefix>-0", "<prefix>-1", ... world sets gravity (g), air (atm), light, temperature (C) and water (0..1), or a preset name.',
    inputSchema: { type: 'object', properties: { seed: { type: ['number', 'string'] }, world: { type: ['object', 'string'] }, count: { type: 'number', description: 'How many species, default 6.' }, prefix: str }, required: ['seed'] },
    run: async a => text(await X.planet(ws, a)) },
  { name: 'export_glb', description: 'Write a rigged GLB for Blender, Godot, Unity or three.js: skinned mesh with vertex colours, bones named like leg_fore_L_2 with axes along each bone, sockets as empty nodes, baked clips, and the genome inside so it can be reopened. mesh_only drops the rig; rig_json writes the skeleton and controls as JSON instead.',
    inputSchema: { type: 'object', properties: { name, out: { type: 'string', description: 'File path. Default <workspace>/<name>.glb (or .rig.json).' }, clips: { type: 'array', items: str, description: 'Default ["idle", "walk", "run", "call", "strike"]. Also trot, any action (bite, threat, sniff, eat, sleep, die, ...) and the recipes alert and crouch.' },
      quality: { type: 'string', enum: ['hero', 'game', 'herd', 'far'] }, mesh_only: bool, rig_json: bool, root_motion: bool }, required: ['name'] },
    run: async a => text(await X.exportCreature(ws, a.name, { out: a.out ?? (a.rig_json ? join(ws, `${a.name}.rig.json`) : undefined), clips: a.clips, quality: a.quality, meshOnly: a.mesh_only, rigJson: a.rig_json, rootMotion: a.root_motion })) },
  { name: 'save', description: 'Copy a creature to a genome file (`path`, JSON) to share or keep, or under a new name in the workspace (`as`).',
    inputSchema: { type: 'object', properties: { name, path: str, as: str } , required: ['name'] },
    run: a => {
      const c = X.loadCreature(ws, a.name)
      if (a.as) { c.name = a.as; return text({ saved: X.saveCreature(ws, c) }) }
      const out = resolve(a.path ?? join(ws, `${a.name}.genome.json`)); writeFileSync(out, JSON.stringify({ genome: c.genome, controls: c.controls }, null, 1)); return text({ saved: out })
    } },
  { name: 'load', description: 'Bring a creature into the workspace from a genome JSON file (`path`), inline JSON (`json`), or a GLB written by export_glb (`path` ending .glb).',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Name to save it as.' }, path: str, json: { type: ['object', 'string'] } }, required: ['name'] },
    run: async a => {
      let data = a.json
      if (typeof data === 'string') data = JSON.parse(data)
      if (a.path?.endsWith('.glb')) { const { readGLB } = await import('../src/runtime/export.js'); const x = readGLB(readFileSync(a.path)).json.scenes[0].extras?.creaturejs; if (!x?.genome) throw new Error('That GLB has no CreatureJS genome'); data = { genome: x.genome, controls: x.controls } }
      else if (a.path) data = JSON.parse(readFileSync(a.path, 'utf8'))
      const c = X.loadCreature(ws, data); c.name = a.name; X.saveCreature(ws, c)
      return text(X.summary(c))
    } }
]

const text = (value, extra = []) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }, ...extra] })
function picture(r, more = {}) {
  const data = readFileSync(r.image).toString('base64')
  return { content: [{ type: 'image', data, mimeType: 'image/png' }, { type: 'text', text: JSON.stringify({ ...r, ...more }) }] }
}
function withLook(result, a, who) {
  if (!a.look) return text(result)
  const r = X.look(ws, who, { views: a.views, tile: [400, 320] })
  return { content: [{ type: 'text', text: JSON.stringify(result, null, 1) }, { type: 'image', data: readFileSync(r.image).toString('base64'), mimeType: 'image/png' }] }
}

const INSTRUCTIONS = `CreatureJS grows procedural alien creatures from small genomes. Loop: create_creature, look, tweak_creature (or set look: true on edits), look again. Change one or two genes at a time by about 0.1 and look after each change. Pose and animate with control values from describe_controls, never raw joints. Creatures are saved in ${ws}.`

async function handle(msg) {
  const { id, method, params } = msg
  switch (method) {
    case 'initialize': return { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'creaturejs', version: VERSION }, instructions: INSTRUCTIONS }
    case 'ping': return {}
    case 'tools/list': return { tools: TOOLS.map(({ run, ...t }) => t) }
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === params?.name)
      if (!tool) return { content: [{ type: 'text', text: `No tool "${params?.name}". Tools: ${TOOLS.map(t => t.name).join(', ')}` }], isError: true }
      try { return await tool.run(params.arguments ?? {}) }
      catch (e) { return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true } }
    }
    default:
      if (id === undefined || method?.startsWith('notifications/')) return undefined
      throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 })
  }
}

const send = m => process.stdout.write(JSON.stringify(m) + '\n')
let buffer = '', queue = Promise.resolve()
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => {
  buffer += chunk
  let i
  while ((i = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1)
    if (!line) continue
    queue = queue.then(() => dispatch(line))
  }
})
process.stdin.on('end', () => queue.then(() => process.exit(0)))

async function dispatch(line) {
  let msg
  try { msg = JSON.parse(line) } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) }
  for (const m of Array.isArray(msg) ? msg : [msg]) {
    try {
      const result = await handle(m)
      if (m.id !== undefined && result !== undefined) send({ jsonrpc: '2.0', id: m.id, result })
    } catch (e) {
      if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, error: { code: e.code ?? -32603, message: e.message } })
    }
  }
}
