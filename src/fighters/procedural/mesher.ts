/**
 * Naive Surface Nets polygoniser for SDFs.
 *
 * - Sparse evaluation: the field is sampled at block centres first and only
 *   blocks near the surface are evaluated at full resolution.
 * - Vertices are projected back onto the iso-surface and get analytic
 *   normals from the SDF gradient (smooth, seam-free shading).
 */
import type { SDF } from './sdf'
import type { V3 } from './math'

export interface MeshData {
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
}

export interface PolygonizeOptions {
  min: V3
  max: V3
  /** Grid cell size in metres. */
  cell: number
}

const BLOCK = 8

export function polygonize(sdf: SDF, { min, max, cell: h }: PolygonizeOptions): MeshData {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1
  const ny = Math.ceil((max[1] - min[1]) / h) + 1
  const nz = Math.ceil((max[2] - min[2]) / h) + 1
  const sxy = nx * ny
  const field = new Float32Array(nx * ny * nz)

  // ---- 1. sparse sampling -------------------------------------------------
  const bnx = Math.ceil((nx - 1) / BLOCK),
    bny = Math.ceil((ny - 1) / BLOCK),
    bnz = Math.ceil((nz - 1) / BLOCK)
  const R = Math.sqrt(3) * BLOCK * h * 0.5
  const thresh = 1.8 * R + 3 * h
  const active: number[] = []
  for (let bz = 0; bz < bnz; bz++)
    for (let by = 0; by < bny; by++)
      for (let bx = 0; bx < bnx; bx++) {
        const i0 = bx * BLOCK,
          i1 = Math.min(i0 + BLOCK, nx - 1)
        const j0 = by * BLOCK,
          j1 = Math.min(j0 + BLOCK, ny - 1)
        const k0 = bz * BLOCK,
          k1 = Math.min(k0 + BLOCK, nz - 1)
        const d = sdf(
          min[0] + ((i0 + i1) / 2) * h,
          min[1] + ((j0 + j1) / 2) * h,
          min[2] + ((k0 + k1) / 2) * h,
        )
        if (Math.abs(d) > thresh) {
          for (let k = k0; k <= k1; k++)
            for (let j = j0; j <= j1; j++) {
              const row = k * sxy + j * nx
              for (let i = i0; i <= i1; i++) field[row + i] = d
            }
        } else active.push(i0, i1, j0, j1, k0, k1)
      }
  for (let b = 0; b < active.length; b += 6) {
    const [i0, i1, j0, j1, k0, k1] = active.slice(b, b + 6)
    for (let k = k0; k <= k1; k++) {
      const z = min[2] + k * h
      for (let j = j0; j <= j1; j++) {
        const y = min[1] + j * h
        const row = k * sxy + j * nx
        for (let i = i0; i <= i1; i++) field[row + i] = sdf(min[0] + i * h, y, z)
      }
    }
  }

  // ---- 2. one vertex per sign-changing cell -----------------------------
  const cnx = nx - 1,
    cny = ny - 1,
    cnz = nz - 1
  const cellVert = new Int32Array(cnx * cny * cnz).fill(-1)
  const pos: number[] = []
  const corner = new Float32Array(8)
  const cOff = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1]
  for (let k = 0; k < cnz; k++)
    for (let j = 0; j < cny; j++)
      for (let i = 0; i < cnx; i++) {
        const base = k * sxy + j * nx + i
        let mask = 0
        for (let c = 0; c < 8; c++) {
          const v = field[base + cOff[c]]
          corner[c] = v
          if (v < 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue
        let ax = 0,
          ay = 0,
          az = 0,
          n = 0
        for (let c = 0; c < 8; c++)
          for (let bit = 1; bit <= 4; bit <<= 1) {
            if (c & bit) continue
            const c2 = c | bit
            const a = corner[c],
              b = corner[c2]
            if (a < 0 === b < 0) continue
            const t = a / (a - b)
            const px = c & 1,
              py = (c >> 1) & 1,
              pz = (c >> 2) & 1
            ax += px + (bit === 1 ? t : 0)
            ay += py + (bit === 2 ? t : 0)
            az += pz + (bit === 4 ? t : 0)
            n++
          }
        cellVert[(k * cny + j) * cnx + i] = pos.length / 3
        pos.push(min[0] + (i + ax / n) * h, min[1] + (j + ay / n) * h, min[2] + (k + az / n) * h)
      }

  // ---- 3. quads around sign-changing grid edges ---------------------------
  const idx: number[] = []
  const cv = (i: number, j: number, k: number) => cellVert[(k * cny + j) * cnx + i]
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) {
      const t = b
      b = d
      d = t
    }
    // split along the shorter diagonal
    const d02 =
      (pos[a * 3] - pos[c * 3]) ** 2 +
      (pos[a * 3 + 1] - pos[c * 3 + 1]) ** 2 +
      (pos[a * 3 + 2] - pos[c * 3 + 2]) ** 2
    const d13 =
      (pos[b * 3] - pos[d * 3]) ** 2 +
      (pos[b * 3 + 1] - pos[d * 3 + 1]) ** 2 +
      (pos[b * 3 + 2] - pos[d * 3 + 2]) ** 2
    if (d02 <= d13) idx.push(a, b, c, a, c, d)
    else idx.push(a, b, d, b, c, d)
  }
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const p = k * sxy + j * nx + i
        const inside = field[p] < 0
        // X edge: cells (i,j,k)(i,j-1,k)(i,j-1,k-1)(i,j,k-1)
        if (i < cnx && j > 0 && k > 0 && j < cny && k < cnz && inside !== field[p + 1] < 0)
          quad(cv(i, j, k), cv(i, j - 1, k), cv(i, j - 1, k - 1), cv(i, j, k - 1), !inside)
        // Y edge: b=z, c=x
        if (j < cny && k > 0 && i > 0 && k < cnz && i < cnx && inside !== field[p + nx] < 0)
          quad(cv(i, j, k), cv(i, j, k - 1), cv(i - 1, j, k - 1), cv(i - 1, j, k), !inside)
        // Z edge: b=x, c=y
        if (k < cnz && i > 0 && j > 0 && i < cnx && j < cny && inside !== field[p + sxy] < 0)
          quad(cv(i, j, k), cv(i - 1, j, k), cv(i - 1, j - 1, k), cv(i, j - 1, k), !inside)
      }

  // ---- 4. project to surface + analytic normals ---------------------------
  const vCount = pos.length / 3
  const positions = new Float32Array(pos)
  const normals = new Float32Array(vCount * 3)
  const e = h * 0.35
  for (let v = 0; v < vCount; v++) {
    let x = positions[v * 3],
      y = positions[v * 3 + 1],
      z = positions[v * 3 + 2]
    const f = sdf(x, y, z)
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z)
    let gy = sdf(x, y + e, z) - sdf(x, y - e, z)
    let gz = sdf(x, y, z + e) - sdf(x, y, z - e)
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
    gx /= gl
    gy /= gl
    gz /= gl
    const step = Math.max(-h * 0.5, Math.min(h * 0.5, f))
    x -= gx * step
    y -= gy * step
    z -= gz * step
    positions[v * 3] = x
    positions[v * 3 + 1] = y
    positions[v * 3 + 2] = z
    normals[v * 3] = gx
    normals[v * 3 + 1] = gy
    normals[v * 3 + 2] = gz
  }

  return { positions, normals, indices: new Uint32Array(idx) }
}

/**
 * Removes triangles whose three vertices are all hidden (e.g. skin fully
 * covered by clothing) and compacts the vertex arrays.
 */
export function cullHidden(mesh: MeshData, hidden: (x: number, y: number, z: number) => boolean) {
  const { positions, normals, indices } = mesh
  const vCount = positions.length / 3
  const isHidden = new Uint8Array(vCount)
  for (let v = 0; v < vCount; v++)
    isHidden[v] = hidden(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]) ? 1 : 0
  const keep: number[] = []
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t],
      b = indices[t + 1],
      c = indices[t + 2]
    if (!(isHidden[a] && isHidden[b] && isHidden[c])) keep.push(a, b, c)
  }
  const remap = new Int32Array(vCount).fill(-1)
  let n = 0
  for (const i of keep) if (remap[i] < 0) remap[i] = n++
  const p2 = new Float32Array(n * 3),
    n2 = new Float32Array(n * 3)
  for (let v = 0; v < vCount; v++) {
    const r = remap[v]
    if (r < 0) continue
    p2.set(positions.subarray(v * 3, v * 3 + 3), r * 3)
    n2.set(normals.subarray(v * 3, v * 3 + 3), r * 3)
  }
  return {
    positions: p2,
    normals: n2,
    indices: Uint32Array.from(keep, (i) => remap[i]),
  }
}

/** Mirrors a mesh across X (for left/right symmetric parts). */
export function mirrorMesh(mesh: MeshData): MeshData {
  const positions = mesh.positions.slice()
  const normals = mesh.normals.slice()
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = -positions[i]
    normals[i] = -normals[i]
  }
  const indices = mesh.indices.slice()
  for (let t = 0; t < indices.length; t += 3) {
    const b = indices[t + 1]
    indices[t + 1] = indices[t + 2]
    indices[t + 2] = b
  }
  return { positions, normals, indices }
}

const AO_STEPS = [0.004, 0.01, 0.02, 0.035, 0.055]
const AO_WEIGHTS = [1, 0.85, 0.7, 0.55, 0.4]

/** Bakes ambient occlusion per vertex by marching the occluder SDF along the normal. */
export function bakeAO(mesh: MeshData, occluder: SDF, strength = 0.9): Float32Array {
  const { positions: p, normals: n } = mesh
  const out = new Float32Array(p.length / 3)
  for (let v = 0; v < out.length; v++) {
    const x = p[v * 3],
      y = p[v * 3 + 1],
      z = p[v * 3 + 2]
    const nx = n[v * 3],
      ny = n[v * 3 + 1],
      nz = n[v * 3 + 2]
    let occ = 0
    for (let s = 0; s < AO_STEPS.length; s++) {
      const t = AO_STEPS[s]
      const d = occluder(x + nx * t, y + ny * t, z + nz * t)
      occ += (AO_WEIGHTS[s] * Math.max(0, t - d)) / t
    }
    out[v] = Math.max(0.25, 1 - strength * occ * 0.35)
  }
  return out
}
