import type { V3 } from '../rig'

export type { V3 }
/** Three orthonormal axes (local X, Y, Z) expressed in world space. */
export type Basis = [V3, V3, V3]

export const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const length = (a: V3) => Math.sqrt(dot(a, a))
export const normalize = (a: V3): V3 => scale(a, 1 / (length(a) || 1))
export const lerp3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
export const mirrorX = (v: V3): V3 => [-v[0], v[1], v[2]]

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export function smoothstep(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Rotation basis for Euler angles in three.js 'XYZ' order. */
export function basisFromEuler(rx: number, ry: number, rz: number): Basis {
  const a = Math.cos(rx),
    b = Math.sin(rx),
    c = Math.cos(ry),
    d = Math.sin(ry),
    e = Math.cos(rz),
    f = Math.sin(rz)
  const ae = a * e,
    af = a * f,
    be = b * e,
    bf = b * f
  return [
    [c * e, af + be * d, bf - ae * d],
    [-c * f, ae - bf * d, be + af * d],
    [d, -b * c, a * c],
  ]
}

/** Point in a local frame: origin + basis * local. */
export const inFrame = (o: V3, B: Basis, l: V3): V3 => [
  o[0] + B[0][0] * l[0] + B[1][0] * l[1] + B[2][0] * l[2],
  o[1] + B[0][1] * l[0] + B[1][1] * l[1] + B[2][1] * l[2],
  o[2] + B[0][2] * l[0] + B[1][2] * l[1] + B[2][2] * l[2],
]

export function srgbToLinear(c: number) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

export type RGB = [number, number, number]

/** '#rrggbb' -> linear RGB. */
export function hexToLinear(hex: string): RGB {
  const n = parseInt(hex.replace('#', ''), 16)
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ]
}

export const mixRGB = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
export const mulRGB = (a: RGB, s: number): RGB => [a[0] * s, a[1] * s, a[2] * s]
