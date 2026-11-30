import { useEffect, useState } from 'react'
import { ARENAS } from '../../app/catalog'
import { nav } from '../../app/nav'
import { preview } from '../../app/preview'
import { profile, useProfile } from '../../app/profile'
import { arrowNav, ArcadeButton, Coins, Plate, ScreenFrame, toast } from '../kit'

export function ArenaSelect() {
  const p = useProfile()
  const [id, setId] = useState(p.arenaId)
  const a = ARENAS.find((x) => x.id === id) ?? ARENAS[0]
  const unlocked = p.unlockedArenas.includes(a.id)

  // the live 3D scene previews the highlighted arena (only arenas that exist)
  useEffect(() => {
    preview.arena(ARENAS.find((x) => x.id === id)?.comingSoon ? null : id)
  }, [id])
  useEffect(() => () => preview.arena(null), [])

  return (
    <ScreenFrame title="SELECT ARENA" kicker="Step 2 / 3" onBack={() => nav.back()} right={<Coins amount={p.coins} />}>
      <div className="arena-layout">
        <div className="arena-list" onKeyDown={(e) => arrowNav(e)}>
          {ARENAS.map((x) => {
            const open = p.unlockedArenas.includes(x.id)
            return (
              <button key={x.id} className={`arena-item ${x.id === id ? 'on' : ''} ${open ? '' : 'locked'}`} onClick={() => setId(x.id)} onFocus={() => setId(x.id)}>
                <span className="arena-swatch" style={{ background: `linear-gradient(135deg, ${x.theme.accent}, ${x.theme.rim})` }} />
                <span className="arena-item-name">{x.name}</span>
                <span className="arena-item-loc">
                  {x.comingSoon ? 'COMING SOON' : open ? x.location : `LOCKED · ${x.price?.toLocaleString()} coins`}
                </span>
              </button>
            )
          })}
        </div>
        <Plate className="arena-detail">
          <span className="arena-kicker">{a.location}</span>
          <h1>{a.name}</h1>
          <p>{a.desc}</p>
          {a.comingSoon ? (
            <ArcadeButton size="lg" disabled>
              COMING SOON
            </ArcadeButton>
          ) : unlocked ? (
            <ArcadeButton
              variant="primary"
              size="lg"
              onClick={() => {
                profile.setArena(a.id)
                preview.arena(null)
                nav.go('versus')
              }}
            >
              SELECT ARENA
            </ArcadeButton>
          ) : (
            <ArcadeButton
              variant="gold"
              size="lg"
              onClick={() => (profile.buyArena(a.id, a.price ?? 0) ? toast(`${a.name} unlocked!`, 'good') : toast('Not enough coins', 'bad'))}
            >
              UNLOCK · {a.price?.toLocaleString()}
            </ArcadeButton>
          )}
        </Plate>
      </div>
    </ScreenFrame>
  )
}
