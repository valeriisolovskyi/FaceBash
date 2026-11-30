/** Screen navigation (history stack + transition direction). */
import { createStore, useStore } from './store'

export type Screen =
  | 'main'
  | 'fighterSelect'
  | 'arenaSelect'
  | 'versus'
  | 'fight'
  | 'victory'
  | 'customize'
  | 'faceScan'
  | 'shop'
  | 'settings'
  | 'challenges'
  | 'privateFight'
  | 'replay'

interface NavState {
  screen: Screen
  stack: Screen[]
  /** +1 forward, -1 back: drives the slide direction of transitions. */
  dir: 1 | -1
  /** Bumped on every navigation so transitions replay. */
  key: number
}

export const navStore = createStore<NavState>({ screen: 'main', stack: [], dir: 1, key: 0 })

export const nav = {
  go(screen: Screen) {
    navStore.set((s) => (s.screen === screen ? s : { screen, stack: [...s.stack, s.screen], dir: 1, key: s.key + 1 }))
  },
  back() {
    navStore.set((s) => {
      if (!s.stack.length) return s
      const stack = s.stack.slice(0, -1)
      return { screen: s.stack[s.stack.length - 1], stack, dir: -1, key: s.key + 1 }
    })
  },
  /** Jump to a screen and clear history (e.g. back to the main menu). */
  reset(screen: Screen = 'main') {
    navStore.set((s) => ({ screen, stack: [], dir: -1, key: s.key + 1 }))
  },
  /** Replace the current screen without a history entry (e.g. versus → fight). */
  replace(screen: Screen) {
    navStore.set((s) => ({ ...s, screen, dir: 1, key: s.key + 1 }))
  },
}

export const useNav = () => useStore(navStore)

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__nav = { nav, navStore }
