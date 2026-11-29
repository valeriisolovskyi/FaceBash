/**
 * The fighter's current opponent. Movement, facing and the camera only rely
 * on this interface, so the training dummy can later be swapped for a real
 * (AI or networked) fighter without touching the controller.
 */
export interface CombatTarget {
  /** Live floor position (x, z) in metres. */
  readonly position: { x: number; z: number }
  /** Body radius used to stop the player walking through it. */
  readonly radius: number
  /** Called when a strike connects (direction = attacker → target, unit). */
  onHit?(dir: { x: number; z: number }, strength: number): void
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
} = {
  position: { ...SPAWN.target },
  radius: 0.28,
  sway: { x: 0, z: 0, vx: 0, vz: 0 },
  onHit(dir, strength) {
    this.sway.vx += dir.x * strength
    this.sway.vz += dir.z * strength
  },
}

/** The opponent the player is currently engaged with. */
export let currentTarget: CombatTarget = trainingDummy
export const setCurrentTarget = (t: CombatTarget) => {
  currentTarget = t
}
