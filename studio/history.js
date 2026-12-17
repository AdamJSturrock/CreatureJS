// Undo and redo through everything: each entry is a whole genome and a label.

export class History {
  /** @param {number} [limit] entries kept */
  constructor(limit = 200) {
    this.limit = limit
    this.items = []
    this.at = -1
  }
  /** Record a new state. Drops anything that was undone. Identical states are merged. */
  push(genome, label = '') {
    const key = JSON.stringify(genome)
    if (this.at >= 0 && this.items[this.at].key === key) return false
    this.items.splice(this.at + 1)
    this.items.push({ genome: structuredClone(genome), label, key })
    if (this.items.length > this.limit) this.items.shift()
    this.at = this.items.length - 1
    return true
  }
  /** Replace the current state without adding a step (for live drags). */
  replace(genome, label) {
    if (this.at < 0) return this.push(genome, label)
    this.items[this.at] = { genome: structuredClone(genome), label: label ?? this.items[this.at].label, key: JSON.stringify(genome) }
    return true
  }
  get current() { return this.items[this.at]?.genome ?? null }
  get canUndo() { return this.at > 0 }
  get canRedo() { return this.at < this.items.length - 1 }
  /** @returns {{ genome, label } | null} the state to show, and the label of the step undone */
  undo() {
    if (!this.canUndo) return null
    const label = this.items[this.at].label
    this.at--
    return { genome: structuredClone(this.items[this.at].genome), label }
  }
  redo() {
    if (!this.canRedo) return null
    this.at++
    return { genome: structuredClone(this.items[this.at].genome), label: this.items[this.at].label }
  }
}
