import type { FaceView } from '../fighters/runtime/faceFit'

export interface FaceFitRequest {
  /** Scanned camera views (held in memory only for the duration of the fit). */
  views: FaceView[]
  /** 0..1 head-shape match strength. */
  shape: number
  matchSkin: boolean
}

export interface FaceFitResponse {
  /** The aligned, delit face texture as applied to the head (for preview). */
  texture: HTMLCanvasElement
  warnings: string[]
}

/** Implemented by the 3D fighter (it owns the renderer + head mesh). */
export interface FaceFitService {
  fit(req: FaceFitRequest): Promise<FaceFitResponse>
  reset(): void
}

let service: FaceFitService | null = null
let applied = false
let version = 0
const listeners = new Set<() => void>()
const emit = () => {
  version++
  listeners.forEach((l) => l())
}

/** Bridge between the DOM face panel and the fighter inside the Canvas. */
export const faceStore = {
  register(s: FaceFitService) {
    service = s
    applied = false
    emit()
  },
  unregister(s: FaceFitService) {
    if (service !== s) return
    service = null
    applied = false
    emit()
  },
  isReady: () => service !== null,
  isApplied: () => applied,
  async fit(req: FaceFitRequest) {
    if (!service) throw new Error('The fighter is still loading.')
    const res = await service.fit(req)
    applied = true
    emit()
    return res
  },
  reset() {
    service?.reset()
    applied = false
    emit()
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
  /** Snapshot for useSyncExternalStore. */
  version: () => version,
}

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__faceStore = faceStore
