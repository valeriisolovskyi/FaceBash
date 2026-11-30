import { useState, useSyncExternalStore } from 'react'
import { FIGHTERS } from '../../app/catalog'
import { nav } from '../../app/nav'
import { usePortraits } from '../../app/portraits'
import { preview } from '../../app/preview'
import { faceStore } from '../../face/faceStore'
import { arrowNav, ArcadeButton, Plate, ScreenFrame, StatBar } from '../kit'

export function FighterSelect() {
  const [i, setI] = useState(0)
  const f = FIGHTERS[i]
  const portraits = usePortraits()
  useSyncExternalStore(faceStore.subscribe, faceStore.version)
  const scanned = faceStore.isApplied()
  const step = (d: number) => setI((v) => (v + d + FIGHTERS.length) % FIGHTERS.length)

  return (
    <ScreenFrame title="SELECT FIGHTER" kicker="Step 1 / 3" onBack={() => nav.back()}>
      <div className="select-layout">
        <Plate className={`fighter-info ${f.locked ? 'locked' : ''}`}>
          <span className="fighter-archetype">{f.archetype}</span>
          <h1 className="fighter-name">{f.name}</h1>
          <p className="fighter-bio">{f.bio}</p>
          {f.stats ? (
            <div className="fighter-stats">
              <StatBar label="POWER" value={f.stats.power} />
              <StatBar label="SPEED" value={f.stats.speed} />
              <StatBar label="DEFENSE" value={f.stats.defense} />
            </div>
          ) : (
            <div className="locked-banner">LOCKED</div>
          )}
          {!f.locked && (
            <p className={`face-status ${scanned ? 'on' : ''}`}>{scanned ? '● YOUR SCANNED FACE IS ACTIVE' : '○ DEFAULT FACE — scan yours in My Fighter'}</p>
          )}
          <div className="btn-row">
            <ArcadeButton variant="primary" size="lg" disabled={f.locked} onClick={() => nav.go('arenaSelect')} autoFocus>
              SELECT FIGHTER
            </ArcadeButton>
            {!f.locked && (
              <ArcadeButton
                onClick={() => {
                  preview.focus('self')
                  nav.go('customize')
                }}
              >
                CUSTOMIZE
              </ArcadeButton>
            )}
          </div>
        </Plate>

        <div className="roster">
          <button className="roster-arrow" onClick={() => step(-1)} aria-label="Previous fighter">
            ◀
          </button>
          <div className="roster-cards" onKeyDown={(e) => arrowNav(e, 'horizontal')}>
            {FIGHTERS.map((x, k) => (
              <button
                key={x.id}
                className={`roster-card ${k === i ? 'on' : ''} ${x.locked ? 'locked' : ''}`}
                onClick={() => setI(k)}
                onFocus={() => setI(k)}
                aria-label={x.locked ? 'Locked fighter' : x.name}
              >
                {x.locked ? <span className="roster-lock">?</span> : portraits.player ? <img src={portraits.player} alt="" /> : <span className="roster-glyph">B</span>}
                <span className="roster-name">{x.name}</span>
              </button>
            ))}
          </div>
          <button className="roster-arrow" onClick={() => step(1)} aria-label="Next fighter">
            ▶
          </button>
        </div>
      </div>
    </ScreenFrame>
  )
}
