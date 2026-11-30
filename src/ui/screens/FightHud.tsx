import { useEffect, useState } from 'react'
import { findArena } from '../../app/catalog'
import { match, useMatch } from '../../app/match'
import { nav } from '../../app/nav'
import { usePortraits } from '../../app/portraits'
import { useProfile } from '../../app/profile'
import type { ControllerEvent } from '../../game/fighter/FighterController'
import { COMBAT_EVENT } from '../../game/playerState'
import { world } from '../../game/world'
import { ActionFlash, ControlsGuide, MouseStickHint } from '../GameHud'
import { MenuList } from '../kit'
import { CombatSettingsPanel, ControlModeCards } from '../settingsPanels'

function HealthBar({ side, name, character, hp, max, portrait }: { side: 'p1' | 'p2'; name: string; character: string; hp: number; max: number; portrait: string | null }) {
  const pct = Math.max(0, (hp / max) * 100)
  return (
    <div className={`hb hb-${side} ${pct < 25 ? 'danger' : ''}`}>
      <div className="hb-portrait">{portrait ? <img src={portrait} alt="" /> : <span>{name[0]}</span>}</div>
      <div className="hb-main">
        <div className="hb-names">
          <span className="hb-name">{name}</span>
          <span className="hb-char">{character}</span>
        </div>
        <div className="hb-track">
          <div className="hb-ghost" style={{ width: `${pct}%` }} />
          <div className="hb-fill" style={{ width: `${pct}%` }} />
          <div className="hb-ticks" />
        </div>
      </div>
    </div>
  )
}

/** Combo counter + combo name + damage, from the player's combat events. */
function ComboCounter() {
  const [s, set] = useState<{ hits: number; dmg: number; name: string | null; ok: boolean | null; id: number }>({ hits: 0, dmg: 0, name: null, ok: null, id: 0 })
  useEffect(() => {
    let timer = 0
    const on = (ev: Event) => {
      const e = (ev as CustomEvent<ControllerEvent>).detail
      const bump = () => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => set((p) => ({ ...p, hits: 0, dmg: 0, name: null, ok: null })), 1500)
      }
      if (e.type === 'hit') {
        set((p) => ({ ...p, hits: e.chainHits, dmg: e.chainDamage, id: p.id + 1 }))
        bump()
      } else if (e.type === 'combo') {
        set((p) => ({ ...p, name: e.combo.name, ok: e.success, id: p.id + 1 }))
        bump()
      }
    }
    window.addEventListener(COMBAT_EVENT, on)
    return () => {
      window.removeEventListener(COMBAT_EVENT, on)
      window.clearTimeout(timer)
    }
  }, [])
  if (s.hits < 2 && !s.name) return null
  return (
    <div className="combo-counter" key={s.id}>
      {s.hits >= 2 && (
        <div className="cc-hits">
          <b>{s.hits}</b>
          <span>HIT COMBO</span>
        </div>
      )}
      {s.name && <div className={`cc-name ${s.ok ? 'ok' : 'miss'}`}>{s.name}{s.ok ? '!' : ' — MISSED'}</div>}
      {s.hits >= 2 && <div className="cc-dmg">{s.dmg} DMG</div>}
    </div>
  )
}

/** Floating damage numbers next to the health bar that took the hit. */
function DamagePops() {
  const { lastHit } = useMatch()
  const [pops, setPops] = useState<{ id: number; side: string; text: string; blocked: boolean }[]>([])
  useEffect(() => {
    if (!lastHit) return
    const pop = { id: lastHit.id, side: lastHit.side, text: `-${lastHit.amount}`, blocked: lastHit.blocked }
    setPops((p) => [...p.slice(-5), pop])
    const t = window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== pop.id)), 900)
    return () => window.clearTimeout(t)
  }, [lastHit])
  return (
    <>
      {pops.map((p) => (
        <div key={p.id} className={`dmg-pop dmg-${p.side} ${p.blocked ? 'blocked' : ''}`}>
          {p.blocked ? 'BLOCK ' : ''}
          {p.text}
        </div>
      ))}
    </>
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
                label: 'QUIT TO MAIN MENU',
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

/** In-fight HUD: health bars, portraits, timer, combos, damage, K.O. */
export function FightHud() {
  const m = useMatch()
  const p = useProfile()
  const portraits = usePortraits()
  const arena = findArena(p.arenaId)
  const [banner, setBanner] = useState<string | null>('FIGHT!')

  useEffect(() => {
    const t = window.setTimeout(() => setBanner(null), 1100)
    return () => window.clearTimeout(t)
  }, [])
  useEffect(() => {
    if (m.phase === 'ko') setBanner('K.O.')
    if (m.phase === 'timeup') setBanner('TIME!')
    if (m.phase === 'over') nav.replace('victory')
  }, [m.phase])

  return (
    <div className={`fight-hud ${m.phase === 'ko' ? 'ko-flash' : ''}`}>
      <div className="hud-top">
        <HealthBar side="p1" name={p.playerName} character="BRAWLER" hp={m.hp.player} max={m.maxHp} portrait={portraits.player} />
        <div className="hud-timer">
          <span className={m.time < 10 ? 'low' : ''}>{Math.ceil(m.time)}</span>
          <small>{arena.name}</small>
        </div>
        <HealthBar side="p2" name={`CPU LV${m.difficulty}`} character="BRAWLER · RIVAL" hp={m.hp.opponent} max={m.maxHp} portrait={portraits.opponent} />
      </div>

      <ComboCounter />
      <DamagePops />
      <ActionFlash />

      {banner && (
        <div key={banner} className={`fight-banner ${banner === 'K.O.' ? 'ko' : ''}`}>
          {banner}
        </div>
      )}

      {m.phase === 'fight' && (
        <button className="pause-btn" onClick={() => match.pause(true)} aria-label="Pause">
          II <kbd>Esc</kbd>
        </button>
      )}
      {m.phase === 'fight' && !m.paused && (
        <>
          <ControlsGuide />
          <MouseStickHint />
        </>
      )}
      {m.paused && <PauseMenu />}
    </div>
  )
}
