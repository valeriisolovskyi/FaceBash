import type { CostumePalette } from '../definitions'
import { buildPart, type PartData, type PartJob } from './buildFighter'

export type WorkerRequest = { palette: CostumePalette; job: PartJob }
export type WorkerResponse =
  | { type: 'done'; job: PartJob; part: PartData; ms: number }
  | { type: 'error'; job: PartJob; message: string }

const ctx = self as unknown as {
  postMessage(msg: WorkerResponse, transfer?: Transferable[]): void
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null
}

ctx.onmessage = (e) => {
  const { job, palette } = e.data
  try {
    const t0 = performance.now()
    const part = buildPart(job, palette)
    const transfer: Transferable[] = []
    for (const arr of [part.positions, part.normals, part.colors, part.indices, part.skinIndex, part.skinWeight, part.uvs, part.faceMask, part.ao])
      if (arr) transfer.push(arr.buffer)
    ctx.postMessage({ type: 'done', job, part, ms: Math.round(performance.now() - t0) }, transfer)
  } catch (err) {
    ctx.postMessage({ type: 'error', job, message: err instanceof Error ? (err.stack ?? err.message) : String(err) })
  }
}
