// Take it home: a link with the whole genome, code, JSON, a GLB, a picture and
// a field-guide card.

import { el, h2, h3, copy, download, note } from '../ui.js'
import { encodeGenome } from '../../src/genome/codec.js'
import { fieldGuide } from '../../src/genome/fieldGuide.js'
import { describeDesign } from '../../src/wild/design.js'
import { flash } from '../main.js'
import { fmtSize, fmtMass, factsOf } from '../naming.js'

const slug = g => (g.name?.common ?? g.clade).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function open(app, root) {
  const g = () => app.genome
  const code = () => encodeGenome(g())
  const link = () => location.href.split('#')[0] + '#' + code()
  const snippet = () => `import { createCreature } from 'creaturejs'
import { decodeGenome } from 'creaturejs/genome/codec'

// ${g().name?.common ?? g().clade}
const creature = createCreature(decodeGenome('${code()}'))
scene.add(creature)
// every frame: creature.update(dt, { velocity: [0, 0, 1], lookAt: camera.position })`
  const done = (ok, what) => flash(ok ? `${what} copied` : `Could not copy the ${what.toLowerCase()}`)
  root.append(h2('Take it home'),
    el('div.actions',
      el('button.btn.wide.primary', { onclick: async () => done(await copy(link()), 'Link') }, 'Copy link'),
      el('button.btn', { onclick: async () => done(await copy(snippet()), 'Code') }, 'Copy code'),
      el('button.btn', { onclick: async () => done(await copy(JSON.stringify(g(), null, 2)), 'JSON') }, 'Copy JSON'),
      el('button.btn', { onclick: () => glb(app) }, 'Download GLB'),
      el('button.btn', { onclick: () => png(app) }, 'Save picture'),
      el('button.btn.wide', { onclick: () => card(app) }, 'Field guide card')),
    h3('Genome'),
    el('p.note', { style: { wordBreak: 'break-all', fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '11px', userSelect: 'all' } }, code()),
    note('The link holds the whole animal. Anyone who opens it sees this one, walking.'))
}

async function glb(app) {
  flash('Baking the GLB with walk, run, call and strike…', 8000)
  try {
    const r = await app.builder.send({ type: 'glb', genome: app.genome, quality: 'game', lane: 'glb' })
    if (!r?.glb) throw new Error('no file')
    download(new Blob([r.glb], { type: 'model/gltf-binary' }), slug(app.genome) + '.glb')
    flash(`Saved ${slug(app.genome)}.glb (${(r.glb.byteLength / 1048576).toFixed(1)} MB)`)
  } catch (e) { console.error(e); flash('The GLB export is not available in this build.', 3000) }
}

/** The stage as it looks now, as a canvas, without the panels. */
export function capture(app) {
  app.stage.render()
  const src = app.stage.renderer.domElement, c = document.createElement('canvas')
  c.width = src.width; c.height = src.height
  c.getContext('2d').drawImage(src, 0, 0)
  return c
}

function png(app) {
  const c = capture(app)
  c.toBlob(b => { download(b, slug(app.genome) + '.png'); flash('Picture saved') }, 'image/png')
}

// A museum label: the animal, its names, measured facts and a short entry.
async function card(app) {
  const shot = capture(app), g = app.genome
  let entry = null
  try { entry = fieldGuide(app.plan ?? g) } catch (e) { console.warn(e) }
  // A wild animal's entry is its own story: how it lives and why it looks as it does.
  const d = g.skin?.design
  if (d) {
    let text = ''
    try { text = describeDesign(d) } catch (e) { console.warn(e) }
    if (text) entry = { ...entry, text: text.charAt(0).toUpperCase() + text.slice(1) }
  }
  const W = 1600, H = 1000, c = document.createElement('canvas'), x = c.getContext('2d')
  c.width = W; c.height = H
  await Promise.all(['400 84px "Fraunces Variable"', 'italic 300 34px "Fraunces Variable"'].map(f => document.fonts.load(f).catch(() => null)))
  x.fillStyle = '#101214'; x.fillRect(0, 0, W, H)
  // Picture: the middle of the stage, cropped to the left of the card.
  const pw = 900, ph = H, s = Math.max(pw / shot.width, ph / shot.height) * 1.15
  x.save(); x.beginPath(); x.rect(0, 0, pw, ph); x.clip()
  x.drawImage(shot, (pw - shot.width * s) / 2, (ph - shot.height * s) / 2, shot.width * s, shot.height * s)
  const fade = x.createLinearGradient(pw - 220, 0, pw, 0)
  fade.addColorStop(0, 'rgba(16,18,20,0)'); fade.addColorStop(1, 'rgba(16,18,20,1)')
  x.fillStyle = fade; x.fillRect(pw - 220, 0, 220, H)
  x.restore()
  const left = pw + 10, width = W - left - 80
  x.fillStyle = '#9a9488'; x.font = '500 18px system-ui, sans-serif'
  x.fillText('CREATUREJS · FIELD GUIDE', left, 110)
  x.fillStyle = '#ebe4d6'; x.font = '400 76px "Fraunces Variable", Georgia, serif'
  let y = wrap(x, g.name?.common ?? g.clade, left, 200, width, 80)
  x.fillStyle = '#9a9488'; x.font = 'italic 300 32px "Fraunces Variable", Georgia, serif'
  y = wrap(x, g.name?.binomial ?? '', left, y + 30, width, 40)
  x.strokeStyle = 'rgba(215,178,124,0.6)'; x.beginPath(); x.moveTo(left, y + 26); x.lineTo(left + 60, y + 26); x.stroke()
  const f = entry?.facts
  const facts = [...factsOf(g)]
  if (f?.mass) facts.push(fmtMass(f.mass))
  if (f?.height) facts.push(fmtSize(f.height) + ' tall')
  x.fillStyle = '#9a9488'; x.font = '500 17px system-ui, sans-serif'
  y = wrap(x, facts.join('   ·   ').toUpperCase(), left, y + 74, width, 26)
  x.fillStyle = '#d9d2c4'; x.font = '400 25px "Fraunces Variable", Georgia, serif'
  if (entry?.text) wrap(x, entry.text, left, y + 50, width, 37)
  const sheet = el('div.card-sheet', { onclick: e => { if (e.target === sheet) sheet.remove() } }, c,
    el('div.bar', {},
      el('button.btn.primary', { onclick: () => c.toBlob(b => download(b, slug(g) + '-card.png'), 'image/png') }, 'Save card'),
      el('button.btn', { onclick: () => sheet.remove() }, 'Close')))
  document.body.append(sheet)
}

function wrap(x, text, left, y, width, lh) {
  const words = String(text).split(/\s+/)
  let line = ''
  for (const w of words) {
    const t = line ? line + ' ' + w : w
    if (x.measureText(t).width > width && line) { x.fillText(line, left, y); y += lh; line = w } else line = t
  }
  if (line) { x.fillText(line, left, y); y += lh }
  return y
}
