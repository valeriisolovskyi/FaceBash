import { useState } from 'react'
import { nav } from '../../app/nav'
import { profile, useProfile } from '../../app/profile'
import { Plate, ScreenFrame, Tabs } from '../kit'
import { CombatSettingsPanel, ControlModeCards } from '../settingsPanels'

type Tab = 'controls' | 'combat' | 'profile'

export function SettingsScreen() {
  const [tab, setTab] = useState<Tab>('controls')
  const p = useProfile()
  return (
    <ScreenFrame title="SETTINGS" kicker="Saved on this device" onBack={() => nav.back()}>
      <div className="settings-layout">
        <Tabs
          items={[
            { id: 'controls', label: 'CONTROLS' },
            { id: 'combat', label: 'COMBAT' },
            { id: 'profile', label: 'PROFILE' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'controls' && (
          <Plate title="CONTROL MODE">
            <p className="plate-note">Pick how you fight. Changes apply instantly.</p>
            <ControlModeCards />
          </Plate>
        )}
        {tab === 'combat' && (
          <Plate title="COMBAT SPEED">
            <p className="plate-note">Multipliers from 0.5x to 2.0x — they apply even mid-combo.</p>
            <CombatSettingsPanel />
          </Plate>
        )}
        {tab === 'profile' && (
          <Plate title="PROFILE">
            <label className="name-field">
              <span>FIGHTER NAME</span>
              <input defaultValue={p.playerName} maxLength={16} onBlur={(e) => profile.setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            </label>
            <div className="profile-stats">
              <div>
                <b>{p.stats.fights}</b>FIGHTS
              </div>
              <div>
                <b>{p.stats.wins}</b>WINS
              </div>
              <div>
                <b>{p.stats.bestCombo}</b>BEST COMBO
              </div>
              <div>
                <b>{p.stats.totalDamage}</b>DAMAGE
              </div>
            </div>
          </Plate>
        )}
      </div>
    </ScreenFrame>
  )
}
