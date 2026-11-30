/**
 * Transient "try before you commit" state shared by menus and the 3D scene:
 * a previewed arena, previewed items per fighter, and which fighter the
 * camera should focus on.
 */
import type { FighterSide, Loadout } from './profile'
import { createStore, useStore } from './store'

interface PreviewState {
  arenaId: string | null
  look: Record<FighterSide, Loadout>
  focus: FighterSide
}

export const previewStore = createStore<PreviewState>({ arenaId: null, look: { self: {}, opponent: {} }, focus: 'self' })

export const preview = {
  arena: (id: string | null) => previewStore.set((s) => ({ ...s, arenaId: id })),
  item: (side: FighterSide, category: string, itemId: string | null) =>
    previewStore.set((s) => {
      const next = { ...s.look[side] }
      if (itemId) next[category as keyof Loadout] = itemId
      else delete next[category as keyof Loadout]
      return { ...s, look: { ...s.look, [side]: next } }
    }),
  focus: (side: FighterSide) => previewStore.set((s) => ({ ...s, focus: side })),
  clear: () => previewStore.set({ arenaId: null, look: { self: {}, opponent: {} }, focus: 'self' }),
}

export const usePreview = () => useStore(previewStore)
