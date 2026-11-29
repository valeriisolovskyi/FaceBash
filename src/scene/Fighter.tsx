import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { faceStore, type FaceFitService } from '../face/faceStore'
import { detectFace } from '../face/landmarker'
import { DEFAULT_FIGHTER, type FighterDefinition } from '../fighters/definitions'
import type { FighterMeshData } from '../fighters/procedural/buildFighter'
import { createFighter } from '../fighters/runtime/createFighter'
import { loadFighterMeshes } from '../fighters/runtime/loadFighter'
import { currentTarget } from '../game/combat/target'
import { FighterController } from '../game/fighter/FighterController'
import { ImpactEffects, type ImpactEffectsHandle } from '../game/fighter/ImpactEffects'
import { playerInput } from '../game/input/InputState'
import { announceAction, announceCombat, playerState } from '../game/playerState'
import { combatSettings } from '../game/settings/combatSettings'

type FighterProps = {
  position?: [number, number, number]
  definition?: FighterDefinition
}

/** Broadcasts loading status to the DOM HUD (outside the Canvas). */
export const STATUS_EVENT = 'facebash:status'
const announce = (text: string) => window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: text }))

const IMPACT_COLORS: Record<string, string> = {
  punch: '#ffd166',
  uppercut: '#ff8a3d',
  hook: '#ff6ad5',
  kick: '#6fd3ff',
}

/** Player-controlled, procedurally sculpted fighter. */
export function Fighter({ position = [0, 0, 0], definition = DEFAULT_FIGHTER }: FighterProps) {
  const [data, setData] = useState<FighterMeshData | null>(null)
  const gl = useThree((s) => s.gl)
  const impacts = useRef<ImpactEffectsHandle>(null)

  useEffect(() => {
    let alive = true
    announce('Sculpting fighter…')
    loadFighterMeshes(definition, (done, total) => alive && announce(`Sculpting fighter… ${done}/${total}`))
      .then((d) => {
        if (!alive) return
        console.info(
          `[FaceBash] fighter "${definition.id}" built in ${d.stats.ms} ms — ` +
            `${d.stats.triangles.toLocaleString()} tris, ${d.stats.vertices.toLocaleString()} verts`,
        )
        announce('')
        setData(d)
      })
      .catch((err) => {
        console.error('[FaceBash] fighter generation failed', err)
        if (alive) announce('Fighter failed to load')
      })
    return () => {
      alive = false
    }
  }, [definition])

  const fighter = useMemo(() => (data ? createFighter(data, definition) : null), [data, definition])
  useEffect(() => () => fighter?.dispose(), [fighter])

  // ---- controls -------------------------------------------------------------
  const controller = useMemo(
    () => new FighterController(currentTarget, { x: position[0], z: position[2] }),
    [], // spawn point is fixed for the controller's lifetime
  )
  useEffect(() => {
    const tmp = new Vector3()
    return controller.on((e) => {
      announceCombat(e) // combo HUD
      if (e.type === 'attack') announceAction(e.attack.label)
      else if (e.type === 'block') e.active && announceAction('BLOCK')
      else if (e.type === 'reset') {
        playerState.resetVersion++
        announceAction('RESET')
      } else if ((e.type === 'hit' || e.type === 'whiff') && fighter) {
        fighter.bones[e.limb].getWorldPosition(tmp)
        // full ring on contact with the target, a faint one on a whiff
        impacts.current?.spawn(tmp, e.type === 'hit' ? IMPACT_COLORS[e.attack.id] : '#5a6478')
      }
    })
  }, [controller, fighter])

  // expose face fitting to the DOM face panel
  useEffect(() => {
    if (!fighter) return
    const service: FaceFitService = {
      fit: ({ views, shape, matchSkin }) =>
        fighter.fitFace(views, { shape, matchSkin }, { renderer: gl, detect: detectFace }),
      reset: () => fighter.resetFace(),
    }
    faceStore.register(service)
    return () => faceStore.unregister(service)
  }, [fighter, gl])

  // centralised time scaling: one game clock (real dt × Game Speed) drives
  // movement, combat and animation together; rendering frame rate is untouched
  const clock = useRef({ anim: 0 })
  useFrame((_, delta) => {
    if (!fighter) return
    const s = combatSettings.get()
    const dt = Math.min(delta, 1 / 20) * s.gameSpeed // clamp avoids jumps after tab switches
    const layer = controller.update(dt, playerInput, s)
    clock.current.anim += dt * s.animationSpeed
    fighter.root.position.set(controller.x, position[1], controller.z)
    fighter.root.rotation.y = controller.yaw
    playerState.x = controller.x
    playerState.z = controller.z
    playerState.speed = controller.speed
    fighter.update(clock.current.anim, layer)
  })

  return (
    <>
      {fighter && <primitive object={fighter.root} />}
      <ImpactEffects ref={impacts} />
    </>
  )
}
