import { CHALLENGES } from '../../app/catalog'
import { match, useMatch } from '../../app/match'
import { nav } from '../../app/nav'
import { usePortraits } from '../../app/portraits'
import { useProfile } from '../../app/profile'
import { world } from '../../game/world'
import { ArcadeButton, toast } from '../kit'
import { startReplay } from './Replay'

/** Character-first results: big W/L stamp, winner & defeated plates, score. */
export function Victory() {
  const m = useMatch()
  const p = useProfile()
  const portraits = usePortraits()
  const won = m.winner === 'player'
  const draw = m.winner === 'draw'
  const ko = m.hp.player <= 0 || m.hp.opponent <= 0
  const ch = CHALLENGES.find((c) => c.id === m.challengeId)
  const rows: [string, number][] = [
    ['DAMAGE', m.stats.damage * 10],
    ['HITS', m.stats.hits * 25],
    ['BEST COMBO', m.stats.bestCombo * 100],
    ['COMBOS', m.stats.combos * 150],
    ...(won ? ([['HEALTH', m.hp.player * 20], ['TIME', Math.ceil(m.time) * 15]] as [string, number][]) : []),
  ]
  const total = rows.reduce((s, [, v]) => s + v, 0)
  const coins = won ? 100 + (m.challengeDone ? (ch?.reward ?? 0) : 0) : 0
  const winner = { name: won ? p.playerName : 'CPU RIVAL', img: won ? portraits.player : portraits.opponent }
  const loser = { name: won ? 'CPU RIVAL' : p.playerName, img: won ? portraits.opponent : portraits.player }

  return (
    <div className={`victory ${won ? 'is-win' : draw ? 'is-draw' : 'is-lose'}`}>
      <div className="v-stamp" aria-label={won ? 'You win' : draw ? 'Draw' : 'You lose'}>
        <span className="v-big">{won ? 'W' : draw ? 'D' : 'L'}</span>
        <span className="v-sub">{ko ? 'BY K.O.' : 'ON TIME'}</span>
      </div>
      <span className="sticker sticker-gg">{won ? 'GG EZ' : draw ? 'RUN IT BACK' : 'GG… REMATCH?'}</span>

      <div className="v-fighters">
        <figure className="v-card v-winner">
          <div className="v-img">{winner.img && <img src={winner.img} alt="" />}</div>
          <figcaption>
            <small>{draw ? 'FIGHTER' : 'WINNER'}</small>
            {winner.name}
          </figcaption>
        </figure>
        <figure className="v-card v-loser">
          <div className="v-img">{loser.img && <img src={loser.img} alt="" />}</div>
          <figcaption>
            <small>{draw ? 'FIGHTER' : 'DEFEATED'}</small>
            {loser.name}
          </figcaption>
        </figure>
      </div>

      <div className="v-score">
        {rows.map(([k, v], i) => (
          <div key={k} className="v-row" style={{ animationDelay: `${300 + i * 70}ms` }}>
            <span>{k}</span>
            <b>{v.toLocaleString()}</b>
          </div>
        ))}
        <div className="v-total">
          <span>SCORE</span>
          <b>{total.toLocaleString()}</b>
        </div>
        {coins > 0 && <div className="v-coins">+{coins} COINS</div>}
        {ch && <div className={`v-challenge ${m.challengeDone ? 'done' : ''}`}>{m.challengeDone ? `✔ ${ch.name}` : `✘ ${ch.name}`}</div>}
      </div>

      <div className="v-actions">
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
          title={won ? 'Revenge is for the defeated' : 'Run it back against a tougher CPU'}
          onClick={() => {
            match.revenge()
            nav.replace('versus')
          }}
        >
          REVENGE
        </ArcadeButton>
        <ArcadeButton onClick={() => startReplay() || toast('Nothing to replay yet', 'bad')}>▶ REPLAY</ArcadeButton>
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
