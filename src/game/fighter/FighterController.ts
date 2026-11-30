/**
 * Fighter locomotion + block (pure game logic, no rendering). Attacks and
 * combos are delegated to CombatSystem.
 *
 * Opponent-relative "3D arcade fighter" model:
 *   MoveForward/Backward  step towards / away from the opponent
 *   MoveLeft/Right        sidestep (circle) around the opponent
 * The fighter always turns (smoothly) to face the opponent. Velocity eases in
 * and out with separate acceleration / braking rates. `dt` is GAME time
 * (real dt × Game Speed); Movement Speed scales velocity, so gait cadence and
 * physics stay consistent at every setting.
 */
import type { PoseLayer } from '../../fighters/runtime/stance'
import { MOVE_RADIUS } from '../arena'
import type { AttackId } from '../combat/attacks'
import { CombatSystem, type CombatEvent } from '../combat/CombatSystem'
import { COMBO_TIMING, type AttackTag } from '../combat/combos'
import type { CombatTarget } from '../combat/target'
import type { ActionEvent, InputState } from '../input/InputState'
import { COMBAT_DEFAULTS, type CombatSettings } from '../settings/combatSettings'

export interface ControllerConfig {
  forwardSpeed: number
  backSpeed: number
  sideSpeed: number
  acceleration: number
  braking: number
  turnRate: number
  maxTurnSpeed: number
  /** Half step length (m); the gait cadence follows speed so feet stay planted. */
  stride: number
  minDistance: number
}

export const DEFAULT_CONTROLLER: ControllerConfig = {
  forwardSpeed: 1.45,
  backSpeed: 1.15,
  sideSpeed: 1.25,
  acceleration: 13,
  braking: 17,
  turnRate: 12,
  maxTurnSpeed: 9,
  stride: 0.13,
  minDistance: 0.78,
}

export type ControllerEvent =
  | CombatEvent
  | { type: 'block'; active: boolean }
  | { type: 'reset' }
  | { type: 'hurt'; damage: number; blocked: boolean; attack: string }

const damp = (dt: number, rate: number) => 1 - Math.exp(-rate * dt)
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Logical attack action → attack id (all control modes share this). */
function attackFor(e: ActionEvent): AttackId | null {
  if (e.action === 'Punch') return 'punch'
  if (e.action === 'Kick') return 'kick'
  if (e.action === 'SpecialAttack') return e.variant === 2 ? 'hook' : 'uppercut'
  return null
}

export class FighterController {
  readonly cfg: ControllerConfig
  x = 0
  z = 0
  yaw = 0
  vx = 0
  vz = 0
  private target: CombatTarget
  private spawn: { x: number; z: number }
  private gaitPhase = 0
  private gaitAmount = 0
  private gaitDir: [number, number] = [0, 1]
  private blockW = 0
  private blocking = false
  private blockReleasedAt = -Infinity
  private time = 0
  private sidestep: 'sidestepL' | 'sidestepR' | null = null
  private listeners = new Set<(e: ControllerEvent) => void>()
  readonly combat: CombatSystem
  /** Seconds of hit-stun left (no moving / attacking). */
  private hitstun = 0
  private stunW = 0
  private koW = 0
  knockedOut = false
  /** Live position object shared with whoever targets this fighter. */
  private pos = { x: 0, z: 0 }
  private targetView: CombatTarget | null = null

  constructor(target: CombatTarget, spawn: { x: number; z: number }, cfg: ControllerConfig = DEFAULT_CONTROLLER) {
    this.cfg = cfg
    this.target = target
    this.spawn = spawn
    this.combat = new CombatSystem((e) => this.emit(e))
    this.reset(false)
  }

  /** Swap the opponent (e.g. dummy → real fighter). */
  setTarget(t: CombatTarget) {
    this.target = t
  }

  on(fn: (e: ControllerEvent) => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  private emit(e: ControllerEvent) {
    this.listeners.forEach((l) => l(e))
  }

  get speed() {
    return Math.hypot(this.vx, this.vz)
  }

  get isBlocking() {
    return this.blockW > 0.5
  }

  /** This fighter as a hit target for another fighter (AI or player). */
  asTarget(): CombatTarget {
    this.targetView ??= {
      position: this.pos,
      radius: 0.3,
      height: 1.8,
      onHit: (dir, hit) => this.receiveHit(dir, hit),
    }
    return this.targetView
  }

  /** A strike connected with this fighter: block, or stagger + knockback. */
  receiveHit(dir: { x: number; z: number }, hit: { damage: number; knockback: number; attack: string }) {
    if (this.knockedOut) return
    const blocked = this.isBlocking
    const damage = blocked ? Math.max(1, Math.round(hit.damage * 0.2)) : hit.damage
    const push = blocked ? hit.knockback * 0.35 : hit.knockback * 0.9
    this.vx += dir.x * push
    this.vz += dir.z * push
    if (!blocked) {
      this.hitstun = 0.22 + 0.12 * hit.knockback
      this.combat.interrupt()
    }
    this.emit({ type: 'hurt', damage, blocked, attack: hit.attack })
  }

  knockOut() {
    this.knockedOut = true
    this.combat.interrupt()
  }

  private towardTarget() {
    const dx = this.target.position.x - this.x,
      dz = this.target.position.z - this.z
    const d = Math.hypot(dx, dz)
    return d > 1e-4 ? { x: dx / d, z: dz / d, d } : { x: Math.sin(this.yaw), z: Math.cos(this.yaw), d }
  }

  reset(notify = true) {
    this.x = this.spawn.x
    this.z = this.spawn.z
    const f = this.towardTarget()
    this.yaw = Math.atan2(f.x, f.z)
    this.vx = this.vz = 0
    this.gaitAmount = 0
    this.hitstun = this.stunW = this.koW = 0
    this.knockedOut = false
    this.pos.x = this.x
    this.pos.z = this.z
    this.combat?.reset()
    if (notify) this.emit({ type: 'reset' })
  }

  update(dt: number, input: InputState, s: CombatSettings = COMBAT_DEFAULTS): PoseLayer {
    this.time += dt
    const f = this.towardTarget()
    const r = { x: -f.z, z: f.x } // fighter's right when facing the opponent
    const { x: ix0, y: iy0 } = input.move

    // ---- attack inputs → combat system (with context tags) ----
    for (const ev of input.consume()) {
      if (ev.action === 'Reset') {
        this.reset()
        continue
      }
      const id = attackFor(ev)
      if (!id || this.knockedOut) continue
      const tags: AttackTag[] = []
      const fwdSpeed = this.vx * f.x + this.vz * f.z
      if (iy0 > 0.5 && fwdSpeed > 0.5 * this.cfg.forwardSpeed * s.movementSpeed) tags.push('advance')
      if (input.block || this.time - this.blockReleasedAt <= COMBO_TIMING.counter * s.comboWindow) tags.push('counter')
      this.combat.press(id, tags)
    }

    // ---- hit-stun / K.O. ----
    this.hitstun = Math.max(0, this.hitstun - dt)
    const stunned = this.hitstun > 0 || this.knockedOut
    this.stunW += ((this.hitstun > 0 ? 1 : 0) - this.stunW) * damp(dt, 18)
    this.koW += ((this.knockedOut ? 1 : 0) - this.koW) * damp(dt, 3.5)

    // ---- block (attacking out of block is allowed: it becomes a counter) ----
    const wantBlock = input.block && !this.combat.busy && !stunned
    if (wantBlock !== this.blocking) {
      if (!wantBlock) this.blockReleasedAt = this.time
      this.blocking = wantBlock
      this.emit({ type: 'block', active: wantBlock })
    }
    this.blockW += ((wantBlock ? 1 : 0) - this.blockW) * damp(dt, 16)

    // ---- combat (startup / active / recovery, combos, hits) ----
    const combat = this.combat.update(dt, s, { x: this.x, z: this.z, yaw: this.yaw }, this.target, !stunned)

    // ---- opponent-relative locomotion (normalised: no diagonal boost) ----
    let ix = ix0,
      iy = iy0
    const il = Math.hypot(ix, iy)
    if (il > 1) {
      ix /= il
      iy /= il
    }
    const ms = s.movementSpeed
    const fwd = (iy >= 0 ? this.cfg.forwardSpeed : this.cfg.backSpeed) * ms
    const mobility = combat.busy || stunned ? 0 : 1 - 0.65 * this.blockW
    const tvx = (r.x * ix * this.cfg.sideSpeed * ms + f.x * iy * fwd) * mobility
    const tvz = (r.z * ix * this.cfg.sideSpeed * ms + f.z * iy * fwd) * mobility
    const speeding = tvx * tvx + tvz * tvz > this.vx * this.vx + this.vz * this.vz
    const k = damp(dt, speeding ? this.cfg.acceleration : this.cfg.braking)
    this.vx += (tvx - this.vx) * k
    this.vz += (tvz - this.vz) * k

    const distBefore = f.d
    this.x += this.vx * dt + f.x * combat.lunge
    this.z += this.vz * dt + f.z * combat.lunge

    // pure sidesteps circle the opponent at constant distance
    if (Math.abs(iy) < 0.01 && Math.abs(ix) > 0.01 && !combat.busy) {
      const g = this.towardTarget()
      this.x = this.target.position.x - g.x * distBefore
      this.z = this.target.position.z - g.z * distBefore
    }
    // sidestep manoeuvre → combo engine (once per sidestep)
    const lateral = this.vx * r.x + this.vz * r.z
    const sideThresh = 0.55 * this.cfg.sideSpeed * ms
    if (Math.abs(lateral) > sideThresh) {
      const m = lateral > 0 ? 'sidestepR' : 'sidestepL'
      if (this.sidestep !== m) {
        this.sidestep = m
        this.combat.maneuver(m, s)
      }
    } else if (Math.abs(lateral) < 0.2 * this.cfg.sideSpeed * ms) this.sidestep = null

    // never walk into the opponent
    {
      const g = this.towardTarget()
      const minD = this.cfg.minDistance
      if (g.d < minD) {
        this.x = this.target.position.x - g.x * minD
        this.z = this.target.position.z - g.z * minD
        const into = this.vx * g.x + this.vz * g.z
        if (into > 0) {
          this.vx -= into * g.x
          this.vz -= into * g.z
        }
      }
    }
    // arena boundary
    const rr = Math.hypot(this.x, this.z)
    if (rr > MOVE_RADIUS) {
      const nx = this.x / rr,
        nz = this.z / rr
      this.x = nx * MOVE_RADIUS
      this.z = nz * MOVE_RADIUS
      const out = this.vx * nx + this.vz * nz
      if (out > 0) {
        this.vx -= out * nx
        this.vz -= out * nz
      }
    }

    // ---- always face the opponent: smoothed, with a max turn speed ----
    {
      const g = this.towardTarget()
      const diff = wrapAngle(Math.atan2(g.x, g.z) - this.yaw)
      const rate = combat.busy ? 0.35 : 1
      let turn = diff * damp(dt, this.cfg.turnRate * rate)
      const maxTurn = this.cfg.maxTurnSpeed * rate * dt
      turn = Math.max(-maxTurn, Math.min(maxTurn, turn))
      this.yaw = wrapAngle(this.yaw + turn)
    }

    // ---- gait: cadence locked to speed so the planted foot doesn't slide ----
    const sp = this.speed
    const c = Math.cos(this.yaw),
      sn = Math.sin(this.yaw)
    if (sp > 0.05) {
      const lx = (this.vx * c - this.vz * sn) / sp,
        lz = (this.vx * sn + this.vz * c) / sp
      this.gaitDir[0] += (lx - this.gaitDir[0]) * damp(dt, 10)
      this.gaitDir[1] += (lz - this.gaitDir[1]) * damp(dt, 10)
      const l = Math.hypot(this.gaitDir[0], this.gaitDir[1]) || 1
      this.gaitDir[0] /= l
      this.gaitDir[1] /= l
    }
    const maxSp = Math.max(this.cfg.forwardSpeed, this.cfg.sideSpeed)
    this.gaitAmount += (Math.min(1, sp / (0.6 * maxSp)) - this.gaitAmount) * damp(dt, 9)
    const strideEff = this.cfg.stride * Math.max(this.gaitAmount, 0.3)
    this.gaitPhase = (this.gaitPhase + (sp * dt) / (4 * strideEff)) % 1

    // ---- pose layer: gait + block + attack ----
    const layer: PoseLayer = {
      gait: { phase: this.gaitPhase, amount: this.gaitAmount, dir: [...this.gaitDir], stride: this.cfg.stride },
      hands: { ...combat.layer.hands },
      feet: { ...combat.layer.feet },
      hipsYaw: combat.layer.hipsYaw,
      chestYaw: combat.layer.chestYaw,
      lean: combat.layer.lean ?? 0,
      hipsDrop: combat.layer.hipsDrop ?? 0,
    }
    if (this.blockW > 0.01) {
      const w = this.blockW
      layer.hands!.L ??= { pos: [0.075, 0.32, 0.19], w }
      layer.hands!.R ??= { pos: [-0.085, 0.31, 0.16], w }
      layer.lean! += 0.08 * w
      layer.hipsDrop! += 0.025 * w
    }
    // stagger: snap back from the hit
    if (this.stunW > 0.01) {
      layer.lean! -= 0.16 * this.stunW
      layer.hipsDrop! += 0.02 * this.stunW
      layer.chestYaw = (layer.chestYaw ?? 0) + 0.12 * this.stunW
    }
    // K.O.: knees buckle, body slumps back, guard drops
    if (this.koW > 0.01) {
      const k = this.koW
      layer.hipsDrop! += 0.38 * k
      layer.lean! -= 0.45 * k
      layer.hands!.L = { pos: [0.16, -0.05, 0.12], w: k }
      layer.hands!.R = { pos: [-0.16, -0.06, 0.1], w: k }
    }
    this.pos.x = this.x
    this.pos.z = this.z
    return layer
  }
}
