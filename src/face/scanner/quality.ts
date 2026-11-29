/**
 * Per-frame scan quality: head pose, framing, lighting, sharpness, motion
 * and expression. Frames that fail any gate are never captured.
 */
import type { FaceLandmarks } from '../landmarker'
import { FACE_OVAL } from '../landmarkSets'

export interface HeadPose {
  /** Degrees; sign depends on camera convention (we only rely on |yaw| and consistency). */
  yaw: number
  pitch: number
  roll: number
}

const DEG = 180 / Math.PI

/** Head pose from MediaPipe's facial transformation matrix (fallback: landmarks). */
export function headPose(lm: FaceLandmarks): HeadPose {
  const m = lm.matrix
  if (m) {
    const s = Math.hypot(m[8], m[9], m[10]) || 1
    const yaw = Math.atan2(m[8], m[10]) * DEG
    const pitch = Math.atan2(-m[9] / s, Math.hypot(m[8], m[10]) / s) * DEG
    const roll = Math.atan2(m[1], m[5]) * DEG
    return { yaw, pitch, roll }
  }
  const P = lm.points
  const l = P[234].x,
    r = P[454].x
  const yaw = ((P[1].x - l) / Math.max(r - l, 1) - 0.5) * 120
  const roll = Math.atan2(P[263].y - P[33].y, P[263].x - P[33].x) * DEG
  return { yaw, pitch: 0, roll }
}

export interface FaceBox {
  cx: number
  cy: number
  w: number
  h: number
}

export function faceBox(lm: FaceLandmarks): FaceBox {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (const i of FACE_OVAL) {
    const p = lm.points[i]
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }
}

export interface ImageStats {
  /** Mean face luminance 0..1 (sRGB). */
  brightness: number
  /** |left - right| / mean over the face. */
  imbalance: number
  /** Laplacian variance on a normalised face crop (higher = sharper). */
  sharpness: number
}

const SAMPLE = 96
let scratch: HTMLCanvasElement | null = null

/** Lighting + sharpness of the face region, from a small downscaled crop. */
export function imageStats(source: CanvasImageSource, box: FaceBox): ImageStats {
  scratch ??= document.createElement('canvas')
  scratch.width = scratch.height = SAMPLE
  const ctx = scratch.getContext('2d', { willReadFrequently: true })!
  const s = Math.max(box.w, box.h) * 0.8
  ctx.drawImage(source, box.cx - s / 2, box.cy - s / 2, s, s, 0, 0, SAMPLE, SAMPLE)
  const d = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data
  const g = new Float32Array(SAMPLE * SAMPLE)
  let sum = 0,
    left = 0,
    right = 0
  for (let i = 0; i < g.length; i++) {
    const v = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255
    g[i] = v
    sum += v
    if (i % SAMPLE < SAMPLE / 2) left += v
    else right += v
  }
  const mean = sum / g.length
  let lap = 0,
    lap2 = 0,
    n = 0
  for (let y = 1; y < SAMPLE - 1; y++)
    for (let x = 1; x < SAMPLE - 1; x++) {
      const i = y * SAMPLE + x
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - SAMPLE] - g[i + SAMPLE]
      lap += l
      lap2 += l * l
      n++
    }
  const lm = lap / n
  return {
    brightness: mean,
    imbalance: Math.abs(left - right) / (g.length / 2) / Math.max(mean, 1e-3),
    // normalise by contrast so dark-but-sharp faces aren't rejected
    sharpness: ((lap2 / n - lm * lm) * 1e4) / Math.max(mean * mean, 0.02),
  }
}

/** Mean landmark speed (face heights per second) between two detections. */
export function motion(prev: FaceLandmarks | null, cur: FaceLandmarks, dtSec: number, faceH: number) {
  if (!prev || dtSec <= 0) return 0
  const ids = [1, 33, 263, 61, 291, 152, 10, 234, 454]
  let d = 0
  for (const i of ids) d += Math.hypot(cur.points[i].x - prev.points[i].x, cur.points[i].y - prev.points[i].y)
  return d / ids.length / Math.max(faceH, 1) / dtSec
}

export type Issue =
  | 'no-face'
  | 'too-far'
  | 'too-close'
  | 'off-center'
  | 'too-dark'
  | 'too-bright'
  | 'uneven-light'
  | 'blurry'
  | 'moving'
  | 'eyes-closed'
  | 'mouth-open'
  | 'tilted'

export const ISSUE_TEXT: Record<Issue, string> = {
  'no-face': 'No face detected — look at the camera',
  'too-far': 'Move closer',
  'too-close': 'Move back a little',
  'off-center': 'Centre your face in the oval',
  'too-dark': 'Too dark — face a light source',
  'too-bright': 'Too bright — avoid direct light',
  'uneven-light': 'Uneven lighting — face the light evenly',
  blurry: 'Image is blurry — hold the camera steady',
  moving: 'Hold still / turn more slowly',
  'eyes-closed': 'Keep your eyes open',
  'mouth-open': 'Relax your face, mouth closed',
  tilted: 'Keep your head level (chin neither up nor down)',
}

export interface FrameAssessment {
  pose: HeadPose
  box: FaceBox
  stats: ImageStats
  speed: number
  issues: Issue[]
  /** 0..1 desirability among acceptable frames. */
  score: number
}

/** Evaluates all gates for one tracked frame. */
export function assess(
  lm: FaceLandmarks,
  blend: Record<string, number>,
  source: CanvasImageSource,
  prev: FaceLandmarks | null,
  dtSec: number,
): FrameAssessment {
  const pose = headPose(lm)
  const box = faceBox(lm)
  const stats = imageStats(source, box)
  const speed = motion(prev, lm, dtSec, box.h)
  const issues: Issue[] = []
  const rel = box.h / lm.height
  if (rel < 0.32) issues.push('too-far')
  if (rel > 0.85) issues.push('too-close')
  if (Math.abs(box.cx / lm.width - 0.5) > 0.16 || Math.abs(box.cy / lm.height - 0.5) > 0.18) issues.push('off-center')
  if (stats.brightness < 0.16) issues.push('too-dark')
  if (stats.brightness > 0.88) issues.push('too-bright')
  if (stats.imbalance > 0.45 && Math.abs(pose.yaw) < 12) issues.push('uneven-light')
  if (stats.sharpness < 6) issues.push('blurry')
  if (speed > 0.9) issues.push('moving')
  if ((blend.eyeBlinkLeft ?? 0) > 0.5 || (blend.eyeBlinkRight ?? 0) > 0.5) issues.push('eyes-closed')
  if ((blend.jawOpen ?? 0) > 0.25) issues.push('mouth-open')
  if (Math.abs(pose.pitch) > 15) issues.push('tilted')
  const score =
    Math.min(1, stats.sharpness / 30) * (1 - Math.min(1, speed)) * (1 - Math.min(1, Math.abs(pose.roll) / 20))
  return { pose, box, stats, speed, issues, score }
}
