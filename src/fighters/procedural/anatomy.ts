/**
 * Anatomical sculpt of the base male fighter body, authored as smooth-blended
 * SDF "muscle" volumes around the rest-pose rig. All left-side parts are
 * authored once and mirrored, so the body is perfectly symmetric.
 */
import { ARM_DIR, ARM_FWD, ARM_OUT, EYE_OFFSET, EYE_RADIUS, HEAD_CENTER, J } from '../rig'
import { add, basisFromEuler, inFrame, lerp3, type Basis, type V3 } from './math'
import {
  bounded,
  ellipsoid,
  flipX,
  roundBox,
  roundCone,
  smax,
  smin,
  sphere,
  symX,
  union,
  type SDF,
} from './sdf'

const ARM_BASIS: Basis = [ARM_DIR, ARM_OUT, ARM_FWD]

// ---------------------------------------------------------------------------
// Torso + neck
// ---------------------------------------------------------------------------

/** Neck, sternocleidomastoids and trapezius: shared by body and head meshes. */
export function buildNeck(): SDF {
  const neck = roundCone([0, 1.44, -0.03], [0, 1.625, -0.018], 0.058, 0.05)
  const scm = symX(roundCone([0.05, 1.635, -0.03], [0.014, 1.475, 0.035], 0.013, 0.011))
  const adams = ellipsoid([0, 1.54, 0.038], [0.009, 0.013, 0.009])
  const traps = symX(ellipsoid([0.075, 1.47, -0.04], [0.08, 0.03, 0.05], basisFromEuler(0, 0, -0.38)))
  const core = union([neck, scm], 0.02)
  return (x, y, z) => {
    let d = core(x, y, z)
    d = smin(d, adams(x, y, z), 0.01)
    return smin(d, traps(x, y, z), 0.04)
  }
}

/** Torso from pelvis to neck. `detail` adds abs + spine groove (off for cloth bases). */
export function buildTorso(detail = true): SDF {
  const pelvis = ellipsoid([0, 0.96, -0.012], [0.162, 0.11, 0.11])
  const lowerAbdomen = ellipsoid([0, 1.03, 0], [0.14, 0.1, 0.105])
  const waist = ellipsoid([0, 1.11, -0.008], [0.134, 0.11, 0.1])
  const ribcage = ellipsoid([0, 1.27, -0.012], [0.152, 0.17, 0.112])
  const upperChest = ellipsoid([0, 1.395, -0.02], [0.16, 0.07, 0.09])
  const upperBack = ellipsoid([0, 1.32, -0.055], [0.14, 0.13, 0.075])
  const core = union([pelvis, lowerAbdomen, waist, ribcage, upperChest, upperBack], 0.06)

  const lats = symX(ellipsoid([0.105, 1.28, -0.03], [0.07, 0.13, 0.075]))
  const pecs = symX(ellipsoid([0.062, 1.345, 0.06], [0.078, 0.058, 0.05], basisFromEuler(0, 0, -0.15)))
  const glutes = symX(ellipsoid([0.062, 0.935, -0.07], [0.08, 0.095, 0.07]))
  const obliques = symX(ellipsoid([0.115, 1.06, 0], [0.045, 0.09, 0.08]))
  const clavicles = symX(roundCone([0.015, 1.455, 0.035], [0.155, 1.468, 0], 0.016, 0.014))
  const abs = symX(
    union(
      [1.06, 1.12, 1.18].map((y) => ellipsoid([0.028, y, 0.083], [0.027, 0.026, 0.016])),
      0,
    ),
  )
  const neck = buildNeck()

  return bounded(
    (x, y, z) => {
      let d = core(x, y, z)
      d = smin(d, lats(x, y, z), 0.04)
      d = smin(d, pecs(x, y, z), 0.025)
      d = smin(d, glutes(x, y, z), 0.04)
      d = smin(d, obliques(x, y, z), 0.04)
      d = smin(d, clavicles(x, y, z), 0.02)
      if (detail) d = smin(d, abs(x, y, z), 0.012)
      return smin(d, neck(x, y, z), 0.035)
    },
    [0, 1.25, -0.01],
    0.42,
  )
}

// ---------------------------------------------------------------------------
// Arms (left; right is mirrored)
// ---------------------------------------------------------------------------

const S = J.shoulder,
  E = J.elbow,
  W = J.wrist
const armPt = (a: number, b: number, c: number) => inFrame(S, ARM_BASIS, [a, b, c])

/** Signed distance along the arm axis from the wrist (+ = towards fingers). */
export const alongWrist = (x: number, y: number, z: number) =>
  (x - W[0]) * ARM_DIR[0] + (y - W[1]) * ARM_DIR[1] + (z - W[2]) * ARM_DIR[2]

export function buildArmL(): SDF {
  const deltoid = ellipsoid(armPt(0.04, 0.012, 0), [0.085, 0.046, 0.06], ARM_BASIS)
  const upperCore = roundCone(armPt(0.02, 0, 0), E, 0.046, 0.036)
  const biceps = ellipsoid(armPt(0.16, -0.002, 0.022), [0.085, 0.037, 0.035], ARM_BASIS)
  const triceps = ellipsoid(armPt(0.125, 0.004, -0.024), [0.1, 0.04, 0.036], ARM_BASIS)
  const elbow = sphere(add(E, ARM_FWD, -0.008), 0.033)
  const forearm = roundCone(E, W, 0.037, 0.025)
  const forearmBulge = ellipsoid(armPt(0.355, 0.004, 0.006), [0.085, 0.036, 0.04], ARM_BASIS)
  const wrist = ellipsoid(W, [0.02, 0.019, 0.027], ARM_BASIS)
  const upper = union([deltoid, upperCore, biceps, triceps], 0.025)
  return bounded(
    (x, y, z) => {
      let d = upper(x, y, z)
      d = smin(d, elbow(x, y, z), 0.02)
      d = smin(d, forearm(x, y, z), 0.02)
      d = smin(d, forearmBulge(x, y, z), 0.03)
      return smin(d, wrist(x, y, z), 0.015)
    },
    lerp3(S, W, 0.5),
    0.34,
  )
}

// ---------------------------------------------------------------------------
// Legs (left; right is mirrored)
// ---------------------------------------------------------------------------

export function buildLegL(): SDF {
  const H = J.hip,
    K = J.knee,
    A = J.ankle
  const parts = [
    roundCone(H, K, 0.083, 0.05),
    ellipsoid(add(lerp3(H, K, 0.42), [0.004, 0, 0.03]), [0.068, 0.17, 0.06]),
    ellipsoid(add(lerp3(H, K, 0.5), [0.035, 0, 0]), [0.04, 0.16, 0.052]),
    ellipsoid(add(K, [-0.026, 0.085, 0.03]), [0.038, 0.065, 0.034]),
    ellipsoid(add(lerp3(H, K, 0.45), [0, 0, -0.032]), [0.062, 0.17, 0.058]),
    ellipsoid([0.05, 0.79, 0.004], [0.048, 0.11, 0.055]),
    sphere(add(K, [0, 0, 0.006]), 0.047),
    ellipsoid(add(K, [0, 0.012, 0.042]), [0.024, 0.028, 0.014]),
    roundCone(K, A, 0.044, 0.028),
    ellipsoid(add(lerp3(K, A, 0.27), [-0.018, 0, -0.035]), [0.034, 0.095, 0.04]),
    ellipsoid(add(lerp3(K, A, 0.25), [0.02, 0, -0.03]), [0.03, 0.085, 0.036]),
    ellipsoid(add(lerp3(K, A, 0.32), [0.012, 0, 0.02]), [0.024, 0.12, 0.026]),
    sphere(A, 0.03),
    ellipsoid([0.108, 0.042, 0.045], [0.042, 0.036, 0.115]),
  ]
  return bounded(union(parts, 0.025), lerp3(H, A, 0.5), 0.5)
}

// ---------------------------------------------------------------------------
// Whole body
// ---------------------------------------------------------------------------

export interface BodyParts {
  torso: SDF
  armL: SDF
  armR: SDF
  legL: SDF
  legR: SDF
  /** Full body (skin surface) including arms and legs. */
  body: SDF
}

export function buildBody(detail = true): BodyParts {
  const torso = buildTorso(detail)
  const armL = buildArmL()
  const armR = flipX(armL)
  const legL = buildLegL()
  const legR = flipX(legL)
  const body: SDF = (x, y, z) => {
    const t = torso(x, y, z)
    const a = x >= 0 ? smin(t, armL(x, y, z), 0.035) : smin(t, armR(x, y, z), 0.035)
    const l = x >= 0 ? smin(t, legL(x, y, z), 0.045) : smin(t, legR(x, y, z), 0.045)
    // the opposite leg can reach across the midline at the crotch
    const l2 = x >= 0 ? smin(t, legR(x, y, z), 0.045) : smin(t, legL(x, y, z), 0.045)
    return Math.min(a, l, l2)
  }
  return { torso, armL, armR, legL, legR, body }
}

// ---------------------------------------------------------------------------
// Head
// ---------------------------------------------------------------------------

const HC = HEAD_CENTER
export const hp = (x: number, y: number, z: number): V3 => [HC[0] + x, HC[1] + y, HC[2] + z]

export interface HeadParts {
  /** Head + neck skin. */
  head: SDF
  /** Eyeballs (for occlusion only; rendered as separate meshes). */
  eyes: SDF
}

export function buildHead(): HeadParts {
  const cranium = ellipsoid(hp(0, 0.025, -0.012), [0.077, 0.092, 0.098])
  const forehead = ellipsoid(hp(0, 0.0, 0.03), [0.068, 0.075, 0.07])
  const skull = union([cranium, forehead], 0.04)

  const browRidge = ellipsoid(hp(0, 0.022, 0.078), [0.06, 0.016, 0.022])
  const cheekbones = symX(ellipsoid(hp(0.052, -0.018, 0.058), [0.028, 0.018, 0.03]))
  const cheeks = symX(ellipsoid(hp(0.045, -0.045, 0.05), [0.03, 0.03, 0.035]))
  const jaw = ellipsoid(hp(0, -0.059, 0.028), [0.062, 0.046, 0.065])
  const ramus = symX(roundCone(hp(0.064, -0.02, -0.018), hp(0.059, -0.068, -0.008), 0.014, 0.016))
  const chin = ellipsoid(hp(0, -0.098, 0.069), [0.027, 0.02, 0.02])
  const muzzle = ellipsoid(hp(0, -0.05, 0.068), [0.036, 0.036, 0.032])

  // nose
  const nose = union(
    [
      roundCone(hp(0, 0.012, 0.094), hp(0, -0.028, 0.117), 0.0085, 0.0105),
      sphere(hp(0, -0.033, 0.116), 0.0125),
      symX(ellipsoid(hp(0.0145, -0.038, 0.103), [0.0095, 0.0085, 0.0105])),
    ],
    0.007,
  )
  const nostrils = symX(ellipsoid(hp(0.008, -0.0455, 0.109), [0.0045, 0.003, 0.005]))

  // eyes
  const [ex, ey, ez] = EYE_OFFSET
  const sockets = symX(ellipsoid(hp(ex, 0.0, 0.086), [0.023, 0.016, 0.018]))
  const lids = symX(ellipsoid(hp(ex, 0.0, ez + 0.0005), [0.0158, 0.0138, 0.0138]))
  const aperture = symX(
    ellipsoid(hp(ex, -0.0015, 0.092), [0.0138, 0.0054, 0.0125], basisFromEuler(0, 0, 0.08)),
  )
  const eyes = symX(sphere(hp(ex, ey, ez), EYE_RADIUS))

  // brows (raised hair ridge, painted dark later)
  const brows = symX(
    union(
      [
        roundCone(hp(0.012, 0.022, 0.0975), hp(0.032, 0.029, 0.0925), 0.0032, 0.0036),
        roundCone(hp(0.032, 0.029, 0.0925), hp(0.053, 0.022, 0.0865), 0.0036, 0.0022),
      ],
      0.002,
    ),
  )

  // mouth
  const lips = union(
    [
      ellipsoid(hp(0, -0.0575, 0.093), [0.024, 0.0068, 0.0115]),
      ellipsoid(hp(0, -0.0695, 0.09), [0.021, 0.0078, 0.0115]),
    ],
    0.003,
  )
  const mouthLine = ellipsoid(hp(0, -0.0635, 0.098), [0.026, 0.0011, 0.016])
  const mouthCorners = symX(sphere(hp(0.025, -0.0635, 0.088), 0.0035))

  // ears
  const earC = hp(0.076, -0.006, -0.01)
  const earB = basisFromEuler(0.12, 0.35, 0)
  const earPt = (l: V3) => inFrame(earC, earB, l)
  const earBody = union(
    [
      ellipsoid(earC, [0.0085, 0.031, 0.02], earB),
      sphere(earPt([0.001, -0.029, 0.004]), 0.0075),
      sphere(earPt([0.002, -0.006, 0.017]), 0.004),
    ],
    0.004,
  )
  const concha = ellipsoid(earPt([0.007, -0.006, 0.003]), [0.006, 0.013, 0.009], earB)
  const scapha = ellipsoid(earPt([0.0085, 0.006, -0.003]), [0.004, 0.02, 0.012], earB)
  const ears = symX((x, y, z) =>
    smax(smax(earBody(x, y, z), -concha(x, y, z), 0.003), -scapha(x, y, z), 0.002),
  )

  const neck = buildNeck()

  const head: SDF = bounded(
    (x, y, z) => {
      let d = skull(x, y, z)
      d = smin(d, browRidge(x, y, z), 0.02)
      d = smin(d, cheekbones(x, y, z), 0.02)
      d = smin(d, cheeks(x, y, z), 0.03)
      d = smin(d, jaw(x, y, z), 0.035)
      d = smin(d, ramus(x, y, z), 0.02)
      d = smin(d, chin(x, y, z), 0.02)
      d = smin(d, muzzle(x, y, z), 0.025)
      d = smax(d, -sockets(x, y, z), 0.01)
      d = smin(d, lids(x, y, z), 0.004)
      d = smin(d, nose(x, y, z), 0.008)
      d = smax(d, -nostrils(x, y, z), 0.002)
      d = smin(d, lips(x, y, z), 0.004)
      d = smax(d, -mouthLine(x, y, z), 0.001)
      d = smax(d, -mouthCorners(x, y, z), 0.002)
      d = smin(d, ears(x, y, z), 0.005)
      d = smin(d, brows(x, y, z), 0.003)
      d = smax(d, -aperture(x, y, z), 0.0015)
      return smin(d, neck(x, y, z), 0.022)
    },
    hp(0, -0.04, 0),
    0.21,
  )
  return { head, eyes }
}

// ---------------------------------------------------------------------------
// Hands (closed fists, left; right mirrored)
// ---------------------------------------------------------------------------

export const handPt = (a: number, b: number, c: number) => inFrame(W, ARM_BASIS, [a, b, c])

export interface HandParts {
  hand: SDF
  /** Middle + distal phalanges and thumb tip: the parts a fingerless glove leaves bare. */
  bareFingers: SDF
}

export function buildHandL(arm: SDF): HandParts {
  const palm = roundBox(handPt(0.048, 0, 0.004), [0.04, 0.014, 0.038], 0.012, ARM_BASIS)
  const fingersDef: [number, number, number][] = [
    [0.088, 0.026, 1.0], // index
    [0.091, 0.007, 1.04], // middle
    [0.087, -0.012, 0.98], // ring
    [0.08, -0.029, 0.85], // pinky
  ]
  const proximal: SDF[] = []
  const distal: SDF[] = []
  const knuckles: SDF[] = []
  for (const [ka, c, s] of fingersDef) {
    const r = s < 0.9 ? 0.9 : 1
    const k1 = handPt(ka, 0, c)
    const k2 = handPt(ka + 0.003 * s, -0.038 * s, c)
    const k3 = handPt(ka + 0.003 * s - 0.027 * s, -0.04 * s, c)
    const k4 = handPt(ka + 0.003 * s - 0.036 * s, -0.026 * s, c)
    knuckles.push(sphere(handPt(ka - 0.002, 0.008, c), 0.0105 * r))
    proximal.push(roundCone(k1, k2, 0.0102 * r, 0.0094 * r))
    distal.push(roundCone(k2, k3, 0.0094 * r, 0.0087 * r), roundCone(k3, k4, 0.0087 * r, 0.008 * r))
  }
  const thumbMeta = roundCone(handPt(0.015, -0.004, 0.032), handPt(0.05, -0.02, 0.045), 0.014, 0.012)
  const thumbProx = roundCone(handPt(0.05, -0.02, 0.045), handPt(0.07, -0.046, 0.03), 0.012, 0.011)
  const thumbDist = roundCone(handPt(0.07, -0.046, 0.03), handPt(0.078, -0.05, 0.008), 0.011, 0.0095)
  const thenar = ellipsoid(handPt(0.035, -0.014, 0.03), [0.028, 0.014, 0.018], ARM_BASIS)
  const hypothenar = ellipsoid(handPt(0.045, -0.012, -0.03), [0.03, 0.01, 0.012], ARM_BASIS)

  const fingers = union([...proximal, ...distal], 0.0025)
  const knuckleSet = union(knuckles, 0)
  const palmSet = union([palm, thenar, hypothenar, thumbMeta], 0.01)
  const thumb = union([thumbProx, thumbDist], 0.003)

  const hand: SDF = bounded(
    (x, y, z) => {
      const along = alongWrist(x, y, z)
      // forearm stub (same surface as the body's arm), ends inside the glove cuff
      let d = Math.max(arm(x, y, z), -0.055 - along)
      d = smin(d, palmSet(x, y, z), 0.012)
      d = smin(d, knuckleSet(x, y, z), 0.006)
      d = smin(d, fingers(x, y, z), 0.005)
      return smin(d, thumb(x, y, z), 0.004)
    },
    handPt(0.03, -0.01, 0),
    0.12,
  )
  const bare = union([...distal, thumbDist], 0)
  return { hand, bareFingers: bare }
}

export const ARM_AXES = ARM_BASIS
