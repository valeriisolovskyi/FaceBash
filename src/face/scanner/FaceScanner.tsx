import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { faceStore } from '../faceStore'
import { createVideoTracker, preloadLandmarker, type FaceLandmarks, type VideoTracker } from '../landmarker'
import { FACE_OVAL } from '../landmarkSets'
import { assess, ISSUE_TEXT } from './quality'
import { ScanSession, STEPS, type SessionStatus } from './scanSession'

type Phase = 'intro' | 'starting' | 'scanning' | 'processing' | 'done' | 'error'

const CAMERA_ERRORS: Record<string, string> = {
  NotAllowedError: 'Camera permission was denied. Allow camera access in your browser settings and try again.',
  SecurityError: 'Camera access is blocked on this page.',
  NotFoundError: 'No camera was found on this device.',
  OverconstrainedError: 'No suitable front-facing camera was found.',
  NotReadableError: 'The camera is in use by another application.',
  INSECURE:
    'Camera access needs a secure page (https:// or http://localhost). On a phone over the local network, open the app via HTTPS.',
  UNSUPPORTED: 'This browser does not support camera access.',
}

async function openCamera(): Promise<MediaStream> {
  if (!window.isSecureContext) throw Object.assign(new Error('insecure'), { name: 'INSECURE' })
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('unsupported'), { name: 'UNSUPPORTED' })
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
  })
}

function drawOverlay(c: HTMLCanvasElement, w: number, h: number, lm: FaceLandmarks | null, good: boolean) {
  if (c.width !== w) c.width = w
  if (c.height !== h) c.height = h
  const g = c.getContext('2d')!
  g.clearRect(0, 0, w, h)
  // darken outside the guide oval
  g.fillStyle = 'rgba(8,10,14,0.45)'
  g.beginPath()
  g.rect(0, 0, w, h)
  g.ellipse(w / 2, h / 2, h * 0.27, h * 0.36, 0, 0, Math.PI * 2)
  g.fill('evenodd')
  g.lineWidth = Math.max(3, h / 160)
  g.strokeStyle = good ? '#4ade80' : '#f5b942'
  g.beginPath()
  g.ellipse(w / 2, h / 2, h * 0.27, h * 0.36, 0, 0, Math.PI * 2)
  g.stroke()
  if (lm) {
    g.strokeStyle = good ? 'rgba(74,222,128,0.8)' : 'rgba(245,185,66,0.8)'
    g.lineWidth = Math.max(1.5, h / 400)
    g.beginPath()
    FACE_OVAL.forEach((i, k) => (k ? g.lineTo(lm.points[i].x, lm.points[i].y) : g.moveTo(lm.points[i].x, lm.points[i].y)))
    g.closePath()
    g.stroke()
  }
}

/** Camera-based face scanner: guided multi-view capture → 3D face on the fighter. */
export function FaceScanner() {
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>('intro')
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<SessionStatus | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [shape, setShape] = useState(0.8)
  const [matchSkin, setMatchSkin] = useState(true)
  useSyncExternalStore(faceStore.subscribe, faceStore.version)
  const ready = faceStore.isReady()
  const applied = faceStore.isApplied()

  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const resultRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const sessionRef = useRef<ScanSession | null>(null)
  const loopRef = useRef<{ cancel: () => void } | null>(null)
  const resultTex = useRef<HTMLCanvasElement | null>(null)

  /** Stops the camera (all tracks) and the tracking loop. */
  const stopCamera = useCallback(() => {
    loopRef.current?.cancel()
    loopRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  /** Drops every captured frame from memory. */
  const discardFrames = useCallback(() => {
    sessionRef.current?.clear()
    sessionRef.current = null
  }, [])

  useEffect(() => () => (stopCamera(), discardFrames()), [stopCamera, discardFrames])
  useEffect(() => {
    if (open) preloadLandmarker('VIDEO')
  }, [open])

  const build = useCallback(
    async (session: ScanSession) => {
      setPhase('processing')
      try {
        const views = session.frames.map((f) => ({
          image: f.image,
          landmarks: f.landmarks,
          front: f.step === 'front' || f.step === 'front2',
          score: f.score,
        }))
        const res = await faceStore.fit({ views, shape, matchSkin })
        resultTex.current = res.texture
        setWarnings(res.warnings)
        setPhase('done')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not build the face.')
        setPhase('error')
      } finally {
        discardFrames() // privacy: frames are not kept after reconstruction
      }
    },
    [shape, matchSkin, discardFrames],
  )

  const startScan = useCallback(async () => {
    setError(null)
    setWarnings([])
    setPhase('starting')
    discardFrames()
    let tracker: VideoTracker
    try {
      const [stream, tr] = await Promise.all([openCamera(), createVideoTracker()])
      streamRef.current = stream
      tracker = tr
      const video = videoRef.current!
      video.srcObject = stream
      await video.play()
    } catch (e) {
      stopCamera()
      const name = (e as { name?: string }).name ?? ''
      setError(CAMERA_ERRORS[name] ?? `Could not start the scanner: ${(e as Error).message}`)
      setPhase('error')
      return
    }
    const session = new ScanSession()
    sessionRef.current = session
    setPhase('scanning')

    const video = videoRef.current!
    let prev: FaceLandmarks | null = null
    let prevT = 0
    let lastUi = 0
    let stopped = false
    const useRvfc = 'requestVideoFrameCallback' in video
    let handle = 0
    const tick = () => {
      if (stopped || !video.videoWidth) return schedule()
      const now = performance.now()
      const det = tracker(video, now)
      const lm = det?.landmarks ?? null
      const a = det ? assess(det.landmarks, det.blend, video, prev, (now - prevT) / 1000) : null
      prev = lm
      prevT = now
      const st = session.feed(video, lm, a, now / 1000, (i) => ISSUE_TEXT[i])
      if (overlayRef.current) drawOverlay(overlayRef.current, video.videoWidth, video.videoHeight, lm, st.good)
      if (now - lastUi > 120 || session.done) {
        lastUi = now
        setStatus(st)
      }
      if (session.done) {
        stopped = true
        stopCamera() // privacy: camera off as soon as the scan is complete
        void build(session)
        return
      }
      schedule()
    }
    const schedule = () => {
      if (stopped) return
      handle = useRvfc ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick)
    }
    loopRef.current = {
      cancel: () => {
        stopped = true
        if (useRvfc) video.cancelVideoFrameCallback(handle)
        else cancelAnimationFrame(handle)
      },
    }
    schedule()
  }, [build, discardFrames, stopCamera])

  useEffect(() => {
    const c = resultRef.current
    const t = resultTex.current
    if (phase !== 'done' || !c || !t) return
    c.width = t.width
    c.height = t.height
    const g = c.getContext('2d')!
    g.fillStyle = '#151922'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(t, 0, 0)
  }, [phase])

  const close = () => {
    stopCamera()
    discardFrames()
    setOpen(false)
    setPhase((p) => (p === 'done' ? 'done' : 'intro'))
  }

  return (
    <>
      <button className="face-toggle" onClick={() => (open ? close() : setOpen(true))} aria-expanded={open}>
        {open ? 'Close' : 'Scan face'}
      </button>
      {open && (
        <div className="scanner" role="dialog" aria-label="Face scanner">
          <div className="scanner-card">
            <header>
              <h2>Face scanner</h2>
              <button className="icon" onClick={close} aria-label="Close scanner">
                ✕
              </button>
            </header>

            <div className="scanner-stage" data-active={phase === 'scanning' || phase === 'starting'}>
              <video ref={videoRef} playsInline muted />
              <canvas ref={overlayRef} />
              {phase === 'scanning' && status && (
                <div className="scanner-hud">
                  <div className="instruction">
                    <span className="step">
                      {Math.min(status.step + 1, STEPS.length)}/{STEPS.length}
                    </span>
                    {status.instruction}
                  </div>
                  <div className={`hint ${status.good ? 'ok' : ''}`}>{status.hint ?? 'Capturing…'}</div>
                  <div className="progress">
                    <div style={{ width: `${Math.round(status.progress * 100)}%` }} />
                  </div>
                </div>
              )}
              {phase === 'starting' && <div className="scanner-msg">Starting camera…</div>}
            </div>

            {phase === 'intro' && (
              <div className="scanner-body">
                <ol className="scan-steps">
                  {STEPS.map((s) => (
                    <li key={s.id}>{s.instruction}</li>
                  ))}
                </ol>
                <p className="hint">
                  Your camera is used only after you press Start. Frames are processed on this device, never uploaded,
                  and discarded as soon as your fighter face is built. The camera turns off automatically.
                </p>
                <label>
                  Head shape match: {Math.round(shape * 100)}%
                  <input type="range" min={0} max={1} step={0.05} value={shape} onChange={(e) => setShape(+e.target.value)} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={matchSkin} onChange={(e) => setMatchSkin(e.target.checked)} />
                  Match body skin tone to face
                </label>
                <button className="primary" onClick={startScan} disabled={!ready}>
                  {ready ? 'Start camera' : 'Fighter loading…'}
                </button>
              </div>
            )}

            {phase === 'processing' && <div className="scanner-body">Reconstructing your fighter face…</div>}

            {phase === 'error' && (
              <div className="scanner-body">
                <p className="error">{error}</p>
                <button className="primary" onClick={() => setPhase('intro')}>
                  Back
                </button>
              </div>
            )}

            {phase === 'done' && (
              <div className="scanner-body">
                <div className="result">
                  <canvas ref={resultRef} />
                  <p className="hint">
                    Your face is on the fighter. Close the scanner and orbit the camera to inspect it from every angle.
                  </p>
                </div>
                {warnings.map((w) => (
                  <p key={w} className="warn">
                    {w}
                  </p>
                ))}
                <div className="row">
                  <button className="primary" onClick={startScan}>
                    Rescan
                  </button>
                  <button
                    onClick={() => {
                      faceStore.reset()
                      setPhase('intro')
                    }}
                    disabled={!applied}
                  >
                    Reset face
                  </button>
                  <button onClick={close}>Done</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
