/**
 * Eastern European Courtyard: a yard enclosed by five-storey panel blocks,
 * a row of garages and a kiosk, with a playground, lawns, parked cars and
 * autumn trees. The fight circle (r = 8 m) in the middle is kept clear.
 *
 * Layout (metres, fighters start on the x axis at the origin):
 *   north block front z = -16, south block front z = +16 (64 m long)
 *   west block front x = -20 (25.6 m), garages front x = +17
 */
import {
  BoxGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Matrix4,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three'
import { at, atlasUv, catenary, cell, Collector, worldBox } from './city'
import { BAY, FLOOR_H, PANEL_TILE, PLINTH } from './courtyardTextures'
import { rng } from './textures'

export type YardMat =
  | 'panel0'
  | 'panel1'
  | 'panel2'
  | 'plinth'
  | 'roof'
  | 'concrete'
  | 'concreteLight'
  | 'balconyA'
  | 'balconyB'
  | 'balconyC'
  | 'pvc'
  | 'glass'
  | 'galv'
  | 'gasPipe'
  | 'door'
  | 'lampGlow'
  | 'garage'
  | 'kiosk'
  | 'kioskBody'
  | 'kioskSign'
  | 'signs'
  | 'wood'
  | 'benchWood'
  | 'bin'
  | 'bag'
  | 'fabric'
  | 'rubber'
  | 'chrome'
  | 'carWhite'
  | 'carRed'
  | 'carBlue'
  | 'carGlass'
  | 'headlight'
  | 'taillight'
  | 'barkBirch'
  | 'barkGrey'
  | 'leafBirch'
  | 'leafMaple'
  | 'leafPoplar'
  | 'sidewalk'
  | 'lawn'
  | 'dirt'
  | 'sand'
  | 'fenceGreen'
  | 'playRed'
  | 'playBlue'
  | 'playYellow'
  | 'tirePaint'
  | 'cable'
  | 'dish'
  | 'ac'
  | 'graffiti0'
  | 'graffiti1'

export interface YardData {
  meshes: Map<YardMat, BufferGeometry>
  /** Lamp heads with a real light. */
  lights: { x: number; y: number; z: number; color: 'lamp' | 'kiosk' }[]
  /** Swing seats (animated by the component): pivot on the top beam. */
  swings: { x: number; y: number; z: number; ry: number }[]
  /** Where fallen leaves pile up (tree bases, curbs). */
  leafSpots: { x: number; z: number; r: number; n: number }[]
  spectatorArcs: { R: number; step: number; from: number; to: number; skip: number }[]
}

const TILE = PANEL_TILE
const planeXZ = (w: number, d: number, tw: number, td: number) => {
  const g = new PlaneGeometry(w, d)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tw, (uv.getY(i) * d) / td)
  g.rotateX(-Math.PI / 2)
  return g
}
const rod = (a: Vector3, b: Vector3, r: number, seg = 6) => {
  const len = a.distanceTo(b)
  const g = new CylinderGeometry(r, r, len, seg)
  const mid = a.clone().add(b).multiplyScalar(0.5)
  const dir = b.clone().sub(a).normalize()
  const m = new Matrix4().lookAt(new Vector3(), dir, Math.abs(dir.y) > 0.99 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0))
  // cylinder axis is +y: rotate it onto +z (lookAt's forward) first
  g.rotateX(Math.PI / 2)
  g.applyMatrix4(m)
  g.translate(mid.x, mid.y, mid.z)
  return g
}

type C = Collector<YardMat>

// ---------------------------------------------------------------------------
// Panel block
// ---------------------------------------------------------------------------
interface Block {
  cx: number
  cz: number
  /** Length along the facade (multiple of a bay). */
  bays: number
  depth: number
  floors: number
  /** Rotation: 0 = front faces +z. */
  ry: number
  style: 0 | 1 | 2
  /** Courtyard-facing detail (balconies, entrances…); far blocks skip it. */
  detail: boolean
  entrances: number[]
  seed: number
}

function panelBlock(c: C, b: Block) {
  const r = rng(b.seed)
  const L = b.bays * BAY
  const H = b.floors * FLOOR_H
  const M = at(b.cx, 0, b.cz, b.ry)
  const put = (key: YardMat, g: BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
    c.add(key, g, M.clone().multiply(at(x, y, z, ry, rx, rz)))
  const front = b.depth / 2

  put(`panel${b.style}` as YardMat, worldBox(L, H, b.depth, TILE.w, TILE.h), 0, PLINTH + H / 2, 0)
  put('plinth', worldBox(L + 0.1, PLINTH, b.depth + 0.1, BAY * 2, PLINTH), 0, PLINTH / 2, 0)
  // roof: parapet + bitumen
  put('concrete', new BoxGeometry(L + 0.3, 0.45, b.depth + 0.3), 0, PLINTH + H + 0.2, 0)
  put('roof', new BoxGeometry(L - 0.4, 0.1, b.depth - 0.4), 0, PLINTH + H + 0.45, 0)
  // otmostka (concrete apron) along the facades
  put('concrete', new BoxGeometry(L + 1.6, 0.08, b.depth + 2.4), 0, 0.04, 0)

  // roof clutter: TV antennas and vent stacks
  for (let k = 0; k < (b.detail ? 6 : 2); k++) {
    const x = (r() - 0.5) * (L - 4),
      z = (r() - 0.5) * (b.depth - 3)
    const y0 = PLINTH + H + 0.5
    put('galv', new CylinderGeometry(0.025, 0.03, 2.6, 5), x, y0 + 1.3, z)
    for (let j = 0; j < 4; j++) put('galv', new CylinderGeometry(0.012, 0.012, 1.2 - j * 0.2, 4), x, y0 + 1.6 + j * 0.3, z, r() * 3, 0, Math.PI / 2)
  }
  for (let k = 0; k < Math.ceil(b.bays / 5); k++)
    put('plinth', new BoxGeometry(0.9, 0.9, 0.9), -L / 2 + 4 + k * 16 + r() * 3, PLINTH + H + 0.9, (r() - 0.5) * 3)

  // drainpipes at the ends of both facades
  for (const side of [-1, 1])
    for (const x of [-L / 2 + 0.25, L / 2 - 0.25]) {
      put('galv', new CylinderGeometry(0.06, 0.06, H + PLINTH, 8), x, (H + PLINTH) / 2 + 0.2, side * (front + 0.12))
      put('galv', new CylinderGeometry(0.07, 0.06, 0.4, 8), x, 0.35, side * (front + 0.3), 0, side * 0.6)
    }

  if (!b.detail) return

  // yellow gas pipe on brackets above the ground-floor windows
  const gy = PLINTH + FLOOR_H - 0.15
  put('gasPipe', new CylinderGeometry(0.045, 0.045, L - 0.6, 8), 0, gy, front + 0.18, 0, 0, Math.PI / 2)
  for (let x = -L / 2 + 1; x < L / 2; x += 2.2) put('galv', new BoxGeometry(0.04, 0.04, 0.2), x, gy, front + 0.08)
  // phone/power cable bundle under the gas pipe
  put('cable', new CylinderGeometry(0.02, 0.02, L - 0.4, 4), 0, gy - 0.35, front + 0.04, 0, 0, Math.PI / 2)

  const entranceBays = new Set(b.entrances)
  for (let bay = 0; bay < b.bays; bay++) {
    const x = -L / 2 + BAY * (bay + 0.5)
    if (entranceBays.has(bay)) {
      // pod'ezd: blank wall section, steel door, steps, canopy, lamp, plate
      put('concreteLight', new BoxGeometry(BAY - 0.3, PLINTH + FLOOR_H - 0.2, 0.06), x, (PLINTH + FLOOR_H - 0.2) / 2, front + 0.03)
      put('door', new BoxGeometry(1.3, 2.15, 0.08), x, 0.3 + 1.075, front + 0.09)
      put('chrome', new BoxGeometry(0.04, 0.3, 0.06), x + 0.48, 1.35, front + 0.15)
      put('rubber', new BoxGeometry(0.18, 0.28, 0.05), x + 0.95, 1.5, front + 0.09)
      for (let s = 0; s < 3; s++) put('concrete', new BoxGeometry(2.2, 0.1, 1.5 - s * 0.35), x, 0.05 + s * 0.1, front + 0.75 - s * 0.17)
      put('concrete', new BoxGeometry(2.7, 0.14, 1.5), x, 2.75, front + 0.75)
      put('lampGlow', new BoxGeometry(0.3, 0.05, 0.16), x, 2.66, front + 0.25)
      const [p0, q0, p1, q1] = cell(bay % 3, 2, 4)
      put('signs', atlasUv(new PlaneGeometry(0.7, 0.35), p0, q0, p1, q1), x, 3.15, front + 0.07)
      const [n0, m0, n1, m1] = cell(4, 2, 4)
      put('signs', atlasUv(new PlaneGeometry(0.9, 0.45), n0, m0, n1, m1), x - 1.05, 1.55, front + 0.07)
      // gas riser into the wall + regulator box
      put('gasPipe', new CylinderGeometry(0.04, 0.04, gy - 1.2, 8), x + 1.35, (gy + 1.2) / 2, front + 0.18)
      put('gasPipe', new BoxGeometry(0.3, 0.4, 0.2), x + 1.35, 1.0, front + 0.15)
      if (r() < 0.6) put(`graffiti${bay % 2}` as YardMat, new PlaneGeometry(1.6, 0.6), x + 0.2, 0.95, front + 0.065)
      continue
    }
    const balconyCol = bay % 3 === 1
    for (let f = 0; f < b.floors; f++) {
      const fy = PLINTH + f * FLOOR_H
      if (balconyCol && f > 0) {
        const glazed = r() < 0.4
        const sheet = (['balconyA', 'balconyB', 'balconyC'] as YardMat[])[Math.floor(r() * 3)]
        const bz = front + 0.55
        put('concrete', new BoxGeometry(BAY - 0.2, 0.12, 1.1), x, fy - 0.06, bz)
        put(sheet, worldBox(BAY - 0.2, 1.0, 0.05, 1.2, 1), x, fy + 0.5, front + 1.08)
        put(sheet, worldBox(0.05, 1.0, 1.05, 1.2, 1), x - BAY / 2 + 0.13, fy + 0.5, bz)
        put(sheet, worldBox(0.05, 1.0, 1.05, 1.2, 1), x + BAY / 2 - 0.13, fy + 0.5, bz)
        put('galv', new BoxGeometry(BAY - 0.15, 0.05, 0.08), x, fy + 1.02, front + 1.08)
        if (glazed) {
          put('glass', new BoxGeometry(BAY - 0.25, 1.3, 0.02), x, fy + 1.7, front + 1.06)
          for (let k = 0; k <= 4; k++) put('pvc', new BoxGeometry(0.05, 1.32, 0.06), x - (BAY - 0.3) / 2 + k * ((BAY - 0.3) / 4), fy + 1.7, front + 1.06)
          put('pvc', new BoxGeometry(BAY - 0.2, 0.06, 0.08), x, fy + 2.36, front + 1.06)
          put('roof', new BoxGeometry(BAY - 0.1, 0.06, 1.15), x, fy + 2.42, bz)
        } else if (r() < 0.35) {
          // washing line with laundry
          put('cable', new CylinderGeometry(0.008, 0.008, BAY - 0.4, 3), x, fy + 1.9, bz + 0.2, 0, 0, Math.PI / 2)
          for (let k = 0; k < 3; k++) {
            const [u0, v0, u1, v1] = cell(5, 2, 4)
            const du = (u1 - u0) / 4
            const pick = Math.floor(r() * 4)
            put('signs', atlasUv(new PlaneGeometry(0.5, 0.7), u0 + du * pick, v0, u0 + du * (pick + 1), v1), x - 0.9 + k * 0.8, fy + 1.55, bz + 0.2)
          }
        }
        if (r() < 0.18) dish(c, M.clone().multiply(at(x + 1.1, fy + 1.25, front + 1.12)), r)
        continue
      }
      // non-balcony bays: AC units, the odd satellite dish
      const roll = r()
      if (roll < 0.12) {
        put('ac', new BoxGeometry(0.8, 0.52, 0.28), x + 1.08, fy + 1.0, front + 0.16)
        put('galv', new BoxGeometry(0.7, 0.04, 0.3), x + 1.08, fy + 0.72, front + 0.16)
      } else if (roll < 0.17) dish(c, M.clone().multiply(at(x - 1.05, fy + 1.9, front + 0.05)), r)
    }
    // drainpipe every 4 bays
    if (bay % 4 === 3) put('galv', new CylinderGeometry(0.055, 0.055, H, 8), x + BAY / 2, PLINTH + H / 2, front + 0.12)
  }
}

function dish(c: C, m: Matrix4, r: () => number) {
  const g = new SphereGeometry(0.32, 14, 6, 0, Math.PI * 2, 0, 0.6)
  g.rotateX(Math.PI / 2 + 0.3)
  g.rotateY((r() - 0.5) * 0.8)
  c.add('dish', g, m.clone())
  c.add('galv', new CylinderGeometry(0.015, 0.015, 0.45, 4), m.clone().multiply(at(0, -0.12, 0.15, 0, 1.2)))
  c.add('galv', new BoxGeometry(0.06, 0.06, 0.25), m.clone().multiply(at(0, -0.2, -0.08)))
}

// ---------------------------------------------------------------------------
// Courtyard furniture
// ---------------------------------------------------------------------------
function bench(c: C, x: number, z: number, ry: number) {
  const m = at(x, 0, z, ry)
  const p = (key: YardMat, g: BufferGeometry, px: number, py: number, pz: number, rx = 0) => c.add(key, g, m.clone().multiply(at(px, py, pz, 0, rx)))
  for (const sx of [-0.8, 0.8]) p('concrete', new BoxGeometry(0.12, 0.42, 0.5), sx, 0.21, 0)
  for (let k = 0; k < 3; k++) p('benchWood', new BoxGeometry(1.9, 0.05, 0.12), 0, 0.45, -0.16 + k * 0.15)
  for (let k = 0; k < 2; k++) p('benchWood', new BoxGeometry(1.9, 0.12, 0.04), 0, 0.68 + k * 0.17, -0.3, -0.15)
  for (const sx of [-0.8, 0.8]) p('concrete', new BoxGeometry(0.1, 0.5, 0.08), sx, 0.7, -0.3)
}

function urn(c: C, x: number, z: number) {
  c.add('concrete', new CylinderGeometry(0.26, 0.18, 0.55, 12, 1, true), at(x, 0.28, z))
  c.add('concrete', new TorusGeometry(0.25, 0.03, 6, 14), at(x, 0.55, z, 0, Math.PI / 2))
  c.add('bag', new CylinderGeometry(0.22, 0.22, 0.02, 10), at(x, 0.45, z))
}

function concreteLamp(c: C, x: number, z: number, ry: number) {
  c.add('concrete', new CylinderGeometry(0.09, 0.16, 8.2, 10), at(x, 4.1, z))
  const m = at(x, 0, z, ry)
  // curved steel arm
  const pts = [new Vector3(0, 7.9, 0), new Vector3(0, 8.4, 0.3), new Vector3(0, 8.45, 1.0), new Vector3(0, 8.3, 1.6)]
  c.add('galv', new TubeGeometry(new CatmullRomCurve3(pts), 10, 0.04, 6), m.clone())
  const head = new SphereGeometry(0.28, 12, 8)
  head.scale(0.8, 0.35, 1.5)
  c.add('galv', head, m.clone().multiply(at(0, 8.2, 1.75)))
  c.add('lampGlow', new BoxGeometry(0.3, 0.04, 0.55), m.clone().multiply(at(0, 8.1, 1.78)))
}

function lowFence(c: C, a: Vector3, b: Vector3, key: YardMat = 'fenceGreen') {
  const len = a.distanceTo(b)
  const n = Math.max(1, Math.round(len / 1.8))
  for (let i = 0; i <= n; i++) {
    const p = a.clone().lerp(b, i / n)
    c.add(key, new CylinderGeometry(0.025, 0.025, 0.6, 6), at(p.x, 0.3, p.z))
  }
  c.add(key, rod(a.clone().setY(0.58), b.clone().setY(0.58), 0.022), new Matrix4())
  c.add(key, rod(a.clone().setY(0.3), b.clone().setY(0.3), 0.018), new Matrix4())
}

function tirePlanter(c: C, x: number, z: number) {
  c.add('tirePaint', new TorusGeometry(0.34, 0.12, 8, 18), at(x, 0.08, z, 0, Math.PI / 2))
  c.add('dirt', new CylinderGeometry(0.3, 0.3, 0.1, 12), at(x, 0.1, z))
}

// ---------------------------------------------------------------------------
// Playground
// ---------------------------------------------------------------------------
function swings(c: C, x: number, z: number, swingsOut: YardData['swings']) {
  // A-frames on both ends (along z), top beam
  const top = 2.45
  for (const dz of [-1.8, 1.8])
    for (const dx of [-0.75, 0.75]) c.add('playBlue', rod(new Vector3(x + dx, 0, z + dz), new Vector3(x, top, z + dz), 0.05, 8), new Matrix4())
  c.add('playRed', rod(new Vector3(x, top, z - 1.9), new Vector3(x, top, z + 1.9), 0.06, 8), new Matrix4())
  swingsOut.push({ x, y: top, z: z - 0.8, ry: 0 }, { x, y: top, z: z + 0.8, ry: 0 })
}

function domeClimber(c: C, x: number, z: number) {
  const R = 1.4
  for (let k = 0; k < 4; k++) {
    const g = new TorusGeometry(R, 0.03, 6, 28, Math.PI)
    c.add(k % 2 ? 'playRed' : 'playYellow', g, at(x, 0, z, (k * Math.PI) / 4))
  }
  for (const h of [0.45, 0.85, 1.18]) {
    const rr = Math.sqrt(R * R - h * h)
    c.add('playYellow', new TorusGeometry(rr, 0.03, 6, 28), at(x, h, z, 0, Math.PI / 2))
  }
}

function slide(c: C, x: number, z: number, ry: number) {
  const m = at(x, 0, z, ry)
  const p = (key: YardMat, g: BufferGeometry, px: number, py: number, pz: number, rx = 0, rz = 0) =>
    c.add(key, g, m.clone().multiply(at(px, py, pz, 0, rx, rz)))
  for (const sx of [-0.3, 0.3]) {
    p('playBlue', new CylinderGeometry(0.035, 0.035, 1.6, 6), sx, 0.8, 0)
    p('playBlue', new CylinderGeometry(0.035, 0.035, 2.1, 6), sx, 1.05, -0.5)
  }
  p('galv', new BoxGeometry(0.7, 0.05, 0.6), 0, 1.6, -0.25)
  for (let k = 0; k < 5; k++) p('playBlue', new CylinderGeometry(0.02, 0.02, 0.6, 5), 0, 0.3 + k * 0.3, -0.62, 0, Math.PI / 2)
  // ladder rails
  for (const sx of [-0.3, 0.3]) p('playBlue', new CylinderGeometry(0.03, 0.03, 1.7, 6), sx, 0.8, -0.62)
  // chute
  const len = Math.hypot(2.6, 1.55)
  p('galv', new BoxGeometry(0.55, 0.04, len), 0, 0.85, 1.05, Math.atan2(1.55, 2.6))
  for (const sx of [-0.28, 0.28]) p('playRed', new BoxGeometry(0.04, 0.16, len), sx, 0.93, 1.05, Math.atan2(1.55, 2.6))
}

function sandbox(c: C, x: number, z: number) {
  const s = 2.4
  for (const [dx, dz, w, d] of [
    [0, -s / 2, s, 0.08],
    [0, s / 2, s, 0.08],
    [-s / 2, 0, 0.08, s],
    [s / 2, 0, 0.08, s],
  ])
    c.add('wood', new BoxGeometry(w, 0.28, d), at(x + dx, 0.14, z + dz))
  c.add('sand', planeXZ(s - 0.1, s - 0.1, 2, 2), at(x, 0.16, z))
  // "mushroom" sun canopy
  c.add('wood', new CylinderGeometry(0.06, 0.06, 2.2, 8), at(x + 0.6, 1.1, z + 0.6))
  c.add('playRed', new ConeGeometry(1.1, 0.6, 16), at(x + 0.6, 2.4, z + 0.6))
}

function carousel(c: C, x: number, z: number) {
  c.add('playRed', new CylinderGeometry(1.0, 1.0, 0.06, 24), at(x, 0.35, z))
  c.add('galv', new CylinderGeometry(0.06, 0.08, 0.35, 8), at(x, 0.17, z))
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2
    c.add('playYellow', rod(new Vector3(x + Math.cos(a) * 0.9, 0.38, z + Math.sin(a) * 0.9), new Vector3(x + Math.cos(a) * 0.2, 1.05, z + Math.sin(a) * 0.2), 0.025), new Matrix4())
  }
  c.add('playYellow', new TorusGeometry(0.25, 0.025, 6, 16), at(x, 1.05, z, 0, Math.PI / 2))
}

// ---------------------------------------------------------------------------
// Garages, kiosk, bins
// ---------------------------------------------------------------------------
function garages(c: C, x0: number, z0: number, n: number) {
  const W = 3.2,
    D = 6,
    H = 2.6
  const r = rng(77)
  for (let i = 0; i < n; i++) {
    const z = z0 + W * (i + 0.5)
    c.add('plinth', worldBox(D, H, W - 0.05, BAY * 2, PLINTH), at(x0 + D / 2, H / 2, z))
    const [u0, v0, u1, v1] = cell(Math.floor(r() * 4), 2, 2)
    c.add('garage', atlasUv(new PlaneGeometry(2.8, 2.3), u0, v0, u1, v1), at(x0 - 0.01, 1.15, z, -Math.PI / 2))
    c.add('concrete', new BoxGeometry(0.25, H + 0.1, 0.22), at(x0 - 0.05, (H + 0.1) / 2, z - W / 2))
    // tarred roof with overhang, some junk on top
    c.add('roof', new BoxGeometry(D + 0.6, 0.14, W + 0.04), at(x0 + D / 2 - 0.25, H + 0.07, z, 0, 0, -0.03))
    if (r() < 0.3) for (let k = 0; k < 2; k++) c.add('rubber', new TorusGeometry(0.32, 0.12, 8, 16), at(x0 + 2 + r() * 2, H + 0.26 + k * 0.22, z, 0, Math.PI / 2))
  }
  c.add('concrete', new BoxGeometry(0.25, H + 0.1, 0.22), at(x0 - 0.05, (H + 0.1) / 2, z0 + n * W))
  // graffiti on the end walls
  c.add('graffiti1', new PlaneGeometry(5, 1.9), at(x0 + D / 2, 1.3, z0 - 0.03, Math.PI))
  c.add('graffiti0', new PlaneGeometry(5, 1.9), at(x0 + D / 2, 1.3, z0 + n * W + 0.03))
  // no-parking sign on one door
  const [s0, t0, s1, t1] = cell(7, 2, 4)
  c.add('signs', atlasUv(new PlaneGeometry(0.9, 0.45), s0, t0, s1, t1), at(x0 - 0.02, 1.9, z0 + W * 2.5, -Math.PI / 2))
}

function kiosk(c: C, x: number, z: number, ry: number) {
  const m = at(x, 0, z, ry)
  const p = (key: YardMat, g: BufferGeometry, px: number, py: number, pz: number, pry = 0) => c.add(key, g, m.clone().multiply(at(px, py, pz, pry)))
  p('kioskBody', new BoxGeometry(3.6, 2.7, 2.6), 0, 1.35 + 0.15, 0)
  p('concrete', new BoxGeometry(3.9, 0.15, 2.9), 0, 0.075, 0)
  p('kiosk', new PlaneGeometry(3.5, 1.75), 0, 1.15, 1.31)
  p('kioskSign', new BoxGeometry(3.8, 0.55, 0.12), 0, 2.55, 1.38)
  p('roof', new BoxGeometry(4.0, 0.12, 3.1), 0, 2.92, 0.15)
  p('lampGlow', new BoxGeometry(3.2, 0.03, 0.08), 0, 2.84, 1.55)
  // chest freezer, crates, a-board, plastic table + chairs
  p('ac', new BoxGeometry(1.2, 0.85, 0.65), -1.1, 0.43, 2.0)
  p('glass', new BoxGeometry(1.15, 0.03, 0.6), -1.1, 0.87, 2.0)
  for (let k = 0; k < 3; k++) p(k % 2 ? 'playYellow' : 'playRed', new BoxGeometry(0.45, 0.3, 0.32), 1.55, 0.15 + k * 0.3, 1.9, k * 0.15)
  p('wood', new BoxGeometry(0.6, 0.9, 0.04), 0.6, 0.45, 2.2, 0.2)
  p('pvc', new CylinderGeometry(0.4, 0.4, 0.03, 16), 0.3, 0.72, 3.2)
  p('pvc', new CylinderGeometry(0.03, 0.03, 0.72, 6), 0.3, 0.36, 3.2)
  for (const [cx, cz] of [
    [-0.4, 3.3],
    [0.9, 3.6],
  ]) {
    p('pvc', new BoxGeometry(0.42, 0.04, 0.42), cx, 0.44, cz)
    p('pvc', new BoxGeometry(0.42, 0.42, 0.04), cx, 0.66, cz + 0.2)
    for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) p('pvc', new CylinderGeometry(0.015, 0.015, 0.44, 4), cx + lx, 0.22, cz + lz)
  }
}

function binArea(c: C, x: number, z: number, ry: number) {
  const m = at(x, 0, z, ry)
  const p = (key: YardMat, g: BufferGeometry, px: number, py: number, pz: number, pry = 0, prx = 0, prz = 0) =>
    c.add(key, g, m.clone().multiply(at(px, py, pz, pry, prx, prz)))
  p('concrete', new BoxGeometry(5.2, 0.1, 2.2), 0, 0.05, 0)
  for (let k = 0; k < 3; k++) {
    p('bin', new BoxGeometry(1.4, 1.05, 1.1), -1.6 + k * 1.6, 0.62, 0)
    p('bin', new BoxGeometry(1.45, 0.06, 1.15), -1.6 + k * 1.6, 1.18, -0.05 - (k === 1 ? 0.3 : 0), 0, k === 1 ? -0.5 : 0)
    for (const dx of [-0.55, 0.55]) p('rubber', new CylinderGeometry(0.07, 0.07, 0.06, 8), -1.6 + k * 1.6 + dx, 0.08, 0.45, 0, 0, Math.PI / 2)
  }
  for (let k = 0; k < 5; k++) {
    const g = new SphereGeometry(0.3, 10, 8)
    g.scale(1, 0.8, 0.9)
    p('bag', g, -2 + k * 0.9, 0.22, 0.95 + (k % 2) * 0.2)
  }
  // discarded armchair
  p('fabric', new BoxGeometry(0.85, 0.4, 0.8), 2.6, 0.35, 1.4, 0.5)
  p('fabric', new BoxGeometry(0.85, 0.6, 0.2), 2.45, 0.7, 1.1, 0.5, -0.2)
  for (const dx of [-0.38, 0.38]) p('fabric', new BoxGeometry(0.15, 0.55, 0.8), 2.6 + dx * Math.cos(0.5), 0.45, 1.4 - dx * Math.sin(0.5), 0.5)
}

// ---------------------------------------------------------------------------
// Cars (old boxy sedans, unbranded)
// ---------------------------------------------------------------------------
function carBodyShape() {
  const s = new Shape()
  s.moveTo(-2.05, 0.3)
  s.lineTo(-2.08, 0.6)
  s.lineTo(-1.98, 0.8)
  s.lineTo(-0.9, 0.87)
  s.lineTo(1.25, 0.9)
  s.lineTo(1.98, 0.87)
  s.lineTo(2.07, 0.62)
  s.lineTo(2.05, 0.3)
  s.lineTo(1.74, 0.3)
  s.absarc(1.3, 0.3, 0.44, 0, Math.PI, false)
  s.lineTo(-0.86, 0.3)
  s.absarc(-1.3, 0.3, 0.44, 0, Math.PI, false)
  s.lineTo(-2.05, 0.3)
  return s
}
function cabinShape() {
  const s = new Shape()
  s.moveTo(-0.92, 0.86)
  s.lineTo(-0.28, 1.38)
  s.lineTo(0.88, 1.39)
  s.lineTo(1.32, 0.9)
  s.lineTo(-0.92, 0.86)
  return s
}
function car(c: C, x: number, z: number, ry: number, paint: YardMat) {
  const m = at(x, 0, z, ry)
  const p = (key: YardMat, g: BufferGeometry, px = 0, py = 0, pz = 0, prx = 0) => c.add(key, g, m.clone().multiply(at(px, py, pz, 0, prx)))
  const body = new ExtrudeGeometry(carBodyShape(), { depth: 1.5, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 14 })
  body.translate(0, 0, -0.75)
  p(paint, body)
  const cab = new ExtrudeGeometry(cabinShape(), { depth: 1.26, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 })
  cab.translate(0, 0, -0.63)
  p('carGlass', cab)
  // roof skin + pillars in body colour
  p(paint, new BoxGeometry(1.12, 0.04, 1.32), 0.3, 1.4, 0)
  for (const sz of [-0.66, 0.66]) {
    p(paint, new BoxGeometry(0.08, 0.5, 0.03), 0.3, 1.13, sz)
    p(paint, rod(new Vector3(-0.92, 0.88, sz), new Vector3(-0.28, 1.38, sz), 0.035))
    p(paint, rod(new Vector3(1.32, 0.9, sz), new Vector3(0.88, 1.39, sz), 0.035))
  }
  // wheels + hubcaps
  for (const wx of [-1.3, 1.3])
    for (const wz of [-0.72, 0.72]) {
      p('rubber', new CylinderGeometry(0.33, 0.33, 0.2, 18), wx, 0.33, wz, Math.PI / 2)
      p('chrome', new CylinderGeometry(0.17, 0.17, 0.21, 12), wx, 0.33, wz, Math.PI / 2)
    }
  // bumpers, grille, lights, plates, mirrors
  p('chrome', new BoxGeometry(0.1, 0.12, 1.66), -2.12, 0.42, 0)
  p('chrome', new BoxGeometry(0.1, 0.12, 1.66), 2.12, 0.42, 0)
  p('rubber', new BoxGeometry(0.04, 0.16, 0.7), -2.11, 0.64, 0)
  for (const sz of [-0.55, 0.55]) {
    p('headlight', new BoxGeometry(0.04, 0.15, 0.32), -2.1, 0.66, sz)
    p('taillight', new BoxGeometry(0.04, 0.14, 0.3), 2.1, 0.68, sz)
    p(paint, new BoxGeometry(0.1, 0.07, 0.04), -0.75, 1.0, sz * 1.5)
  }
  const [u0, v0, u1, v1] = cell(6, 2, 4)
  const plate = () => atlasUv(new PlaneGeometry(0.52, 0.26), u0, v0, u1, v1)
  c.add('signs', plate(), m.clone().multiply(at(-2.18, 0.42, 0, -Math.PI / 2)))
  c.add('signs', plate(), m.clone().multiply(at(2.18, 0.42, 0, Math.PI / 2)))
}

// ---------------------------------------------------------------------------
// Trees
// ---------------------------------------------------------------------------
function tree(c: C, x: number, z: number, kind: 'birch' | 'maple' | 'poplar', seed: number, leafSpots: YardData['leafSpots']) {
  const r = rng(seed)
  const h = kind === 'poplar' ? 12 + r() * 3 : kind === 'birch' ? 9 + r() * 3 : 8 + r() * 2.5
  const barkKey: YardMat = kind === 'birch' ? 'barkBirch' : 'barkGrey'
  const leafKey: YardMat = kind === 'birch' ? 'leafBirch' : kind === 'maple' ? 'leafMaple' : 'leafPoplar'
  const lean = (r() - 0.5) * 0.12
  c.add(barkKey, new CylinderGeometry(0.1, kind === 'poplar' ? 0.32 : 0.22, h * 0.8, 10), at(x, h * 0.4, z, 0, lean, lean * 0.5))
  const top = new Vector3(x + Math.sin(lean * 0.5) * h * 0.4, h * 0.8, z + Math.sin(lean) * h * 0.4)
  // branches
  const crownC: Vector3[] = []
  for (let k = 0; k < 5; k++) {
    const a = r() * Math.PI * 2
    const y = h * (0.42 + r() * 0.35)
    const reach = kind === 'poplar' ? 1.2 : 2.2
    const from = new Vector3(x + (top.x - x) * (y / h), y, z + (top.z - z) * (y / h))
    const to = from.clone().add(new Vector3(Math.cos(a) * reach, 1.2 + r() * 1.4, Math.sin(a) * reach))
    c.add(barkKey, rod(from, to, 0.05, 6), new Matrix4())
    crownC.push(to)
  }
  crownC.push(top.clone().add(new Vector3(0, 0.6, 0)))
  // crown: clusters of crossed leaf cards around branch tips
  const puffs = kind === 'poplar' ? 16 : 13
  for (let k = 0; k < puffs; k++) {
    const base = crownC[k % crownC.length]
    const spread = kind === 'poplar' ? new Vector3(1.0, 2.6, 1.0) : new Vector3(1.6, 1.3, 1.6)
    const pc = base.clone().add(new Vector3((r() - 0.5) * 2 * spread.x, (r() - 0.3) * spread.y, (r() - 0.5) * 2 * spread.z))
    const size = 1.8 + r() * 1.2
    for (let j = 0; j < 4; j++) {
      const g = new PlaneGeometry(size, size)
      c.add(leafKey, g, at(pc.x, pc.y, pc.z, r() * Math.PI, (r() - 0.5) * 1.4, (r() - 0.5) * 0.8))
    }
  }
  leafSpots.push({ x, z, r: kind === 'poplar' ? 3 : 3.8, n: 90 })
}

// ---------------------------------------------------------------------------
// The courtyard
// ---------------------------------------------------------------------------
export function buildCourtyard(): YardData {
  const c = new Collector<YardMat>()
  const lights: YardData['lights'] = []
  const swingsOut: YardData['swings'] = []
  const leafSpots: YardData['leafSpots'] = []

  // the three blocks around the yard (+ far blocks for depth)
  panelBlock(c, { cx: 0, cz: -22, bays: 20, depth: 12, floors: 5, ry: 0, style: 0, detail: true, entrances: [3, 8, 12, 16], seed: 501 })
  panelBlock(c, { cx: 0, cz: 22, bays: 20, depth: 12, floors: 5, ry: Math.PI, style: 1, detail: true, entrances: [3, 7, 12, 16], seed: 502 })
  panelBlock(c, { cx: -26, cz: 0, bays: 8, depth: 12, floors: 5, ry: Math.PI / 2, style: 2, detail: true, entrances: [2, 5], seed: 503 })
  const far: Omit<Block, 'detail' | 'entrances' | 'seed' | 'depth'>[] = [
    { cx: 4, cz: -58, bays: 28, floors: 9, ry: 0, style: 1 },
    { cx: -8, cz: 60, bays: 26, floors: 9, ry: Math.PI, style: 0 },
    { cx: -62, cz: -6, bays: 22, floors: 9, ry: Math.PI / 2, style: 0 },
    { cx: 52, cz: 2, bays: 24, floors: 9, ry: -Math.PI / 2, style: 2 },
    { cx: 40, cz: -36, bays: 10, floors: 5, ry: -Math.PI / 4, style: 2 },
    { cx: -44, cz: 38, bays: 10, floors: 5, ry: (3 * Math.PI) / 4, style: 1 },
  ]
  far.forEach((f, i) => panelBlock(c, { ...f, depth: 12, detail: false, entrances: [], seed: 520 + i }))

  // sidewalks, lawns with low fences, entrance paths
  const lawnZ = 13.25
  for (const side of [-1, 1]) {
    // concrete slab walk along the block
    c.add('sidewalk', planeXZ(40, 1.6, 1.5, 1.5), at(-2, 0.085, side * 14.9))
    // lawn strip broken by paths to the entrances
    // entrance positions in world x (the south block is rotated 180°)
    const entranceX = side < 0 ? [-20.8, -4.8, 8, 20.8] : [-20.8, -8, 8, 20.8]
    const gaps = entranceX.map((ex) => [ex - 1.1, ex + 1.1])
    let x0 = -20
    for (const [g0, g1] of [...gaps, [17, 99]]) {
      if (g1 < -20) continue
      const a = Math.max(x0, -20),
        b = Math.min(g0, 17)
      if (b - a > 0.8) {
        c.add('lawn', planeXZ(b - a, 2.5, 2, 2), at((a + b) / 2, 0.05, side * lawnZ))
        c.add('concrete', new BoxGeometry(b - a, 0.14, 0.12), at((a + b) / 2, 0.07, side * (lawnZ - 1.3)))
        lowFence(c, new Vector3(a + 0.2, 0, side * (lawnZ - 1.15)), new Vector3(b - 0.2, 0, side * (lawnZ - 1.15)))
      }
      if (g0 > -20 && g1 < 17) c.add('sidewalk', planeXZ(2.2, 2.5, 1.5, 1.5), at((g0 + g1) / 2, 0.06, side * lawnZ))
      x0 = g1
    }
  }

  // playground (west), on packed dirt behind a low fence
  c.add('dirt', planeXZ(7.5, 17, 3, 3), at(-15, 0.03, 0.5))
  lowFence(c, new Vector3(-11.2, 0, -8), new Vector3(-11.2, 0, -2.5), 'playYellow')
  lowFence(c, new Vector3(-11.2, 0, 2.5), new Vector3(-11.2, 0, 9), 'playYellow')
  swings(c, -15.6, -4.2, swingsOut)
  domeClimber(c, -14.6, 3.6)
  slide(c, -16.6, -9.6 + 18.5, Math.PI)
  sandbox(c, -13.0, 7.2)
  carousel(c, -13.3, -0.4)
  bench(c, -12.4, -7.2, Math.PI / 2)
  urn(c, -12.4, -8.4)
  for (const [x, z] of [
    [-11.6, -2.0],
    [-11.6, 2.0],
    [-18.6, -6.8],
    [-18.6, 6.0],
  ])
    tirePlanter(c, x, z)

  // benches + urns beside the entrances
  for (const [x, z, ry] of [
    [-18.9, -15.0, 0],
    [-2.6, -15.0, 0],
    [10.3, -15.0, 0],
    [-10.0, 15.0, Math.PI],
    [5.9, 15.0, Math.PI],
  ] as const) {
    bench(c, x, z, ry)
    urn(c, x + 1.3, z)
  }

  // garages on the east side + kiosk + bins
  garages(c, 17, -12.8, 8)
  kiosk(c, 13.6, -12.6, -0.85)
  binArea(c, 13.8, 12.6, Math.PI + 0.6)

  // parked cars (kept outside r ≈ 11 so they never crowd the ring)
  car(c, -9.6, -10.7, 0.02, 'carWhite')
  car(c, 5.8, -10.9, Math.PI - 0.03, 'carRed')
  car(c, 14.3, 6.8, Math.PI / 2 + 0.12, 'carBlue')

  // trees: lawns, playground corners, kiosk corner
  const treeSpots: [number, number, 'birch' | 'maple' | 'poplar'][] = [
    [-16.5, -13.4, 'birch'],
    [-9.5, -13.6, 'maple'],
    [3.5, -13.3, 'birch'],
    [13.5, -13.6, 'poplar'],
    [-14.5, 13.4, 'maple'],
    [-1.5, 13.3, 'birch'],
    [12.5, 13.5, 'poplar'],
    [-18.8, -10.8, 'poplar'],
    [-18.8, 10.5, 'birch'],
    [15.8, -16.2, 'maple'],
    // beyond the blocks (crowns above the roofs)
    [-30, -18, 'poplar'],
    [24, -26, 'poplar'],
    [30, 18, 'poplar'],
    [-32, 20, 'maple'],
  ]
  treeSpots.forEach(([x, z, k], i) => tree(c, x, z, k, 600 + i, leafSpots))

  // concrete street lamps
  const lamps: [number, number, number, boolean][] = [
    // arms reach toward the middle of the yard
    [-4.2, -11.4, 0, true],
    [-17.6, -11.5, 0, false],
    [9.8, -11.6, 0, false],
    [-3.6, 11.6, Math.PI, true],
    [10.5, 11.5, Math.PI, false],
    [15.7, -1.5, -Math.PI / 2, true],
    [-19.0, 0.5, Math.PI / 2, true],
  ]
  for (const [x, z, ry, lit] of lamps) {
    concreteLamp(c, x, z, ry)
    if (lit) lights.push({ x: x + Math.sin(ry) * 1.78, y: 7.9, z: z + Math.cos(ry) * 1.78, color: 'lamp' })
  }
  lights.push({ x: 13.6 + Math.sin(-0.85) * 2.2, y: 2.5, z: -12.6 + Math.cos(-0.85) * 2.2, color: 'kiosk' })

  // overhead wires: pole to pole, and across the yard roof to roof
  const wire = (a: Vector3, b: Vector3, sag: number) => c.add('cable', new TubeGeometry(new CatmullRomCurve3(catenary(a, b, sag, 24)), 40, 0.012, 3), new Matrix4())
  wire(new Vector3(-4.2, 7.8, -11.4), new Vector3(-17.6, 7.8, -11.5), 0.6)
  wire(new Vector3(-4.2, 7.8, -11.4), new Vector3(9.8, 7.8, -11.6), 0.6)
  wire(new Vector3(-3.6, 7.8, 11.6), new Vector3(10.5, 7.8, 11.5), 0.6)
  wire(new Vector3(-12, PLINTH + 5 * FLOOR_H + 0.3, -16), new Vector3(-12, PLINTH + 5 * FLOOR_H + 0.3, 16), 2.6)
  wire(new Vector3(7, PLINTH + 5 * FLOOR_H + 0.3, -16), new Vector3(7, PLINTH + 5 * FLOOR_H + 0.3, 16), 2.9)
  wire(new Vector3(15.7, 7.8, -1.5), new Vector3(17, 2.7, -8), 0.4)

  // curb leaf drifts + general scatter
  leafSpots.push({ x: 0, z: -11.6, r: 9, n: 120 }, { x: 0, z: 11.6, r: 9, n: 120 }, { x: 15.5, z: 0, r: 6, n: 70 }, { x: 0, z: 0, r: 8, n: 60 })

  const spectatorArcs: YardData['spectatorArcs'] = [
    // behind the fighters (north), around the cars' front
    { R: 9.9, step: 0.68, from: -2.25, to: -0.95, skip: 0.35 },
    { R: 10.6, step: 0.72, from: -2.1, to: -1.25, skip: 0.5 },
    // garages side
    { R: 10.2, step: 0.7, from: -0.55, to: 0.5, skip: 0.4 },
    { R: 11.1, step: 0.75, from: -0.45, to: 0.42, skip: 0.6 },
    // south (behind the default camera)
    { R: 10.0, step: 0.7, from: 0.95, to: 2.2, skip: 0.45 },
  ]

  return { meshes: c.build(), lights, swings: swingsOut, leafSpots, spectatorArcs }
}
