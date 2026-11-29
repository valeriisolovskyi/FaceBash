import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { faceStore, type FaceFitService } from '../face/faceStore'
import { detectFace } from '../face/landmarker'
import { DEFAULT_FIGHTER, type FighterDefinition } from '../fighters/definitions'
import type { FighterMeshData } from '../fighters/procedural/buildFighter'
import { createFighter } from '../fighters/runtime/createFighter'
import { loadFighterMeshes } from '../fighters/runtime/loadFighter'

type FighterProps = {
  position?: [number, number, number]
  definition?: FighterDefinition
}

/** Broadcasts loading status to the DOM HUD (outside the Canvas). */
export const STATUS_EVENT = 'facebash:status'
const announce = (text: string) => window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: text }))

/** Procedurally sculpted, skinned fighter in an idle fighting stance. */
export function Fighter({ position = [0, 0, 0], definition = DEFAULT_FIGHTER }: FighterProps) {
  const [data, setData] = useState<FighterMeshData | null>(null)
  const gl = useThree((s) => s.gl)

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

  // expose face fitting to the DOM face panel
  useEffect(() => {
    if (!fighter) return
    const service: FaceFitService = {
      fit: ({ photo, landmarks, shape, matchSkin }) =>
        fighter.fitFace(photo, landmarks, { shape, matchSkin }, { renderer: gl, detect: detectFace }),
      reset: () => fighter.resetFace(),
    }
    faceStore.register(service)
    return () => faceStore.unregister(service)
  }, [fighter, gl])

  useFrame((state) => fighter?.update(state.clock.elapsedTime))

  return fighter ? <primitive object={fighter.root} position={position} /> : null
}
