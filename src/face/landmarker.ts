/**
 * MediaPipe Face Landmarker (478 points incl. irises), running fully
 * on-device. WASM runtime and model are served from our own origin
 * (public/mediapipe/wasm, public/models): no CDN, no frame uploads.
 *
 * Two instances: IMAGE mode (still renders, e.g. the fighter's own face) and
 * VIDEO mode (live camera tracking with temporal smoothing + blendshapes).
 */
import { FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from '@mediapipe/tasks-vision'

export interface FacePoint {
  /** Pixels in the analysed image (y down). */
  x: number
  y: number
  /** Depth in the same pixel scale as x; smaller = closer to the camera. */
  z: number
}

export interface FaceLandmarks {
  points: FacePoint[]
  width: number
  height: number
  /** Column-major 4x4 head pose (canonical face -> camera), if available. */
  matrix: number[] | null
}

type Mode = 'IMAGE' | 'VIDEO'
const instances: Partial<Record<Mode, Promise<FaceLandmarker>>> = {}

function getLandmarker(mode: Mode): Promise<FaceLandmarker> {
  let p = instances[mode]
  if (!p) {
    const base = import.meta.env.BASE_URL
    p = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`)
      const make = (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate },
          runningMode: mode,
          numFaces: 1,
          minFaceDetectionConfidence: 0.4,
          minFacePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
          outputFacialTransformationMatrixes: true,
          outputFaceBlendshapes: mode === 'VIDEO',
        })
      try {
        return await make('GPU')
      } catch {
        return await make('CPU')
      }
    })()
    instances[mode] = p
    p.catch(() => delete instances[mode])
  }
  return p
}

/** Starts loading the model early (e.g. when the scanner opens). */
export const preloadLandmarker = (mode: Mode = 'VIDEO') => void getLandmarker(mode).catch(() => {})

function toLandmarks(res: FaceLandmarkerResult, w: number, h: number): FaceLandmarks | null {
  const pts = res.faceLandmarks[0]
  if (!pts || pts.length < 468) return null
  const m = res.facialTransformationMatrixes?.[0]?.data
  return {
    points: pts.map((p) => ({ x: p.x * w, y: p.y * h, z: p.z * w })),
    width: w,
    height: h,
    matrix: m ? [...m] : null,
  }
}

/** Detects one face in a still image; returns null when no face is found. */
export async function detectFace(image: HTMLCanvasElement): Promise<FaceLandmarks | null> {
  const lm = await getLandmarker('IMAGE')
  return toLandmarks(lm.detect(image), image.width, image.height)
}

export interface VideoDetection {
  landmarks: FaceLandmarks
  /** Blendshape scores by name (eyeBlinkLeft, jawOpen, …). */
  blend: Record<string, number>
}

export type VideoTracker = (video: HTMLVideoElement, timestampMs: number) => VideoDetection | null

/** Returns a per-frame tracker for a live video element. */
export async function createVideoTracker(): Promise<VideoTracker> {
  const lm = await getLandmarker('VIDEO')
  let last = -1
  return (video, ts) => {
    // VIDEO mode requires strictly increasing timestamps
    const t = ts <= last ? last + 1 : ts
    last = t
    const res = lm.detectForVideo(video, t)
    const landmarks = toLandmarks(res, video.videoWidth, video.videoHeight)
    if (!landmarks) return null
    const blend: Record<string, number> = {}
    for (const c of res.faceBlendshapes?.[0]?.categories ?? []) blend[c.categoryName] = c.score
    return { landmarks, blend }
  }
}
