/** Character portrait renders (data URLs) captured from the live 3D scene. */
import { createStore, useStore } from './store'

export const portraitStore = createStore<{ player: string | null; opponent: string | null }>({ player: null, opponent: null })
export const usePortraits = () => useStore(portraitStore)
