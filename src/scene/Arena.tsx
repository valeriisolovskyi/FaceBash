import { ContactShadows, OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { PMREMGenerator, type DirectionalLight, type PerspectiveCamera } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { findArena } from '../app/catalog'
import { navStore, type Screen } from '../app/nav'
import { previewStore } from '../app/preview'
import { fighterRim } from '../fighters/runtime/materials'
import { CourtyardArena } from './env/CourtyardArena'
import { StreetArena } from './env/StreetArena'
import { envTheme } from './env/themes'
import { profileStore } from '../app/profile'
import { useSelect } from '../app/store'
import { CameraFollow, FollowPlayer, KeyLightFollow } from './CameraRig'
import { ControlBinder } from './ControlBinder'
import { FighterActor } from './FighterActor'
import { GameLoop } from './GameLoop'
import { SceneDirector } from './SceneDirector'

/** Dev-only: exposes camera + controls on window.__facebash for debugging. */
function DevHandles() {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls)
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    if (import.meta.env.DEV)
      (window as unknown as Record<string, unknown>).__facebash = { camera, controls, gl, scene }
  }, [camera, controls, gl, scene])
  return null
}

/** Subtle local studio reflections for PBR (leather, metal, eyes); no downloads. */
function StudioEnvironment() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.28
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

/** Widens the field of view on portrait screens so the fighter always fits. */
function ResponsiveCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const width = useThree((s) => s.size.width)
  const height = useThree((s) => s.size.height)

  useEffect(() => {
    const aspect = width / height
    camera.fov = aspect < 1 ? 50 / Math.max(aspect, 0.45) ** 0.6 : 50
    camera.updateProjectionMatrix()
  }, [camera, width, height])

  return null
}

const KEY_OFFSET: [number, number, number] = [4, 8, 5]
const STREET_SCREENS: Screen[] = ['arenaSelect', 'versus', 'fight', 'replay', 'victory']

/**
 * The persistent 3D world. It stays mounted for every screen (menus only
 * change the camera, arena theme, costumes and which fighters are shown).
 */
export function Arena() {
  const keyLight = useRef<DirectionalLight>(null)
  // previewed arena (arena select / shop) wins over the saved choice
  const previewArena = useSelect(previewStore, (p) => p.arenaId)
  const savedArena = useSelect(profileStore, (p) => p.arenaId)
  const arenaId = previewArena ?? savedArena
  const t = findArena(arenaId).theme
  const env = envTheme(arenaId)
  const screen = useSelect(navStore, (n) => n.screen)
  // the full street set appears where the arena is the subject
  const street = STREET_SCREENS.includes(screen)
  const keyOffset = street && env.keyOffset ? env.keyOffset : KEY_OFFSET
  useEffect(() => {
    fighterRim.color.value.set(street ? env.fighterRim : '#ffb27a')
    fighterRim.strength.value = street ? 0.28 : 0.2
  }, [street, env])
  return (
    <>
      {/* no scene background: the canvas is transparent over the DOM backdrop
          (menus); the street set brings its own sky */}
      <fog key={street ? 'street' : 'stage'} attach="fog" args={street ? [env.fog, env.fogNear, env.fogFar] : [t.fog, 10, 26]} />
      <ResponsiveCamera />
      <StudioEnvironment />
      <DevHandles />

      {/* Lighting: sky fill + a street floodlight (key, shadows) + cool rim */}
      <hemisphereLight args={street ? [env.hemiSky, env.hemiGround, env.hemiIntensity] : ['#bcd4ff', '#20242e', 0.6]} />
      <KeyLightFollow light={keyLight} offset={keyOffset} />
      <directionalLight
        ref={keyLight}
        position={keyOffset}
        color={street ? env.key : '#ffffff'}
        intensity={street ? env.keyIntensity : 2.2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
      />
      <pointLight position={[-4, 3, -3]} intensity={street ? 12 : 25} color={t.accent} />
      <directionalLight position={[3, 3.5, -4]} intensity={street ? 2.2 : 1.6} color={street ? env.rim : t.rim} />

      {/* menu stage floor (the street set has its own ground) */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow visible={!street}>
        <circleGeometry args={[8, 64]} />
        <meshStandardMaterial color={t.floor} roughness={0.9} />
      </mesh>
      {/* each arena brings its own set; the courtyard is the first fully built one */}
      {arenaId === 'courtyard' ? (
        <CourtyardArena theme={env} visible={street} sun={env.keyOffset ?? KEY_OFFSET} />
      ) : (
        <StreetArena theme={env} accent={t.accent} visible={street} />
      )}
      <FollowPlayer>
        <ContactShadows position={[0, 0.003, 0]} opacity={0.5} scale={4} blur={2.4} far={3} />
      </FollowPlayer>

      <GameLoop />
      <FighterActor side="self" />
      <FighterActor side="opponent" />

      <OrbitControls
        makeDefault
        enablePan
        screenSpacePanning
        minDistance={0.9}
        maxDistance={9}
        minPolarAngle={0.2}
        maxPolarAngle={Math.PI / 2 - 0.08}
        enableDamping
      />
      <SceneDirector />
      <CameraFollow />
      <ControlBinder />
    </>
  )
}
