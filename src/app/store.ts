import { useSyncExternalStore } from 'react'

/** Minimal observable store (shared by nav, profile, match). */
export function createStore<T>(initial: T) {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(next: T | ((s: T) => T)) {
      state = typeof next === 'function' ? (next as (s: T) => T)(state) : next
      listeners.forEach((l) => l())
    },
    subscribe(l: () => void) {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
  }
}

export type Store<T> = ReturnType<typeof createStore<T>>

export const useStore = <T,>(s: Store<T>) => useSyncExternalStore(s.subscribe, s.get)

/** Subscribe to a derived primitive only (no re-render on unrelated changes). */
export const useSelect = <T, R extends string | number | boolean | null>(s: Store<T>, pick: (v: T) => R) =>
  useSyncExternalStore(s.subscribe, () => pick(s.get()))

/** localStorage helpers that never throw (private mode, quota…). */
export const persist = {
  load<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key)
      return v ? { ...fallback, ...JSON.parse(v) } : fallback
    } catch {
      return fallback
    }
  },
  save(key: string, v: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(v))
    } catch {
      /* not persisted */
    }
  },
}
