/**
 * Procedural canvas textures for the street arena. Everything is generated
 * locally at startup (no downloads) and cached; seeds keep the city stable.
 */
import { CanvasTexture, LinearSRGBColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

export function toTex(c: HTMLCanvasElement, opts: { srgb?: boolean; repeat?: boolean } = {}): CanvasTexture {
  const t = new CanvasTexture(c)
  t.colorSpace = opts.srgb === false ? LinearSRGBColorSpace : SRGBColorSpace
  if (opts.repeat !== false) t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 8
  return t
}

const cache = new Map<string, unknown>()
export function cached<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key) as T
}

/** Per-pixel grain on top of whatever is drawn. */
export function grain(g: CanvasRenderingContext2D, w: number, h: number, amount: number, r: () => number) {
  const img = g.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount
    d[i] += n
    d[i + 1] += n
    d[i + 2] += n
  }
  g.putImageData(img, 0, 0)
}

export function blob(g: CanvasRenderingContext2D, x: number, y: number, rad: number, color: string) {
  const gr = g.createRadialGradient(x, y, 0, x, y, rad)
  gr.addColorStop(0, color)
  gr.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = gr
  g.beginPath()
  g.arc(x, y, rad, 0, Math.PI * 2)
  g.fill()
}

export function crack(g: CanvasRenderingContext2D, x: number, y: number, len: number, r: () => number) {
  g.beginPath()
  g.moveTo(x, y)
  let a = r() * Math.PI * 2
  for (let i = 0; i < len; i++) {
    a += (r() - 0.5) * 0.9
    x += Math.cos(a) * 6
    y += Math.sin(a) * 6
    g.lineTo(x, y)
    if (r() < 0.06) crack(g, x, y, len * 0.4, r)
  }
  g.stroke()
}

// ---------------------------------------------------------------------------
// Ground
// ---------------------------------------------------------------------------
/** Worn asphalt (colour + roughness with puddles). Tile = 6 m. */
export const asphalt = (wet: number) =>
  cached(`asphalt${wet}`, () => {
    const S = 1024
    const r = rng(11)
    const [c, g] = canvas(S, S)
    g.fillStyle = '#2b2b2e'
    g.fillRect(0, 0, S, S)
    // aggregate speckles
    for (let i = 0; i < 26000; i++) {
      const v = 30 + r() * 60
      g.fillStyle = `rgba(${v},${v},${v + 4},${0.35 + r() * 0.4})`
      g.fillRect(r() * S, r() * S, 1 + r() * 2.5, 1 + r() * 2.5)
    }
    // patch repairs and stains
    for (let i = 0; i < 7; i++) {
      g.fillStyle = `rgba(20,20,22,${0.25 + r() * 0.3})`
      const x = r() * S,
        y = r() * S
      g.beginPath()
      g.moveTo(x, y)
      for (let k = 0; k < 7; k++) g.lineTo(x + (r() - 0.3) * 260, y + (r() - 0.3) * 200)
      g.fill()
    }
    for (let i = 0; i < 14; i++) blob(g, r() * S, r() * S, 30 + r() * 90, `rgba(8,8,10,${0.3 + r() * 0.3})`)
    g.strokeStyle = 'rgba(10,10,12,0.85)'
    g.lineWidth = 1.6
    for (let i = 0; i < 9; i++) crack(g, r() * S, r() * S, 30 + r() * 50, r)
    grain(g, S, S, 22, r)
    const map = toTex(c)

    const [rc, rg] = canvas(S, S)
    rg.fillStyle = '#d4d4d4'
    rg.fillRect(0, 0, S, S)
    const r2 = rng(12)
    for (let i = 0; i < 6 + wet * 14; i++) {
      const x = r2() * S,
        y = r2() * S,
        rad = 40 + r2() * 140 * (0.6 + wet)
      blob(rg, x, y, rad, `rgba(40,40,40,${0.35 + wet * 0.3})`)
    }
    grain(rg, S, S, 30, r2)
    const rough = toTex(rc, { srgb: false })
    return { map, rough }
  })

/** Concrete sidewalk slabs (tile = 3 m: 2 x 2 slabs). */
export const sidewalk = () =>
  cached('sidewalk', () => {
    const S = 512
    const r = rng(21)
    const [c, g] = canvas(S, S)
    g.fillStyle = '#58585a'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 9000; i++) {
      const v = 70 + r() * 50
      g.fillStyle = `rgba(${v},${v},${v},0.35)`
      g.fillRect(r() * S, r() * S, 1.5, 1.5)
    }
    for (let i = 0; i < 6; i++) blob(g, r() * S, r() * S, 20 + r() * 60, 'rgba(30,28,26,0.35)')
    // gum spots
    for (let i = 0; i < 30; i++) {
      g.fillStyle = 'rgba(30,30,30,0.6)'
      g.beginPath()
      g.arc(r() * S, r() * S, 2 + r() * 3, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = '#2a2a2b'
    g.lineWidth = 4
    g.strokeRect(0, 0, S, S)
    g.beginPath()
    g.moveTo(S / 2, 0)
    g.lineTo(S / 2, S)
    g.moveTo(0, S / 2)
    g.lineTo(S, S / 2)
    g.stroke()
    g.strokeStyle = 'rgba(20,20,20,0.7)'
    g.lineWidth = 1.2
    for (let i = 0; i < 3; i++) crack(g, r() * S, r() * S, 20, r)
    grain(g, S, S, 16, r)
    return toTex(c)
  })

/** Spray-painted fight ring with a worn FaceBash stencil (transparent). */
export const ringDecal = (accent: string) =>
  cached(`ring${accent}`, () => {
    const S = 2048
    const r = rng(31)
    const [c, g] = canvas(S, S)
    const C = S / 2
    const R = S * 0.47
    const spray = (rad: number, width: number, color: string, dash?: number[]) => {
      g.save()
      g.strokeStyle = color
      g.lineWidth = width
      g.shadowColor = color
      g.shadowBlur = width * 0.8
      if (dash) g.setLineDash(dash)
      g.beginPath()
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.01) {
        const rr = rad + Math.sin(a * 7) * 3 + (r() - 0.5) * 2
        if (a === 0) g.moveTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr)
        else g.lineTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr)
      }
      g.stroke()
      g.restore()
      // overspray dots
      for (let i = 0; i < 2200; i++) {
        const a = r() * Math.PI * 2
        const rr = rad + (r() - 0.5) * width * 3.2
        g.fillStyle = color
        g.globalAlpha = 0.25 * r()
        g.fillRect(C + Math.cos(a) * rr, C + Math.sin(a) * rr, 2, 2)
      }
      g.globalAlpha = 1
    }
    spray(R, 26, 'rgba(240,236,224,0.9)')
    spray(R - 46, 9, accent, [60, 34])
    spray(S * 0.13, 10, 'rgba(240,236,224,0.55)')
    // centre stencil
    g.save()
    g.translate(C, C)
    g.rotate(-0.08)
    g.font = `italic 900 ${S * 0.085}px Impact, "Arial Black", sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = 'rgba(240,236,224,0.42)'
    g.fillText('FACEBASH', 0, -S * 0.2)
    g.rotate(Math.PI)
    g.fillText('FACEBASH', 0, -S * 0.2)
    g.restore()
    // P1 / P2 starting marks
    g.font = `900 ${S * 0.04}px Impact, "Arial Black", sans-serif`
    g.textAlign = 'center'
    g.fillStyle = 'rgba(212,255,0,0.6)'
    g.fillText('P1', C - S * 0.26, C + S * 0.015)
    g.fillStyle = 'rgba(255,90,40,0.6)'
    g.fillText('P2', C + S * 0.26, C + S * 0.015)
    // tyre marks / scuffs
    g.strokeStyle = 'rgba(0,0,0,0.35)'
    for (let i = 0; i < 26; i++) {
      g.lineWidth = 3 + r() * 10
      g.beginPath()
      const a = r() * Math.PI * 2,
        rr = r() * R
      g.arc(C + Math.cos(a) * rr, C + Math.sin(a) * rr, 80 + r() * 300, r() * 6, r() * 6 + 0.6)
      g.stroke()
    }
    // wear: punch holes through the paint
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.7})`
      g.fillRect(r() * S, r() * S, 1 + r() * 5, 1 + r() * 5)
    }
    for (let i = 0; i < 40; i++) blob(g, r() * S, r() * S, 30 + r() * 120, 'rgba(0,0,0,0.5)')
    g.globalCompositeOperation = 'source-over'
    const t = toTex(c, { repeat: false })
    return t
  })

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------
export type FacadeStyle = 0 | 1 | 2 | 3
/** Facade tile: 4 bays x 4 floors = 12 m x 12.8 m. */
export const FACADE_TILE = { w: 12, h: 12.8 }

const WALLS = [
  { base: '#6e3428', mortar: '#3b2a24', kind: 'brick' }, // red brick
  { base: '#77736c', mortar: '#4a4743', kind: 'concrete' }, // grey concrete
  { base: '#9a8a6c', mortar: '#5a5040', kind: 'stucco' }, // sand stucco
  { base: '#3f4a50', mortar: '#22292c', kind: 'tile' }, // dark tile
] as const

export const facade = (style: FacadeStyle, glow: string[]) =>
  cached(`facade${style}${glow.join()}`, () => {
    const S = 1024
    const r = rng(41 + style * 7)
    const wall = WALLS[style]
    const [c, g] = canvas(S, S)
    const [ec, eg] = canvas(S, S)
    eg.fillStyle = '#000'
    eg.fillRect(0, 0, S, S)
    g.fillStyle = wall.base
    g.fillRect(0, 0, S, S)
    if (wall.kind === 'brick') {
      const bh = 10,
        bw = 30
      for (let y = 0; y < S; y += bh) {
        const off = (y / bh) % 2 ? bw / 2 : 0
        for (let x = -bw; x < S; x += bw) {
          const v = (r() - 0.5) * 34
          g.fillStyle = `rgb(${110 + v},${52 + v * 0.6},${40 + v * 0.5})`
          g.fillRect(x + off + 1, y + 1, bw - 2, bh - 2)
        }
      }
    } else if (wall.kind === 'concrete') {
      g.strokeStyle = wall.mortar
      g.lineWidth = 2
      for (let y = 0; y <= S; y += S / 4) {
        g.beginPath()
        g.moveTo(0, y)
        g.lineTo(S, y)
        g.stroke()
      }
      for (let x = 0; x <= S; x += S / 8) {
        g.beginPath()
        g.moveTo(x, 0)
        g.lineTo(x, S)
        g.stroke()
      }
      for (let i = 0; i < 80; i++) {
        g.fillStyle = 'rgba(40,40,40,0.4)'
        g.beginPath()
        g.arc(r() * S, r() * S, 2, 0, 7)
        g.fill()
      }
    } else if (wall.kind === 'tile') {
      for (let y = 0; y < S; y += 16)
        for (let x = 0; x < S; x += 16) {
          const v = (r() - 0.5) * 14
          g.fillStyle = `rgb(${63 + v},${74 + v},${80 + v})`
          g.fillRect(x + 1, y + 1, 14, 14)
        }
    } else {
      for (let i = 0; i < 4000; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? 255 : 0},${r() < 0.5 ? 255 : 0},200,0.04)`
        g.fillRect(r() * S, r() * S, 4, 4)
      }
    }
    // floor slab bands
    g.fillStyle = 'rgba(0,0,0,0.25)'
    for (let f = 0; f < 4; f++) g.fillRect(0, f * (S / 4) + S / 4 - 10, S, 10)

    const bayW = S / 4,
      flH = S / 4
    for (let f = 0; f < 4; f++)
      for (let b = 0; b < 4; b++) {
        const x = b * bayW + bayW * 0.22,
          y = f * flH + flH * 0.2,
          w = bayW * 0.56,
          h = flH * 0.58
        // lintel + sill
        g.fillStyle = 'rgba(200,190,170,0.35)'
        g.fillRect(x - 8, y - 10, w + 16, 8)
        g.fillRect(x - 6, y + h, w + 12, 7)
        // frame
        g.fillStyle = '#1b1b1d'
        g.fillRect(x - 3, y - 3, w + 6, h + 6)
        const lit = r() < 0.42
        const gl = glow[Math.floor(r() * glow.length)]
        // glass
        const gr = g.createLinearGradient(x, y, x + w, y + h)
        gr.addColorStop(0, lit ? gl : '#2a3440')
        gr.addColorStop(1, lit ? '#3a2a1c' : '#0d1218')
        g.fillStyle = gr
        g.fillRect(x, y, w, h)
        // mullions
        g.fillStyle = '#18181a'
        g.fillRect(x + w / 2 - 2, y, 4, h)
        g.fillRect(x, y + h * 0.42, w, 3)
        if (lit) {
          eg.fillStyle = gl
          eg.globalAlpha = 0.55 + r() * 0.45
          eg.fillRect(x, y, w, h)
          eg.globalAlpha = 1
          // curtains / silhouettes
          const kind = r()
          eg.fillStyle = '#000'
          if (kind < 0.35) {
            eg.fillRect(x, y, w * (0.2 + r() * 0.2), h)
            eg.fillRect(x + w * (0.75 - r() * 0.1), y, w * 0.3, h)
          } else if (kind < 0.55) {
            for (let k = 0; k < h; k += 7) eg.fillRect(x, y + k, w, 3)
          } else if (kind < 0.65) {
            eg.beginPath()
            eg.arc(x + w * 0.5, y + h * 0.45, 9, 0, 7)
            eg.fill()
            eg.fillRect(x + w * 0.5 - 13, y + h * 0.55, 26, h)
          }
          g.fillStyle = 'rgba(255,255,255,0.08)'
          g.fillRect(x, y, w, h)
        } else if (r() < 0.3) {
          // blinds down
          g.fillStyle = 'rgba(120,110,100,0.5)'
          for (let k = 0; k < h * 0.7; k += 6) g.fillRect(x, y + k, w, 3)
        }
        // AC unit
        if (r() < 0.18) {
          g.fillStyle = '#9a9a96'
          g.fillRect(x + w * 0.15, y + h - 26, w * 0.4, 26)
          g.fillStyle = '#555'
          for (let k = 0; k < 5; k++) g.fillRect(x + w * 0.17, y + h - 22 + k * 4, w * 0.36, 1.5)
        }
        // rain streaks under the sill
        const st = g.createLinearGradient(0, y + h + 6, 0, y + h + 6 + flH * 0.6)
        st.addColorStop(0, 'rgba(0,0,0,0.35)')
        st.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = st
        g.fillRect(x + 4, y + h + 6, w - 8, flH * 0.6)
      }
    // overall grime
    for (let i = 0; i < 18; i++) blob(g, r() * S, r() * S, 40 + r() * 140, 'rgba(10,10,10,0.18)')
    grain(g, S, S, 14, r)
    return { map: toTex(c), emissive: toTex(ec) }
  })

// ---------------------------------------------------------------------------
// Street level: shopfronts, signs, shutters, graffiti, posters
// ---------------------------------------------------------------------------
export const SHOPS = [
  { name: 'RAMEN 24H', bg: '#b3121a', fg: '#ffe9c0', glow: '#ff9a5c' },
  { name: 'BODEGA', bg: '#0d4d2c', fg: '#fffbe0', glow: '#ffe7a8' },
  { name: 'PAWN & GOLD', bg: '#1a1a1a', fg: '#ffcc33', glow: '#ffd27a' },
  { name: 'IRON GYM', bg: '#2b2b2b', fg: '#ff5a1f', glow: '#d8e6ff' },
  { name: 'LAUNDROMAT', bg: '#1e4f8f', fg: '#ffffff', glow: '#cfe8ff' },
  { name: 'FACEBASH ARCADE', bg: '#111', fg: '#d4ff00', glow: '#ff6a2a' },
  { name: 'PIZZA SLICE', bg: '#f2e6c8', fg: '#b3121a', glow: '#ffcf8a' },
  { name: 'SNEAKERS', bg: '#ff5a1f', fg: '#111', glow: '#fff2dc' },
] as const

/** Atlas: 2 columns x 4 rows of 1024x512 shopfronts (8 m x 4 m each). */
export const shopfrontAtlas = () =>
  cached('shops', () => {
    const W = 1024,
      H = 512
    const [c, g] = canvas(W * 2, H * 4)
    const [ec, eg] = canvas(W * 2, H * 4)
    eg.fillStyle = '#000'
    eg.fillRect(0, 0, W * 2, H * 4)
    SHOPS.forEach((s, i) => {
      const r = rng(60 + i)
      const ox = (i % 2) * W,
        oy = Math.floor(i / 2) * H
      g.save()
      g.translate(ox, oy)
      eg.save()
      eg.translate(ox, oy)
      g.fillStyle = '#2b2624'
      g.fillRect(0, 0, W, H)
      // pillars
      g.fillStyle = '#3a3532'
      g.fillRect(0, 0, 60, H)
      g.fillRect(W - 60, 0, 60, H)
      // sign band area left dark (sign mesh goes there)
      g.fillStyle = '#1c1a19'
      g.fillRect(0, 0, W, 110)
      const shutter = r() < 0.25 && i !== 5
      // window
      const wx = 80,
        wy = 130,
        ww = 620,
        wh = 300
      if (shutter) {
        g.fillStyle = '#7d8084'
        g.fillRect(wx, wy, ww + 200, wh + 70)
        for (let y = wy; y < wy + wh + 70; y += 9) {
          g.fillStyle = 'rgba(0,0,0,0.3)'
          g.fillRect(wx, y, ww + 200, 2)
        }
        tag(g, wx + 40, wy + 70, ww + 120, r)
      } else {
        const gr = g.createLinearGradient(0, wy, 0, wy + wh)
        gr.addColorStop(0, s.glow)
        gr.addColorStop(1, '#3a2a20')
        g.fillStyle = gr
        g.fillRect(wx, wy, ww, wh)
        eg.fillStyle = s.glow
        eg.globalAlpha = 0.7
        eg.fillRect(wx, wy, ww, wh)
        eg.globalAlpha = 1
        // shelves / silhouettes inside
        g.fillStyle = 'rgba(30,20,15,0.6)'
        eg.fillStyle = 'rgba(0,0,0,0.6)'
        for (let k = 0; k < 3; k++) {
          g.fillRect(wx + 20, wy + 80 + k * 75, ww - 40, 10)
          eg.fillRect(wx + 20, wy + 80 + k * 75, ww - 40, 10)
          for (let j = 0; j < 14; j++) {
            const bx = wx + 30 + j * 42 + r() * 10,
              bh = 20 + r() * 40
            g.fillRect(bx, wy + 80 + k * 75 - bh, 26, bh)
            eg.fillRect(bx, wy + 80 + k * 75 - bh, 26, bh)
          }
        }
        // window text sticker
        g.font = '700 34px Arial, sans-serif'
        g.fillStyle = s.fg
        g.fillText(i === 5 ? 'PLAY · WIN · BASH' : 'OPEN', wx + 24, wy + wh - 22)
        eg.font = g.font
        eg.fillStyle = s.fg
        eg.fillText(i === 5 ? 'PLAY · WIN · BASH' : 'OPEN', wx + 24, wy + wh - 22)
        g.strokeStyle = '#141414'
        g.lineWidth = 10
        g.strokeRect(wx, wy, ww, wh)
        // door
        g.fillStyle = '#1a1716'
        g.fillRect(wx + ww + 40, wy - 10, 150, H - wy + 10)
        g.fillStyle = s.glow
        g.globalAlpha = 0.6
        g.fillRect(wx + ww + 58, wy + 10, 114, 200)
        g.globalAlpha = 1
        eg.fillStyle = s.glow
        eg.globalAlpha = 0.45
        eg.fillRect(wx + ww + 58, wy + 10, 114, 200)
        eg.globalAlpha = 1
      }
      // kick plate grime + stickers
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.fillRect(0, H - 60, W, 60)
      for (let k = 0; k < 6; k++) {
        g.fillStyle = ['#d4ff00', '#ff5a1f', '#fff', '#29e0ff'][k % 4]
        g.globalAlpha = 0.7
        g.fillRect(10 + r() * 40, 160 + r() * 300, 26, 18)
        g.globalAlpha = 1
      }
      g.restore()
      eg.restore()
    })
    grain(g, W * 2, H * 4, 12, rng(5))
    return { map: toTex(c, { repeat: false }), emissive: toTex(ec, { repeat: false }) }
  })

/** Atlas of illuminated signs: 2 x 4 cells of 1024x256. */
export const signAtlas = () =>
  cached('signs', () => {
    const W = 1024,
      H = 256
    const [c, g] = canvas(W * 2, H * 4)
    SHOPS.forEach((s, i) => {
      const ox = (i % 2) * W,
        oy = Math.floor(i / 2) * H
      g.fillStyle = s.bg
      g.fillRect(ox, oy, W, H)
      g.strokeStyle = 'rgba(255,255,255,0.25)'
      g.lineWidth = 8
      g.strokeRect(ox + 10, oy + 10, W - 20, H - 20)
      g.font = `italic 900 ${s.name.length > 11 ? 120 : 150}px Impact, "Arial Black", sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.fillText(s.name, ox + W / 2 + 6, oy + H / 2 + 8)
      g.fillStyle = s.fg
      g.fillText(s.name, ox + W / 2, oy + H / 2)
    })
    grain(g, W * 2, H * 4, 10, rng(6))
    return toTex(c, { repeat: false })
  })

/** A spray tag (used on shutters and walls). */
export function tag(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  r: () => number,
  words = ['BASH', 'FB CREW', 'K.O.', 'SECTOR 7', 'FACE IT', 'NO MERCY', 'RUN IT'],
) {
  const word = words[Math.floor(r() * words.length)]
  const cols = [
    ['#d4ff00', '#2a6b00'],
    ['#ff5a1f', '#7a1500'],
    ['#29e0ff', '#003a66'],
    ['#ff2a6a', '#5a0020'],
  ]
  const [fill, dark] = cols[Math.floor(r() * cols.length)]
  g.save()
  g.translate(x + w / 2, y + 60)
  g.rotate((r() - 0.5) * 0.2)
  g.font = `italic 900 ${Math.min(150, w / (word.length * 0.55))}px Impact, "Arial Black", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.shadowColor = fill
  g.shadowBlur = 12
  g.lineWidth = 18
  g.strokeStyle = '#111'
  g.strokeText(word, 0, 0)
  g.shadowBlur = 0
  const gr = g.createLinearGradient(0, -60, 0, 60)
  gr.addColorStop(0, fill)
  gr.addColorStop(1, dark)
  g.fillStyle = gr
  g.fillText(word, 0, 0)
  g.lineWidth = 3
  g.strokeStyle = '#fff'
  g.strokeText(word, -2, -2)
  // drips
  g.fillStyle = dark
  for (let i = 0; i < 8; i++) g.fillRect((r() - 0.5) * w * 0.7, 30, 3, 20 + r() * 50)
  g.restore()
}

/** Large graffiti pieces for blank walls (transparent). */
export const graffiti = (seed: number) =>
  cached(`graff${seed}`, () => {
    const [c, g] = canvas(1024, 384)
    const r = rng(90 + seed)
    tag(g, 40, 120, 940, r)
    return toTex(c, { repeat: false })
  })

/** FaceBash billboard. */
export const billboard = () =>
  cached('billboard', () => {
    const [c, g] = canvas(2048, 768)
    const bg = g.createLinearGradient(0, 0, 2048, 768)
    bg.addColorStop(0, '#16161a')
    bg.addColorStop(1, '#2a0d08')
    g.fillStyle = bg
    g.fillRect(0, 0, 2048, 768)
    // slash
    g.fillStyle = '#ff5a1f'
    g.beginPath()
    g.moveTo(1180, 0)
    g.lineTo(1500, 0)
    g.lineTo(1260, 768)
    g.lineTo(940, 768)
    g.fill()
    g.fillStyle = '#d4ff00'
    g.beginPath()
    g.moveTo(1540, 0)
    g.lineTo(1600, 0)
    g.lineTo(1360, 768)
    g.lineTo(1300, 768)
    g.fill()
    g.font = 'italic 900 260px Impact, "Arial Black", sans-serif'
    g.textBaseline = 'middle'
    g.fillStyle = '#000'
    g.fillText('FACE', 92, 318)
    g.fillStyle = '#f5f2ea'
    g.fillText('FACE', 80, 300)
    g.fillStyle = '#000'
    g.fillText('BASH', 652, 318)
    g.fillStyle = '#ff5a1f'
    g.fillText('BASH', 640, 300)
    g.font = '900 64px Arial Black, Impact, sans-serif'
    g.fillStyle = '#d4ff00'
    g.fillText('BRING YOUR FACE.', 90, 520)
    g.fillStyle = '#f5f2ea'
    g.font = '700 46px Arial, sans-serif'
    g.fillText('FRIDAY NIGHTS · SECTOR 7 · NO REFUNDS', 90, 610)
    // fist circle
    g.fillStyle = '#f5f2ea'
    g.beginPath()
    g.arc(1750, 384, 230, 0, 7)
    g.fill()
    g.fillStyle = '#111'
    g.font = 'italic 900 220px Impact, sans-serif'
    g.textAlign = 'center'
    g.fillText('K.O.', 1750, 395)
    g.strokeStyle = '#f5f2ea'
    g.lineWidth = 24
    g.strokeRect(12, 12, 2024, 744)
    grain(g, 2048, 768, 18, rng(7))
    return toTex(c, { repeat: false })
  })

/** Wheat-paste fight posters (one atlas of 4). */
export const posters = () =>
  cached('posters', () => {
    const [c, g] = canvas(1024, 768)
    const r = rng(77)
    const titles = ['FRIDAY NIGHT BASH', 'UNDERGROUND KINGS', 'FACE OFF', 'LAST ONE STANDING']
    titles.forEach((t, i) => {
      const x = (i % 2) * 512,
        y = Math.floor(i / 2) * 384
      const pal = [
        ['#f2e6c8', '#b3121a'],
        ['#111', '#d4ff00'],
        ['#ff5a1f', '#111'],
        ['#1e4f8f', '#fff'],
      ][i]
      g.fillStyle = pal[0]
      g.fillRect(x + 6, y + 6, 500, 372)
      g.fillStyle = pal[1]
      g.font = 'italic 900 64px Impact, sans-serif'
      const words = t.split(' ')
      words.forEach((w, k) => g.fillText(w, x + 30, y + 90 + k * 66))
      g.font = '700 22px Arial, sans-serif'
      g.fillText('LIVE · NO RULES · BRING A FRIEND', x + 30, y + 350)
      // torn edges
      g.globalCompositeOperation = 'destination-out'
      for (let k = 0; k < 40; k++) blob(g, x + r() * 512, y + (r() < 0.5 ? 6 : 378), 10 + r() * 20, 'rgba(0,0,0,1)')
      g.globalCompositeOperation = 'source-over'
    })
    grain(g, 1024, 768, 22, r)
    return toTex(c, { repeat: false })
  })

/** Distant skyline silhouettes with lit windows (transparent, wraps). */
export const skyline = (color: string, glow: string) =>
  cached(`skyline${color}${glow}`, () => {
    const W = 4096,
      H = 512
    const [c, g] = canvas(W, H)
    const r = rng(101)
    for (let layer = 0; layer < 2; layer++) {
      let x = 0
      while (x < W) {
        const w = 40 + r() * 120,
          h = (layer ? 120 : 200) + r() * (layer ? 200 : 300)
        g.fillStyle = layer ? color : '#05050a'
        g.globalAlpha = layer ? 1 : 0.75
        g.fillRect(x, H - h, w, h)
        if (r() < 0.25) g.fillRect(x + w / 2 - 2, H - h - 40, 4, 40)
        g.globalAlpha = 1
        g.fillStyle = glow
        for (let wy = H - h + 10; wy < H - 6; wy += 10)
          for (let wx = x + 5; wx < x + w - 5; wx += 8) if (r() < 0.16) g.fillRect(wx, wy, 3, 4)
        x += w + r() * 8
      }
    }
    const t = toTex(c)
    t.wrapT = RepeatWrapping
    return t
  })

/** Corrugated metal + chain-link alpha for fences. */
export const chainLink = () =>
  cached('chain', () => {
    const [c, g] = canvas(128, 128)
    g.strokeStyle = '#fff'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(0, 64)
    g.lineTo(64, 0)
    g.lineTo(128, 64)
    g.lineTo(64, 128)
    g.closePath()
    g.stroke()
    return toTex(c, { srgb: false })
  })

/** Speaker grille. */
export const speaker = () =>
  cached('speaker', () => {
    const [c, g] = canvas(256, 512)
    g.fillStyle = '#121212'
    g.fillRect(0, 0, 256, 512)
    const cone = (y: number, rad: number) => {
      const gr = g.createRadialGradient(128, y, 4, 128, y, rad)
      gr.addColorStop(0, '#444')
      gr.addColorStop(0.25, '#0a0a0a')
      gr.addColorStop(0.85, '#2a2a2a')
      gr.addColorStop(1, '#555')
      g.fillStyle = gr
      g.beginPath()
      g.arc(128, y, rad, 0, 7)
      g.fill()
    }
    cone(150, 100)
    cone(380, 110)
    g.fillStyle = '#d4ff00'
    g.font = '900 26px Arial Black, sans-serif'
    g.fillText('FB', 20, 40)
    return toTex(c, { repeat: false })
  })

/** Striped awning canvas. */
export const awning = (a: string, b: string) =>
  cached(`awning${a}${b}`, () => {
    const [c, g] = canvas(256, 64)
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? a : b
      g.fillRect(i * 32, 0, 32, 64)
    }
    grain(g, 256, 64, 20, rng(3))
    return toTex(c)
  })

/** Animated flame sprite texture (soft vertical teardrop). */
export const flame = () =>
  cached('flame', () => {
    const [c, g] = canvas(128, 256)
    const gr = g.createRadialGradient(64, 200, 4, 64, 170, 120)
    gr.addColorStop(0, 'rgba(255,250,220,1)')
    gr.addColorStop(0.25, 'rgba(255,190,80,0.95)')
    gr.addColorStop(0.6, 'rgba(255,90,20,0.6)')
    gr.addColorStop(1, 'rgba(255,40,0,0)')
    g.fillStyle = gr
    g.beginPath()
    g.moveTo(64, 0)
    g.bezierCurveTo(120, 120, 126, 200, 64, 252)
    g.bezierCurveTo(2, 200, 8, 120, 64, 0)
    g.fill()
    return toTex(c, { repeat: false })
  })

export type { Texture }
