import { ContactShadows, Grid, OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { PMREMGenerator, type DirectionalLight, type PerspectiveCamera } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { findArena } from '../app/catalog'
import { previewStore } from '../app/preview'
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
  return (
    <>
      {/* no scene background: the canvas is transparent over the DOM backdrop */}
      <fog attach="fog" args={[t.fog, 10, 26]} />
      <ResponsiveCamera />
      <StudioEnvironment />
      <DevHandles />

      {/* Lighting: soft fill + key light that casts shadows + arena-coloured accents */}
      <hemisphereLight args={['#bcd4ff', '#20242e', 0.6]} />
      <KeyLightFollow light={keyLight} offset={KEY_OFFSET} />
      <directionalLight
        ref={keyLight}
        position={KEY_OFFSET}
        intensity={2.2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
      />
      <pointLight position={[-4, 3, -3]} intensity={25} color={t.accent} />
      <directionalLight position={[3, 3.5, -4]} intensity={1.6} color={t.rim} />

      {/* Floor */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[8, 64]} />
        <meshStandardMaterial color={t.floor} roughness={0.9} />
      </mesh>
      <Grid
        position={[0, 0.002, 0]}
        args={[16, 16]}
        cellSize={0.5}
        cellColor={t.grid}
        sectionSize={2}
        sectionColor={t.accent}
        sectionThickness={0.6}
        fadeDistance={14}
        infiniteGrid={false}
      />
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
