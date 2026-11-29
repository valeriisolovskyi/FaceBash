import { fighterKey, type FighterDefinition } from '../definitions'
import { PART_JOBS, type FighterMeshData, type PartData, type PartJob } from '../procedural/buildFighter'
import type { WorkerResponse } from '../procedural/fighter.worker'

const cache = new Map<string, Promise<FighterMeshData>>()

/**
 * Generates fighter geometry on a pool of Web Workers (one job per body
 * part, run in parallel). Cached per fighter+costume so React StrictMode
 * and remounts don't rebuild it.
 */
export function loadFighterMeshes(
  def: FighterDefinition,
  onProgress?: (done: number, total: number) => void,
): Promise<FighterMeshData> {
  const key = fighterKey(def)
  let p = cache.get(key)
  if (!p) {
    p = runPool(def, onProgress)
    cache.set(key, p)
    p.catch(() => cache.delete(key))
  }
  return p
}

function runPool(
  def: FighterDefinition,
  onProgress?: (done: number, total: number) => void,
): Promise<FighterMeshData> {
  const t0 = performance.now()
  const queue: PartJob[] = [...PART_JOBS]
  const results = new Map<PartJob, PartData>()
  const size = Math.max(1, Math.min(queue.length, (navigator.hardwareConcurrency || 4) - 1, 6))

  return new Promise((resolve, reject) => {
    const workers: Worker[] = []
    const finish = (err?: Error) => {
      workers.forEach((w) => w.terminate())
      if (err) return reject(err)
      const parts = PART_JOBS.map((j) => results.get(j)!)
      const anchors = Object.assign({}, ...parts.map((x) => x.anchors ?? {}))
      resolve({
        parts,
        anchors,
        stats: {
          triangles: parts.reduce((s, x) => s + x.indices.length / 3, 0),
          vertices: parts.reduce((s, x) => s + x.positions.length / 3, 0),
          ms: Math.round(performance.now() - t0),
        },
      })
    }
    const next = (w: Worker) => {
      const job = queue.shift()
      if (job) w.postMessage({ job, palette: def.costume.palette })
    }
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('../procedural/fighter.worker.ts', import.meta.url), { type: 'module' })
      workers.push(w)
      w.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const msg = e.data
        if (msg.type === 'error') return finish(new Error(`[${msg.job}] ${msg.message}`))
        results.set(msg.job, msg.part)
        onProgress?.(results.size, PART_JOBS.length)
        if (results.size === PART_JOBS.length) finish()
        else next(w)
      }
      w.onerror = (e) => finish(new Error(e.message))
      next(w)
    }
  })
}
