/**
 * Combo sequence matcher. Keeps the current chain of tokens and decides,
 * from the data in combos.ts, whether a new input continues a combo,
 * starts a new chain, or completes a combo.
 */
import type { AttackId } from './attacks'
import type { AttackTag, ComboDef, ComboStep, Maneuver } from './combos'

export type ComboToken = { kind: 'attack'; id: AttackId; tags: AttackTag[] } | { kind: 'maneuver'; m: Maneuver }

const stepMatches = (s: ComboStep, t: ComboToken) =>
  'attack' in s
    ? t.kind === 'attack' && t.id === s.attack && (!s.tag || t.tags.includes(s.tag))
    : t.kind === 'maneuver' && t.m === s.maneuver

export interface PushResult {
  /** True when the token extended the existing chain into a longer combo prefix. */
  extended: boolean
  /** Combo completed by this token (longest exact match), if any. */
  completed: ComboDef | null
  chainLength: number
}

export class ComboEngine {
  private chain: ComboToken[] = []
  private lastT = -Infinity
  private combos: ComboDef[]

  constructor(combos: ComboDef[]) {
    this.combos = combos
  }

  private isPrefix(seq: ComboToken[]) {
    return this.combos.some((c) => c.steps.length >= seq.length && seq.every((t, i) => stepMatches(c.steps[i], t)))
  }

  /** Exact match; when several combos match, the most specific one wins (more tag/manoeuvre conditions). */
  private completedBy(seq: ComboToken[]) {
    const specificity = (c: ComboDef) => c.steps.reduce((n, s) => n + ('maneuver' in s || ('tag' in s && s.tag) ? 1 : 0), 0)
    let best: ComboDef | null = null
    for (const c of this.combos)
      if (c.steps.length === seq.length && seq.every((t, i) => stepMatches(c.steps[i], t)))
        if (!best || specificity(c) > specificity(best)) best = c
    return best
  }

  /** Would `tok` (at time t) continue the current chain into a valid combo? */
  canExtend(tok: ComboToken, t: number, window: number) {
    return this.chain.length > 0 && t - this.lastT <= window && this.isPrefix([...this.chain, tok])
  }

  push(tok: ComboToken, t: number, window: number): PushResult {
    const live = t - this.lastT <= window
    let extended = false
    if (live && this.chain.length && this.isPrefix([...this.chain, tok])) {
      this.chain = [...this.chain, tok]
      extended = true
    } else {
      this.chain = this.isPrefix([tok]) ? [tok] : []
    }
    this.lastT = t
    return { extended, completed: this.completedBy(this.chain), chainLength: this.chain.length }
  }

  /** Refresh the chain timer (e.g. when an attack in the chain ends). */
  touch(t: number) {
    if (this.chain.length) this.lastT = t
  }

  reset() {
    this.chain = []
    this.lastT = -Infinity
  }
}
