import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BackSide,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Group,
  type Material,
} from 'three'
import { buildCourtyard, type YardMat } from './courtyard'
import {
  balconySheet,
  bark,
  chalkRing,
  dirt,
  fallenLeaf,
  foliage,
  garageDoors,
  kioskFront,
  kioskSign,
  lawn,
  panelFacade,
  plinth,
  signsAtlas,
  yardAsphalt,
  yardGraffiti,
} from './courtyardTextures'
import { Crowd } from './Crowd'
import { rng, sidewalk, skyline } from './textures'
import type { EnvTheme } from './themes'

function makeMaterials(theme: EnvTheme): Record<YardMat, Material> {
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(o)
  const panel = (s: 0 | 1 | 2) => {
    const t = panelFacade(s, theme.windowGlow)
    return std({ map: t.map, emissiveMap: t.emissive, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.9 })
  }
  const sheet = balconySheet()
  const tinted = (hex: string) => std({ map: sheet, color: hex, roughness: 0.7, metalness: 0.2 })
  const kf = kioskFront()
  const ks = kioskSign()
  const signs = signsAtlas()
  const leaf = (k: 'birch' | 'maple' | 'poplar') =>
    std({ map: foliage(k), alphaTest: 0.45, side: DoubleSide, roughness: 0.85, transparent: false })
  const barkMat = (k: 'birch' | 'grey') => {
    const t = bark(k).clone()
    t.repeat.set(1, 3)
    t.needsUpdate = true
    return std({ map: t, roughness: 0.9 })
  }
  const paint = (hex: string) =>
    new MeshPhysicalMaterial({ color: hex, roughness: 0.5, metalness: 0.25, clearcoat: 0.35, clearcoatRoughness: 0.5 })
  const decal = (seed: number) =>
    std({ map: yardGraffiti(seed), transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 })
  return {
    panel0: panel(0),
    panel1: panel(1),
    panel2: panel(2),
    plinth: std({ map: plinth(), roughness: 0.95 }),
    roof: std({ color: '#2a2826', roughness: 0.95 }),
    concrete: std({ color: '#8a867c', roughness: 0.95 }),
    concreteLight: std({ color: '#b4ada0', roughness: 0.92 }),
    balconyA: tinted('#ffffff'),
    balconyB: tinted('#a8c0a0'),
    balconyC: tinted('#c8a890'),
    pvc: std({ color: '#efede6', roughness: 0.5 }),
    glass: std({ color: '#2a3440', roughness: 0.08, metalness: 0.6, envMapIntensity: 1.2 }),
    galv: std({ color: '#8c8f90', roughness: 0.45, metalness: 0.7 }),
    gasPipe: std({ color: '#e0b020', roughness: 0.55 }),
    door: std({ color: '#5a3e2a', roughness: 0.6, metalness: 0.4 }),
    lampGlow: new MeshBasicMaterial({ color: new Color(theme.lamp).multiplyScalar(2.2), toneMapped: false }),
    garage: std({ map: garageDoors(), roughness: 0.7, metalness: 0.3 }),
    kiosk: std({ map: kf.map, emissiveMap: kf.emissive, emissive: '#ffffff', emissiveIntensity: 1.1, roughness: 0.4 }),
    kioskBody: std({ color: '#d8dcd8', roughness: 0.6, metalness: 0.3 }),
    kioskSign: std({ map: ks, emissiveMap: ks, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.5 }),
    signs: std({ map: signs, roughness: 0.6, side: DoubleSide }),
    wood: std({ color: '#7a5a3a', roughness: 0.85 }),
    benchWood: std({ color: '#3e5a3a', roughness: 0.75 }),
    bin: std({ color: '#2f5a3e', roughness: 0.6, metalness: 0.4 }),
    bag: std({ color: '#121214', roughness: 0.3 }),
    fabric: std({ color: '#6a4a3a', roughness: 0.95 }),
    rubber: std({ color: '#141416', roughness: 0.9 }),
    chrome: std({ color: '#c8c8c8', roughness: 0.25, metalness: 1 }),
    carWhite: paint('#d6d2c4'),
    carRed: paint('#6e1a1e'),
    carBlue: paint('#5d86a8'),
    carGlass: std({ color: '#1a222a', roughness: 0.05, metalness: 0.8, envMapIntensity: 1.5 }),
    headlight: std({ color: '#f0eee0', emissive: '#fff4d0', emissiveIntensity: 0.3, roughness: 0.2 }),
    taillight: std({ color: '#8a1010', emissive: '#ff2010', emissiveIntensity: 0.15, roughness: 0.3 }),
    barkBirch: barkMat('birch'),
    barkGrey: barkMat('grey'),
    leafBirch: leaf('birch'),
    leafMaple: leaf('maple'),
    leafPoplar: leaf('poplar'),
    sidewalk: std({ map: sidewalk(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }),
    lawn: std({ map: lawn(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }),
    dirt: std({ map: dirt(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }),
    sand: std({ map: dirt(), color: '#e8d4a8', roughness: 1 }),
    fenceGreen: std({ color: '#2e5a34', roughness: 0.6, metalness: 0.3 }),
    playRed: std({ color: '#b8321e', roughness: 0.6, metalness: 0.3 }),
    playBlue: std({ color: '#2a5a9a', roughness: 0.6, metalness: 0.3 }),
    playYellow: std({ color: '#e0b020', roughness: 0.6, metalness: 0.3 }),
    tirePaint: std({ color: '#e8e4dc', roughness: 0.8 }),
    cable: std({ color: '#0c0c0c', roughness: 0.7 }),
    dish: std({ color: '#d8d8d2', roughness: 0.5, metalness: 0.3 }),
    ac: std({ color: '#dcdcd4', roughness: 0.55 }),
    graffiti0: decal(0),
    graffiti1: decal(1),
  }
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const SKY_FRAG = /* glsl */ `
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 glow;
uniform vec3 sunDir;
varying vec3 vDir;
void main() {
  float h = vDir.y;
  vec3 col = mix(horizon, top, smoothstep(-0.02, 0.6, h));
  float s = max(dot(normalize(vDir), sunDir), 0.0);
  col += glow * (pow(s, 6.0) * 0.6 + pow(s, 64.0) * 1.2) * smoothstep(-0.1, 0.25, h + 0.1);
  col = h < 0.0 ? horizon * 0.6 : col;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Autumn dusk sky with the low sun's glow + a distant silhouette ring. */
function DuskSky({ theme, sun }: { theme: EnvTheme; sun: [number, number, number] }) {
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new Color() },
          horizon: { value: new Color() },
          glow: { value: new Color() },
          sunDir: { value: new Vector3() },
        },
      }),
    [],
  )
  useEffect(() => {
    mat.uniforms.top.value.set(theme.skyTop)
    mat.uniforms.horizon.value.set(theme.skyHorizon)
    mat.uniforms.glow.value.set(theme.skyGlow)
    mat.uniforms.sunDir.value.set(sun[0], sun[1] * 0.35, sun[2]).normalize()
  }, [mat, theme, sun])
  useEffect(() => () => mat.dispose(), [mat])
  const tex = skyline(theme.skyline, theme.windowGlow[0])
  tex.repeat.set(3, 1)
  return (
    <>
      <mesh material={mat} renderOrder={-2}>
        <sphereGeometry args={[96, 32, 16]} />
      </mesh>
      <mesh position={[0, 12, 0]} renderOrder={-1}>
        <cylinderGeometry args={[90, 90, 28, 64, 1, true]} />
        <meshBasicMaterial map={tex} transparent side={BackSide} fog={false} depthWrite={false} opacity={0.85} />
      </mesh>
    </>
  )
}

/** Fallen leaves: flat instanced quads, denser under trees and along curbs. */
function Leaves({ spots }: { spots: { x: number; z: number; r: number; n: number }[] }) {
  const mesh = useMemo(() => {
    const r = rng(777)
    const total = spots.reduce((s, p) => s + p.n, 0)
    const g = new PlaneGeometry(0.13, 0.13)
    g.rotateX(-Math.PI / 2)
    const mat = new MeshStandardMaterial({ map: fallenLeaf(), alphaTest: 0.5, side: DoubleSide, roughness: 0.85 })
    const m = new InstancedMesh(g, mat, total)
    const cols = ['#d89a22', '#c0521a', '#e8c040', '#8a3a1a', '#b07a2a', '#a85a1a'].map((c) => new Color(c))
    const mtx = new Matrix4(),
      q = new Quaternion(),
      e = new Euler()
    let i = 0
    for (const s of spots)
      for (let k = 0; k < s.n; k++) {
        const a = r() * Math.PI * 2,
          d = Math.sqrt(r()) * s.r
        const x = s.x + Math.cos(a) * d,
          z = s.z + Math.sin(a) * d
        // sit on whatever surface is there (lawn / walk / dirt / asphalt)
        const az = Math.abs(z)
        const y = az > 14.1 && az < 15.8 ? 0.092 : az > 12 && az < 14.5 && x > -20 && x < 17 ? 0.058 : x < -11.25 && x > -18.75 ? 0.04 : 0.013
        const sc = 0.7 + r() * 0.8
        mtx.compose(new Vector3(x, y + r() * 0.004, z), q.setFromEuler(e.set((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3)), new Vector3(sc, 1, sc))
        m.setMatrixAt(i, mtx)
        m.setColorAt(i, cols[Math.floor(r() * cols.length)])
        i++
      }
    m.receiveShadow = true
    return m
  }, [spots])
  useEffect(
    () => () => {
      mesh.geometry.dispose()
      ;(mesh.material as Material).dispose()
    },
    [mesh],
  )
  return <primitive object={mesh} />
}

/** Swing seats on chains; one is still drifting after the last kid left. */
function Swings({ seats, mats }: { seats: { x: number; y: number; z: number }[]; mats: Record<YardMat, Material> }) {
  const refs = useRef<(Group | null)[]>([])
  const geo = useMemo(() => ({ chain: new CylinderGeometry(0.008, 0.008, 1.9, 4), seat: new BoxGeometry(0.24, 0.04, 0.46) }), [])
  useEffect(
    () => () => {
      geo.chain.dispose()
      geo.seat.dispose()
    },
    [geo],
  )
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    refs.current.forEach((g, i) => {
      if (g) g.rotation.z = i === 0 ? Math.sin(t * 1.35) * 0.22 : Math.sin(t * 1.1 + 2) * 0.03
    })
  })
  return (
    <>
      {seats.map((s, i) => (
        <group key={i} position={[s.x, s.y, s.z]} ref={(g) => void (refs.current[i] = g)}>
          {[-0.2, 0.2].map((dz) => (
            <mesh key={dz} geometry={geo.chain} material={mats.galv} position={[0, -0.95, dz]} />
          ))}
          <mesh geometry={geo.seat} material={mats.wood} position={[0, -1.92, 0]} castShadow />
        </group>
      ))}
    </>
  )
}

/**
 * EASTERN EUROPEAN COURTYARD — panel blocks, garages, kiosk, playground,
 * parked cars, autumn trees and fallen leaves around a chalk-drawn ring.
 * `visible` toggles the set (menus keep the painted backdrop); its lights
 * stay mounted at zero so screen changes never force a shader recompile.
 */
export function CourtyardArena({ theme, visible, sun }: { theme: EnvTheme; visible: boolean; sun: [number, number, number] }) {
  const yard = useMemo(() => buildCourtyard(), [])
  const mats = useMemo(() => makeMaterials(theme), [theme])
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])
  useEffect(() => () => yard.meshes.forEach((g) => g.dispose()), [yard])
  const ground = yardAsphalt()
  ground.map.repeat.set(25, 25)
  ground.rough.repeat.set(25, 25)
  const ring = chalkRing()

  return (
    <>
      <group visible={visible}>
        <DuskSky theme={theme} sun={sun} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[200, 200]} />
          <meshStandardMaterial map={ground.map} roughnessMap={ground.rough} roughness={1} envMapIntensity={0.6} />
        </mesh>
        {[...yard.meshes].map(([k, g]) => (
          <mesh key={k} geometry={g} material={mats[k]} receiveShadow={k === 'sidewalk' || k === 'lawn' || k === 'dirt'} />
        ))}
        <Leaves spots={yard.leafSpots} />
        <Swings seats={yard.swings} mats={mats} />
        <Crowd arcs={yard.spectatorArcs} />
      </group>
      {/* chalk ring: the combat area, also under the fighters in menus */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.007} receiveShadow renderOrder={1}>
        <planeGeometry args={[17.6, 17.6]} />
        <meshStandardMaterial map={ring} transparent depthWrite={false} roughness={0.9} polygonOffset polygonOffsetFactor={-3} />
      </mesh>
      {yard.lights.map((l) => (
        <pointLight
          key={`${l.x},${l.z}`}
          position={[l.x, l.y, l.z]}
          color={l.color === 'kiosk' ? '#ffd9a0' : theme.lamp}
          intensity={visible ? (l.color === 'kiosk' ? 10 : 30) : 0}
          distance={l.color === 'kiosk' ? 8 : 20}
          decay={1.5}
        />
      ))}
    </>
  )
}
