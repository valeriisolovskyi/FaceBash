/**
 * PBR materials for fighter parts. Geometry carries painted colour + baked
 * AO in vertex colours; a small tiling "detail" texture adds micro-relief
 * (skin pores, knit, twill, leather grain) via triplanar mapping in the
 * rest-pose space, so it sticks to the surface while the skeleton animates.
 */
import {
  CanvasTexture,
  Color,
  DataTexture,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  type Material,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import type { CostumePalette } from '../definitions'
import type { MaterialSlot } from '../procedural/buildFighter'
import { hexToLinear } from '../procedural/math'
import { fbm, vnoise } from '../procedural/noise'

type Pattern = 'skin' | 'knit' | 'twill' | 'leather' | 'hair'
const SIZE = 128

function makeDetailTexture(pattern: Pattern): DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4)
  const tile = (fx: number, fy: number, freq: number) => {
    // seamless tiling noise via 4-way blend
    const a = fbm(fx * freq, fy * freq, 0.5, 3)
    const b = fbm((fx - 1) * freq, fy * freq, 0.5, 3)
    const c = fbm(fx * freq, (fy - 1) * freq, 0.5, 3)
    const d = fbm((fx - 1) * freq, (fy - 1) * freq, 0.5, 3)
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
  }
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE,
        v = y / SIZE
      let h = 0.5
      switch (pattern) {
        case 'skin': {
          const pores = vnoise(x * 0.9, y * 0.9, 3.1)
          h = 0.55 + 0.25 * (tile(u, v, 6) - 0.5) - 0.35 * Math.max(0, pores - 0.72)
          break
        }
        case 'knit':
          h = 0.5 + 0.32 * Math.sin(u * Math.PI * 2 * 24) + 0.15 * (tile(u, v, 20) - 0.5)
          break
        case 'twill':
          h = 0.5 + 0.3 * Math.sin((u + v) * Math.PI * 2 * 20) + 0.2 * (tile(u, v, 24) - 0.5)
          break
        case 'leather': {
          const n = tile(u, v, 10)
          h = 0.5 + 0.5 * (n - 0.5) - 0.3 * Math.max(0, Math.abs(n - 0.5) < 0.03 ? 1 : 0)
          break
        }
        case 'hair':
          h = 0.5 + 0.45 * (vnoise(x * 1.7, 0.3, 0) - 0.5) + 0.2 * (tile(u, v, 8) - 0.5)
          break
      }
      const b = Math.max(0, Math.min(255, Math.round(h * 255)))
      data.set([b, b, b, 255], (y * SIZE + x) * 4)
    }
  const tex = new DataTexture(data, SIZE, SIZE, RGBAFormat)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.minFilter = LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

const textures = new Map<Pattern, DataTexture>()
const detailTexture = (p: Pattern) => {
  let t = textures.get(p)
  if (!t) textures.set(p, (t = makeDetailTexture(p)))
  return t
}

interface DetailOptions {
  pattern: Pattern
  /** Tiles per metre. */
  scale: number
  color: number
  roughness: number
  bump: number
}

const VERT_DECL = /* glsl */ `
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
`
const FRAG_DECL = /* glsl */ `
uniform sampler2D detailMap;
uniform float detailScale;
uniform float detailColor;
uniform float detailRough;
uniform float detailBump;
uniform vec3 tintColor;
uniform float tintAmount;
uniform float tintBaseLum;
uniform vec3 fbRimColor;
uniform float fbRimStrength;
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
float fbSampleDetail() {
  vec3 w = pow(abs(normalize(vDetailNormal)), vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vDetailPos * detailScale;
  return texture2D(detailMap, p.zy).r * w.x + texture2D(detailMap, p.xz).r * w.y + texture2D(detailMap, p.xy).r * w.z;
}
vec3 fbPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 vSigmaX = normalize(dFdx(surf_pos));
  vec3 vSigmaY = normalize(dFdy(surf_pos));
  vec3 R1 = cross(vSigmaY, surf_norm);
  vec3 R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDir;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`

type ShaderHook = (shader: WebGLProgramParametersWithUniforms) => void

/**
 * Arcade rim light shared by every fighter material: a fresnel edge in the
 * arena's rim colour so the fighters read clearly against a busy backdrop.
 */
export const fighterRim = {
  color: { value: new Color('#ffb27a') },
  strength: { value: 0.35 },
}
const RIM_APPLY = /* glsl */ `
#include <emissivemap_fragment>
{
  float fbRim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  totalEmissiveRadiance += fbRimColor * pow(fbRim, 3.0) * fbRimStrength;
}
`

export interface TintUniforms {
  tintColor: { value: Color }
  tintAmount: { value: number }
  /** Luminance of the costume's original colour (relative brightness reference). */
  tintBaseLum: { value: number }
}

const TINT_APPLY = /* glsl */ `
if (tintAmount > 0.5) {
  float fbLum = dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = tintColor * clamp(fbLum / tintBaseLum, 0.0, 2.2) * (1.0 + (fbDetail - 0.5) * detailColor);
}
`

function withDetail<T extends MeshStandardMaterial>(
  mat: T,
  opts: DetailOptions,
  extra?: { key: string; hook: ShaderHook },
): T {
  if (extra) mat.customProgramCacheKey = () => extra.key
  // per-material recolour (costumes): keeps the painted light/dark structure
  const tint: TintUniforms = {
    tintColor: { value: new Color(1, 1, 1) },
    tintAmount: { value: 0 },
    tintBaseLum: { value: 0.2 },
  }
  mat.userData.tint = tint
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    extra?.hook(shader)
    Object.assign(shader.uniforms, tint)
    shader.uniforms.fbRimColor = fighterRim.color
    shader.uniforms.fbRimStrength = fighterRim.strength
    shader.uniforms.detailMap = { value: detailTexture(opts.pattern) }
    shader.uniforms.detailScale = { value: opts.scale }
    shader.uniforms.detailColor = { value: opts.color }
    shader.uniforms.detailRough = { value: opts.roughness }
    shader.uniforms.detailBump = { value: opts.bump }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}`)
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvDetailPos = position;\nvDetailNormal = normal;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_DECL}`)
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nfloat fbDetail = fbSampleDetail();\ndiffuseColor.rgb *= 1.0 + (fbDetail - 0.5) * detailColor;',
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${TINT_APPLY}`)
      .replace('#include <emissivemap_fragment>', RIM_APPLY)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.0 + (fbDetail - 0.5) * detailRough), 0.04, 1.0);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = fbPerturb(-vViewPosition, normal, vec2(dFdx(fbDetail), dFdy(fbDetail)) * detailBump, faceDirection);',
      )
  }
  return mat
}

function makeIrisTexture(irisHex: string): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#e9e1d6'
  g.fillRect(0, 0, 512, 256)
  // faint veins toward the edges of the sclera
  const edge = g.createRadialGradient(256, 128, 60, 256, 128, 260)
  edge.addColorStop(0, 'rgba(0,0,0,0)')
  edge.addColorStop(1, 'rgba(170,80,70,0.35)')
  g.fillStyle = edge
  g.fillRect(0, 0, 512, 256)
  const iris = new Color(irisHex)
  const ir = g.createRadialGradient(256, 128, 8, 256, 128, 44)
  ir.addColorStop(0, `#${iris.clone().multiplyScalar(0.55).getHexString()}`)
  ir.addColorStop(0.55, `#${iris.getHexString()}`)
  ir.addColorStop(0.9, `#${iris.clone().multiplyScalar(0.6).getHexString()}`)
  ir.addColorStop(1, '#120a06')
  g.fillStyle = ir
  g.beginPath()
  g.arc(256, 128, 44, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = 'rgba(255,220,170,0.18)'
  g.lineWidth = 1
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2
    g.beginPath()
    g.moveTo(256 + Math.cos(a) * 16, 128 + Math.sin(a) * 16)
    g.lineTo(256 + Math.cos(a) * (36 + (i % 3) * 3), 128 + Math.sin(a) * (36 + (i % 3) * 3))
    g.stroke()
  }
  g.fillStyle = '#050403'
  g.beginPath()
  g.arc(256, 128, 15, 0, Math.PI * 2)
  g.fill()
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Uniforms that drive the photo face blend on the head material. */
export interface FaceUniforms {
  faceMap: { value: Texture }
  faceAmount: { value: number }
  /** Linear albedo of the mapped person's skin (the photo's delit mean). */
  faceSkin: { value: Color }
}

const FACE_VERT_DECL = /* glsl */ `
attribute float faceMask;
attribute float ao;
varying float vFaceMask;
varying float vAo;
varying vec2 vFaceUv;
`
const FACE_FRAG_DECL = /* glsl */ `
uniform sampler2D faceMap;
uniform float faceAmount;
uniform vec3 faceSkin;
varying float vFaceMask;
varying float vAo;
varying vec2 vFaceUv;
`
// With a mapped face the head's painted features (brows, lips, stubble) are
// dropped: the head becomes the person's skin albedo x geometric AO, and the
// delit, landmark-warped photo replaces it inside the face outline. Lighting
// then comes only from the scene, so the face is shaded by the 3D geometry.
const FACE_FRAG_APPLY = /* glsl */ `
#include <color_fragment>
if (faceAmount > 0.0) {
  vec4 photo = texture2D(faceMap, vFaceUv);
  float w = clamp(vFaceMask * photo.a, 0.0, 1.0);
  float detail = 1.0 + (fbDetail - 0.5) * detailColor;
  vec3 skin = faceSkin * vAo * detail;
  // the photo keeps some of its own crease shading, so apply AO only partly
  vec3 face = photo.rgb * mix(1.0, vAo, 0.45);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(skin, face, w), faceAmount);
}
`

function makeFaceHook(u: FaceUniforms): ShaderHook {
  return (shader) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${FACE_VERT_DECL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaceMask = faceMask;\nvAo = ao;\nvFaceUv = uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FACE_FRAG_DECL}`)
      .replace('#include <color_fragment>', FACE_FRAG_APPLY)
  }
}

export type FighterMaterials = Record<MaterialSlot, Material> & {
  eye: MeshPhysicalMaterial
  buckle: MeshStandardMaterial
  face: FaceUniforms
}

export function createFighterMaterials(palette: CostumePalette): FighterMaterials {
  const vc = { vertexColors: true }
  const skinParams = {
    ...vc,
    roughness: 0.56,
    sheen: 0.35,
    sheenRoughness: 0.45,
    sheenColor: new Color('#ff9378'),
    specularIntensity: 0.6,
  }
  const skinDetail: DetailOptions = { pattern: 'skin', scale: 22, color: 0.1, roughness: 0.25, bump: 0.35 }
  const blank = new DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1, RGBAFormat)
  blank.needsUpdate = true
  const [r, g, b] = hexToLinear(palette.skin)
  const face: FaceUniforms = {
    faceMap: { value: blank },
    faceAmount: { value: 0 },
    faceSkin: { value: new Color(r, g, b) },
  }
  return {
    face,
    skin: withDetail(new MeshPhysicalMaterial(skinParams), skinDetail),
    headSkin: withDetail(new MeshPhysicalMaterial(skinParams), skinDetail, {
      key: 'fighter-head-face',
      hook: makeFaceHook(face),
    }),
    hair: withDetail(new MeshStandardMaterial({ ...vc, roughness: 0.55 }), {
      pattern: 'hair',
      scale: 35,
      color: 0.6,
      roughness: 0.4,
      bump: 1.2,
    }),
    top: withDetail(new MeshStandardMaterial({ ...vc, roughness: 0.93 }), {
      pattern: 'knit',
      scale: 42,
      color: 0.12,
      roughness: 0.1,
      bump: 0.7,
    }),
    pants: withDetail(new MeshStandardMaterial({ ...vc, roughness: 0.86 }), {
      pattern: 'twill',
      scale: 48,
      color: 0.22,
      roughness: 0.15,
      bump: 0.6,
    }),
    belt: withDetail(new MeshStandardMaterial({ ...vc, roughness: 0.55 }), {
      pattern: 'leather',
      scale: 30,
      color: 0.25,
      roughness: 0.4,
      bump: 0.5,
    }),
    boots: withDetail(
      new MeshPhysicalMaterial({ ...vc, roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
      { pattern: 'leather', scale: 34, color: 0.22, roughness: 0.5, bump: 0.6 },
    ),
    gloves: withDetail(
      new MeshPhysicalMaterial({ ...vc, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
      { pattern: 'leather', scale: 40, color: 0.18, roughness: 0.45, bump: 0.5 },
    ),
    headband: withDetail(new MeshStandardMaterial({ ...vc, roughness: 0.9 }), {
      pattern: 'knit',
      scale: 70,
      color: 0.15,
      roughness: 0.1,
      bump: 0.6,
    }),
    eye: new MeshPhysicalMaterial({
      map: makeIrisTexture(palette.iris),
      roughness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    buckle: new MeshStandardMaterial({ color: palette.buckle, metalness: 1, roughness: 0.32 }),
  }
}

export function disposeMaterials(m: FighterMaterials) {
  const { face, ...mats } = m
  face.faceMap.value.dispose()
  for (const mat of Object.values(mats)) {
    if ('map' in mat && mat.map) (mat.map as Texture).dispose()
    mat.dispose()
  }
}
