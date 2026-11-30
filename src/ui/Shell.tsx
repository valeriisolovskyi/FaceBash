import { useEffect, useState, type ComponentType } from 'react'
import { match, matchStore } from '../app/match'
import { nav, navStore, useNav, type Screen } from '../app/nav'
import { preview } from '../app/preview'
import { STATUS_EVENT } from '../scene/FighterActor'
import { Toasts } from './kit'
import { Logo } from './Logo'
import { ArenaSelect } from './screens/ArenaSelect'
import { Challenges } from './screens/Challenges'
import { Customize } from './screens/Customize'
import { FaceScan } from './screens/FaceScan'
import { FightHud } from './screens/FightHud'
import { FighterSelect } from './screens/FighterSelect'
import { MainMenu } from './screens/MainMenu'
import { PrivateFight } from './screens/PrivateFight'
import { Replay } from './screens/Replay'
import { SettingsScreen } from './screens/SettingsScreen'
import { Shop } from './screens/Shop'
import { Versus } from './screens/Versus'
import { Victory } from './screens/Victory'

const SCREENS: Record<Screen, ComponentType> = {
  main: MainMenu,
  fighterSelect: FighterSelect,
  arenaSelect: ArenaSelect,
  versus: Versus,
  fight: FightHud,
  victory: Victory,
  customize: Customize,
  faceScan: FaceScan,
  shop: Shop,
  settings: SettingsScreen,
  challenges: Challenges,
  privateFight: PrivateFight,
  replay: Replay,
}

/** Screens where Esc must not navigate back (they manage their own flow). */
const NO_ESC_BACK: Screen[] = ['main', 'versus', 'fight', 'victory']

/** Boot screen while the fighters are being sculpted. */
function BootLoader() {
  const [status, setStatus] = useState('Sculpting fighter…')
  useEffect(() => {
    const on = (e: Event) => setStatus((e as CustomEvent<string>).detail)
    window.addEventListener(STATUS_EVENT, on)
    return () => window.removeEventListener(STATUS_EVENT, on)
  }, [])
  const m = /(\d+)\/(\d+)/.exec(status)
  const pct = m ? (+m[1] / +m[2]) * 100 : status ? 8 : 100
  if (!status) return null
  return (
    <div className="boot" role="status">
      <Logo size="lg" />
      <div className="boot-bar">
        <div style={{ width: `${pct}%` }} />
      </div>
      <p>{status.toUpperCase()}</p>
    </div>
  )
}

/**
 * All 2D UI above the persistent 3D canvas: screen routing with animated
 * transitions, global keyboard navigation, toasts and the boot loader.
 */
export function Shell() {
  const { screen, key, dir } = useNav()
  const Screen = SCREENS[screen]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const sc = navStore.get().screen
      if (sc === 'fight') {
        const m = matchStore.get()
        if (m.phase === 'fight') match.pause(!m.paused)
        return
      }
      if (NO_ESC_BACK.includes(sc)) return
      e.preventDefault()
      preview.clear()
      nav.back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="ui-root">
      <div className="ui-vignette" aria-hidden="true" />
      <div className="ui-scanlines" aria-hidden="true" />
      <div key={key} className={`screen screen-${screen} ${dir > 0 ? 'in-fwd' : 'in-back'}`}>
        <Screen />
      </div>
      <Toasts />
      <BootLoader />
    </div>
  )
}
