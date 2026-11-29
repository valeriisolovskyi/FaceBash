/**
 * Applies a prepared (landmark-aligned, delit) face texture to the head.
 *
 * The head mesh carries frontal face-frame UVs (FACE_UV in rig.ts); the
 * texture produced by faceFit.ts is already warped into that UV layout, so
 * eyes, nose and mouth land on the sculpted features. Eyeballs (separate
 * meshes) sample the same texture through their own face-frame UVs.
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

export interface FaceTexture {
  /** sRGB face texture in FACE_UV layout (512x768, alpha = face outline). */
  canvas: HTMLCanvasElement
  /** Linear skin albedo of the person, or null to keep the costume skin. */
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

  apply(face: FaceTexture) {
    this.release()
    const tex = new CanvasTexture(face.canvas)
    tex.colorSpace = SRGBColorSpace
    tex.wrapS = tex.wrapT = ClampToEdgeWrapping
    tex.anisotropy = 4
    this.faceTex = tex
    this.mats.face.faceMap.value = tex
    this.mats.face.faceAmount.value = 1

    const eyeTex = tex.clone()
    eyeTex.channel = 1
    eyeTex.needsUpdate = true
    this.eyeTex = eyeTex
    this.eyeFaceMat = new MeshPhysicalMaterial({ map: eyeTex, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 })
    for (const e of this.eyes) e.material = this.eyeFaceMat

    // body skin takes the person's skin albedo so face, neck and arms match
    const tone = face.skinTone ?? this.baseSkin
    this.mats.face.faceSkin.value.setRGB(tone[0], tone[1], tone[2])
    const k = tone.map((v, i) => Math.min(2.5, Math.max(0.35, v / Math.max(this.baseSkin[i], 1e-4))))
    ;(this.mats.skin as MeshStandardMaterial).color.setRGB(k[0], k[1], k[2])
  }

  /** Restores the original painted face (fallback material state). */
  clear() {
    this.release()
    this.mats.face.faceMap.value = this.blank
    this.mats.face.faceAmount.value = 0
    this.mats.face.faceSkin.value.setRGB(...this.baseSkin)
    for (const e of this.eyes) e.material = this.eyeMaterial
    ;(this.mats.skin as MeshStandardMaterial).color.setRGB(1, 1, 1)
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
