/** Deterministic hash-based 3D value noise in [0, 1). */
function hash(i: number, j: number, k: number) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(k, 0x1b873593)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export function vnoise(x: number, y: number, z: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z)
  const fx = x - ix,
    fy = y - iy,
    fz = z - iz
  const ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy),
    uz = fz * fz * (3 - 2 * fz)
  const a = hash(ix, iy, iz),
    b = hash(ix + 1, iy, iz),
    c = hash(ix, iy + 1, iz),
    d = hash(ix + 1, iy + 1, iz),
    e = hash(ix, iy, iz + 1),
    f = hash(ix + 1, iy, iz + 1),
    g = hash(ix, iy + 1, iz + 1),
    h = hash(ix + 1, iy + 1, iz + 1)
  const x1 = a + (b - a) * ux,
    x2 = c + (d - c) * ux,
    x3 = e + (f - e) * ux,
    x4 = g + (h - g) * ux
  const y1 = x1 + (x2 - x1) * uy,
    y2 = x3 + (x4 - x3) * uy
  return y1 + (y2 - y1) * uz
}

export function fbm(x: number, y: number, z: number, octaves = 3) {
  let sum = 0,
    amp = 0.5,
    norm = 0,
    f = 1
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(x * f, y * f, z * f)
    norm += amp
    amp *= 0.5
    f *= 2.03
  }
  return sum / norm
}
