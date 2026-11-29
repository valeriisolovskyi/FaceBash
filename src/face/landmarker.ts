/**
 * MediaPipe Face Landmarker (478 points incl. irises), running fully
 * on-device. WASM runtime and model are served from our own origin
 * (public/mediapipe/wasm, public/models) — no CDN, no image uploads.
 */
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'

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

let instance: Promise<FaceLandmarker> | null = null

function getLandmarker(): Promise<FaceLandmarker> {
  if (!instance) {
    const base = import.meta.env.BASE_URL
    instance = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`)
      const make = (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate },
          runningMode: 'IMAGE',
          numFaces: 1,
          minFaceDetectionConfidence: 0.3,
          minFacePresenceConfidence: 0.3,
          outputFacialTransformationMatrixes: true,
        })
      try {
        return await make('GPU')
      } catch {
        return await make('CPU')
      }
    })()
    instance.catch(() => (instance = null))
  }
  return instance
}

/** Starts loading the model early (e.g. when the face panel opens). */
export const preloadLandmarker = () => void getLandmarker().catch(() => {})

/** Detects one face; returns null when no face is found. */
export async function detectFace(image: HTMLCanvasElement): Promise<FaceLandmarks | null> {
  const lm = await getLandmarker()
  const res = lm.detect(image)
  const pts = res.faceLandmarks[0]
  if (!pts || pts.length < 468) return null
  const w = image.width,
    h = image.height
  return {
    points: pts.map((p) => ({ x: p.x * w, y: p.y * h, z: p.z * w })),
    width: w,
    height: h,
    matrix: res.facialTransformationMatrixes?.[0]?.data ? [...res.facialTransformationMatrixes[0].data] : null,
  }
}
