import { KEY_BINDINGS, MOTION_WINDOW_MS, type CameraKey, type ControlMode } from './bindings'
import { cameraInput } from './cameraInput'
import type { HoldAction, InputState } from './InputState'

const TEXT_INPUT_TYPES = new Set(['text', 'email', 'number', 'password', 'search', 'tel', 'url'])

/** Typing into a text field must never move the fighter. */
function isTextEntry(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  return el instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(el.type)
}

/**
 * Keyboard input source for a control mode. Translates physical keys into
 * logical actions (plus camera keys) using KEY_BINDINGS. Returns a detach fn.
 */
export function attachKeyboard(input: InputState, mode: ControlMode): () => void {
  const table = KEY_BINDINGS[mode]
  const held = new Set<HoldAction>()
  const camHeld = new Set<CameraKey>()
  // recent direction presses for motion inputs (keyboard mode: back → forward → Punch)
  const motion: { dir: 'MoveForward' | 'MoveBackward'; t: number }[] = []

  const publish = () => {
    input.setSource('keyboard', { held: new Set(held) })
    cameraInput.yaw = (camHeld.has('CamRight') ? 1 : 0) - (camHeld.has('CamLeft') ? 1 : 0)
    cameraInput.pitch = (camHeld.has('CamUp') ? 1 : 0) - (camHeld.has('CamDown') ? 1 : 0)
    cameraInput.zoom = (camHeld.has('ZoomIn') ? 1 : 0) - (camHeld.has('ZoomOut') ? 1 : 0)
  }

  const onDown = (e: KeyboardEvent) => {
    const b = table[e.code]
    if (!b || isTextEntry(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
    // modal dialogs (settings, face scanner) keep normal keyboard behaviour
    if (document.querySelector('[role="dialog"]')) return
    e.preventDefault() // no page scrolling (Space, arrows)
    // a clicked button keeps focus; release it so Space doesn't press it again
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && !isTextEntry(active)) active.blur()
    if ('hold' in b) {
      if (!held.has(b.hold) && (b.hold === 'MoveForward' || b.hold === 'MoveBackward')) {
        motion.push({ dir: b.hold, t: performance.now() })
        if (motion.length > 3) motion.shift()
      }
      held.add(b.hold)
      publish()
    } else if ('camera' in b) {
      camHeld.add(b.camera)
      publish()
    } else if (!e.repeat) {
      // held keys never re-trigger attacks
      if (mode === 'keyboard' && b.trigger === 'Punch') {
        const now = performance.now()
        const [a, c] = motion.slice(-2)
        if (a && c && a.dir === 'MoveBackward' && c.dir === 'MoveForward' && now - a.t < MOTION_WINDOW_MS) {
          motion.length = 0
          input.trigger('SpecialAttack', 2)
          return
        }
      }
      input.trigger(b.trigger, b.variant)
    }
  }
  const onUp = (e: KeyboardEvent) => {
    const b = table[e.code]
    if (!b) return
    if ('hold' in b && held.delete(b.hold)) publish()
    if ('camera' in b && camHeld.delete(b.camera)) publish()
  }
  // never leave keys "stuck" when the window loses focus mid-press
  const releaseAll = () => {
    held.clear()
    camHeld.clear()
    publish()
  }
  const onVisibility = () => document.hidden && releaseAll()

  window.addEventListener('keydown', onDown)
  window.addEventListener('keyup', onUp)
  window.addEventListener('blur', releaseAll)
  document.addEventListener('visibilitychange', onVisibility)
  publish()
  return () => {
    window.removeEventListener('keydown', onDown)
    window.removeEventListener('keyup', onUp)
    window.removeEventListener('blur', releaseAll)
    document.removeEventListener('visibilitychange', onVisibility)
    releaseAll()
    input.clearSource('keyboard')
  }
}
