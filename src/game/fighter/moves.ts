/**
 * Data-driven test moves. Each move animates one limb along keyframes and
 * twists the body by an envelope. Adding a move = adding an entry here; a
 * future combat system can attach hitboxes/damage to the `impact` frame.
 */
import type { V3 } from '../../fighters/rig'

export type Limb = 'hand_L' | 'hand_R' | 'foot_L' | 'foot_R'
export type MoveId = 'punch' | 'kick' | 'uppercut' | 'hook'

export interface MoveDef {
  id: MoveId
  label: string
  /** Seconds. */
  duration: number
  /** Movement speed multiplier while the move plays. */
  speedScale: number
  limb: Limb
  /** [time 0..1, target] — hands in chest space, feet (ankle) in fighter space. */
  keys: [number, V3][]
  /** Limb override weight ramps up until `blendIn` and back down from `blendOut`. */
  blendIn: number
  blendOut: number
  /** Body motion at the move's peak (scaled by the envelope). */
  body: { hipsYaw?: number; chestYaw?: number; lean?: number; hipsDrop?: number }
  /** Normalised time of the strike (drives hit feedback; later: hit detection). */
  impact: number
  /** Active (hitting) window around the impact, normalised: [start, end]. */
  active: [number, number]
  /** Forward root motion over the startup+active phase (metres). */
  lunge: number
  /** Reach from the fighter's centre at impact (metres), for the training target. */
  reach: number
  /** Normalised time after which the next attack may be buffered. */
  cancelFrom: number
}

export type MovePhase = 'startup' | 'active' | 'recovery'

export function movePhase(def: MoveDef, u: number): MovePhase {
  if (u < def.active[0]) return 'startup'
  if (u <= def.active[1]) return 'active'
  return 'recovery'
}

export const MOVES: Record<MoveId, MoveDef> = {
  hook: {
    id: 'hook',
    label: 'HOOK',
    duration: 0.5,
    speedScale: 0.3,
    limb: 'hand_R',
    keys: [
      [0, [-0.12, 0.22, 0.2]],
      [0.28, [-0.25, 0.25, 0.2]],
      [0.55, [0.05, 0.27, 0.38]],
      [1, [-0.12, 0.22, 0.2]],
    ],
    blendIn: 0.12,
    blendOut: 0.72,
    body: { chestYaw: 0.55, hipsYaw: 0.3, lean: 0.03 },
    impact: 0.55,
    active: [0.47, 0.62],
    lunge: 0.05,
    reach: 0.85,
    cancelFrom: 0.75,
  },
  punch: {
    id: 'punch',
    label: 'JAB',
    duration: 0.34,
    speedScale: 0.5,
    limb: 'hand_L',
    keys: [
      [0, [0.05, 0.21, 0.32]],
      [0.4, [0.02, 0.25, 0.68]],
      [1, [0.05, 0.2, 0.3]],
    ],
    blendIn: 0.12,
    blendOut: 0.6,
    body: { chestYaw: -0.25, hipsYaw: -0.08, lean: 0.06 },
    impact: 0.4,
    active: [0.32, 0.5],
    lunge: 0.06,
    reach: 0.95,
    cancelFrom: 0.55,
  },
  uppercut: {
    id: 'uppercut',
    label: 'UPPERCUT',
    duration: 0.56,
    speedScale: 0.3,
    limb: 'hand_R',
    keys: [
      [0, [-0.12, 0.22, 0.2]],
      [0.32, [-0.08, 0.0, 0.26]],
      [0.58, [-0.02, 0.44, 0.38]],
      [1, [-0.12, 0.22, 0.2]],
    ],
    blendIn: 0.15,
    blendOut: 0.72,
    body: { chestYaw: 0.4, hipsYaw: 0.25, hipsDrop: 0.03, lean: -0.04 },
    impact: 0.58,
    active: [0.5, 0.66],
    lunge: 0.1,
    reach: 0.8,
    cancelFrom: 0.75,
  },
  kick: {
    id: 'kick',
    label: 'KICK',
    duration: 0.64,
    speedScale: 0.2,
    limb: 'foot_R',
    keys: [
      [0, [-0.14, 0.085, -0.2]],
      [0.3, [-0.09, 0.45, 0.06]],
      [0.5, [-0.06, 0.9, 0.58]],
      [0.72, [-0.09, 0.45, 0.06]],
      [1, [-0.14, 0.085, -0.2]],
    ],
    blendIn: 0.1,
    blendOut: 0.85,
    body: { lean: -0.16, hipsYaw: 0.3, hipsDrop: -0.03 },
    impact: 0.5,
    active: [0.44, 0.6],
    lunge: 0.04,
    reach: 1.15,
    cancelFrom: 0.8,
  },
}

const ease = (t: number) => t * t * (3 - 2 * t)

/** Target position of the move's limb at normalised time u. */
export function sampleKeys(keys: [number, V3][], u: number): V3 {
  for (let i = 1; i < keys.length; i++) {
    const [t1, b] = keys[i]
    const [t0, a] = keys[i - 1]
    if (u <= t1) {
      const k = ease((u - t0) / Math.max(t1 - t0, 1e-6))
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
    }
  }
  return keys[keys.length - 1][1]
}

/** 0 → 1 → 0 weight: rises until blendIn, holds, falls after blendOut. */
export function envelope(u: number, blendIn: number, blendOut: number) {
  if (u < blendIn) return ease(u / blendIn)
  if (u > blendOut) return ease(1 - (u - blendOut) / (1 - blendOut))
  return 1
}

/** Bell-shaped emphasis peaking at the impact frame. */
export const peak = (u: number, at: number) => Math.exp(-(((u - at) / 0.22) ** 2))
