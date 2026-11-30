import { useEffect } from 'react'
import { findArena } from '../../app/catalog'
import { match, matchStore, useMatch } from '../../app/match'
import { nav } from '../../app/nav'
import { usePortraits } from '../../app/portraits'
import { useProfile } from '../../app/profile'

/** Pre-fight presentation with the countdown; hands over to the fight HUD. */
export function Versus() {
  const p = useProfile()
  const m = useMatch()
  const portraits = usePortraits()
  const arena = findArena(p.arenaId)

  useEffect(() => {
    const s = matchStore.get()
    match.setup(s.mode, s.challengeId, s.difficulty)
  }, [])
  useEffect(() => {
    if (m.phase === 'fight') nav.replace('fight')
  }, [m.phase])

  const c = m.countdown
  const label = c > 3 ? null : String(Math.max(1, Math.ceil(c)))
  return (
    <div className="versus">
      <div className="vs-side vs-left">
        <div className="vs-portrait">{portraits.player ? <img src={portraits.player} alt="" /> : <span>P1</span>}</div>
        <div className="vs-names">
          <span className="vs-player">{p.playerName}</span>
          <span className="vs-char">BRAWLER</span>
        </div>
      </div>
      <div className="vs-center">
        <div className="vs-mark">VS</div>
        <div className="vs-arena">
          <span>{arena.name}</span>
          <small>{arena.location}</small>
        </div>
        <div className="vs-count" key={label ?? 'ready'}>
          {label ?? 'GET READY'}
        </div>
      </div>
      <div className="vs-side vs-right">
        <div className="vs-portrait">{portraits.opponent ? <img src={portraits.opponent} alt="" /> : <span>CPU</span>}</div>
        <div className="vs-names">
          <span className="vs-player">CPU RIVAL</span>
          <span className="vs-char">
            BRAWLER · {'★'.repeat(m.difficulty)}
            {'☆'.repeat(3 - m.difficulty)}
          </span>
        </div>
      </div>
    </div>
  )
}
