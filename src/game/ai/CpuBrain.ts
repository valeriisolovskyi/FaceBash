/**
 * Simple CPU opponent. It does not touch the fighter directly: like a human
 * player it only writes logical actions into its own InputState, so the
 * exact same FighterController / CombatSystem runs both fighters. A future
 * networked opponent can plug into the same slot.
 */
import type { FighterController } from '../fighter/FighterController'
import { InputState, type ActionEvent, type HoldAction } from '../input/InputState'

type Plan = { at: number; ev: ActionEvent }[]

const PATTERNS: Plan[] = [
  [{ at: 0, ev: { action: 'Punch' } }],
  [
    { at: 0, ev: { action: 'Punch' } },
    { at: 0.2, ev: { action: 'Punch' } },
  ],
  [{ at: 0, ev: { action: 'Kick' } }],
  [
    { at: 0, ev: { action: 'Punch' } },
    { at: 0.22, ev: { action: 'Kick' } },
  ],
  [{ at: 0, ev: { action: 'SpecialAttack', variant: 2 } }],
]

const rand = (a: number, b: number) => a + Math.random() * (b - a)

export class CpuBrain {
  readonly input = new InputState()
  private t = 0
  private attackAt = 1.2
  private strafeUntil = 0
  private strafeDir = 0
  private nextStrafe = 2
  private blockUntil = 0
  private plan: Plan = []
  private planStart = 0

  reset() {
    this.t = 0
    this.attackAt = rand(0.8, 1.6)
    this.strafeUntil = 0
    this.nextStrafe = rand(1.5, 3)
    this.blockUntil = 0
    this.plan = []
    this.input.consume()
    this.input.setSource('cpu', { held: new Set() })
  }

  /** @param difficulty 1..3 */
  update(dt: number, me: FighterController, foe: FighterController, difficulty: number, active: boolean) {
    this.t += dt
    if (!active || me.knockedOut) {
      this.input.setSource('cpu', { held: new Set() })
      return
    }
    const d = Math.hypot(foe.x - me.x, foe.z - me.z)
    const held = new Set<HoldAction>()
    let y = 0
    // keep a fighting distance, a little closer on higher difficulty
    const ideal = 0.98 - 0.04 * difficulty
    if (d > ideal + 0.2) y = 1
    else if (d < ideal - 0.18) y = -0.7
    // occasional sidesteps
    if (this.t > this.nextStrafe) {
      this.strafeDir = Math.random() < 0.5 ? -1 : 1
      this.strafeUntil = this.t + rand(0.35, 0.7)
      this.nextStrafe = this.t + rand(1.8, 3.5)
    }
    const x = this.t < this.strafeUntil ? this.strafeDir : 0
    // react to incoming attacks by blocking sometimes
    if (foe.combat.busy && this.t > this.blockUntil && Math.random() < 0.03 * difficulty) this.blockUntil = this.t + rand(0.3, 0.6)
    if (this.t < this.blockUntil) held.add('Block')
    // attack patterns when in range
    if (!this.plan.length && d < 1.12 && this.t > this.attackAt && this.t > this.blockUntil) {
      this.plan = PATTERNS[Math.floor(Math.random() * PATTERNS.length)].map((p) => ({ ...p }))
      this.planStart = this.t
      this.attackAt = this.t + rand(1.4, 2.8) / (0.6 + 0.4 * difficulty)
    }
    while (this.plan.length && this.t - this.planStart >= this.plan[0].at) {
      const { ev } = this.plan.shift()!
      this.input.trigger(ev.action, ev.variant)
    }
    this.input.setSource('cpu', { held, axis: { x, y } })
  }
}
