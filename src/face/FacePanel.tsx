import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ACCEPT_ATTR, loadPhoto } from './faceImage'
import { faceStore } from './faceStore'
import { detectFace, preloadLandmarker, type FaceLandmarks } from './landmarker'
import { EYE_A, EYE_B, FACE_OVAL, LIPS_OUTER } from './landmarkSets'

const THUMB = 132

/** Photo thumbnail with the detected landmarks (contour, eyes, lips) drawn on top. */
function drawDetection(canvas: HTMLCanvasElement, photo: HTMLCanvasElement, lm: FaceLandmarks | null) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const W = THUMB * dpr,
    H = Math.round((THUMB * 1.5) * dpr)
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#151922'
  ctx.fillRect(0, 0, W, H)
  // frame the face (or the whole photo when nothing was found)
  let cx = photo.width / 2,
    cy = photo.height / 2,
    span = Math.max(photo.width, photo.height / 1.5)
  if (lm) {
    const xs = FACE_OVAL.map((i) => lm.points[i].x),
      ys = FACE_OVAL.map((i) => lm.points[i].y)
    cx = (Math.min(...xs) + Math.max(...xs)) / 2
    cy = (Math.min(...ys) + Math.max(...ys)) / 2
    span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) / 1.5) * 1.35
  }
  const s = W / span
  ctx.setTransform(s, 0, 0, s, W / 2 - cx * s, H / 2 - cy * s)
  ctx.drawImage(photo, 0, 0)
  if (lm) {
    ctx.lineWidth = 1.5 / s
    ctx.strokeStyle = 'rgba(255,214,90,0.9)'
    for (const poly of [FACE_OVAL, EYE_A, EYE_B, LIPS_OUTER]) {
      ctx.beginPath()
      poly.forEach((i, k) => (k ? ctx.lineTo(lm.points[i].x, lm.points[i].y) : ctx.moveTo(lm.points[i].x, lm.points[i].y)))
      ctx.closePath()
      ctx.stroke()
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

export function FacePanel() {
  const [open, setOpen] = useState(false)
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null)
  const [landmarks, setLandmarks] = useState<FaceLandmarks | null>(null)
  const [result, setResult] = useState<HTMLCanvasElement | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [shape, setShape] = useState(0.7)
  const [matchSkin, setMatchSkin] = useState(true)
  useSyncExternalStore(faceStore.subscribe, faceStore.version)
  const ready = faceStore.isReady()
  const applied = faceStore.isApplied()
  const detRef = useRef<HTMLCanvasElement>(null)
  const resRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) preloadLandmarker()
  }, [open])
  useEffect(() => {
    if (detRef.current && photo) drawDetection(detRef.current, photo, landmarks)
  }, [photo, landmarks, open])
  useEffect(() => {
    const c = resRef.current
    if (!c || !result) return
    c.width = result.width
    c.height = result.height
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#151922'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(result, 0, 0)
  }, [result, open])

  const apply = useCallback(
    async (img: HTMLCanvasElement, lm: FaceLandmarks) => {
      setBusy('Fitting face to the 3D head…')
      setError(null)
      try {
        const res = await faceStore.fit({ photo: img, landmarks: lm, shape, matchSkin })
        setResult(res.texture)
        setWarnings(res.warnings)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not apply that face.')
      } finally {
        setBusy(null)
      }
    },
    [shape, matchSkin],
  )

  const onFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    setError(null)
    setWarnings([])
    setResult(null)
    setLandmarks(null)
    try {
      setBusy('Loading photo…')
      const img = await loadPhoto(file)
      setPhoto(img)
      setBusy('Detecting facial landmarks…')
      const lm = await detectFace(img)
      if (!lm) {
        setError('No face found. Use a clear, front-facing portrait with the whole face visible.')
        return
      }
      setLandmarks(lm)
      await apply(img, lm)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load that image.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <button className="face-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? 'Close' : 'Your face'}
      </button>
      {open && (
        <aside className="face-panel" aria-label="Face mapping">
          <h2>Face mapping</h2>
          <p className="hint">Detection and mapping run on this device only. Photos are never uploaded.</p>

          <input ref={fileRef} type="file" accept={ACCEPT_ATTR} hidden onChange={(e) => onFile(e.target.files?.[0])} />
          <button className="primary" onClick={() => fileRef.current?.click()} disabled={!!busy || !ready}>
            {!ready ? 'Fighter loading…' : photo ? 'Choose another photo' : 'Upload photo'}
          </button>
          {busy && <p className="hint">{busy}</p>}
          {error && <p className="error">{error}</p>}

          {photo ? (
            <div className="previews">
              <figure>
                <canvas ref={detRef} style={{ width: THUMB, height: THUMB * 1.5 }} />
                <figcaption>{landmarks ? 'Detected landmarks' : 'Photo'}</figcaption>
              </figure>
              <figure>
                <canvas ref={resRef} style={{ width: THUMB, height: THUMB * 1.5 }} />
                <figcaption>{result ? 'Aligned to 3D head' : '—'}</figcaption>
              </figure>
            </div>
          ) : (
            <p className="hint">
              Use a sharp, front-facing portrait: even light, neutral expression, mouth closed, no glasses
              (JPG, PNG or WEBP).
            </p>
          )}
          {warnings.map((w) => (
            <p key={w} className="warn">
              {w}
            </p>
          ))}

          {landmarks && (
            <div className="controls">
              <label>
                Head shape match: {Math.round(shape * 100)}%
                <input type="range" min={0} max={1} step={0.05} value={shape} onChange={(e) => setShape(+e.target.value)} />
              </label>
              <label className="check">
                <input type="checkbox" checked={matchSkin} onChange={(e) => setMatchSkin(e.target.checked)} />
                Match body skin tone to face
              </label>
            </div>
          )}

          <div className="row">
            <button
              className="primary"
              onClick={() => photo && landmarks && apply(photo, landmarks)}
              disabled={!photo || !landmarks || !!busy}
            >
              Apply face
            </button>
            <button
              onClick={() => {
                faceStore.reset()
                setResult(null)
                setWarnings([])
              }}
              disabled={!applied || !!busy}
            >
              Reset
            </button>
          </div>
        </aside>
      )}
    </>
  )
}
