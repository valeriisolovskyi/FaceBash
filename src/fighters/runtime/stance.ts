/**
 * Procedural fighting stance driven through the skeleton: hips/spine are set
 * directly, arms and legs are solved with analytic two-bone IK so feet stay
 * planted and fists stay in guard while the body bounces. This is the same
 * bone setup a future AnimationMixer / mocap clip would drive.
 */
import { Euler, Matrix4, Quaternion, Vector3, type Bone, type Object3D } from 'three'
import { ARM_FWD, J, type BoneName, type V3 } from '../rig'

export interface StanceConfig {
  hipsDrop: number
  hipsYaw: number
  spineLean: number
  spineYaw: number
  chestLean: number
  chestYaw: number
  headPitch: number
  /** Ankle targets in root space and foot yaw. */
  feet: { L: { pos: V3; yaw: number }; R: { pos: V3; yaw: number } }
  /** Wrist targets in chest space, elbow pole directions (chest space). */
  hands: { L: { pos: V3; pole: V3 }; R: { pos: V3; pole: V3 } }
}

/** A target for one limb that blends over the stance by weight `w` (0..1). */
export interface LimbOverride {
  pos: V3
  w: number
}

/**
 * Per-frame additions on top of the idle stance, produced by gameplay
 * (movement gait, attacks, block). Hand targets are in chest space, foot
 * (ankle) targets in fighter-root space, angles in radians.
 */
export interface PoseLayer {
  hipsDrop?: number
  hipsYaw?: number
  lean?: number
  chestYaw?: number
  hands?: Partial<Record<'L' | 'R', LimbOverride>>
  feet?: Partial<Record<'L' | 'R', LimbOverride>>
  /**
   * Stepping cycle. phase 0..1 (left foot plants at 0, right at 0.5),
   * amount 0..1 blends the gait in, dir = local travel direction (x, z),
   * stride = half step length in metres. During each foot's stance half the
   * foot moves backwards at exactly the body speed, so it stays planted.
   */
  gait?: { phase: number; amount: number; dir: [number, number]; stride: number }
}

const EMPTY_LAYER: PoseLayer = {}

export const FIGHTING_STANCE: StanceConfig = {
  hipsDrop: 0.07,
  hipsYaw: -0.45,
  spineLean: 0.06,
  spineYaw: 0.1,
  chestLean: 0.07,
  chestYaw: 0.12,
  headPitch: 0.06,
  feet: {
    L: { pos: [0.11, J.ankle[1], 0.15], yaw: -0.25 },
    R: { pos: [-0.14, J.ankle[1], -0.2], yaw: -0.85 },
  },
  hands: {
    L: { pos: [0.05, 0.2, 0.3], pole: [0.5, -1, -0.1] },
    R: { pos: [-0.12, 0.22, 0.2], pole: [-0.5, -1, -0.2] },
  },
}

const sub = (a: V3, b: V3) => new Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2])

export class StancePoser {
  private bones: Record<BoneName, Bone>
  private root: Object3D
  private restLocal = new Map<Bone, Vector3>()
  private cfg: StanceConfig

  // scratch
  private q = new Quaternion()
  private q2 = new Quaternion()
  private m1 = new Matrix4()
  private m2 = new Matrix4()
  private e = new Euler()

  constructor(root: Object3D, bones: Record<BoneName, Bone>, cfg: StanceConfig = FIGHTING_STANCE) {
    this.root = root
    this.bones = bones
    this.cfg = cfg
    for (const b of Object.values(bones)) this.restLocal.set(b, b.position.clone())
  }

  /** Position of an object in root space. */
  private rootPos(o: Object3D, out = new Vector3()) {
    o.getWorldPosition(out)
    return this.root.worldToLocal(out)
  }

  /** Rotation of an object relative to the root. */
  private rootQuat(o: Object3D, out = new Quaternion()) {
    o.getWorldQuaternion(out)
    this.root.getWorldQuaternion(this.q2)
    return out.premultiply(this.q2.invert())
  }

  /** Sets a bone so its root-space rotation equals `q`. */
  private setRootQuat(bone: Bone, q: Quaternion) {
    const parentQ = this.rootQuat(bone.parent!, new Quaternion())
    bone.quaternion.copy(parentQ.invert().multiply(q))
    bone.updateMatrixWorld(true)
  }

  /** Rotation taking rest frame (dRest, bendRest) to (d, bend). */
  private alignFrame(dRest: Vector3, bendRest: Vector3, d: Vector3, bend: Vector3, out: Quaternion) {
    const bR = bendRest.clone().addScaledVector(dRest, -bendRest.dot(dRest)).normalize()
    const nR = new Vector3().crossVectors(dRest, bR)
    const b = bend.clone().addScaledVector(d, -bend.dot(d))
    if (b.lengthSq() < 1e-8) b.copy(bR)
    b.normalize()
    const n = new Vector3().crossVectors(d, b)
    this.m1.makeBasis(dRest, bR, nR)
    this.m2.makeBasis(d, b, n)
    this.m2.multiply(this.m1.transpose())
    return out.setFromRotationMatrix(this.m2)
  }

  /** Classic analytic two-bone IK; returns [mid, end] positions. */
  private solveTwoBone(a: Vector3, target: Vector3, l1: number, l2: number, pole: Vector3) {
    const dir = target.clone().sub(a)
    const D = Math.min(Math.max(dir.length(), Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4)
    dir.normalize()
    const end = a.clone().addScaledVector(dir, D)
    const along = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
    const h = Math.sqrt(Math.max(l1 * l1 - along * along, 0))
    const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize()
    const mid = a.clone().addScaledVector(dir, along).addScaledVector(p, h)
    return [mid, end] as const
  }

  private solveLimb(
    upper: Bone,
    lower: Bone,
    rest: [V3, V3, V3],
    target: Vector3,
    pole: Vector3,
    bendRest: Vector3,
  ) {
    const [p0, p1, p2] = rest
    const restD1 = sub(p1, p0)
    const restD2 = sub(p2, p1)
    const l1 = restD1.length(),
      l2 = restD2.length()
    restD1.normalize()
    restD2.normalize()
    const a = this.rootPos(upper)
    const [mid, end] = this.solveTwoBone(a, target, l1, l2, pole)
    const d1 = mid.clone().sub(a).normalize()
    const d2 = end.clone().sub(mid).normalize()
    const qU = this.alignFrame(restD1, bendRest, d1, d2, new Quaternion())
    this.setRootQuat(upper, qU)
    // keep the hinge axis: lower bend dir = n1 x d2
    const bR = bendRest.clone().addScaledVector(restD1, -bendRest.dot(restD1)).normalize()
    const n1 = new Vector3().crossVectors(restD1, bR).applyQuaternion(qU)
    const qL = this.alignFrame(restD2, bendRest, d2, new Vector3().crossVectors(n1, d2), new Quaternion())
    this.setRootQuat(lower, qL)
    return { d2, qL }
  }

  apply(t: number, layer: PoseLayer = EMPTY_LAYER) {
    const c = this.cfg
    const b = this.bones
    for (const bone of Object.values(b)) {
      bone.position.copy(this.restLocal.get(bone)!)
      bone.quaternion.identity()
    }
    const bob = 0.5 + 0.5 * Math.sin(t * 2.6)
    const sway = Math.sin(t * 1.3)
    const gait = layer.gait ?? { phase: 0, amount: 0, dir: [0, 1] as [number, number], stride: 0 }
    // body dips slightly as each foot plants (twice per cycle)
    const stepBob = 0.01 * gait.amount * (0.5 + 0.5 * Math.cos(gait.phase * Math.PI * 4))
    const lean = layer.lean ?? 0

    b.hips.position.y -= c.hipsDrop + 0.014 * bob * (1 - gait.amount) + stepBob + (layer.hipsDrop ?? 0)
    b.hips.position.x += 0.01 * sway
    b.hips.rotation.set(0.03, c.hipsYaw + 0.02 * sway + (layer.hipsYaw ?? 0), 0.01 * sway)
    b.spine.rotation.set(c.spineLean + 0.01 * bob + lean * 0.5 + 0.03 * gait.amount * gait.dir[1], c.spineYaw, 0)
    b.chest.rotation.set(
      c.chestLean + 0.012 * bob + lean * 0.5,
      c.chestYaw - 0.015 * sway + (layer.chestYaw ?? 0),
      0,
    )
    b.shoulder_L.rotation.set(0, -0.14, 0.1)
    b.shoulder_R.rotation.set(0, 0.14, -0.1)
    this.root.updateMatrixWorld(true)

    // ---- legs ----
    for (const s of ['L', 'R'] as const) {
      const f = c.feet[s]
      const sign = s === 'L' ? 1 : -1
      const m = (v: V3): V3 => [v[0] * sign, v[1], v[2]]
      const target = new Vector3(...f.pos)
      // stepping: stance half = foot slides back linearly (planted on the
      // ground while the body moves), swing half = lift and reach forward
      if (gait.amount > 0 && gait.stride > 0) {
        const p = (gait.phase + (s === 'L' ? 0 : 0.5)) % 1
        let off: number, lift: number
        if (p < 0.5) {
          off = 1 - 4 * p
          lift = 0
        } else {
          const u = (p - 0.5) * 2
          off = -1 + 2 * (u * u * (3 - 2 * u))
          lift = Math.sin(Math.PI * u)
        }
        const a = gait.stride * off * gait.amount
        target.x += gait.dir[0] * a
        target.z += gait.dir[1] * a
        target.y += 0.05 * lift * gait.amount
      }
      const ov = layer.feet?.[s]
      if (ov && ov.w > 0) target.lerp(new Vector3(...ov.pos), ov.w)
      const pole = new Vector3(Math.sin(f.yaw) + 0.3 * sign, 0, Math.cos(f.yaw))
      this.solveLimb(
        b[`upperLeg_${s}`],
        b[`lowerLeg_${s}`],
        [m(J.hip), m(J.knee), m(J.ankle)],
        target,
        pole,
        new Vector3(0, 0, -1),
      )
      this.setRootQuat(b[`foot_${s}`], this.q.setFromEuler(this.e.set(0, f.yaw, 0)))
    }

    // ---- arms ----
    const chestQ = this.rootQuat(b.chest)
    for (const s of ['L', 'R'] as const) {
      const h = c.hands[s]
      const sign = s === 'L' ? 1 : -1
      const m = (v: V3): V3 => [v[0] * sign, v[1], v[2]]
      const lift = 0.008 * Math.sin(t * 2.6 + (s === 'L' ? 0.6 : 0))
      const local = new Vector3(h.pos[0], h.pos[1] + lift, h.pos[2])
      const ov = layer.hands?.[s]
      if (ov && ov.w > 0) local.lerp(new Vector3(...ov.pos), ov.w)
      const target = b.chest.localToWorld(local)
      this.root.worldToLocal(target)
      const pole = new Vector3(...h.pole).applyQuaternion(chestQ)
      const { d2, qL } = this.solveLimb(
        b[`upperArm_${s}`],
        b[`lowerArm_${s}`],
        [m(J.shoulder), m(J.elbow), m(J.wrist)],
        target,
        pole,
        new Vector3(...ARM_FWD),
      )
      // fist: aligned with the forearm, rolled so the thumb side faces up/in
      const restD = sub(m(J.wrist), m(J.elbow)).normalize()
      const thumbHint = new Vector3(-0.35 * sign, 1, 0.2).applyQuaternion(chestQ)
      const qH = this.alignFrame(restD, new Vector3(...ARM_FWD), d2, thumbHint, new Quaternion())
      // share half of the roll with the forearm to avoid wrist candy-wrapping
      const qHalf = qL.clone().slerp(qH, 0.5)
      this.setRootQuat(b[`lowerArm_${s}`], qHalf)
      this.setRootQuat(b[`hand_${s}`], qH)
    }

    // ---- neck/head: keep eyes on the opponent ----
    const headTarget = this.q.setFromEuler(this.e.set(c.headPitch, -0.08, 0))
    const neckQ = this.rootQuat(b.chest).slerp(headTarget, 0.5)
    this.setRootQuat(b.neck, neckQ)
    this.setRootQuat(b.head, headTarget)
  }
}
