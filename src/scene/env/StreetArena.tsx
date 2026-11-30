import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  SphereGeometry,
  type Group,
  type Material,
  type PointLight,
} from 'three'
import { buildCity, type MatKey } from './city'
import { Crowd } from './Crowd'
import {
  asphalt,
  awning,
  billboard,
  facade,
  flame,
  graffiti,
  posters,
  ringDecal,
  shopfrontAtlas,
  sidewalk,
  signAtlas,
  skyline,
  speaker,
} from './textures'
import type { EnvTheme } from './themes'

function makeMaterials(theme: EnvTheme): Record<MatKey, Material> {
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(o)
  const fac = (s: 0 | 1 | 2 | 3) => {
    const t = facade(s, theme.windowGlow)
    return std({ map: t.map, emissiveMap: t.emissive, emissive: '#ffffff', emissiveIntensity: 1.15, roughness: 0.86 })
  }
  const shops = shopfrontAtlas()
  const sw = sidewalk()
  const decal = (map: ReturnType<typeof graffiti>, alphaTest = 0) =>
    std({ map, transparent: alphaTest === 0, alphaTest, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 })
  const signs = signAtlas()
  const bb = billboard()
  return {
    facade0: fac(0),
    facade1: fac(1),
    facade2: fac(2),
    facade3: fac(3),
    shop: std({ map: shops.map, emissiveMap: shops.emissive, emissive: '#ffffff', emissiveIntensity: 1.3, roughness: 0.6 }),
    sign: std({ map: signs, emissiveMap: signs, emissive: '#ffffff', emissiveIntensity: 1.25, roughness: 0.5 }),
    concrete: std({ color: '#6c6a66', roughness: 0.92 }),
    roof: std({ color: '#2b2a2c', roughness: 0.95 }),
    metal: std({ color: '#2c2e33', metalness: 0.65, roughness: 0.48 }),
    rust: std({ color: '#6a3a22', metalness: 0.4, roughness: 0.78 }),
    wood: std({ color: '#5e4430', roughness: 0.9 }),
    awningA: std({ map: awning('#b3121a', '#e8dcc0'), roughness: 0.85, side: DoubleSide }),
    awningB: std({ map: awning('#1e4f3a', '#e8dcc0'), roughness: 0.85, side: DoubleSide }),
    lampGlow: new MeshBasicMaterial({ color: new Color(theme.lamp).multiplyScalar(2.2), toneMapped: false }),
    paint: std({ color: '#cfcab8', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1 }),
    sidewalk: std({ map: sw, roughness: 0.88 }),
    dumpster: std({ color: '#1f4a33', metalness: 0.3, roughness: 0.6 }),
    cone: std({ color: '#ff5a14', roughness: 0.55 }),
    bag: std({ color: '#0c0c0e', roughness: 0.25, metalness: 0.1 }),
    rubber: std({ color: '#111113', roughness: 0.92 }),
    billboard: std({ map: bb, emissiveMap: bb, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.6 }),
    poster: decal(posters(), 0.5),
    speaker: std({ map: speaker(), roughness: 0.75 }),
    graffiti0: decal(graffiti(0)),
    graffiti1: decal(graffiti(1)),
    graffiti2: decal(graffiti(2)),
    cable: std({ color: '#0a0a0a', roughness: 0.6 }),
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
varying vec3 vDir;
void main() {
  float h = vDir.y;
  vec3 col = mix(horizon, top, smoothstep(0.0, 0.55, h));
  col += glow * pow(1.0 - clamp(abs(h), 0.0, 1.0), 10.0) * 0.55;
  col = h < 0.0 ? horizon * 0.5 : col;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function Sky({ theme }: { theme: EnvTheme }) {
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new Color() }, horizon: { value: new Color() }, glow: { value: new Color() } },
      }),
    [],
  )
  useEffect(() => {
    mat.uniforms.top.value.set(theme.skyTop)
    mat.uniforms.horizon.value.set(theme.skyHorizon)
    mat.uniforms.glow.value.set(theme.skyGlow)
  }, [mat, theme])
  useEffect(() => () => mat.dispose(), [mat])
  const tex = skyline(theme.skyline, theme.windowGlow[0])
  tex.repeat.set(3, 1)
  return (
    <>
      <mesh material={mat} renderOrder={-2}>
        <sphereGeometry args={[96, 32, 16]} />
      </mesh>
      <mesh position={[0, 15, 0]} renderOrder={-1}>
        <cylinderGeometry args={[88, 88, 34, 64, 1, true]} />
        <meshBasicMaterial map={tex} transparent side={BackSide} fog={false} depthWrite={false} />
      </mesh>
    </>
  )
}

/** Burning barrel flames: crossed additive sprites + a flickering light. */
function Fire({ x, z, on }: { x: number; z: number; on: boolean }) {
  const g = useRef<Group>(null)
  const light = useRef<PointLight>(null)
  const seed = useMemo(() => x * 3.1 + z * 1.7, [x, z])
  const mat = useMemo(
    () => new MeshBasicMaterial({ map: flame(), transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false }),
    [],
  )
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed
    const f = 0.8 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.1 + Math.sin(t * 23) * 0.05
    if (g.current) {
      g.current.scale.set(1, f, 1)
      g.current.rotation.y = t * 0.6
    }
    if (light.current) light.current.intensity = on ? 9 * f : 0
  })
  return (
    <group position={[x, 0.9, z]}>
      <group ref={g} visible={on}>
        {[0, Math.PI / 3, (2 * Math.PI) / 3].map((a) => (
          <mesh key={a} rotation-y={a} position-y={0.35} material={mat}>
            <planeGeometry args={[0.6, 0.9]} />
          </mesh>
        ))}
      </group>
      <pointLight ref={light} position={[0, 0.6, 0]} color="#ff8a3a" distance={9} decay={1.6} />
    </group>
  )
}

/** Warm bulbs along the string lights. */
function Bulbs({ points, color }: { points: { x: number; y: number; z: number }[]; color: string }) {
  const mesh = useMemo(() => {
    const m = new InstancedMesh(new SphereGeometry(0.055, 8, 6), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(2.4), toneMapped: false }), points.length)
    const mtx = new Matrix4()
    points.forEach((p, i) => m.setMatrixAt(i, mtx.makeTranslation(p.x, p.y, p.z)))
    return m
  }, [points, color])
  useEffect(
    () => () => {
      mesh.geometry.dispose()
      ;(mesh.material as Material).dispose()
    },
    [mesh],
  )
  return <primitive object={mesh} />
}

/**
 * The FaceBash street block: plaza ring, crowd behind barricades, shopfronts,
 * fire escapes, signage, string lights and a dusk sky. `visible` toggles the
 * whole set (menus keep their painted backdrop); lights stay mounted (at zero
 * intensity) so toggling never forces a shader recompile.
 */
export function StreetArena({ theme, accent, visible }: { theme: EnvTheme; accent: string; visible: boolean }) {
  const city = useMemo(() => buildCity(), [])
  const mats = useMemo(() => makeMaterials(theme), [theme])
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])
  useEffect(() => () => city.meshes.forEach((g) => g.dispose()), [city])

  const ground = asphalt(theme.wet)
  ground.map.repeat.set(30, 30)
  ground.rough.repeat.set(30, 30)
  const ring = ringDecal(accent)

  return (
    <>
      <group visible={visible}>
        <Sky theme={theme} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[180, 180]} />
          <meshStandardMaterial
            map={ground.map}
            roughnessMap={ground.rough}
            roughness={1}
            metalness={0.05}
            envMapIntensity={0.35 + theme.wet * 0.5}
          />
        </mesh>
        {[...city.meshes].map(([k, g]) => (
          <mesh
            key={k}
            geometry={g}
            material={mats[k]}
            receiveShadow={k === 'sidewalk' || k === 'paint'}
          />
        ))}
        <Crowd />
        <Bulbs points={city.bulbs} color={theme.lamp} />
      </group>
      {/* painted ring: also shown under the fighters in menus */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.006} receiveShadow renderOrder={1}>
        <planeGeometry args={[17.4, 17.4]} />
        <meshStandardMaterial map={ring} transparent depthWrite={false} roughness={0.55} polygonOffset polygonOffsetFactor={-3} />
      </mesh>
      {city.barrels.map((b) => (
        <Fire key={`${b.x},${b.z}`} x={b.x} z={b.z} on={visible} />
      ))}
      {city.lamps.map((l) => (
        <pointLight
          key={`${l.x},${l.z}`}
          position={[l.x, l.y, l.z]}
          color={theme.lamp}
          intensity={visible ? 38 : 0}
          distance={22}
          decay={1.5}
        />
      ))}
    </>
  )
}
