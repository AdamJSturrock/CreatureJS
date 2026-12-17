// Small DOM helpers for the tool panels.

/** Create an element: el('div.row', { onclick }, child, 'text') */
export function el(spec, props = {}, ...kids) {
  const [tag, ...cls] = spec.split('.')
  const e = document.createElement(tag || 'div')
  if (cls.length) e.className = cls.join(' ')
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k === 'style' && typeof v === 'object') Object.assign(e.style, v)
    else if (k.startsWith('on')) e[k] = v
    else if (k in e && k !== 'list') e[k] = v
    else e.setAttribute(k, v)
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k))
  return e
}

/**
 * A labelled slider from 0 to 1 (or min..max).
 * opts: { label, value, min, max, step, format, oninput(v), onchange(v) }
 */
export function slider({ label, value, min = 0, max = 1, step = 0.001, format = v => v.toFixed(2), oninput, onchange }) {
  const out = el('output', {}, format(value))
  const input = el('input', { type: 'range', min, max, step, value })
  const fill = () => input.style.setProperty('--fill', ((+input.value - min) / (max - min) * 100) + '%')
  fill()
  input.oninput = () => { fill(); out.textContent = format(+input.value); oninput?.(+input.value) }
  input.onchange = () => onchange?.(+input.value)
  const row = el('div.row', {}, el('label', {}, label), out, input)
  row.set = v => { input.value = v; fill(); out.textContent = format(+v) }
  row.input = input
  return row
}

/** A row of choice chips. options: [{ id, label }]. */
export function chips(options, current, onpick) {
  const box = el('div.chips')
  for (const o of options) {
    const b = el('button.chip', { onclick: () => { for (const x of box.children) x.classList.toggle('on', x === b); onpick(o.id) } }, o.label)
    if (o.id === current) b.classList.add('on')
    box.append(b)
  }
  return box
}

export const h2 = t => el('h2', {}, t)
export const h3 = t => el('h3', {}, t)
export const note = t => el('p.note', {}, t)

/** Copy text to the clipboard, with a fallback for older browsers. */
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true } catch {
    const t = el('textarea', { value: text, style: { position: 'fixed', opacity: 0 } })
    document.body.append(t); t.select()
    const ok = document.execCommand('copy')
    t.remove()
    return ok
  }
}

/** Save a Blob as a file. */
export function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
