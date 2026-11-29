/**
 * Local (in-browser only) photo preparation for face mapping. Nothing here
 * touches the network: files are decoded with createImageBitmap / Canvas.
 */
import { FACE_UV, type V3 } from '../fighters/rig'
import { srgbToLinear } from '../fighters/procedural/math'

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
const MAX_BYTES = 25 * 1024 * 1024
const MAX_DIM = 2048

/** Output texture size: 2:3 portrait, matching FACE_UV metres 1:1. */
export const FACE_TEX_W = 512
export const FACE_TEX_H = 768

/** Placement of the photo inside the face frame (frame-relative units). */
export interface FaceTransform {
  /** Offset of the photo centre from the frame centre, in frame widths / heights. */
  x: number
  y: number
  /** 1 = photo covers the frame. */
  zoom: number
  /** Radians. */
  rotation: number
  /** Vertical aspect fine-tune (1 = undistorted). */
  stretch: number
}

export const DEFAULT_TRANSFORM: FaceTransform = { x: 0, y: 0, zoom: 1, rotation: 0, stretch: 1 }

/** Loads, validates and (if needed) downsizes a user-selected photo. */
export async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const typeOk = ACCEPTED_TYPES.includes(file.type) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
  if (!typeOk) throw new Error('Unsupported file type. Please choose a JPG, PNG or WEBP image.')
  if (file.size > MAX_BYTES) throw new Error('That image is too large (max 25 MB).')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Could not read that image. The file may be corrupted or not a real image.')
  }
  if (bitmap.width < 64 || bitmap.height < 64) {
    bitmap.close()
    throw new Error('That image is too small. Please use a photo at least 64×64 pixels.')
  }
  const s = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * s)
  canvas.height = Math.round(bitmap.height * s)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available in this browser.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

/** Scale at which the photo exactly covers a w×h frame (zoom = 1). */
const coverScale = (src: CanvasImageSource & { width: number; height: number }, w: number, h: number) =>
  Math.max(w / src.width, h / src.height)

/** Draws the transformed photo into a w×h frame. */
export function drawTransformed(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  t: FaceTransform,
  w: number,
  h: number,
) {
  const s = coverScale(src, w, h) * t.zoom
  ctx.save()
  ctx.translate(w / 2 + t.x * w, h / 2 + t.y * h)
  ctx.rotate(t.rotation)
  ctx.scale(s, s * t.stretch)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, -src.width / 2, -src.height / 2)
  ctx.restore()
}

/** Feathered oval covering the face (chin → hairline, cheek → cheek). */
export const FACE_OVAL = { cx: 0.5, cy: 0.455, rx: 0.44, ry: 0.47 }

/** Renders the final face texture (alpha-feathered so it blends into the head). */
export function renderFaceTexture(src: HTMLCanvasElement, t: FaceTransform): HTMLCanvasElement {
  const W = FACE_TEX_W,
    H = FACE_TEX_H
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  drawTransformed(ctx, src, t, W, H)
  // feather to transparent outside the face oval
  ctx.globalCompositeOperation = 'destination-in'
  ctx.save()
  ctx.translate(FACE_OVAL.cx * W, (1 - FACE_OVAL.cy) * H)
  ctx.scale(FACE_OVAL.rx * W, FACE_OVAL.ry * H)
  const g = ctx.createRadialGradient(0, 0, 0.72, 0, 0, 1)
  g.addColorStop(0, 'rgba(0,0,0,1)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(-1.2, -1.2, 2.4, 2.4)
  ctx.restore()
  ctx.globalCompositeOperation = 'source-over'
  return c
}

/** Average skin colour (linear RGB) sampled from cheeks and forehead. */
export function sampleSkinTone(face: HTMLCanvasElement): V3 | null {
  const ctx = face.getContext('2d')!
  const W = face.width,
    H = face.height
  const spots: [number, number][] = [
    [0.27, 0.4],
    [0.73, 0.4],
    [0.5, 0.71],
  ]
  let r = 0,
    g = 0,
    b = 0,
    n = 0
  for (const [u, v] of spots) {
    const x = Math.round(u * W - 0.04 * W),
      y = Math.round((1 - v) * H - 0.025 * H)
    const d = ctx.getImageData(x, y, Math.round(0.08 * W), Math.round(0.05 * H)).data
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue
      const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255
      if (l < 0.12 || l > 0.95) continue
      r += srgbToLinear(d[i] / 255)
      g += srgbToLinear(d[i + 1] / 255)
      b += srgbToLinear(d[i + 2] / 255)
      n++
    }
  }
  return n > 50 ? [r / n, g / n, b / n] : null
}

// ---------------------------------------------------------------------------
// Optional automatic alignment via the browser's built-in Shape Detection API
// (Chrome/Edge/Android). Runs fully on-device; no model download.
// ---------------------------------------------------------------------------
interface DetectedFace {
  boundingBox: DOMRectReadOnly
  landmarks?: { type: string; locations: { x: number; y: number }[] }[]
}
interface FaceDetectorCtor {
  new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }): {
    detect(src: CanvasImageSource): Promise<DetectedFace[]>
  }
}

export const hasFaceDetector = () => 'FaceDetector' in window

/**
 * Computes a transform that puts the detected eyes on the fighter's eye
 * landmarks. Returns null when no detector is available or no face is found.
 */
export async function autoAlign(src: HTMLCanvasElement): Promise<FaceTransform | null> {
  const Ctor = (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector
  if (!Ctor) return null
  let faces: DetectedFace[]
  try {
    faces = await new Ctor({ fastMode: false, maxDetectedFaces: 1 }).detect(src)
  } catch {
    return null
  }
  const f = faces[0]
  if (!f) return null
  const eyes = (f.landmarks ?? [])
    .filter((l) => l.type === 'eye')
    .map((l) => {
      const p = l.locations.reduce((a, q) => ({ x: a.x + q.x, y: a.y + q.y }), { x: 0, y: 0 })
      return { x: p.x / l.locations.length, y: p.y / l.locations.length }
    })
    .sort((a, b) => a.x - b.x)

  const W = FACE_TEX_W,
    H = FACE_TEX_H
  const base = coverScale(src, W, H)
  const [lu, lv] = FACE_UV.landmarks.rightEye // image-left eye
  const [ru] = FACE_UV.landmarks.leftEye
  const targetMid = { x: ((lu + ru) / 2) * W, y: (1 - lv) * H }
  const targetDist = (ru - lu) * W

  let mid: { x: number; y: number }, dist: number, rotation: number
  if (eyes.length >= 2) {
    const [a, b] = eyes
    mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    dist = Math.hypot(b.x - a.x, b.y - a.y)
    rotation = -Math.atan2(b.y - a.y, b.x - a.x)
  } else {
    const bb = f.boundingBox
    mid = { x: bb.x + bb.width / 2, y: bb.y + bb.height * 0.4 }
    dist = bb.width * 0.42
    rotation = 0
  }
  const s = targetDist / dist // pixels-per-source-pixel
  const zoom = s / base
  // photo centre position so that `mid` lands on targetMid
  const dx = (mid.x - src.width / 2) * s,
    dy = (mid.y - src.height / 2) * s
  const c = Math.cos(rotation),
    sn = Math.sin(rotation)
  const cx = targetMid.x - (dx * c - dy * sn)
  const cy = targetMid.y - (dx * sn + dy * c)
  return { x: cx / W - 0.5, y: cy / H - 0.5, zoom, rotation, stretch: 1 }
}
