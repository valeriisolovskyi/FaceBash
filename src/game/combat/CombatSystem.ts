/**
 * Attack execution for one fighter: buffering, startup/active/recovery,
 * combo cancels, cooldowns, hit detection, damage/knockback and combo
 * counters. Pure logic on game time (already scaled by Game Speed), so it is
 * deterministic and reusable for AI or networked fighters.
 */
import type { PoseLayer } from '../../fighters/runtime/stance'
import type { CombatSettings } from '../settings/combatSettings'
import { ATTACKS, bell, envelope, sampleKeys, type AttackDef, type AttackId, type Limb } from './attacks'
import { ComboEngine, type ComboToken } from './comboEngine'
import { COMBO_TIMING, COMBOS, type AttackTag, type ComboDef, type Maneuver } from './combos'
import type { CombatTarget } from './target'

export type CombatEvent =
  | { type: 'attack'; attack: AttackDef; cancel: boolean; combo: ComboDef | null; chainLength: number }
  | {
      type: 'hit'
      attack: AttackDef
      limb: Limb
      damage: number
      knockback: number
      chainHits: number
      chainDamage: number
      combo: ComboDef | null
    }
  | { type: 'whiff'; attack: AttackDef; limb: Limb }
  | { type: 'combo'; combo: ComboDef; hits: number; damage: number; success: boolean }
  | { type: 'chainEnd'; hits: number; damage: number }

interface Running {
  def: AttackDef
  t: number
  /** Scaled phase durations (game seconds). */
  S: number
  A: number
  R: number
  hit: boolean
  lunged: number
  combo: ComboDef | null
}

export interface CombatFrame {
  /** Attack pose contribution (merged into the controller's layer). */
  layer: PoseLayer
  /** Forward root motion this frame (m). */
  lunge: number
  busy: boolean
}

export class CombatSystem {
  private engine = new ComboEngine(COMBOS)
  private run: Running | null = null
  /** Small FIFO input buffer: fast sequences (P,P,K) keep every press. */
  private queue: { id: AttackId; tags: AttackTag[]; t: number }[] = []
  private get buffered() {
    return this.queue[0] ?? null
  }
  private cooldown = 0
  private time = 0
  private chainHits = 0
  private chainDamage = 0
  private chainClean = true
  private emit: (e: CombatEvent) => void

  constructor(emit: (e: CombatEvent) => void) {
    this.emit = emit
  }

  get busy() {
    return this.run !== null
  }

  /** Queue an attack (one call per press; held buttons never re-trigger). */
  press(id: AttackId, tags: AttackTag[]) {
    this.queue.push({ id, tags, t: this.time })
    if (this.queue.length > 3) this.queue.shift()
  }

  /** Movement manoeuvres can open combos (e.g. sidestep → punch). */
  maneuver(m: Maneuver, s: CombatSettings) {
    if (this.run) return
    const r = this.engine.push({ kind: 'maneuver', m }, this.time, COMBO_TIMING.chainWindow * s.comboWindow)
    if (!r.extended) this.resetChainCounters()
  }

  /** Cancel the current attack and pending inputs (e.g. when hit). */
  interrupt() {
    this.run = null
    this.queue = []
  }

  reset() {
    this.run = null
    this.queue = []
    this.cooldown = 0
    this.engine.reset()
    this.resetChainCounters()
  }

  private resetChainCounters() {
    if (this.chainHits > 0) this.emit({ type: 'chainEnd', hits: this.chainHits, damage: this.chainDamage })
    this.chainHits = 0
    this.chainDamage = 0
    this.chainClean = true
  }

  private start(b: { id: AttackId; tags: AttackTag[] }, s: CombatSettings, cancel: boolean) {
    const def = ATTACKS[b.id]
    const tok: ComboToken = { kind: 'attack', id: b.id, tags: b.tags }
    const r = this.engine.push(tok, this.time, COMBO_TIMING.chainWindow * s.comboWindow)
    if (!r.extended) this.resetChainCounters()
    this.run = {
      def,
      t: 0,
      S: def.startup / s.attackSpeed,
      A: def.active / s.attackSpeed,
      R: def.recovery / s.recoverySpeed,
      hit: false,
      lunged: 0,
      combo: r.completed,
    }
    this.queue.shift()
    this.emit({ type: 'attack', attack: def, cancel, combo: r.completed, chainLength: r.chainLength })
  }

  /** Normalised animation time from scaled phase progress. */
  private animU(run: Running) {
    const { def, t, S, A, R } = run
    const T = def.startup + def.active + def.recovery
    if (t < S) return ((t / S) * def.startup) / T
    if (t < S + A) return (def.startup + ((t - S) / A) * def.active) / T
    return (def.startup + def.active + Math.min(1, (t - S - A) / R) * def.recovery) / T
  }

  private tryHit(run: Running, me: { x: number; z: number; yaw: number }, target: CombatTarget) {
    const def = run.def
    const fx = Math.sin(me.yaw),
      fz = Math.cos(me.yaw)
    const cx = me.x + fx * def.range,
      cz = me.z + fz * def.range
    const d = Math.hypot(target.position.x - cx, target.position.z - cz)
    const inHeight = def.hitbox.height >= 0 && def.hitbox.height <= target.height
    if (!(inHeight && d <= def.hitbox.radius + target.radius)) return false
    const dx = target.position.x - me.x,
      dz = target.position.z - me.z
    const dl = Math.hypot(dx, dz) || 1
    const mul = run.combo?.finisher ?? { damage: 1, knockback: 1 }
    const damage = Math.round(def.damage * mul.damage)
    const knockback = def.knockback * mul.knockback
    target.onHit?.({ x: dx / dl, z: dz / dl }, { attack: def.id, damage, knockback })
    this.chainHits++
    this.chainDamage += damage
    this.emit({
      type: 'hit',
      attack: def,
      limb: def.animation.limb,
      damage,
      knockback,
      chainHits: this.chainHits,
      chainDamage: this.chainDamage,
      combo: run.combo,
    })
    if (run.combo)
      this.emit({ type: 'combo', combo: run.combo, hits: this.chainHits, damage: this.chainDamage, success: this.chainClean })
    return true
  }

  update(
    dt: number,
    s: CombatSettings,
    me: { x: number; z: number; yaw: number },
    target: CombatTarget,
    canStart: boolean,
  ): CombatFrame {
    this.time += dt
    this.cooldown = Math.max(0, this.cooldown - dt)
    const bufferLife = COMBO_TIMING.buffer * s.comboWindow
    while (this.queue.length && this.time - this.queue[0].t > bufferLife) this.queue.shift()

    const layer: PoseLayer = { hands: {}, feet: {} }
    let lunge = 0
    const run = this.run
    if (run) {
      const prevT = run.t
      run.t += dt
      this.engine.touch(this.time) // the chain stays live while an attack plays
      const { S, A, R, def } = run
      // hit check on every frame that overlaps the active window (never skipped
      // even if a large dt jumps over it), so hits don't depend on frame rate
      if (!run.hit && run.t >= S && prevT <= S + A) run.hit = this.tryHit(run, me, target)
      if (!run.hit && prevT <= S + A && run.t > S + A) {
        this.chainClean = false
        this.emit({ type: 'whiff', attack: def, limb: def.animation.limb })
        if (run.combo)
          this.emit({ type: 'combo', combo: run.combo, hits: this.chainHits, damage: this.chainDamage, success: false })
      }
      // root motion over startup + active
      const total = def.lunge * Math.min(1, run.t / (S + A))
      lunge = total - run.lunged
      run.lunged = total

      const u = this.animU(run)
      const w = envelope(u, def.animation.blendIn, def.animation.blendOut)
      const side = def.animation.limb.endsWith('L') ? 'L' : 'R'
      const tgt = { pos: sampleKeys(def.animation.keys, u), w }
      if (def.animation.limb.startsWith('hand')) layer.hands![side] = tgt
      else layer.feet![side] = tgt
      const e = bell(u, def.animation.peak) * w
      layer.hipsYaw = (def.animation.body.hipsYaw ?? 0) * e
      layer.chestYaw = (def.animation.body.chestYaw ?? 0) * e
      layer.lean = (def.animation.body.lean ?? 0) * e
      layer.hipsDrop = (def.animation.body.hipsDrop ?? 0) * e

      // combo cancel: a valid continuation may cut recovery short
      const inRecovery = run.t > S + A
      const rf = (run.t - S - A) / R
      if (
        this.buffered &&
        inRecovery &&
        rf >= def.cancelWindow[0] &&
        rf <= def.cancelWindow[1] &&
        this.engine.canExtend(
          { kind: 'attack', id: this.buffered.id, tags: this.buffered.tags },
          this.time,
          COMBO_TIMING.chainWindow * s.comboWindow,
        )
      ) {
        this.start(this.buffered, s, true)
      } else if (run.t >= S + A + R) {
        this.run = null
        this.cooldown = def.cooldown / s.recoverySpeed
      }
    }
    if (!this.run && this.buffered && this.cooldown <= 0 && canStart) this.start(this.buffered, s, false)
    return { layer, lunge, busy: this.run !== null }
  }
}
