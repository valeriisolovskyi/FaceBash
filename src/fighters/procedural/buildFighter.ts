/**
 * Generates the skinned mesh parts of a procedural fighter. Each part is an
 * independent job so the runtime can build them in parallel on a pool of
 * Web Workers (see fighter.worker.ts / loadFighter.ts).
 */
import type { CostumePalette } from '../definitions'
import { FACE_UV, HEAD_CENTER, type V3 } from '../rig'
import { buildBody, buildHandL, buildHead, handPt, type BodyParts, type HeadParts, type HandParts } from './anatomy'
import {
  BELT_Y,
  buildBelt,
  buildBootL,
  buildGloveL,
  buildHair,
  buildHeadband,
  buildOccluder,
  buildPants,
  buildTankTop,
} from './costume'
import { smoothstep } from './math'
import { bakeAO, cullHidden, mirrorMesh, polygonize, type MeshData, type PolygonizeOptions } from './mesher'
import { makePainters, type Painter } from './paint'
import { flipX, type SDF } from './sdf'
import {
  bodyWeights,
  bootWeights,
  computeSkin,
  handWeights,
  headWeights,
  rigidWeights,
  type WeightFn,
} from './skinning'

export type MaterialSlot =
  | 'skin'
  | 'headSkin'
  | 'hair'
  | 'top'
  | 'pants'
  | 'belt'
  | 'boots'
  | 'gloves'
  | 'headband'

export interface PartData {
  name: string
  material: MaterialSlot
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  indices: Uint32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  /** Head only: frontal face-mapping UVs (see FACE_UV). */
  uvs?: Float32Array
  /** Head only: 0..1 weight for blending a mapped photo (front of the head). */
  faceMask?: Float32Array
  /** Head only: baked ambient occlusion alone (without painted colour). */
  ao?: Float32Array
  /** Named attachment points (root space), e.g. the belt buckle. */
  anchors?: Record<string, V3>
}

export interface FighterMeshData {
  parts: PartData[]
  anchors: Record<string, V3>
  stats: { triangles: number; vertices: number; ms: number }
}

/** Part jobs, heaviest first (scheduling order for the worker pool). */
export const PART_JOBS = [
  'body',
  'head',
  'pants',
  'tankTop',
  'hands',
  'gloves',
  'hair',
  'boots',
  'headband',
  'belt',
] as const
export type PartJob = (typeof PART_JOBS)[number]

const HIDE_MARGIN = 0.0015
const hiddenBy =
  (...sdfs: SDF[]) =>
  (x: number, y: number, z: number) =>
    sdfs.some((f) => f(x, y, z) < -HIDE_MARGIN)

interface Piece {
  mesh: MeshData
  paint: Painter
  weights: WeightFn
}

function finishPart(
  name: string,
  material: MaterialSlot,
  pieces: Piece[],
  occluder: SDF,
  keepAo = false,
): PartData {
  const aos: Float32Array[] = []
  const chunks = pieces.map(({ mesh, paint, weights }) => {
    const ao = bakeAO(mesh, occluder)
    aos.push(ao)
    const n = mesh.positions.length / 3
    const colors = new Float32Array(n * 3)
    for (let v = 0; v < n; v++) {
      const c = paint(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2])
      colors[v * 3] = c[0] * ao[v]
      colors[v * 3 + 1] = c[1] * ao[v]
      colors[v * 3 + 2] = c[2] * ao[v]
    }
    return { mesh, colors, ...computeSkin(mesh.positions, weights) }
  })
  const vCount = chunks.reduce((s, c) => s + c.mesh.positions.length / 3, 0)
  const iCount = chunks.reduce((s, c) => s + c.mesh.indices.length, 0)
  const part: PartData = {
    name,
    material,
    positions: new Float32Array(vCount * 3),
    normals: new Float32Array(vCount * 3),
    colors: new Float32Array(vCount * 3),
    indices: new Uint32Array(iCount),
    skinIndex: new Uint16Array(vCount * 4),
    skinWeight: new Float32Array(vCount * 4),
  }
  let vo = 0,
    io = 0
  for (const c of chunks) {
    const n = c.mesh.positions.length / 3
    part.positions.set(c.mesh.positions, vo * 3)
    part.normals.set(c.mesh.normals, vo * 3)
    part.colors.set(c.colors, vo * 3)
    part.skinIndex.set(c.skinIndex, vo * 4)
    part.skinWeight.set(c.skinWeight, vo * 4)
    for (let i = 0; i < c.mesh.indices.length; i++) part.indices[io + i] = c.mesh.indices[i] + vo
    vo += n
    io += c.mesh.indices.length
  }
  if (keepAo) {
    part.ao = new Float32Array(vCount)
    let o = 0
    for (const a of aos) {
      part.ao.set(a, o)
      o += a.length
    }
  }
  return part
}

/** Lazily-built sculpt graph so each job only constructs what it needs. */
function sculptContext() {
  const memo = new Map<string, unknown>()
  const lazy = <T>(key: string, make: () => T): T => {
    if (!memo.has(key)) memo.set(key, make())
    return memo.get(key) as T
  }
  const ctx = {
    get base() {
      return lazy<BodyParts>('base', () => buildBody(true))
    },
    get clothBase() {
      return lazy<BodyParts>('clothBase', () => buildBody(false))
    },
    get head() {
      return lazy<HeadParts>('head', buildHead)
    },
    get handL() {
      return lazy<HandParts>('handL', () => buildHandL(ctx.base.armL))
    },
    get hands() {
      return lazy<SDF>('hands', () => {
        const l = ctx.handL.hand,
          r = flipX(l)
        return (x: number, y: number, z: number) => (x >= 0 ? l(x, y, z) : r(x, y, z))
      })
    },
    get gloveL() {
      return lazy<SDF>('gloveL', () => buildGloveL(ctx.handL.hand, ctx.handL.bareFingers))
    },
    get gloves() {
      return lazy<SDF>('gloves', () => {
        const l = ctx.gloveL,
          r = flipX(l)
        return (x: number, y: number, z: number) => (x >= 0 ? l(x, y, z) : r(x, y, z))
      })
    },
    get top() {
      // built on the detailed body so sculpted abs/pecs never poke through
      return lazy<SDF>('top', () => buildTankTop(ctx.base))
    },
    get pants() {
      return lazy<SDF>('pants', () => buildPants(ctx.clothBase))
    },
    get belt() {
      return lazy<SDF>('belt', () => buildBelt(ctx.clothBase))
    },
    get bootL() {
      return lazy<SDF>('bootL', buildBootL)
    },
    get boots() {
      return lazy<SDF>('boots', () => {
        const l = ctx.bootL,
          r = flipX(l)
        return (x: number, y: number, z: number) => (x >= 0 ? l(x, y, z) : r(x, y, z))
      })
    },
    get hair() {
      return lazy<SDF>('hair', () => buildHair(ctx.head))
    },
    get band() {
      return lazy<SDF>('band', () => buildHeadband(ctx.head, ctx.hair))
    },
    /** Cheap occluder for AO: anatomy + hard accessories (garments hug the body anyway). */
    get occluder() {
      return lazy<SDF>('occ', () =>
        buildOccluder([ctx.base.body, ctx.head.head, ctx.head.eyes, ctx.hands, ctx.boots]),
      )
    },
  }
  return ctx
}

const handBox = (): Pick<PolygonizeOptions, 'min' | 'max'> => {
  const c = handPt(0.03, -0.01, 0)
  return { min: [c[0] - 0.105, c[1] - 0.105, c[2] - 0.105], max: [c[0] + 0.105, c[1] + 0.105, c[2] + 0.105] }
}

/** Builds a single fighter part. */
export function buildPart(job: PartJob, palette: CostumePalette): PartData {
  const paint = makePainters(palette)
  const c = sculptContext()
  const seam = (y: number) => smoothstep(1.51, 1.55, y)

  switch (job) {
    case 'body': {
      const body = c.base.body
      // neck seam: body and head meshes cross-fade by shrinking past each other
      const bodyMesh: SDF = (x, y, z) => {
        let d = body(x, y, z) + 0.003 * seam(y)
        const ax = Math.abs(x)
        if (ax > 0.3) d = Math.max(d, (ax - 0.5353) * 0.6428 + (y - 1.0376) * -0.766 - 0.012)
        return Math.max(d, y - 1.56)
      }
      const m = cullHidden(
        polygonize(bodyMesh, { min: [-0.6, -0.01, -0.2], max: [0.6, 1.57, 0.24], cell: 0.0075 }),
        hiddenBy(c.boots, c.gloves, c.belt, c.pants, c.top),
      )
      return finishPart('body', 'skin', [{ mesh: m, paint: paint.body, weights: bodyWeights(c.base) }], c.occluder)
    }
    case 'head': {
      const head = c.head.head
      const headMesh: SDF = (x, y, z) => Math.max(head(x, y, z) + 0.003 * (1 - seam(y)), 1.495 - y)
      const m = cullHidden(
        polygonize(headMesh, { min: [-0.105, 1.49, -0.135], max: [0.105, 1.83, 0.145], cell: 0.0027 }),
        hiddenBy(c.band, c.hair),
      )
      const p = finishPart('head', 'headSkin', [{ mesh: m, paint: paint.head, weights: headWeights }], c.occluder, true)
      const n = p.positions.length / 3
      p.uvs = new Float32Array(n * 2)
      p.faceMask = new Float32Array(n)
      for (let v = 0; v < n; v++) {
        const lx = p.positions[v * 3] - HEAD_CENTER[0]
        const ly = p.positions[v * 3 + 1] - HEAD_CENTER[1]
        const lz = p.positions[v * 3 + 2] - HEAD_CENTER[2]
        p.uvs[v * 2] = 0.5 + lx / FACE_UV.width
        p.uvs[v * 2 + 1] = 0.5 + (ly - FACE_UV.yOffset) / FACE_UV.height
        // front of the head only (stops the frontal projection bleeding onto
        // the back); the actual face outline comes from the warped photo's alpha
        p.faceMask[v] = smoothstep(-0.01, 0.025, lz) * smoothstep(-0.2, 0.2, p.normals[v * 3 + 2])
      }
      return p
    }
    case 'hair': {
      const m = cullHidden(
        polygonize(c.hair, { min: [-0.1, 1.61, -0.125], max: [0.1, 1.83, 0.12], cell: 0.003 }),
        hiddenBy(c.head.head, c.band),
      )
      return finishPart('hair', 'hair', [{ mesh: m, paint: paint.hair, weights: rigidWeights('head') }], c.occluder)
    }
    case 'headband': {
      const m = cullHidden(
        polygonize(c.band, { min: [-0.1, 1.6, -0.165], max: [0.1, 1.76, 0.125], cell: 0.003 }),
        hiddenBy(c.head.head),
      )
      return finishPart('headband', 'headband', [{ mesh: m, paint: paint.headband, weights: rigidWeights('head') }], c.occluder)
    }
    case 'hands': {
      const m = cullHidden(polygonize(c.handL.hand, { ...handBox(), cell: 0.0026 }), hiddenBy(c.gloveL))
      return finishPart(
        'hands',
        'skin',
        [
          { mesh: m, paint: paint.body, weights: handWeights('L') },
          { mesh: mirrorMesh(m), paint: paint.body, weights: handWeights('R') },
        ],
        c.occluder,
      )
    }
    case 'gloves': {
      const m = cullHidden(polygonize(c.gloveL, { ...handBox(), cell: 0.0028 }), hiddenBy(c.handL.hand, c.base.body))
      return finishPart(
        'gloves',
        'gloves',
        [
          { mesh: m, paint: paint.glove, weights: handWeights('L') },
          { mesh: mirrorMesh(m), paint: paint.glove, weights: handWeights('R') },
        ],
        c.occluder,
      )
    }
    case 'tankTop': {
      const m = cullHidden(
        polygonize(c.top, { min: [-0.3, 0.96, -0.17], max: [0.3, 1.53, 0.17], cell: 0.0075 }),
        hiddenBy(c.belt, c.base.body, c.pants),
      )
      return finishPart('tankTop', 'top', [{ mesh: m, paint: paint.top, weights: bodyWeights(c.base) }], c.occluder)
    }
    case 'pants': {
      const m = cullHidden(
        polygonize(c.pants, { min: [-0.27, 0.19, -0.2], max: [0.27, 1.06, 0.2], cell: 0.0075 }),
        hiddenBy(c.belt, c.boots, c.base.body),
      )
      return finishPart('pants', 'pants', [{ mesh: m, paint: paint.pants, weights: bodyWeights(c.base) }], c.occluder)
    }
    case 'belt': {
      const m = cullHidden(
        polygonize(c.belt, { min: [-0.21, 0.98, -0.17], max: [0.21, 1.045, 0.16], cell: 0.0045 }),
        hiddenBy(c.base.body),
      )
      const p = finishPart('belt', 'belt', [{ mesh: m, paint: paint.belt, weights: rigidWeights('hips') }], c.occluder)
      let bz = 0.25
      while (bz > 0 && c.belt(0, BELT_Y, bz) > 0) bz -= 0.0005
      p.anchors = { buckle: [0, BELT_Y, bz] }
      return p
    }
    case 'boots': {
      const m = cullHidden(
        polygonize(c.bootL, { min: [0.03, -0.01, -0.13], max: [0.18, 0.27, 0.24], cell: 0.0042 }),
        hiddenBy(c.pants, c.base.body),
      )
      return finishPart(
        'boots',
        'boots',
        [
          { mesh: m, paint: paint.boot, weights: bootWeights('L') },
          { mesh: mirrorMesh(m), paint: paint.boot, weights: bootWeights('R') },
        ],
        c.occluder,
      )
    }
  }
}
