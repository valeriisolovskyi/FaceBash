/** Bowyer–Watson Delaunay triangulation (fine for a few hundred points). */
export function delaunay(pts: [number, number][]): number[] {
  const n = pts.length
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const [x, y] of pts) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const d = Math.max(maxX - minX, maxY - minY) * 20
  const cx = (minX + maxX) / 2,
    cy = (minY + maxY) / 2
  const P: [number, number][] = [...pts, [cx - d, cy - d], [cx + d, cy - d], [cx, cy + d]]

  type Tri = { a: number; b: number; c: number; x: number; y: number; r2: number }
  const circum = (a: number, b: number, c: number): Tri => {
    const [ax, ay] = P[a],
      [bx, by] = P[b],
      [cx2, cy2] = P[c]
    const D = 2 * (ax * (by - cy2) + bx * (cy2 - ay) + cx2 * (ay - by)) || 1e-12
    const ux =
      ((ax * ax + ay * ay) * (by - cy2) + (bx * bx + by * by) * (cy2 - ay) + (cx2 * cx2 + cy2 * cy2) * (ay - by)) / D
    const uy =
      ((ax * ax + ay * ay) * (cx2 - bx) + (bx * bx + by * by) * (ax - cx2) + (cx2 * cx2 + cy2 * cy2) * (bx - ax)) / D
    return { a, b, c, x: ux, y: uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2 }
  }

  let tris: Tri[] = [circum(n, n + 1, n + 2)]
  for (let i = 0; i < n; i++) {
    const [px, py] = P[i]
    const bad: Tri[] = []
    const keep: Tri[] = []
    for (const t of tris) ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r2 ? bad : keep).push(t)
    // boundary of the polygonal hole = edges used by exactly one bad triangle
    const edges = new Map<string, [number, number]>()
    for (const t of bad)
      for (const [u, v] of [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ]) {
        const key = u < v ? `${u},${v}` : `${v},${u}`
        if (edges.has(key)) edges.delete(key)
        else edges.set(key, [u, v])
      }
    for (const [u, v] of edges.values()) keep.push(circum(u, v, i))
    tris = keep
  }
  const out: number[] = []
  for (const t of tris) if (t.a < n && t.b < n && t.c < n) out.push(t.a, t.b, t.c)
  return out
}
