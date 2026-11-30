import { useEffect, useState, type ReactNode } from 'react'
import { match, useMatch } from '../../app/match'
import { nav } from '../../app/nav'
import { usePortraits } from '../../app/portraits'
import { useProfile } from '../../app/profile'
import type { ControllerEvent } from '../../game/fighter/FighterController'
import { COMBAT_EVENT } from '../../game/playerState'
import { world } from '../../game/world'
import { MouseStickHint } from '../GameHud'
import { MenuList } from '../kit'
import { CombatSettingsPanel, ControlModeCards } from '../settingsPanels'

/** One fighter's block: portrait, nameplate, health bar and a stat line. */
function FighterPlate({
  side,
  name,
  hp,
  max,
  portrait,
  sub,
}: {
  side: 'p1' | 'p2'
  name: string
  hp: number
  max: number
  portrait: string | null
  sub: ReactNode
}) {
  const pct = Math.max(0, (hp / max) * 100)
  return (
    <div className={`hud-side hb hb-${side} ${pct < 25 ? 'danger' : ''}`}>
      <div className="hud-portrait">{portrait ? <img src={portrait} alt="" /> : <span>{side.toUpperCase()}</span>}</div>
      <div className="hud-col">
        <div className="hud-nameplate">
          <span className="hud-tag">{side.toUpperCase()}</span>
          <span className="hb-name">{name}</span>
        </div>
        <div className="hb-track">
          <div className="hb-ghost" style={{ width: `${pct}%` }} />
          <div className="hb-fill" style={{ width: `${pct}%` }} />
          <i className="hb-ticks" />
        </div>
        <div className="hud-sub">{sub}</div>
      </div>
    </div>
  )
}

/** Small combo tag under the player's bar (appears only on 2+ hit chains). */
function ComboTag() {
  const [s, set] = useState<{ hits: number; name: string | null; id: number }>({ hits: 0, name: null, id: 0 })
  useEffect(() => {
    let timer = 0
    const on = (ev: Event) => {
      const e = (ev as CustomEvent<ControllerEvent>).detail
      if (e.type !== 'hit' && !(e.type === 'combo' && e.success)) return
      set((p) => ({ hits: e.type === 'hit' ? e.chainHits : p.hits, name: e.type === 'combo' ? e.combo.name : p.name, id: p.id + 1 }))
      window.clearTimeout(timer)
      timer = window.setTimeout(() => set((p) => ({ ...p, hits: 0, name: null })), 1400)
    }
    window.addEventListener(COMBAT_EVENT, on)
    return () => {
      window.removeEventListener(COMBAT_EVENT, on)
      window.clearTimeout(timer)
    }
  }, [])
  if (s.hits < 2) return null
  return (
    <div className="combo-tag" key={s.id}>
      <b>{s.hits}</b> HITS{s.name && <span>{s.name}</span>}
    </div>
  )
}

function PauseMenu() {
  const [panel, setPanel] = useState<'menu' | 'controls' | 'combat'>('menu')
  return (
    <div className="pause" role="dialog" aria-label="Paused">
      <div className="pause-card plate">
        <h2 className="pause-title">PAUSED</h2>
        {panel === 'menu' ? (
          <MenuList
            items={[
              { id: 'resume', label: 'RESUME', onSelect: () => match.pause(false) },
              { id: 'controls', label: 'CONTROLS', onSelect: () => setPanel('controls') },
              { id: 'combat', label: 'COMBAT SPEED', onSelect: () => setPanel('combat') },
              {
                id: 'restart',
                label: 'RESTART ROUND',
                onSelect: () => {
                  match.rematch()
                  nav.replace('versus')
                },
              },
              {
                id: 'quit',
                label: 'QUIT TO MENU',
                onSelect: () => {
                  match.stop()
                  world.resetRound()
                  nav.reset('main')
                },
              },
            ]}
          />
        ) : (
          <>
            {panel === 'controls' ? <ControlModeCards /> : <CombatSettingsPanel />}
            <button className="back-btn" onClick={() => setPanel('menu')}>
              ◀ BACK
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/** Minimal combat HUD: names, health bars, timer (+ round banners). */
export function FightHud() {
  const m = useMatch()
  const p = useProfile()
  const portraits = usePortraits()
  // live score (same weights as the results screen's breakdown)
  const score = m.stats.damage * 10 + m.stats.hits * 25 + m.stats.bestCombo * 100 + m.stats.combos * 150
  const [banner, setBanner] = useState<string | null>('FIGHT!')
  const [hint, setHint] = useState(true)

  useEffect(() => {
    const t = window.setTimeout(() => setBanner(null), 1100)
    const h = window.setTimeout(() => setHint(false), 4000)
    return () => {
      window.clearTimeout(t)
      window.clearTimeout(h)
    }
  }, [])
  useEffect(() => {
    if (m.phase === 'ko') setBanner('K.O.')
    if (m.phase === 'timeup') setBanner('TIME!')
    if (m.phase === 'over') nav.replace('victory')
  }, [m.phase])

  return (
    <div className={`fight-hud ${m.phase === 'ko' ? 'ko-hit' : ''}`}>
      <div className="hud-top">
        <FighterPlate
          side="p1"
          name={p.playerName}
          hp={m.hp.player}
          max={m.maxHp}
          portrait={portraits.player}
          sub={
            <>
              SCORE <b>{score.toLocaleString()}</b>
            </>
          }
        />
        <div className="hud-center">
          <span className="hud-logo" aria-label="FaceBash">
            FACE<b>BASH</b>
          </span>
          <div className={`hud-timer ${m.time < 10 ? 'low' : ''}`}>{Math.ceil(m.time)}</div>
          <span className="hud-round">ROUND {Math.max(1, m.round)}</span>
        </div>
        <FighterPlate
          side="p2"
          name="CPU RIVAL"
          hp={m.hp.opponent}
          max={m.maxHp}
          portrait={portraits.opponent}
          sub={
            <>
              LV <b>{'★'.repeat(m.difficulty) + '☆'.repeat(3 - m.difficulty)}</b>
            </>
          }
        />
      </div>
      <ComboTag />

      {banner && (
        <div key={banner} className={`fight-banner ${banner === 'K.O.' ? 'ko' : ''}`}>
          {banner === 'K.O.' && <span className="ko-lines" aria-hidden="true" />}
          <span className="fight-banner-text">{banner}</span>
        </div>
      )}

      {m.phase === 'fight' && (
        <button className="pause-btn" onClick={() => match.pause(true)} aria-label="Pause">
          ❚❚
        </button>
      )}
      {m.phase === 'fight' && hint && <div className="pause-hint">ESC · PAUSE</div>}
      {m.phase === 'fight' && !m.paused && <MouseStickHint />}
      {m.paused && <PauseMenu />}
    </div>
  )
}
