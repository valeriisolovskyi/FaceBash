/**
 * Applies a prepared face photo to a fighter's 3D head.
 *
 * The head mesh carries frontal face-frame UVs (see FACE_UV in rig.ts) and a
 * per-vertex `faceMask`, so the photo is sampled *on the head surface* and
 * blended over the painted skin only on the face; hair, ears, neck and the
 * back of the head keep the original material. The eyeballs (separate
 * meshes) get the same projection so photo eyes line up with the sockets.
 */
import {
  BufferAttribute,
  CanvasTexture,
  ClampToEdgeWrapping,
  MeshPhysicalMaterial,
  SRGBColorSpace,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Texture,
} from 'three'
import { FACE_UV, HEAD_CENTER, type V3 } from '../rig'
import type { FighterMaterials } from './materials'

export interface FacePhoto {
  /** Face texture laid out in FACE_UV space (2:3 portrait, alpha-feathered). */
  canvas: HTMLCanvasElement
  /** Average skin colour of the photo (linear RGB) to tint the body, or null. */
  skinTone: V3 | null
}

/** Adds face-frame UVs as `uv1` to an eyeball, from its rest-pose position. */
export function addEyeFaceUV(mesh: Mesh, restCenter: V3) {
  const pos = mesh.geometry.getAttribute('position')
  const uv1 = new Float32Array(pos.count * 2)
  const ry = mesh.rotation.y
  const c = Math.cos(ry),
    s = Math.sin(ry)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const wx = restCenter[0] + x * c + z * s
    const wy = restCenter[1] + y
    uv1[i * 2] = 0.5 + (wx - HEAD_CENTER[0]) / FACE_UV.width
    uv1[i * 2 + 1] = 0.5 + (wy - HEAD_CENTER[1] - FACE_UV.yOffset) / FACE_UV.height
  }
  mesh.geometry.setAttribute('uv1', new BufferAttribute(uv1, 2))
}

export class FaceMapper {
  private mats: FighterMaterials
  private eyes: Mesh[]
  private eyeMaterial: Material
  private baseSkin: V3
  private blank: Texture
  private faceTex: Texture | null = null
  private eyeTex: Texture | null = null
  private eyeFaceMat: MeshPhysicalMaterial | null = null

  constructor(mats: FighterMaterials, eyes: Mesh[], baseSkin: V3) {
    this.mats = mats
    this.eyes = eyes
    this.eyeMaterial = eyes[0].material as Material
    this.baseSkin = baseSkin
    this.blank = mats.face.faceMap.value
  }

  get active() {
    return this.faceTex !== null
  }

  apply(photo: FacePhoto) {
    this.release()
    const tex = new CanvasTexture(photo.canvas)
    tex.colorSpace = SRGBColorSpace
    tex.wrapS = tex.wrapT = ClampToEdgeWrapping
    tex.anisotropy = 4
    this.faceTex = tex
    this.mats.face.faceMap.value = tex
    this.mats.face.faceAmount.value = 1

    // eyes: same photo, sampled through the eyeball's face-frame UVs
    const eyeTex = tex.clone()
    eyeTex.channel = 1
    eyeTex.needsUpdate = true
    this.eyeTex = eyeTex
    this.eyeFaceMat = new MeshPhysicalMaterial({
      map: eyeTex,
      roughness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    })
    for (const e of this.eyes) e.material = this.eyeFaceMat

    // tint the rest of the skin towards the photo so neck/arms match the face
    const tint = (m: Material) => {
      const mat = m as MeshStandardMaterial
      if (!photo.skinTone) return mat.color.setRGB(1, 1, 1)
      const k = photo.skinTone.map((v, i) => {
        const ratio = Math.min(1.6, Math.max(0.55, v / Math.max(this.baseSkin[i], 1e-4)))
        return 1 + (ratio - 1) * 0.85
      })
      mat.color.setRGB(k[0], k[1], k[2])
    }
    tint(this.mats.skin)
    tint(this.mats.headSkin)
  }

  /** Restores the original painted face (fallback material state). */
  clear() {
    this.release()
    this.mats.face.faceMap.value = this.blank
    this.mats.face.faceAmount.value = 0
    for (const e of this.eyes) e.material = this.eyeMaterial
    ;(this.mats.skin as MeshStandardMaterial).color.setRGB(1, 1, 1)
    ;(this.mats.headSkin as MeshStandardMaterial).color.setRGB(1, 1, 1)
  }

  private release() {
    this.faceTex?.dispose()
    this.eyeTex?.dispose()
    this.eyeFaceMat?.dispose()
    this.faceTex = this.eyeTex = null
    this.eyeFaceMat = null
  }

  dispose() {
    this.clear()
    this.blank.dispose()
  }
}
