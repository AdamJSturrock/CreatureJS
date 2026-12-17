// Things of known size, for comparisons in words. The 3D maquettes are in figures.js.

export const SIZES = [
  { id: 'coin', label: 'a coin', size: 0.024, upTo: 0.12 },
  { id: 'person', label: 'a person', size: 1.75, upTo: 9 },
  { id: 'bus', label: 'a bus', size: 12, upTo: 45 },
  { id: 'tower', label: 'a tower', size: 120, upTo: Infinity }
]

/** The thing to stand beside an animal of `size` metres. People read scale best against a person. */
export function nearestFigure(size) {
  return SIZES.find(f => size < f.upTo)
}

/** A comparison for people: "About the size of a person", "3.4 times a person", "A quarter of a bus". */
export function compare(size) {
  const f = nearestFigure(size), r = size / f.size
  if (r > 0.8 && r < 1.25) return `About the size of ${f.label}`
  if (r >= 1.25) return `${r < 10 ? r.toFixed(1).replace(/\.0$/, '') : Math.round(r)} times ${f.label}`
  const part = r > 0.6 ? 'Two thirds' : r > 0.42 ? 'Half' : r > 0.29 ? 'A third' : r > 0.21 ? 'A quarter' : r > 0.15 ? 'A fifth' : 'A tenth'
  return `${part} of ${f.label}`
}
