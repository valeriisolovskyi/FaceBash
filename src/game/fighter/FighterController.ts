/**
 * Fighter locomotion + action state (pure game logic, no rendering).
 *
 * Opponent-relative "3D arcade fighter" model:
 *   W/S  step towards / away from the opponent
 *   A/D  sidestep (circle) left / right around the opponent
 * The fighter always turns (smoothly) to face the opponent. Velocity eases in
 * and out with separate acceleration / braking rates for slight inertia, and
 * everything is integrated with dt (frame-rate independent).
 *
 * Attacks run through startup → active → recovery. Movement is locked while
 * striking (only the move's own lunge moves the body); a next attack pressed
 * late in recovery is buffered and fires as soon as the move ends.
 */
import type { PoseLayer } from '../../fighters/runtime/stance'
import { MOVE_RADIUS } from '../arena'
import type { CombatTarget } from '../combat/target'
import type { ActionEvent, InputState } from '../input/InputState'
import { envelope, MOVES, movePhase, peak, sampleKeys, type Limb, type MoveDef, type MoveId } from './moves'

/** Logical attack action → concrete move. All control modes share this. */
function moveFor(e: ActionEvent): MoveId | null {
  switch (e.action) {
    case 'Punch':
      return 'punch'
    case 'Kick':
      return 'kick'
    case 'SpecialAttack':
      return e.variant === 2 ? 'hook' : 'uppercut'
    default:
      return null
  }
}

export interface ControllerConfig {
  /** m/s towards the opponent. */
  forwardSpeed: number
  /** m/s away from the opponent (backstep is slower). */
  backSpeed: number
  /** m/s sidestepping. */
  sideSpeed: number
  /** Velocity response while speeding up (1/s). */
  acceleration: number
  /** Velocity response while slowing down (1/s). */
  braking: number
  /** Facing response (1/s) and max turn speed (rad/s). */
  turnRate: number
  maxTurnSpeed: number
  /** Half step length (m); the gait cadence follows speed so feet stay planted. */
  stride: number
  /** Closest the fighter may get to the opponent's centre (m). */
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
  | { type: 'action'; move: MoveDef }
  | { type: 'impact'; move: MoveDef; limb: Limb; connected: boolean }
  | { type: 'block'; active: boolean }
  | { type: 'reset' }

const damp = (dt: number, rate: number) => 1 - Math.exp(-rate * dt)
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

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
  private move: { def: MoveDef; t: number; hit: boolean; lunged: number } | null = null
  private buffered: MoveId | null = null
  private listeners = new Set<(e: ControllerEvent) => void>()

  constructor(target: CombatTarget, spawn: { x: number; z: number }, cfg: ControllerConfig = DEFAULT_CONTROLLER) {
    this.cfg = cfg
    this.target = target
    this.spawn = spawn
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

  /** Unit vector from the fighter to the opponent (floor plane). */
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
    this.move = null
    this.buffered = null
    this.gaitAmount = 0
    if (notify) this.emit({ type: 'reset' })
  }

  private startMove(id: MoveId) {
    this.move = { def: MOVES[id], t: 0, hit: false, lunged: 0 }
    this.emit({ type: 'action', move: MOVES[id] })
  }

  update(dt: number, input: InputState): PoseLayer {
    // ---- actions: one trigger per key press (held keys never repeat) ----
    for (const ev of input.consume()) {
      if (ev.action === 'Reset') {
        this.reset()
        continue
      }
      const a = moveFor(ev)
      if (!a) continue
      if (this.move) {
        const u = this.move.t / this.move.def.duration
        if (u >= this.move.def.cancelFrom) this.buffered = a // late in recovery → queue
      } else if (this.blockW < 0.35) this.startMove(a)
    }
    const wantBlock = input.block && !this.move
    if (wantBlock !== this.blocking) {
      this.blocking = wantBlock
      this.emit({ type: 'block', active: wantBlock })
    }
    this.blockW += ((wantBlock ? 1 : 0) - this.blockW) * damp(dt, 16)

    // ---- opponent-relative intent (normalised: no diagonal boost) ----
    const f = this.towardTarget()
    const r = { x: -f.z, z: f.x } // fighter's right when facing the opponent
    let { x: ix, y: iy } = input.move
    const il = Math.hypot(ix, iy)
    if (il > 1) {
      ix /= il
      iy /= il
    }
    // per-axis speeds, blended so diagonals keep a consistent overall speed
    const fwd = iy >= 0 ? this.cfg.forwardSpeed : this.cfg.backSpeed
    let mobility = 1 - 0.65 * this.blockW
    let phase: 'startup' | 'active' | 'recovery' | null = null
    if (this.move) {
      phase = movePhase(this.move.def, this.move.t / this.move.def.duration)
      mobility = 0 // no free movement while striking
    }
    const tvx = (r.x * ix * this.cfg.sideSpeed + f.x * iy * fwd) * mobility
    const tvz = (r.z * ix * this.cfg.sideSpeed + f.z * iy * fwd) * mobility

    // inertia: accelerate towards the target velocity, brake a bit harder
    const speeding = tvx * tvx + tvz * tvz > this.vx * this.vx + this.vz * this.vz
    const k = damp(dt, speeding ? this.cfg.acceleration : this.cfg.braking)
    this.vx += (tvx - this.vx) * k
    this.vz += (tvz - this.vz) * k

    const distBefore = f.d
    this.x += this.vx * dt
    this.z += this.vz * dt

    // attack lunge (root motion during startup/active)
    if (this.move && phase !== 'recovery') {
      const def = this.move.def
      const total = def.lunge * Math.min(1, this.move.t / (def.active[1] * def.duration))
      const step = total - this.move.lunged
      this.move.lunged = total
      this.x += f.x * step
      this.z += f.z * step
    }

    // pure sidesteps circle the opponent at constant distance
    if (Math.abs(iy) < 0.01 && Math.abs(ix) > 0.01 && !this.move) {
      const g = this.towardTarget()
      this.x = this.target.position.x - g.x * distBefore
      this.z = this.target.position.z - g.z * distBefore
    }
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
      const desired = Math.atan2(g.x, g.z)
      const diff = wrapAngle(desired - this.yaw)
      const rate = this.move ? 0.35 : 1 // turning is sluggish mid-attack
      let turn = diff * damp(dt, this.cfg.turnRate * rate)
      const maxTurn = this.cfg.maxTurnSpeed * rate * dt
      turn = Math.max(-maxTurn, Math.min(maxTurn, turn))
      this.yaw = wrapAngle(this.yaw + turn)
    }

    // ---- gait: cadence locked to speed so the planted foot doesn't slide ----
    const sp = this.speed
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw)
    if (sp > 0.05) {
      // travel direction in the fighter's local frame
      const lx = (this.vx * c - this.vz * s) / sp,
        lz = (this.vx * s + this.vz * c) / sp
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

    // ---- pose layer ----
    const layer: PoseLayer = {
      gait: { phase: this.gaitPhase, amount: this.gaitAmount, dir: [...this.gaitDir], stride: this.cfg.stride },
      hands: {},
      feet: {},
    }
    if (this.blockW > 0.01) {
      const w = this.blockW
      layer.hands!.L = { pos: [0.075, 0.32, 0.19], w }
      layer.hands!.R = { pos: [-0.085, 0.31, 0.16], w }
      layer.lean = 0.08 * w
      layer.hipsDrop = 0.025 * w
    }
    if (this.move) {
      const m = this.move
      m.t += dt
      const def = m.def
      const u = Math.min(1, m.t / def.duration)
      const w = envelope(u, def.blendIn, def.blendOut)
      const tgt = { pos: sampleKeys(def.keys, u), w }
      const side = def.limb.endsWith('L') ? 'L' : 'R'
      if (def.limb.startsWith('hand')) layer.hands![side] = tgt
      else layer.feet![side] = tgt
      const e = peak(u, def.impact) * w
      layer.hipsYaw = (def.body.hipsYaw ?? 0) * e
      layer.chestYaw = (def.body.chestYaw ?? 0) * e
      layer.lean = (layer.lean ?? 0) + (def.body.lean ?? 0) * e
      layer.hipsDrop = (layer.hipsDrop ?? 0) + (def.body.hipsDrop ?? 0) * e
      if (!m.hit && u >= def.impact) {
        m.hit = true
        const g = this.towardTarget()
        const connected = g.d - this.target.radius <= def.reach
        if (connected) this.target.onHit?.({ x: g.x, z: g.z }, def.id === 'kick' ? 1.4 : def.id === 'uppercut' ? 1.1 : 0.8)
        this.emit({ type: 'impact', move: def, limb: def.limb, connected })
      }
      if (u >= 1) {
        this.move = null
        const next = this.buffered
        this.buffered = null
        if (next && !input.block) this.startMove(next)
      }
    }
    return layer
  }
}
