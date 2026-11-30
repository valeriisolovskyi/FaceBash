import { FIGHTERS, findArena } from '../app/catalog'
import { matchStore } from '../app/match'
import { useNav, type Screen } from '../app/nav'
import { usePreview } from '../app/preview'
import { useProfile } from '../app/profile'
import { useSelect } from '../app/store'

/** Giant type painted BEHIND the 3D fighter (character-first framing). */
const WORDS: Partial<Record<Screen, string>> = {
  main: 'FACEBASH',
  customize: 'FRESH FIT',
  faceScan: 'YOUR FACE',
  shop: 'DRIP SHOP',
  settings: 'SETUP',
  challenges: 'PROVE IT',
  privateFight: '1V1 ME',
  replay: 'REPLAY',
}

/**
 * Layer under the transparent WebGL canvas: dark metal, halftone, speed
 * stripes and huge outlined lettering. The fighter renders in front of it.
 */
export function Backdrop() {
  const { screen } = useNav()
  const p = useProfile()
  const { arenaId } = usePreview()
  const winner = useSelect(matchStore, (s) => s.winner)
  const arena = findArena(arenaId ?? p.arenaId)
  let word = WORDS[screen] ?? ''
  if (screen === 'fighterSelect') word = FIGHTERS[0].name
  if (screen === 'arenaSelect') word = arena.name
  if (screen === 'versus') word = 'VS'
  if (screen === 'victory') word = winner === 'player' ? 'WINNER' : winner === 'draw' ? 'DRAW' : 'DEFEAT'
  const inArena = screen === 'fight' || screen === 'versus' || screen === 'arenaSelect' || screen === 'replay'
  return (
    <div
      className={`backdrop bd-${screen}`}
      style={{ ['--arena-a' as string]: arena.theme.accent, ['--arena-b' as string]: arena.theme.rim }}
      data-arena={inArena}
      aria-hidden="true"
    >
      <div className="bd-metal" />
      <div className="bd-glow" />
      <div className="bd-halftone" />
      <div className="bd-stripes" />
      {word && (
        <div className="bd-word" key={word}>
          <span>{word}</span>
          <span className="bd-word-echo">{word}</span>
        </div>
      )}
    </div>
  )
}
