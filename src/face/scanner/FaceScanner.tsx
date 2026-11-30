import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { faceStore } from '../faceStore'
import { createVideoTracker, preloadLandmarker, type FaceLandmarks, type VideoTracker } from '../landmarker'
import { FACE_OVAL } from '../landmarkSets'
import { assess, ISSUE_TEXT } from './quality'
import { ScanSession, STEPS, type SessionStatus } from './scanSession'
import { ArcadeButton, ArcadeSlider } from '../../ui/kit'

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

/**
 * Camera-based face scanner panel: guided multi-view capture → 3D face on the
 * fighter. Used by the Face Scanner screen; `onExit` leaves the screen.
 */
export function FaceScannerPanel({ onExit }: { onExit: () => void }) {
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
  useEffect(() => preloadLandmarker('VIDEO'), [])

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

  const exit = () => {
    stopCamera()
    discardFrames()
    onExit()
  }

  const live = phase === 'scanning' || phase === 'starting'
  const stepIdx = status?.step ?? -1

  return (
    <div className="scan-layout">
      <div className={`scan-stage plate ${live ? 'live' : ''}`}>
        <video ref={videoRef} playsInline muted />
        <canvas ref={overlayRef} />
        {!live && (
          <div className="scan-idle">
            <svg viewBox="0 0 200 260" className="scan-guide" aria-hidden="true">
              <ellipse cx="100" cy="120" rx="62" ry="84" />
              <line x1="62" y1="108" x2="138" y2="108" />
              <line x1="100" y1="80" x2="100" y2="170" />
            </svg>
            <span>
              {phase === 'processing'
                ? 'RECONSTRUCTING FACE…'
                : phase === 'done'
                  ? 'SCAN COMPLETE'
                  : 'ALIGN YOUR FACE IN THE GUIDE'}
            </span>
          </div>
        )}
        {phase === 'scanning' && status && (
          <div className="scan-hud">
            <div className="scan-instruction">{status.instruction}</div>
            <div className={`scan-hint ${status.good ? 'ok' : ''}`}>{status.hint ?? 'Capturing…'}</div>
          </div>
        )}
        {phase === 'starting' && <div className="scan-msg">STARTING CAMERA…</div>}
        <div className="scan-meter" aria-label="Scan progress">
          <div style={{ width: `${Math.round((phase === 'done' ? 1 : (status?.progress ?? 0)) * 100)}%` }} />
        </div>
      </div>

      <div className="scan-side">
        <div className={`privacy-chip ${live ? 'on' : ''}`} role="status">
          <span className="dot" />
          {live ? 'CAMERA LIVE' : 'CAMERA OFF'} · processed on this device · never uploaded
        </div>

        <ol className="scan-checklist">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              className={phase === 'done' || i < stepIdx ? 'done' : i === stepIdx && phase === 'scanning' ? 'current' : ''}
            >
              <span className="n">{i + 1}</span>
              {s.instruction}
            </li>
          ))}
        </ol>

        {phase === 'intro' && (
          <>
            <ArcadeSlider label="Head shape match" value={shape} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={setShape} />
            <label className="arcade-check">
              <input type="checkbox" checked={matchSkin} onChange={(e) => setMatchSkin(e.target.checked)} />
              <span>Match body skin tone to face</span>
            </label>
            <ArcadeButton variant="primary" onClick={startScan} disabled={!ready} autoFocus>
              {ready ? 'Scan my face' : 'Fighter loading…'}
            </ArcadeButton>
          </>
        )}
        {phase === 'processing' && <p className="scan-note">Building your 3D fighter face from the captured views…</p>}
        {phase === 'error' && (
          <>
            <p className="scan-error">{error}</p>
            <ArcadeButton variant="primary" onClick={() => setPhase('intro')}>
              Try again
            </ArcadeButton>
          </>
        )}
        {phase === 'done' && (
          <>
            <div className="scan-result">
              <canvas ref={resultRef} />
              <p>Your face is on the fighter. Drag to orbit and inspect it.</p>
            </div>
            {warnings.map((w) => (
              <p key={w} className="scan-warn">
                {w}
              </p>
            ))}
            <div className="btn-row">
              <ArcadeButton variant="primary" onClick={exit}>
                Apply
              </ArcadeButton>
              <ArcadeButton onClick={startScan}>Rescan</ArcadeButton>
              <ArcadeButton
                variant="ghost"
                onClick={() => {
                  faceStore.reset()
                  setPhase('intro')
                }}
                disabled={!applied}
              >
                Discard
              </ArcadeButton>
            </div>
          </>
        )}
        {(phase === 'intro' || phase === 'error') && applied && (
          <ArcadeButton variant="ghost" onClick={() => faceStore.reset()}>
            Remove scanned face
          </ArcadeButton>
        )}
      </div>
    </div>
  )
}
