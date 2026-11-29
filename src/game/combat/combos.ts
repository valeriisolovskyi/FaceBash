/**
 * Data-driven combo list. A combo is a sequence of 2–5 steps; a step is an
 * attack (optionally requiring a context tag) or a movement manoeuvre.
 * Adding a combo = adding an entry here; no input code changes.
 */
import type { AttackId } from './attacks'

/** Context in which an attack was thrown. */
export type AttackTag = 'advance' | 'counter'
export type Maneuver = 'sidestepL' | 'sidestepR'

export type ComboStep = { attack: AttackId; tag?: AttackTag } | { maneuver: Maneuver }

export interface ComboDef {
  id: string
  name: string
  steps: ComboStep[]
  /** Multipliers applied to the finishing attack. */
  finisher: { damage: number; knockback: number }
}

const P: ComboStep = { attack: 'punch' }
const K: ComboStep = { attack: 'kick' }

export const COMBOS: ComboDef[] = [
  { id: 'one-two', name: 'One-Two', steps: [P, P], finisher: { damage: 1.2, knockback: 1.1 } },
  { id: 'jab-kick', name: 'Jab Kick', steps: [P, K], finisher: { damage: 1.25, knockback: 1.3 } },
  { id: 'kick-jab', name: 'Kick Jab', steps: [K, P], finisher: { damage: 1.2, knockback: 1.1 } },
  { id: 'one-two-kick', name: 'One-Two Kick', steps: [P, P, K], finisher: { damage: 1.5, knockback: 1.7 } },
  { id: 'jab-kick-jab', name: 'Jab Kick Jab', steps: [P, K, P], finisher: { damage: 1.4, knockback: 1.3 } },
  {
    id: 'charging-strike',
    name: 'Charging Strike',
    steps: [{ attack: 'punch', tag: 'advance' }, K],
    finisher: { damage: 1.4, knockback: 1.8 },
  },
  {
    id: 'counter-combo',
    name: 'Counter Combo',
    steps: [{ attack: 'punch', tag: 'counter' }, P],
    finisher: { damage: 1.5, knockback: 1.2 },
  },
  { id: 'left-slip-jab', name: 'Left Slip Jab', steps: [{ maneuver: 'sidestepL' }, P], finisher: { damage: 1.3, knockback: 1 } },
  { id: 'right-slip-jab', name: 'Right Slip Jab', steps: [{ maneuver: 'sidestepR' }, P], finisher: { damage: 1.3, knockback: 1 } },
  {
    id: 'rising-follow-up',
    name: 'Rising Follow-up',
    steps: [{ attack: 'uppercut' }, P],
    finisher: { damage: 1.3, knockback: 1.3 },
  },
]

/** Base combo input window (seconds at 1.0x, scaled by the Combo Window setting). */
export const COMBO_TIMING = {
  /** Max gap between the end of one step and the next input of a chain. */
  chainWindow: 0.45,
  /** How long a pressed attack waits in the buffer. */
  buffer: 0.3,
  /** Punch within this time after releasing block counts as a counter. */
  counter: 0.4,
}
