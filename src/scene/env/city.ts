/**
 * Procedural street block around the fight: a 33 m plaza closed by buildings,
 * with roads leaving in four directions for depth. Geometry is generated once
 * and merged per material (a handful of draw calls for the whole city).
 */
import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FACADE_TILE, rng, SHOPS, type FacadeStyle } from './textures'

export type MatKey =
  | 'facade0'
  | 'facade1'
  | 'facade2'
  | 'facade3'
  | 'shop'
  | 'sign'
  | 'concrete'
  | 'roof'
  | 'metal'
  | 'rust'
  | 'wood'
  | 'awningA'
  | 'awningB'
  | 'lampGlow'
  | 'paint'
  | 'sidewalk'
  | 'dumpster'
  | 'cone'
  | 'bag'
  | 'rubber'
  | 'billboard'
  | 'poster'
  | 'speaker'
  | 'graffiti0'
  | 'graffiti1'
  | 'graffiti2'
  | 'cable'

const FLOOR = FACADE_TILE.h / 4 // 3.2 m
const SHOP_H = 4.2
export const PLAZA = 16.5

const m4 = new Matrix4()
const q = new Quaternion()
const e = new Euler()
export const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s = 1) =>
  m4.compose(new Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new Vector3(s, s, s)).clone()

/** Box whose UVs are in world units / tile size (so tiling textures line up). */
export function worldBox(w: number, h: number, d: number, tw: number, th: number) {
  const g = new BoxGeometry(w, h, d)
  const uv = g.attributes.uv
  // face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ]
  for (let f = 0; f < 6; f++)
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tw, (uv.getY(i) * dims[f][1]) / th)
    }
  return g
}

/** Map every face of a box (or a plane) to a rectangle of an atlas. */
export function atlasUv(g: BufferGeometry, u0: number, v0: number, u1: number, v1: number) {
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i))
  return g
}
export const cell = (i: number, cols: number, rows: number) => {
  const c = i % cols,
    r = Math.floor(i / cols)
  return [c / cols, 1 - (r + 1) / rows, (c + 1) / cols, 1 - r / rows] as const
}

/** Collects transformed geometries per material and merges them. */
export class Collector<K extends string = MatKey> {
  parts = new Map<K, BufferGeometry[]>()
  add(key: K, geo: BufferGeometry, m: Matrix4) {
    // indexed (box, cylinder…) and non-indexed (extrude) parts must not mix
    const g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) geo.dispose()
    g.applyMatrix4(m)
    const list = this.parts.get(key) ?? []
    list.push(g)
    this.parts.set(key, list)
  }
  build() {
    const out = new Map<K, BufferGeometry>()
    for (const [k, list] of this.parts) {
      const merged = mergeGeometries(list)
      if (merged) {
        merged.computeBoundingSphere()
        out.set(k, merged)
      }
      list.forEach((g) => g.dispose())
    }
    return out
  }
}

export interface Placement {
  x: number
  z: number
  ry: number
}

export interface CityData {
  meshes: Map<MatKey, BufferGeometry>
  lamps: { x: number; y: number; z: number }[]
  barrels: { x: number; z: number }[]
  bulbs: Vector3[]
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------
function fireEscape(c: Collector, floors: number, m: Matrix4) {
  for (let f = 1; f < floors; f++) {
    const y = SHOP_H + (f - 1) * FLOOR + 0.1
    const add = (g: BufferGeometry, x: number, yy: number, z: number, rx = 0, rz = 0) =>
      c.add('metal', g, m.clone().multiply(at(x, yy, z, 0, rx, rz)))
    add(new BoxGeometry(4.2, 0.06, 1.1), 0, y, 0.6)
    add(new BoxGeometry(4.2, 0.04, 0.04), 0, y + 1, 1.13)
    add(new BoxGeometry(0.04, 0.04, 1.1), -2.08, y + 1, 0.6)
    add(new BoxGeometry(0.04, 0.04, 1.1), 2.08, y + 1, 0.6)
    for (let k = 0; k <= 8; k++) add(new BoxGeometry(0.025, 1, 0.025), -2.08 + k * 0.52, y + 0.5, 1.13)
    // stair to the next platform
    if (f < floors - 1) {
      // stair to the next platform, alternating direction
      const dir = f % 2 ? 1 : -1
      add(new BoxGeometry(Math.hypot(FLOOR, 2.6), 0.05, 0.5), 0, y + FLOOR / 2, 0.75, 0, dir * Math.atan2(FLOOR, 2.6))
    }
  }
}

function waterTank(c: Collector, x: number, y: number, z: number) {
  c.add('wood', new CylinderGeometry(1.1, 1.1, 2.2, 16, 1, true), at(x, y + 1.6 + 1.1, z))
  c.add('roof', new ConeGeometry(1.25, 0.9, 16), at(x, y + 1.6 + 2.65, z))
  for (const [dx, dz] of [
    [-0.8, -0.8],
    [0.8, -0.8],
    [-0.8, 0.8],
    [0.8, 0.8],
  ])
    c.add('metal', new BoxGeometry(0.1, 1.6, 0.1), at(x + dx, y + 0.8, z + dz))
  c.add('metal', new CylinderGeometry(1.15, 1.15, 0.08, 16), at(x, y + 1.6, z))
  for (let k = 0; k < 3; k++) c.add('metal', new CylinderGeometry(1.12, 1.12, 0.05, 16, 1, true), at(x, y + 2 + k * 0.7, z))
}

function streetLamp(c: Collector, x: number, z: number, ry: number) {
  c.add('metal', new CylinderGeometry(0.07, 0.11, 6.2, 8), at(x, 3.1, z))
  c.add('metal', new CylinderGeometry(0.16, 0.2, 0.4, 8), at(x, 0.2, z))
  const m = at(x, 0, z, ry)
  c.add('metal', new BoxGeometry(0.08, 0.08, 1.6), m.clone().multiply(at(0, 6.1, 0.75)))
  c.add('metal', new BoxGeometry(0.4, 0.14, 0.7), m.clone().multiply(at(0, 6.05, 1.5)))
  c.add('lampGlow', new BoxGeometry(0.32, 0.03, 0.6), m.clone().multiply(at(0, 5.97, 1.5)))
}

function barricade(c: Collector, m: Matrix4) {
  const add = (g: BufferGeometry, x: number, y: number, z: number, rz = 0) => c.add('metal', g, m.clone().multiply(at(x, y, z, 0, 0, rz)))
  add(new CylinderGeometry(0.025, 0.025, 2.1, 6), 0, 1.05, 0, Math.PI / 2)
  add(new CylinderGeometry(0.025, 0.025, 2.1, 6), 0, 0.22, 0, Math.PI / 2)
  add(new CylinderGeometry(0.025, 0.025, 1.0, 6), -1.05, 0.6, 0)
  add(new CylinderGeometry(0.025, 0.025, 1.0, 6), 1.05, 0.6, 0)
  for (let k = 1; k < 12; k++) add(new CylinderGeometry(0.012, 0.012, 0.83, 4), -1.05 + k * 0.175, 0.64, 0)
  add(new BoxGeometry(0.06, 0.04, 0.6), -0.95, 0.05, 0)
  add(new BoxGeometry(0.06, 0.04, 0.6), 0.95, 0.05, 0)
}

function dumpster(c: Collector, x: number, z: number, ry: number) {
  const m = at(x, 0, z, ry)
  c.add('dumpster', new BoxGeometry(2, 1.25, 1.2), m.clone().multiply(at(0, 0.75, 0)))
  c.add('dumpster', new BoxGeometry(2.05, 0.08, 1.28), m.clone().multiply(at(0, 1.42, -0.04, 0, -0.18)))
  c.add('metal', new BoxGeometry(2.1, 0.1, 0.1), m.clone().multiply(at(0, 1.1, 0.63)))
  for (const dx of [-0.85, 0.85]) for (const dz of [-0.45, 0.45]) c.add('rubber', new CylinderGeometry(0.09, 0.09, 0.08, 10), m.clone().multiply(at(dx, 0.09, dz, 0, 0, Math.PI / 2)))
  // overflowing bags
  for (let k = 0; k < 3; k++) {
    const g = new SphereGeometry(0.32, 10, 8)
    g.scale(1, 0.75, 0.9)
    c.add('bag', g, m.clone().multiply(at(-0.8 + k * 0.7, 0.22, 0.95 + (k % 2) * 0.2)))
  }
}

function barrelProp(c: Collector, x: number, z: number) {
  c.add('rust', new CylinderGeometry(0.3, 0.3, 0.9, 16, 1, true), at(x, 0.45, z))
  c.add('rust', new CylinderGeometry(0.3, 0.3, 0.02, 16), at(x, 0.02, z))
  for (const y of [0.25, 0.65]) c.add('metal', new CylinderGeometry(0.31, 0.31, 0.04, 16, 1, true), at(x, y, z))
}

function speakerStack(c: Collector, x: number, z: number, ry: number) {
  const m = at(x, 0, z, ry)
  const sp = (yy: number, xx: number) => {
    const g = new BoxGeometry(0.8, 1.4, 0.7)
    c.add('speaker', g, m.clone().multiply(at(xx, yy, 0)))
  }
  sp(0.7, -0.42)
  sp(0.7, 0.42)
  sp(2.1, 0)
  c.add('wood', new BoxGeometry(1.6, 0.9, 0.7), m.clone().multiply(at(1.6, 0.45, 0)))
  c.add('metal', new BoxGeometry(0.8, 0.12, 0.45), m.clone().multiply(at(1.6, 0.96, 0)))
}

function cones(c: Collector, x: number, z: number) {
  c.add('cone', new ConeGeometry(0.17, 0.6, 12), at(x, 0.32, z))
  c.add('rubber', new BoxGeometry(0.4, 0.04, 0.4), at(x, 0.02, z))
}

function tires(c: Collector, x: number, z: number, n: number) {
  for (let k = 0; k < n; k++) {
    const g = new CylinderGeometry(0.36, 0.36, 0.24, 16)
    c.add('rubber', g, at(x + (k % 2) * 0.05, 0.12 + k * 0.24, z))
  }
}

function crates(c: Collector, x: number, z: number, ry: number) {
  const m = at(x, 0, z, ry)
  c.add('wood', new BoxGeometry(1.2, 0.14, 1), m.clone().multiply(at(0, 0.07, 0)))
  c.add('wood', new BoxGeometry(0.7, 0.6, 0.7), m.clone().multiply(at(-0.22, 0.44, 0)))
  c.add('wood', new BoxGeometry(0.55, 0.5, 0.55), m.clone().multiply(at(0.32, 0.39, 0.1, 0.4)))
  c.add('wood', new BoxGeometry(0.5, 0.45, 0.5), m.clone().multiply(at(-0.18, 0.97, 0, 0.2)))
}

function hydrant(c: Collector, x: number, z: number) {
  c.add('cone', new CylinderGeometry(0.13, 0.15, 0.6, 12), at(x, 0.3, z))
  c.add('cone', new SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), at(x, 0.6, z))
  c.add('cone', new CylinderGeometry(0.05, 0.05, 0.4, 8), at(x, 0.42, z, 0, 0, Math.PI / 2))
}

/** Sagging cable between two points; returns positions along it. */
export function catenary(a: Vector3, b: Vector3, sag: number, n: number) {
  const pts: Vector3[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    pts.push(new Vector3().lerpVectors(a, b, t).add(new Vector3(0, -sag * 4 * t * (1 - t), 0)))
  }
  return pts
}

// ---------------------------------------------------------------------------
// City
// ---------------------------------------------------------------------------
export function buildCity(): CityData {
  const c = new Collector()
  const r = rng(2024)
  const lamps: CityData['lamps'] = []
  const barrels: CityData['barrels'] = []
  const bulbs: Vector3[] = []
  const centres = [-51, -41, -31, -21, -10.5, 10.5, 21, 31, 41, 51]

  // ground-level markings: road centre dashes + crosswalks at the plaza mouths
  for (let side = 0; side < 4; side++) {
    const rot = (side * Math.PI) / 2
    const m = at(0, 0, 0, rot)
    for (let z = 19; z < 64; z += 4) c.add('paint', new PlaneGeometry(0.14, 2), m.clone().multiply(at(0, 0.012, z, 0, -Math.PI / 2)))
    for (let k = -3; k <= 3; k++) c.add('paint', new PlaneGeometry(0.6, 2.6), m.clone().multiply(at(k * 1.1, 0.012, 15.6, 0, -Math.PI / 2)))
    // stop line
    c.add('paint', new PlaneGeometry(8, 0.3), m.clone().multiply(at(0, 0.012, 17.4, 0, -Math.PI / 2)))
  }

  for (const cx of centres)
    for (const cz of centres) {
      if (Math.abs(cx) < 16 && Math.abs(cz) < 16) continue // the plaza
      const dist = Math.hypot(cx, cz)
      const near = dist < 36
      const plazaWall = Math.max(Math.abs(cx), Math.abs(cz)) === 21 && Math.min(Math.abs(cx), Math.abs(cz)) <= 21
      const corner = Math.abs(cx) === 21 && Math.abs(cz) === 21
      // which way the front faces: plaza for the plaza ring, else the nearest road
      let front: Vector3
      if (plazaWall && !corner) front = Math.abs(cx) < Math.abs(cz) ? new Vector3(0, 0, -Math.sign(cz)) : new Vector3(-Math.sign(cx), 0, 0)
      else if (Math.abs(cx) === 10.5) front = new Vector3(-Math.sign(cx), 0, 0)
      else if (Math.abs(cz) === 10.5) front = new Vector3(0, 0, -Math.sign(cz))
      else front = Math.abs(cx) > Math.abs(cz) ? new Vector3(-Math.sign(cx), 0, 0) : new Vector3(0, 0, -Math.sign(cz))
      const ry = Math.atan2(front.x, front.z)

      const W = 9,
        D = 9
      const floors = Math.floor((near ? 3 : 5) + r() * (near ? 4 : 7) + (dist > 45 ? 2 : 0))
      const style = Math.floor(r() * 4) as FacadeStyle
      const fkey = `facade${style}` as MatKey
      const upperH = floors * FLOOR
      const totalH = SHOP_H + upperH

      // sidewalk slab
      if (dist < 60) c.add('sidewalk', worldBox(W + 3, 0.14, D + 3, 3, 3), at(cx, 0.07, cz))

      // ground floor
      if (corner) {
        c.add(fkey, worldBox(W, SHOP_H, D, FACADE_TILE.w, FACADE_TILE.h), at(cx, SHOP_H / 2, cz))
      } else {
        const shop = Math.floor(r() * SHOPS.length)
        const [u0, v0, u1, v1] = cell(shop, 2, 4)
        const g = atlasUv(new BoxGeometry(W, SHOP_H, D), u0, v0, u1, v1)
        c.add('shop', g, at(cx, SHOP_H / 2, cz, ry))
        if (near) {
          const fm = at(cx, 0, cz, ry).multiply(at(0, 0, D / 2))
          // illuminated sign
          const [s0, t0, s1, t1] = cell(shop, 2, 4)
          c.add('sign', atlasUv(new BoxGeometry(6.4, 1.5, 0.18), s0, t0, s1, t1), fm.clone().multiply(at(0, SHOP_H - 0.55, 0.12)))
          // awning over the window
          if (r() < 0.7) c.add(r() < 0.5 ? 'awningA' : 'awningB', new BoxGeometry(5.2, 0.05, 1.3), fm.clone().multiply(at(-1.2, 3.05, 0.62, 0, 0.32)))
        }
      }
      // upper floors
      c.add(fkey, worldBox(W - 0.3, upperH, D - 0.3, FACADE_TILE.w, FACADE_TILE.h), at(cx, SHOP_H + upperH / 2, cz))
      // cornice + parapet
      c.add('concrete', new BoxGeometry(W + 0.3, 0.35, D + 0.3), at(cx, totalH + 0.1, cz))
      c.add('concrete', new BoxGeometry(W - 0.1, 0.25, D - 0.1), at(cx, SHOP_H + 0.05, cz))
      c.add('roof', new BoxGeometry(W - 0.4, 0.5, D - 0.4), at(cx, totalH + 0.3, cz))
      // setback tower on some taller blocks
      if (!near && r() < 0.35) {
        const extra = (2 + Math.floor(r() * 5)) * FLOOR
        c.add(fkey, worldBox(6, extra, 6, FACADE_TILE.w, FACADE_TILE.h), at(cx, totalH + extra / 2 + 0.25, cz))
        c.add('concrete', new BoxGeometry(6.3, 0.3, 6.3), at(cx, totalH + extra + 0.35, cz))
      }
      // rooftop clutter
      if (r() < 0.45) waterTank(c, cx + (r() - 0.5) * 4, totalH + 0.5, cz + (r() - 0.5) * 4)
      for (let k = 0; k < (near ? 3 : 1); k++)
        c.add('metal', new BoxGeometry(1 + r(), 0.8, 1 + r()), at(cx + (r() - 0.5) * 6, totalH + 0.95, cz + (r() - 0.5) * 6))
      if (r() < 0.3) c.add('metal', new CylinderGeometry(0.03, 0.03, 4, 4), at(cx + (r() - 0.5) * 6, totalH + 2.5, cz + (r() - 0.5) * 6))
      // fire escape on visible fronts
      if (near && !corner && floors >= 3 && r() < 0.65) fireEscape(c, floors + 1, at(cx, 0, cz, ry).multiply(at(1.8, 0, D / 2 - 0.15)))

      // plaza-wall buildings: graffiti + wheat-paste posters on the side that
      // faces the road mouth (seen from the ring looking down each street)
      if (plazaWall && !corner) {
        const gi = (Math.abs(Math.round(cx * 3 + cz)) % 3) as 0 | 1 | 2
        const alongX = Math.abs(cx) === 10.5
        const side = alongX ? new Vector3(-Math.sign(cx), 0, 0) : new Vector3(0, 0, -Math.sign(cz))
        const sry = Math.atan2(side.x, side.z)
        const sm = at(cx + side.x * (W / 2 + 0.03), 0, cz + side.z * (D / 2 + 0.03), sry)
        c.add(`graffiti${gi}` as MatKey, new PlaneGeometry(8, 3), sm.clone().multiply(at(0, 1.9, 0)))
        for (let k = 0; k < 3; k++) {
          const [p0, q0, p1, q1] = cell(Math.floor(r() * 4), 2, 2)
          c.add('poster', atlasUv(new PlaneGeometry(1.5, 1.12), p0, q0, p1, q1), sm.clone().multiply(at(-2.4 + k * 1.7, 4.0 + (r() - 0.5) * 0.3, 0.01, 0, 0, (r() - 0.5) * 0.08)))
        }
      }
    }

  // billboards on two plaza rooftops (one behind each fighter's camera side)
  for (const [x, z, ry] of [
    [-10.5, -21, 0],
    [10.5, 21, Math.PI],
  ] as const) {
    const m = at(x, 0, z, ry)
    const top = SHOP_H + 4 * FLOOR + 0.5
    c.add('billboard', new PlaneGeometry(10, 3.75), m.clone().multiply(at(0, top + 5.5, -1.5)))
    c.add('metal', new BoxGeometry(10.3, 0.2, 0.3), m.clone().multiply(at(0, top + 3.55, -1.6)))
    for (const dx of [-3.5, 3.5]) c.add('metal', new BoxGeometry(0.2, 4.5, 0.2), m.clone().multiply(at(dx, top + 2.2, -1.7)))
    c.add('metal', new BoxGeometry(10, 0.06, 0.8), m.clone().multiply(at(0, top + 3.4, -1.2)))
  }

  // plaza furniture: lamps at the corners + down each road
  for (const [x, z] of [
    [13.6, 13.6],
    [-13.6, 13.6],
    [13.6, -13.6],
    [-13.6, -13.6],
  ]) {
    streetLamp(c, x, z, Math.atan2(-x, -z))
    lamps.push({ x: x - Math.sign(x) * 1.05, y: 5.9, z: z - Math.sign(z) * 1.05 })
  }
  for (let side = 0; side < 4; side++) {
    const rot = (side * Math.PI) / 2
    for (let d = 24; d < 60; d += 12)
      for (const lx of [-4.7, 4.7]) {
        const p = new Vector3(lx, 0, d).applyAxisAngle(new Vector3(0, 1, 0), rot)
        streetLamp(c, p.x, p.z, rot + (lx > 0 ? -Math.PI / 2 : Math.PI / 2))
      }
  }

  // crowd barriers around the ring
  const nb = 26
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2
    const R = 9.3
    barricade(c, at(Math.cos(a) * R, 0, Math.sin(a) * R, -a + Math.PI / 2))
  }

  // props along the plaza walls (between crowd and buildings)
  dumpster(c, -9, -14.6, 0)
  dumpster(c, 14.6, 8.5, -Math.PI / 2)
  dumpster(c, 7.5, 14.7, Math.PI)
  speakerStack(c, -14.2, -2.2, Math.PI / 2)
  speakerStack(c, 14.2, -4.5, -Math.PI / 2)
  crates(c, -14.3, 7.5, 0.3)
  crates(c, 9.5, -14.4, -0.2)
  tires(c, -12.4, -13.8, 4)
  tires(c, -11.6, -14.2, 3)
  tires(c, 13.9, 12.2, 5)
  for (const [x, z] of [
    [-6.8, 13.8],
    [-7.6, 14.3],
    [6.6, -13.9],
    [14.4, -12],
    [-14.2, 12.8],
  ])
    cones(c, x, z)
  hydrant(c, 5.6, -15.3)
  hydrant(c, -15.3, 5.8)
  for (const [x, z] of [
    [12.3, -12.3],
    [-12.3, 12.3],
    [-12.6, -11.2],
  ]) {
    barrelProp(c, x, z)
    barrels.push({ x, z })
  }

  // string lights across the plaza
  const cables: [Vector3, Vector3][] = [
    [new Vector3(-16.4, 8.2, -7), new Vector3(16.4, 8.2, -7)],
    [new Vector3(-16.4, 8.6, 0.5), new Vector3(16.4, 8.6, 0.5)],
    [new Vector3(-16.4, 8.2, 8), new Vector3(16.4, 8.2, 8)],
    [new Vector3(-15, 9, -16.4), new Vector3(15, 9, 16.4)],
  ]
  for (const [a, b] of cables) {
    const pts = catenary(a, b, 1.6, 40)
    c.add('cable', new TubeGeometry(new CatmullRomCurve3(pts), 60, 0.015, 4), new Matrix4())
    const n = Math.round(a.distanceTo(b) / 0.9)
    const fine = catenary(a, b, 1.6, n)
    for (let i = 1; i < fine.length - 1; i++) bulbs.push(fine[i].clone().add(new Vector3(0, -0.08, 0)))
  }

  return { meshes: c.build(), lamps, barrels, bulbs }
}
