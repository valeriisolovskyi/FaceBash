import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector3 } from 'three'
import { match, matchStore } from '../app/match'
import { nav, navStore } from '../app/nav'
import { recorder, replayStore } from '../app/replay'
import { useSelect } from '../app/store'
import { ImpactEffects, type ImpactEffectsHandle } from '../game/fighter/ImpactEffects'
import type { ControllerEvent } from '../game/fighter/FighterController'
import { announceAction, announceCombat, playerState } from '../game/playerState'
import { combatSettings } from '../game/settings/combatSettings'
import { world } from '../game/world'
import { actors, fightActive } from './FighterActor'

const IMPACT_COLORS: Record<string, string> = { punch: '#ffd166', uppercut: '#ff8a3d', hook: '#ff6ad5', kick: '#6fd3ff' }

/**
 * Drives the match: timers, CPU brain, and wiring of combat events into
 * health / K.O. / HUD. Mounted before the fighters so it runs first each frame.
 */
export function GameLoop() {
  const impacts = useRef<ImpactEffectsHandle>(null)
  const round = useSelect(matchStore, (m) => m.round)

  // every new round: fighters back to their marks
  useEffect(() => {
    world.resetRound()
    recorder.clear()
    playerState.resetVersion++
  }, [round])

  useEffect(() => {
    const tmp = new Vector3()
    const ring = (side: 'self' | 'opponent', e: ControllerEvent) => {
      if ((e.type === 'hit' || e.type === 'whiff') && actors[side]) {
        actors[side]!.bones[e.limb].getWorldPosition(tmp)
        impacts.current?.spawn(tmp, e.type === 'hit' ? IMPACT_COLORS[e.attack.id] : '#5a6478')
      }
    }
    const offP = world.player.on((e) => {
      announceCombat(e)
      ring('self', e)
      if (e.type === 'attack') announceAction(e.attack.label)
      else if (e.type === 'block' && e.active && fightActive()) announceAction('BLOCK')
      else if (e.type === 'combo' && e.success) match.comboLanded(e.combo.id, e.hits)
      else if (e.type === 'hit') match.chainHits(e.chainHits)
      else if (e.type === 'hurt' && match.damage('player', e.damage, e.blocked)) world.player.knockOut()
      else if (e.type === 'reset' && navStore.get().screen === 'fight') playerState.resetVersion++
    })
    const offO = world.opponent.on((e) => {
      ring('opponent', e)
      if (e.type === 'hurt' && match.damage('opponent', e.damage, e.blocked)) world.opponent.knockOut()
    })
    return () => {
      offP()
      offO()
    }
  }, [])

  useFrame((_, delta) => {
    // presentation timers (countdown, K.O. outro) follow the wall clock even
    // when the frame rate dips; gameplay uses the clamped, scaled game clock
    const wall = Math.min(delta, 0.25)
    const real = Math.min(delta, 1 / 20)
    const m = matchStore.get()
    const game = real * combatSettings.get().gameSpeed * m.slowmo
    match.tick(wall, m.paused ? 0 : game)
    if (navStore.get().screen === 'fight' && !m.paused) recorder.tick(game)
    // replay clock (slow motion); ends by returning to the results screen
    const rp = replayStore.get()
    if (rp.active) {
      const t = rp.t + wall * rp.speed
      if (navStore.get().screen !== 'replay') replayStore.set({ ...rp, active: false, t: 0 })
      else if (t >= recorder.duration) {
        replayStore.set({ ...rp, active: false, t: 0 })
        if (navStore.get().screen === 'replay') nav.back()
      } else replayStore.set({ ...rp, t })
    }
    world.cpu.update(m.paused ? 0 : game, world.opponent, world.player, m.difficulty, fightActive())
  })

  return <ImpactEffects ref={impacts} />
}
