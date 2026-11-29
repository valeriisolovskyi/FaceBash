/**
 * Device-agnostic player intent. Input sources (keyboard now, touch
 * joystick/buttons later) each write their own contribution; the game reads
 * the combined result and never cares which device produced it.
 */
export type ActionId = 'punch' | 'kick' | 'uppercut' | 'reset'

export interface SourceState {
  /** Movement intent: x = right, y = forward (camera space), each -1..1. */
  x: number
  y: number
  block: boolean
}

export class InputState {
  private sources = new Map<string, SourceState>()
  private queue: ActionId[] = []

  /** Replaces the state contributed by one input source (e.g. 'keyboard', 'touch'). */
  setSource(name: string, state: SourceState) {
    this.sources.set(name, state)
  }

  clearSource(name: string) {
    this.sources.delete(name)
  }

  /** Combined movement intent, clamped to the unit circle. */
  get move(): { x: number; y: number } {
    let x = 0,
      y = 0
    for (const s of this.sources.values()) {
      x += s.x
      y += s.y
    }
    const len = Math.hypot(x, y)
    return len > 1 ? { x: x / len, y: y / len } : { x, y }
  }

  get block(): boolean {
    for (const s of this.sources.values()) if (s.block) return true
    return false
  }

  /** One-shot actions (punch, kick…) are queued and consumed once per frame. */
  trigger(a: ActionId) {
    this.queue.push(a)
  }

  consume(): ActionId[] {
    const q = this.queue
    this.queue = []
    return q
  }
}

/** The local player's input (touch controls will write into this too). */
export const playerInput = new InputState()
