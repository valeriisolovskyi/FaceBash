/**
 * Fighter locomotion + action state. Pure game logic (no rendering): it
 * reads an InputState, advances position/facing/moves by `dt`, and returns a
 * PoseLayer for the skeleton. Frame-rate independent (exponential damping).
 */
import type { PoseLayer } from '../../fighters/runtime/stance'
import { MOVE_RADIUS } from '../arena'
import type { InputState } from '../input/InputState'
import { envelope, MOVES, peak, sampleKeys, type Limb, type MoveDef } from './moves'

export interface ControllerConfig {
  /** Metres per second. */
  walkSpeed: number
  /** Velocity response (1/s). Higher = snappier. */
  acceleration: number
  /** Turn response (1/s). */
  turnRate: number
  /** Metres per full gait cycle. */
  strideLength: number
}

export const DEFAULT_CONTROLLER: ControllerConfig = {
  walkSpeed: 2.2,
  acceleration: 11,
  turnRate: 12,
  strideLength: 0.9,
}

export type ControllerEvent =
  | { type: 'action'; move: MoveDef }
  | { type: 'impact'; move: MoveDef; limb: Limb }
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
  private spawn: { x: number; z: number; yaw: number }
  private gaitPhase = 0
  private gaitAmount = 0
  private blockW = 0
  private blocking = false
  private move: { def: MoveDef; t: number; hit: boolean } | null = null
  private listeners = new Set<(e: ControllerEvent) => void>()

  constructor(spawn = { x: 0, z: 0, yaw: 0 }, cfg: ControllerConfig = DEFAULT_CONTROLLER) {
    this.cfg = cfg
    this.spawn = spawn
    this.reset(false)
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

  reset(notify = true) {
    this.x = this.spawn.x
    this.z = this.spawn.z
    this.yaw = this.spawn.yaw
    this.vx = this.vz = 0
    this.move = null
    this.gaitAmount = 0
    if (notify) this.emit({ type: 'reset' })
  }

  /**
   * @param camForward camera forward direction projected on the floor (x, z),
   *   so "W" always means "away from the camera" whatever the orbit angle.
   */
  update(dt: number, input: InputState, camForward: { x: number; z: number }): PoseLayer {
    // ---- actions ----
    for (const a of input.consume()) {
      if (a === 'reset') this.reset()
      else if (!this.move && this.blockW < 0.5) {
        this.move = { def: MOVES[a], t: 0, hit: false }
        this.emit({ type: 'action', move: MOVES[a] })
      }
    }
    const wantBlock = input.block && !this.move
    if (wantBlock !== this.blocking) {
      this.blocking = wantBlock
      this.emit({ type: 'block', active: wantBlock })
    }
    this.blockW += ((wantBlock ? 1 : 0) - this.blockW) * damp(dt, 14)

    // ---- locomotion (camera-relative, normalised: no diagonal boost) ----
    const { x: ix, y: iy } = input.move
    const fl = Math.hypot(camForward.x, camForward.z) || 1
    const fx = camForward.x / fl,
      fz = camForward.z / fl
    // right = forward × up
    let dx = -fz * ix + fx * iy
    let dz = fx * ix + fz * iy
    const dl = Math.hypot(dx, dz)
    if (dl > 1) {
      dx /= dl
      dz /= dl
    }
    let speedScale = 1 - 0.6 * this.blockW
    if (this.move) speedScale *= this.move.def.speedScale
    const tvx = dx * this.cfg.walkSpeed * speedScale,
      tvz = dz * this.cfg.walkSpeed * speedScale
    const k = damp(dt, this.cfg.acceleration)
    this.vx += (tvx - this.vx) * k
    this.vz += (tvz - this.vz) * k
    this.x += this.vx * dt
    this.z += this.vz * dt
    // arena boundary: clamp to the circle and cancel outward velocity
    const r = Math.hypot(this.x, this.z)
    if (r > MOVE_RADIUS) {
      const nx = this.x / r,
        nz = this.z / r
      this.x = nx * MOVE_RADIUS
      this.z = nz * MOVE_RADIUS
      const out = this.vx * nx + this.vz * nz
      if (out > 0) {
        this.vx -= out * nx
        this.vz -= out * nz
      }
    }
    // face the movement direction (shortest turn)
    if (dl > 0.1) {
      const desired = Math.atan2(dx, dz)
      this.yaw = wrapAngle(this.yaw + wrapAngle(desired - this.yaw) * damp(dt, this.cfg.turnRate))
    }

    // ---- gait ----
    const sp = this.speed
    this.gaitAmount += (Math.min(1, sp / this.cfg.walkSpeed) - this.gaitAmount) * damp(dt, 10)
    this.gaitPhase = (this.gaitPhase + ((sp * dt) / this.cfg.strideLength) * Math.PI * 2) % (Math.PI * 2)

    // ---- pose layer ----
    const layer: PoseLayer = {
      gait: { phase: this.gaitPhase, amount: this.gaitAmount * (this.move ? 0.3 : 1) },
      hands: {},
      feet: {},
    }
    if (this.blockW > 0.01) {
      const w = this.blockW
      layer.hands!.L = { pos: [0.075, 0.32, 0.19], w }
      layer.hands!.R = { pos: [-0.085, 0.31, 0.16], w }
      layer.lean = 0.08 * w
      layer.hipsDrop = 0.02 * w
    }
    if (this.move) {
      const m = this.move
      m.t += dt
      const u = Math.min(1, m.t / m.def.duration)
      const def = m.def
      const w = envelope(u, def.blendIn, def.blendOut)
      const target = { pos: sampleKeys(def.keys, u), w }
      const side = def.limb.endsWith('L') ? 'L' : 'R'
      if (def.limb.startsWith('hand')) layer.hands![side] = target
      else layer.feet![side] = target
      const e = peak(u, def.impact) * w
      layer.hipsYaw = (def.body.hipsYaw ?? 0) * e
      layer.chestYaw = (def.body.chestYaw ?? 0) * e
      layer.lean = (layer.lean ?? 0) + (def.body.lean ?? 0) * e
      layer.hipsDrop = (layer.hipsDrop ?? 0) + (def.body.hipsDrop ?? 0) * e
      if (!m.hit && u >= def.impact) {
        m.hit = true
        this.emit({ type: 'impact', move: def, limb: def.limb })
      }
      if (u >= 1) this.move = null
    }
    return layer
  }
}
