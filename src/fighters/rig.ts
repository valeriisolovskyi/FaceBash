/**
 * Shared humanoid rig definition (pure data, no three.js) used both by the
 * geometry worker (for sculpting + skin weights) and by the runtime (bones).
 *
 * Units: metres. Character faces +Z, +X is the character's LEFT side, Y is up.
 * Rest pose is a relaxed "A-pose" (arms 40° from vertical) which keeps arms
 * clear of the torso for clean skinning and is a standard retargeting pose.
 */

export type V3 = [number, number, number]

const mirror = (v: V3): V3 => [-v[0], v[1], v[2]]
const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]

export const ARM_ANGLE = (40 * Math.PI) / 180
/** Left arm axis pointing from shoulder to hand in rest pose. */
export const ARM_DIR: V3 = [Math.sin(ARM_ANGLE), -Math.cos(ARM_ANGLE), 0]
/** Perpendicular to ARM_DIR in the frontal plane (back of the hand side). */
export const ARM_OUT: V3 = [Math.cos(ARM_ANGLE), Math.sin(ARM_ANGLE), 0]
/** Forward axis of the arm (thumb / biceps side). */
export const ARM_FWD: V3 = [0, 0, 1]

export const UPPER_ARM_LEN = 0.29
export const FOREARM_LEN = 0.255

const SHOULDER_JOINT: V3 = [0.185, 1.455, -0.015]
const ELBOW: V3 = add(SHOULDER_JOINT, ARM_DIR, UPPER_ARM_LEN)
const WRIST: V3 = add(ELBOW, ARM_DIR, FOREARM_LEN)

/** Left-side and centre joint positions in rest pose (root space). */
export const J = {
  hips: [0, 0.97, 0] as V3,
  spine: [0, 1.1, -0.005] as V3,
  chest: [0, 1.26, -0.01] as V3,
  neck: [0, 1.495, -0.03] as V3,
  head: [0, 1.6, -0.02] as V3,
  clavicle: [0.03, 1.455, -0.01] as V3,
  shoulder: SHOULDER_JOINT,
  elbow: ELBOW,
  wrist: WRIST,
  hip: [0.092, 0.915, 0] as V3,
  knee: [0.102, 0.49, 0.012] as V3,
  ankle: [0.107, 0.085, -0.022] as V3,
  toes: [0.112, 0.022, 0.125] as V3,
}

/** Centre of the cranium/face sculpt; head features are authored relative to it. */
export const HEAD_CENTER: V3 = [0, 1.685, 0.005]
export const EYE_OFFSET: V3 = [0.032, -0.001, 0.075]
export const EYE_RADIUS = 0.0118

export const BONE_NAMES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'shoulder_L',
  'upperArm_L',
  'lowerArm_L',
  'hand_L',
  'shoulder_R',
  'upperArm_R',
  'lowerArm_R',
  'hand_R',
  'upperLeg_L',
  'lowerLeg_L',
  'foot_L',
  'toes_L',
  'upperLeg_R',
  'lowerLeg_R',
  'foot_R',
  'toes_R',
] as const

export type BoneName = (typeof BONE_NAMES)[number]

export const BONE_INDEX = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i])) as Record<
  BoneName,
  number
>

export interface BoneDef {
  name: BoneName
  parent: BoneName | null
  /** Rest position in root space. */
  pos: V3
}

export const BONES: BoneDef[] = [
  { name: 'hips', parent: null, pos: J.hips },
  { name: 'spine', parent: 'hips', pos: J.spine },
  { name: 'chest', parent: 'spine', pos: J.chest },
  { name: 'neck', parent: 'chest', pos: J.neck },
  { name: 'head', parent: 'neck', pos: J.head },
  { name: 'shoulder_L', parent: 'chest', pos: J.clavicle },
  { name: 'upperArm_L', parent: 'shoulder_L', pos: J.shoulder },
  { name: 'lowerArm_L', parent: 'upperArm_L', pos: J.elbow },
  { name: 'hand_L', parent: 'lowerArm_L', pos: J.wrist },
  { name: 'shoulder_R', parent: 'chest', pos: mirror(J.clavicle) },
  { name: 'upperArm_R', parent: 'shoulder_R', pos: mirror(J.shoulder) },
  { name: 'lowerArm_R', parent: 'upperArm_R', pos: mirror(J.elbow) },
  { name: 'hand_R', parent: 'lowerArm_R', pos: mirror(J.wrist) },
  { name: 'upperLeg_L', parent: 'hips', pos: J.hip },
  { name: 'lowerLeg_L', parent: 'upperLeg_L', pos: J.knee },
  { name: 'foot_L', parent: 'lowerLeg_L', pos: J.ankle },
  { name: 'toes_L', parent: 'foot_L', pos: J.toes },
  { name: 'upperLeg_R', parent: 'hips', pos: mirror(J.hip) },
  { name: 'lowerLeg_R', parent: 'upperLeg_R', pos: mirror(J.knee) },
  { name: 'foot_R', parent: 'lowerLeg_R', pos: mirror(J.ankle) },
  { name: 'toes_R', parent: 'foot_R', pos: mirror(J.toes) },
]

/**
 * Face-mapping frame for the head's `uv` attribute: a frontal planar
 * projection where u = 0.5 + x / FACE_UV.width and
 * v = 0.5 + (y - HEAD_CENTER.y - FACE_UV.yOffset) / FACE_UV.height.
 * Landmarks are given in that UV space so a photo can be aligned to them.
 */
const FACE_W = 0.16
const FACE_H = 0.24
const FACE_Y0 = -0.015
const faceV = (ly: number) => 0.5 + (ly - FACE_Y0) / FACE_H
/** Aspect 2:3 (portrait), i.e. a 512x768 face texture maps 1:1 in metres. */
export const FACE_UV = {
  width: FACE_W,
  height: FACE_H,
  yOffset: FACE_Y0,
  /** Character's left eye appears on the image's right (photo convention). */
  landmarks: {
    leftEye: [0.5 + EYE_OFFSET[0] / FACE_W, faceV(EYE_OFFSET[1])],
    rightEye: [0.5 - EYE_OFFSET[0] / FACE_W, faceV(EYE_OFFSET[1])],
    brows: [0.5, faceV(0.027)],
    noseTip: [0.5, faceV(-0.033)],
    mouthCenter: [0.5, faceV(-0.0635)],
    chin: [0.5, faceV(-0.118)],
    hairline: [0.5, faceV(0.066)],
  },
} as const
