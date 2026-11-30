/**
 * Turns generated mesh data into a three.js fighter: one shared Skeleton,
 * one SkinnedMesh per garment/body part, plus rigid attachments (eyes,
 * belt buckle) parented to bones.
 */
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { FighterDefinition } from '../definitions'
import type { FighterMeshData } from '../procedural/buildFighter'
import { BONES, EYE_OFFSET, EYE_RADIUS, HEAD_CENTER, J, type BoneName } from '../rig'
import { hexToLinear } from '../procedural/math'
import {
  FaceFitter,
  type FaceFitContext,
  type FaceFitOptions,
  type FaceFitResult,
  type FaceView,
} from './faceFit'
import { addEyeFaceUV, FaceMapper } from './faceMapping'
import type { LookChange, LookSlot } from '../../app/catalog'
import { createFighterMaterials, disposeMaterials, type TintUniforms } from './materials'
import { StancePoser, type PoseLayer } from './stance'

export interface FighterInstance {
  root: Group
  bones: Record<BoneName, Bone>
  skeleton: Skeleton
  /** Poses the skeleton: idle stance plus an optional gameplay layer. */
  update(time: number, layer?: PoseLayer): void
  /** Reconstructs the face from scanned views (texture + head shape + skin tone). */
  fitFace(views: FaceView[], opts: FaceFitOptions, ctx: FaceFitContext): Promise<FaceFitResult>
  /** Restores the original face, head shape and skin. */
  resetFace(): void
  /** Applies costume looks (recolour / hide parts). */
  setLooks(looks: Partial<Record<LookSlot, LookChange>>): void
  dispose(): void
}

export function createFighter(data: FighterMeshData, def: FighterDefinition): FighterInstance {
  const root = new Group()
  root.name = def.id

  // ---- skeleton -------------------------------------------------------------
  const bones = {} as Record<BoneName, Bone>
  for (const b of BONES) {
    const bone = new Bone()
    bone.name = b.name
    const parent = b.parent ? BONES.find((p) => p.name === b.parent)!.pos : [0, 0, 0]
    bone.position.set(b.pos[0] - parent[0], b.pos[1] - parent[1], b.pos[2] - parent[2])
    bones[b.name] = bone
    if (b.parent) bones[b.parent].add(bone)
  }
  root.add(bones.hips)
  root.updateMatrixWorld(true)
  const skeleton = new Skeleton(BONES.map((b) => bones[b.name]))

  // ---- skinned parts --------------------------------------------------------
  const materials = createFighterMaterials(def.costume.palette)
  const geometries: BufferGeometry[] = []
  for (const part of data.parts) {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(part.positions, 3))
    g.setAttribute('normal', new BufferAttribute(part.normals, 3))
    g.setAttribute('color', new BufferAttribute(part.colors, 3))
    g.setAttribute('skinIndex', new BufferAttribute(part.skinIndex, 4))
    g.setAttribute('skinWeight', new BufferAttribute(part.skinWeight, 4))
    if (part.uvs) g.setAttribute('uv', new BufferAttribute(part.uvs, 2))
    if (part.faceMask) g.setAttribute('faceMask', new BufferAttribute(part.faceMask, 1))
    if (part.ao) g.setAttribute('ao', new BufferAttribute(part.ao, 1))
    g.setIndex(new BufferAttribute(part.indices, 1))
    g.computeBoundingSphere()
    geometries.push(g)
    const mesh = new SkinnedMesh(g, materials[part.material])
    mesh.name = part.name
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    root.add(mesh)
    mesh.bind(skeleton, mesh.matrixWorld)
  }

  // ---- rigid attachments ----------------------------------------------------
  const eyes: Mesh[] = []
  for (const sx of [1, -1]) {
    const eyeGeo = new SphereGeometry(EYE_RADIUS, 32, 24)
    geometries.push(eyeGeo)
    const eye = new Mesh(eyeGeo, materials.eye)
    eye.name = sx > 0 ? 'eye_L' : 'eye_R'
    eye.rotation.y = -Math.PI / 2 // texture centre (u=0.5) faces +Z
    const rest: [number, number, number] = [
      HEAD_CENTER[0] + EYE_OFFSET[0] * sx,
      HEAD_CENTER[1] + EYE_OFFSET[1],
      HEAD_CENTER[2] + EYE_OFFSET[2],
    ]
    eye.position.set(rest[0] - J.head[0], rest[1] - J.head[1], rest[2] - J.head[2])
    addEyeFaceUV(eye, rest)
    bones.head.add(eye)
    eyes.push(eye)
  }
  const faceMapper = new FaceMapper(materials, eyes, hexToLinear(def.costume.palette.skin))
  const meshByName = (n: string) => root.children.find((c) => c.name === n) as Mesh
  const faceFitter = new FaceFitter(
    meshByName('head'),
    [meshByName('hair'), meshByName('headband')],
    eyes,
    faceMapper,
  )
  const buckleGeo = new RoundedBoxGeometry(0.062, 0.046, 0.012, 2, 0.004)
  geometries.push(buckleGeo)
  const buckle = new Mesh(buckleGeo, materials.buckle)
  const [bx, by, bz] = data.anchors.buckle
  buckle.position.set(bx - J.hips[0], by - J.hips[1], bz + 0.004 - J.hips[2])
  buckle.castShadow = true
  bones.hips.add(buckle)

  // ---- costume looks: recolour / hide parts without regenerating geometry ----
  const pal = def.costume.palette
  const lum = (hex: string) => {
    const [r, g, b] = hexToLinear(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const SLOT_MATERIAL: Record<Exclude<LookSlot, 'buckle'>, { mat: keyof typeof materials; base: string }> = {
    top: { mat: 'top', base: pal.top },
    pants: { mat: 'pants', base: pal.pants },
    belt: { mat: 'belt', base: pal.belt },
    boots: { mat: 'boots', base: pal.boots },
    gloves: { mat: 'gloves', base: pal.gloves },
    headband: { mat: 'headband', base: pal.headband },
    hair: { mat: 'hair', base: pal.hair },
  }
  const setLooks = (looks: Partial<Record<LookSlot, LookChange>>) => {
    for (const [slot, { mat, base }] of Object.entries(SLOT_MATERIAL)) {
      const tint = (materials[mat] as Material).userData.tint as TintUniforms | undefined
      if (!tint) continue
      const color = looks[slot as LookSlot]?.color
      tint.tintAmount.value = color ? 1 : 0
      if (color) {
        const [r, g, b] = hexToLinear(color)
        tint.tintColor.value.setRGB(r, g, b)
        tint.tintBaseLum.value = Math.max(lum(base), 1e-3)
      }
    }
    const band = meshByName('headband')
    if (band) band.visible = !looks.headband?.hidden
    materials.buckle.color.set(looks.buckle?.color ?? pal.buckle)
  }

  const poser = new StancePoser(root, bones)
  poser.apply(0)

  return {
    root,
    bones,
    skeleton,
    update: (t, layer) => poser.apply(t, layer),
    setLooks,
    fitFace: (views, opts, ctx) => faceFitter.fit(views, opts, ctx),
    resetFace: () => faceFitter.reset(),
    dispose() {
      faceFitter.dispose()
      faceMapper.dispose()
      geometries.forEach((g) => g.dispose())
      disposeMaterials(materials)
      skeleton.dispose()
    },
  }
}
