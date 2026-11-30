import { useEffect, useState } from 'react'
import { MODE_INFO } from '../game/input/bindings'
import { useControlMode } from '../game/input/controlSettings'
import { STICK_DEAD_ZONE } from '../game/input/mouse'
import { ACTION_EVENT } from '../game/playerState'

/** Compact guide for the active control mode (hidden on touch-only devices via CSS). */
export function ControlsGuide() {
  const [open, setOpen] = useState(false)
  const mode = useControlMode()
  const info = MODE_INFO[mode]
  return (
    <div className="controls-guide" data-open={open}>
      <button className="guide-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open} tabIndex={-1}>
        {open ? '▾' : '▸'} Controls · {info.title}
      </button>
      {open && (
        <dl>
          {info.hints.map(([k, v]) => (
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

/** Mouse Only: shows the steering dead zone at the screen centre. */
export function MouseStickHint() {
  const mode = useControlMode()
  if (mode !== 'mouse') return null
  const size = `calc(min(100vw, 100dvh) * ${STICK_DEAD_ZONE})`
  return (
    <div className="mouse-stick" aria-hidden="true">
      <div className="mouse-stick-zone" style={{ width: size, height: size }} />
      <span>move cursor out of the ring to walk</span>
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
