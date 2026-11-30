import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { matchStore } from '../app/match'
import { navStore } from '../app/nav'
import { previewStore, usePreview } from '../app/preview'
import { recorder, replayStore } from '../app/replay'
import { resolveLooks, useProfile, type FighterSide } from '../app/profile'
import { faceStore, type FaceFitService } from '../face/faceStore'
import { detectFace } from '../face/landmarker'
import { DEFAULT_FIGHTER, type FighterDefinition } from '../fighters/definitions'
import type { FighterMeshData } from '../fighters/procedural/buildFighter'
import { createFighter, type FighterInstance } from '../fighters/runtime/createFighter'
import { loadFighterMeshes } from '../fighters/runtime/loadFighter'
import { playerInput } from '../game/input/InputState'
import { playerState } from '../game/playerState'
import { combatSettings } from '../game/settings/combatSettings'
import { world } from '../game/world'

/** Broadcasts loading status to the DOM (outside the Canvas). */
export const STATUS_EVENT = 'facebash:status'
const announce = (text: string) => window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: text }))

/** Live fighter instances, for portrait capture and hit effects. */
export const actors: Partial<Record<FighterSide, FighterInstance>> = {}

/** True while the round is live and controls should drive the fighters. */
export const fightActive = () => {
  const m = matchStore.get()
  return navStore.get().screen === 'fight' && m.phase === 'fight' && !m.paused
}

/** One fighter in the arena (player or CPU), sharing generated geometry. */
export function FighterActor({ side, definition = DEFAULT_FIGHTER }: { side: FighterSide; definition?: FighterDefinition }) {
  const [data, setData] = useState<FighterMeshData | null>(null)
  const gl = useThree((s) => s.gl)
  const controller = side === 'self' ? world.player : world.opponent

  useEffect(() => {
    let alive = true
    if (side === 'self') announce('Sculpting fighter…')
    loadFighterMeshes(definition, (done, total) => alive && side === 'self' && announce(`Sculpting fighter… ${done}/${total}`))
      .then((d) => {
        if (!alive) return
        if (side === 'self') {
          console.info(
            `[FaceBash] fighter "${definition.id}" built in ${d.stats.ms} ms — ${d.stats.triangles.toLocaleString()} tris`,
          )
          announce('')
        }
        setData(d)
      })
      .catch((err) => {
        console.error('[FaceBash] fighter generation failed', err)
        if (alive) announce('Fighter failed to load')
      })
    return () => {
      alive = false
    }
  }, [definition, side])

  const fighter = useMemo(() => (data ? createFighter(data, definition) : null), [data, definition])
  useEffect(() => {
    if (!fighter) return
    actors[side] = fighter
    return () => {
      if (actors[side] === fighter) delete actors[side]
      fighter.dispose()
    }
  }, [fighter, side])

  // costume: saved loadout + live shop/customisation preview
  const prof = useProfile()
  const prev = usePreview()
  useEffect(() => {
    fighter?.setLooks(resolveLooks(prof.loadout[side], prev.look[side]))
  }, [fighter, prof.loadout, prev.look, side])

  // the player's fighter receives the scanned face
  useEffect(() => {
    if (!fighter || side !== 'self') return
    const service: FaceFitService = {
      fit: ({ views, shape, matchSkin }) => fighter.fitFace(views, { shape, matchSkin }, { renderer: gl, detect: detectFace }),
      reset: () => fighter.resetFace(),
    }
    faceStore.register(service)
    return () => faceStore.unregister(service)
  }, [fighter, gl, side])

  // one game clock: real dt × Game Speed × K.O. slow motion (frozen when paused)
  const anim = useRef(0)
  useFrame((_, delta) => {
    if (!fighter) return
    // replay: drive the skeleton from the recording instead of the controller
    const rp = replayStore.get()
    if (rp.active) {
      const f = recorder.frameAt(side, rp.t)
      if (f) {
        fighter.root.position.set(f.x, 0, f.z)
        fighter.root.rotation.y = f.yaw
        fighter.update(f.anim, f.layer)
        fighter.root.visible = true
      }
      return
    }
    const s = combatSettings.get()
    const m = matchStore.get()
    const dt = m.paused ? 0 : Math.min(delta, 1 / 20) * s.gameSpeed * m.slowmo
    const active = fightActive()
    const input = active ? (side === 'self' ? playerInput : world.cpu.input) : world.idleInput
    if (!active) world.idleInput.consume()
    const layer = controller.update(dt, input, s)
    anim.current += dt * s.animationSpeed
    fighter.root.position.set(controller.x, 0, controller.z)
    fighter.root.rotation.y = controller.yaw
    if (side === 'self') {
      playerState.x = controller.x
      playerState.z = controller.z
      playerState.speed = controller.speed
    }
    fighter.update(anim.current, layer)
    // record the round (incl. the K.O. outro) for the replay
    if (navStore.get().screen === 'fight' && m.phase !== 'countdown' && m.phase !== 'idle' && dt > 0)
      recorder.push(side, { x: controller.x, z: controller.z, yaw: controller.yaw, anim: anim.current, layer })
    // opponent only appears where it matters
    if (side === 'opponent') {
      const sc = navStore.get().screen
      fighter.root.visible =
        sc === 'versus' ||
        sc === 'fight' ||
        sc === 'victory' ||
        sc === 'replay' ||
        ((sc === 'customize' || sc === 'shop') && previewStore.get().focus === 'opponent')
    }
  })

  return fighter ? <primitive object={fighter.root} /> : null
}
