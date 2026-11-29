/**
 * Multi-view, landmark-based face reconstruction for the fighter head.
 *
 * 1. Model landmarks: the fighter's own head is rendered orthographically in
 *    exactly its FACE_UV frame and run through MediaPipe Face Landmarker, so
 *    all 478 landmarks are known directly in the head's UV space (on the
 *    sculpted eyelids, lips, nostrils, jaw…). Cached per fighter.
 * 2. Shape: every scanned view's 3D landmarks are aligned to the head with a
 *    3D similarity transform (Horn/Umeyama: removes that view's head pose and
 *    scale) and averaged into a consensus landmark shape. Side views fix the
 *    depth that a single frontal image cannot. Head vertices are displaced
 *    towards it in 3D (Gaussian RBF), and the eyeballs follow their sockets.
 * 3. Texture: each view is warped into the head's UV layout (piecewise-affine,
 *    GPU). Per-vertex weights measure how squarely that view saw each part of
 *    the face (projected/frontal area ratio, back-facing = 0), so frontal views
 *    supply the centre and turned views the cheeks/jaw. Views are exposure-
 *    matched to the best frontal frame, then blended.
 * 4. Delight: low-frequency shading is divided out (feature-masked blur);
 *    the mean albedo becomes the body skin tone so face and neck match.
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
/** One scanned camera view. */
export interface FaceView {
  image: HTMLCanvasElement
  landmarks: FaceLandmarks
  /** Frontal views get priority for the face centre and exposure reference. */
  front: boolean
  score: number
}

type Vec = [number, number, number]

/**
 * Least-squares similarity transform (scale, rotation, translation) mapping
 * `src` onto `dst` (Horn's closed-form quaternion method).
 */
function alignSimilarity(src: Vec[], dst: Vec[]) {
  const n = src.length
  const ms: Vec = [0, 0, 0],
    md: Vec = [0, 0, 0]
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      ms[k] += src[i][k] / n
      md[k] += dst[i][k] / n
    }
  const S = [0, 0, 0, 0, 0, 0, 0, 0, 0] // S[a*3+b] = Σ a_a * b_b
  let ss = 0
  for (let i = 0; i < n; i++) {
    const a = [src[i][0] - ms[0], src[i][1] - ms[1], src[i][2] - ms[2]]
    const b = [dst[i][0] - md[0], dst[i][1] - md[1], dst[i][2] - md[2]]
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r * 3 + c] += a[r] * b[c]
    ss += a[0] * a[0] + a[1] * a[1] + a[2] * a[2]
  }
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S
  const N = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
  ]
  // dominant eigenvector by shifted power iteration
  const shift = N.flat().reduce((s, v) => s + Math.abs(v), 0)
  let q = [1, 0, 0, 0]
  for (let it = 0; it < 200; it++) {
    const nq = [0, 1, 2, 3].map((r) => N[r].reduce((s, v, c) => s + v * q[c], 0) + shift * q[r])
    const l = Math.hypot(...nq) || 1
    q = nq.map((v) => v / l)
  }
  const [w, x, y, z] = q
  const R = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ]
  let num = 0
  for (let i = 0; i < n; i++) {
    const a = [src[i][0] - ms[0], src[i][1] - ms[1], src[i][2] - ms[2]]
    for (let r = 0; r < 3; r++) num += (dst[i][r] - md[r]) * (R[r][0] * a[0] + R[r][1] * a[1] + R[r][2] * a[2])
  }
  const s = num / ss
  const apply = (p: Vec): Vec => {
    const a = [p[0] - ms[0], p[1] - ms[1], p[2] - ms[2]]
    return [0, 1, 2].map((r) => md[r] + s * (R[r][0] * a[0] + R[r][1] * a[1] + R[r][2] * a[2])) as Vec
  }
  return { s, apply }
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
  // 2. consensus 3D landmark shape from all views
  // ---------------------------------------------------------------------------
  private consensus(views: FaceView[], model: ModelLandmarks) {
    const n = 468
    const M = model.pos.slice(0, n) as Vec[]
    const acc = new Float64Array(n * 3)
    const ppm: number[] = []
    for (const v of views) {
      // image space → right-handed (x right, y up, z towards the camera)
      const P = v.landmarks.points.slice(0, n).map((p) => [p.x, -p.y, -p.z] as Vec)
      const { s, apply } = alignSimilarity(P, M)
      ppm.push(1 / s)
      for (let i = 0; i < n; i++) {
        const q = apply(P[i])
        acc[i * 3] += q[0]
        acc[i * 3 + 1] += q[1]
        acc[i * 3 + 2] += q[2]
      }
    }
    const MAX = 0.014
    const disp = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      let dx = acc[i * 3] / views.length - M[i][0]
      let dy = acc[i * 3 + 1] / views.length - M[i][1]
      // monocular depth is the least reliable axis: trust it less
      let dz = (acc[i * 3 + 2] / views.length - M[i][2]) * 0.7
      const len = Math.hypot(dx, dy, dz)
      if (len > MAX) {
        dx *= MAX / len
        dy *= MAX / len
        dz *= MAX / len
      }
      disp.set([dx, dy, dz], i * 3)
    }
    return { disp, ppm }
  }

  // ---------------------------------------------------------------------------
  // 3. multi-view texture: warp every view into UV space and blend
  // ---------------------------------------------------------------------------
  private topo: { tgt: [number, number][]; feather: number[]; tris: number[] } | null = null

  /** Shared warp mesh: 478 landmarks + a feather ring, triangulated in UV space. */
  private topology(model: ModelLandmarks) {
    if (this.topo) return this.topo
    const tgt = model.uv.slice()
    const ct = FACE_OVAL.reduce(
      (a, i) => [a[0] + tgt[i][0] / FACE_OVAL.length, a[1] + tgt[i][1] / FACE_OVAL.length],
      [0, 0],
    )
    for (const i of FACE_OVAL) tgt.push([ct[0] + (tgt[i][0] - ct[0]) * 1.2, ct[1] + (tgt[i][1] - ct[1]) * 1.2])
    const feather = tgt.map((_, i) => (i >= model.uv.length ? 0 : FACE_OVAL.includes(i) ? 0.85 : 1))
    const tris = delaunay(tgt.map(([u, v]) => [u * FACE_TEX_W, v * FACE_TEX_H]))
    this.topo = { tgt, feather, tris }
    return this.topo
  }

  /** Warps one view into UV space; alpha = feather × visibility weight / WMAX. */
  private warpView(view: FaceView, model: ModelLandmarks, renderer: WebGLRenderer, ppm: number) {
    const WMAX = 2.6
    const { tgt, feather, tris } = this.topology(model)
    const lm = view.landmarks
    const n = model.uv.length
    const src: [number, number][] = []
    for (let i = 0; i < n; i++) src.push([lm.points[i].x / lm.width, 1 - lm.points[i].y / lm.height])
    const cs = FACE_OVAL.reduce(
      (a, i) => [a[0] + src[i][0] / FACE_OVAL.length, a[1] + src[i][1] / FACE_OVAL.length],
      [0, 0],
    )
    for (const i of FACE_OVAL) src.push([cs[0] + (src[i][0] - cs[0]) * 1.2, cs[1] + (src[i][1] - cs[1]) * 1.2])

    // visibility: projected-area / frontal-area ratio ≈ (n·view) / (n·z)
    const acc = new Float32Array(tgt.length),
      cnt = new Float32Array(tgt.length)
    const px = (i: number) => src[i][0] * lm.width,
      py = (i: number) => src[i][1] * lm.height // y up
    const mu = (i: number) => tgt[i][0] * FACE_UV.width,
      mv = (i: number) => tgt[i][1] * FACE_UV.height
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]]
      const img = (px(b) - px(a)) * (py(c) - py(a)) - (px(c) - px(a)) * (py(b) - py(a))
      const uv = (mu(b) - mu(a)) * (mv(c) - mv(a)) - (mu(c) - mu(a)) * (mv(b) - mv(a))
      if (Math.abs(uv) < 1e-12) continue
      const r = img / (uv * ppm * ppm)
      const w = Math.min(Math.max(r, 0), 1.6) ** 2 * (view.front ? 1.3 : 1) * (0.6 + 0.4 * view.score)
      for (const k of [a, b, c]) {
        acc[k] += w
        cnt[k]++
      }
    }
    const weight = Array.from(acc, (v, i) => Math.min(WMAX, cnt[i] ? v / cnt[i] : 0) / WMAX)

    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(tgt.flatMap(([u, v]) => [u * 2 - 1, v * 2 - 1, 0])), 3))
    geo.setAttribute('src', new BufferAttribute(new Float32Array(src.flat()), 2))
    geo.setAttribute('feather', new BufferAttribute(new Float32Array(feather), 1))
    geo.setAttribute('weight', new BufferAttribute(new Float32Array(weight), 1))
    geo.setIndex(tris)
    const tex = new CanvasTexture(view.image)
    tex.colorSpace = NoColorSpace // raw sRGB bytes; linearised on the CPU
    tex.minFilter = LinearMipmapLinearFilter
    tex.generateMipmaps = true
    const mat = new ShaderMaterial({
      uniforms: { map: { value: tex } },
      vertexShader: /* glsl */ `
        attribute vec2 src; attribute float feather; attribute float weight;
        varying vec2 vSrc; varying float vF; varying float vW;
        void main() { vSrc = src; vF = feather; vW = weight; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; varying vec2 vSrc; varying float vF; varying float vW;
        void main() {
          vec3 c = texture2D(map, vSrc).rgb;
          float f = vF * vF * (3.0 - 2.0 * vF);
          gl_FragColor = vec4(c, f * vW);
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
    const data = out.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, FACE_TEX_W, FACE_TEX_H).data
    out.width = out.height = 0
    return data
  }

  /** Feature (eyes, brows, lips) mask in UV pixels, 0..255 in the red channel. */
  private featureMask(model: ModelLandmarks) {
    const W = FACE_TEX_W,
      H = FACE_TEX_H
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
    return m.getImageData(0, 0, W, H).data
  }

  private fuse(views: FaceView[], model: ModelLandmarks, renderer: WebGLRenderer, ppm: number[]) {
    const W = FACE_TEX_W,
      H = FACE_TEX_H,
      N = W * H
    const lut = Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255))
    const mask = this.featureMask(model)
    const warped = views.map((v, i) => this.warpView(v, model, renderer, ppm[i]))
    // exposure: per-channel mean skin colour of each view in their shared region
    const means = warped.map((d) => {
      const m = [0, 0, 0]
      let w = 0
      for (let p = 0; p < N; p++) {
        const a = d[p * 4 + 3]
        if (a < 40 || mask[p * 4] > 0) continue
        for (let c = 0; c < 3; c++) m[c] += lut[d[p * 4 + c]]
        w++
      }
      return w > 500 ? m.map((v) => v / w) : null
    })
    let ref = 0
    views.forEach((v, i) => {
      if (means[i] && (!means[ref] || (v.front && (!views[ref].front || v.score > views[ref].score)))) ref = i
    })
    const sum = new Float32Array(N * 3),
      sumA = new Float32Array(N)
    warped.forEach((d, i) => {
      const gain = [0, 1, 2].map((c) =>
        means[i] && means[ref] ? Math.min(1.6, Math.max(0.6, means[ref]![c] / Math.max(means[i]![c], 1e-4))) : 1,
      )
      for (let p = 0; p < N; p++) {
        const a = d[p * 4 + 3] / 255
        if (a <= 0) continue
        for (let c = 0; c < 3; c++) sum[p * 3 + c] += lut[d[p * 4 + c]] * gain[c] * a
        sumA[p] += a
      }
    })
    const out = new ImageData(W, H)
    for (let p = 0; p < N; p++) {
      const a = sumA[p]
      if (a <= 1e-4) continue
      for (let c = 0; c < 3; c++) out.data[p * 4 + c] = Math.round(Math.min(1, linearToSrgb(sum[p * 3 + c] / a)) * 255)
      out.data[p * 4 + 3] = Math.round((1 - Math.exp(-a * 5)) * 255)
    }
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    canvas.getContext('2d', { willReadFrequently: true })!.putImageData(out, 0, 0)
    return canvas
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
    const mask = this.featureMask(model)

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
  /** Displaces head vertices by the consensus landmark offsets (3D Gaussian RBF). */
  private morph(disp: Float32Array, model: ModelLandmarks, strength: number) {
    const n = disp.length / 3
    const sigma2 = 2 * 0.009 ** 2
    const field = (x: number, y: number, z: number): [number, number, number, number] => {
      let sw = 0,
        sx = 0,
        sy = 0,
        sz = 0
      for (let i = 0; i < n; i++) {
        const [lx, ly, lz] = model.pos[i]
        const d2 = (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2
        if (d2 > sigma2 * 4.5) continue
        const wgt = Math.exp(-d2 / sigma2)
        sw += wgt
        sx += wgt * disp[i * 3]
        sy += wgt * disp[i * 3 + 1]
        sz += wgt * disp[i * 3 + 2]
      }
      if (sw < 1e-6) return [0, 0, 0, 0]
      const k = (smoothstep(0.15, 0.8, sw) * strength) / sw
      return [sx * k, sy * k, sz * k, smoothstep(0.15, 0.8, sw)]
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
      const [dx, dy, dz, f] = field(x, y, z)
      const neck = smoothstep(1.545, 1.575, y)
      pos[v * 3] = x + dx * neck
      pos[v * 3 + 1] = y + dy * neck
      pos[v * 3 + 2] = z + dz * neck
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
      const [dx, dy, dz] = field(HX + EYE_OFFSET[0] * (i === 0 ? 1 : -1), HY + EYE_OFFSET[1], HZ + EYE_OFFSET[2] + 0.01)
      const r = this.eyeRestLocal[i]
      e.position.set(r[0] + dx, r[1] + dy, r[2] + dz)
    })
  }

  // ---------------------------------------------------------------------------

  /** Reconstructs the face from one or more scanned views and applies it. */
  async fit(views: FaceView[], opts: FaceFitOptions, ctx: FaceFitContext): Promise<FaceFitResult> {
    if (!views.length) throw new Error('No face views captured.')
    const model = await this.modelLandmarks(ctx)
    const { disp, ppm } = this.consensus(views, model)
    const fused = this.fuse(views, model, ctx.renderer, ppm)
    const lit = this.delight(fused, model)
    fused.width = fused.height = 0
    this.morph(disp, model, Math.max(0, Math.min(1, opts.shape)))
    this.mapper.apply({ canvas: lit.canvas, skinTone: opts.matchSkin ? lit.skin : null })
    const warnings = [...lit.warnings]
    if (!views.some((v) => !v.front)) warnings.push('Only frontal views: cheeks and depth are estimated.')
    return { texture: lit.canvas, warnings }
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
