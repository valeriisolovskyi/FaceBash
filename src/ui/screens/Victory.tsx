import { CHALLENGES } from '../../app/catalog'
import { match, useMatch } from '../../app/match'
import { nav } from '../../app/nav'
import { usePortraits } from '../../app/portraits'
import { useProfile } from '../../app/profile'
import { world } from '../../game/world'
import { ArcadeButton, Plate, toast } from '../kit'

export function Victory() {
  const m = useMatch()
  const p = useProfile()
  const portraits = usePortraits()
  const won = m.winner === 'player'
  const draw = m.winner === 'draw'
  const ko = m.hp.player <= 0 || m.hp.opponent <= 0
  const ch = CHALLENGES.find((c) => c.id === m.challengeId)
  const rows: [string, number][] = [
    ['Damage dealt', m.stats.damage * 10],
    ['Hits landed', m.stats.hits * 25],
    ['Best combo', m.stats.bestCombo * 100],
    ['Combos', m.stats.combos * 150],
    ...(won ? ([['Health bonus', m.hp.player * 20], ['Time bonus', Math.ceil(m.time) * 15]] as [string, number][]) : []),
  ]
  const total = rows.reduce((s, [, v]) => s + v, 0)
  const coins = won ? 100 + (m.challengeDone ? (ch?.reward ?? 0) : 0) : 0

  const winner = { name: won ? p.playerName : 'CPU RIVAL', img: won ? portraits.player : portraits.opponent }
  const loser = { name: won ? 'CPU RIVAL' : p.playerName, img: won ? portraits.opponent : portraits.player }

  return (
    <div className="victory">
      <div className="victory-title">
        <span className="victory-how">{ko ? 'K.O.' : 'TIME'}</span>
        <h1 className={won ? 'win' : draw ? 'draw' : 'lose'}>{won ? 'YOU WIN' : draw ? 'DRAW' : 'YOU LOSE'}</h1>
      </div>

      <div className="victory-cards">
        <div className="vc vc-winner">
          <div className="vc-img">{winner.img ? <img src={winner.img} alt="" /> : null}</div>
          <span className="vc-tag">{draw ? 'FIGHTER' : 'WINNER'}</span>
          <span className="vc-name">{winner.name}</span>
        </div>
        <div className="vc vc-loser">
          <div className="vc-img">{loser.img ? <img src={loser.img} alt="" /> : null}</div>
          <span className="vc-tag">{draw ? 'FIGHTER' : 'DEFEATED'}</span>
          <span className="vc-name">{loser.name}</span>
        </div>
      </div>

      <Plate className="score-card" title="FINAL SCORE">
        {rows.map(([k, v]) => (
          <div key={k} className="score-row">
            <span>{k}</span>
            <b>{v.toLocaleString()}</b>
          </div>
        ))}
        <div className="score-total">
          <span>TOTAL</span>
          <b>{total.toLocaleString()}</b>
        </div>
        {coins > 0 && <div className="score-coins">+{coins} COINS</div>}
        {ch && <div className={`score-challenge ${m.challengeDone ? 'done' : ''}`}>{m.challengeDone ? `CHALLENGE COMPLETE: ${ch.name}` : `CHALLENGE FAILED: ${ch.name}`}</div>}
      </Plate>

      <div className="victory-actions">
        <ArcadeButton
          variant="primary"
          autoFocus
          onClick={() => {
            match.rematch()
            nav.replace('versus')
          }}
        >
          REMATCH
        </ArcadeButton>
        <ArcadeButton
          variant="gold"
          disabled={won}
          title={won ? 'Revenge is for the defeated' : 'Rematch against a tougher CPU'}
          onClick={() => {
            match.revenge()
            nav.replace('versus')
          }}
        >
          REVENGE
        </ArcadeButton>
        <ArcadeButton onClick={() => toast('Replay saved. Playback arrives with the replay system.', 'info')}>REPLAY</ArcadeButton>
        <ArcadeButton
          variant="ghost"
          onClick={() => {
            match.stop()
            world.resetRound()
            nav.reset('main')
          }}
        >
          MAIN MENU
        </ArcadeButton>
      </div>
    </div>
  )
}
