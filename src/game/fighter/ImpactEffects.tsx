import { useFrame } from '@react-three/fiber'
import { useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { AdditiveBlending, Mesh, MeshBasicMaterial, RingGeometry, Vector3, type Group } from 'three'

export interface ImpactEffectsHandle {
  spawn(at: Vector3, color?: string): void
}

const POOL = 6
const LIFE = 0.28

/** Pooled expanding "hit" rings that always face the camera. */
export function ImpactEffects({ ref }: { ref: Ref<ImpactEffectsHandle> }) {
  const group = useRef<Group>(null)
  const items = useMemo(() => {
    const geo = new RingGeometry(0.6, 1, 40)
    return Array.from({ length: POOL }, () => {
      const mat = new MeshBasicMaterial({
        color: '#ffd166',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      const mesh = new Mesh(geo, mat)
      mesh.visible = false
      mesh.renderOrder = 10
      return { mesh, mat, age: LIFE }
    })
  }, [])
  const next = useRef(0)

  useImperativeHandle(ref, () => ({
    spawn(at, color = '#ffd166') {
      const it = items[next.current++ % POOL]
      it.mesh.position.copy(at)
      it.mat.color.set(color)
      it.age = 0
      it.mesh.visible = true
    },
  }))

  useFrame(({ camera }, dt) => {
    for (const it of items) {
      if (!it.mesh.visible) continue
      it.age += dt
      const u = it.age / LIFE
      if (u >= 1) {
        it.mesh.visible = false
        continue
      }
      it.mesh.quaternion.copy(camera.quaternion)
      it.mesh.scale.setScalar(0.04 + 0.22 * Math.sqrt(u))
      it.mat.opacity = 0.9 * (1 - u)
    }
  })

  return (
    <group ref={group}>
      {items.map((it, i) => (
        <primitive key={i} object={it.mesh} />
      ))}
    </group>
  )
}
