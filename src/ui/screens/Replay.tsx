import { nav } from '../../app/nav'
import { recorder, replayStore, useReplay } from '../../app/replay'
import { ArcadeButton } from '../kit'

/** Slow-motion cinematic replay of the round's final seconds. */
export function Replay() {
  const r = useReplay()
  // (leaving the screen stops playback: GameLoop ends the replay off-screen)
  const dur = Math.max(0.001, recorder.duration)
  const tc = (r.t % 60).toFixed(2).padStart(5, '0')
  return (
    <div className="replay">
      <div className="letterbox top" />
      <div className="letterbox bottom" />
      <div className="replay-tag">
        <span className="rec-dot" />
        REPLAY
        <small>{r.speed}x</small>
      </div>
      <div className="replay-tc">00:{tc}</div>
      <div className="replay-bar">
        <div style={{ width: `${(r.t / dur) * 100}%` }} />
      </div>
      <div className="replay-actions">
        <ArcadeButton
          size="sm"
          variant="ghost"
          onClick={() => {
            replayStore.set((s) => ({ ...s, active: false }))
            nav.back()
          }}
        >
          SKIP <kbd>Esc</kbd>
        </ArcadeButton>
      </div>
    </div>
  )
}

/** Starts the replay of the last ~6 seconds and opens the replay screen. */
export function startReplay() {
  const start = Math.max(0, recorder.duration - 6)
  if (recorder.duration < 0.5) return false
  replayStore.set({ active: true, t: start, speed: 0.6 })
  nav.go('replay')
  return true
}
