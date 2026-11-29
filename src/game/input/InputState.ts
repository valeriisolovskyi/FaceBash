/**
 * Device-agnostic player intent, expressed as LOGICAL actions. Physical
 * devices (keyboard, mouse, later touch) are input sources that translate
 * their events into these actions; gameplay only ever reads this state.
 */
export type MoveAction = 'MoveForward' | 'MoveBackward' | 'MoveLeft' | 'MoveRight'
/** Actions that are active while held. */
export type HoldAction = MoveAction | 'Block'
/** One-shot actions. */
export type TriggerAction = 'Punch' | 'Kick' | 'SpecialAttack' | 'Reset'
export type LogicalAction = HoldAction | TriggerAction

export interface ActionEvent {
  action: TriggerAction
  /** SpecialAttack variant: 1 = uppercut, 2 = hook (more can be added). */
  variant?: number
}

export interface SourceState {
  /** Digital held actions (keys, buttons). */
  held: ReadonlySet<HoldAction>
  /** Optional analogue movement (x = right, y = forward), each -1..1. */
  axis?: { x: number; y: number }
}

const EMPTY: ReadonlySet<HoldAction> = new Set()

export class InputState {
  private sources = new Map<string, SourceState>()
  private queue: ActionEvent[] = []

  /** Replaces the state contributed by one input source (e.g. 'keyboard', 'mouse'). */
  setSource(name: string, state: SourceState) {
    this.sources.set(name, state)
  }

  clearSource(name: string) {
    this.sources.delete(name)
  }

  isHeld(a: HoldAction) {
    for (const s of this.sources.values()) if (s.held.has(a)) return true
    return false
  }

  /** Combined movement intent (opponent-relative), clamped to the unit circle. */
  get move(): { x: number; y: number } {
    let x = 0,
      y = 0
    for (const s of this.sources.values()) {
      const h = s.held ?? EMPTY
      x += (h.has('MoveRight') ? 1 : 0) - (h.has('MoveLeft') ? 1 : 0) + (s.axis?.x ?? 0)
      y += (h.has('MoveForward') ? 1 : 0) - (h.has('MoveBackward') ? 1 : 0) + (s.axis?.y ?? 0)
    }
    const len = Math.hypot(x, y)
    return len > 1 ? { x: x / len, y: y / len } : { x, y }
  }

  get block(): boolean {
    return this.isHeld('Block')
  }

  /** Queues a one-shot action; consumed once by the game loop. */
  trigger(action: TriggerAction, variant?: number) {
    this.queue.push({ action, variant })
  }

  consume(): ActionEvent[] {
    const q = this.queue
    this.queue = []
    return q
  }
}

/** The local player's input (all control modes write into this). */
export const playerInput = new InputState()

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__input = playerInput
