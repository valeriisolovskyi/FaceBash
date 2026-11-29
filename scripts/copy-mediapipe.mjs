// Copies the MediaPipe Tasks Vision WASM runtime into public/ so it is served
// from our own origin (no CDN; photos never leave the device).
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const src = join('node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const dst = join('public', 'mediapipe', 'wasm')
if (!existsSync(src)) {
  console.warn('[copy-mediapipe] @mediapipe/tasks-vision not installed; skipping')
  process.exit(0)
}
mkdirSync(dst, { recursive: true })
for (const f of readdirSync(src)) if (f.startsWith('vision_wasm_internal')) copyFileSync(join(src, f), join(dst, f))
console.log('[copy-mediapipe] WASM runtime copied to', dst)
