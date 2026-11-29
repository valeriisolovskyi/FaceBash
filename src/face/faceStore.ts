import type { FacePhoto } from '../fighters/runtime/faceMapping'

/** Tiny external store: the face currently applied to the player's fighter. */
let current: FacePhoto | null = null
const listeners = new Set<() => void>()

export const faceStore = {
  get: () => current,
  set(photo: FacePhoto | null) {
    current = photo
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
}
