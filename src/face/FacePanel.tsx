import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as RPointerEvent,
  type WheelEvent as RWheelEvent,
} from 'react'
import { FACE_UV } from '../fighters/rig'
import {
  ACCEPT_ATTR,
  autoAlign,
  DEFAULT_TRANSFORM,
  drawTransformed,
  FACE_OVAL,
  hasFaceDetector,
  loadPhoto,
  renderFaceTexture,
  sampleSkinTone,
  type FaceTransform,
} from './faceImage'
import { faceStore } from './faceStore'

const PREVIEW_W = 240
const PREVIEW_H = 360

/** Draws the photo plus an alignment guide matching the fighter's face landmarks. */
function drawPreview(canvas: HTMLCanvasElement, src: HTMLCanvasElement | null, t: FaceTransform) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const W = PREVIEW_W * dpr,
    H = PREVIEW_H * dpr
  if (canvas.width !== W) canvas.width = W
  if (canvas.height !== H) canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#151922'
  ctx.fillRect(0, 0, W, H)
  if (src) drawTransformed(ctx, src, t, W, H)

  // dim everything outside the face oval
  ctx.save()
  ctx.fillStyle = 'rgba(8,10,14,0.55)'
  ctx.beginPath()
  ctx.rect(0, 0, W, H)
  ctx.ellipse(FACE_OVAL.cx * W, (1 - FACE_OVAL.cy) * H, FACE_OVAL.rx * W * 0.86, FACE_OVAL.ry * H * 0.86, 0, 0, Math.PI * 2)
  ctx.fill('evenodd')
  ctx.restore()

  // guide landmarks
  const L = FACE_UV.landmarks
  const px = (u: number) => u * W
  const py = (v: number) => (1 - v) * H
  ctx.lineWidth = 1.5 * dpr
  ctx.strokeStyle = 'rgba(255,214,90,0.9)'
  ctx.fillStyle = 'rgba(255,214,90,0.9)'
  for (const [u, v] of [L.leftEye, L.rightEye]) {
    ctx.beginPath()
    ctx.arc(px(u), py(v), 7 * dpr, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.setLineDash([4 * dpr, 4 * dpr])
  const hline = (v: number, half: number) => {
    ctx.beginPath()
    ctx.moveTo(px(0.5 - half), py(v))
    ctx.lineTo(px(0.5 + half), py(v))
    ctx.stroke()
  }
  hline(L.leftEye[1], 0.36)
  hline(L.mouthCenter[1], 0.14)
  hline(L.chin[1], 0.1)
  ctx.beginPath()
  ctx.moveTo(px(0.5), py(L.brows[1]))
  ctx.lineTo(px(0.5), py(L.chin[1]))
  ctx.stroke()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.arc(px(0.5), py(L.noseTip[1]), 3 * dpr, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = `${10 * dpr}px system-ui, sans-serif`
  ctx.fillText('eyes', px(0.5 + 0.38), py(L.leftEye[1]) + 3 * dpr)
  ctx.fillText('mouth', px(0.5 + 0.16), py(L.mouthCenter[1]) + 3 * dpr)
  ctx.fillText('chin', px(0.5 + 0.12), py(L.chin[1]) + 3 * dpr)
}

export function FacePanel() {
  const [open, setOpen] = useState(false)
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null)
  const [t, setT] = useState<FaceTransform>(DEFAULT_TRANSFORM)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [matchSkin, setMatchSkin] = useState(true)
  const applied = useSyncExternalStore(faceStore.subscribe, faceStore.get) !== null
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())

  useEffect(() => {
    if (canvasRef.current) drawPreview(canvasRef.current, src, t)
  }, [src, t, open])

  const onFile = useCallback(async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const img = await loadPhoto(file)
      setSrc(img)
      setT((await autoAlign(img)) ?? DEFAULT_TRANSFORM)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load that image.')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }, [])

  const apply = () => {
    if (!src) return
    try {
      const canvas = renderFaceTexture(src, t)
      faceStore.set({ canvas, skinTone: matchSkin ? sampleSkinTone(canvas) : null })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not apply that face.')
    }
  }

  // ---- direct manipulation: drag to move, wheel / pinch to zoom ----
  const onPointerDown = (e: RPointerEvent) => {
    ;(e.target as Element).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const onPointerMove = (e: RPointerEvent) => {
    const map = pointers.current
    const prev = map.get(e.pointerId)
    if (!prev) return
    const rect = (e.target as HTMLElement).getBoundingClientRect()
    if (map.size === 1) {
      const dx = (e.clientX - prev.x) / rect.width,
        dy = (e.clientY - prev.y) / rect.height
      setT((s) => ({ ...s, x: s.x + dx, y: s.y + dy }))
    } else if (map.size === 2) {
      const other = [...map.entries()].find(([id]) => id !== e.pointerId)![1]
      const before = Math.hypot(prev.x - other.x, prev.y - other.y)
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
      if (before > 0) setT((s) => ({ ...s, zoom: clampZoom(s.zoom * (after / before)) }))
    }
    map.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const onPointerUp = (e: RPointerEvent) => pointers.current.delete(e.pointerId)
  const onWheel = (e: RWheelEvent) =>
    setT((s) => ({ ...s, zoom: clampZoom(s.zoom * Math.exp(-e.deltaY * 0.0015)) }))

  return (
    <>
      <button className="face-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? 'Close' : 'Your face'}
      </button>
      {open && (
        <aside className="face-panel" aria-label="Face mapping">
          <h2>Face mapping</h2>
          <p className="hint">Photos are processed on this device only and never uploaded.</p>

          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT_ATTR}
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button className="primary" onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? 'Loading…' : src ? 'Choose another photo' : 'Upload photo'}
          </button>
          {error && <p className="error">{error}</p>}

          <canvas
            ref={canvasRef}
            className="face-preview"
            style={{ width: PREVIEW_W, height: PREVIEW_H }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
          />
          {src ? (
            <p className="hint">Drag to move · scroll / pinch to zoom. Put your eyes in the circles, mouth on the line.</p>
          ) : (
            <p className="hint">Use a front-facing portrait with even lighting (JPG, PNG or WEBP).</p>
          )}

          {src && (
            <div className="controls">
              <label>
                Zoom
                <input
                  type="range"
                  min={-1.2}
                  max={1.6}
                  step={0.01}
                  value={Math.log(t.zoom)}
                  onChange={(e) => setT({ ...t, zoom: Math.exp(+e.target.value) })}
                />
              </label>
              <label>
                Rotate
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={0.5}
                  value={(t.rotation * 180) / Math.PI}
                  onChange={(e) => setT({ ...t, rotation: (+e.target.value * Math.PI) / 180 })}
                />
              </label>
              <label>
                Face height
                <input
                  type="range"
                  min={0.88}
                  max={1.12}
                  step={0.005}
                  value={t.stretch}
                  onChange={(e) => setT({ ...t, stretch: +e.target.value })}
                />
              </label>
              <label className="check">
                <input type="checkbox" checked={matchSkin} onChange={(e) => setMatchSkin(e.target.checked)} />
                Match body skin tone
              </label>
              <div className="row">
                {hasFaceDetector() && (
                  <button onClick={async () => setT((await autoAlign(src)) ?? t)}>Auto-align</button>
                )}
                <button onClick={() => setT(DEFAULT_TRANSFORM)}>Reset crop</button>
              </div>
            </div>
          )}

          <div className="row">
            <button className="primary" onClick={apply} disabled={!src}>
              Apply face
            </button>
            <button onClick={() => faceStore.set(null)} disabled={!applied}>
              Reset
            </button>
          </div>
        </aside>
      )}
    </>
  )
}

const clampZoom = (z: number) => Math.min(5, Math.max(0.3, z))
