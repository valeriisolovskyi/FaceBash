import { useEffect, useRef, useState } from 'react'
import type { ControllerEvent } from '../game/fighter/FighterController'
import { COMBAT_EVENT } from '../game/playerState'
import { trainingDummy } from '../game/combat/target'

interface HudState {
  hits: number
  damage: number
  combo: string | null
  success: boolean | null
  lastDamage: number | null
  id: number
}

const IDLE_MS = 1600

/** Combo name, hit counter, damage dealt and combo success indicator. */
export function ComboHud() {
  const [s, setS] = useState<HudState>({ hits: 0, damage: 0, combo: null, success: null, lastDamage: null, id: 0 })
  const [total, setTotal] = useState(0)
  const timer = useRef(0)

  useEffect(() => {
    const on = (ev: Event) => {
      const e = (ev as CustomEvent<ControllerEvent>).detail
      const bump = () => {
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(
          () => setS((p) => ({ ...p, hits: 0, damage: 0, combo: null, success: null, lastDamage: null })),
          IDLE_MS,
        )
      }
      if (e.type === 'hit') {
        setS((p) => ({ ...p, hits: e.chainHits, damage: e.chainDamage, lastDamage: e.damage, id: p.id + 1 }))
        setTotal(trainingDummy.stats.damage)
        bump()
      } else if (e.type === 'combo') {
        setS((p) => ({ ...p, combo: e.combo.name, success: e.success, id: p.id + 1 }))
        bump()
      } else if (e.type === 'attack' && e.chainLength <= 1 && !e.combo) {
        setS((p) => ({ ...p, combo: null, success: null }))
      } else if (e.type === 'reset') {
        setS((p) => ({ ...p, hits: 0, damage: 0, combo: null, success: null, lastDamage: null }))
      }
    }
    window.addEventListener(COMBAT_EVENT, on)
    return () => {
      window.removeEventListener(COMBAT_EVENT, on)
      window.clearTimeout(timer.current)
    }
  }, [])

  return (
    <div className="combo-hud" aria-live="polite">
      {s.hits > 0 && (
        <div className="combo-count" key={`c${s.id}`}>
          <span className="combo-hits">{s.hits}</span>
          <span className="combo-label">{s.hits === 1 ? 'HIT' : 'HITS'}</span>
        </div>
      )}
      {s.combo && (
        <div className={`combo-name ${s.success ? 'ok' : s.success === false ? 'miss' : ''}`} key={`n${s.id}`}>
          {s.combo}
          {s.success === true && <span className="combo-badge">COMBO!</span>}
          {s.success === false && <span className="combo-badge miss">MISSED</span>}
        </div>
      )}
      {s.hits > 0 && (
        <div className="combo-damage">
          {s.damage} dmg{s.lastDamage !== null && <span className="combo-last"> (+{s.lastDamage})</span>}
        </div>
      )}
      <div className="combo-total">Dummy damage: {total}</div>
    </div>
  )
}
