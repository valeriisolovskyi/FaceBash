/**
 * Clothing + hair sculpts. Every garment is derived from the body SDF
 * (offset outward and clipped to a region), so it always fits the body and
 * stays a separate mesh with its own material.
 */
import { HEAD_CENTER } from '../rig'
import { alongWrist, handPt, ARM_AXES, type BodyParts, type HeadParts } from './anatomy'
import { smoothstep } from './math'
import { fbm, vnoise } from './noise'
import { bounded, ellipsoid, roundBox, roundCone, smin, symX, union, type SDF } from './sdf'

const gauss = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))

// ---------------------------------------------------------------------------
// Tank top
// ---------------------------------------------------------------------------
export function buildTankTop(base: BodyParts): SDF {
  const neckHole = ellipsoid([0, 1.52, 0.03], [0.085, 0.1, 0.14])
  const armHole = symX(ellipsoid([0.22, 1.42, -0.01], [0.09, 0.11, 0.14]))
  const { torso, armL, armR } = base
  return bounded(
    (x, y, z) => {
      const t = torso(x, y, z)
      const a = x >= 0 ? armL(x, y, z) : armR(x, y, z)
      const f = smin(t, a, 0.035)
      let region = 0.985 - y
      region = Math.max(region, -neckHole(x, y, z))
      region = Math.max(region, -armHole(x, y, z))
      // cut where the arm owns the surface, but never across the back/chest
      const ax = Math.abs(x)
      region = Math.max(region, (t - a) * 0.5 - 0.03 * (1 - smoothstep(0.13, 0.2, ax)))
      // slightly looser + soft horizontal folds where it tucks into the pants
      // bloused above the belt, pulled tight where it tucks into the pants
      const tuck = smoothstep(1.2, 1.07, y) * smoothstep(1.035, 1.06, y)
      let off = 0.0035 + 0.006 * tuck
      off += tuck * 0.0025 * (0.5 + 0.5 * Math.sin(y * 210 + 6 * vnoise(x * 18, y * 6, z * 18)))
      off += 0.0015 * gauss(region, 0, 0.006) // hem lip
      return Math.max(f - off, region)
    },
    [0, 1.25, -0.01],
    0.36,
  )
}

// ---------------------------------------------------------------------------
// Cargo pants
// ---------------------------------------------------------------------------
export function buildPants(base: BodyParts): SDF {
  const { torso, legL, legR } = base
  const pocket = symX(
    union(
      [
        roundBox([0.183, 0.64, 0.006], [0.013, 0.075, 0.062], 0.01),
        roundBox([0.19, 0.708, 0.006], [0.009, 0.016, 0.066], 0.005),
      ],
      0.004,
    ),
  )
  return bounded(
    (x, y, z) => {
      const t = torso(x, y, z)
      const f = Math.min(smin(t, legL(x, y, z), 0.045), smin(t, legR(x, y, z), 0.045))
      let off = 0.009
      off += 0.011 * smoothstep(0.98, 0.9, y) // loose from the hips down
      off += 0.003 * smoothstep(0.6, 0.45, y)
      off += 0.013 * gauss(y, 0.275, 0.03) // bloused over the boots
      off -= 0.02 * smoothstep(0.26, 0.21, y) // tucked into the boots
      off += 0.003 * smoothstep(0.995, 1.005, y) // waistband
      // fabric folds: knees, crotch and around the boot tops
      const fold =
        0.005 * (fbm(x * 30, y * 9, z * 30) - 0.5) +
        0.0025 *
          Math.sin(y * 120 + 10 * vnoise(x * 12, y * 3, z * 12)) *
          (gauss(y, 0.5, 0.07) + gauss(y, 0.82, 0.05) + gauss(y, 0.3, 0.06))
      let d = f - Math.max(off + fold, 0.004)
      d = smin(d, pocket(x, y, z), 0.006)
      const region = Math.max(y - 1.035, 0.205 - y)
      return Math.max(d, region)
    },
    [0, 0.62, 0],
    0.55,
  )
}

// ---------------------------------------------------------------------------
// Belt (strap only; the metal buckle is a separate rigid mesh)
// ---------------------------------------------------------------------------
export const BELT_Y = 1.012
export function buildBelt(base: BodyParts): SDF {
  const { torso } = base
  return bounded(
    (x, y, z) => Math.max(torso(x, y, z) - 0.019, Math.abs(y - BELT_Y) - 0.0175),
    [0, BELT_Y, 0],
    0.24,
  )
}

// ---------------------------------------------------------------------------
// Boots (left; right mirrored)
// ---------------------------------------------------------------------------
export function buildBootL(): SDF {
  const shaft = roundCone([0.105, 0.09, -0.025], [0.104, 0.255, -0.012], 0.05, 0.056)
  const foot = ellipsoid([0.108, 0.058, 0.045], [0.052, 0.052, 0.125])
  const toe = ellipsoid([0.11, 0.045, 0.128], [0.048, 0.04, 0.065])
  const heel = ellipsoid([0.105, 0.055, -0.055], [0.046, 0.055, 0.05])
  const upper = union([shaft, foot, toe, heel], 0.03)
  // outsole: rounded slab following the foot outline
  const outline = (x: number, z: number) => {
    const he = Math.sqrt(((x - 0.106) / 0.05) ** 2 + ((z + 0.055) / 0.065) ** 2) - 1
    const fo = Math.sqrt(((x - 0.11) / 0.058) ** 2 + ((z - 0.09) / 0.1) ** 2) - 1
    return smin(he, fo, 0.4) * 0.05
  }
  return bounded(
    (x, y, z) => {
      let d = Math.max(upper(x, y, z), y - 0.25)
      // lacing ridges over the instep
      const instep = gauss(x, 0.108, 0.018) * smoothstep(0.03, 0.09, z) * smoothstep(0.17, 0.11, z)
      d -= 0.0018 * instep * Math.max(0, Math.cos(z * 2 * Math.PI * 55))
      const sole = Math.max(Math.abs(y - 0.016) - 0.016, outline(x, z) - 0.004)
      d = smin(d, sole, 0.006)
      return Math.max(d, -y)
    },
    [0.107, 0.12, 0.04],
    0.24,
  )
}

// ---------------------------------------------------------------------------
// Fingerless glove (left; right mirrored)
// ---------------------------------------------------------------------------
export function buildGloveL(hand: SDF, bareFingers: SDF): SDF {
  const knucklePad = roundBox(handPt(0.1, -0.016, 0), [0.013, 0.024, 0.047], 0.009, ARM_AXES)
  return bounded(
    (x, y, z) => {
      let d = smin(hand(x, y, z) - 0.0045, knucklePad(x, y, z), 0.006)
      const along = alongWrist(x, y, z)
      d -= 0.0015 * gauss(along, -0.045, 0.008) // elastic cuff rib
      let region = -0.06 - along
      region = Math.max(region, -(bareFingers(x, y, z) - 0.0025))
      return Math.max(d, region)
    },
    handPt(0.03, -0.01, 0),
    0.12,
  )
}

// ---------------------------------------------------------------------------
// Hair + headband
// ---------------------------------------------------------------------------
const [HX, HY, HZ] = HEAD_CENTER
export function buildHair(head: HeadParts): SDF {
  const earZone = symX(ellipsoid([HX + 0.075, HY - 0.004, HZ - 0.008], [0.032, 0.045, 0.035]))
  const sideburn = symX(roundBox([HX + 0.071, HY + 0.008, HZ + 0.02], [0.012, 0.022, 0.008], 0.004))
  return bounded(
    (x, y, z) => {
      const ly = y - HY,
        lz = z - HZ
      const hairline = lz > 0 ? 0.04 + 0.3 * lz : 0.04 + 1.05 * lz
      let region = hairline - ly
      region = Math.max(region, -earZone(x, y, z))
      region = Math.min(region, sideburn(x, y, z))
      const top = smoothstep(0.02, 0.1, ly)
      // short textured crop, swept back: streaky clumps
      const streak = fbm(x * 55, ly * 55, lz * 16, 3) - 0.5
      const off = 0.0045 + 0.008 * top + 0.006 * streak * smoothstep(-0.02, 0.06, ly)
      return Math.max(head.head(x, y, z) - off, region)
    },
    [HX, HY + 0.03, HZ - 0.01],
    0.14,
  )
}

export function buildHeadband(head: HeadParts, hair: SDF): SDF {
  const knot = ellipsoid([HX, HY + 0.026, HZ - 0.112], [0.017, 0.015, 0.011])
  const tails = symX(
    ellipsoid([HX + 0.013, HY - 0.018, HZ - 0.125], [0.012, 0.042, 0.0035], [
      [Math.cos(0.15), Math.sin(0.15), 0],
      [-Math.sin(0.15) * Math.cos(0.4), Math.cos(0.15) * Math.cos(0.4), Math.sin(0.4)],
      [Math.sin(0.15) * Math.sin(0.4), -Math.cos(0.15) * Math.sin(0.4), Math.cos(0.4)],
    ]),
  )
  return bounded(
    (x, y, z) => {
      const ly = y - HY,
        lz = z - HZ
      const yc = 0.035 + 0.12 * lz
      const shell = Math.min(head.head(x, y, z) - 0.0025, hair(x, y, z)) - 0.0055
      let d = Math.max(shell, Math.abs(ly - yc) - 0.0125)
      d = smin(d, knot(x, y, z), 0.004)
      return smin(d, tails(x, y, z), 0.003)
    },
    [HX, HY + 0.0, HZ - 0.03],
    0.16,
  )
}

/** Everything that can occlude light, for baking ambient occlusion. */
export function buildOccluder(parts: SDF[]): SDF {
  return (x, y, z) => {
    let d = Infinity
    for (const p of parts) {
      const v = p(x, y, z)
      if (v < d) d = v
    }
    return d
  }
}

