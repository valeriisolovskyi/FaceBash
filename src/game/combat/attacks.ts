/**
 * Data-driven attack definitions. Timing is in seconds at 1.0x speed;
 * animation keyframes are on a normalised 0..1 timeline of the base
 * startup+active+recovery, so speed multipliers stretch each phase and the
 * animation stays in sync with hit timing.
 */
import type { V3 } from '../../fighters/rig'

export type AttackId = 'punch' | 'kick' | 'uppercut' | 'hook'
export type Limb = 'hand_L' | 'hand_R' | 'foot_L' | 'foot_R'

export interface AttackAnimation {
  limb: Limb
  /** [normalised time, target] — hands in chest space, feet (ankle) in fighter space. */
  keys: [number, V3][]
  /** Normalised times where the limb override finishes blending in / starts blending out. */
  blendIn: number
  blendOut: number
  /** Body twist/lean at the strike (scaled by a bell around `peak`). */
  body: { hipsYaw?: number; chestYaw?: number; lean?: number; hipsDrop?: number }
  /** Normalised time of the body's peak (inside the active phase). */
  peak: number
}

export interface AttackDef {
  id: AttackId
  label: string
  animation: AttackAnimation
  /** Phase durations in seconds at 1.0x. */
  startup: number
  active: number
  recovery: number
  /** Minimum gap before a NEW (non-combo) attack after this one ends. */
  cooldown: number
  damage: number
  /** Knockback impulse (m/s) applied to the target. */
  knockback: number
  /** Distance of the hitbox centre in front of the fighter's centre (m). */
  range: number
  /** Hitbox sphere: radius (m) and height above the floor (m). */
  hitbox: { radius: number; height: number }
  /** Forward root motion over startup+active (m). */
  lunge: number
  /**
   * Combo continuation: a follow-up that forms a valid combo may cancel this
   * attack's recovery inside this window (fractions of the recovery phase).
   */
  cancelWindow: [number, number]
}

export const ATTACKS: Record<AttackId, AttackDef> = {
  punch: {
    id: 'punch',
    label: 'JAB',
    animation: {
      limb: 'hand_L',
      keys: [
        [0, [0.05, 0.21, 0.32]],
        [0.4, [0.02, 0.25, 0.68]],
        [1, [0.05, 0.2, 0.3]],
      ],
      blendIn: 0.12,
      blendOut: 0.6,
      body: { chestYaw: -0.25, hipsYaw: -0.08, lean: 0.06 },
      peak: 0.4,
    },
    startup: 0.11,
    active: 0.06,
    recovery: 0.17,
    cooldown: 0.06,
    damage: 6,
    knockback: 0.5,
    range: 0.72,
    hitbox: { radius: 0.16, height: 1.45 },
    lunge: 0.06,
    cancelWindow: [0, 0.95],
  },
  kick: {
    id: 'kick',
    label: 'KICK',
    animation: {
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
      peak: 0.5,
    },
    startup: 0.28,
    active: 0.1,
    recovery: 0.26,
    cooldown: 0.14,
    damage: 12,
    knockback: 1.4,
    range: 0.82,
    hitbox: { radius: 0.2, height: 0.95 },
    lunge: 0.04,
    cancelWindow: [0.15, 0.9],
  },
  uppercut: {
    id: 'uppercut',
    label: 'UPPERCUT',
    animation: {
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
      peak: 0.58,
    },
    startup: 0.28,
    active: 0.09,
    recovery: 0.19,
    cooldown: 0.12,
    damage: 14,
    knockback: 1.1,
    range: 0.55,
    hitbox: { radius: 0.2, height: 1.5 },
    lunge: 0.1,
    cancelWindow: [0.1, 0.9],
  },
  hook: {
    id: 'hook',
    label: 'HOOK',
    animation: {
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
      peak: 0.55,
    },
    startup: 0.235,
    active: 0.075,
    recovery: 0.19,
    cooldown: 0.1,
    damage: 10,
    knockback: 0.9,
    range: 0.6,
    hitbox: { radius: 0.2, height: 1.45 },
    lunge: 0.05,
    cancelWindow: [0.1, 0.9],
  },
}

const ease = (t: number) => t * t * (3 - 2 * t)

/** Limb target at normalised time u. */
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

/** 0 → 1 → 0 limb weight: rises until blendIn, holds, falls after blendOut. */
export function envelope(u: number, blendIn: number, blendOut: number) {
  if (u < blendIn) return ease(u / blendIn)
  if (u > blendOut) return ease(1 - (u - blendOut) / (1 - blendOut))
  return 1
}

/** Bell-shaped body emphasis around the strike. */
export const bell = (u: number, at: number) => Math.exp(-(((u - at) / 0.22) ** 2))
