/**
 * Centralised combat timing settings. Every multiplier is 0.5x–2.0x.
 *
 *   gameSpeed       scales game time itself (movement, attacks, animation and
 *                   physics all advance by dt × gameSpeed; frame rate untouched)
 *   movementSpeed   walking / stepping velocity
 *   attackSpeed     startup + active phases of attacks
 *   animationSpeed  idle / breathing animation clock
 *   recoverySpeed   recovery + cooldown phases
 *   comboWindow     how long combo, buffer and counter input windows stay open
 */
import { useSyncExternalStore } from 'react'

export interface CombatSettings {
  gameSpeed: number
  movementSpeed: number
  attackSpeed: number
  animationSpeed: number
  recoverySpeed: number
  comboWindow: number
}

export const COMBAT_DEFAULTS: CombatSettings = {
  gameSpeed: 1,
  movementSpeed: 1,
  attackSpeed: 1,
  animationSpeed: 1,
  recoverySpeed: 1,
  comboWindow: 1,
}

export const SPEED_MIN = 0.5
export const SPEED_MAX = 2

const KEY = 'facebash.combat'
const clamp = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(SPEED_MAX, Math.max(SPEED_MIN, v)) : null

function load(): CombatSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    const out = { ...COMBAT_DEFAULTS }
    for (const k of Object.keys(out) as (keyof CombatSettings)[]) out[k] = clamp(raw[k]) ?? out[k]
    return out
  } catch {
    return { ...COMBAT_DEFAULTS }
  }
}

let state = load()
const listeners = new Set<() => void>()
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* applied but not persisted */
  }
}

export const combatSettings = {
  /** Current values (read every frame by the game loop). */
  get: () => state,
  set(patch: Partial<CombatSettings>) {
    const next = { ...state }
    for (const [k, v] of Object.entries(patch)) {
      const c = clamp(v)
      if (c !== null) next[k as keyof CombatSettings] = c
    }
    state = next
    save()
    listeners.forEach((l) => l())
  },
  reset() {
    state = { ...COMBAT_DEFAULTS }
    save()
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
}

export const useCombatSettings = () => useSyncExternalStore(combatSettings.subscribe, combatSettings.get)

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__combatSettings = combatSettings
