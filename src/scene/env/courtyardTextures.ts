/**
 * Canvas textures for the Eastern European Courtyard (generated locally,
 * cached, seeded). Panel facades follow a 3.2 m bay / 2.8 m floor grid.
 */
import { LinearSRGBColorSpace } from 'three'
import { blob, cached, canvas, crack, grain, rng, tag, toTex } from './textures'

export const BAY = 3.2
export const FLOOR_H = 2.8
export const PLINTH = 0.7
/** Facade tile: 4 bays x 5 floors. */
export const PANEL_TILE = { w: BAY * 4, h: FLOOR_H * 5 }
const PX = 80 // pixels per metre on the facade

const CURTAINS = ['#7a2a2a', '#3e5a3a', '#a07a2a', '#5a3a28', '#2e3e5a', '#8a6a4a', '#6a2a4a']

type PanelStyle = 0 | 1 | 2
const PANEL_BASE = ['#a7a49a', '#c6b28e', '#cfcabd'] as const

/** Five-storey panel block facade (colour + lit-window emissive). */
export const panelFacade = (style: PanelStyle, glow: string[]) =>
  cached(`panel${style}${glow.join()}`, () => {
    const W = Math.round(PANEL_TILE.w * PX),
      H = Math.round(PANEL_TILE.h * PX)
    const bw = BAY * PX,
      fh = FLOOR_H * PX
    const r = rng(300 + style * 13)
    const [c, g] = canvas(W, H)
    const [ec, eg] = canvas(W, H)
    eg.fillStyle = '#000'
    eg.fillRect(0, 0, W, H)
    g.fillStyle = PANEL_BASE[style]
    g.fillRect(0, 0, W, H)

    if (style === 2) {
      // silicate brick
      for (let y = 0; y < H; y += 6) {
        const off = (y / 6) % 2 ? 10 : 0
        for (let x = -20; x < W; x += 20) {
          const v = (r() - 0.5) * 22
          g.fillStyle = `rgb(${205 + v},${200 + v},${188 + v})`
          g.fillRect(x + off + 1, y + 1, 18, 4.6)
        }
      }
    } else {
      // individual panels: slight tone differences, a few repainted
      for (let f = 0; f < 5; f++)
        for (let b = 0; b < 4; b++) {
          const v = (r() - 0.5) * 18
          g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 120})`
          g.fillRect(b * bw, f * fh, bw, fh)
          if (r() < 0.08) {
            g.fillStyle = style === 1 ? 'rgba(220,190,140,0.5)' : 'rgba(190,196,200,0.5)'
            g.fillRect(b * bw + 4, f * fh + 4, bw - 8, fh - 8)
          }
        }
      // exposed aggregate speckle
      for (let i = 0; i < 26000; i++) {
        const v = r() < 0.5 ? 0 : 255
        g.fillStyle = `rgba(${v},${v},${v},0.06)`
        g.fillRect(r() * W, r() * H, 2, 2)
      }
      // panel seams (with black mastic re-sealing on some)
      for (let f = 0; f <= 5; f++) {
        g.fillStyle = 'rgba(40,38,34,0.75)'
        g.fillRect(0, f * fh - 2, W, 4)
        g.fillStyle = 'rgba(255,255,255,0.18)'
        g.fillRect(0, f * fh + 2, W, 1)
      }
      for (let b = 0; b <= 4; b++) {
        g.fillStyle = 'rgba(40,38,34,0.75)'
        g.fillRect(b * bw - 2, 0, 4, H)
        if (r() < 0.6) {
          g.fillStyle = 'rgba(18,16,14,0.85)'
          const y0 = r() * H
          g.fillRect(b * bw - 6, y0, 12, 80 + r() * 300)
        }
      }
    }

    for (let f = 0; f < 5; f++)
      for (let b = 0; b < 4; b++) {
        const x0 = b * bw,
          y0 = f * fh
        const ww = 1.45 * PX,
          wh = 1.45 * PX
        const wx = x0 + (bw - ww) / 2,
          wy = y0 + (FLOOR_H - 0.9 - 1.45) * PX
        // lintel (brick) / reveal shadow
        if (style === 2) {
          g.fillStyle = '#b9b4a6'
          g.fillRect(wx - 10, wy - 14, ww + 20, 12)
        }
        g.fillStyle = 'rgba(0,0,0,0.35)'
        g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8)
        // frame type: replaced white PVC, old painted wood, brown
        const t = r()
        const frame = t < 0.55 ? '#eceae4' : t < 0.85 ? '#d8cfb8' : '#5a3a22'
        g.fillStyle = frame
        g.fillRect(wx, wy, ww, wh)
        const lit = r() < 0.3
        const gl = glow[Math.floor(r() * glow.length)]
        const pane = (px: number, py: number, pw: number, ph: number) => {
          const gr = g.createLinearGradient(px, py, px + pw * 0.3, py + ph)
          gr.addColorStop(0, lit ? gl : '#8ea2b4')
          gr.addColorStop(0.5, lit ? '#d89a5a' : '#3a4654')
          gr.addColorStop(1, lit ? '#6a4a2a' : '#1c242e')
          g.fillStyle = gr
          g.fillRect(px, py, pw, ph)
          if (lit) {
            eg.fillStyle = gl
            eg.globalAlpha = 0.6 + r() * 0.4
            eg.fillRect(px, py, pw, ph)
            eg.globalAlpha = 1
          }
        }
        const fw = 7
        const leftW = ww * 0.42
        // left sash with fortochka (small vent pane on top)
        pane(wx + fw, wy + fw, leftW - fw * 1.5, wh * 0.3)
        pane(wx + fw, wy + wh * 0.3 + fw, leftW - fw * 1.5, wh * 0.7 - fw * 2)
        pane(wx + leftW + fw * 0.5, wy + fw, ww - leftW - fw * 1.5, wh - fw * 2)
        // curtains: tulle + side drapes
        const cur = CURTAINS[Math.floor(r() * CURTAINS.length)]
        const tulle = r() < 0.7
        if (tulle) {
          g.fillStyle = 'rgba(240,236,226,0.35)'
          g.fillRect(wx + fw, wy + fw, ww - fw * 2, wh - fw * 2)
          eg.fillStyle = 'rgba(0,0,0,0.25)'
          eg.fillRect(wx + fw, wy + fw, ww - fw * 2, wh - fw * 2)
        }
        if (r() < 0.6) {
          g.fillStyle = cur
          eg.fillStyle = '#000'
          const dw = ww * (0.15 + r() * 0.12)
          g.fillRect(wx + fw, wy + fw, dw, wh - fw * 2)
          g.fillRect(wx + ww - fw - dw, wy + fw, dw, wh - fw * 2)
          eg.fillRect(wx + fw, wy + fw, dw, wh - fw * 2)
          eg.fillRect(wx + ww - fw - dw, wy + fw, dw, wh - fw * 2)
        }
        // houseplants / boxes on the inner sill
        if (r() < 0.25) {
          g.fillStyle = '#2e4a22'
          g.beginPath()
          g.arc(wx + ww * (0.3 + r() * 0.4), wy + wh - fw - 10, 12, 0, 7)
          g.fill()
          eg.fillStyle = '#000'
          eg.beginPath()
          eg.arc(wx + ww * 0.5, wy + wh - fw - 10, 12, 0, 7)
          eg.fill()
        }
        // galvanised sill flashing + rust/dirt streaks below
        g.fillStyle = '#9a9c9a'
        g.fillRect(wx - 6, wy + wh, ww + 12, 6)
        const st = g.createLinearGradient(0, wy + wh + 6, 0, wy + wh + 6 + fh * 0.55)
        st.addColorStop(0, r() < 0.4 ? 'rgba(110,60,30,0.35)' : 'rgba(30,28,24,0.3)')
        st.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = st
        g.fillRect(wx, wy + wh + 6, 10, fh * 0.55)
        g.fillRect(wx + ww - 10, wy + wh + 6, 10, fh * 0.55)
        g.fillRect(wx + ww * 0.3, wy + wh + 6, ww * 0.4, fh * 0.3)
      }
    // weathering: damp blotches, soot near the top
    for (let i = 0; i < 26; i++) blob(g, r() * W, r() * H, 40 + r() * 160, `rgba(40,36,30,${0.06 + r() * 0.1})`)
    const top = g.createLinearGradient(0, 0, 0, 120)
    top.addColorStop(0, 'rgba(20,18,16,0.35)')
    top.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = top
    g.fillRect(0, 0, W, 120)
    grain(g, W, H, 16, r)
    return { map: toTex(c), emissive: toTex(ec) }
  })

/** Basement plinth: rough dark concrete with vents (tile = 2 bays x 0.7 m). */
export const plinth = () =>
  cached('plinth', () => {
    const W = 512,
      H = 112
    const r = rng(310)
    const [c, g] = canvas(W, H)
    g.fillStyle = '#6a665e'
    g.fillRect(0, 0, W, H)
    for (let i = 0; i < 5000; i++) {
      const v = r() < 0.5 ? 0 : 255
      g.fillStyle = `rgba(${v},${v},${v},0.08)`
      g.fillRect(r() * W, r() * H, 2, 2)
    }
    for (const x of [128, 384]) {
      g.fillStyle = '#1a1816'
      g.fillRect(x - 18, 34, 36, 26)
      g.fillStyle = '#4a4a48'
      for (let k = 0; k < 4; k++) g.fillRect(x - 18, 38 + k * 6, 36, 2)
    }
    const wet = g.createLinearGradient(0, H * 0.4, 0, H)
    wet.addColorStop(0, 'rgba(0,0,0,0)')
    wet.addColorStop(1, 'rgba(20,18,14,0.55)')
    g.fillStyle = wet
    g.fillRect(0, 0, W, H)
    g.fillStyle = 'rgba(30,28,24,0.8)'
    g.fillRect(0, 0, W, 5)
    grain(g, W, H, 18, r)
    return toTex(c)
  })

/** Corrugated, repainted balcony sheet (tile = 1.2 m x 1 m). */
export const balconySheet = () =>
  cached('balcony', () => {
    const W = 256,
      H = 256
    const r = rng(320)
    const [c, g] = canvas(W, H)
    for (let x = 0; x < W; x += 16) {
      const gr = g.createLinearGradient(x, 0, x + 16, 0)
      gr.addColorStop(0, '#bdbdb6')
      gr.addColorStop(0.5, '#f0f0ea')
      gr.addColorStop(1, '#8e8e88')
      g.fillStyle = gr
      g.fillRect(x, 0, 16, H)
    }
    for (let i = 0; i < 14; i++) blob(g, r() * W, r() * H, 6 + r() * 18, `rgba(120,60,25,${0.25 + r() * 0.35})`)
    const st = g.createLinearGradient(0, 0, 0, H)
    st.addColorStop(0, 'rgba(0,0,0,0)')
    st.addColorStop(1, 'rgba(40,30,20,0.35)')
    g.fillStyle = st
    g.fillRect(0, 0, W, H)
    grain(g, W, H, 20, r)
    return toTex(c)
  })

/** Garage doors atlas (2 x 2): painted steel leaves, numbers, rust, tags. */
export const garageDoors = () =>
  cached('garages', () => {
    const S = 512
    const [c, g] = canvas(S * 2, S * 2)
    const cols = ['#3d5a3a', '#3a4e6a', '#6a3a28', '#7a7466']
    for (let i = 0; i < 4; i++) {
      const r = rng(330 + i)
      const ox = (i % 2) * S,
        oy = Math.floor(i / 2) * S
      g.fillStyle = '#4a4844'
      g.fillRect(ox, oy, S, S)
      // two leaves
      for (const lx of [ox + 24, ox + S / 2 + 4]) {
        g.fillStyle = cols[i]
        g.fillRect(lx, oy + 30, S / 2 - 28, S - 30)
        g.fillStyle = 'rgba(0,0,0,0.25)'
        g.fillRect(lx, oy + 30, S / 2 - 28, 6)
        // stiffener ribs
        g.fillStyle = 'rgba(255,255,255,0.08)'
        for (let k = 1; k < 4; k++) g.fillRect(lx, oy + 30 + k * ((S - 30) / 4), S / 2 - 28, 5)
        // rivets
        g.fillStyle = 'rgba(0,0,0,0.5)'
        for (let k = 0; k < 10; k++) g.fillRect(lx + 6, oy + 40 + k * 46, 4, 4)
      }
      // wicket door outline + padlock + hasp
      g.strokeStyle = 'rgba(0,0,0,0.55)'
      g.lineWidth = 4
      g.strokeRect(ox + 60, oy + 150, 150, 340)
      g.fillStyle = '#2a2a2a'
      g.fillRect(ox + S / 2 - 14, oy + 270, 28, 12)
      g.fillStyle = '#b8a040'
      g.fillRect(ox + S / 2 - 9, oy + 282, 18, 24)
      // painted number
      g.font = '900 64px Arial, sans-serif'
      g.fillStyle = 'rgba(240,236,224,0.85)'
      g.fillText(String(12 + i * 7), ox + S - 140, oy + 120)
      // rust: edges and blooms
      for (let k = 0; k < 30; k++) blob(g, ox + r() * S, oy + S - r() * 120, 8 + r() * 30, `rgba(120,55,20,${0.3 + r() * 0.4})`)
      for (let k = 0; k < 12; k++) blob(g, ox + r() * S, oy + r() * S, 6 + r() * 16, `rgba(110,50,18,${0.3 + r() * 0.3})`)
      // graffiti tag on two of them
      if (i % 2 === 0) tag(g, ox + 40, oy + 300, S - 80, r, ['ДВІР', 'РАЙОН', 'FB', 'BASH', 'K.O.'])
    }
    grain(g, S * 2, S * 2, 18, rng(339))
    return toTex(c, { repeat: false })
  })

/** Kiosk shopfront: glazed shelves (colour + emissive). */
export const kioskFront = () =>
  cached('kiosk', () => {
    const W = 1024,
      H = 512
    const r = rng(340)
    const [c, g] = canvas(W, H)
    const [ec, eg] = canvas(W, H)
    eg.fillStyle = '#000'
    eg.fillRect(0, 0, W, H)
    g.fillStyle = '#dfe2e2'
    g.fillRect(0, 0, W, H)
    // big window
    const wx = 40,
      wy = 40,
      ww = 700,
      wh = 300
    const gr = g.createLinearGradient(0, wy, 0, wy + wh)
    gr.addColorStop(0, '#fff2d4')
    gr.addColorStop(1, '#b08a5a')
    g.fillStyle = gr
    g.fillRect(wx, wy, ww, wh)
    eg.fillStyle = '#ffe6b0'
    eg.globalAlpha = 0.75
    eg.fillRect(wx, wy, ww, wh)
    eg.globalAlpha = 1
    const goods = ['#b3121a', '#1e6a2a', '#f2c230', '#1e4f8f', '#e86a1a', '#f0f0f0', '#6a2a6a']
    for (let s = 0; s < 3; s++) {
      const sy = wy + 90 + s * 95
      g.fillStyle = '#6a5a4a'
      g.fillRect(wx + 10, sy, ww - 20, 8)
      eg.fillStyle = '#000'
      eg.fillRect(wx + 10, sy, ww - 20, 8)
      for (let k = 0; k < 26; k++) {
        const bx = wx + 18 + k * 26
        const bh = 30 + r() * 44
        const col = goods[Math.floor(r() * goods.length)]
        g.fillStyle = col
        g.fillRect(bx, sy - bh, 18, bh)
        eg.fillStyle = 'rgba(0,0,0,0.55)'
        eg.fillRect(bx, sy - bh, 18, bh)
        if (r() < 0.5) {
          g.fillStyle = '#fff'
          g.fillRect(bx + 3, sy - bh * 0.6, 12, 10)
        }
      }
    }
    // mullions
    g.fillStyle = '#9aa2a6'
    for (const x of [wx, wx + ww / 3, wx + (2 * ww) / 3, wx + ww]) g.fillRect(x - 4, wy, 8, wh)
    g.fillRect(wx, wy - 4, ww, 8)
    g.fillRect(wx, wy + wh - 4, ww, 8)
    // serving hatch
    g.fillStyle = '#2a2a2a'
    g.fillRect(wx + ww / 3 + 40, wy + wh - 110, 160, 100)
    eg.fillStyle = '#ffd890'
    eg.fillRect(wx + ww / 3 + 44, wy + wh - 106, 152, 92)
    // door
    g.fillStyle = '#7a8a90'
    g.fillRect(790, 40, 190, H - 40)
    g.fillStyle = '#ffe6b0'
    g.fillRect(810, 70, 150, 220)
    eg.fillStyle = '#ffe0a0'
    eg.fillRect(810, 70, 150, 220)
    // stickers and hand-written notes
    g.font = '700 26px Arial, sans-serif'
    g.fillStyle = '#b3121a'
    g.fillText('ХЛІБ · МОЛОКО', wx + 20, wy + wh + 50)
    g.fillStyle = '#1e4f8f'
    g.fillText('КАВА 24/7', wx + 420, wy + wh + 50)
    g.fillStyle = '#fff8d0'
    g.fillRect(820, 300, 110, 70)
    g.fillStyle = '#333'
    g.font = '700 18px Arial'
    g.fillText('ВІДЧИНЕНО', 826, 340)
    // lower panel grime
    const dg = g.createLinearGradient(0, H - 140, 0, H)
    dg.addColorStop(0, 'rgba(0,0,0,0)')
    dg.addColorStop(1, 'rgba(60,50,40,0.5)')
    g.fillStyle = dg
    g.fillRect(0, H - 140, W, 140)
    grain(g, W, H, 14, r)
    return { map: toTex(c, { repeat: false }), emissive: toTex(ec, { repeat: false }) }
  })

/** Kiosk sign band: "ПРОДУКТИ" (groceries). */
export const kioskSign = () =>
  cached('kioskSign', () => {
    const [c, g] = canvas(1024, 192)
    g.fillStyle = '#1e4f9f'
    g.fillRect(0, 0, 1024, 192)
    g.strokeStyle = '#f2f0e6'
    g.lineWidth = 8
    g.strokeRect(10, 10, 1004, 172)
    g.font = '900 120px "Arial Black", Arial, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#f7e36a'
    g.fillText('ПРОДУКТИ', 512, 100)
    grain(g, 1024, 192, 14, rng(341))
    return toTex(c, { repeat: false })
  })

/** Autumn lawn: tired grass, bare patches, leaves (tile = 2 m). */
export const lawn = () =>
  cached('lawn', () => {
    const S = 512
    const r = rng(350)
    const [c, g] = canvas(S, S)
    g.fillStyle = '#5a5a2a'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 9; i++) blob(g, r() * S, r() * S, 40 + r() * 90, 'rgba(90,70,40,0.55)')
    for (let i = 0; i < 16000; i++) {
      const hue = r()
      g.strokeStyle = hue < 0.5 ? `rgba(${90 + r() * 40},${100 + r() * 30},40,0.7)` : `rgba(${130 + r() * 50},${110 + r() * 30},50,0.7)`
      g.lineWidth = 1.2
      const x = r() * S,
        y = r() * S
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + (r() - 0.5) * 6, y - 4 - r() * 8)
      g.stroke()
    }
    const leaf = ['#d89a22', '#c0521a', '#e8c040', '#8a3a1a', '#b07a2a']
    for (let i = 0; i < 260; i++) {
      g.fillStyle = leaf[Math.floor(r() * leaf.length)]
      g.save()
      g.translate(r() * S, r() * S)
      g.rotate(r() * 6)
      g.beginPath()
      g.ellipse(0, 0, 6, 3.5, 0, 0, 7)
      g.fill()
      g.restore()
    }
    grain(g, S, S, 14, r)
    return toTex(c)
  })

/** Packed playground dirt / sand (tile = 3 m). */
export const dirt = () =>
  cached('dirt', () => {
    const S = 512
    const r = rng(360)
    const [c, g] = canvas(S, S)
    g.fillStyle = '#8a7458'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 20000; i++) {
      const v = 100 + r() * 80
      g.fillStyle = `rgba(${v},${v * 0.82},${v * 0.6},0.5)`
      g.fillRect(r() * S, r() * S, 1.5, 1.5)
    }
    for (let i = 0; i < 12; i++) blob(g, r() * S, r() * S, 30 + r() * 80, 'rgba(60,46,32,0.35)')
    // footprints / scuffs
    g.strokeStyle = 'rgba(60,46,32,0.4)'
    for (let i = 0; i < 20; i++) {
      g.lineWidth = 4 + r() * 6
      g.beginPath()
      g.arc(r() * S, r() * S, 20 + r() * 60, r() * 6, r() * 6 + 1)
      g.stroke()
    }
    grain(g, S, S, 16, r)
    return toTex(c)
  })

/** Old courtyard asphalt: patched, cracked, dusty, with puddles (tile = 8 m). */
export const yardAsphalt = () =>
  cached('yardAsphalt', () => {
    const S = 1024
    const r = rng(370)
    const [c, g] = canvas(S, S)
    g.fillStyle = '#4a4744'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 30000; i++) {
      const v = 50 + r() * 70
      g.fillStyle = `rgba(${v},${v * 0.97},${v * 0.93},0.4)`
      g.fillRect(r() * S, r() * S, 1 + r() * 2.5, 1 + r() * 2.5)
    }
    // newer, darker repair patches with crisp edges
    for (let i = 0; i < 4; i++) {
      g.fillStyle = `rgba(30,30,32,${0.16 + r() * 0.14})`
      g.save()
      g.translate(r() * S, r() * S)
      g.rotate((r() - 0.5) * 0.3)
      g.fillRect(0, 0, 60 + r() * 140, 40 + r() * 110)
      g.strokeStyle = 'rgba(20,20,20,0.35)'
      g.lineWidth = 2
      g.strokeRect(0, 0, 60 + r() * 140, 40 + r() * 110)
      g.restore()
    }
    // dusty light areas
    for (let i = 0; i < 10; i++) blob(g, r() * S, r() * S, 60 + r() * 160, 'rgba(160,150,130,0.12)')
    // crack network + weeds in cracks
    g.strokeStyle = 'rgba(22,20,18,0.5)'
    g.lineWidth = 1.3
    for (let i = 0; i < 8; i++) crack(g, r() * S, r() * S, 20 + r() * 40, r)
    g.fillStyle = 'rgba(80,90,40,0.6)'
    for (let i = 0; i < 80; i++) g.fillRect(r() * S, r() * S, 3, 3)
    // damp stains
    for (let i = 0; i < 5; i++) blob(g, r() * S, r() * S, 50 + r() * 90, 'rgba(20,20,22,0.18)')
    grain(g, S, S, 18, r)
    const map = toTex(c)

    const [rc, rg] = canvas(S, S)
    rg.fillStyle = '#d0d0d0'
    rg.fillRect(0, 0, S, S)
    const r2 = rng(371)
    for (let i = 0; i < 6; i++) blob(rg, r2() * S, r2() * S, 70 + r2() * 120, 'rgba(25,25,25,0.85)')
    grain(rg, S, S, 26, r2)
    const rough = toTex(rc, { srgb: false })
    rough.colorSpace = LinearSRGBColorSpace
    return { map, rough }
  })

/** Chalk-drawn fight circle, FB stencil and a hopscotch grid (transparent). */
export const chalkRing = () =>
  cached('chalk', () => {
    const S = 2048
    const r = rng(380)
    const [c, g] = canvas(S, S)
    const C = S / 2,
      R = S * 0.455
    const chalk = (draw: () => void, w: number, a = 0.8) => {
      for (let pass = 0; pass < 3; pass++) {
        g.save()
        g.strokeStyle = `rgba(245,242,232,${a * (0.5 + r() * 0.4)})`
        g.lineWidth = w * (0.6 + r() * 0.6)
        g.lineCap = 'round'
        g.translate((r() - 0.5) * 6, (r() - 0.5) * 6)
        draw()
        g.restore()
      }
    }
    chalk(() => {
      g.beginPath()
      for (let a = 0; a <= Math.PI * 2 + 0.02; a += 0.02) {
        const rr = R + Math.sin(a * 3 + 1) * 12 + Math.sin(a * 11) * 4
        if (a === 0) g.moveTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr)
        else g.lineTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr)
      }
      g.stroke()
    }, 16)
    // P1 / P2 crosses
    const cross = (x: number, y: number, col: string) =>
      chalk(() => {
        g.strokeStyle = col
        g.beginPath()
        g.moveTo(x - 40, y - 40)
        g.lineTo(x + 40, y + 40)
        g.moveTo(x + 40, y - 40)
        g.lineTo(x - 40, y + 40)
        g.stroke()
      }, 12)
    cross(C - S * 0.2, C, 'rgba(255,220,90,0.8)')
    cross(C + S * 0.2, C, 'rgba(255,140,120,0.8)')
    // wobbly hand-written FACEBASH
    g.save()
    g.translate(C, C + S * 0.29)
    g.rotate(-0.06)
    g.font = `italic 900 ${S * 0.07}px "Comic Sans MS", "Segoe Print", Arial, sans-serif`
    g.textAlign = 'center'
    g.fillStyle = 'rgba(245,242,232,0.5)'
    g.fillText('FACEBASH', 0, 0)
    g.restore()
    // hopscotch ("класики") in a corner, outside the ring
    g.save()
    g.translate(S * 0.06, S * 0.92)
    g.rotate(-Math.PI / 2 + 0.2)
    const box = 100
    const cells: [number, number][] = [
      [0, 0],
      [0, 1],
      [-0.5, 2],
      [0.5, 2],
      [0, 3],
      [-0.5, 4],
      [0.5, 4],
      [0, 5],
    ]
    g.font = '700 50px Arial'
    g.textAlign = 'center'
    cells.forEach(([cx, cy], i) =>
      chalk(() => {
        g.strokeRect(cx * box * 2 - box / 2 + box / 2, -cy * box - box, box, box)
        g.fillStyle = 'rgba(245,242,232,0.6)'
        g.fillText(String(i + 1), cx * box * 2 + box / 2, -cy * box - box / 2 + 16)
      }, 7),
    )
    g.restore()
    // a chalk sun and a scribbled heart near the edge
    chalk(() => {
      g.beginPath()
      g.arc(S * 0.9, S * 0.1, 60, 0, 7)
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        g.moveTo(S * 0.9 + Math.cos(a) * 80, S * 0.1 + Math.sin(a) * 80)
        g.lineTo(S * 0.9 + Math.cos(a) * 120, S * 0.1 + Math.sin(a) * 120)
      }
      g.stroke()
    }, 8)
    // wear
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 30000; i++) {
      g.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.6})`
      g.fillRect(r() * S, r() * S, 1 + r() * 4, 1 + r() * 4)
    }
    for (let i = 0; i < 26; i++) blob(g, r() * S, r() * S, 40 + r() * 140, 'rgba(0,0,0,0.6)')
    g.globalCompositeOperation = 'source-over'
    return toTex(c, { repeat: false })
  })

/** Leaf-cluster card for tree crowns (alpha). */
export const foliage = (palette: 'birch' | 'maple' | 'poplar') =>
  cached(`foliage${palette}`, () => {
    const S = 512
    const r = rng(palette === 'birch' ? 390 : palette === 'maple' ? 391 : 392)
    const [c, g] = canvas(S, S)
    const cols =
      palette === 'birch'
        ? ['#e8c23a', '#d9a826', '#f2d65a', '#b8901e', '#c9b040', '#8a9a30']
        : palette === 'maple'
          ? ['#d8521a', '#c0321a', '#e88a2a', '#a8281a', '#f0b040', '#8a2a1a']
          : ['#b8a032', '#9a8a2a', '#d0b848', '#7a7a2a', '#c09030']
    for (let i = 0; i < 1400; i++) {
      // denser in the middle, ragged silhouette
      const a = r() * Math.PI * 2
      const d = Math.pow(r(), 0.65) * S * 0.46
      const x = S / 2 + Math.cos(a) * d,
        y = S / 2 + Math.sin(a) * d * 0.9
      const shade = 1 - (d / (S * 0.46)) * 0.25 - (y / S) * 0.35
      g.save()
      g.translate(x, y)
      g.rotate(r() * 6)
      g.fillStyle = cols[Math.floor(r() * cols.length)]
      g.globalAlpha = 1
      g.filter = `brightness(${Math.max(0.45, shade)})`
      g.beginPath()
      g.ellipse(0, 0, palette === 'maple' ? 9 : 7, palette === 'maple' ? 7 : 4.5, 0, 0, 7)
      g.fill()
      g.restore()
    }
    g.filter = 'none'
    // a few twigs
    g.strokeStyle = 'rgba(50,40,30,0.8)'
    g.lineWidth = 2
    for (let i = 0; i < 6; i++) {
      g.beginPath()
      g.moveTo(S / 2, S / 2)
      g.lineTo(S / 2 + (r() - 0.5) * S * 0.7, S / 2 + (r() - 0.5) * S * 0.7)
      g.stroke()
    }
    return toTex(c, { repeat: false })
  })

/** A single fallen leaf (grey, tinted per instance). */
export const fallenLeaf = () =>
  cached('leaf', () => {
    const [c, g] = canvas(64, 64)
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.moveTo(32, 4)
    g.bezierCurveTo(58, 18, 54, 46, 32, 60)
    g.bezierCurveTo(10, 46, 6, 18, 32, 4)
    g.fill()
    g.strokeStyle = 'rgba(0,0,0,0.3)'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(32, 6)
    g.lineTo(32, 60)
    for (let k = 0; k < 4; k++) {
      g.moveTo(32, 18 + k * 10)
      g.lineTo(20, 12 + k * 10)
      g.moveTo(32, 18 + k * 10)
      g.lineTo(44, 12 + k * 10)
    }
    g.stroke()
    return toTex(c, { repeat: false })
  })

/** Birch bark (white with dark lenticels) and grey furrowed bark. */
export const bark = (kind: 'birch' | 'grey') =>
  cached(`bark${kind}`, () => {
    const [c, g] = canvas(256, 512)
    const r = rng(kind === 'birch' ? 400 : 401)
    g.fillStyle = kind === 'birch' ? '#e8e4da' : '#6a6258'
    g.fillRect(0, 0, 256, 512)
    if (kind === 'birch') {
      for (let i = 0; i < 160; i++) {
        g.fillStyle = `rgba(20,18,16,${0.5 + r() * 0.5})`
        g.fillRect(r() * 256, r() * 512, 8 + r() * 40, 2 + r() * 5)
      }
      for (let i = 0; i < 12; i++) blob(g, r() * 256, r() * 512, 10 + r() * 30, 'rgba(30,26,22,0.6)')
    } else {
      for (let i = 0; i < 70; i++) {
        g.fillStyle = 'rgba(30,26,22,0.6)'
        g.fillRect(r() * 256, 0, 3 + r() * 6, 512)
      }
    }
    grain(g, 256, 512, 20, r)
    return toTex(c)
  })

/** Atlas (2 x 4) of small signs: entrance plates, address, notices, laundry. */
export const signsAtlas = () =>
  cached('yardSigns', () => {
    const W = 512,
      H = 256
    const [c, g] = canvas(W * 2, H * 4)
    const r = rng(410)
    const cellXY = (i: number) => [(i % 2) * W, Math.floor(i / 2) * H] as const
    // 0..2 entrance plates
    for (let i = 0; i < 3; i++) {
      const [x, y] = cellXY(i)
      g.fillStyle = '#1e4f8f'
      g.fillRect(x, y, W, H)
      g.strokeStyle = '#f2f0e6'
      g.lineWidth = 10
      g.strokeRect(x + 12, y + 12, W - 24, H - 24)
      g.fillStyle = '#f2f0e6'
      g.font = '900 140px Arial, sans-serif'
      g.textAlign = 'left'
      g.fillText(String(i + 1), x + 40, y + 180)
      g.font = '700 64px Arial, sans-serif'
      g.fillText(`кв. ${i * 20 + 1}–${i * 20 + 20}`, x + 170, y + 160)
    }
    // 3: address plate
    {
      const [x, y] = cellXY(3)
      g.fillStyle = '#f2f0e6'
      g.fillRect(x, y, W, H)
      g.fillStyle = '#1e4f8f'
      g.fillRect(x + 10, y + 10, W - 20, H - 20)
      g.fillStyle = '#f2f0e6'
      g.font = '700 56px Arial, sans-serif'
      g.textAlign = 'center'
      g.fillText('вул. Садова', x + W / 2, y + 100)
      g.font = '900 100px Arial, sans-serif'
      g.fillText('12', x + W / 2, y + 210)
    }
    // 4: notice board with paper sheets and tear-off strips
    {
      const [x, y] = cellXY(4)
      g.fillStyle = '#5a3e26'
      g.fillRect(x, y, W, H)
      for (let k = 0; k < 6; k++) {
        const px = x + 20 + (k % 3) * 160 + r() * 10,
          py = y + 20 + Math.floor(k / 3) * 115 + r() * 6
        g.fillStyle = ['#f4f0e0', '#fff8c8', '#e8f0f8'][k % 3]
        g.save()
        g.translate(px + 60, py + 45)
        g.rotate((r() - 0.5) * 0.12)
        g.fillRect(-60, -45, 120, 90)
        g.fillStyle = '#333'
        for (let l = 0; l < 5; l++) g.fillRect(-50, -32 + l * 12, 60 + r() * 40, 3)
        if (k % 2 === 0) for (let l = 0; l < 7; l++) g.fillRect(-56 + l * 16, 34, 2, 12)
        g.restore()
      }
    }
    // 5: laundry (4 colourful pieces)
    {
      const [x, y] = cellXY(5)
      const cols = ['#d84a4a', '#f0f0e8', '#4a7ad8', '#e8c040']
      cols.forEach((col, k) => {
        g.fillStyle = col
        g.fillRect(x + k * 128 + 4, y, 120, H)
        g.fillStyle = 'rgba(0,0,0,0.12)'
        for (let l = 0; l < 4; l++) g.fillRect(x + k * 128 + 10 + l * 28, y, 6, H)
      })
    }
    // 6: licence plate
    {
      const [x, y] = cellXY(6)
      g.fillStyle = '#f2f0e6'
      g.fillRect(x, y, W, H)
      g.strokeStyle = '#111'
      g.lineWidth = 12
      g.strokeRect(x + 10, y + 50, W - 20, 156)
      g.fillStyle = '#111'
      g.font = '900 110px Arial, sans-serif'
      g.textAlign = 'center'
      g.fillText('К 742 АВ', x + W / 2, y + 170)
    }
    // 7: "ДВІР" stencil / no-parking sign
    {
      const [x, y] = cellXY(7)
      g.fillStyle = '#f2f0e6'
      g.fillRect(x, y, W, H)
      g.fillStyle = '#b3121a'
      g.beginPath()
      g.arc(x + 128, y + 128, 110, 0, 7)
      g.fill()
      g.fillStyle = '#1e4f8f'
      g.beginPath()
      g.arc(x + 128, y + 128, 84, 0, 7)
      g.fill()
      g.strokeStyle = '#b3121a'
      g.lineWidth = 22
      g.beginPath()
      g.moveTo(x + 70, y + 70)
      g.lineTo(x + 186, y + 186)
      g.stroke()
      g.fillStyle = '#111'
      g.font = '700 44px Arial, sans-serif'
      g.textAlign = 'left'
      g.fillText('НЕ ПАРКУВАТИ', x + 250, y + 120)
      g.fillText('ВОРОТА', x + 250, y + 180)
    }
    grain(g, W * 2, H * 4, 12, r)
    return toTex(c, { repeat: false })
  })

/** Graffiti pieces for the courtyard (Cyrillic + Latin tags). */
export const yardGraffiti = (seed: number) =>
  cached(`ygraff${seed}`, () => {
    const [c, g] = canvas(1024, 384)
    tag(g, 40, 120, 940, rng(420 + seed), seed % 2 ? ['ДВІР', 'РАЙОН', 'FB CREW'] : ['BASH', 'K.O.', 'ФЕЙСБАШ'])
    return toTex(c, { repeat: false })
  })
