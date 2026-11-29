import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import { combatSettings } from '../settings/combatSettings'
import { trainingDummy } from './target'

/**
 * Visual for the training dummy: a padded bag on a sprung post. It wobbles
 * when hit. Purely cosmetic; gameplay reads trainingDummy (target.ts).
 */
export function TrainingDummy() {
  const swing = useRef<Group>(null)
  const root = useRef<Group>(null)
  useFrame((_, delta) => {
    // dummy physics runs on game time (Game Speed) like the fighters
    const dt = Math.min(delta, 1 / 20) * combatSettings.get().gameSpeed
    const s = trainingDummy.sway
    // damped spring back to upright
    const k = 60,
      c = 5
    s.vx += (-k * s.x - c * s.vx) * dt
    s.vz += (-k * s.z - c * s.vz) * dt
    s.x += s.vx * dt
    s.z += s.vz * dt
    if (root.current) root.current.position.set(trainingDummy.position.x, 0, trainingDummy.position.z)
    // tilt away from the hit around the base
    if (swing.current) swing.current.rotation.set(s.z * 0.6, 0, -s.x * 0.6)
  })
  return (
    <group ref={root} name="trainingDummy">
      <mesh position={[0, 0.03, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[0.3, 0.34, 0.06, 32]} />
        <meshStandardMaterial color="#2a2d35" roughness={0.6} metalness={0.4} />
      </mesh>
      <group ref={swing}>
        <mesh position={[0, 0.35, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, 0.6, 12]} />
          <meshStandardMaterial color="#5b616e" roughness={0.4} metalness={0.8} />
        </mesh>
        <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
          <capsuleGeometry args={[0.2, 0.75, 8, 24]} />
          <meshStandardMaterial color="#6b1a1d" roughness={0.55} />
        </mesh>
        {[0.85, 1.45].map((y) => (
          <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2} castShadow>
            <torusGeometry args={[0.205, 0.018, 8, 32]} />
            <meshStandardMaterial color="#1c1c20" roughness={0.5} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
