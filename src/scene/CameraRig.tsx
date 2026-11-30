import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Spherical, Vector3, type DirectionalLight, type Group, type Object3D } from 'three'
import { navStore } from '../app/nav'
import { currentTarget } from '../game/combat/target'
import { cameraInput } from '../game/input/cameraInput'
import { playerState } from '../game/playerState'

interface OrbitLike {
  target: Vector3
  update(): void
}

const FOCUS_HEIGHT = 1.05
/** 0 = focus on the player, 1 = on the opponent. */
const FOCUS_BIAS = 0.5
const MAX_PAN = 1.5
const MIN_CAMERA_Y = 0.25

/**
 * Keeps the orbit camera focused on the player. The orbit target follows the
 * fighter smoothly and the camera is translated by the same amount, so the
 * user's orbit angle and zoom are preserved and movement never rotates the
 * camera. A right-drag pan is kept as a bounded offset (cleared on reset).
 */
export function CameraFollow() {
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null
  const camera = useThree((s) => s.camera)
  const last = useRef(new Vector3(0, FOCUS_HEIGHT, 0))
  const pan = useRef(new Vector3())
  const resetSeen = useRef(playerState.resetVersion)
  const tmp = useRef({ desired: new Vector3(), delta: new Vector3(), offset: new Vector3(), sph: new Spherical() })

  useEffect(() => {
    if (!controls) return
    controls.target.set(playerState.x, FOCUS_HEIGHT, playerState.z)
    last.current.copy(controls.target)
    controls.update()
  }, [controls])

  useFrame((_, delta) => {
    if (!controls) return
    // menus are directed by SceneDirector; follow only during a fight
    if (navStore.get().screen !== 'fight') {
      last.current.copy(controls.target)
      pan.current.set(0, 0, 0)
      return
    }
    const dt = Math.min(delta, 1 / 20)
    const { desired, delta: d } = tmp.current
    // whatever moved the target since our last frame was the user panning
    pan.current.add(d.subVectors(controls.target, last.current))
    if (pan.current.length() > MAX_PAN) pan.current.setLength(MAX_PAN)
    pan.current.y = Math.max(-0.7, Math.min(0.9, pan.current.y))
    if (resetSeen.current !== playerState.resetVersion) {
      resetSeen.current = playerState.resetVersion
      pan.current.set(0, 0, 0)
    }
    // frame the fight: focus between the player and the opponent (player-weighted)
    const t = currentTarget.position
    desired
      .set(playerState.x + (t.x - playerState.x) * FOCUS_BIAS, FOCUS_HEIGHT, playerState.z + (t.z - playerState.z) * FOCUS_BIAS)
      .add(pan.current)
    d.subVectors(desired, controls.target).multiplyScalar(1 - Math.exp(-6 * dt))
    controls.target.add(d)
    camera.position.add(d)
    // fighting-game framing: always stay far enough back to keep both fighters
    // (head to boots) in frame; the user can still orbit and zoom out freely
    {
      const sep = Math.hypot(t.x - playerState.x, t.z - playerState.z)
      const need = 2.4 + sep * 1.05
      const off = tmp.current.offset.subVectors(camera.position, controls.target)
      const len = off.length()
      if (len < need) {
        off.setLength(len + (need - len) * (1 - Math.exp(-3 * dt)))
        camera.position.copy(controls.target).add(off)
      }
    }
    // keyboard camera keys (Keyboard Only mode): orbit / tilt / zoom around the target
    if (cameraInput.yaw || cameraInput.pitch || cameraInput.zoom) {
      const off = tmp.current.offset.subVectors(camera.position, controls.target)
      const sph = tmp.current.sph.setFromVector3(off)
      sph.theta += cameraInput.yaw * 1.8 * dt
      sph.phi = Math.min(Math.PI / 2 - 0.08, Math.max(0.2, sph.phi - cameraInput.pitch * 1.2 * dt))
      sph.radius = Math.min(9, Math.max(1.2, sph.radius * Math.exp(-cameraInput.zoom * 1.4 * dt)))
      camera.position.copy(controls.target).add(off.setFromSpherical(sph))
    }
    // never let the camera dip below / clip through the floor
    if (camera.position.y < MIN_CAMERA_Y) camera.position.y = MIN_CAMERA_Y
    last.current.copy(controls.target)
  }) // default priority: runs after OrbitControls' own update (priority -1)

  return null
}

/** Moves the shadow-casting key light (and its target) with the player. */
export function KeyLightFollow({
  light,
  offset,
}: {
  light: RefObject<DirectionalLight | null>
  offset: [number, number, number]
}) {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const l = light.current
    if (!l) return
    scene.add(l.target)
    return () => {
      scene.remove(l.target)
    }
  }, [light, scene])
  useFrame(() => {
    const l = light.current
    if (!l) return
    l.position.set(playerState.x + offset[0], offset[1], playerState.z + offset[2])
    l.target.position.set(playerState.x, 0, playerState.z)
    l.target.updateMatrixWorld()
  })
  return null
}

/** Keeps a group (e.g. contact shadows) under the player. */
export function FollowPlayer({ children }: { children: ReactNode }) {
  const ref = useRef<Group>(null)
  useFrame(() => {
    const g = ref.current as Object3D | null
    if (g) g.position.set(playerState.x, 0, playerState.z)
  })
  return <group ref={ref}>{children}</group>
}
