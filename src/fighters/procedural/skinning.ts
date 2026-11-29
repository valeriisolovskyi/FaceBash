/**
 * Procedural skin weights. Each limb is a chain of bones; weight transitions
 * smoothly across each joint plane. Vertices near where chains meet (armpit,
 * groin) get a soft blend of chains based on which body part they belong to.
 */
import { ARM_DIR, BONE_INDEX, BONE_NAMES, J, type BoneName } from '../rig'
import { normalize, smoothstep, sub, type V3 } from './math'
import type { BodyParts } from './anatomy'

type Fn = (x: number, y: number, z: number) => number
interface Joint {
  s: Fn
  b: number
}
interface Chain {
  bones: string[]
  joints: Joint[]
}

const planeAlong = (o: V3, axis: V3): Fn => {
  const [ax, ay, az] = normalize(axis)
  return (x, y, z) => (x - o[0]) * ax + (y - o[1]) * ay + (z - o[2]) * az
}

const TORSO: Chain = {
  bones: ['hips', 'spine', 'chest', 'neck', 'head'],
  joints: [
    { s: (_x, y) => y - 1.045, b: 0.05 },
    { s: (_x, y) => y - 1.19, b: 0.07 },
    { s: (_x, y) => y - 1.485, b: 0.035 },
    // jaw/chin belong to the head even though they hang below the head joint
    { s: (_x, y, z) => y + 0.6 * Math.max(0, z) - 1.585, b: 0.03 },
  ],
}

const ARM: Chain = {
  bones: ['chest', 'shoulder_*', 'upperArm_*', 'lowerArm_*', 'hand_*'],
  joints: [
    { s: (x) => x - 0.075, b: 0.045 },
    { s: planeAlong([J.shoulder[0] + 0.01, J.shoulder[1], J.shoulder[2]], [0.94, -0.34, 0]), b: 0.045 },
    { s: planeAlong(J.elbow, ARM_DIR), b: 0.035 },
    { s: planeAlong(J.wrist, ARM_DIR), b: 0.02 },
  ],
}

const LEG: Chain = {
  bones: ['hips', 'upperLeg_*', 'lowerLeg_*', 'foot_*'],
  joints: [
    { s: (x, y) => J.hip[1] - 0.02 - y + 0.25 * (x - J.hip[0]), b: 0.06 },
    { s: planeAlong(J.knee, sub(J.ankle, J.knee)), b: 0.04 },
    { s: planeAlong(J.ankle, [0, -0.5, 1]), b: 0.03 },
  ],
}

const HAND: Chain = { bones: ARM.bones.slice(3), joints: ARM.joints.slice(3) }
const BOOT: Chain = { bones: LEG.bones.slice(2), joints: LEG.joints.slice(2) }

const resolve = (name: string, side: 'L' | 'R') =>
  BONE_INDEX[name.replace('*', side) as BoneName]

function accumulate(
  chain: Chain,
  side: 'L' | 'R',
  x: number,
  y: number,
  z: number,
  scale: number,
  acc: Float64Array,
) {
  const lx = side === 'R' ? -x : x
  let reach = 1
  for (let i = 0; i < chain.bones.length; i++) {
    const j = chain.joints[i]
    const t = j ? smoothstep(-j.b, j.b, j.s(lx, y, z)) : 0
    acc[resolve(chain.bones[i], side)] += scale * reach * (1 - t)
    reach *= t
    if (reach < 1e-5) break
  }
}

export type WeightFn = (x: number, y: number, z: number, acc: Float64Array) => void

export function bodyWeights(parts: BodyParts): WeightFn {
  const { torso, armL, armR, legL, legR } = parts
  return (x, y, z, acc) => {
    const f = [torso(x, y, z), armL(x, y, z), armR(x, y, z), legL(x, y, z), legR(x, y, z)]
    const fmin = Math.min(...f)
    const c = f.map((v) => Math.exp(-(v - fmin) / 0.012))
    // the shoulder girdle (back/chest near the spine) must follow the torso,
    // not swing with the raised arm
    c[1] *= smoothstep(0.1, 0.17, x)
    c[2] *= smoothstep(0.1, 0.17, -x)
    if (c[0] + c[1] + c[2] + c[3] + c[4] < 1e-6) c[0] = 1
    const sum = c.reduce((a, b) => a + b, 0)
    if (c[0] / sum > 0.01) accumulate(TORSO, 'L', x, y, z, c[0] / sum, acc)
    if (c[1] / sum > 0.01) accumulate(ARM, 'L', x, y, z, c[1] / sum, acc)
    if (c[2] / sum > 0.01) accumulate(ARM, 'R', x, y, z, c[2] / sum, acc)
    if (c[3] / sum > 0.01) accumulate(LEG, 'L', x, y, z, c[3] / sum, acc)
    if (c[4] / sum > 0.01) accumulate(LEG, 'R', x, y, z, c[4] / sum, acc)
  }
}

export const headWeights: WeightFn = (x, y, z, acc) => accumulate(TORSO, 'L', x, y, z, 1, acc)

export const handWeights =
  (side: 'L' | 'R'): WeightFn =>
  (x, y, z, acc) =>
    accumulate(HAND, side, x, y, z, 1, acc)

export const bootWeights =
  (side: 'L' | 'R'): WeightFn =>
  (x, y, z, acc) =>
    accumulate(BOOT, side, x, y, z, 1, acc)

export const rigidWeights =
  (bone: BoneName): WeightFn =>
  (_x, _y, _z, acc) => {
    acc[BONE_INDEX[bone]] = 1
  }

/** Evaluates a weight function per vertex and keeps the 4 strongest influences. */
export function computeSkin(positions: Float32Array, fn: WeightFn) {
  const n = positions.length / 3
  const skinIndex = new Uint16Array(n * 4)
  const skinWeight = new Float32Array(n * 4)
  const acc = new Float64Array(BONE_NAMES.length)
  const order = new Int32Array(BONE_NAMES.length)
  for (let v = 0; v < n; v++) {
    acc.fill(0)
    fn(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2], acc)
    for (let i = 0; i < order.length; i++) order[i] = i
    order.sort((a, b) => acc[b] - acc[a])
    let total = 0
    for (let k = 0; k < 4; k++) total += acc[order[k]]
    if (total <= 0) {
      skinIndex[v * 4] = BONE_INDEX.hips
      skinWeight[v * 4] = 1
      continue
    }
    for (let k = 0; k < 4; k++) {
      skinIndex[v * 4 + k] = order[k]
      skinWeight[v * 4 + k] = acc[order[k]] / total
    }
  }
  return { skinIndex, skinWeight }
}
