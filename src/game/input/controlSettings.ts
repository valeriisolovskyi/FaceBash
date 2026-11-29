import { useSyncExternalStore } from 'react'
import { CONTROL_MODES, type ControlMode } from './bindings'

const KEY = 'facebash.controlMode'
const DEFAULT_MODE: ControlMode = 'keyboard'

function load(): ControlMode {
  try {
    const v = localStorage.getItem(KEY)
    return CONTROL_MODES.includes(v as ControlMode) ? (v as ControlMode) : DEFAULT_MODE
  } catch {
    return DEFAULT_MODE // storage blocked (private mode etc.)
  }
}

let mode = load()
const listeners = new Set<() => void>()

/** Persistent control-mode setting (applies immediately to all subscribers). */
export const controlSettings = {
  get: () => mode,
  set(next: ControlMode) {
    if (next === mode) return
    mode = next
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* not persisted, still applied */
    }
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
}

export const useControlMode = () => useSyncExternalStore(controlSettings.subscribe, controlSettings.get)

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__controlSettings = controlSettings
