import { CHALLENGES } from '../../app/catalog'
import { match } from '../../app/match'
import { nav } from '../../app/nav'
import { preview } from '../../app/preview'
import { useProfile } from '../../app/profile'
import { Coins, MenuList } from '../kit'
import { Logo } from '../Logo'

export function MainMenu() {
  const p = useProfile()
  const done = p.challengesDone.length
  return (
    <div className="main-menu">
      <div className="main-left">
        <Logo size="lg" />
        <p className="main-tag">BRING YOUR FACE. LEAVE WITH A BRUISE.</p>
        <MenuList
          items={[
            {
              id: 'quick',
              label: 'QUICK FIGHT',
              sub: 'Straight into the ring vs the CPU rival',
              onSelect: () => {
                match.configure('quick')
                nav.go('fighterSelect')
              },
            },
            { id: 'private', label: 'PRIVATE FIGHT', sub: 'Create or join a room with a friend', onSelect: () => nav.go('privateFight') },
            { id: 'challenges', label: 'CHALLENGES', sub: 'Skill trials for coins', tag: `${done}/${CHALLENGES.length}`, onSelect: () => nav.go('challenges') },
            {
              id: 'fighter',
              label: 'MY FIGHTER',
              sub: 'Scan your face · gear up',
              onSelect: () => {
                preview.focus('self')
                nav.go('customize')
              },
            },
            { id: 'shop', label: 'SHOP', sub: 'Costumes, arenas, effects', onSelect: () => nav.go('shop') },
            { id: 'settings', label: 'SETTINGS', sub: 'Controls & combat speed', onSelect: () => nav.go('settings') },
          ]}
        />
      </div>
      <span className="sticker main-sticker" aria-hidden="true">
        YOUR FACE. YOUR FIGHT.
      </span>
      <footer className="main-footer">
        <div className="player-chip">
          <span className="player-chip-name">{p.playerName}</span>
          <span className="player-chip-rec">
            {p.stats.wins}W · {p.stats.fights - p.stats.wins}L · BEST COMBO {p.stats.bestCombo}
          </span>
        </div>
        <Coins amount={p.coins} />
        <span className="main-hint">
          <kbd>↑</kbd>
          <kbd>↓</kbd> SELECT · <kbd>Enter</kbd> CONFIRM · <kbd>Esc</kbd> BACK
        </span>
      </footer>
    </div>
  )
}
