/**
 * Round recorder + replay clock. Fighters record their root transform and
 * pose layer every frame of a round; the replay plays the final seconds
 * back through the same skeleton/pose path (no extra animation system).
 */
import type { PoseLayer } from '../fighters/runtime/stance'
import type { FighterSide } from './profile'
import { createStore, useStore } from './store'

export interface ReplayFrame {
  t: number
  x: number
  z: number
  yaw: number
  anim: number
  layer: PoseLayer
}

const MAX_SECONDS = 9
const buffers: Record<FighterSide, ReplayFrame[]> = { self: [], opponent: [] }
let recClock = 0

export const recorder = {
  clear() {
    buffers.self = []
    buffers.opponent = []
    recClock = 0
  },
  tick(dt: number) {
    recClock += dt
  },
  push(side: FighterSide, f: Omit<ReplayFrame, 't'>) {
    const b = buffers[side]
    b.push({ ...f, t: recClock })
    while (b.length && recClock - b[0].t > MAX_SECONDS) b.shift()
  },
  /** Recorded frame for `side` at replay time `t` (seconds from the clip start). */
  frameAt(side: FighterSide, t: number): ReplayFrame | null {
    const b = buffers[side]
    if (!b.length) return null
    const target = b[0].t + t
    let lo = 0,
      hi = b.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (b[mid].t < target) lo = mid + 1
      else hi = mid
    }
    return b[lo]
  },
  get duration() {
    const b = buffers.self
    return b.length ? b[b.length - 1].t - b[0].t : 0
  },
}

/** Replay playback state (time in clip seconds, playback speed). */
export const replayStore = createStore({ active: false, t: 0, speed: 0.6 })
export const useReplay = () => useStore(replayStore)
