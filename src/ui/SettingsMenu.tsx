import { useEffect, useState } from 'react'
import { CONTROL_MODES, MODE_INFO } from '../game/input/bindings'
import { controlSettings, useControlMode } from '../game/input/controlSettings'
import {
  combatSettings,
  SPEED_MAX,
  SPEED_MIN,
  useCombatSettings,
  type CombatSettings,
} from '../game/settings/combatSettings'

const SLIDERS: [keyof CombatSettings, string, string][] = [
  ['gameSpeed', 'Game Speed', 'Everything: movement, attacks, animation'],
  ['movementSpeed', 'Movement Speed', 'Walking and sidestepping'],
  ['attackSpeed', 'Attack Speed', 'Startup and active phases'],
  ['recoverySpeed', 'Recovery Speed', 'Recovery and cooldown after attacks'],
  ['animationSpeed', 'Animation Speed', 'Idle and breathing motion'],
  ['comboWindow', 'Combo Window', 'Time allowed between combo inputs'],
]

function CombatSettingsSection() {
  const s = useCombatSettings()
  return (
    <section>
      <h3>Combat</h3>
      <p className="hint">Multipliers from {SPEED_MIN.toFixed(1)}x to {SPEED_MAX.toFixed(1)}x. Changes apply instantly, even mid-combo.</p>
      <div className="speed-sliders">
        {SLIDERS.map(([key, label, desc]) => (
          <label key={key} className="speed-slider">
            <span className="speed-head">
              <span>{label}</span>
              <output>{s[key].toFixed(2)}x</output>
            </span>
            <input
              type="range"
              min={SPEED_MIN}
              max={SPEED_MAX}
              step={0.05}
              value={s[key]}
              onChange={(e) => combatSettings.set({ [key]: +e.target.value })}
              aria-label={label}
            />
            <span className="speed-desc">{desc}</span>
          </label>
        ))}
      </div>
      <button className="reset-defaults" onClick={() => combatSettings.reset()}>
        Reset to defaults
      </button>
    </section>
  )
}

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
            <CombatSettingsSection />
          </div>
        </div>
      )}
    </>
  )
}
