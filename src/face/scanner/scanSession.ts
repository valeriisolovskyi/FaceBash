/**
 * Guided multi-view capture: front → one side → other side → front.
 * Frames are captured only when every quality gate passes and the head pose
 * matches the current step. Everything stays in memory.
 */
import type { FaceLandmarks } from '../landmarker'
import type { FrameAssessment, Issue } from './quality'

export type StepId = 'front' | 'sideA' | 'sideB' | 'front2'

export interface StepDef {
  id: StepId
  instruction: string
  frames: number
}

export const STEPS: StepDef[] = [
  { id: 'front', instruction: 'Look straight at the camera', frames: 3 },
  { id: 'sideA', instruction: 'Slowly turn your head left', frames: 2 },
  { id: 'sideB', instruction: 'Slowly turn your head right', frames: 2 },
  { id: 'front2', instruction: 'Return to the front', frames: 2 },
]

/** One captured view: the full frame + its landmarks (in frame pixels). */
export interface ScanFrame {
  image: HTMLCanvasElement
  landmarks: FaceLandmarks
  step: StepId
  yaw: number
  score: number
}

const FRONT_MAX = 7
const SIDE_MIN = 16
const SIDE_MAX = 42
const MIN_INTERVAL = 0.18 // s between captures in a step
const MAX_DIM = 960

export interface SessionStatus {
  step: number
  stepId: StepId | 'done'
  instruction: string
  /** 0..1 over the whole scan. */
  progress: number
  /** What blocks capturing right now (most important first), or a pose hint. */
  hint: string | null
  /** True when the current frame passed all gates (guide turns green). */
  good: boolean
}

export class ScanSession {
  readonly frames: ScanFrame[] = []
  private stepIndex = 0
  private captured = 0
  private sideSign = 0
  private lastCapture = -Infinity

  get done() {
    return this.stepIndex >= STEPS.length
  }

  private get total() {
    return STEPS.reduce((s, x) => s + x.frames, 0)
  }

  /** Pose requirement of the current step; null when satisfied. */
  private poseHint(yaw: number): string | null {
    const step = STEPS[this.stepIndex]
    const a = Math.abs(yaw)
    if (step.id === 'front' || step.id === 'front2') return a <= FRONT_MAX ? null : 'Face the camera directly'
    if (step.id === 'sideA') {
      if (a < SIDE_MIN) return 'Keep turning slowly…'
      if (a > SIDE_MAX) return 'Too far — turn back a little'
      return null
    }
    // second side must be the opposite direction of the first
    if (Math.sign(yaw) === this.sideSign || a < SIDE_MIN) return 'Now turn slowly to the other side…'
    if (a > SIDE_MAX) return 'Too far — turn back a little'
    return null
  }

  /**
   * Feeds one tracked frame. Captures it (copying the video frame) when it
   * qualifies. Returns the status for the UI.
   */
  feed(
    video: HTMLVideoElement,
    lm: FaceLandmarks | null,
    a: FrameAssessment | null,
    timeSec: number,
    issueText: (i: Issue) => string,
  ): SessionStatus {
    if (this.done) return this.status(null, true)
    if (!lm || !a) return this.status('No face detected — look at the camera', false)
    // framing gates are relaxed while turning (the face box shifts sideways)
    const turning = STEPS[this.stepIndex].id.startsWith('side')
    const blocking = a.issues.filter((i) => !(turning && (i === 'off-center' || i === 'uneven-light')))
    const pose = this.poseHint(a.pose.yaw)
    if (blocking.length) return this.status(issueText(blocking[0]), false)
    if (pose) return this.status(pose, false)

    if (timeSec - this.lastCapture >= MIN_INTERVAL) {
      this.lastCapture = timeSec
      this.frames.push(this.capture(video, lm, a))
      if (STEPS[this.stepIndex].id === 'sideA') this.sideSign = Math.sign(a.pose.yaw)
      this.captured++
      if (this.captured >= STEPS[this.stepIndex].frames) {
        this.stepIndex++
        this.captured = 0
      }
    }
    return this.status(null, true)
  }

  private capture(video: HTMLVideoElement, lm: FaceLandmarks, a: FrameAssessment): ScanFrame {
    const s = Math.min(1, MAX_DIM / Math.max(video.videoWidth, video.videoHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(video.videoWidth * s)
    c.height = Math.round(video.videoHeight * s)
    c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height)
    return {
      image: c,
      landmarks: {
        points: lm.points.map((p) => ({ x: p.x * s, y: p.y * s, z: p.z * s })),
        width: c.width,
        height: c.height,
        matrix: lm.matrix,
      },
      step: STEPS[this.stepIndex].id,
      yaw: a.pose.yaw,
      score: a.score,
    }
  }

  private status(hint: string | null, good: boolean): SessionStatus {
    const before = STEPS.slice(0, this.stepIndex).reduce((s, x) => s + x.frames, 0)
    return {
      step: this.stepIndex,
      stepId: this.done ? 'done' : STEPS[this.stepIndex].id,
      instruction: this.done ? 'Scan complete' : STEPS[this.stepIndex].instruction,
      progress: Math.min(1, (before + this.captured) / this.total),
      hint,
      good,
    }
  }

  /** Releases captured frames (privacy: nothing is kept after the scan). */
  clear() {
    for (const f of this.frames) f.image.width = f.image.height = 0
    this.frames.length = 0
  }
}
