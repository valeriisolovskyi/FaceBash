import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { matchStore } from '../../app/match'
import { rng } from './textures'

type Pose = 'down' | 'up'
type Part = 'pants' | 'top' | 'skin' | 'dark'

const place = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, 0, rz)), new Vector3(sx, sy, sz)))

/** One low-detail spectator, split by colour slot; facing +z. */
function personParts(pose: Pose): Record<Part, BufferGeometry> {
  const legs = [
    place(new CapsuleGeometry(0.075, 0.72, 3, 8), -0.1, 0.46, 0),
    place(new CapsuleGeometry(0.075, 0.72, 3, 8), 0.1, 0.46, 0),
  ]
  const torso = place(new CapsuleGeometry(0.19, 0.36, 4, 10), 0, 1.16, 0, 0, 0, 1, 1, 0.68)
  const arms =
    pose === 'down'
      ? [place(new CapsuleGeometry(0.06, 0.5, 3, 6), -0.27, 1.1, 0.02, 0, 0.12), place(new CapsuleGeometry(0.06, 0.5, 3, 6), 0.27, 1.1, 0.02, 0, -0.12)]
      : [place(new CapsuleGeometry(0.06, 0.5, 3, 6), -0.3, 1.62, 0.04, 0.2, -0.45), place(new CapsuleGeometry(0.06, 0.5, 3, 6), 0.3, 1.62, 0.04, 0.2, 0.45)]
  const head = place(new SphereGeometry(0.115, 12, 10), 0, 1.62, 0.01, 0, 0, 0.92, 1.08, 1)
  const neck = place(new CapsuleGeometry(0.05, 0.06, 2, 6), 0, 1.47, 0)
  const hands =
    pose === 'down'
      ? [place(new SphereGeometry(0.055, 8, 6), -0.3, 0.8, 0.03), place(new SphereGeometry(0.055, 8, 6), 0.3, 0.8, 0.03)]
      : [place(new SphereGeometry(0.06, 8, 6), -0.43, 1.92, 0.1), place(new SphereGeometry(0.06, 8, 6), 0.43, 1.92, 0.1)]
  const hair = place(new SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.1), 0, 1.65, -0.005)
  const shoes = [place(new BoxGeometry(0.12, 0.08, 0.26), -0.1, 0.04, 0.04), place(new BoxGeometry(0.12, 0.08, 0.26), 0.1, 0.04, 0.04)]
  const merge = (list: BufferGeometry[]) => {
    // capsules / spheres / boxes all have position+normal+uv and indices
    const m = mergeGeometries(list)!
    list.forEach((g) => g.dispose())
    return m
  }
  return { pants: merge(legs), top: merge([torso, ...arms]), skin: merge([head, neck, ...hands]), dark: merge([hair, ...shoes]) }
}

interface Person {
  x: number
  z: number
  ry: number
  s: number
  w: number
  phase: number
  energy: number
  pose: Pose
}

const SKIN = ['#f1c6a6', '#d9a07a', '#b07850', '#8a5636', '#5e3a24', '#3e2618']
const TOPS = ['#1b1b1f', '#2a3a5a', '#7a1414', '#a8a498', '#3c4a2a', '#c8501c', '#4a3256', '#1e5a5a', '#9a7c1a', '#333', '#222', '#3a2a22']
const PANTS = ['#1e2430', '#2c3a52', '#1a1a1a', '#4a4036', '#3a3a3a']
const DARK = ['#120c08', '#2a1a10', '#0a0a0a', '#5a3a1a', '#b3121a', '#1e3a7a']

export interface CrowdArc {
  R: number
  step: number
  /** Angle range (rad, x = cos, z = sin); full circle by default. */
  from?: number
  to?: number
  /** Chance to leave a gap. */
  skip: number
}

const RING_ROWS: CrowdArc[] = [
  { R: 10.0, step: 0.62, skip: 0.3 },
  { R: 10.85, step: 0.66, skip: 0.3 },
  { R: 11.75, step: 0.7, skip: 0.3 },
  { R: 12.6, step: 0.8, skip: 0.55 },
]

/** Spectators in rows (full rings or arcs); they bounce harder on big hits. */
export function Crowd({ arcs = RING_ROWS }: { arcs?: CrowdArc[] }) {
  const people = useMemo(() => {
    const r = rng(77)
    const list: Person[] = []
    for (const { R, step, from = 0, to = Math.PI * 2, skip } of arcs) {
      const n = Math.floor(((to - from) * R) / step)
      for (let i = 0; i < n; i++) {
        if (r() < skip) continue
        const a = from + (i / n) * (to - from) + (r() - 0.5) * 0.04
        const rr = R + (r() - 0.5) * 0.25
        const x = Math.cos(a) * rr,
          z = Math.sin(a) * rr
        list.push({
          x,
          z,
          ry: Math.atan2(-x, -z) + (r() - 0.5) * 0.5,
          s: 0.92 + r() * 0.16,
          w: 0.9 + r() * 0.25,
          phase: r() * 10,
          energy: 0.4 + r() * 0.6,
          pose: r() < 0.28 ? 'up' : 'down',
        })
      }
    }
    return list
  }, [arcs])

  const groups = useMemo(() => {
    const r = rng(9)
    const material = (rough: number) => new MeshStandardMaterial({ roughness: rough })
    const out = (['down', 'up'] as Pose[]).map((pose) => {
      const members = people.filter((p) => p.pose === pose)
      const parts = personParts(pose)
      const meshes = (Object.keys(parts) as Part[]).map((k) => {
        const m = new InstancedMesh(parts[k], material(k === 'skin' ? 0.6 : 0.85), members.length)
        const palette = k === 'skin' ? SKIN : k === 'top' ? TOPS : k === 'pants' ? PANTS : DARK
        const col = new Color()
        // spectators sit back in the dark: keep them muted so the fighters pop
        const dim = k === 'skin' ? 0.7 : 0.5
        members.forEach((_, i) => m.setColorAt(i, col.set(palette[Math.floor(r() * palette.length)]).multiplyScalar(dim)))
        m.frustumCulled = false
        return m
      })
      return { members, meshes }
    })
    return out
  }, [people])

  useEffect(
    () => () =>
      groups.forEach((g) =>
        g.meshes.forEach((m) => {
          m.geometry.dispose()
          ;(m.material as MeshStandardMaterial).dispose()
        }),
      ),
    [groups],
  )

  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), e: new Euler(), p: new Vector3(), s: new Vector3() }), [])
  const hype = useRef(0)
  const lastHit = useRef(0)
  useFrame(({ clock }, delta) => {
    const m = matchStore.get()
    if (m.lastHit && m.lastHit.id !== lastHit.current) {
      lastHit.current = m.lastHit.id
      hype.current = Math.min(1, hype.current + (m.lastHit.blocked ? 0.15 : 0.45))
    }
    if (m.phase === 'ko') hype.current = 1
    hype.current = Math.max(0, hype.current - Math.min(delta, 0.1) * 0.35)
    const t = clock.elapsedTime
    for (const g of groups)
      g.members.forEach((p, i) => {
        const bounce = Math.max(0, Math.sin(t * (3 + p.energy * 3) + p.phase)) * (0.02 + hype.current * 0.12 * p.energy)
        const sway = Math.sin(t * 0.8 + p.phase) * 0.06
        tmp.p.set(p.x, bounce, p.z)
        tmp.q.setFromEuler(tmp.e.set(0, p.ry + sway, sway * 0.3))
        tmp.s.set(p.w, p.s, p.w)
        tmp.m.compose(tmp.p, tmp.q, tmp.s)
        for (const mesh of g.meshes) mesh.setMatrixAt(i, tmp.m)
      })
    for (const g of groups) for (const mesh of g.meshes) mesh.instanceMatrix.needsUpdate = true
  })

  return (
    <group>
      {groups.flatMap((g, gi) => g.meshes.map((m, mi) => <primitive key={`${gi}-${mi}`} object={m} />))}
    </group>
  )
}
