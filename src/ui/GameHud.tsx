import { useEffect, useState } from 'react'
import { ACTION_EVENT } from '../game/playerState'

const CONTROLS: [string, string][] = [
  ['W / S', 'Advance / retreat'],
  ['A / D', 'Sidestep'],
  ['Mouse drag', 'Camera'],
  ['Wheel', 'Zoom'],
  ['Right drag', 'Pan'],
  ['Space', 'Punch'],
  ['E', 'Kick'],
  ['Q', 'Uppercut'],
  ['Shift', 'Block'],
  ['R', 'Reset'],
]

/** Compact desktop control guide (hidden on touch-only devices via CSS). */
export function ControlsGuide() {
  const [open, setOpen] = useState(true)
  return (
    <div className="controls-guide" data-open={open}>
      <button className="guide-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open} tabIndex={-1}>
        {open ? 'Controls ▾' : 'Controls ▸'}
      </button>
      {open && (
        <dl>
          {CONTROLS.map(([k, v]) => (
            <div key={k}>
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** Big arcade-style flash of the last action ("JAB", "KICK", "BLOCK"…). */
export function ActionFlash() {
  const [flash, setFlash] = useState<{ label: string; id: number } | null>(null)
  useEffect(() => {
    let id = 0
    let timer = 0
    const on = (e: Event) => {
      setFlash({ label: (e as CustomEvent<string>).detail, id: ++id })
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setFlash(null), 700)
    }
    window.addEventListener(ACTION_EVENT, on)
    return () => {
      window.removeEventListener(ACTION_EVENT, on)
      window.clearTimeout(timer)
    }
  }, [])
  return flash ? (
    <div key={flash.id} className="action-flash" aria-live="polite">
      {flash.label}
    </div>
  ) : null
}
