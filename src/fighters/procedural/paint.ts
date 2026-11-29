/**
 * Hand-painted-style vertex colouring (late-90s/early-2000s console look):
 * colour is authored procedurally per region and multiplied by baked AO.
 */
import type { CostumePalette } from '../definitions'
import { EYE_OFFSET, HEAD_CENTER } from '../rig'
import { alongWrist } from './anatomy'
import { BELT_Y } from './costume'
import { hexToLinear, mixRGB, mulRGB, smoothstep, type RGB } from './math'
import { fbm, vnoise } from './noise'

export type Painter = (x: number, y: number, z: number) => RGB

const [HX, HY, HZ] = HEAD_CENTER

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const vx = bx - ax,
    vy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)))
  return Math.hypot(px - ax - vx * t, py - ay - vy * t)
}

export function makePainters(p: CostumePalette) {
  const skin = hexToLinear(p.skin)
  const hair = hexToLinear(p.hair)
  const lips = hexToLinear(p.lips)
  const flush: RGB = [skin[0] * 1.1, skin[1] * 0.82, skin[2] * 0.78]

  const skinBase = (x: number, y: number, z: number): RGB => {
    const m = fbm(x * 70, y * 70, z * 70, 2)
    return mulRGB(skin, 0.93 + 0.14 * m)
  }

  const body: Painter = (x, y, z) => {
    let c = skinBase(x, y, z)
    // subtle flush on elbows, deltoids and knuckles
    const knuckle = smoothstep(0.07, 0.1, alongWrist(Math.abs(x), y, z))
    c = mixRGB(c, flush, 0.35 * knuckle)
    return c
  }

  const head: Painter = (x, y, z) => {
    const lx = x - HX,
      ly = y - HY,
      lz = z - HZ
    const ax = Math.abs(lx)
    let c = skinBase(x, y, z)

    // warm zones: cheeks, nose, ears
    const cheek = Math.exp(-(((ax - 0.045) / 0.022) ** 2 + ((ly + 0.03) / 0.022) ** 2)) * smoothstep(0.04, 0.07, lz)
    const nose = Math.exp(-((lx / 0.014) ** 2 + ((ly + 0.03) / 0.016) ** 2)) * smoothstep(0.1, 0.115, lz)
    const ear = smoothstep(0.068, 0.078, ax) * smoothstep(0.03, 0.0, lz + 0.02) * smoothstep(-0.05, -0.03, ly)
    c = mixRGB(c, flush, Math.min(1, 0.4 * cheek + 0.45 * nose + 0.35 * ear))

    // lips
    const lipQ = (lx / 0.025) ** 2 + ((ly + 0.0635) / 0.0125) ** 2
    const lipMask = (1 - smoothstep(0.75, 1.1, lipQ)) * smoothstep(0.075, 0.088, lz)
    c = mixRGB(c, lips, 0.85 * lipMask)

    // stubble / beard shadow on jaw, chin and upper lip
    const beard =
      smoothstep(-0.03, -0.05, ly) *
      smoothstep(-0.03, 0.02, lz) *
      smoothstep(-0.135, -0.11, ly) *
      (1 - lipMask) *
      (1 - smoothstep(0.065, 0.08, ax) * smoothstep(-0.05, -0.03, ly))
    const speck = 0.6 + 0.4 * vnoise(x * 900, y * 900, z * 900)
    c = mixRGB(c, mulRGB(hair, 1.6), 0.32 * beard * speck)

    // eyebrows
    const bd = Math.min(
      segDist(ax, ly, 0.012, 0.022, 0.032, 0.029),
      segDist(ax, ly, 0.032, 0.029, 0.053, 0.022),
    )
    const strokes = 0.75 + 0.25 * vnoise(ax * 1400, ly * 300, 0)
    const brow = (1 - smoothstep(0.0028, 0.0048, bd)) * smoothstep(0.075, 0.085, lz) * strokes
    c = mixRGB(c, hair, 0.9 * brow)

    // lash line / eyelid shading
    const ex = ax - EYE_OFFSET[0]
    const eq = (ex / 0.0138) ** 2 + ((ly + 0.0015 - 0.08 * ex) / 0.0054) ** 2
    const rim = (1 - smoothstep(1.0, 2.2, eq)) * smoothstep(0.07, 0.08, lz)
    const upper = ly > -0.0015 + 0.08 * ex ? 0.75 : 0.35
    c = mixRGB(c, mulRGB(hair, 0.8), upper * rim)
    const lid = Math.exp(-((ex / 0.018) ** 2 + ((ly - 0.009) / 0.008) ** 2)) * smoothstep(0.07, 0.085, lz)
    c = mulRGB(c, 1 - 0.18 * lid)
    return c
  }

  const hairP: Painter = (x, y, z) => {
    const v = fbm(x * 260, y * 120, z * 60, 2)
    return mulRGB(hair, 0.75 + 0.6 * v)
  }

  const flat =
    (hex: string, variation = 0.08, freq = 40): Painter =>
    (x, y, z) =>
      mulRGB(hexToLinear(hex), 1 - variation / 2 + variation * fbm(x * freq, y * freq, z * freq, 2))

  const top = flat(p.top, 0.1, 25)
  const pants = flat(p.pants, 0.14, 18)
  const headband = flat(p.headband, 0.1, 60)

  const beltLeather = hexToLinear(p.belt)
  const belt: Painter = (x, y, z) => {
    const e = Math.abs(y - BELT_Y)
    const stitch = e > 0.0115 && e < 0.0135 && Math.sin(Math.atan2(x, z) * 140) > 0 ? 1 : 0
    return mulRGB(beltLeather, (0.9 + 0.2 * fbm(x * 60, y * 60, z * 60, 2)) * (1 + 0.8 * stitch))
  }

  const bootLeather = hexToLinear(p.boots)
  const sole = hexToLinear(p.sole)
  const laces = hexToLinear(p.laces)
  const boot: Painter = (x, y, z) => {
    const ax = Math.abs(x)
    if (y < 0.031) return mulRGB(sole, y < 0.012 ? 0.85 : 1.1)
    const wear = fbm(ax * 50, y * 50, z * 50, 3)
    let c = mulRGB(bootLeather, 0.85 + 0.35 * wear)
    const lace =
      Math.exp(-(((ax - 0.108) / 0.014) ** 2)) * smoothstep(0.03, 0.09, z) * smoothstep(0.17, 0.12, z) * (y > 0.08 ? 1 : 0)
    c = mixRGB(c, laces, 0.8 * lace)
    if (y > 0.235) c = mulRGB(c, 0.7) // padded collar
    return c
  }

  const gloveLeather = hexToLinear(p.gloves)
  const cuff = hexToLinear(p.gloveCuff)
  const stripe = hexToLinear(p.wrapStripe)
  const glove: Painter = (x, y, z) => {
    const along = alongWrist(Math.abs(x), y, z)
    if (along < -0.012) {
      if (along > -0.037 && along < -0.029) return stripe
      return mulRGB(cuff, 0.9 + 0.2 * vnoise(x * 300, y * 300, z * 300))
    }
    return mulRGB(gloveLeather, 0.88 + 0.24 * fbm(x * 80, y * 80, z * 80, 2))
  }

  return { body, head, hair: hairP, top, pants, belt, boot, glove, headband }
}
