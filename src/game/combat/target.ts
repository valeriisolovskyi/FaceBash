/**
 * The fighter's current opponent. Movement, facing, hit detection and the
 * camera only rely on this interface, so the training dummy can later be
 * swapped for an AI or networked fighter without touching the controller.
 */
import type { AttackId } from './attacks'

export interface HitInfo {
  attack: AttackId
  damage: number
  /** Impulse (m/s) along `dir`. */
  knockback: number
}

export interface CombatTarget {
  /** Live floor position (x, z) in metres. */
  readonly position: { x: number; z: number }
  /** Hurtbox: vertical cylinder around `position`. */
  readonly radius: number
  readonly height: number
  /** Called when a strike connects (dir = attacker → target, unit). */
  onHit?(dir: { x: number; z: number }, hit: HitInfo): void
}

/** Where the player and the training target start (facing each other). */
export const SPAWN = {
  player: { x: -0.9, z: 0 },
  target: { x: 0.9, z: 0 },
}

/** Stationary training dummy: the opponent for the single-player prototype. */
export const trainingDummy: CombatTarget & {
  /** Swing state, animated by the dummy's view component. */
  sway: { x: number; z: number; vx: number; vz: number }
  stats: { hits: number; damage: number }
} = {
  position: { ...SPAWN.target },
  radius: 0.28,
  height: 1.75,
  sway: { x: 0, z: 0, vx: 0, vz: 0 },
  stats: { hits: 0, damage: 0 },
  onHit(dir, hit) {
    this.sway.vx += dir.x * hit.knockback
    this.sway.vz += dir.z * hit.knockback
    this.stats.hits++
    this.stats.damage += hit.damage
  },
}

/** The opponent the player is currently engaged with. */
export let currentTarget: CombatTarget = trainingDummy
export const setCurrentTarget = (t: CombatTarget) => {
  currentTarget = t
}
