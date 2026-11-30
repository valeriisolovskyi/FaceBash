import { CHALLENGES } from '../../app/catalog'
import { match } from '../../app/match'
import { nav } from '../../app/nav'
import { useProfile } from '../../app/profile'
import { arrowNav, ArcadeButton, Coins, ScreenFrame } from '../kit'

export function Challenges() {
  const p = useProfile()
  return (
    <ScreenFrame title="CHALLENGES" kicker={`${p.challengesDone.length} / ${CHALLENGES.length} complete`} onBack={() => nav.back()} right={<Coins amount={p.coins} />}>
      <div className="challenge-list" onKeyDown={(e) => arrowNav(e)}>
        {CHALLENGES.map((c, i) => {
          const done = p.challengesDone.includes(c.id)
          return (
            <div key={c.id} className={`challenge plate ${done ? 'done' : ''}`} style={{ animationDelay: `${i * 50}ms` }}>
              <span className="challenge-no">{String(i + 1).padStart(2, '0')}</span>
              <div className="challenge-text">
                <h3>{c.name}</h3>
                <p>{c.desc}</p>
              </div>
              <span className="challenge-reward">{done ? 'COMPLETE' : `+${c.reward}`}</span>
              <ArcadeButton
                variant={done ? 'ghost' : 'primary'}
                autoFocus={i === 0}
                onClick={() => {
                  match.configure('challenge', c.id)
                  nav.go('fighterSelect')
                }}
              >
                {done ? 'REPLAY' : 'START'}
              </ArcadeButton>
            </div>
          )
        })}
      </div>
    </ScreenFrame>
  )
}
