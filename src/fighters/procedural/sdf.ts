/**
 * Minimal signed-distance-field sculpting kit. Shapes are plain closures
 * (x, y, z) => distance, combined with smooth unions so muscles, bones and
 * facial features blend into one continuous organic surface.
 */
import type { Basis, V3 } from './math'

export type SDF = (x: number, y: number, z: number) => number

/** Polynomial smooth minimum (k = blend radius in metres). */
export function smin(a: number, b: number, k: number) {
  if (k <= 0) return a < b ? a : b
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return (a < b ? a : b) - h * h * k * 0.25
}

export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

export function sphere(c: V3, r: number): SDF {
  const [cx, cy, cz] = c
  return (x, y, z) => {
    const dx = x - cx,
      dy = y - cy,
      dz = z - cz
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r
  }
}

/** Ellipsoid (iq's bound approximation), optionally oriented by a basis. */
export function ellipsoid(c: V3, r: V3, basis?: Basis): SDF {
  const [cx, cy, cz] = c
  const [rx, ry, rz] = r
  const minR = Math.min(rx, ry, rz)
  const [u, v, w] = basis ?? [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  return (x, y, z) => {
    const dx = x - cx,
      dy = y - cy,
      dz = z - cz
    const px = dx * u[0] + dy * u[1] + dz * u[2]
    const py = dx * v[0] + dy * v[1] + dz * v[2]
    const pz = dx * w[0] + dy * w[1] + dz * w[2]
    const ax = px / rx,
      ay = py / ry,
      az = pz / rz
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az)
    const bx = ax / rx,
      by = ay / ry,
      bz = az / rz
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz)
    return k1 < 1e-9 ? -minR : (k0 * (k0 - 1)) / k1
  }
}

/** Cone with spherical caps between a (radius r1) and b (radius r2). */
export function roundCone(a: V3, b: V3, r1: number, r2: number): SDF {
  const [ax, ay, az] = a
  const bax = b[0] - a[0],
    bay = b[1] - a[1],
    baz = b[2] - a[2]
  const l2 = bax * bax + bay * bay + baz * baz
  const rr = r1 - r2
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  return (x, y, z) => {
    const pax = x - ax,
      pay = y - ay,
      paz = z - az
    const yy = pax * bax + pay * bay + paz * baz
    const zz = yy - l2
    const qx = pax * l2 - bax * yy,
      qy = pay * l2 - bay * yy,
      qz = paz * l2 - baz * yy
    const x2 = qx * qx + qy * qy + qz * qz
    const y2 = yy * yy * l2
    const z2 = zz * zz * l2
    const k = Math.sign(rr) * rr * rr * x2
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1
  }
}

/** Rounded box; `half` is the full half-size, `r` the edge radius. */
export function roundBox(c: V3, half: V3, r: number, basis?: Basis): SDF {
  const [cx, cy, cz] = c
  const [hx, hy, hz] = half
  const [u, v, w] = basis ?? [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  return (x, y, z) => {
    const dx = x - cx,
      dy = y - cy,
      dz = z - cz
    const qx = Math.abs(dx * u[0] + dy * u[1] + dz * u[2]) - hx + r
    const qy = Math.abs(dx * v[0] + dy * v[1] + dz * v[2]) - hy + r
    const qz = Math.abs(dx * w[0] + dy * w[1] + dz * w[2]) - hz + r
    const ox = Math.max(qx, 0),
      oy = Math.max(qy, 0),
      oz = Math.max(qz, 0)
    return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r
  }
}

/** Smooth union of several shapes with a shared blend radius. */
export function union(parts: SDF[], k = 0): SDF {
  if (parts.length === 1) return parts[0]
  return (x, y, z) => {
    let d = parts[0](x, y, z)
    for (let i = 1; i < parts.length; i++) d = smin(d, parts[i](x, y, z), k)
    return d
  }
}

/**
 * Skips evaluating `fn` when the point is clearly outside its bounding
 * sphere (returns a conservative lower bound instead). Big speed win.
 */
export function bounded(fn: SDF, c: V3, radius: number, margin = 0.06): SDF {
  const [cx, cy, cz] = c
  return (x, y, z) => {
    const dx = x - cx,
      dy = y - cy,
      dz = z - cz
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - radius
    return d > margin ? d : fn(x, y, z)
  }
}

/** Mirror across the YZ plane (left part -> right part). */
export const flipX =
  (fn: SDF): SDF =>
  (x, y, z) =>
    fn(-x, y, z)

/** Symmetric pair: evaluates the +X part on |x|. */
export const symX =
  (fn: SDF): SDF =>
  (x, y, z) =>
    fn(x < 0 ? -x : x, y, z)
