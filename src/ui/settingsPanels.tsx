/** Reusable settings panels (Settings screen + in-fight pause menu). */
import { CONTROL_MODES, MODE_INFO } from '../game/input/bindings'
import { controlSettings, useControlMode } from '../game/input/controlSettings'
import { combatSettings, SPEED_MAX, SPEED_MIN, useCombatSettings, type CombatSettings } from '../game/settings/combatSettings'
import { arrowNav, ArcadeButton, ArcadeSlider } from './kit'

export function ControlModeCards() {
  const mode = useControlMode()
  return (
    <div className="mode-cards" role="radiogroup" aria-label="Control mode" onKeyDown={(e) => arrowNav(e, 'horizontal')}>
      {CONTROL_MODES.map((m) => {
        const info = MODE_INFO[m]
        return (
          <button key={m} role="radio" aria-checked={mode === m} className={`mode-card ${mode === m ? 'on' : ''}`} onClick={() => controlSettings.set(m)}>
            <span className="mode-icon">{info.icon}</span>
            <span className="mode-title">{info.title}</span>
            <span className="mode-desc">{info.description}</span>
            <ul>
              {info.hints.slice(0, 6).map(([k, v]) => (
                <li key={k}>
                  <kbd>{k}</kbd> {v}
                </li>
              ))}
            </ul>
            {mode === m && <span className="mode-badge">ACTIVE</span>}
          </button>
        )
      })}
      <div className="mode-card disabled" aria-disabled="true">
        <span className="mode-icon">📱</span>
        <span className="mode-title">Touch</span>
        <span className="mode-desc">On-screen stick and buttons for phones. Coming soon.</span>
      </div>
    </div>
  )
}

const SLIDERS: [keyof CombatSettings, string, string][] = [
  ['gameSpeed', 'Global Game Speed', 'Everything: movement, attacks, animation'],
  ['movementSpeed', 'Movement Speed', 'Walking and sidestepping'],
  ['attackSpeed', 'Attack Speed', 'Startup and active phases'],
  ['recoverySpeed', 'Recovery Speed', 'Recovery and cooldown after attacks'],
  ['comboWindow', 'Combo Window', 'Time allowed between combo inputs'],
  ['animationSpeed', 'Animation Speed', 'Idle and breathing motion'],
]

export function CombatSettingsPanel() {
  const s = useCombatSettings()
  return (
    <div className="combat-settings">
      <div className="slider-grid">
        {SLIDERS.map(([key, label, desc]) => (
          <ArcadeSlider
            key={key}
            label={label}
            desc={desc}
            value={s[key]}
            min={SPEED_MIN}
            max={SPEED_MAX}
            step={0.05}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(v) => combatSettings.set({ [key]: v })}
          />
        ))}
      </div>
      <ArcadeButton variant="ghost" onClick={() => combatSettings.reset()}>
        RESET DEFAULTS
      </ArcadeButton>
    </div>
  )
}
