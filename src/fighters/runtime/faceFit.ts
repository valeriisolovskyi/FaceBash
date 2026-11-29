/**
 * Landmark-based face fitting.
 *
 * 1. Model landmarks: the fighter's own head is rendered orthographically in
 *    exactly its FACE_UV frame and run through MediaPipe Face Landmarker, so
 *    all 478 landmarks are known directly in the head's UV space (they sit on
 *    the sculpted eyelids, lips, nostrils, jaw…). Cached per fighter.
 * 2. Warp: the photo's 478 landmarks are mapped onto those UV landmarks with a
 *    piecewise-affine (Delaunay) warp on the GPU, plus a feathered ring
 *    outside the face contour. Eyes, nose and mouth therefore land exactly on
 *    the 3D features regardless of the person's proportions or head roll.
 * 3. Delight: low-frequency shading in the photo is divided out (masked,
 *    feature-aware blur), keeping skin detail. The scene lights the 3D head,
 *    and the mean albedo becomes the body skin tone so face and neck match.
 * 4. Shape: head vertices near the face are displaced towards the person's
 *    landmark proportions (2D similarity-aligned residuals, Gaussian RBF),
 *    so the head itself takes on their eye spacing, nose, mouth and jaw.
 */
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  WebGLRenderTarget,
  type ColorSpace,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three'
import { delaunay } from '../../face/delaunay'
import type { FaceLandmarks } from '../../face/landmarker'
import { BROW_A, BROW_B, EYE_A, EYE_B, FACE_OVAL, LIPS_OUTER } from '../../face/landmarkSets'
import { smoothstep, srgbToLinear } from '../procedural/math'
import { EYE_OFFSET, FACE_UV, HEAD_CENTER, type V3 } from '../rig'
import type { FaceMapper } from './faceMapping'

export const FACE_TEX_W = 512
export const FACE_TEX_H = 768

export interface FaceFitContext {
  renderer: WebGLRenderer
  detect: (image: HTMLCanvasElement) => Promise<FaceLandmarks | null>
}
export interface FaceFitOptions {
  /** 0 = keep the sculpted head shape, 1 = full landmark-driven shape match. */
  shape: number
  matchSkin: boolean
}
export interface FaceFitResult {
  texture: HTMLCanvasElement
  warnings: string[]
}

interface ModelLandmarks {
  uv: [number, number][]
  pos: V3[]
}

const [HX, HY, HZ] = HEAD_CENTER
const uvToX = (u: number) => HX + (u - 0.5) * FACE_UV.width
const uvToY = (v: number) => HY + FACE_UV.yOffset + (v - 0.5) * FACE_UV.height

/** Renders a scene to an offscreen target and returns it as a canvas (top row first). */
function renderToCanvas(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: OrthographicCamera,
  W: number,
  H: number,
  colorSpace: ColorSpace,
): HTMLCanvasElement {
  const rt = new WebGLRenderTarget(W, H)
  rt.texture.colorSpace = colorSpace
  const prevRT = renderer.getRenderTarget()
  const prevColor = renderer.getClearColor(new Color())
  const prevAlpha = renderer.getClearAlpha()
  renderer.setRenderTarget(rt)
  renderer.setClearColor(0x000000, 0)
  renderer.clear()
  renderer.render(scene, camera)
  const buf = new Uint8Array(W * H * 4)
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf)
  renderer.setRenderTarget(prevRT)
  renderer.setClearColor(prevColor, prevAlpha)
  rt.dispose()
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  const img = ctx.createImageData(W, H)
  for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4)
  ctx.putImageData(img, 0, 0)
  return c
}

/** Three passes of a separable box blur ≈ Gaussian. */
function blur(src: Float32Array, W: number, H: number, r: number): Float32Array {
  let a = src.slice(),
    b = new Float32Array(src.length)
  const pass = (from: Float32Array, to: Float32Array, horizontal: boolean) => {
    const len = horizontal ? W : H,
      lines = horizontal ? H : W
    const at = (line: number, i: number) => (horizontal ? line * W + i : i * W + line)
    const norm = 1 / (2 * r + 1)
    for (let l = 0; l < lines; l++) {
      let acc = 0
      for (let i = -r; i <= r; i++) acc += from[at(l, Math.min(len - 1, Math.max(0, i)))]
      for (let i = 0; i < len; i++) {
        to[at(l, i)] = acc * norm
        acc += from[at(l, Math.min(len - 1, i + r + 1))] - from[at(l, Math.max(0, i - r))]
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    pass(a, b, true)
    pass(b, a, false)
  }
  return a
}

const linearToSrgb = (c: number) =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(c, 0), 1 / 2.4) - 0.055

export class FaceFitter {
  private head: Mesh
  private extras: Mesh[]
  private eyes: Mesh[]
  private eyeRestLocal: V3[]
  private eyeMaterial: Material
  private mapper: FaceMapper
  private origPos: Float32Array
  private origNormal: Float32Array
  private model: Promise<ModelLandmarks> | null = null
  private zGrid: Map<number, number> | null = null

  constructor(head: Mesh, extras: Mesh[], eyes: Mesh[], mapper: FaceMapper) {
    this.head = head
    this.extras = extras
    this.eyes = eyes
    this.eyeRestLocal = eyes.map((e) => [e.position.x, e.position.y, e.position.z])
    this.eyeMaterial = eyes[0].material as Material
    this.mapper = mapper
    this.origPos = (head.geometry.getAttribute('position').array as Float32Array).slice()
    this.origNormal = (head.geometry.getAttribute('normal').array as Float32Array).slice()
  }

  // ---------------------------------------------------------------------------
  // 1. landmarks of the fighter's own face, in UV space and 3D
  // ---------------------------------------------------------------------------
  private modelLandmarks(ctx: FaceFitContext) {
    if (!this.model) {
      this.model = this.computeModelLandmarks(ctx)
      this.model.catch(() => (this.model = null))
    }
    return this.model
  }

  /** Front-most head surface z at (x, y), from the rest-pose vertices. */
  private surfaceZ(x: number, y: number) {
    const cell = 0.0015
    if (!this.zGrid) {
      this.zGrid = new Map()
      const p = this.origPos
      for (let i = 0; i < p.length; i += 3) {
        const key = Math.round(p[i] / cell) * 100000 + Math.round(p[i + 1] / cell)
        const z = p[i + 2]
        if (z > (this.zGrid.get(key) ?? -Infinity)) this.zGrid.set(key, z)
      }
    }
    const cx = Math.round(x / cell),
      cy = Math.round(y / cell)
    let best = -Infinity
    for (let dx = -3; dx <= 3; dx++)
      for (let dy = -3; dy <= 3; dy++) best = Math.max(best, this.zGrid.get((cx + dx) * 100000 + cy + dy) ?? -Infinity)
    return Number.isFinite(best) ? best : HZ + 0.08
  }

  private async computeModelLandmarks(ctx: FaceFitContext): Promise<ModelLandmarks> {
    const scene = new Scene()
    const temp: { dispose(): void }[] = []
    const g = new BufferGeometry()
    // independent copies: disposing this temp geometry must not free the head's buffers
    g.setAttribute('position', new BufferAttribute(this.origPos.slice(), 3))
    g.setAttribute('normal', new BufferAttribute(this.origNormal.slice(), 3))
    g.setAttribute('color', this.head.geometry.getAttribute('color').clone())
    g.setIndex(this.head.geometry.getIndex()!.clone())
    const add = (geo: BufferGeometry, mat: Material, setup?: (o: Object3D) => void) => {
      const m = new Mesh(geo, mat)
      setup?.(m)
      scene.add(m)
    }
    const vc = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })
    temp.push(g, vc)
    add(g, vc)
    for (const e of this.extras) add(e.geometry, vc)
    this.eyes.forEach((e, i) =>
      add(e.geometry, this.eyeMaterial, (m) => {
        m.position.set(HX + EYE_OFFSET[0] * (i === 0 ? 1 : -1), HY + EYE_OFFSET[1], HZ + EYE_OFFSET[2])
        m.rotation.y = -Math.PI / 2
      }),
    )
    scene.add(new AmbientLight(0xffffff, 1.3))
    const key = new DirectionalLight(0xffffff, 1.8)
    key.position.set(0.2, 0.3, 1)
    scene.add(key)
    const cam = new OrthographicCamera(
      -FACE_UV.width / 2,
      FACE_UV.width / 2,
      FACE_UV.yOffset + FACE_UV.height / 2,
      FACE_UV.yOffset - FACE_UV.height / 2,
      0.01,
      2,
    )
    cam.position.set(HX, HY, HZ + 1)
    cam.updateMatrixWorld()
    const canvas = renderToCanvas(ctx.renderer, scene, cam, FACE_TEX_W, FACE_TEX_H, SRGBColorSpace)
    temp.forEach((t) => t.dispose())

    const lm = await ctx.detect(canvas)
    if (!lm) throw new Error("Could not locate landmarks on the fighter's own face.")
    const uv = lm.points.map((p) => [p.x / FACE_TEX_W, 1 - p.y / FACE_TEX_H] as [number, number])
    const pos = uv.map(([u, v]) => {
      const x = uvToX(u),
        y = uvToY(v)
      return [x, y, this.surfaceZ(x, y)] as V3
    })
    return { uv, pos }
  }

  // ---------------------------------------------------------------------------
  // 2. piecewise-affine warp of the photo into the head's UV layout (GPU)
  // ---------------------------------------------------------------------------
  private warp(photo: HTMLCanvasElement, lm: FaceLandmarks, model: ModelLandmarks, renderer: WebGLRenderer) {
    const n = Math.min(lm.points.length, model.uv.length)
    const src: [number, number][] = []
    const tgt: [number, number][] = []
    const alpha: number[] = []
    for (let i = 0; i < n; i++) {
      src.push([lm.points[i].x / lm.width, 1 - lm.points[i].y / lm.height])
      tgt.push(model.uv[i])
      alpha.push(1)
    }
    // feather ring just outside the face contour (cheeks → ears, brow → hairline)
    const centroid = (pts: [number, number][]) =>
      FACE_OVAL.reduce((a, i) => [a[0] + pts[i][0] / FACE_OVAL.length, a[1] + pts[i][1] / FACE_OVAL.length], [0, 0])
    const cs = centroid(src),
      ct = centroid(tgt)
    for (const i of FACE_OVAL) {
      src.push([cs[0] + (src[i][0] - cs[0]) * 1.2, cs[1] + (src[i][1] - cs[1]) * 1.2])
      tgt.push([ct[0] + (tgt[i][0] - ct[0]) * 1.2, ct[1] + (tgt[i][1] - ct[1]) * 1.2])
      alpha.push(0)
    }
    // soften the outermost contour row too, so the edge never shows
    for (const i of FACE_OVAL) alpha[i] = 0.85

    const tris = delaunay(tgt.map(([u, v]) => [u * FACE_TEX_W, v * FACE_TEX_H]))
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(tgt.flatMap(([u, v]) => [u * 2 - 1, v * 2 - 1, 0])), 3))
    geo.setAttribute('src', new BufferAttribute(new Float32Array(src.flat()), 2))
    geo.setAttribute('alpha', new BufferAttribute(new Float32Array(alpha), 1))
    geo.setIndex(tris)

    const tex = new CanvasTexture(photo)
    tex.colorSpace = NoColorSpace // keep raw sRGB bytes; linearised on the CPU later
    tex.minFilter = LinearMipmapLinearFilter
    tex.generateMipmaps = true
    const mat = new ShaderMaterial({
      uniforms: { map: { value: tex } },
      vertexShader: /* glsl */ `
        attribute vec2 src; attribute float alpha;
        varying vec2 vSrc; varying float vA;
        void main() { vSrc = src; vA = alpha; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; varying vec2 vSrc; varying float vA;
        void main() {
          vec3 c = texture2D(map, vSrc).rgb;
          float a = vA * vA * (3.0 - 2.0 * vA);
          gl_FragColor = vec4(c, a);
        }`,
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
    })
    const mesh = new Mesh(geo, mat)
    mesh.frustumCulled = false
    const scene = new Scene()
    scene.add(mesh)
    const out = renderToCanvas(renderer, scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1), FACE_TEX_W, FACE_TEX_H, NoColorSpace)
    geo.dispose()
    mat.dispose()
    tex.dispose()
    return out
  }

  // ---------------------------------------------------------------------------
  // 3. remove the photo's lighting, keep detail; measure skin albedo
  // ---------------------------------------------------------------------------
  private delight(warped: HTMLCanvasElement, model: ModelLandmarks) {
    const W = FACE_TEX_W,
      H = FACE_TEX_H,
      N = W * H
    const data = warped.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data

    // features (eyes, brows, lips) must not drive the shading estimate
    const mc = document.createElement('canvas')
    mc.width = W
    mc.height = H
    const m = mc.getContext('2d', { willReadFrequently: true })!
    m.fillStyle = m.strokeStyle = '#fff'
    m.lineWidth = 14
    m.lineJoin = 'round'
    for (const poly of [EYE_A, EYE_B, BROW_A, BROW_B, LIPS_OUTER]) {
      m.beginPath()
      poly.forEach((i, k) => {
        const x = model.uv[i][0] * W,
          y = (1 - model.uv[i][1]) * H
        if (k) m.lineTo(x, y)
        else m.moveTo(x, y)
      })
      m.closePath()
      m.fill()
      m.stroke()
    }
    const mask = m.getImageData(0, 0, W, H).data

    const lut = Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255))
    const ch = [new Float32Array(N), new Float32Array(N), new Float32Array(N)]
    const w = new Float32Array(N)
    const wc = [new Float32Array(N), new Float32Array(N), new Float32Array(N)]
    let sw = 0
    const mean = [0, 0, 0]
    for (let p = 0; p < N; p++) {
      const a = data[p * 4 + 3] / 255
      for (let c = 0; c < 3; c++) ch[c][p] = lut[data[p * 4 + c]]
      const lum = 0.2126 * ch[0][p] + 0.7152 * ch[1][p] + 0.0722 * ch[2][p]
      // skin pixels only: opaque, not a feature, not blown out or in deep shadow
      const ww = a * a * (1 - mask[p * 4] / 255) * (lum > 0.01 && lum < 0.9 ? 1 : 0)
      w[p] = ww
      sw += ww
      for (let c = 0; c < 3; c++) {
        wc[c][p] = ch[c][p] * ww
        mean[c] += ch[c][p] * ww
      }
    }
    const warnings: string[] = []
    if (sw < 2000) return { canvas: warped, skin: null as V3 | null, warnings: ['Could not measure skin tone.'] }
    for (let c = 0; c < 3; c++) mean[c] /= sw

    const R = 26 // ≈ σ 45 px ≈ 14 mm on the face: removes broad shading only
    const bw = blur(w, W, H, R)
    const bc = wc.map((a) => blur(a, W, H, R))
    const out = new ImageData(W, H)
    for (let p = 0; p < N; p++) {
      for (let c = 0; c < 3; c++) {
        let v = ch[c][p]
        if (bw[p] > 1e-3) {
          const local = bc[c][p] / bw[p]
          const gain = Math.min(2.2, Math.max(0.5, Math.pow(mean[c] / Math.max(local, 1e-4), 0.85)))
          v *= gain
        }
        out.data[p * 4 + c] = Math.round(Math.min(1, linearToSrgb(v)) * 255)
      }
      out.data[p * 4 + 3] = data[p * 4 + 3]
    }
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    canvas.getContext('2d')!.putImageData(out, 0, 0)
    const lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2]
    if (lum < 0.04) warnings.push('The photo is very dark; colours may be inaccurate.')
    return { canvas, skin: mean as V3, warnings }
  }

  // ---------------------------------------------------------------------------
  // 4. reshape the head towards the person's proportions
  // ---------------------------------------------------------------------------
  private morph(lm: FaceLandmarks, model: ModelLandmarks, strength: number) {
    const n = Math.min(468, lm.points.length)
    // 2D similarity (Procrustes) alignment of photo landmarks onto the model
    let px = 0,
      py = 0,
      mx = 0,
      my = 0
    for (let i = 0; i < n; i++) {
      px += lm.points[i].x / n
      py += -lm.points[i].y / n
      mx += model.pos[i][0] / n
      my += model.pos[i][1] / n
    }
    let sxx = 0,
      sxy = 0,
      sp = 0
    for (let i = 0; i < n; i++) {
      const ax = lm.points[i].x - px,
        ay = -lm.points[i].y - py
      const bx = model.pos[i][0] - mx,
        by = model.pos[i][1] - my
      sxx += ax * bx + ay * by
      sxy += ax * by - ay * bx
      sp += ax * ax + ay * ay
    }
    const theta = Math.atan2(sxy, sxx)
    const s = Math.hypot(sxx, sxy) / sp
    const c = Math.cos(theta) * s,
      sn = Math.sin(theta) * s
    const MAX = 0.012
    const disp = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      const ax = lm.points[i].x - px,
        ay = -lm.points[i].y - py
      let dx = mx + ax * c - ay * sn - model.pos[i][0]
      let dy = my + ax * sn + ay * c - model.pos[i][1]
      const len = Math.hypot(dx, dy)
      if (len > MAX) {
        dx *= MAX / len
        dy *= MAX / len
      }
      disp[i * 2] = dx * strength
      disp[i * 2 + 1] = dy * strength
    }

    const sigma2 = 2 * 0.009 ** 2
    const field = (x: number, y: number, z: number): [number, number, number] => {
      let sw = 0,
        sx = 0,
        sy = 0
      for (let i = 0; i < n; i++) {
        const [lx, ly, lz] = model.pos[i]
        const d2 = (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2
        if (d2 > sigma2 * 4.5) continue
        const wgt = Math.exp(-d2 / sigma2)
        sw += wgt
        sx += wgt * disp[i * 2]
        sy += wgt * disp[i * 2 + 1]
      }
      if (sw < 1e-6) return [0, 0, 0]
      const fall = smoothstep(0.15, 0.8, sw)
      return [(sx / sw) * fall, (sy / sw) * fall, fall]
    }

    const geo = this.head.geometry
    const posAttr = geo.getAttribute('position')
    const pos = posAttr.array as Float32Array
    const weights = new Float32Array(pos.length / 3)
    pos.set(this.origPos)
    for (let v = 0; v < weights.length; v++) {
      const x = this.origPos[v * 3],
        y = this.origPos[v * 3 + 1],
        z = this.origPos[v * 3 + 2]
      if (z - HZ < -0.03 || y < 1.545) continue
      const [dx, dy, f] = field(x, y, z)
      const neck = smoothstep(1.545, 1.575, y)
      pos[v * 3] = x + dx * neck
      pos[v * 3 + 1] = y + dy * neck
      weights[v] = f * neck
    }
    posAttr.needsUpdate = true
    // recompute normals where the surface moved; keep the analytic ones elsewhere
    geo.computeVertexNormals()
    const nrm = geo.getAttribute('normal')
    const na = nrm.array as Float32Array
    for (let v = 0; v < weights.length; v++) {
      const t = weights[v]
      let ax = this.origNormal[v * 3] + (na[v * 3] - this.origNormal[v * 3]) * t
      let ay = this.origNormal[v * 3 + 1] + (na[v * 3 + 1] - this.origNormal[v * 3 + 1]) * t
      let az = this.origNormal[v * 3 + 2] + (na[v * 3 + 2] - this.origNormal[v * 3 + 2]) * t
      const l = Math.hypot(ax, ay, az) || 1
      na[v * 3] = ax / l
      na[v * 3 + 1] = ay / l
      na[v * 3 + 2] = az / l
    }
    nrm.needsUpdate = true

    // eyeballs follow their sockets
    this.eyes.forEach((e, i) => {
      const [dx, dy] = field(HX + EYE_OFFSET[0] * (i === 0 ? 1 : -1), HY + EYE_OFFSET[1], HZ + EYE_OFFSET[2] + 0.01)
      const r = this.eyeRestLocal[i]
      e.position.set(r[0] + dx, r[1] + dy, r[2])
    })
  }

  private checks(lm: FaceLandmarks): string[] {
    const w: string[] = []
    const P = lm.points
    const eyeDist = Math.hypot(P[263].x - P[33].x, P[263].y - P[33].y)
    if (eyeDist < 70) w.push('The face is small in this photo; use a closer, higher-resolution portrait.')
    const mouthOpen = Math.hypot(P[13].x - P[14].x, P[13].y - P[14].y) / Math.hypot(P[61].x - P[291].x, P[61].y - P[291].y)
    if (mouthOpen > 0.12) w.push('Mouth is open; a neutral, closed-mouth expression maps best.')
    if (lm.matrix) {
      const m = lm.matrix
      const sx = Math.hypot(m[0], m[1], m[2]) || 1
      const yaw = Math.atan2(m[8] / sx, m[10] / sx)
      const pitch = Math.asin(Math.max(-1, Math.min(1, -m[9] / sx)))
      if (Math.abs(yaw) > 0.3) w.push('Head is turned sideways; a straight-on photo gives the best likeness.')
      if (Math.abs(pitch) > 0.3) w.push('Head is tilted up/down; look straight into the camera.')
    }
    return w
  }

  // ---------------------------------------------------------------------------

  async fit(photo: HTMLCanvasElement, lm: FaceLandmarks, opts: FaceFitOptions, ctx: FaceFitContext): Promise<FaceFitResult> {
    const model = await this.modelLandmarks(ctx)
    const warnings = this.checks(lm)
    const warped = this.warp(photo, lm, model, ctx.renderer)
    const lit = this.delight(warped, model)
    this.morph(lm, model, Math.max(0, Math.min(1, opts.shape)))
    this.mapper.apply({ canvas: lit.canvas, skinTone: opts.matchSkin ? lit.skin : null })
    return { texture: lit.canvas, warnings: [...warnings, ...lit.warnings] }
  }

  reset() {
    this.mapper.clear()
    const geo = this.head.geometry
    ;(geo.getAttribute('position').array as Float32Array).set(this.origPos)
    ;(geo.getAttribute('normal').array as Float32Array).set(this.origNormal)
    geo.getAttribute('position').needsUpdate = true
    geo.getAttribute('normal').needsUpdate = true
    this.eyes.forEach((e, i) => e.position.set(...this.eyeRestLocal[i]))
  }

  dispose() {
    this.reset()
  }
}
