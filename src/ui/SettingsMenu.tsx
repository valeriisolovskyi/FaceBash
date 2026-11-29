import { useEffect, useState } from 'react'
import { CONTROL_MODES, MODE_INFO } from '../game/input/bindings'
import { controlSettings, useControlMode } from '../game/input/controlSettings'

/** Settings dialog. Controls section: pick Mouse Only / Keyboard Only / Hybrid. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const mode = useControlMode()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <button className="settings-toggle" onClick={() => setOpen(true)} aria-haspopup="dialog">
        ⚙ Settings
      </button>
      {open && (
        <div className="settings" role="dialog" aria-label="Settings" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="settings-card">
            <header>
              <h2>Settings</h2>
              <button className="icon" onClick={() => setOpen(false)} aria-label="Close settings">
                ✕
              </button>
            </header>
            <section>
              <h3>Controls</h3>
              <p className="hint">Choose how you fight. Changes apply immediately and are remembered on this device.</p>
              <div className="mode-cards" role="radiogroup" aria-label="Control mode">
                {CONTROL_MODES.map((m) => {
                  const info = MODE_INFO[m]
                  return (
                    <button
                      key={m}
                      role="radio"
                      aria-checked={mode === m}
                      className={`mode-card ${mode === m ? 'selected' : ''}`}
                      onClick={() => controlSettings.set(m)}
                    >
                      <span className="mode-icon">{info.icon}</span>
                      <span className="mode-title">{info.title}</span>
                      <span className="mode-desc">{info.description}</span>
                      <ul>
                        {info.hints.slice(0, 5).map(([k, v]) => (
                          <li key={k}>
                            <kbd>{k}</kbd> {v}
                          </li>
                        ))}
                      </ul>
                      {mode === m && <span className="mode-badge">Active</span>}
                    </button>
                  )
                })}
                <div className="mode-card disabled" aria-disabled="true">
                  <span className="mode-icon">📱</span>
                  <span className="mode-title">Touch</span>
                  <span className="mode-desc">On-screen stick and buttons for phones. Coming soon.</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  )
}
